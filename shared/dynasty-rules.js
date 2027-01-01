/** Original public market contracts. No hidden cards, extra phase or changes
 * to bank/player trading. Offer IDs never repeat, even after refill. */
import {hasModule} from './module-registry.js';

export const CONTRACT_LIMIT=2;
export const CONTRACT_SLOTS=3;
export const MAX_CONTRACT_ID=CONTRACT_SLOTS+6*CONTRACT_LIMIT-1;
export const CONTRACT_TYPES=Object.freeze({
  harbor:Object.freeze({brick:2,lumber:1,wool:1}),
  granary:Object.freeze({grain:2,brick:1,ore:1}),
  shipyard:Object.freeze({lumber:2,wool:1,ore:1}),
  foundry:Object.freeze({ore:2,lumber:1,grain:1}),
  textiles:Object.freeze({wool:2,grain:1,brick:1}),
});
const types=Object.keys(CONTRACT_TYPES);

export function createDynasties(){
  return {offers:types.slice(0,CONTRACT_SLOTS).map((kind,id)=>({id,kind})),nextId:CONTRACT_SLOTS,completed:[],lastContractTurn:null};
}
export function publicDynasties(state){
  if(!state)return undefined;
  return {offers:state.offers.map(o=>({id:o.id,kind:o.kind})),
    completed:state.completed.map(c=>({id:c.id,kind:c.kind,playerId:c.playerId})),
    lastContractTurn:state.lastContractTurn};
}
export function contractCount(state,id){
  return id?state?.completed?.filter(c=>c.playerId===id).length??0:0;
}
export function canFulfillContract(game,playerId,id){
  if(!hasModule(game,'dynasties')||!game.dynasties)return {valid:false,error:'Contracts are not enabled'};
  const state=game.dynasties,p=game.players.find(p=>p.id===playerId);
  if(!p||game.phase!=='playing'||game.turnPhase!=='main'||game.specialBuildingPhase||game.players[game.currentPlayerIndex]?.id!==playerId||!Number.isInteger(game.turnNumber)||game.turnNumber<1)return {valid:false,error:'Deliver on your own main turn'};
  if(game.tradeOffer)return {valid:false,error:'Finish the trade first'};
  if(state.lastContractTurn===game.turnNumber)return {valid:false,error:'One contract per turn'};
  if(contractCount(state,playerId)>=CONTRACT_LIMIT)return {valid:false,error:'Contract limit reached'};
  const offer=Number.isInteger(id)&&id>=0&&id<=MAX_CONTRACT_ID?state.offers.find(o=>o.id===id):null;
  if(!offer||!Object.hasOwn(CONTRACT_TYPES,offer.kind))return {valid:false,error:'Contract no longer available'};
  const cost=CONTRACT_TYPES[offer.kind];
  if(typeof p.resources!=='object'||!Object.entries(cost).every(([r,n])=>(p.resources?.[r]??0)>=n))return {valid:false,error:'Not enough cargo'};
  return {valid:true,offer,cost};
}

/** Called only after validation and payment, including the last possible
 * delivery. The sequence is predictable but the exact remaining offers
 * depend on which contracts players select. */
export function recordContract(state,offer,playerId,turn){
  const index=state.offers.findIndex(o=>o.id===offer.id);
  state.completed.push({id:offer.id,kind:offer.kind,playerId});
  state.lastContractTurn=turn;
  const occupied=new Set(state.offers.map(o=>o.kind)); // also avoid replacing with same kind
  let id=state.nextId++;
  const kind=Array.from({length:types.length},(_,i)=>types[(id+i)%types.length]).find(k=>!occupied.has(k));
  state.offers[index]={id,kind};
}
