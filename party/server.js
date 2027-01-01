import { previewAccess } from './preview-access.js';
import { publicAdmission, publicMode, verifyCreationTicket, socketBudget, claimRoom, releaseRoom, RoomAdmissionQuota } from './room-admission.js';
export { RoomAdmissionQuota };
/**
 * ============================================================================
 * CLUBCATAN SERVER (PartyServer on Cloudflare Workers + Durable Objects)
 * ============================================================================
 *
 * One Durable Object ("room") per Catan game. The 6-character room ID is the
 * game code. Clients connect to `/parties/main/<ROOM>`; `routePartykitRequest`
 * maps the `main` segment to the `Main` Durable Object binding in
 * wrangler.jsonc. Everything that is not a `/parties/*` request is served from
 * the static client bundle (`client/dist`) by the Workers assets layer.
 *
 * Client <-> server protocol (JSON over the WebSocket):
 *
 *   Client -> Server:
 *     { type: '<action>', ackId?: '<uuid>', payload?: {...} }
 *
 *   Server -> Client:
 *     Request ack:   { type: '_ack', ackId, ok: true, result }
 *                    { type: '_ack', ackId, ok: false, error }
 *     State update:  { type: 'gameState', state }          (per-player view)
 *     Broadcast:     { type: '<event>', ... }              (public events)
 *     Personal:      { type: '<event>', ... }              (sent to one player)
 *
 * Event and payload names are intentionally kept compatible with the
 * legacy Socket.io contract so existing tests still apply to gameLogic.js.
 */

import { Server, routePartykitRequest } from 'partyserver';
import * as GameLogic from '../shared/gameLogic.js';
import { validate } from './validate.js';
import { needsModeVersion } from '../shared/expansion-rules.js';
import { canReadModules } from '../shared/module-registry.js';
import { refreshTurnClock, isAsyncClock } from '../shared/turn-clock.js';
import { identifyTrade, tradeExpired, checkTrade, counterTrade, resolveCounter, tradeReceipts } from '../shared/tradeOptions.js';
import { nextBotWork, planBotAction, fallbackBotAction } from './bots.js';
import { appendHistory, historyKey, historyPageBounds, HISTORY_META_KEY } from '../shared/history.js';

export class ClubCatanServer extends Server {
  // Let the Durable Object hibernate between messages. Idle rooms cost nothing
  // and wake on the next WebSocket message. Nothing below relies on in-memory
  // state surviving: the game lives in `ctx.storage` and each connection's role
  // lives in `connection.state`, which Cloudflare keeps across hibernation.
  static options = { hibernate: true };

  /** Authoritative game object. Loaded in onStart, written by persist(). */
  game = null;
  historyMeta = null;

  // Spectators join once the game is already running. They receive gameState
  // updates but their hands/dev cards aren't rendered (we send the
  // no-player view). Cap at 4 to bound fan-out.
  static MAX_SPECTATORS = 4;

  // Rooms with no activity for this long are wiped so the code can be reused.
  static ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  static ASYNC_ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  static TTL_CHECK_MS = 24 * 60 * 60 * 1000;
  static PUBLIC_INACTIVE_LOBBY_MS = 2 * 24 * 60 * 60 * 1000;

  // ---------- lifecycle ----------

  /** Runs on first start and after every hibernation wake / eviction. */
  async onStart() {
    this.game = (await this.ctx.storage.get('game')) ?? null;
    this.historyMeta = this.game ? (await this.ctx.storage.get(HISTORY_META_KEY)) ?? null : null;
  }

  /**
   * Write the game after every successful mutation so eviction, hibernation,
   * or a `wrangler deploy` mid-game loses nothing. One row write per call.
   * Also (re)arms the idle-cleanup alarm.
   */
  async persist(historyEvent = null) {
    refreshTurnClock(this.game);
    const values={game:this.game,lastActivity:Date.now()};
    const addition=appendHistory(this.historyMeta,this.game??{},historyEvent);
    if(addition){
      values[HISTORY_META_KEY]=addition.meta;
      values[historyKey(addition.record.seq)]=addition.record;
    }
    await this.ctx.storage.put(values);
    if(addition){
      this.historyMeta=addition.meta;
      if(addition.prune)await this.ctx.storage.delete(addition.prune);
    }
    await this.armRoomAlarm();
  }

  /** One durable alarm serves bot work AND idle cleanup. No open timer or
   * browser tab is needed; a room with no audience stops taking bot turns. */
  async armRoomAlarm(delay=750) {
    const now=Date.now();
    const connections=[...this.getConnections()];
    const audience=connections.some(c=>['player','spectator'].includes(c.state?.role));
    const idleDeadline=publicMode(this.env)?Math.min(Infinity,...connections.filter(c=>!c.state?.role&&c.state?._guestConnectedAt).map(c=>c.state._guestConnectedAt+30_000)):Infinity;
    const work=audience?nextBotWork(this.game,now):null;
    const player=work&&this.game.players.find(p=>p.id===work.playerId);
    const failureKey=work&&this.botWorkKey(work);
    const stalled=player?.botFailureKey===failureKey && player?.botFailures>=3;
    const botAlarm=work&&!stalled?Math.max(now+delay,work.waitUntil??0):now+ClubCatanServer.TTL_CHECK_MS;
    const expires=this.game?.tradeOffer?.expiresAt;
    await this.ctx.storage.setAlarm(Math.max(now+1,Math.min(botAlarm,idleDeadline,expires||Infinity)));
  }

  botWorkKey(work){
    const g=this.game;
    return `${g.turnNumber??0}:${g.setupPhase}:${g.currentPlayerIndex}:${g.specialBuildIndex}:${work.kind}:${work.playerId}`;
  }

  async executeBotAction(player,action){
    if(!action)return false;
    const checked=validate(action.type,action.payload);
    if(!checked.ok)return false;
    const handler=HANDLERS[action.type];
    if(!handler)return false;
    // This internal seat is never bound to a WebSocket or exposed as a
    // client endpoint. Reuse real handlers for legality, persistence, events
    // (dice, construction, resource flight, ports) and achievement broadcasts.
    let ok=false;
    const internal={state:{role:'player',playerId:player.id},send(raw){const msg=JSON.parse(raw);if(msg.type==='_ack')ok=msg.ok===true;}};
    await handler.call(this,internal,checked.payload,'internal-bot');
    return ok;
  }

  async runBotStep(work){
    const player=this.game.players.find(p=>p.id===work.playerId&&p.botDifficulty);
    if(!player)return;
    const view=GameLogic.getPlayerView(this.game,player.id);
    const key=this.botWorkKey(work);
    const turn=this.game.turnNumber??0;
    const seed=crypto.getRandomValues(new Uint32Array(1))[0];
    let planned;
    try{
      planned=planBotAction(view,work,player.botDifficulty,{seed,proposedTrade:player.botTradeTurn===turn});
      if(planned?.type==='proposeTrade'){
        player.botTradeTurn=turn;
        player.botTradeUntil=Date.now()+9000;
      }
      // Clear any previous failure marker before persisting a valid action.
      const oldFailures=player.botFailureKey===key?(player.botFailures??0):0;
      player.botFailures=0;player.botFailureKey=null;
      let ok=await this.executeBotAction(player,planned);
      if(!ok)ok=await this.executeBotAction(player,fallbackBotAction(work,planned));
      if(ok){
        // Give the full-screen roll and resource effects time to read.
        await this.armRoomAlarm(planned?.type==='rollDice'?2000:850);
        return;
      }
      player.botFailureKey=key;player.botFailures=oldFailures+1;
    }catch(err){
      console.error('[living-islands] bot decision failed',err);
      player.botFailures=player.botFailureKey===key?(player.botFailures??0)+1:1;
      player.botFailureKey=key;
    }
    console.warn('[living-islands] bot action rejected',work.kind,player.id,player.botFailures);
    if(player.botFailures>=3)this.broadcast({type:'botStalled',playerId:player.id});
    await this.persist();
    await this.armRoomAlarm(5000);
  }

  async expireTradeIfNeeded(){
    if(!tradeExpired(this.game))return false;
    const offer=this.game.tradeOffer;
    const playerId=this.game.players[offer?.from]?.id;
    this.game.tradeOffer=null;
    this.broadcast({type:'tradeCancelled',expired:true});
    await this.persist({type:'tradeCancelled',playerId});
    this.broadcastGameState();
    this.sendTradeOutcome(playerId,offer,'expired');
    return true;
  }

  /** Idle-room cleanup. Fires ~24 h after the last mutation. */
  async onAlarm() {
    const last = (await this.ctx.storage.get('lastActivity')) ?? 0;
    const ttl = publicMode(this.env)&&['waiting','finished'].includes(this.game?.phase)
      ? ClubCatanServer.PUBLIC_INACTIVE_LOBBY_MS
      : isAsyncClock(this.game?.settings?.clockMode) ? ClubCatanServer.ASYNC_ROOM_TTL_MS : ClubCatanServer.ROOM_TTL_MS;
    if (Date.now() - last > ttl) {
      // Room is abandoned: forget the game so the code can be reused.
      for (const conn of this.getConnections()) conn.close(1000, 'Room expired');
      await this.ctx.storage.deleteAll();
      this.game = null;
      this.historyMeta = null;
      if(this.env?.ROOM_QUOTA)await releaseRoom(this.env,this.name);
      return;
    }
    if(publicMode(this.env)){
      for(const conn of this.getConnections())if(!conn.state?.role&&conn.state?._guestConnectedAt&&Date.now()-conn.state._guestConnectedAt>=30_000)conn.close(1008,'Idle connection');
    }
    if(await this.expireTradeIfNeeded())return;
    const audience=[...this.getConnections()].some(c=>['player','spectator'].includes(c.state?.role));
    const work=audience?nextBotWork(this.game):null;
    const player=work&&this.game?.players.find(p=>p.id===work.playerId);
    const stalled=!!player&&player.botFailureKey===this.botWorkKey(work)&&player.botFailures>=3;
    if(work&&!stalled&&(work.waitUntil??0)<=Date.now()){
      await this.runBotStep(work);
      return;
    }
    await this.armRoomAlarm();
  }

  async onConnect(conn) {
    if(publicMode(this.env)) {
      const others=[...this.getConnections()].filter(c=>c.id!==conn.id);
      if(others.length>=16||others.filter(c=>!c.state?.role).length>=6){conn.close(1008,'Room connection limit');return;}
      conn.setState({_guestConnectedAt:Date.now()});
      if(this.game)await this.armRoomAlarm();
      else await this.ctx.storage.setAlarm(Date.now()+30_000);
    }
    // No per-connection work until the client sends createGame/joinGame/
    // joinAsSpectator/reconnect. Those bind a role via connection.setState.
  }

  onClose(conn) {
    const role = conn.state?.role;
    if (role !== 'player') return; // spectators and unbound sockets: nothing to announce
    const playerId = conn.state.playerId;
    // Only announce if no other live socket still represents this player
    // (e.g. a reconnect landed before the old socket's close event).
    const stillConnected = this.connectionForPlayer(playerId, conn.id);
    if (stillConnected) return;
    const player = this.game?.players?.find((p) => p.id === playerId);
    if (player) this.broadcast({ type: 'playerDisconnected', playerName: player.name });
  }

  // ---------- message dispatch ----------

  // PartyServer passes (connection, message); PartyKit passed (message, sender).
  async onMessage(sender, message) {
    if(publicMode(this.env)){
      const budget=socketBudget(sender.state,message);
      if(budget.close)return sender.close(budget.close,'Message limit');
      sender.setState(budget.state);
    }
    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return this.sendTo(sender, { type: 'error', message: 'Invalid JSON' });
    }
    const { type, ackId, payload } = msg || {};
    // Own keys only (F34): 'toString', 'constructor', '__proto__' and other
    // Object.prototype names are unknown types, answered like any other.
    const handler = typeof type === 'string' && Object.hasOwn(HANDLERS, type) ? HANDLERS[type] : null;
    if (!handler) return this.ack(sender, ackId, false, `Unknown message type: ${String(type)}`);
    // Shape-check and sanitise the payload before any game code sees it.
    const checked = validate(type, payload);
    if (!checked.ok) return this.ack(sender, ackId, false, checked.error);
    try {
      await handler.call(this, sender, checked.payload, ackId);
    } catch (err) {
      console.error(`[clubcatan] handler ${type} threw`, err);
      this.ack(sender, ackId, false, err?.message || 'Internal error');
    }
  }

  // ---------- connection roles (hibernation-safe) ----------

  bindPlayer(conn, playerId) {
    conn.setState({ ...(conn.state?._guestBudget?{_guestBudget:conn.state._guestBudget}:{}), role: 'player', playerId });
  }

  bindSpectator(conn, name) {
    conn.setState({ ...(conn.state?._guestBudget?{_guestBudget:conn.state._guestBudget}:{}), role: 'spectator', name });
  }

  playerIdOf(conn) {
    return conn.state?.role === 'player' ? conn.state.playerId : null;
  }

  /** Live connection for a player, optionally ignoring one connection id. */
  connectionForPlayer(playerId, exceptConnId = null) {
    for (const conn of this.getConnections()) {
      if (conn.id === exceptConnId) continue;
      if (conn.state?.role === 'player' && conn.state.playerId === playerId) return conn;
    }
    return null;
  }

  spectatorCount() {
    let n = 0;
    for (const conn of this.getConnections()) if (conn.state?.role === 'spectator') n++;
    return n;
  }

  // ---------- helpers ----------

  sendTo(conn, data) {
    try {
      conn.send(JSON.stringify(data));
    } catch (err) {
      // Socket closed between getConnections() and send(); harmless.
      console.warn('[clubcatan] send failed', err?.message);
    }
  }

  ack(conn, ackId, ok, resultOrError) {
    if (!ackId) return;
    const body = ok
      ? { type: '_ack', ackId, ok: true, result: resultOrError }
      : { type: '_ack', ackId, ok: false, error: resultOrError };
    this.sendTo(conn, body);
  }

  // Object-taking wrapper over PartyServer's string `broadcast(message, exclude)`.
  broadcast(data) {
    super.broadcast(JSON.stringify(data));
  }

  sendToPlayer(playerId, data) {
    const conn = this.connectionForPlayer(playerId);
    if (conn) this.sendTo(conn, data);
  }

  // Private, terminal trade outcomes follow the persisted resource snapshot.
  sendTradeOutcome(playerId,offer,status) {
    if(playerId&&offer)this.sendToPlayer(playerId,{type:'tradeReceipt',tradeId:offer.id,role:'proposer',status});
  }

  /**
   * If the longest-road / largest-army holder changed after a GameLogic call,
   * emit a single `achievementChanged` event for all clients. Both `prior` and
   * `next` are player indices (or null). We convert to player IDs so the
   * client doesn't need to know the player array order.
   */
  maybeBroadcastAchievement(kind, prior, next) {
    if (prior === next) return;
    const indexToId = (idx) => (idx == null ? null : this.game.players[idx]?.id ?? null);
    this.broadcast({
      type: 'achievementChanged',
      kind,
      previousHolderId: indexToId(prior),
      newHolderId: indexToId(next),
    });
  }

  /** Send every connected socket the view its role is entitled to. */
  broadcastGameState() {
    if (!this.game) return;
    // Spectators get the null-viewer view — all player hands/dev cards
    // appear as counts only, myIndex is -1. Computed once, shared.
    let spectatorView = null;
    for (const conn of this.getConnections()) {
      const role = conn.state?.role;
      if (role === 'player') {
        this.sendTo(conn, { type: 'gameState', state: GameLogic.getPlayerView(this.game, conn.state.playerId) });
      } else if (role === 'spectator') {
        spectatorView ??= { ...GameLogic.getPlayerView(this.game, '__spectator__'), spectator: true };
        this.sendTo(conn, { type: 'gameState', state: spectatorView });
      }
    }
  }

  requirePlayer(conn, ackId) {
    const playerId = this.playerIdOf(conn);
    if (!playerId) {
      this.ack(conn, ackId, false, 'Not in a game');
      return null;
    }
    return playerId;
  }

  requireGame(conn, ackId) {
    if (!this.game) {
      this.ack(conn, ackId, false, 'Game not found');
      return null;
    }
    return this.game;
  }

  /**
   * The host is whoever created the room. `hostId` is stable; `players[0]`
   * is not, because startGame shuffles seat order. Games persisted before
   * hostId existed fall back to the first seat.
   */
  isHost(game, playerId) {
    return (game.hostId ?? game.players[0]?.id) === playerId;
  }
}

// ============================================================================
// HANDLERS — one per legacy Socket.io event
// ============================================================================

const HANDLERS = {
  // --------------------------------------------------------------------------
  // LOBBY
  // --------------------------------------------------------------------------

  async createGame(conn, { playerName, isExtended = false, enableSpecialBuild = false, settings = {}, mode, modeVersion = 1, modules, moduleVersion, creationTicket }, ackId) {
    if (this.game) return this.ack(conn, ackId, false, 'A game already exists in this room');
    if(publicMode(this.env)){
      if(!(await verifyCreationTicket(this.env.ROOM_ADMISSION_SECRET,this.name,creationTicket)))
        return this.ack(conn,ackId,false,'ROOM_CHALLENGE');
      // Re-check after async crypto and schedule recovery before claiming a
      // slot. If the worker dies before persist(), the alarm releases it.
      if(this.game)return this.ack(conn,ackId,false,'A game already exists in this room');
      await this.ctx.storage.setAlarm(Date.now()+120_000);
      if(!(await claimRoom(this.env,this.name,creationTicket)))
        return this.ack(conn,ackId,false,'ROOM_CHALLENGE');
      if(this.game)return this.ack(conn,ackId,false,'A game already exists in this room');
    }
    const playerId = crypto.randomUUID();
    const secret = crypto.randomUUID();
    this.game = GameLogic.createGame(
      this.name,
      { id: playerId, name: playerName, secret },
      isExtended,
      enableSpecialBuild,
      settings,
      mode,
      modeVersion,
      modules,
      moduleVersion
    );
    this.game.createdAt = Date.now();
    this.historyMeta = null;
    this.bindPlayer(conn, playerId);
    await this.persist();
    this.ack(conn, ackId, true, {
      gameCode: this.name,
      playerId,
      secret,
      gameState: GameLogic.getPlayerView(this.game, playerId),
    });
  },

  async joinGame(conn, { playerName, joinToken, modeVersion, moduleVersion }, ackId) {
    const game = this.requireGame(conn, ackId);
    if (!game) return;
    if ((needsModeVersion(game)&&modeVersion!==game.modeVersion)||!canReadModules(game,moduleVersion)) return this.ack(conn,ackId,false,'Refresh to play this expansion');

    // Idempotent join (U53): the phone sends a per-room token it keeps in
    // localStorage. If that token already holds a seat (an earlier join whose
    // reply was lost, or a player who cleared their session), hand the same
    // seat back instead of creating a ghost duplicate.
    if (joinToken) {
      const existing = game.players.find((p) => p.joinToken && p.joinToken === joinToken);
      if (existing) {
        if (!existing.secret) existing.secret = crypto.randomUUID();
        for (const other of this.getConnections()) {
          if (other.id !== conn.id && other.state?.role === 'player' && other.state.playerId === existing.id) {
            other.setState(publicMode(this.env)?{_guestBudget:other.state?._guestBudget,_guestConnectedAt:Date.now()}:null);
          }
        }
        this.bindPlayer(conn, existing.id);
        await this.persist();
        return this.ack(conn, ackId, true, {
          gameCode: this.name,
          playerId: existing.id,
          secret: existing.secret,
          rejoined: true,
          gameState: GameLogic.getPlayerView(game, existing.id),
        });
      }
    }

    const playerId = crypto.randomUUID();
    const secret = crypto.randomUUID();
    const result = GameLogic.addPlayer(game, { id: playerId, name: playerName, secret, joinToken });
    if (!result.success) {
      // Signal to the client that spectating is a possibility when a join is
      // rejected because the game has already started. The client shows a
      // "Spectate instead?" prompt when it sees this code.
      const reason = result.error === 'Game already started' ? 'already_started' : undefined;
      return this.ack(conn, ackId, false, reason ? `already_started: ${result.error}` : result.error);
    }
    this.bindPlayer(conn, playerId);
    await this.persist();
    this.ack(conn, ackId, true, {
      gameCode: this.name,
      playerId,
      secret,
      gameState: GameLogic.getPlayerView(game, playerId),
    });
    this.broadcast({ type: 'playerJoined', playerName });
    this.broadcastGameState();
  },

  async addBot(conn,{slot,difficulty},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    if(!this.isHost(game,playerId))return this.ack(conn,ackId,false,'Only host can manage bots');
    const botId=crypto.randomUUID();
    const r=GameLogic.addPlayer(game,{id:botId,name:`Bot ${slot+1}`,secret:crypto.randomUUID(),colorIndex:slot,botDifficulty:difficulty});
    if(!r.success)return this.ack(conn,ackId,false,r.error);
    await this.persist();
    this.broadcastGameState();
    this.ack(conn,ackId,true,{playerId:botId});
  },

  async changeBot(conn,{playerId:botId,difficulty},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    if(!this.isHost(game,playerId))return this.ack(conn,ackId,false,'Only host can manage bots');
    if(game.phase!=='waiting')return this.ack(conn,ackId,false,'Game already started');
    const bot=game.players.find(p=>p.id===botId&&p.botDifficulty);
    if(!bot)return this.ack(conn,ackId,false,'Bot not found');
    bot.botDifficulty=difficulty;
    await this.persist();
    this.broadcastGameState();
    this.ack(conn,ackId,true,{});
  },

  async removeBot(conn,{playerId:botId},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    if(!this.isHost(game,playerId))return this.ack(conn,ackId,false,'Only host can manage bots');
    if(!game.players.some(p=>p.id===botId&&p.botDifficulty))return this.ack(conn,ackId,false,'Bot not found');
    const r=GameLogic.removePlayer(game,botId);
    if(!r.success)return this.ack(conn,ackId,false,r.error);
    await this.persist();
    this.broadcastGameState();
    this.ack(conn,ackId,true,{});
  },

  /** Host changes the table rules before Start (Phase 2.5). */
  async updateSettings(conn, { settings }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.updateSettings(game, playerId, settings);
    if (!result.success) return this.ack(conn, ackId, false, result.error);
    await this.persist();
    this.ack(conn, ackId, true, { settings: result.settings });
    const by = game.players.find((p) => p.id === playerId)?.name ?? 'The host';
    this.broadcast({ type: 'settingsChanged', by, settings: result.settings });
    this.broadcastGameState();
  },

  /**
   * Leave the lobby for good (F04). Only before the game starts — once seats
   * are dealt, leaving is client-side only and the seat waits for a rejoin.
   */
  async leaveGame(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const leaving = game.players.find((p) => p.id === playerId);
    const result = GameLogic.removePlayer(game, playerId);
    if (!result.success) return this.ack(conn, ackId, false, result.error);
    conn.setState(publicMode(this.env)?{_guestBudget:conn.state?._guestBudget,_guestConnectedAt:Date.now()}:null);
    if (result.empty) {
      // Nobody left: forget the room so the code can be reused.
      await this.ctx.storage.deleteAll();
      this.game = null;
      this.historyMeta = null;
      if(this.env?.ROOM_QUOTA) {
        try { await releaseRoom(this.env,this.name); }
        catch { await this.ctx.storage.setAlarm(Date.now()+60_000); }
      }
      return this.ack(conn, ackId, true, { left: true });
    }
    await this.persist();
    this.ack(conn, ackId, true, { left: true });
    this.broadcast({ type: 'playerLeft', playerName: leaving?.name ?? 'A player' });
    this.broadcastGameState();
  },

  async joinAsSpectator(conn, { playerName, modeVersion, moduleVersion }, ackId) {
    const game = this.requireGame(conn, ackId);
    if (!game) return;
    if ((needsModeVersion(game)&&modeVersion!==game.modeVersion)||!canReadModules(game,moduleVersion)) return this.ack(conn,ackId,false,'Refresh to play this expansion');
    if (game.phase === 'waiting') {
      return this.ack(conn, ackId, false, 'Game has not started yet — join as a player instead');
    }
    // Idempotent for a reloading spectator: re-binding the same socket does not
    // consume another slot or re-announce.
    const alreadySpectating = conn.state?.role === 'spectator';
    if (!alreadySpectating && this.spectatorCount() >= ClubCatanServer.MAX_SPECTATORS) {
      return this.ack(conn, ackId, false, 'Spectator slots are full');
    }
    this.bindSpectator(conn, playerName);
    const view = GameLogic.getPlayerView(game, '__spectator__');
    this.ack(conn, ackId, true, {
      gameCode: this.name,
      gameState: { ...view, spectator: true },
    });
    if (!alreadySpectating) this.broadcast({ type: 'spectatorJoined', name: playerName });
    await this.armRoomAlarm();
  },

  async reconnect(conn, { playerId, secret, modeVersion, moduleVersion }, ackId) {
    const game = this.requireGame(conn, ackId);
    if (!game) return;
    if ((needsModeVersion(game)&&modeVersion!==game.modeVersion)||!canReadModules(game,moduleVersion)) return this.ack(conn,ackId,false,'Refresh to play this expansion');
    const player = game.players.find((p) => p.id === playerId);
    if (!player || player.botDifficulty) return this.ack(conn, ackId, false, 'Player not found in game');
    // Player IDs are public (every view carries them), so the seat is guarded
    // by a per-seat secret handed out once, at create/join.
    let mintedSecret = null;
    if (player.secret) {
      if (secret !== player.secret) return this.ack(conn, ackId, false, 'Invalid seat secret');
    } else {
      // Game persisted before secrets existed: the first reconnect claims the
      // seat and mints its secret; from then on it is required.
      if(publicMode(this.env))return this.ack(conn,ackId,false,'Invalid seat secret');
      mintedSecret = crypto.randomUUID();
      player.secret = mintedSecret;
      await this.persist();
    }
    // A stale socket for the same player (phone woke up, old socket not yet
    // closed) loses its binding so it can no longer act for this player.
    for (const other of this.getConnections()) {
      if (other.id !== conn.id && other.state?.role === 'player' && other.state.playerId === playerId) {
        other.setState(publicMode(this.env)?{_guestBudget:other.state?._guestBudget,_guestConnectedAt:Date.now()}:null);
      }
    }
    this.bindPlayer(conn, playerId);
    this.ack(conn, ackId, true, {
      gameState: GameLogic.getPlayerView(game, playerId),
      ...(mintedSecret ? { secret: mintedSecret } : {}),
    });
    this.broadcast({ type: 'playerReconnected', playerName: player.name });
    await this.armRoomAlarm();
  },

  // --------------------------------------------------------------------------
  // GAME FLOW
  // --------------------------------------------------------------------------

  async startGame(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    if (!this.isHost(game, playerId)) return this.ack(conn, ackId, false, 'Only host can start the game');
    const result = GameLogic.startGame(game);
    if (result.success) {
      this.broadcast({ type: 'gameStarted', turnOrder: result.turnOrder });
      await this.persist({type:'gameStarted',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async shuffleBoard(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    if (!this.isHost(game, playerId)) return this.ack(conn, ackId, false, 'Only host can shuffle the board');
    const result = GameLogic.shuffleBoard(game);
    if (result.success) {
      this.broadcast({ type: 'boardShuffled' });
      await this.persist();
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  // --------------------------------------------------------------------------
  // TURN ACTIONS
  // --------------------------------------------------------------------------

  async rollDice(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.rollDice(game, playerId);
    if (result.success) {
      this.broadcast({ type: 'diceRolled', roll: result.roll, playerId, ...(result.raid?{raid:result.raid}:{}) });

      if (result.resourceGains) {
        const allGains = [];
        game.players.forEach((player, idx) => {
          const gains = result.resourceGains[idx];
          const hasGains = Object.values(gains).some((v) => v > 0);
          if (hasGains) {
            allGains.push({ playerId: player.id, playerName: player.name, playerIndex: idx, gains });
          }
        });
        if (allGains.length > 0) {
          this.broadcast({ type: 'resourcesDistributed', fromRoll: result.roll.total, allGains });
          allGains.forEach((gain) => {
            this.sendToPlayer(gain.playerId, {
              type: 'resourcesReceived',
              gains: gain.gains,
              fromRoll: result.roll.total,
            });
          });
        }
      }
      if (result.robberRested) {
        // House rule: a 7 in the opening rounds doesn't move the robber.
        this.broadcast({ type: 'robberRested', playerId });
      }
      if (result.shortages?.length) {
        // The bank couldn't pay everyone (F12); say so instead of leaving
        // players wondering why a roll paid nothing.
        this.broadcast({ type: 'bankShortage', fromRoll: result.roll.total, shortages: result.shortages });
      }
      await this.persist({type:'diceRolled',playerId,total:result.roll.total,gains:result.resourceGains});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async discardCards(conn, { resources }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.discardCards(game, playerId, resources);
    if (result.success) {
      await this.persist({type:'cardsDiscarded',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async moveRobber(conn, { hexKey, stealFromPlayerId }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.moveRobber(game, playerId, hexKey, stealFromPlayerId);
    if (result.success) {
      this.broadcast({ type: 'robberMoved', hexKey });
      if (result.stolenInfo) {
        const { resource, thief, thiefName, victim, victimName } = result.stolenInfo;
        this.sendToPlayer(thief, { type: 'stealResult', variant: 'stole', resource, otherPlayer: victimName });
        this.sendToPlayer(victim, { type: 'stealResult', variant: 'stolen', resource, otherPlayer: thiefName });
      }
      await this.persist({type:'robberMoved',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  // --------------------------------------------------------------------------
  // BUILDING
  // --------------------------------------------------------------------------

  async placeSettlement(conn, { vertexKey }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const priorLongestRoad = game.longestRoadPlayer;
    const result = GameLogic.placeSettlement(game, playerId, vertexKey);
    if (result.success) {
      this.broadcast({ type: 'settlementPlaced', vertexKey, playerId });
      // A settlement can cut someone's road and move Longest Road (F06).
      this.maybeBroadcastAchievement('longestRoad', priorLongestRoad, game.longestRoadPlayer);
      await this.persist({type:'settlementPlaced',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async placeRoad(conn, { edgeKey }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const priorLongestRoad = game.longestRoadPlayer;
    // Setup vs. main-game placement is derived from game.phase on the server.
    const result = GameLogic.placeRoad(game, playerId, edgeKey);
    if (result.success) {
      this.broadcast({ type: 'roadPlaced', edgeKey, playerId });
      this.maybeBroadcastAchievement('longestRoad', priorLongestRoad, game.longestRoadPlayer);
      await this.persist({type:'roadPlaced',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async upgradeToCity(conn, { vertexKey }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.upgradeToCity(game, playerId, vertexKey);
    if (result.success) {
      this.broadcast({ type: 'cityBuilt', vertexKey, playerId });
      await this.persist({type:'cityBuilt',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async surveySite(conn, {siteId}, ackId) {
    const playerId=this.requirePlayer(conn,ackId);
    const game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    const result=GameLogic.surveySite(game,playerId,siteId);
    if(result.success){
      // Persist the reveal, cost and score before sending any hidden content.
      await this.persist({type:'siteSurveyed',playerId,siteId:result.siteId});
      this.broadcast({type:'siteSurveyed',playerId,siteId:result.siteId,islandType:result.type,resource:result.resource,point:result.point});
      this.broadcastGameState();
    }
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  async fulfillContract(conn, {contractId}, ackId) {
    const playerId=this.requirePlayer(conn,ackId);
    const game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    const result=GameLogic.fulfillContract(game,playerId,contractId);
    if(result.success){
      await this.persist({type:'contractFulfilled',playerId,contractId:result.contractId});
      this.broadcastGameState();
    }
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  async buildFacility(conn,{output},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    const result=GameLogic.buildFacility(game,playerId,output);
    if(result.success){await this.persist({type:'facilityBuilt',playerId});this.broadcastGameState();}
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  async runFacility(conn,{},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    const result=GameLogic.runFacility(game,playerId);
    if(result.success){await this.persist({type:'facilityRun',playerId});this.broadcastGameState();}
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  async developCity(conn, {vertexKey,project}, ackId) {
    const playerId=this.requirePlayer(conn,ackId);
    const game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    const result=GameLogic.developCity(game,playerId,vertexKey,project);
    if(result.success){
      this.broadcast({type:'cityDeveloped',vertexKey:result.vertexKey,project:result.project,playerId});
      await this.persist({type:'cityDeveloped',playerId,project:result.project});
      this.broadcastGameState();
    }
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  // --------------------------------------------------------------------------
  // DEV CARDS
  // --------------------------------------------------------------------------

  async buyDevCard(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.buyDevCard(game, playerId);
    if (result.success) {
      await this.persist({type:'devCardBought',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async playDevCard(conn, { cardType, params }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const priorLargestArmy = game.largestArmyPlayer;
    const result = GameLogic.playDevCard(game, playerId, cardType, params);
    if (result.success) {
      // What the card did, so every phone can say it (U34).
      this.broadcast({ type: 'devCardPlayed', cardType, playerId, ...(result.played ?? {}) });
      this.maybeBroadcastAchievement('largestArmy', priorLargestArmy, game.largestArmyPlayer);
      await this.persist({type:'devCardPlayed',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  // --------------------------------------------------------------------------
  // TRADING
  // --------------------------------------------------------------------------

  async bankTrade(conn, { giveResource, giveAmount, getResource }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.bankTrade(game, playerId, giveResource, giveAmount, getResource);
    if (result.success) {
      await this.persist({type:giveAmount===2||giveAmount===3?'portTrade':'bankTrade',playerId});
      // Only a successful maritime trade through an owned port dispatches
      // a decorative ship. The animation discloses no resource-card counts.
      if (giveAmount===2 || giveAmount===3) {
        const seat=game.players.findIndex(p=>p.id===playerId);
        const port=GameLogic.getPlayerPorts(game,seat).find(p=>giveAmount===2?p.resource===giveResource:p.resource===null);
        const portIndex=game.ports?.indexOf(port) ?? -1;
        if(portIndex>=0)this.broadcast({type:'portTrade',portIndex,playerId});
      }
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async proposeTrade(conn, { offer, request, timeoutSeconds=0 }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.proposeTrade(game, playerId, offer, request);
    if (result.success) {
      identifyTrade(game,crypto.randomUUID(),timeoutSeconds);
      this.broadcast({ type: 'tradeProposed', from: playerId, offer, request });
      await this.persist({type:'tradeProposed',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async respondToTrade(conn, { accept, tradeId }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    if(await this.expireTradeIfNeeded())return this.ack(conn,ackId,false,'Trade offer expired');
    const active=checkTrade(game,tradeId);
    if(!active.success)return this.ack(conn,ackId,false,active.error);
    if(game.tradeOffer.responses?.[playerId])return this.ack(conn,ackId,false,'You already responded to this offer');
    const offer=game.tradeOffer;
    const counterpartyId=game.players[offer.from]?.id;
    const receipts=accept?tradeReceipts(game,playerId):[];
    const result = GameLogic.respondToTrade(game, playerId, accept);
    if (result.success) {
      this.broadcast({
        type: result.traded ? 'tradeAccepted' : 'tradeDeclined',
        by: playerId,
      });
      const terminal=!game.tradeOffer;
      await this.persist({type:result.traded?'tradeAccepted':'tradeDeclined',playerId,counterpartyId});
      this.broadcastGameState();
      if(result.traded)for(const receipt of receipts)this.sendToPlayer(receipt.playerId,receipt.message);
      else if(terminal)this.sendTradeOutcome(counterpartyId,offer,'declined');
    } else if (result.voided) {
      // The proposer no longer holds the offered cards. The engine left the
      // game untouched; clearing the offer is a server decision, applied here
      // so it is saved and every client drops the dialog together (F08).
      const proposer = game.players[game.tradeOffer?.from]?.name ?? 'The proposer';
      game.tradeOffer = null;
      this.broadcast({ type: 'tradeVoided', reason: `${proposer} no longer has the cards` });
      await this.persist({type:'tradeVoided',playerId});
      this.broadcastGameState();
      this.sendTradeOutcome(counterpartyId,offer,'voided');
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async counterTrade(conn,{tradeId,offer,request},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    if(await this.expireTradeIfNeeded())return this.ack(conn,ackId,false,'Trade offer expired');
    const result=counterTrade(game,playerId,tradeId,offer,request);
    if(result.success){
      await this.persist({type:'tradeProposed',playerId});
      this.broadcastGameState();
    }
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  async resolveCounter(conn,{tradeId,counterPlayerId,accept},ackId){
    const playerId=this.requirePlayer(conn,ackId),game=this.requireGame(conn,ackId);
    if(!playerId||!game)return;
    if(await this.expireTradeIfNeeded())return this.ack(conn,ackId,false,'Trade offer expired');
    const offer=game.tradeOffer;
    const receipts=accept?tradeReceipts(game,counterPlayerId,true):[];
    const result=resolveCounter(game,playerId,tradeId,counterPlayerId,accept);
    if(result.success){
      if(result.traded)this.broadcast({type:'tradeAccepted',by:counterPlayerId});
      const terminal=!game.tradeOffer;
      await this.persist({type:result.traded?'tradeAccepted':'tradeDeclined',playerId:result.traded?counterPlayerId:playerId,counterpartyId:result.traded?playerId:null});
      this.broadcastGameState();
      if(result.traded)for(const receipt of receipts)this.sendToPlayer(receipt.playerId,receipt.message);
      else if(terminal)this.sendTradeOutcome(playerId,offer,'declined');
    }
    this.ack(conn,ackId,result.success,result.success?result:result.error);
  },

  async cancelTrade(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.cancelTrade(game, playerId);
    if (result.success) {
      this.broadcast({ type: 'tradeCancelled' });
      await this.persist({type:'tradeCancelled',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  // --------------------------------------------------------------------------
  // TURN MANAGEMENT
  // --------------------------------------------------------------------------
  // (Setup turns advance automatically inside GameLogic.placeRoad; there is no
  // client-callable advanceSetup any more.)

  async endTurn(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const result = GameLogic.endTurn(game, playerId);
    if (result.success) {
      if (result.specialBuildingPhase) {
        this.broadcast({
          type: 'specialBuildingPhaseStarted',
          playerId,
          currentBuilder: game.players[game.specialBuildIndex]?.id,
        });
      } else {
        this.broadcast({ type: 'turnEnded', playerId });
      }
      await this.persist({type:'turnEnded',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  async endSpecialBuild(conn, _payload, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const turnOwnerId = game.players[game.currentPlayerIndex]?.id;
    const result = GameLogic.endSpecialBuild(game, playerId);
    if (result.success) {
      if (result.specialBuildingPhaseEnded) {
        this.broadcast({ type: 'specialBuildingPhaseEnded' });
        // The turn that ended belongs to the player who rolled, not to the
        // last Special Building slot (F31).
        this.broadcast({ type: 'turnEnded', playerId: turnOwnerId });
      } else {
        this.broadcast({
          type: 'specialBuildNext',
          currentBuilder: game.players[game.specialBuildIndex]?.id,
        });
      }
      await this.persist({type:'specialBuildEnded',playerId});
      this.broadcastGameState();
    }
    this.ack(conn, ackId, result.success, result.success ? result : result.error);
  },

  // --------------------------------------------------------------------------
  // QUERIES
  // --------------------------------------------------------------------------

  /** Same read permissions as the room's board; no per-seat secrets or hands. */
  async getHistory(conn,{before},ackId) {
    if(!['player','spectator'].includes(conn.state?.role))return this.ack(conn,ackId,false,'Not in a game');
    const game=this.requireGame(conn,ackId);
    if(!game)return;
    const meta=this.historyMeta;
    const {start,end}=historyPageBounds(meta,before);
    const keys=Array.from({length:Math.max(0,end-start+1)},(_,i)=>historyKey(start+i));
    const stored=keys.length?await this.ctx.storage.get(keys):new Map();
    const records=keys.map(k=>stored.get(k)).filter(Boolean);
    this.ack(conn,ackId,true,{
      records,latest:meta?.last??0,first:meta?.first??1,
      hasMore:!!meta&&start>meta.first,partial:meta?.partial??true,
      stats:game.phase==='finished'?meta?.stats??null:null,
    });
  },

  async getPlayersOnHex(conn, { hexKey }, ackId) {
    const playerId = this.requirePlayer(conn, ackId);
    const game = this.requireGame(conn, ackId);
    if (!playerId || !game) return;
    const playerIdx = game.players.findIndex((p) => p.id === playerId);
    const playerIndices = GameLogic.getPlayersOnHex(game, hexKey, playerIdx);
    const players = playerIndices.map((idx) => ({
      id: game.players[idx].id,
      name: game.players[idx].name,
      hasResources: Object.values(game.players[idx].resources).reduce((a, b) => a + b, 0) > 0,
    }));
    this.ack(conn, ackId, true, { players });
  },

  // --------------------------------------------------------------------------
  // LIVENESS
  // --------------------------------------------------------------------------

  /** No-op round trip. Clients ping while visible to detect half-open sockets. */
  ping(conn, _payload, ackId) {
    this.ack(conn, ackId, true, { now: Date.now() });
  },

  // --------------------------------------------------------------------------
  // CHAT
  // --------------------------------------------------------------------------

  async chatMessage(conn, { message }, _ackId) {
    const playerId = this.playerIdOf(conn);
    if (!playerId || !this.game) return;
    const player = this.game.players.find((p) => p.id === playerId);
    if (!player) return;
    this.broadcast({
      type: 'chatMessage',
      playerName: player.name,
      playerColor: player.color,
      message,
      timestamp: Date.now(),
    });
  },
};

// ============================================================================
// WORKER ENTRYPOINT
// ============================================================================

/**
 * `/parties/main/<ROOM>` → the room's Durable Object (WebSocket upgrade or HTTP).
 * Everything else → static client assets (wrangler.jsonc `assets`, SPA fallback).
 * `run_worker_first: ["/parties/*"]` in wrangler.jsonc guarantees the socket
 * path reaches this handler instead of the asset router.
 */
export default {
  async fetch(request, env) {
    const denied = await previewAccess(request, env);
    if (denied) return denied;
    const admission = await publicAdmission(request,env);
    if(admission)return admission;
    // Never let an alternate PartyServer path expose the internal quota binding.
    if(publicMode(env)&&!/^\/parties\/main\/[A-HJ-KM-NP-RT-Z2-46-9]{4,8}$/.test(new URL(request.url).pathname))return env.ASSETS.fetch(request);
    return (await routePartykitRequest(request, env)) || env.ASSETS.fetch(request);
  },
};
