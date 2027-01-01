import {hasModule} from './module-registry.js';

/** A public five-round weather cycle. Each land resource gets one turn
 * in the cycle; each round spans a full rotation of the seated players.
 * No randomness, saved weather counter, extra turn phase or client action. */
export const WEATHER_CYCLE=Object.freeze([
  Object.freeze({id:'rain',resource:'grain',glyph:'🌧️'}),
  Object.freeze({id:'breeze',resource:'lumber',glyph:'🌬️'}),
  Object.freeze({id:'sun',resource:'wool',glyph:'☀️'}),
  Object.freeze({id:'cool',resource:'ore',glyph:'🌤️'}),
  Object.freeze({id:'dry',resource:'brick',glyph:'🌾'}),
]);

export function weatherForGame(game){
  if(!hasModule(game,'nature'))return null;
  const seats=Math.max(1,game.players?.length||1);
  const turn=Number.isInteger(game.turnNumber)&&game.turnNumber>0?game.turnNumber:1;
  const round=Math.floor((turn-1)/seats)+1;
  const index=(round-1)%WEATHER_CYCLE.length;
  return {...WEATHER_CYCLE[index],round,index,next:WEATHER_CYCLE[(index+1)%WEATHER_CYCLE.length]};
}

/** One extra card per receiving seat, not per tile or building. Pay the
 * normal harvest first. If the remaining bank cannot cover EVERY eligible
 * seat, nobody receives the extra card; normal production is never reduced.
 * Mutates only paid gains; callers apply the bank-safe result as usual. */
export function applyNatureBonus(game,gains,bank){
  const weather=weatherForGame(game);
  if(!weather)return;
  const r=weather.resource;
  const recipients=Object.values(gains).filter(g=>g[r]>0);
  const alreadyPaid=recipients.reduce((sum,g)=>sum+g[r],0);
  if(bank[r]-alreadyPaid<recipients.length)return;
  for(const gain of recipients)gain[r]++;
}
