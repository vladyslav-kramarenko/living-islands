import './trade-desk.css';
import {tr, phrase, useLanguage, LanguageSwitch} from '../lib/i18n.jsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArtPreference, useArtAsset } from '../lib/art-preference.jsx';
import { PROP_PHOTOS } from '../lib/realistic-art.js';
import { SCOUT_SHIP_PHOTOS } from '../lib/maritime-art.js';
import { CITY_PROJECTS } from '../../../shared/citadel-rules.js';
import { MotionPreference } from '../lib/motion-preference.jsx';
import { TurnClockBadge, TurnAlertPreference, useTurnAlerts } from '../lib/turn-clock-ui.jsx';
import { useGameStore } from '../stores/gameStore';
import { friendlyError } from '../lib/partykit-client';
import { BottomNav, Button, Card, Chip, FactionStripe, PlayerAvatar, ResourceHUD } from '../components/ui';
import { Icons, ResourceIcons } from '../components/ui/icons';
import { TradePreferences, TradeCountdown, useTradePreferences } from '../components/TradePreferences';
import { tradeShortfall, wantedTrade } from '../lib/trade-preferences.js';
import { HexBoard, OceanDeskBackground } from '../components/board/HexBoard';
import { HistoryPanel } from '../components/HistoryPanel';
import { CitadelHUD } from '../components/CitadelHUD';
import { NatureHUD } from '../components/NatureHUD';
import { DiscoveryHUD } from '../components/DiscoveryHUD';
import { IndustryHUD } from '../components/IndustryHUD';
import { DynastyHUD } from '../components/DynastyHUD';
import { TerrainHexBadge } from '../components/board/TerrainSymbol';
import { canPlaceSettlement, canPlaceRoad, BUILDING_COSTS } from '../../../shared/gameLogic.js';
import { isArchipelago, isCitadel, isSea, routeKindForEdge } from '../../../shared/expansion-rules.js';
import { isVertexOnEdge } from '../lib/hex-math';
import { RESOURCE_LABELS, colorSeat, factionBgForSeat, factionForSeat, findWinner, shouldShowTradeDialog, buildTargets } from '../lib/game-ui';

const RESOURCE_ORDER = ['brick', 'lumber', 'wool', 'grain', 'ore'];
const RESOURCE_TINTS = {
  brick: 'secondary',
  lumber: 'primary',
  wool: 'primary',
  grain: 'tertiary',
  ore: 'neutral',
};

export function Board({ roomCode, playerId, client, onLeave, spectator = false, connection = { status: 'open', bound: true } }) {
  useLanguage();
  const game = useGameStore((s) => s.game);
  const pushNotification = useGameStore((s) => s.pushNotification);
  const pendingSteal = useGameStore((s) => s.pendingSteal);
  const clearPendingSteal = useGameStore((s) => s.clearPendingSteal);
  const [activeTab, setActiveTab] = useState('board');
  const tradeReceipt=useGameStore(s=>s.tradeReceipt);
  const dismissTradeReceipt=useGameStore(s=>s.dismissTradeReceipt);
  // An absent offer is not proof of settlement. Only the server's private
  // receipt closes the initiating player's marketplace on success.
  useEffect(()=>{
    if(tradeReceipt?.status==='completed'&&tradeReceipt.role==='proposer')
      setActiveTab(tab=>tab==='trade'?'board':tab);
  },[tradeReceipt?.id]);
  const [panelLayout,setPanelLayout]=useState(()=>{
    try{
      const saved=localStorage.getItem('islands-panel-layout');
      // Existing right-hand panel preference migrates to the new right rail.
      return saved==='side'?'right':['bottom','top','left','right'].includes(saved)?saved:'bottom';
    }catch{return 'bottom';}
  });
  useEffect(()=>{try{localStorage.setItem('islands-panel-layout',panelLayout);}catch{}},[panelLayout]);

  // Confirm Move (#7) — placements are PROVISIONAL on the client until Confirm.
  //
  //   Setup phase:  pendingSetup = { vertex: vKey, edge: eKey } holds the
  //                 player's provisional taps. Confirm fires placeSettlement,
  //                 then placeRoad; the server records each step in
  //                 `game.setupTurn` and advances the turn itself once the
  //                 road lands. Whether the settlement is already committed
  //                 is read from `game.setupTurn.settlement`, so a reload
  //                 mid-setup still shows the owed road (and the user can't
  //                 re-place the settlement while landing the road).
  //   Main phase:   pendingBuild = { kind: 'settlement'|'city'|'road', key }
  //                 One pending build at a time. Confirm fires the matching
  //                 server call. Dev-card / trade / end-turn paths still
  //                 fire immediately — only placements are two-step.
  const [pendingSetup, setPendingSetup] = useState({ vertex: null, edge: null });
  const [pendingBuild, setPendingBuild] = useState(null);

  // Server-side record of this setup turn. Non-null settlement means "placed,
  // road still owed". Only meaningful while phase === 'setup'.
  const committedSettlement = game?.phase === 'setup' ? game?.setupTurn?.settlement ?? null : null;
  // The vertex the pending road must touch: the committed one if it exists,
  // otherwise the provisional tap.
  const setupAnchor = committedSettlement ?? pendingSetup.vertex;

  // Pre-validated at the client: during setup, the pending road must share a
  // physical vertex with the (pending or committed) settlement. Drives the
  // Confirm button's enabled state.
  const setupAdjacencyOk = useMemo(() => {
    const { edge } = pendingSetup;
    if (!setupAnchor || !edge) return false;
    return isVertexOnEdge(setupAnchor, edge);
  }, [pendingSetup, setupAnchor]);

  // Steal chooser modal state: null | { hexKey, players: [{id,name,hasResources}] }
  const [stealChooser, setStealChooser] = useState(null);

  const me = useMemo(
    () => (spectator ? null : game?.players?.find((p) => p.id === playerId) ?? null),
    [game, playerId, spectator]
  );
  const players = game?.players ?? [];
  const currentIndex = game?.currentPlayerIndex ?? 0;
  const isMyTurn = !spectator && players[currentIndex]?.id === playerId;
  const phase = game?.phase ?? 'setup';
  const archipelago=isArchipelago(game);
  const turnPhase = game?.turnPhase ?? 'roll';
  const myIndex = spectator ? -1 : players.findIndex((p) => p.id === playerId);
  // The map owns its camera, but the toolbar is hosted in the fixed-width
  // header. This leaves a full, non-scrolling row for all player seats.
  const [mapToolsHost,setMapToolsHost]=useState(null);

  // When a 7 is rolled, the server sets `discardingPlayers` for anyone with
  // >7 cards. If I'm in that list, open the discard dialog.
  const myDiscardInfo = useMemo(() => {
    const list = game?.discardingPlayers ?? [];
    return list.find((d) => d.playerIndex === myIndex) ?? null;
  }, [game, myIndex]);

  const isRobberTurn = phase === 'playing' && isMyTurn && turnPhase === 'robber';

  // Corners and sides take taps only when a placement is possible: setup, or
  // the main phase after rolling. A stray tap during 'roll' used to create a
  // pending build that hid the Roll button (F40/U01).
  const canPlaceNow = isMyTurn && (phase === 'setup' || (phase === 'playing' && turnPhase === 'main'));

  // Robber mode: outline every hex the robber may go to. With the friendly
  // robber, hexes next to players with 2 points or fewer are left out.
  const robberHighlights = useMemo(() => {
    if (!isRobberTurn || !game?.hexes) return undefined;
    const blocked = new Set(game.robberBlocked ?? []);
    const hexes = {};
    for (const k of Object.keys(game.hexes)) if (k !== game.robber && !blocked.has(k) && !isSea(game.hexes[k])) hexes[k] = true;
    return { hexes };
  }, [isRobberTurn, game?.hexes, game?.robber, game?.robberBlocked]);

  const boardHighlights = useMemo(() => {
    if (isRobberTurn) return robberHighlights;
    if (!canPlaceNow) return undefined;
    return buildTargets(game,playerId,setupAnchor,committedSettlement);
  }, [game, canPlaceNow, isRobberTurn, robberHighlights, setupAnchor, committedSettlement, playerId]);

  // The board opens at the top. The scroll position used to carry over from
  // the lobby, hiding the top row of hexes under the header (U27).
  useEffect(() => { window.scrollTo(0, 0); }, []);

  // Clear pending placements whenever turn ownership or phase flips so a
  // pending ghost doesn't leak into someone else's turn after end-turn.
  // Before paint: a player's first tap must not race a deferred passive
  // effect that clears their new selection on the turn-ownership change.
  useLayoutEffect(() => {
    setPendingSetup({ vertex: null, edge: null });
    setPendingBuild(null);
  }, [phase, currentIndex, spectator]);

  // -------- Actions -------------------------------------------------------

  // The seat is usable only while this socket is bound on the server. While
  // it isn't, every action is disabled and the pill explains why (U21).
  const online = !!connection?.bound;
  useTurnAlerts({ game, playerId, roomCode, ready: online && !spectator });
  const [tradePrefs,updateTradePrefs]=useTradePreferences(playerId,game,me,client,online,pushNotification);
  const ownCounters=game?.tradeOffer?.from===myIndex?Object.keys(game.tradeOffer.counters??{}).length:0;

  // One action at a time (U37): a second tap while a request is in flight is
  // ignored, including a double tap on the map dice. The ref blocks taps
  // before React re-renders.
  const inFlightRef = useRef(false);
  const rollGuardUntil = useRef(0);
  const [inFlight, setInFlight] = useState(false);
  const runAction = useCallback(async (fn) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setInFlight(true);
    try { await fn(); }
    finally {
      inFlightRef.current = false;
      setInFlight(false);
    }
  }, []);
  const locked = inFlight || !online;

  const rollDice = () => runAction(async () => {
    rollGuardUntil.current = Date.now()+500;
    try { await client?.call('rollDice'); }
    catch (err) { pushNotification(friendlyError(err, tr("Roll failed"))); }
    finally { rollGuardUntil.current=Date.now()+500; }
  });

  const endTurn = () => runAction(async () => {
    try { await client?.call('endTurn'); }
    catch (err) { pushNotification(friendlyError(err, tr("Could not end turn"))); }
  });

  const doMoveRobber = useCallback(
    async (hexKey, stealFromPlayerId) => {
      try {
        await client.call('moveRobber', { hexKey, stealFromPlayerId });
      } catch (err) {
        pushNotification(friendlyError(err, tr("Cannot move robber there")));
      }
    },
    [client, pushNotification]
  );

  const onHexClick = useCallback(
    async (hexKey) => {
      if (!isRobberTurn || !client || Date.now()<rollGuardUntil.current || inFlightRef.current || isSea(game?.hexes?.[hexKey])) return;
      if (hexKey === game?.robber) {
        pushNotification(tr("Must move the robber to a different hex."));
        return;
      }
      if (game?.robberBlocked?.includes(hexKey)) {
        pushNotification(tr("Friendly robber: that hex touches a player with 2 points or fewer."));
        return;
      }
      try {
        const { players: targetable } = await client.call('getPlayersOnHex', { hexKey });
        const stealable = (targetable ?? []).filter((p) => p.hasResources);
        if (stealable.length === 0) {
          await doMoveRobber(hexKey);
        } else if (stealable.length === 1) {
          await doMoveRobber(hexKey, stealable[0].id);
        } else {
          setStealChooser({ hexKey, players: stealable });
        }
      } catch (err) {
        pushNotification(friendlyError(err, tr("Could not query hex")));
      }
    },
    [client, game, isRobberTurn, doMoveRobber, pushNotification]
  );

  // Vertex/edge clicks only update pending state. Server calls happen on Confirm.
  const onVertexClick = useCallback(
    (vKey, vertex) => {
      if (!client || !isMyTurn || Date.now()<rollGuardUntil.current || inFlightRef.current) return;
      if (phase === 'setup') {
        // Once the settlement is locked in on the server, vertex taps become
        // no-ops — the user is in road-only mode.
        if (committedSettlement || !canPlaceSettlement(game,playerId,vKey,true).valid) return;
        // Toggle: tap same vertex again to clear; tap different to replace.
        setPendingSetup((prev) =>
          prev.vertex === vKey ? { vertex: null, edge: null } : { vertex: vKey, edge: prev.edge && isVertexOnEdge(vKey,prev.edge) ? prev.edge : null }
        );
        return;
      }
      if (phase !== 'playing') return;
      if (turnPhase === 'robber' || turnPhase === 'discard') return;
      // Main phase: the highlighted target determines the placement, not a mode switch.
      const kind=boardHighlights?.vertices?.[vKey];
      if(kind==='city'){
        setPendingBuild((prev) =>
          prev?.kind === 'city' && prev.key === vKey
            ? null
            : { kind: 'city', key: vKey }
        );
        return;
      }
      if(kind==='settlement'){
        if(archipelago&&!canPlaceSettlement(game,playerId,vKey,false).valid)return;
        setPendingBuild((prev) =>
          prev?.kind === 'settlement' && prev.key === vKey
            ? null
            : { kind: 'settlement', key: vKey }
        );
      }
    },
    [client, isMyTurn, phase, turnPhase, committedSettlement, game, playerId, boardHighlights, archipelago]
  );

  const onEdgeClick = useCallback(
    (eKey) => {
      if (!client || !isMyTurn || Date.now()<rollGuardUntil.current || inFlightRef.current) return;
      if (phase === 'setup') {
        if (!setupAnchor || !isVertexOnEdge(setupAnchor,eKey) || !canPlaceRoad({...game,setupTurn:{settlement:setupAnchor}},playerId,eKey).valid) return;
        setPendingSetup((prev) =>
          prev.edge === eKey ? { ...prev, edge: null } : { ...prev, edge: eKey }
        );
        return;
      }
      if (phase !== 'playing') return;
      if (turnPhase === 'robber' || turnPhase === 'discard' || !boardHighlights?.edges?.[eKey]) return;
      if(archipelago&&!canPlaceRoad(game,playerId,eKey).valid)return;
      setPendingBuild((prev) =>
        prev?.kind === 'road' && prev.key === eKey ? null : { kind: 'road', key: eKey }
      );
    },
    [client, isMyTurn, phase, turnPhase, setupAnchor, game, playerId, boardHighlights, archipelago]
  );

  // ---- Confirm + Reset ---------------------------------------------------

  const resetPending = useCallback(() => {
    // Reset clears provisional taps only. A settlement already committed on
    // the server can't be un-placed; the user still owes a road.
    setPendingSetup({ vertex: null, edge: null });
    setPendingBuild(null);
  }, []);

  const confirmPlacement = useCallback(async () => {
    if (!client) return;
    if (phase === 'setup') {
      const { vertex, edge } = pendingSetup;

      // Step 1 — settlement (skipped if the server already has it, e.g. after
      // a failed road Confirm or a reload mid-turn).
      if (!committedSettlement) {
        if (!vertex) {
          pushNotification(tr("Tap a vertex for your settlement."));
          return;
        }
        if (!edge) {
          pushNotification(tr("Tap an adjacent edge for your road."));
          return;
        }
        if (!isVertexOnEdge(vertex, edge)) {
          pushNotification(tr("Road must connect to your new settlement."));
          return;
        }
        try {
          await client.call('placeSettlement', { vertexKey: vertex });
        } catch (err) {
          pushNotification(friendlyError(err, tr("Cannot place settlement there")));
          return;
        }
        // The gameState tick that follows carries setupTurn.settlement; from
        // here on the committed vertex is the anchor, not the local tap.
        setPendingSetup((prev) => ({ ...prev, vertex: null }));
      } else if (!edge) {
        pushNotification(tr("Settlement is placed. Tap an adjacent edge, then Confirm."));
        return;
      } else if (!isVertexOnEdge(committedSettlement, edge)) {
        pushNotification(tr("Road must connect to your new settlement."));
        return;
      }

      // Step 2 — road. The server validates adjacency against setupTurn and
      // advances the turn itself when it lands.
      try {
        await client.call('placeRoad', { edgeKey: edge });
      } catch (err) {
        setPendingSetup({ vertex: null, edge: null });
        pushNotification(friendlyError(err, tr("Road didn’t land — tap an adjacent edge.")));
        return;
      }
      setPendingSetup({ vertex: null, edge: null });
      return;
    }
    if (phase === 'playing' && pendingBuild) {
      const { kind, key } = pendingBuild;
      try {
        if (kind === 'settlement') await client.call('placeSettlement', { vertexKey: key });
        else if (kind === 'city') await client.call('upgradeToCity', { vertexKey: key });
        else if (kind === 'road') await client.call('placeRoad', { edgeKey: key });
        setPendingBuild(null);
      } catch (err) {
        pushNotification(friendlyError(err, tr("Cannot build")));
      }
    }
  }, [client, phase, pendingSetup, pendingBuild, committedSettlement, pushNotification]);

  // Composite object passed to HexBoard so it can draw ghost placements.
  const pendingForBoard = useMemo(() => {
    if (phase === 'setup') {
      // A committed settlement renders for real in the Building layer; only
      // the provisional tap gets a ghost.
      return {
        vertex: committedSettlement ? null : pendingSetup.vertex,
        edge: pendingSetup.edge,
        vertexKind: 'settlement',
        ownerIndex: myIndex,
      };
    }
    if (pendingBuild) {
      if (pendingBuild.kind === 'road') {
        return { edge: pendingBuild.key, ownerIndex: myIndex };
      }
      return { vertex: pendingBuild.key, vertexKind: pendingBuild.kind, ownerIndex: myIndex };
    }
    return null;
  }, [phase, pendingSetup, pendingBuild, myIndex, committedSettlement]);

  // The contextual controls use the same server-side confirmation path.
  // A committed setup settlement still owes a road, but cannot be cancelled.
  const hasPending = phase === 'setup'
    ? !!(pendingSetup.vertex || pendingSetup.edge || (isMyTurn && committedSettlement))
    : !!pendingBuild;
  const placementActions=canPlaceNow&&(pendingForBoard?.vertex||pendingForBoard?.edge)?{
    onConfirm:()=>runAction(confirmPlacement),onReset:resetPending,locked,busy:inFlight,
    confirmDisabled:phase==='setup'&&!(setupAnchor&&pendingSetup.edge&&setupAdjacencyOk)
  }:null;

  const onStealPicked = async (playerId) => {
    if (!stealChooser || !playerId) return;
    const hexKey = stealChooser.hexKey;
    setStealChooser(null);
    await doMoveRobber(hexKey, playerId);
  };

  const winner = phase === 'finished' ? findWinner(players, game?.winner) : null;
  const needsRoll = isMyTurn && phase === 'playing' && turnPhase === 'roll';
  const turnCaption = phase === 'finished' ? null : !isMyTurn
    ? phrase(`${players[currentIndex]?.name ?? '…'} is planning`, `Ходит ${players[currentIndex]?.name ?? '…'}`, `Ходить ${players[currentIndex]?.name ?? '…'}`)
    : tr("Your move");
  const showEndTurn=isMyTurn&&phase==='playing'&&turnPhase==='main'&&!hasPending&&!!game?.hasRolledThisTurn&&activeTab==='board';

  return (
    <main className="islands-shell" data-panel-layout={panelLayout} style={{ touchAction: 'pan-y' }}>
      <ConnectionPill online={online} />
      <OceanDeskBackground/>
      <header className="islands-header">
        <div className="islands-header-controls">
          <button type="button" aria-label={tr("Leave")} title={tr("Leave")} onClick={onLeave} className="islands-icon-button">
            <Icons.ArrowLeft size={20} />
          </button>
          <div className="islands-header-middle">
            {turnCaption?<span className="islands-current-turn" data-own-turn={isMyTurn} aria-live="polite" data-turn-caption="true" title={turnCaption}>{turnCaption}</span>:null}
            <div className="islands-map-tools-host" ref={setMapToolsHost}/>
          </div>
          <div className="islands-header-actions">
            <FullscreenToggle notify={pushNotification}/>
            <SettingsMenu onLeave={onLeave} roomCode={roomCode} panelLayout={panelLayout} setPanelLayout={setPanelLayout}/>
          </div>
        </div>

        <div className="islands-players" data-player-count={players.length}
          style={{'--player-count':Math.max(1,players.length)}} role="group" aria-label={tr("Players")}>
          {players.map((p, i) => (
            <PlayerPip key={p.id} player={p} seat={colorSeat(p, i)} dense={players.length>=4}
              isTurn={i === currentIndex && phase!=='finished'} isYou={p.id === playerId} />
          ))}
        </div>

        {spectator ? (
          <div className="mt-3 rounded-full bg-primary/10 text-primary text-[11px] font-extrabold uppercase tracking-[0.2em] px-4 py-1.5 text-center">{tr("Spectating — read only")} </div>
        ) : null}
      </header>

      <section className="islands-board-pane" inert={!online || undefined}>
        {game?.hexes ? (
          <div className="islands-map-container">
            <HexBoard
              game={game}
              playerId={playerId}
              pending={pendingForBoard}
              placementActions={placementActions}
              onVertexClick={canPlaceNow && !committedSettlement ? onVertexClick : undefined}
              onEdgeClick={canPlaceNow ? onEdgeClick : undefined}
              onHexClick={isRobberTurn ? onHexClick : undefined}
              highlights={boardHighlights}
              toolbarHost={mapToolsHost}
              rollControl={needsRoll ? <MapRollButton onRoll={rollDice} disabled={locked} busy={inFlight}/> : null}
            />
            <div className="island-module-tools"><NatureHUD game={game}/><DiscoveryHUD game={game} playerId={playerId} client={client} locked={locked||spectator}/><DynastyHUD game={game} playerId={playerId} client={client} locked={locked||spectator}/><IndustryHUD game={game} playerId={playerId} client={client} locked={locked||spectator}/></div>
            {showEndTurn?<ArmedEndTurn key={game?.turnNumber??currentIndex} onEndTurn={endTurn} disabled={locked} busy={inFlight}/>:null}
          </div>
        ) : (
          <EmptyBoard />
        )}
      </section>

      {/* Only current decisions belong in this dock. The roll prompt lives
          on the map; past results live in the history panel. */}
      <section className="islands-turn-pane">
        <TurnClockBadge game={game} playerId={playerId} />
        <CitadelHUD game={game} playerId={playerId} client={client} locked={locked}/>
        <TurnCard
          phase={phase}
          turnPhase={turnPhase}
          isMyTurn={isMyTurn}
          pendingSetup={pendingSetup}
          committedSettlement={committedSettlement}
          setupAdjacencyOk={setupAdjacencyOk}
          pendingBuild={pendingBuild}
          hasPending={hasPending}
          discardLimit={game?.settings?.discardLimit ?? 7}
          archipelago={archipelago}
          pendingRouteKind={routeKindForEdge(game,pendingSetup.edge??pendingBuild?.key??'')}
        />
      </section>

      {me ? (
        <ResourceHUD className="game-resource-hud">
          {RESOURCE_ORDER.map((r) => (
            <HudResourceChip
              key={r}
              resource={r}
              count={me.resources?.[r] ?? 0}
            />
          ))}
        </ResourceHUD>
      ) : null}

      {tradeReceipt&&!spectator ? <TradeReceipt receipt={tradeReceipt} onClose={dismissTradeReceipt}/> : null}

      {activeTab === 'trade' ? (
        <div className="islands-portal-host" inert={!online || undefined}>
        <TradePanel
          me={me}
          game={game}
          client={client}
          isMyTurn={isMyTurn}
          turnPhase={turnPhase}
          phase={phase}
          myIndex={myIndex}
          prefs={tradePrefs}
          locked={!online}
          updatePrefs={updateTradePrefs}
          onClose={() => setActiveTab('board')}
          pushNotification={pushNotification}
        />
        </div>
      ) : null}

      {ownCounters>0&&activeTab!=='trade' ? createPortal(<button type="button" className="fixed z-40 right-3 bottom-[calc(110px+env(safe-area-inset-bottom))] rounded-full shadow-lg bg-primary text-on-primary px-4 py-3 font-bold text-sm" onClick={()=>setActiveTab('trade')}>{phrase('Counteroffers','Встречные предложения','Зустрічні пропозиції')} · {ownCounters}</button>,document.body):null}
      {shouldShowTradeDialog(game?.tradeOffer, myIndex, playerId) && !game?.tradeOffer?.responses?.[playerId] ? (
        <IncomingTradeModal
          key={game.tradeOffer.id ?? game.tradeOffer.from}
          prefs={tradePrefs}
          offer={game.tradeOffer}
          from={players[game.tradeOffer.from]}
          seat={players[game.tradeOffer.from]?colorSeat(players[game.tradeOffer.from], game.tradeOffer.from):0}
          me={me}
          client={client}
          pushNotification={pushNotification}
          locked={!online}
        />
      ) : null}
      {activeTab === 'cards' ? (
        <div className="islands-portal-host" inert={!online || undefined}>
        <DevCardPanel
          me={me}
          game={game}
          client={client}
          isMyTurn={isMyTurn}
          turnPhase={turnPhase}
          phase={phase}
          onClose={() => setActiveTab('board')}
          pushNotification={pushNotification}
        />
        </div>
      ) : null}
      {activeTab === 'status' ? (
        <StatusPanel
          game={game}
          me={me}
          playerId={playerId}
          currentIndex={currentIndex}
          onClose={() => setActiveTab('board')}
        />
      ) : null}

      {activeTab === 'costs' ? <BuildingCostsPanel seat={me?colorSeat(me,myIndex):0} game={game} onClose={()=>setActiveTab('board')}/> : null}

      {activeTab === 'log' ? <HistoryPanel game={game} client={client} onClose={() => setActiveTab('board')}/> : null}

      <BottomNav
        className="game-bottom-nav"
        active={activeTab}
        onSelect={setActiveTab}
        tabs={[
          { id: 'board', label: tr("Board"), icon: <Icons.Grid size={22} /> },
          { id: 'trade', label: tr("Trade"), icon: <Icons.Swap size={22} /> },
          { id: 'cards', label: tr("Cards"), icon: <Icons.Cards size={22} /> },
          { id: 'status', label: tr("Status"), icon: <Icons.People size={22} /> },
          { id: 'costs', label: phrase('Building costs','Стоимость строительства','Вартість будівництва'), icon: <Icons.Hammer size={22} /> },
          { id: 'log', label: phrase("Game log","Журнал игры","Журнал гри"), icon: <Icons.Book size={22} /> },
        ]}
      />

      {stealChooser ? (
        <ModalOverlay onClose={() => setStealChooser(null)}>
          <Card tone="surface" className="w-full max-w-sm flex flex-col gap-4">
            <h2 className="text-lg font-bold text-on-surface">{tr("Steal from whom?")}</h2>
            <p className="text-sm text-on-surface-variant">{tr("The rules say you take one card from a player on that hex.")} </p>
            <div className="flex flex-col gap-2">
              {stealChooser.players.map((p) => (
                <Button key={p.id} variant="secondary" onClick={() => onStealPicked(p.id)}>{p.name}</Button>
              ))}
              {/* No "steal nothing" (F15): you can only pick another hex. */}
              <Button variant="tertiary" onClick={() => setStealChooser(null)}>{tr("Pick another hex")}</Button>
            </div>
          </Card>
        </ModalOverlay>
      ) : null}

      {phase === 'finished' ? (
        <GameOverOverlay
          winner={winner}
          players={players}
          myPlayerId={playerId}
          game={game}
          client={client}
          onLeave={onLeave}
        />
      ) : null}

      {pendingSteal ? (
        <StealResultToast
          pending={pendingSteal}
          onDismiss={clearPendingSteal}
        />
      ) : null}

      {myDiscardInfo && me ? (
        <DiscardDialog
          required={myDiscardInfo.cardsToDiscard}
          resources={me.resources}
          locked={locked}
          onSubmit={(picks) => runAction(async () => {
            try { await client.call('discardCards', { resources: picks }); }
            catch (err) { pushNotification(friendlyError(err, tr("Discard failed"))); }
          })}
        />
      ) : null}
      <RollCinematic playerId={playerId} players={players}/>
    </main>
  );
}

// ---------- Turn card ---------------------------------------------------

function TurnCard({
  phase,
  turnPhase,
  isMyTurn,
  pendingSetup,
  committedSettlement,
  setupAdjacencyOk,
  pendingBuild,
  hasPending,
  discardLimit = 7,
  archipelago = false,
  pendingRouteKind = 'road',
}) {
  useLanguage();
  if (phase !== 'finished' && (!isMyTurn || (phase === 'playing' && (turnPhase === 'roll'||turnPhase === 'main')))) return null;
  const phaseLabel =
    phase === 'setup' ? tr("Preparing for Settlement") :
    phase === 'finished' ? tr("Expedition Ended") :
    tr("Expedition in Progress");

  const setupHasBoth = !!(pendingSetup?.vertex && pendingSetup?.edge);
  // Server says the settlement is already down; only the road is outstanding.
  const committed = !!committedSettlement;

  let status;
  let warning = null;
  if (phase === 'finished') status = tr("Expedition Ended");
  else if (phase === 'setup') {
    if (committed) {
      if (!pendingSetup?.edge) status = tr("Settlement placed. Tap an adjacent edge, then Confirm.");
      else if (!setupAdjacencyOk) {
        status = tr("Tap a different edge — it has to touch your settlement.");
        warning = tr("Road must connect to the settlement you just placed.");
      } else status = pendingRouteKind==='ship'?phrase('Ready — tap Confirm to place the ship.','Подтвердите размещение корабля.','Підтвердьте розміщення корабля.'):tr("Ready — tap Confirm to place the road.");
    }
    else if (setupHasBoth && !setupAdjacencyOk) {
      status = tr("Move the road — it must touch your settlement");
      warning = tr("Roads must share a corner with your new settlement.");
    }
    else if (setupHasBoth) status = tr("Ready — tap Confirm to place both");
    else if (pendingSetup?.vertex) status = archipelago?phrase('Tap an adjacent side for your road or ship','Нажмите соседнюю сторону для дороги или корабля','Натисніть сусідню сторону для дороги чи корабля'):tr("Tap an adjacent edge for your road");
    else if (pendingSetup?.edge) status = tr("Tap a vertex for your settlement");
    else status = archipelago?phrase('Choose a corner on the home island, then an edge.','Выберите угол на главном острове, затем сторону.','Оберіть кут на головному острові, потім сторону.'):tr("Tap a vertex and an edge — then Confirm");
  }
  else if (turnPhase === 'discard') status = phrase(`Rolled a 7 — everyone with more than ${discardLimit} cards must discard`, `Выпало 7 — сброс карт при количестве больше ${discardLimit}`, `Випало 7 — скидання карт при кількості понад ${discardLimit}`);
  else if (turnPhase === 'robber') status = tr("Move the robber: tap a hex");
  else if (pendingBuild) {
    const label = pendingBuild.kind === 'road' ? pendingRouteKind : pendingBuild.kind === 'city' ? 'city' : 'settlement';
    status = label==='ship'?phrase('Tap Confirm to build the ship','Подтвердите: корабль','Підтвердьте: корабель'):phrase(`Tap Confirm to build the ${label}`, `Подтвердите: ${tr(label[0].toUpperCase()+label.slice(1))}`, `Підтвердьте: ${tr(label[0].toUpperCase()+label.slice(1))}`);
  }
  else status = tr("Your move");

  return (
    <Card tone="low" padded={false} className="islands-turn-card" data-compact-state="detail">
      <p className="islands-phase">{phaseLabel}</p>
      <p className="islands-turn-status">{status}</p>
      {warning ? (
        <p className="text-xs font-semibold text-secondary">{warning}</p>
      ) : null}
      {/* Selection summary remains informational; actions live beside the map preview. */}
      {isMyTurn && hasPending ? (
        <>
        {(pendingSetup?.vertex || pendingSetup?.edge || pendingBuild) ? <div className="placement-summary" data-testid="placement-summary" aria-live="polite">
          <span className="placement-summary-caption">{phrase('Selected:','Выбрано:','Вибрано:')}</span>
          {(phase==='setup' ? [
            ...(pendingSetup?.vertex ? ['settlement'] : []),
            ...(pendingSetup?.edge ? ['road'] : []),
          ] : pendingBuild ? [pendingBuild.kind] : []).map(kind=>
            <span key={kind} data-selected-piece={kind} className="placement-summary-chip"><Icons.Check size={13}/>{tr(kind==='road'?'Road':kind==='city'?'City':'Settlement')}</span>
          )}
        </div> : null}

        </>
      ) : null}

    </Card>
  );
}

const DICE_PIPS={
  1:[4], 2:[0,8], 3:[0,4,8], 4:[0,2,6,8], 5:[0,2,4,6,8], 6:[0,2,3,5,6,8],
};
function DiceFace({value,tone='ivory'}){
  return <svg className={`dice-face dice-${tone}`} viewBox="0 0 36 36" data-die-value={value} aria-hidden="true">
    <rect x="2.5" y="4" width="31" height="30" rx="7" fill={tone==='gold'?'#ad8240':'#ad9d7c'}/>
    <rect x="2.5" y="1.5" width="31" height="30.5" rx="7" fill={tone==='gold'?'#f2cf81':'#fff7e5'} stroke={tone==='gold'?'#b58a48':'#c8b794'} strokeWidth="1.2"/>
    <path d="M9 4.5h16" stroke="#fffdf0" strokeWidth="1.3" strokeLinecap="round" opacity=".8"/>
    {(DICE_PIPS[value] ?? []).map(i=><circle key={i} cx={10+8*(i%3)} cy={9+8*Math.floor(i/3)} r="2.6" fill="#253f37"/>)}
  </svg>;
}
function MapRollButton({onRoll, disabled, busy}){
  useLanguage();
  return <button type="button" className="map-roll-button" data-testid="map-roll-button"
    disabled={disabled} aria-label={tr("Roll the Dice")} aria-busy={busy} onClick={onRoll}>
    <span className="map-roll-dice" aria-hidden="true">
      <DiceFace value={3}/><DiceFace value={5} tone="gold"/>
    </span>
    <span className="map-roll-label">{busy?<Spinner/>:null}{tr("Roll the Dice")}</span>
  </button>;
}

// The result is a brief, non-interactive event, never a persistent HUD row.
function RollCinematic({playerId,players}){
  useLanguage();
  const effect=useGameStore(s=>s.rollEffect);
  const who=players.find(p=>p.id===effect?.playerId)?.name ?? phrase('Player','Игрок','Гравець');
  const actor=effect?.playerId===playerId ? phrase('You rolled','Вы бросили','Ви кинули') : phrase(`${who} rolled`,`${who} бросил(а)`,`${who} кинув(ла)`);
  const announcement=effect ? `${actor} ${effect.roll.die1} + ${effect.roll.die2} = ${effect.roll.total}` : '';
  return <>
    <span className="sr-only" aria-live="polite" aria-atomic="true" data-testid="roll-announcement">{announcement}</span>
    {effect?createPortal(<DiceRollOverlay key={effect.id} effect={effect}/>,document.body):null}
  </>;
}
function DiceRollOverlay({effect}){
  const {roll}=effect;
  return <div className="li-dice-overlay" data-roll-cinematic={roll.total} aria-hidden="true" inert={true}>
    <div className="li-dice-stage">
      <div className="li-dice-tumble first"><DiceFace value={roll.die1}/></div>
      <div className="li-dice-tumble second"><DiceFace value={roll.die2} tone="gold"/></div>
      <strong className="li-dice-grand-total">{roll.total}</strong>
    </div>
  </div>;
}
function Spinner() {
  useLanguage();
  return (
    <span
      aria-hidden="true"
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}

/**
 * End Turn ignores taps for its first 500 ms on screen (U37). It appears in
 * the spot Confirm just occupied, so a double tap would otherwise
 * end the turn before the player could build. A thin bar fills while it arms
 * so the button reads as "arming", not broken.
 */
const END_TURN_ARM_MS = 500;
function ArmedEndTurn({ onEndTurn, disabled, busy }) {
  useLanguage();
  const [ready,setReady]=useState(false);
  const [confirming,setConfirming]=useState(false);
  const root=useRef(null),trigger=useRef(null);
  useEffect(()=>{
    const t=setTimeout(()=>setReady(true),END_TURN_ARM_MS);
    return ()=>clearTimeout(t);
  },[]);
  useEffect(()=>{
    if(!confirming)return;
    const cancel=()=>setConfirming(false);
    const outside=e=>{if(!root.current?.contains(e.target))cancel();};
    const key=e=>{if(e.key==='Escape'){cancel();requestAnimationFrame(()=>trigger.current?.focus());}};
    const timeout=setTimeout(cancel,6000);
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    return ()=>{clearTimeout(timeout);document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[confirming]);
  useEffect(()=>{if(disabled)setConfirming(false);},[disabled]);
  return <div className="map-end-turn" data-confirming={confirming} ref={root}>
    {confirming?<>
      <button type="button" className="map-end-cancel" aria-label={tr('Cancel')} onClick={()=>setConfirming(false)}><Icons.X size={19}/></button>
      <button type="button" className="map-end-confirm" disabled={disabled||busy} aria-label={phrase('Confirm end turn','Подтвердить завершение хода','Підтвердити завершення ходу')} onClick={()=>{setConfirming(false);onEndTurn();}}>
        <Icons.Check size={19}/>{phrase('Confirm','Подтвердить','Підтвердити')}
      </button>
    </>:<button type="button" ref={trigger} className="map-end-trigger" disabled={disabled||busy||!ready} aria-label={tr('End Turn')} onClick={()=>setConfirming(true)}>
      {busy?<Spinner/>:<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h13m-5-5 5 5-5 5M20 5v14"/></svg>}
      <span>{tr('End Turn')}</span>
    </button>}
  </div>;
}

/**
 * Shown when this phone's seat is not bound on the server (U21): after 2 s
 * unbound, so a quick reconnect never flashes it. Offers Reload after 30 s.
 */
function ConnectionPill({ online }) {
  useLanguage();
  const [shown, setShown] = useState(false);
  const [stale, setStale] = useState(false);
  const [netOnline, setNetOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const up = () => setNetOnline(true);
    const down = () => setNetOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  useEffect(() => {
    if (online) { setShown(false); setStale(false); return undefined; }
    const a = setTimeout(() => setShown(true), 2000);
    const b = setTimeout(() => setStale(true), 30_000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [online]);
  if (!shown) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+8px)] z-[70] flex justify-center px-4 pointer-events-none"
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-on-surface px-4 py-2 text-sm font-semibold text-surface shadow-ambient">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-tertiary-container animate-pulse motion-reduce:animate-none" aria-hidden="true" />
        <span>{netOnline ? tr("Reconnecting… your seat is safe") : tr("You're offline. Your seat is safe.")}</span>
        {stale ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[36px] rounded-full bg-surface px-3 text-xs font-extrabold text-on-surface"
          >{tr("Reload")} </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------- Player pip + misc -------------------------------------------

// Compact HUD chip tuned to fit 5-across on a 360px viewport (#9 #10 concerns).
// Icon takes a resource tint, short 3-letter label, and bold count.
const HUD_TINTS = {
  brick: 'text-secondary',
  lumber: 'text-primary',
  wool: 'text-primary',
  grain: 'text-tertiary',
  ore: 'text-on-surface-variant',
};

function HudResourceChip({ resource, count }) {
  useLanguage();
  const Icon = ResourceIcons[resource];
  const label = `${tr(RESOURCE_LABELS[resource])}: ${count}`;
  return (
    <span className="islands-resource" data-resource={resource} role="img" aria-label={label} title={label}>
      {Icon ? <Icon size={32} /> : null}
      <span className="islands-resource-count" aria-hidden="true">{count}</span>
    </span>
  );
}

// Compact player card. The avatar always carries the faction colour.
// The active player's card uses its own faction tint, not an overlapping ring.
const FACTION_HEX = ['#9c4323', '#3b5f7a', '#a48a2e', '#154212', '#6b3b7a', '#2f7a73'];

function PlayerPip({ player, seat, isTurn, isYou, dense }) {
  useLanguage();
  const factionColor = FACTION_HEX[seat] ?? FACTION_HEX[0];
  const vp = player.victoryPoints ?? 0;
  const connected = player.connected !== false;
  const name=isYou?tr("You"):player.name;
  const details=[
    name, isYou?player.name:null, `${vp} ${tr("VP")}`,
    isTurn?tr("Active turn"):null,
    player.botDifficulty?phrase('AI player','Бот','Бот'):null,
    player.hasLongestRoad?tr("Longest Road"):null,
    player.hasLargestArmy?tr("Largest Army"):null,
    connected?phrase('Online','В сети','У мережі'):phrase('Offline','Не в сети','Не в мережі'),
  ].filter(Boolean).join(' · ');

  return (
    <div
      data-player={player.name}
      data-bot={player.botDifficulty??undefined}
      data-faction={factionForSeat(seat)}
      className="islands-player-card"
      data-dense={dense||undefined}
      data-active-turn={isTurn}
      aria-current={isTurn ? "true" : undefined}
      role="group"
      aria-label={details}
      title={details}
      style={{'--player-color':factionColor}}
    >
      {isTurn?<span className="islands-player-turn" aria-hidden="true"/>:null}
      <span className="islands-player-avatar">
        <PlayerAvatar seat={seat} name={player.name} size={dense?22:27} connected={connected}/>
      </span>
      <span className="islands-player-name">{name}</span>
      <span className="islands-player-score" aria-label={`${vp} ${tr("VP")}`}>{vp}</span>
      {player.hasLongestRoad||player.hasLargestArmy?<span className="islands-player-awards" aria-hidden="true">
        {player.hasLongestRoad?<span title={tr("Longest Road")}><Icons.Road size={11}/></span>:null}
        {player.hasLargestArmy?<span title={tr("Largest Army")}><svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 2l5 2 5-2v6q0 4-5 6-5-2-5-6z"/><path d="M8 5v5m-2-3h4"/></svg></span>:null}
      </span>:null}
    </div>
  );
}

function EmptyBoard() {
  useLanguage();
  return (
    <Card tone="low" className="flex min-h-[280px] items-center justify-center text-center">
      <div>
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
          <Icons.Grid size={24} />
        </div>
        <p className="text-sm text-on-surface-variant">{tr("Generating the isles…")}</p>
      </div>
    </Card>
  );
}

// Fullscreen the document, not the map: body-level trade portals stay visible.
function FullscreenToggle({notify}) {
  useLanguage();
  const [active,setActive]=useState(()=>!!document.fullscreenElement);
  useEffect(()=>{
    const sync=()=>setActive(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange',sync);
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  if(!document.fullscreenEnabled||!document.documentElement.requestFullscreen) return null;
  const label=active?phrase('Exit fullscreen','Выйти из полного экрана','Вийти з повноекранного режиму'):phrase('Enter fullscreen','На весь экран','На весь екран');
  const toggle=async()=>{
    try{
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{notify(phrase('Fullscreen is unavailable in this browser.','Полный экран недоступен в этом браузере.','Повноекранний режим недоступний у цьому браузері.'));}
  };
  return <button type="button" className="islands-fullscreen-toggle" aria-label={label} title={label} aria-pressed={active} onClick={toggle}>
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {active?<path d="M4 9h5V4m11 5h-5V4M4 15h5v5m11-5h-5v5"/>:<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>}
    </svg>
  </button>;
}

// ---------- Settings dropdown ------------------------------------------

function SettingsMenu({ onLeave, roomCode, panelLayout, setPanelLayout }) {
  useLanguage();
  const [open,setOpen]=useState(false);
  const trigger=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const onDoc=e=>{if(!e.target.closest?.('[data-settings-menu]'))setOpen(false);};
    const onKey=e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',onDoc);
    document.addEventListener('keydown',onKey);
    return ()=>{document.removeEventListener('pointerdown',onDoc);document.removeEventListener('keydown',onKey);};
  },[open]);
  return <div data-settings-menu className="islands-settings-menu relative">
    <button ref={trigger} type="button" aria-label={tr('Settings')} aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="settings-trigger"><Icons.Settings size={20}/></button>
    {open&&<section data-settings-dropdown className="settings-desk" aria-label={tr('Settings')}>
      <header className="settings-header"><div className="settings-title"><h2>{tr('Settings')}</h2><small>{tr('ROOM')} {roomCode}</small></div><button type="button" className="settings-close" aria-label={tr('Close')} onClick={()=>{setOpen(false);trigger.current?.focus();}}><Icons.X size={19}/></button></header>
      <div className="settings-quick"><LanguageSwitch/></div>
      <ControlLayoutPicker selected={panelLayout} onSelect={next=>{setPanelLayout(next);setOpen(false);trigger.current?.focus();}}/>
      <ArtPreference/>
      <div className="settings-controls">
        <MotionPreference/>
        <TurnAlertPreference/>
      </div>
      <button type="button" className="settings-leave" onClick={()=>{setOpen(false);onLeave();}}><Icons.ArrowLeft size={18}/>{tr('Leave expedition')}</button>
    </section>}
  </div>;
}

// Four positions use the same navigation, not duplicate control instances.
function ControlLayoutPicker({selected,onSelect}){
  const heading=phrase('Control layout','Расположение управления','Розташування керування');
  const layouts=[
    ['bottom',phrase('Bottom','Снизу','Знизу'),phrase('Controls at bottom','Управление снизу','Керування знизу')],
    ['top',phrase('Top','Сверху','Зверху'),phrase('Controls at top','Управление сверху','Керування зверху')],
    ['left',phrase('Left','Слева','Зліва'),phrase('Controls on left','Управление слева','Керування зліва')],
    ['right',phrase('Right','Справа','Справа'),phrase('Controls on right','Управление справа','Керування справа')],
  ];
  const bars={bottom:[5,19,30,4],top:[5,7,30,4],left:[5,7,4,16],right:[31,7,4,16]};
  return <fieldset className="settings-layout-picker">
    <legend>{heading}</legend>
    <div className="settings-layout-options">
      {layouts.map(([id,label,accessible])=>{
        const [x,y,w,h]=bars[id];
        return <button type="button" key={id} data-control-layout={id} className="settings-layout-choice" aria-label={accessible} aria-pressed={selected===id} onClick={()=>onSelect(id)}>
          <svg viewBox="0 0 40 28" width="40" height="28" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="36" height="24" rx="3" stroke="currentColor" strokeWidth="1.3" opacity=".7"/>
            <path d="M5 5h30" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity=".42"/>
            <rect x={x} y={y} width={w} height={h} rx="1.6" fill="currentColor"/>
          </svg><span>{label}</span>
        </button>;
      })}
    </div>
  </fieldset>;
}

// Read-only visual reference. The same engine constants validate purchases.
function BuildingCostsPanel({seat,game,onClose}) {
  useLanguage();
  const heading=phrase('Building costs','Стоимость строительства','Вартість будівництва');
  const items=[
    ['road',tr('Road'),BUILDING_COSTS.road],
    ...(isArchipelago(game)?[['ship',phrase('Ship','Корабль','Корабель'),BUILDING_COSTS.road]]:[]),
    ['settlement',tr('Settlement'),BUILDING_COSTS.settlement],
    ['city',tr('City'),BUILDING_COSTS.city],
    ['developmentCard',phrase('Development card','Карта развития','Карта розвитку'),BUILDING_COSTS.developmentCard],
    ...(isCitadel(game)?[['garrison',phrase('Garrison','Гарнизон','Гарнізон'),CITY_PROJECTS.garrison],['workshop',phrase('Workshop','Мастерская','Майстерня'),CITY_PROJECTS.workshop],['repair',phrase('Repair','Ремонт','Ремонт'),CITY_PROJECTS.repair]]:[]),
  ];
  return createPortal(<div className="trade-market-backdrop" onClick={onClose}>
    <section className="trade-desk trade-market cost-reference" role="dialog" aria-label={heading} onClick={e=>e.stopPropagation()}>
      <header className="trade-desk-header"><span className="trade-heading-icon"><Icons.Hammer size={22}/></span><h2>{heading}</h2><button type="button" className="trade-icon-button" aria-label={tr('Close')} onClick={onClose}><Icons.X size={20}/></button></header>
      <div className="trade-desk-scroll">
        {items.map(([kind,label,cost])=><div className="cost-row" data-cost={kind} key={kind}>
          <div className="cost-building" title={label} role="img" aria-label={label}><CostBuildingIcon kind={kind} seat={seat}/></div>
          <span className="cost-equals" aria-hidden="true">=</span>
          <RepeatedResourceCost cost={cost}/>
        </div>)}
      </div>
    </section>
  </div>,document.body);
}

function RepeatedResourceCost({cost}) {
  return <div className="cost-resources" role="img" aria-label={RESOURCE_ORDER.filter(r=>cost[r]).map(r=>cost[r]+' '+tr(RESOURCE_LABELS[r])).join(', ')}>
    {RESOURCE_ORDER.flatMap(r=>Array.from({length:cost[r]??0},(_,i)=>{
      const Icon=ResourceIcons[r];return <span className="cost-resource" data-resource={r} key={r+i} title={tr(RESOURCE_LABELS[r])}><Icon size={31}/></span>;
    }))}
  </div>;
}

function CostBuildingIcon({kind,seat}) {
  const art=kind==='settlement'?PROP_PHOTOS.cottages[seat]:kind==='city'?PROP_PHOTOS.cities[seat]:kind==='ship'?SCOUT_SHIP_PHOTOS[seat]:null;
  const ready=useArtAsset(art);
  if(ready)return <img className="cost-building-image" src={art} alt=""/>;
  if(kind==='road')return <Icons.Road size={32}/>;
  if(kind==='ship')return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 21 25 21 29 17 27 25H8Z" fill="#96633f" stroke="#244c4e" strokeWidth="1.4"/><path d="M16 4V21M14 6 5 18H14ZM18 6 27 18H18Z" stroke="#f9ecbf" fill="#588797" strokeWidth="1.2"/></svg>;
  if(kind==='garrison')return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 27 7v10q-2 8-11 12Q7 25 5 17V7Z" fill="#d8b66f" stroke="#284b4e" strokeWidth="1.7"/><path d="m10 16 4 5 8-12" fill="none" stroke="#284b4e" strokeWidth="2.4"/></svg>;
  if(kind==='workshop')return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path d="M4 27V12L16 4 28 12V27Z" fill="#d9ba84" stroke="#385849" strokeWidth="1.5"/><path d="m16 10 2 5 6 0-5 4 2 5-5-3-5 3 2-5-5-4h6Z" fill="#76552b"/></svg>;
  if(kind==='repair')return <Icons.Hammer size={32}/>;
  if(kind==='developmentCard')return <Icons.Cards size={32}/>;
  if(kind==='city')return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" fill="#c8b18c" stroke="#39584a" strokeWidth="1.5" strokeLinejoin="round"><path d="M3 28V14l8-8 8 8v14zm15 0V10l6-6 5 6v18z"/><path d="M7 17h5v5H7zm15-4h4v5h-4zm-9 15v-6h4v6z" fill="#6c8979"/></svg>;
  return <Icons.Home size={32}/>;
}

// ---------- Trade panel (bank + player-to-player) -----------------------

function TradePanel({ me, game, client, isMyTurn, turnPhase, phase, myIndex, prefs, updatePrefs, onClose, pushNotification, locked=false }) {
  useLanguage();
  const [giveResource, setGiveResource] = useState(null);
  const [getResource, setGetResource] = useState(null);
  const [busy, setBusy] = useState(false);

  const tradable = !locked && phase === 'playing' && isMyTurn && turnPhase === 'main';
  const ratios = game?.tradeRatios ?? {};
  const resources = me?.resources ?? {};
  const giveRatio = giveResource ? (ratios[giveResource] ?? 4) : null;

  const canSubmit =
    tradable &&
    giveResource &&
    getResource &&
    giveResource !== getResource &&
    (game?.bank?.[getResource] ?? 1) > 0 &&
    (resources[giveResource] ?? 0) >= (giveRatio ?? 4);

  const submit = async () => {
    if (!canSubmit || busy) return;
    setBusy(true);
    try {
      await client.call('bankTrade', {
        giveResource,
        giveAmount: giveRatio,
        getResource,
      });
      setGiveResource(null);
      setGetResource(null);
      onClose();
    } catch (err) {
      pushNotification(friendlyError(err, tr("Trade failed")));
    } finally {
      setBusy(false);
    }
  };

  // Hard-split tabs so a Bank bundle can't accidentally broadcast to players (#1).
  const [mode, setMode] = useState(()=>game?.tradeOffer?.from===myIndex?'players':'bank'); // 'bank' | 'players'
  const [preferencesOpen,setPreferencesOpen]=useState(false);
  const preferencesLabel=phrase('Incoming trade preferences','Настройки входящих обменов','Налаштування вхідних обмінів');

  // Reset the currently-active pane's in-progress state when the user flips tabs.
  const switchMode = (next) => {
    if (next === mode) return;
    if (next === 'bank') {
      setGiveResource(null);
      setGetResource(null);
    }
    setPreferencesOpen(false);
    setMode(next);
  };

  const disabledCopy = locked ? phrase('Reconnecting…','Восстанавливаем связь…','Відновлюємо зв’язок…') : !tradable
    ? (phase !== 'playing'
        ? tr("Trading opens after the setup phase.")
        : !isMyTurn
        ? tr("You can only trade on your own turn.")
        : turnPhase === 'roll'
        ? tr("Roll the dice first, then trade.")
        : tr("Not a trading moment."))
    : null;

  return createPortal(
    <div className="trade-market-backdrop" onClick={onClose}>
      <section className="trade-desk trade-market" data-market-mode={mode} aria-label={tr("Marketplace")} role="dialog" onClick={e=>e.stopPropagation()}>
        <header className="trade-desk-header">
          <span className="trade-heading-icon"><Icons.Swap size={23}/></span>
          <h2>{tr("Marketplace")}</h2>
          {mode==='players'&&<button type="button" className="trade-icon-button trade-preferences-toggle" aria-label={preferencesOpen?phrase('Back to trade','Назад к обмену','Назад до обміну'):preferencesLabel} aria-pressed={preferencesOpen} title={preferencesLabel} onClick={()=>setPreferencesOpen(v=>!v)}>{preferencesOpen?<Icons.ArrowLeft size={20}/>:<Icons.Settings size={20}/>}</button>}
          <button type="button" className="trade-icon-button" aria-label={tr("Close")} onClick={onClose}><Icons.X size={20}/></button>
        </header>
        <div className="trade-tabs" role="tablist">
          <TabButton active={mode === 'bank'} onClick={() => switchMode('bank')} label={tr("Bank")} icon={<Icons.Anchor size={19}/>}/>
          <TabButton active={mode === 'players'} onClick={() => switchMode('players')} label={tr("With Players")} icon={<Icons.People size={19}/>}/>
        </div>
        {mode==='bank'?<div className="trade-desk-scroll trade-bank-content">
          {disabledCopy && <p className="trade-notice" role="status">{disabledCopy}</p>}
          <div className="trade-bank-rows">
            <TradeRow label={tr("I give")} tone="give" selected={giveResource} onSelect={r=>{setGiveResource(r);if(r===getResource)setGetResource(null);}} resources={resources} ratios={ratios} disabled={!tradable||busy}/>
            <TradeRow label={phrase('I receive','Получаю','Отримую')} tone="get" selected={getResource} onSelect={setGetResource} bank={game?.bank} exclude={giveResource} disabled={!tradable||busy}/>
          </div>
        </div>:<>
          <div className="trade-player-pane" hidden={preferencesOpen}>
            <PlayerTradeSection me={me} game={game} client={client} myIndex={myIndex} tradable={tradable} locked={locked} disabledCopy={disabledCopy} pushNotification={pushNotification}/>
          </div>
          {preferencesOpen&&<div className="trade-desk-scroll trade-preferences-pane"><TradePreferences prefs={prefs} update={updatePrefs}/></div>}
        </>}
        {mode==='bank'&&<footer className="trade-bank-footer">
          <TradeAction primary onClick={submit} disabled={!canSubmit||busy} aria-label={busy?tr('Trading…'):tr('Complete Trade')} aria-description={giveResource&&getResource?tr('I give')+': '+giveRatio+' '+tr(RESOURCE_LABELS[giveResource])+'; '+phrase('I receive','Получаю','Отримую')+': 1 '+tr(RESOURCE_LABELS[getResource]):undefined}>
            <span>{busy?tr('Trading…'):tr('Complete Trade')}</span>
            {giveResource&&getResource&&<BankTradePreview give={giveResource} amount={giveRatio} receive={getResource}/>}
          </TradeAction>
        </footer>}
      </section>
    </div>,document.body
  );
}

function BankTradePreview({give,amount,receive}) {
  const Give=ResourceIcons[give],Receive=ResourceIcons[receive];
  return <span className="trade-bank-preview" aria-hidden="true">
    <span data-direction="give" data-resource={give}><Give size={22}/><b>−{amount}</b></span>
    <span className="trade-bank-preview-arrow">→</span>
    <span data-direction="receive" data-resource={receive}><Receive size={22}/><b>+1</b></span>
  </span>;
}

function TabButton({active,onClick,label,icon}) {
  return <button type="button" role="tab" aria-selected={active} onClick={onClick}>{icon}{label}</button>;
}

const EMPTY = { brick: 0, lumber: 0, wool: 0, grain: 0, ore: 0 };
const cleanTradeBundle=b=>Object.fromEntries(Object.entries(b).filter(([,n])=>n>0));
const totalTradeBundle=b=>RESOURCE_ORDER.reduce((n,r)=>n+(b?.[r]??0),0);
const overlapTrade=(a,b)=>RESOURCE_ORDER.some(r=>a?.[r]>0&&b?.[r]>0);

function TradeAction({primary=false,danger=false,children,...props}) {
  return <button type="button" className={'trade-action'+(primary?' trade-action-primary':danger?' trade-action-danger':'')} {...props}>{children}</button>;
}
function TradeExchange({give,receive,hand}) {
  const side=(bundle,tone,sign,label)=><div className={'trade-exchange-side trade-'+tone}>
    <h3>{label}</h3>
    <div className="trade-exchange-items">
      {RESOURCE_ORDER.filter(r=>bundle?.[r]>0).map(r=>{
        const Icon=ResourceIcons[r],n=bundle[r];
        const insufficient=tone==='give'&&hand&&(hand[r]??0)<n;
        return <span className="trade-exchange-token" key={r} data-resource={r} data-insufficient={insufficient?'true':undefined}
          role="img" aria-label={sign+n+' '+tr(RESOURCE_LABELS[r])} title={tr(RESOURCE_LABELS[r])}>
          <Icon size={34}/><strong>{sign}{n}</strong>
        </span>;
      })}
    </div>
  </div>;
  return <div className="trade-exchange">
    {side(give,'give','−',tr('You give'))}
    <span className="trade-exchange-arrow" aria-hidden="true"><Icons.Swap size={20}/></span>
    {side(receive,'get','+',phrase('You receive','Вы получаете','Ви отримуєте'))}
  </div>;
}
function TradeReceipt({receipt,onClose}) {
  const completed=receipt.status==='completed';
  const title=completed?phrase('Trade completed','Обмен завершён','Обмін завершено'):
    receipt.status==='declined'?phrase('Offer declined','Предложение отклонено','Пропозицію відхилено'):
    receipt.status==='expired'?phrase('Offer expired','Время обмена истекло','Час обміну вичерпано'):
    phrase('Trade not completed','Обмен не состоялся','Обмін не відбувся');
  return createPortal(<aside className="trade-desk trade-receipt" data-outcome={receipt.status} role="status" aria-live="polite">
    <header className="trade-desk-header">
      <span className="trade-receipt-mark" aria-hidden="true">{completed?'✓':'!'}</span>
      <div className="trade-sender"><h2>{title}</h2>{completed&&receipt.counterparty?<span>{receipt.counterparty}</span>:null}</div>
      <button className="trade-icon-button" type="button" aria-label={tr('Close')} onClick={onClose}>×</button>
    </header>
    {completed?<TradeExchange give={receipt.give} receive={receipt.receive}/>:null}
  </aside>,document.body);
}
function MissingTrade({missing}) {
  return Object.keys(missing).length>0?<p className="trade-notice trade-notice-warning" role="status">{phrase('Missing','Не хватает','Бракує')}: {describeBundle(missing)}</p>:null;
}

// ---------- Player trade builder ---------------------------------------
function PlayerTradeSection({me,game,client,myIndex,tradable,locked,disabledCopy,pushNotification}) {
  useLanguage();
  const [offer,setOffer]=useState({...EMPTY});
  const [request,setRequest]=useState({...EMPTY});
  const [busy,setBusy]=useState(false);
  const myOffer=game?.tradeOffer?.from===myIndex?game.tradeOffer:null;
  const [timeoutSeconds,setTimeoutSeconds]=useState(0);
  const resources=me?.resources??{};
  const sameOnBothSides=overlapTrade(offer,request);
  const missing=tradeShortfall(resources,offer);
  const canPropose=tradable&&!myOffer&&totalTradeBundle(offer)>0&&totalTradeBundle(request)>0&&!sameOnBothSides&&!Object.keys(missing).length;
  const propose=async()=>{
    if(!canPropose||busy)return;
    setBusy(true);
    try{
      await client.call('proposeTrade',{offer:cleanTradeBundle(offer),request:cleanTradeBundle(request),timeoutSeconds});
      setOffer({...EMPTY});setRequest({...EMPTY});
    }catch(err){pushNotification(friendlyError(err,tr('Could not propose')));}
    finally{setBusy(false);}
  };
  const cancel=async()=>{
    if(busy||locked)return;
    setBusy(true);
    try{await client.call('cancelTrade');}
    catch(err){pushNotification(friendlyError(err,tr('Could not cancel')));}
    finally{setBusy(false);}
  };
  if(myOffer)return <div className="trade-desk-scroll trade-stack">
    {disabledCopy&&<p className="trade-notice" role="status">{disabledCopy}</p>}
    <div className="trade-status-heading"><strong>{tr('Your offer is on the table.')}</strong><TradeCountdown expiresAt={myOffer.expiresAt}/></div>
    <TradeExchange give={myOffer.offer} receive={myOffer.request} hand={resources}/>
    <div className="trade-replies">{game.players.map((p,i)=>i===myIndex?null:<div key={p.id}>
      <PlayerAvatar seat={colorSeat(p,i)} name={p.name} size={25}/><span>{p.name}</span>
      <strong>{myOffer.responses?.[p.id]==='decline'?tr('Decline'):myOffer.responses?.[p.id]==='counter'?phrase('Counteroffer','Встречное','Зустрічна'):phrase('Pending','Ожидание','Очікування')}</strong>
    </div>)}</div>
    {Object.entries(myOffer.counters??{}).map(([id,c])=>{
      const missing=tradeShortfall(resources,c.request);
      const i=game.players.findIndex(p=>p.id===id),p=game.players[i];
      const resolve=async accept=>{
        if(locked||busy)return;
        setBusy(true);
        try{await client.call('resolveCounter',{tradeId:myOffer.id,counterPlayerId:id,accept});}
        catch(err){pushNotification(friendlyError(err,phrase('Could not complete counteroffer','Не удалось выполнить встречный обмен','Не вдалося виконати зустрічний обмін')));}
        finally{setBusy(false);}
      };
      return <section key={id} className="trade-counter-card trade-stack">
        <div className="trade-status-heading"><PlayerAvatar seat={p?colorSeat(p,i):0} name={p?.name} size={30}/><strong>{p?.name} · {phrase('Counteroffer','Встречное предложение','Зустрічна пропозиція')}</strong></div>
        <TradeExchange give={c.request} receive={c.offer} hand={resources}/>
        <MissingTrade missing={missing}/>
        <div className="trade-actions"><TradeAction danger disabled={busy||locked} onClick={()=>resolve(false)}>{tr('Decline')}</TradeAction><TradeAction primary disabled={busy||locked||!!Object.keys(missing).length} onClick={()=>resolve(true)}>{tr('Accept')}</TradeAction></div>
      </section>;
    })}
    <TradeAction danger onClick={cancel} disabled={busy||locked}>{tr('Cancel Offer')}</TradeAction>
  </div>;
  return <>
    <div className="trade-desk-scroll trade-player-content">
      {disabledCopy&&<p className="trade-notice" role="status">{disabledCopy}</p>}
      <TradeBundleMatrix give={offer} want={request} resources={resources} setGive={setOffer} setWant={setRequest} disabled={!tradable||busy}/>
      {sameOnBothSides&&<p className="trade-notice trade-notice-warning">{tr('You can’t give and ask for the same resource.')}</p>}
      <MissingTrade missing={missing}/>
    </div>
    <footer className="trade-player-footer">
      <label className="trade-timeout"><span>{phrase('Offer expires after','Предложение истекает через','Пропозиція спливає через')}</span>
        <select value={timeoutSeconds} disabled={!tradable||busy} onChange={e=>setTimeoutSeconds(Number(e.target.value))}>
          <option value={0}>{phrase('No limit','Без ограничения','Без обмеження')}</option>{[15,30,60].map(n=><option key={n} value={n}>{n} {phrase('sec','сек','сек')}</option>)}
        </select>
      </label>
      <TradeAction primary onClick={propose} disabled={!canPropose||busy}>{busy?tr('Offering…'):tr('Offer to everyone')}</TradeAction>
    </footer>
  </>;
}

function TradeBundleMatrix({give,want,resources,setGive,setWant,disabled}) {
  const giveLabel=tr('You give'),wantLabel=tr('You want');
  const ownedLabel=tr('have');
  return <div className="trade-bundle-matrix" role="group" aria-label={giveLabel+' / '+wantLabel}>
    <div className="trade-matrix-heading trade-give">{giveLabel} <span className="trade-total">{totalTradeBundle(give)}</span></div>
    <div className="trade-matrix-owned-title">{ownedLabel}</div>
    <div className="trade-matrix-heading trade-get">{wantLabel} <span className="trade-total">{totalTradeBundle(want)}</span></div>
    {RESOURCE_ORDER.map(r=>{
      const Icon=ResourceIcons[r],have=resources?.[r]??0,name=tr(RESOURCE_LABELS[r]);
      return <div className="trade-matrix-row" key={r} data-resource={r}>
        <TradeStepper name={name} label={giveLabel} tone="give" count={give[r]??0} max={have} opposite={want[r]??0} disabled={disabled} setBundle={setGive} resource={r}/>
        <div className="trade-matrix-resource" role="img" aria-label={name+', '+ownedLabel+' '+have} title={name+', '+ownedLabel+' '+have}><Icon size={32}/><span className="trade-owned">{have}</span></div>
        <TradeStepper name={name} label={wantLabel} tone="get" count={want[r]??0} max={Infinity} opposite={give[r]??0} disabled={disabled} setBundle={setWant} resource={r}/>
      </div>;
    })}
  </div>;
}
function TradeStepper({name,label,tone,count,max,opposite,disabled,setBundle,resource}) {
  const adjust=delta=>setBundle(prev=>({...prev,[resource]:delta<0?Math.max(0,(prev[resource]??0)-1):Math.min(max,(prev[resource]??0)+1)}));
  return <div className={'trade-stepper trade-'+tone} data-resource={resource} data-selected={count>0} data-insufficient={count>max}>
    <button type="button" className="trade-stepper-remove" disabled={disabled||count<=0} aria-label={label+': '+phrase('Remove','Убрать','Прибрати')+' '+name} onClick={()=>adjust(-1)}>−</button>
    <output className="trade-stepper-count" aria-live="polite" aria-label={label+': '+name}>{count}</output>
    <button type="button" className="trade-stepper-add" disabled={disabled||count>=max||opposite>0} aria-label={label+': '+phrase('Add','Добавить','Додати')+' '+name} onClick={()=>adjust(1)}>+</button>
  </div>;
}

function ResourceAmount({resource,count}) {
  const Icon=ResourceIcons[resource];
  return <span className="inline-resource" title={tr(RESOURCE_LABELS[resource])} aria-label={`${count} ${tr(RESOURCE_LABELS[resource])}`}>
    {Icon&&<Icon size={23}/>}<b aria-hidden="true">{count}</b>
  </span>;
}
function describeBundle(bundle) {
  const resources=RESOURCE_ORDER.filter(r=>(bundle?.[r]??0)>0);
  return resources.length?<span className="inline-flex flex-wrap gap-1">{resources.map(r=><ResourceAmount key={r} resource={r} count={bundle[r]}/>)}</span>:tr('nothing');
}

// ---------- Incoming trade modal (renders for all non-proposers) --------

function IncomingTradeModal({offer,from,seat,me,client,prefs,pushNotification,locked=false}){
  useLanguage();
  const [busy,setBusy]=useState(false);
  const [expanded,setExpanded]=useState(()=>!prefs.quiet&&wantedTrade(offer,prefs));
  const [counter,setCounter]=useState(false);
  const [give,setGive]=useState({...EMPTY});
  const [want,setWant]=useState({...EMPTY});
  const missing=tradeShortfall(me?.resources,offer.request);
  const canAccept=Object.keys(missing).length===0;
  const counterMissing=tradeShortfall(me?.resources,give);
  const counterValid=totalTradeBundle(give)>0&&totalTradeBundle(want)>0&&!overlapTrade(give,want)&&Object.keys(counterMissing).length===0;
  const submit=async(type,payload)=>{
    if(busy||locked)return;
    setBusy(true);
    try{await client.call(type,{...payload,...(offer.id?{tradeId:offer.id}:{})});}
    catch(err){pushNotification(friendlyError(err,tr('Trade response failed')));}
    finally{setBusy(false);}
  };
  const name=from?.name??tr('Someone');
  return createPortal(<aside className="trade-incoming-dock" aria-label={tr('Incoming Offer')}>
    {expanded?<section className="trade-desk trade-incoming">
      <header className="trade-desk-header">
        <PlayerAvatar name={name} seat={seat} size={34}/>
        <div className="trade-sender"><span>{counter?phrase('Counteroffer','Встречное предложение','Зустрічна пропозиція'):tr('Incoming Offer')}</span><h2 title={name}>{name}</h2></div>
        <TradeCountdown expiresAt={offer.expiresAt}/>
        <button type="button" onClick={()=>setExpanded(false)} aria-label={phrase('Minimize offer','Свернуть обмен','Згорнути обмін')} className="trade-icon-button">−</button>
      </header>
      <div className="trade-desk-scroll">
        {!counter?<>
          <TradeExchange give={offer.request} receive={offer.offer} hand={me?.resources}/>
          <MissingTrade missing={missing}/>
        </>:<>
          <TradeBundleMatrix give={give} want={want} resources={me?.resources??{}} setGive={setGive} setWant={setWant} disabled={locked||busy}/>
          <MissingTrade missing={counterMissing}/>
        </>}
      </div>
      <footer className="trade-actions">
        {counter?<><TradeAction onClick={()=>setCounter(false)}>{tr('Cancel')}</TradeAction><TradeAction primary disabled={!counterValid||locked||busy} onClick={()=>submit('counterTrade',{offer:cleanTradeBundle(give),request:cleanTradeBundle(want)})}>{phrase('Send counteroffer','Отправить встречное','Надіслати зустрічну')}</TradeAction></>:
        <><TradeAction danger disabled={busy||locked} onClick={()=>submit('respondToTrade',{accept:false})}>{tr('Decline')}</TradeAction>
        {offer.id&&<TradeAction disabled={locked||busy} onClick={()=>{setGive({...EMPTY,...offer.request});setWant({...EMPTY,...offer.offer});setCounter(true);}}>{phrase('Counter','Встречное','Зустрічна')}</TradeAction>}
        <TradeAction primary disabled={busy||locked||!canAccept} onClick={()=>submit('respondToTrade',{accept:true})}>{tr('Accept')}</TradeAction></>}
      </footer>
    </section>:<button type="button" onClick={()=>setExpanded(true)} className="trade-minimized">
      <Icons.Swap size={20}/><span>{tr('Incoming Offer')} · {name}</span><TradeCountdown expiresAt={offer.expiresAt}/>
    </button>}
  </aside>,document.body);
}

function TradeRow({label,tone,selected,onSelect,resources,ratios,bank,exclude,disabled}) {
  return <fieldset className={'trade-builder trade-'+tone}>
    <legend>{label}</legend>
    <div className="trade-resource-grid">
      {RESOURCE_ORDER.map(r=>{
        const Icon=ResourceIcons[r],active=selected===r,have=resources?.[r]??0,ratio=ratios?.[r]??4,left=bank?.[r];
        const unavailable=r===exclude||left===0||(resources&&have<ratio);
        return <button key={r} type="button" className="trade-bank-tile" data-resource={r} aria-pressed={active} disabled={disabled||unavailable} aria-label={label+': '+tr(RESOURCE_LABELS[r])}
          title={tr(RESOURCE_LABELS[r])} onClick={()=>onSelect(active?null:r)}>
          <Icon size={30}/>
          <strong>{resources?ratio+':1':'+1'}</strong>
          {resources?<small>{tr('have')} {have}</small>:left!==undefined?<small>{tr('Bank')} {left}</small>:null}
        </button>;
      })}
    </div>
  </fieldset>;
}

// ---------- Dev card panel ---------------------------------------------

// Each dev card picks an accent terrain so its row's hex badge visually
// ties back to the board. `glyph` overrides the badge symbol when the
// terrain's default silhouette doesn't fit the card's theme.
const DEV_CARD_LABELS = {
  knight: {
    title: 'Knight',
    body: 'Move the robber. Three knights played claims Largest Army.',
    accentTerrain: 'mountains',
  },
  roadBuilding: {
    title: 'Road Building',
    body: 'Place two roads for free on your next two taps.',
    accentTerrain: 'forest',
  },
  yearOfPlenty: {
    title: 'Year of Plenty',
    body: 'Take any two resources from the bank.',
    accentTerrain: 'fields',
  },
  monopoly: {
    title: 'Monopoly',
    body: 'Choose a resource — every other player hands you all of theirs.',
    accentTerrain: 'hills',
  },
  victoryPoint: {
    title: 'Victory Point',
    body: 'Counted toward your score at the end of the game. Not played.',
    accentTerrain: 'pasture',
    // Override: pasture's sheep silhouette doesn't read "victory"; show a
    // trophy instead. The hex background still uses the pasture color so
    // VP cards read as sibling-of-pasture in the hand list.
    glyphIcon: 'Trophy',
  },
};

function countCards(list) {
  const map = {};
  for (const c of list ?? []) map[c] = (map[c] ?? 0) + 1;
  return map;
}

/**
 * Hex-shaped accent badge for a dev card row. Uses the card's accentTerrain
 * for the hex fill + terrain silhouette; if the card's meta specifies a
 * `glyphIcon` (e.g. Trophy for VP), we render that icon inside the hex
 * instead of the terrain's native silhouette.
 */
function DevCardBadge({ meta, size = 56 }) {
  useLanguage();
  if (!meta?.accentTerrain) return null;
  if (meta.glyphIcon && Icons[meta.glyphIcon]) {
    const Glyph = Icons[meta.glyphIcon];
    // Wrap the icon as an SVG group positioned to the center of the 24-unit
    // viewBox TerrainHexBadge uses, scaled so the glyph reads at badge size.
    return (
      <TerrainHexBadge
        terrain={meta.accentTerrain}
        size={size}
        glyph={
          <g transform="translate(6 6) scale(0.5)">
            {/* Glyph is rendered through the Icons catalog which produces a
                full <svg>. We read its path children by rendering it once
                and let CSS + opacity style the color. */}
            <Glyph size={24} />
          </g>
        }
      />
    );
  }
  return <TerrainHexBadge terrain={meta.accentTerrain} size={size} />;
}

function DevCardPanel({ me, game, client, isMyTurn, turnPhase, phase, onClose, pushNotification }) {
  useLanguage();
  const [busy, setBusy] = useState(false);
  const [monopolyPick, setMonopolyPick] = useState(null); // resource id mid-play
  const [plentyOpen, setPlentyOpen] = useState(false);
  const tradable = phase === 'playing' && isMyTurn && turnPhase === 'main';

  // me.developmentCards may be an array (mine) or a number (opponent view — n/a here).
  const owned = Array.isArray(me?.developmentCards) ? me.developmentCards : [];
  const bought = Array.isArray(me?.newDevCards) ? me.newDevCards : [];
  const ownedCounts = countCards(owned);
  const boughtCount = Array.isArray(bought) ? bought.length : (bought ?? 0);
  const deckLeft = game?.devCardDeck ?? 0;
  const alreadyPlayedThisTurn = !!game?.devCardPlayedThisTurn;

  const costOK = me?.resources &&
    me.resources.ore >= 1 &&
    me.resources.grain >= 1 &&
    me.resources.wool >= 1;
  const canBuy = tradable && costOK && deckLeft > 0;

  const buy = async () => {
    if (!canBuy) return;
    setBusy(true);
    try { await client.call('buyDevCard'); }
    catch (err) { pushNotification(friendlyError(err, 'Buy failed')); }
    finally { setBusy(false); }
  };

  const play = async (cardType, params) => {
    if (!tradable || alreadyPlayedThisTurn) return;
    setBusy(true);
    try {
      await client.call('playDevCard', { cardType, params });
      if (cardType === 'roadBuilding' || cardType === 'knight') onClose();
    } catch (err) {
      pushNotification(friendlyError(err, 'Play failed'));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-on-surface/40 backdrop-blur-sm pb-[calc(96px+env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div className="w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
        <Card tone="surface" className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-on-surface">{tr("Development Cards")}</h2>
              <div className="flex items-center flex-wrap gap-2 mt-1"><RepeatedResourceCost cost={BUILDING_COSTS.developmentCard}/><span className="text-xs text-on-surface-variant">{deckLeft} {tr("left in the deck.")}</span></div>
            </div>
            <button
              type="button"
              aria-label={tr("Close")}
              onClick={onClose}
              className="rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container"
            >
              <Icons.X size={18} />
            </button>
          </div>

          {!tradable ? (
            <p className="text-sm text-on-surface-variant">
              {phase !== 'playing' ? tr("Development cards become available during the main phase.") :
               !isMyTurn ? tr("You can only buy/play on your own turn.") :
               turnPhase === 'roll' ? tr("Roll the dice first.") :
               tr("Not a main phase moment.")}
            </p>
          ) : null}

          <Button disabled={!canBuy || busy} onClick={buy}>
            {busy ? tr("Working…") : tr("Buy a Development Card")}
          </Button>

          {alreadyPlayedThisTurn ? (
            <p className="text-xs text-secondary font-semibold">{tr("You've already played a dev card this turn.")}</p>
          ) : null}

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface/60 mb-2">{tr("In Your Hand (")}{owned.length + boughtCount})
            </h3>
            {owned.length === 0 && boughtCount === 0 ? (
              <p className="text-sm text-on-surface-variant">{tr("No cards yet. Buy one above when you can afford it.")}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {Object.entries(ownedCounts).map(([cardType, count]) => {
                  const meta = DEV_CARD_LABELS[cardType] ?? { title: cardType, body: '' };
                  const isPlayable = cardType !== 'victoryPoint' && tradable && !alreadyPlayedThisTurn;
                  return (
                    <div key={cardType} className="rounded-md bg-surface-low p-3 flex items-center gap-3">
                      <DevCardBadge meta={meta} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-on-surface">{tr(meta.title)} <span className="text-on-surface-variant font-normal">× {count}</span></p>
                        <p className="text-xs text-on-surface-variant mt-0.5">{tr(meta.body)}</p>
                      </div>
                      {cardType === 'victoryPoint' ? null : (
                        <Button size="sm" disabled={!isPlayable || busy}
                          onClick={() => {
                            if (cardType === 'monopoly') setMonopolyPick('__open__');
                            else if (cardType === 'yearOfPlenty') setPlentyOpen(true);
                            else play(cardType);
                          }}
                        >{tr("Play")}</Button>
                      )}
                    </div>
                  );
                })}

                {/* Bought-this-turn cards — same hex badge treatment but with
                    a dashed/faded wrapper so you can see they're owed but
                    still locked until next turn. */}
                {Object.entries(countCards(bought)).map(([cardType, count]) => {
                  const meta = DEV_CARD_LABELS[cardType] ?? { title: cardType, body: '' };
                  return (
                    <div
                      key={`new-${cardType}`}
                      className="rounded-md bg-surface-low/60 p-3 flex items-center gap-3 opacity-70 ring-1 ring-outline-variant/40 ring-dashed"
                      style={{ borderStyle: 'dashed' }}
                    >
                      <DevCardBadge meta={meta} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-on-surface flex items-center gap-2 flex-wrap">
                          {tr(meta.title)}
                          <span className="text-on-surface-variant font-normal">× {count}</span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-surface-high px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">{tr("Locked · next turn")} </span>
                        </p>
                        <p className="text-xs text-on-surface-variant mt-0.5">{tr(meta.body)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>

      {monopolyPick === '__open__' ? (
        <ResourcePickerModal
          title={tr("Monopoly — pick a resource")}
          body={tr("Every other player hands you all of that resource.")}
          onPick={async (resource) => {
            setMonopolyPick(null);
            await play('monopoly', { resource });
            onClose();
          }}
          onCancel={() => setMonopolyPick(null)}
        />
      ) : null}

      {plentyOpen ? (
        <YearOfPlentyModal
          bank={game?.bank}
          busy={busy}
          onTake={async (resources) => {
            await play('yearOfPlenty', { resources });
            setPlentyOpen(false);
            onClose();
          }}
          onCancel={() => setPlentyOpen(false)}
        />
      ) : null}
    </div>,
    document.body
  );
}

// ---------- Year of Plenty: choose both cards, then play ---------------
//
// One action (F20): the two picks go with the play, so nothing is left
// pending across the roll or a robber move. A resource the bank can't
// cover is greyed out.

function YearOfPlentyModal({ bank, busy, onTake, onCancel }) {
  useLanguage();
  const [picks, setPicks] = useState([]);
  const left = (r) => (bank?.[r] ?? 2) - picks.filter((x) => x === r).length;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 backdrop-blur-sm px-4" onClick={onCancel}>
      <Card tone="surface" className="w-full max-w-sm flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-on-surface/50">{tr("Year of Plenty")}</p>
          <h2 className="text-lg font-bold text-on-surface mt-1">{tr("Take any 2 cards from the bank")}</h2>
          <p className="text-sm text-on-surface-variant mt-1" aria-live="polite">
            {picks.length === 0 ? tr("Tap a resource. The same one twice is fine.") :
             <>{tr('Chosen:')} {describeBundle(Object.fromEntries(RESOURCE_ORDER.map(r=>[r,picks.filter(p=>p===r).length])))}</>}
          </p>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {RESOURCE_ORDER.map((r) => {
            const Icon = ResourceIcons[r];
            return (
              <button
                key={r}
                type="button"
                disabled={busy || picks.length >= 2 || left(r) <= 0}
                onClick={() => setPicks((p) => (p.length < 2 ? [...p, r] : p))}
                className="flex flex-col items-center gap-1 rounded-md bg-surface-high px-2 py-3 text-xs font-bold text-on-surface hover:bg-surface-highest disabled:opacity-40"
              >
                <span aria-hidden="true" className={HUD_TINTS[r] ?? ''}>{Icon ? <Icon size={28} /> : null}</span>
                <span className="sr-only">{tr(RESOURCE_LABELS[r])}</span>
              </button>
            );
          })}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="tertiary" onClick={picks.length ? () => setPicks([]) : onCancel}>
            {picks.length ? tr("Clear") : tr("Cancel")}
          </Button>
          <Button disabled={busy || picks.length !== 2} onClick={() => onTake(picks)}>
            {busy ? tr("Taking…") : tr("Take them")}
          </Button>
        </div>
      </Card>
    </div>,
    document.body
  );
}

// ---------- Generic resource picker (Monopoly) --------------------------

function ResourcePickerModal({ title, body, onPick, onCancel }) {
  useLanguage();
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 backdrop-blur-sm px-4">
      <Card tone="surface" className="w-full max-w-sm flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-bold text-on-surface">{title}</h2>
          <p className="text-sm text-on-surface-variant mt-1">{body}</p>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {RESOURCE_ORDER.map((r) => {
            const Icon = ResourceIcons[r];
            return (
              <button
                key={r}
                type="button"
                onClick={() => onPick(r)}
                className="flex flex-col items-center gap-1 rounded-md bg-surface-high px-2 py-3 text-xs font-bold text-on-surface hover:bg-surface-highest"
              >
                <span aria-hidden="true" className={HUD_TINTS[r] ?? ''}>{Icon ? <Icon size={28} /> : null}</span>
                <span className="sr-only">{tr(RESOURCE_LABELS[r])}</span>
              </button>
            );
          })}
        </div>
        <Button variant="tertiary" onClick={onCancel}>{tr("Cancel")}</Button>
      </Card>
    </div>,
    document.body
  );
}

// ---------- Status panel (live scoreboard) -----------------------------
//
// Ranks every player by public victory points and surfaces the pieces they
// have left + the longest-road / largest-army badges. Sits on top of the
// live gameState, so scores update as settlements, cities, roads, knights,
// and dev-card VPs land — no polling, no refresh.

// Recent public table events observed during this connection. No hidden
// resource or private card data is recorded.
function StatusPanel({ game, me, playerId, currentIndex, onClose }) {
  useLanguage();
  const players = game?.players ?? [];
  const winner = findWinner(players, game?.winner);
  const victoryTarget = game?.settings?.victoryPoints ?? 10;

  // Public VP is authoritative during the game. Hidden VP dev cards only
  // flip public once the game ends — getPlayerView masks them for others.
  const ranked = useMemo(
    () => players
      .map((p, seat) => ({ ...p, seat, colorSlot: colorSeat(p, seat) }))
      .sort((a, b) => (b.victoryPoints ?? 0) - (a.victoryPoints ?? 0)),
    [players]
  );

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-on-surface/40 backdrop-blur-sm pb-[calc(96px+env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div className="w-full max-w-md mx-2" onClick={(e) => e.stopPropagation()}>
        <Card
          tone="surface"
          padded={false}
          className="flex flex-col max-h-[min(calc(100dvh-88px-env(safe-area-inset-bottom)-96px),720px)] overflow-y-auto"
        >
          <div className="sticky top-0 z-10 px-5 pt-5 pb-3 bg-surface">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-on-surface">{tr("Expedition Status")}</h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {winner
                    ? `${winner.name} won the expedition.`
                    : `First to ${victoryTarget} VP wins.`}
                </p>
              </div>
              <button
                type="button"
                aria-label={tr("Close")}
                onClick={onClose}
                className="rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container"
              >
                <Icons.X size={18} />
              </button>
            </div>
          </div>

          <div className="px-5 pb-5 flex flex-col gap-2">
            {ranked.map((p, rank) => (
              <PlayerScoreRow
                key={p.id}
                player={p}
                rank={rank}
                isMe={p.id === playerId}
                isCurrent={p.seat === currentIndex}
                victoryTarget={victoryTarget}
                archipelago={isArchipelago(game)}
              />
            ))}
          </div>
        </Card>
      </div>
    </div>,
    document.body
  );
}

function PlayerScoreRow({ player, rank, isMe, isCurrent, victoryTarget, archipelago=false }) {
  useLanguage();
  const vp = player.victoryPoints ?? 0;
  const factionClass = factionBgForSeat(player.colorSlot ?? player.seat);

  // Resource / dev-card counts differ in shape between self (object/array)
  // and opponents (number). Normalize to a number for display.
  const resourceCount = typeof player.resources === 'number'
    ? player.resources
    : Object.values(player.resources ?? {}).reduce((a, b) => a + b, 0);
  const devCardCount = Array.isArray(player.developmentCards)
    ? player.developmentCards.length
    : (player.developmentCards ?? 0);
  const newDevCount = Array.isArray(player.newDevCards)
    ? player.newDevCards.length
    : (player.newDevCards ?? 0);
  const totalDev = devCardCount + newDevCount;

  // Pieces LEFT in the supply (what the server sends). Derive "placed" to
  // give players a more intuitive read ("3/5 settlements built").
  const settlementsPlaced = 5 - (player.settlements ?? 5);
  const citiesPlaced = 4 - (player.cities ?? 4);
  const roadsPlaced = 15 - (player.roads ?? 15);

  return (
    <div
      className={[
        'relative overflow-hidden rounded-xl p-3 pl-5',
        isCurrent ? 'bg-surface-highest shadow-ambient' : 'bg-surface-low',
      ].join(' ')}
    >
      <FactionStripe faction={factionForSeat(player.colorSlot ?? player.seat)} />
      <div className="flex items-start gap-3">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-on-primary ${factionClass}`}>
          {rank + 1}
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <p className="truncate text-base font-bold text-on-surface">{player.name}</p>
              {isMe ? <Badge tone="secondary">{tr("You")}</Badge> : null}
              {isCurrent ? <Badge>{tr("Turn")}</Badge> : null}
            </div>
            <div className="flex items-baseline gap-1 shrink-0">
              <span className="text-2xl font-extrabold text-primary">{vp}</span>
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface/60">/ {victoryTarget} {tr("VP")}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[10px] font-bold uppercase tracking-wider">
            {player.hasLongestRoad ? <AchievementPill>{tr("Longest Road · +2")}</AchievementPill> : null}
            {player.hasLargestArmy ? <AchievementPill>{tr("Largest Army · +2")}</AchievementPill> : null}
            {player.islandBonus?<AchievementPill>{phrase('New island · +2','Новый остров · +2','Новий острів · +2')}</AchievementPill>:null}
          </div>

          <div className="grid grid-cols-5 gap-2 text-center text-[11px]">
            <Stat label={tr("Settle")} value={settlementsPlaced} max={5} />
            <Stat label={tr("City")} value={citiesPlaced} max={4} />
            <Stat label={archipelago?phrase("Routes","Маршруты","Маршрути"):tr("Roads")} value={roadsPlaced} max={15} />
            <Stat label={tr("Knights")} value={player.knightsPlayed ?? 0} />
            <Stat label={tr("Cards")} value={resourceCount} sub={totalDev ? `+${totalDev} dev` : undefined} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Badge({ children, tone = 'primary' }) {
  useLanguage();
  const cls = tone === 'primary'
    ? 'bg-primary/10 text-primary'
    : 'bg-secondary/15 text-secondary';
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${cls}`}>
      {children}
    </span>
  );
}

function AchievementPill({ children }) {
  useLanguage();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary text-on-primary px-2 py-0.5">
      <Icons.Check size={10} />
      {children}
    </span>
  );
}

function Stat({ label, value, max, sub }) {
  useLanguage();
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-md bg-surface px-1 py-1.5">
      <span className="text-base font-extrabold text-on-surface leading-none">
        {value}{max !== undefined ? <span className="text-[10px] font-normal text-on-surface-variant">/{max}</span> : null}
      </span>
      <span className="text-[9px] font-bold uppercase tracking-wider text-on-surface-variant">{label}</span>
      {sub ? <span className="text-[9px] text-on-surface-variant">{sub}</span> : null}
    </div>
  );
}

// ---------- Tab panels (stubs for remaining) ---------------------------

function TabPanel({ tab, onClose }) {
  useLanguage();
  const TITLES = {
    cards: { title: tr("Development Cards"), hint: 'Knight, road-building, monopoly and more. Phase 1.9.' },
  };
  const copy = TITLES[tab] ?? { title: tab, hint: 'Coming soon.' };
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-on-surface/40 backdrop-blur-sm pointer-events-auto pb-[calc(96px+env(safe-area-inset-bottom))]" onClick={onClose}>
      <div className="w-full max-w-md mx-4" onClick={(e) => e.stopPropagation()}>
        <Card tone="surface" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-on-surface">{copy.title}</h2>
            <button
              type="button"
              aria-label={tr("Close")}
              onClick={onClose}
              className="rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container"
            >
              <Icons.X size={18} />
            </button>
          </div>
          <p className="text-sm text-on-surface-variant">{copy.hint}</p>
        </Card>
      </div>
    </div>,
    document.body
  );
}

// ---------- Game-over overlay ------------------------------------------

// ---------- Steal result toast ----------------------------------------
// Shows exactly once per robber-move: self-dismisses after 4s, or on tap.

function StealResultToast({ pending, onDismiss }) {
  useLanguage();
  useEffect(() => {
    const t = setTimeout(onDismiss, 4000);
    return () => clearTimeout(t);
  }, [pending, onDismiss]);

  const gained=pending.variant==='stole';
  const name=pending.otherPlayer;
  const Icon=ResourceIcons[pending.resource];
  const message=gained
    ? phrase(`You stole from ${name}`,`Вы забираете у игрока «${name}»`,`Ви забираєте у гравця «${name}»`)
    : phrase(`${name} stole from you`,`${name} забирает у вас`,`${name} забирає у вас`);
  const resourceLabel=Icon?tr(RESOURCE_LABELS[pending.resource]):phrase('Resource','Ресурс','Ресурс');
  const tone=gained?'bg-primary text-on-primary':'bg-secondary text-on-secondary';

  return createPortal(
    <div
      className="fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+60px)] z-[65] flex justify-center px-4 pointer-events-none"
      onClick={onDismiss}
    >
      <div role="status" data-steal-result={pending.variant} className={`pointer-events-auto rounded-2xl px-3 py-2 text-sm font-extrabold shadow-ambient flex items-center gap-2 max-w-full ${tone}`}>
        <span className="min-w-0 break-words">{message}</span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-surface px-2 py-1 text-on-surface" role="img" data-resource={pending.resource} aria-label={`${gained?'+':'−'}1 ${resourceLabel}`}>
          {Icon?<Icon size={24}/>:<span aria-hidden="true">?</span>}
          <strong aria-hidden="true">{gained?'+':'−'}1</strong>
        </span>
      </div>
    </div>,
    document.body
  );
}

function GameOverOverlay({ winner, players, myPlayerId, onLeave, game, client }) {
  useLanguage();
  const ranked = useMemo(
    () => [...(players ?? [])].sort((a, b) => (b.victoryPoints ?? 0) - (a.victoryPoints ?? 0)),
    [players]
  );
  const iWon = winner?.id === myPlayerId;
  const [viewHistory,setViewHistory]=useState(false);
  if(viewHistory)return <HistoryPanel game={game} client={client} showStats onClose={()=>setViewHistory(false)}/>;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/60 backdrop-blur-sm px-4">
      <Card tone="surface" className="w-full max-w-md flex flex-col gap-4 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-on-surface/50">{tr("Expedition Concluded")}</p>
        <h2 className="text-4xl font-extrabold tracking-display text-primary">
          {winner ? (iWon ? tr("You Won") : `${winner.name} won`) : tr("The game has ended")}
        </h2>
        <div className="flex flex-col gap-1 text-left">
          {ranked.map((p, i) => (
            <div key={p.id} className="flex items-center justify-between rounded-md bg-surface-low px-3 py-2">
              <span className="flex items-center gap-3">
                <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold text-on-primary ${
                  factionBgForSeat(colorSeat(p, players.findIndex((x) => x.id === p.id)))
                }`}>
                  {i + 1}
                </span>
                <span className="text-sm font-bold text-on-surface">{p.name}</span>
                {p.id === myPlayerId ? <span className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">{tr("you")}</span> : null}
              </span>
              <span className="text-sm font-extrabold text-primary">{p.victoryPoints ?? 0} {tr("VP")}</span>
            </div>
          ))}
        </div>
        <Button variant="secondary" onClick={()=>setViewHistory(true)}>{phrase("Statistics & replay","Статистика и повтор","Статистика й повтор")}</Button>
        <Button onClick={onLeave}>{tr("Back to Landing")}</Button>
      </Card>
    </div>,
    document.body
  );
}

// ---------- Modal overlay (steal chooser) ------------------------------

function ModalOverlay({ children, onClose }) {
  useLanguage();
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/45 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm">{children}</div>
    </div>,
    document.body
  );
}

// ---------- Discard dialog ---------------------------------------------

function DiscardDialog({ required, resources, onSubmit, locked = false }) {
  useLanguage();
  const [picks, setPicks] = useState(() =>
    Object.fromEntries(RESOURCE_ORDER.map((r) => [r, 0]))
  );
  const total = RESOURCE_ORDER.reduce((sum, r) => sum + (picks[r] ?? 0), 0);
  const adjust = (r, delta) => {
    setPicks((prev) => {
      const curr = prev[r] ?? 0;
      const max = resources?.[r] ?? 0;
      const next = Math.max(0, Math.min(max, curr + delta));
      return { ...prev, [r]: next };
    });
  };
  const canSubmit = total === required;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/55 backdrop-blur-sm px-4">
      <Card tone="surface" className="w-full max-w-md flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-bold text-on-surface">{tr("You rolled into a 7")}</h2>
          <p className="text-sm text-on-surface-variant mt-1">{tr("Discard")} <span className="font-bold text-primary">{required}</span> {tr("cards. Tap + / − to pick.")} </p>
        </div>
        <div className="flex flex-col gap-2">
          {RESOURCE_ORDER.map((r) => {
            const Icon = ResourceIcons[r];
            return (
              <div key={r} className="flex items-center justify-between rounded-md bg-surface p-3">
                <div className="flex items-center gap-2">
                  <span aria-hidden="true" className={HUD_TINTS[r] ?? ''}>{Icon ? <Icon size={28} /> : null}</span>
                  <div className="flex flex-col">
                    <span className="sr-only">{tr(RESOURCE_LABELS[r])}</span>
                    <span className="text-xs text-on-surface-variant">{tr("Have:")} {resources?.[r] ?? 0}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Less ${tr(RESOURCE_LABELS[r])}`}
                    onClick={() => adjust(r, -1)}
                    className="h-9 w-9 rounded-full bg-surface-high text-on-surface font-bold"
                  >−</button>
                  <span className="min-w-[2ch] text-center text-base font-extrabold text-on-surface">{picks[r]}</span>
                  <button
                    type="button"
                    aria-label={`More ${tr(RESOURCE_LABELS[r])}`}
                    onClick={() => adjust(r, +1)}
                    className="h-9 w-9 rounded-full bg-surface-high text-on-surface font-bold"
                  >+</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-on-surface-variant">{tr("Picked")} <span className="font-bold text-on-surface">{total}</span> / {required}
          </span>
          <Button disabled={!canSubmit || locked} onClick={() => onSubmit(picks)}>{tr("Confirm")}</Button>
        </div>
      </Card>
    </div>,
    document.body
  );
}

export default Board;
