import { create } from 'zustand';
import { create as mutate } from 'mutative';
import { getVertexAdjacentHexes } from '../../../shared/gameLogic.js';
import { bankShortageMessage, devCardMessage, turnOrderMessage } from '../lib/game-ui';

/**
 * Per-player game view from the server (authoritative).
 * Null until the first `gameState` message arrives.
 * Shape matches what party/server.js sends via getPlayerView() + broadcastGameState().
 *
 * The identity trick: server snapshots replace the whole tree, but mutative only
 * rewrites the branches we assign to. Untouched refs (players[0], hexes, etc.)
 * stay identical across frames, so React.memo on SVG children actually works.
 */
const initial = {
  game: null,
  lastRoll: null,
  chatMessages: [],
  pendingSteal: null,
  notifications: [],
  gameLog: [],
  portVoyages: [],
  buildEffects: [],
  rollEffect: null,
  harvestEffect: null,
  tradeReceipt: null,
};

const asDraft = (recipe) => (state) => mutate(state, recipe);

export const useGameStore = create((set, get) => ({
  ...initial,

  reset: () => set(() => ({ ...initial })),

  setGame: (snapshot) => set(asDraft((d) => { d.game = snapshot; })),
  // Only transitions between authoritative snapshots animate; initial load
  // and reconnect never replay existing pieces.
  applySnapshot: (snapshot) => {
    const prev=get().game;
    const id=Date.now()+Math.random();
    const effects=[];
    if(prev?.phase!=='lobby' && prev?.hexes && snapshot?.hexes){
      for(const [key,v] of Object.entries(snapshot.vertices??{})){
        if(v.building && prev.vertices?.[key]?.building!==v.building)
          effects.push({id,key,kind:v.building});
      }
      for(const [key,e] of Object.entries(snapshot.edges??{})){
        if(e.road && !prev.edges?.[key]?.road) effects.push({id,key,kind:'road'});
      }
    }
    set(asDraft(d=>{d.game=snapshot;if(effects.length)d.buildEffects.push(...effects);}));
    if(effects.length)setTimeout(()=>set(asDraft(d=>{d.buildEffects=d.buildEffects.filter(e=>e.id!==id);})),1550);
  },

  pushNotification: (message) => {
    const id = Date.now() + Math.random();
    set(asDraft((d) => {
      d.notifications.push({ id, message });
    }));
    setTimeout(() => {
      set(asDraft((d) => {
        d.notifications = d.notifications.filter((n) => n.id !== id);
      }));
    }, 4000);
  },

  dismissTradeReceipt: () => set({tradeReceipt:null}),

  clearPendingSteal: () => set(asDraft((d) => { d.pendingSteal = null; })),

  /**
   * Single entry point for every server message. Keep the switch exhaustive so
   * new server events show up as "unknown message type" warnings, not silent drops.
   */
  applyServerMessage: (msg) => {
    if(msg.type==='gameState'){get().applySnapshot(msg.state);return;}
    if(msg.type==='tradeReceipt'){
      const receipt={...msg,id:Date.now()+Math.random()};
      set({tradeReceipt:receipt});
      setTimeout(()=>{if(get().tradeReceipt?.id===receipt.id)set({tradeReceipt:null});},6500);
      return;
    }
    if (['gameStarted','diceRolled','settlementPlaced','roadPlaced','cityBuilt','robberMoved','turnEnded','tradeAccepted','portTrade'].includes(msg.type)) {
      const player=get().game?.players?.find(p=>p.id===msg.playerId)?.name;
      const event={type:msg.type,player,total:msg.type==='diceRolled'?msg.roll?.total:undefined,at:Date.now()};
      set(asDraft(d=>{d.gameLog.push(event);if(d.gameLog.length>150)d.gameLog.shift();}));
    }
    if(msg.type==='portTrade'){
      const id=Date.now()+Math.random();
      set(asDraft(d=>{d.portVoyages.push({id,portIndex:msg.portIndex});if(d.portVoyages.length>12)d.portVoyages.shift();}));
      setTimeout(()=>set(asDraft(d=>{d.portVoyages=d.portVoyages.filter(v=>v.id!==id);})),16000);
      return;
    }
    if(msg.type==='diceRolled' && msg.roll?.total!=null){
      const id=Date.now()+Math.random();
      const game=get().game;
      const hexKeys=Object.entries(game?.hexes??{}).filter(([k,h])=>h.number===msg.roll.total && h.resource && k!==game.robber).map(([k])=>k);
      set(asDraft(d=>{d.rollEffect={id,roll:msg.roll,playerId:msg.playerId};d.harvestEffect={id,total:msg.roll.total,hexKeys,flights:[],raidVertices:msg.raid?.vertices??[]};}));
      setTimeout(()=>set(asDraft(d=>{if(d.rollEffect?.id===id)d.rollEffect=null;})),1900);
      setTimeout(()=>set(asDraft(d=>{if(d.harvestEffect?.id===id)d.harvestEffect=null;})),4300);
    }
    if(msg.type==='resourcesDistributed'){
      const game=get().game, effect=get().harvestEffect;
      if(game && effect?.total===msg.fromRoll){
        // The public distribution event contains actual amounts, including
        // bank shortages. Map each paid resource to its contributing corner.
        const remaining=new Map((msg.allGains??[]).map(g=>[g.playerIndex,{...g.gains}]));
        const active=new Set(effect.hexKeys);
        const flights=[];
        for(const [vKey,v] of Object.entries(game.vertices??{})){
          if(!v.building)continue;
          const gains=remaining.get(v.owner);
          if(!gains)continue;
          for(const h of getVertexAdjacentHexes(game,vKey)){
            const hKey=`${h.q},${h.r}`;
            if(!active.has(hKey))continue;
            const amount=Math.min(v.building==='city'&&!v.citadel?.damaged&&!effect.raidVertices?.includes(vKey)?2:1,gains[h.resource]??0);
            if(amount>0){gains[h.resource]-=amount;flights.push({vKey,hKey,resource:h.resource,amount});}
          }
        }
        set(asDraft(d=>{if(d.harvestEffect?.id===effect.id)d.harvestEffect.flights=flights;}));
      }
    }
    // Toasts are side effects (they schedule their own removal), so they go
    // through pushNotification after the state update rather than inside it.
    if (msg.type === 'achievementChanged') {
      get().pushNotification(achievementMessage(get().game, msg));
      return;
    }
    if(msg.type==='botStalled'){
      const name=get().game?.players?.find(p=>p.id===msg.playerId)?.name??'Bot';
      get().pushNotification(`${name}: could not complete its move.`);return;
    }
    if (msg.type === 'error') {
      get().pushNotification(msg.message || 'Unknown error');
      return;
    }
    if (msg.type === 'gameStarted') {
      // Seats are shuffled at start; say who goes when (U10).
      const g = get().game;
      const myId = g?.players?.[g?.myIndex]?.id;
      const text = turnOrderMessage(msg.turnOrder, myId);
      if (text) get().pushNotification(text);
      return;
    }
    if (msg.type === 'devCardPlayed') {
      const g = get().game;
      const text = devCardMessage(g, msg, g?.players?.[g?.myIndex]?.id);
      if (text) get().pushNotification(text);
      return;
    }
    if (msg.type === 'settingsChanged') {
      // The host already sees their change; tell everyone else.
      const g = get().game;
      if (g && g.hostId !== g.players?.[g.myIndex]?.id) get().pushNotification(`${msg.by} changed the table rules`);
      return;
    }
    if (msg.type === 'robberRested') {
      get().pushNotification('A 7 in the opening rounds: no discards and the robber stays put.');
      return;
    }
    if (msg.type === 'bankShortage') {
      const text = bankShortageMessage(msg);
      if (text) get().pushNotification(text);
      return;
    }
    if (msg.type === 'tradeVoided') {
      // The offer itself disappears with the gameState that follows.
      get().pushNotification(`Offer withdrawn: ${msg.reason || 'it can no longer be covered'}`);
      return;
    }
    set(asDraft((d) => {
      switch (msg.type) {
        case 'gameState':
          d.game = msg.state;
          return;
        case 'diceRolled':
          // Server sends { roll: { die1, die2, total }, playerId }.
          d.lastRoll = {
            total: msg.roll?.total ?? null,
            die1: msg.roll?.die1 ?? null,
            die2: msg.roll?.die2 ?? null,
            playerId: msg.playerId,
          };
          return;

        case 'resourcesDistributed':
          // Bookkeeping only; the authoritative totals land in the next gameState.
          return;

        case 'resourcesReceived':
          // Personal notification — the gameState tick will carry the exact counts.
          return;

        case 'robberMoved':
          // Handled via gameState tick.
          return;

        case 'stealResult':
          d.pendingSteal = { variant: msg.variant, resource: msg.resource, otherPlayer: msg.otherPlayer };
          return;

        case 'chatMessage':
          d.chatMessages.push(msg);
          if (d.chatMessages.length > 200) d.chatMessages.splice(0, d.chatMessages.length - 200);
          return;

        // Events handled purely via the gameState tick that accompanies them.
        // Trade events included: the Board reads `game.tradeOffer` directly.
        case 'playerJoined':
        case 'playerDisconnected':
        case 'playerReconnected':
        case 'boardShuffled':
        case 'settlementPlaced':
        case 'roadPlaced':
        case 'cityBuilt':
        case 'cityDeveloped':
        case 'siteSurveyed':
        case 'tradeProposed':
        case 'tradeAccepted':
        case 'tradeDeclined':
        case 'tradeCancelled':
        case 'specialBuildingPhaseStarted':
        case 'specialBuildingPhaseEnded':
        case 'specialBuildNext':
        case 'turnEnded':
          return;

        default:
          if (import.meta.env.DEV) {
            console.warn('[gameStore] unhandled server message type:', msg.type, msg);
          }
      }
    }));
  },
}));

/**
 * Toast text for a longest-road / largest-army handoff. Pure, so it can be
 * unit-tested; `game` may be null before the first snapshot.
 */
export function achievementMessage(game, msg) {
  const kindLabel = msg.kind === 'longestRoad' ? 'Longest Road' : 'Largest Army';
  const nameOf = (id) => game?.players?.find((p) => p.id === id)?.name;
  const newName = nameOf(msg.newHolderId);
  const prevName = nameOf(msg.previousHolderId);
  if (newName && prevName) return `${newName} took ${kindLabel} from ${prevName}`;
  if (newName) return `${newName} claims ${kindLabel}`;
  if (prevName) return `${prevName} lost ${kindLabel}`;
  return `${kindLabel} is contested`;
}
