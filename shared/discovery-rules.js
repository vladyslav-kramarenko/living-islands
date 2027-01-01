/** Original cooperative-frontier survey atlas, independent of the build map.
 * Only server creation uses the random source; the shuffled island types are
 * never sent to clients until a successful, persisted survey. */
import {hasModule} from './module-registry.js';

export const SURVEY_COST=Object.freeze({wool:1,grain:1});
export const SURVEY_LIMIT=4;
export const ISLAND_TYPES=Object.freeze({
  timber:Object.freeze({resource:'lumber',terrain:'forest'}),
  orchard:Object.freeze({resource:'grain',terrain:'fields'}),
  meadow:Object.freeze({resource:'wool',terrain:'pasture'}),
  clay:Object.freeze({resource:'brick',terrain:'hills'}),
  summit:Object.freeze({resource:'ore',terrain:'mountains'}),
});
export const ATLAS_WIDTH=4;
export const ATLAS_MAX_SITES=20;

export function createDiscoveryAtlas(extended,random){
  const width=ATLAS_WIDTH,height=extended?5:3;
  const types=Object.keys(ISLAND_TYPES);
  const contents=Array.from({length:width*height},(_,i)=>types[i%types.length]);
  for(let i=contents.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [contents[i],contents[j]]=[contents[j],contents[i]];
  }
  return {width,height,sites:contents.map((type,id)=>({id,type,owner:null})),lastSurveyTurn:null};
}

/** Do not spread a site or the atlas; future private properties stay private.
 * Even after a match, uncharted sectors remain fogged. */
export function publicDiscovery(atlas){
  if(!atlas)return undefined;
  return {width:atlas.width,height:atlas.height,lastSurveyTurn:atlas.lastSurveyTurn,
    sites:atlas.sites.map(s=>s.owner?{id:s.id,owner:s.owner,type:s.type,samplePaid:!!s.samplePaid}:{id:s.id,owner:null})};
}

export function surveyCount(atlas,playerId){
  return playerId?atlas?.sites?.filter(s=>s.owner===playerId).length??0:0;
}
export function isSurveyFrontier(atlas,id){
  if(!atlas||!Number.isInteger(id)||id<0||id>=atlas.width*atlas.height||atlas.sites[id]?.id!==id||atlas.sites[id].owner)return false;
  const x=id%atlas.width,y=Math.floor(id/atlas.width);
  if(x===0)return true;
  return [[x-1,y],[x+1,y],[x,y-1],[x,y+1]].some(([a,b])=>a>=0&&a<atlas.width&&b>=0&&b<atlas.height&&!!atlas.sites[b*atlas.width+a]?.owner);
}

export function canSurvey(game,playerId,id){
  if(!hasModule(game,'discovery')||!game.discovery)return {valid:false,error:'Discovery is not enabled'};
  const atlas=game.discovery;
  const p=game.players.find(p=>p.id===playerId);
  if(!p||game.phase!=='playing'||game.turnPhase!=='main'||game.specialBuildingPhase||game.players[game.currentPlayerIndex]?.id!==playerId||!Number.isInteger(game.turnNumber)||game.turnNumber<1)return {valid:false,error:'Survey on your own main turn'};
  if(game.tradeOffer)return {valid:false,error:'Finish the trade first'};
  if(atlas.lastSurveyTurn===game.turnNumber)return {valid:false,error:'One survey per turn'};
  if(surveyCount(atlas,playerId)>=SURVEY_LIMIT)return {valid:false,error:'Survey limit reached'};
  if(!isSurveyFrontier(atlas,id))return {valid:false,error:'Survey an uncharted frontier'};
  if(typeof p.resources!=='object'||!Object.entries(SURVEY_COST).every(([r,n])=>(p.resources?.[r]??0)>=n))return {valid:false,error:'Not enough supplies'};
  return {valid:true};
}
