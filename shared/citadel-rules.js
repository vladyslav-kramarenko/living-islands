/** Independent Living Islands civic-defense mode. All fields below are
 * public board information and safe to include in authorized player views. */
import {isCitadel} from './expansion-rules.js';
export const RAID_LIMIT=3;
export const CITY_PROJECTS=Object.freeze({
  garrison:Object.freeze({brick:1,ore:2}),
  workshop:Object.freeze({grain:2,wool:1}),
  repair:Object.freeze({brick:1,lumber:1}),
});
export const newCityState=()=>({garrison:false,workshop:false,damaged:false});
export const newCitadelState=()=>({marks:0,raids:0,lastRaid:null});
export function cityYield(vertex) {
  return vertex?.building==='city'&&!vertex?.citadel?.damaged?2:1;
}
export function projectBlocked(city,project) {
  if(!Object.hasOwn(CITY_PROJECTS,project))return 'Unknown city project';
  if(project==='garrison'&&city.garrison)return 'Garrison already built';
  if(project==='workshop'&&city.workshop)return 'Workshop already built';
  if(project==='workshop'&&city.damaged)return 'Repair city first';
  if(project==='repair'&&!city.damaged)return 'City does not need repair';
  return null;
}
/** Matching dice advance the public raid meter; at the limit all undefended
 * cities become damaged before production, until repaired or garrisoned.
 * No hidden hands/card identities are modified by a raid. */
export function advanceCitadelRaid(game,die1,die2) {
  if(!isCitadel(game)||die1!==die2)return null;
  const state=game.citadel??=newCitadelState();
  state.marks++;
  if(state.marks<RAID_LIMIT)return null;
  state.marks=0;
  state.raids++;
  const vertices=[];
  for(const [key,v] of Object.entries(game.vertices??{})){
    if(v.building!=='city')continue;
    const c=v.citadel??=newCityState();
    if(!c.garrison&&!c.damaged){c.damaged=true;vertices.push(key);}
  }
  state.lastRaid={turn:game.turnNumber??0,affected:vertices.length};
  return {...state.lastRaid,vertices};
}
