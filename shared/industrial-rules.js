/** Standalone, original economy prototype. Integrate only after the preceding
 * release passes its browser gate. A permanent specialization per player,
 * mixed inputs, bank-limited output, no points or mandatory phases. */
import {hasModule} from './module-registry.js';
export const FACTORY_COST=Object.freeze({brick:1,lumber:1,ore:1});
export const RECIPES=Object.freeze({
  brick:Object.freeze({lumber:1,wool:1}),
  lumber:Object.freeze({wool:1,grain:1}),
  wool:Object.freeze({grain:1,ore:1}),
  grain:Object.freeze({ore:1,brick:1}),
  ore:Object.freeze({brick:1,lumber:1}),
});
export const createIndustry=()=>({facilities:[]});
export function publicIndustry(state){
  return state?{facilities:state.facilities.map(f=>({playerId:f.playerId,output:f.output,builtTurn:f.builtTurn,lastRunTurn:f.lastRunTurn,runs:f.runs}))}:undefined;
}
export const facilityFor=(state,playerId)=>state?.facilities.find(f=>f.playerId===playerId);
const fail=error=>({valid:false,error});
function mainTurn(game,id){
  if(!hasModule(game,'industry')||!game.industry)return fail('Industry not enabled');
  const p=game.players.find(p=>p.id===id);
  if(!p||game.phase!=='playing'||game.turnPhase!=='main'||game.specialBuildingPhase||game.players[game.currentPlayerIndex]?.id!==id||!Number.isInteger(game.turnNumber)||game.turnNumber<1)return fail('Use your own main turn');
  if(game.tradeOffer)return fail('Finish the trade first');
  if(typeof p.resources!=='object'||p.resources===null)return fail('Hand not available');
  return {valid:true,player:p};
}
const has=(p,cost)=>Object.entries(cost).every(([r,n])=>Number.isInteger(p.resources[r])&&p.resources[r]>=n);
export function canBuildFacility(game,id,output){
  const c=mainTurn(game,id);if(!c.valid)return c;
  if(typeof output!=='string'||!Object.hasOwn(RECIPES,output))return fail('Unknown specialization');
  if(facilityFor(game.industry,id))return fail('One facility per player');
  if(!has(c.player,FACTORY_COST))return fail('Not enough materials');
  return {...c,cost:FACTORY_COST,output};
}
export function canRunFacility(game,id,bank){
  const c=mainTurn(game,id);if(!c.valid)return c;
  const f=facilityFor(game.industry,id);
  if(!f||!Object.hasOwn(RECIPES,f.output))return fail('Build a facility first');
  if(f.builtTurn>=game.turnNumber)return fail('Ready on your next turn');
  if(f.lastRunTurn===game.turnNumber)return fail('Already run this turn');
  const cost=RECIPES[f.output];
  if(!has(c.player,cost))return fail('Not enough materials');
  // Hidden bank remains unknown client-side. Server always supplies actual stock.
  if(bank&&!(Number.isInteger(bank[f.output])&&bank[f.output]>0))return fail('Bank has no output');
  return {...c,facility:f,cost,output:f.output};
}
export function recordFacility(state,id,output,turn){
  state.facilities.push({playerId:id,output,builtTurn:turn,lastRunTurn:null,runs:0});
}
export function recordRun(f,turn){f.lastRunTurn=turn;f.runs++;}
