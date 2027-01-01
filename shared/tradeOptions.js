/**
 * Optional trade lifecycle and counteroffers. All rules remain server-side;
 * a counter uses the same settlement-phase/affordability checks as a normal trade.
 * The original offer stays active while a counter is awaiting the turn owner's choice.
 */
import { RESOURCE_KEYS, respondToTrade } from './gameLogic.js';
export const TRADE_TIMEOUTS = [0,15,30,60];
const failure = error => ({success:false,error});
const validBundle = b => !!b && typeof b === 'object' && !Array.isArray(b)
  && Object.keys(b).every(k => RESOURCE_KEYS.includes(k) && Number.isInteger(b[k]) && b[k] >= 0 && b[k] <= 50)
  && Object.values(b).some(n=>n>0);
const canCover = (hand,bundle) => Object.entries(bundle).every(([r,n]) => (hand?.[r]??0)>=n);

export function identifyTrade(game,id,seconds=0,now=Date.now()){
  if(!game.tradeOffer) return;
  game.tradeOffer.id=id;
  game.tradeOffer.expiresAt=seconds ? now+seconds*1000 : null;
  game.tradeOffer.counters={};
}
export const tradeExpired = (game,now=Date.now()) => !!game?.tradeOffer?.expiresAt && game.tradeOffer.expiresAt <= now;
export function checkTrade(game,id,now=Date.now()){
  if(!game?.tradeOffer)return failure('No trade offer');
  if(id && game.tradeOffer.id!==id)return failure('That offer is no longer active');
  if(tradeExpired(game,now))return failure('Trade offer expired');
  return {success:true};
}
export function counterTrade(game,playerId,tradeId,offer,request,now=Date.now()){
  const active=checkTrade(game,tradeId,now);
  if(!active.success)return active;
  const t=game.tradeOffer;
  const playerIndex=game.players.findIndex(p=>p.id===playerId);
  if(playerIndex<0||playerIndex===t.from)return failure('Only another player can counter');
  if(game.phase!=='playing'||game.turnPhase!=='main'||game.currentPlayerIndex!==t.from)return failure('Cannot trade now');
  if(t.responses?.[playerId])return failure('You already responded to this offer');
  if(!validBundle(offer)||!validBundle(request)||RESOURCE_KEYS.some(k=>offer[k]>0&&request[k]>0))
    return failure('Invalid counteroffer');
  if(!canCover(game.players[playerIndex].resources,offer))return failure('You do not have the cards offered');
  // Do not reveal whether the active player could afford a counter. It is
  // checked only for the active player on accepting the counter.
  t.responses[playerId]='counter';
  (t.counters??={})[playerId]={offer,request};
  return {success:true};
}
export function resolveCounter(game,proposerId,tradeId,counterPlayerId,accept,now=Date.now()){
  const active=checkTrade(game,tradeId,now);
  if(!active.success)return active;
  const t=game.tradeOffer;
  if(game.currentPlayerIndex!==t.from||game.phase!=='playing'||game.turnPhase!=='main'||game.players[t.from]?.id!==proposerId)
    return failure('Only the current proposer can review a counteroffer');
  const counter=t.counters?.[counterPlayerId];
  if(!counter)return failure('No such counteroffer');
  if(!accept){
    delete t.counters[counterPlayerId];
    t.responses[counterPlayerId]='decline';
    if(game.players.every((p,i)=>i===t.from||t.responses[p.id]==='decline'))game.tradeOffer=null;
    return {success:true,traded:false};
  }
  // A normal trade runs from the active player to a second player. Counter
  // bundles are in the other player's perspective; reverse for settlement.
  // On a failed legality check restore the original offer unchanged.
  game.tradeOffer={from:t.from,offer:counter.request,request:counter.offer,responses:{}};
  let result;
  try { result=respondToTrade(game,counterPlayerId,true); }
  finally { if(!result?.success)game.tradeOffer=t; }
  return result?.success ? result : failure('The counteroffer can no longer be completed');
}

/** Capture the two private perspectives before settlement clears the offer.
 * Callers must only deliver these messages after a successful persisted trade. */
export function tradeReceipts(game, otherPlayerId, counter=false){
  const t=game.tradeOffer;
  const proposer=game.players[t?.from];
  const other=game.players.find(p=>p.id===otherPlayerId);
  const terms=counter?t?.counters?.[otherPlayerId]:t;
  if(!proposer||!other||proposer.id===other.id||!terms)return [];
  const give={...(counter?terms.request:terms.offer)};
  const receive={...(counter?terms.offer:terms.request)};
  const base={type:'tradeReceipt',tradeId:t.id,status:'completed'};
  return [
    {playerId:proposer.id,message:{...base,role:'proposer',counterparty:other.name,give,receive}},
    {playerId:other.id,message:{...base,role:'responder',counterparty:proposer.name,give:receive,receive:give}}
  ];
}
