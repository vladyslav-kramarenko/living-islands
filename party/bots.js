/**
 * Production bots build on the same Brain used in the WebSocket playtests.
 * The room owns their seats and schedules one action at a time. Every
 * decision uses the bot's filtered player view, never rivals' private hands
 * or the hidden development/dice decks.
 */
import * as GL from '../shared/gameLogic.js';
import {isCitadel} from '../shared/expansion-rules.js';
import { Brain, legalSettlementSpots, legalRoadSpots, vertexScore } from '../playtest/lib/brain.js';

export const BOT_DIFFICULTIES=Object.freeze(['easy','medium','hard']);
const PIPS={2:1,3:2,4:3,5:4,6:5,8:5,9:4,10:3,11:2,12:1};

function canonical(view,key){
  const m=/^v_(-?\d+)_(-?\d+)_([0-5])$/.exec(key);
  return m?GL.normalizeVertex(+m[1],+m[2],+m[3],view.hexes):key;
}
function edgeEnds(view,key){
  const m=/^e_(-?\d+)_(-?\d+)_([0-5])$/.exec(key);
  if(!m)return [];
  return [+m[3],(+m[3]+1)%6].map(d=>canonical(view,GL.vertexKey(+m[1],+m[2],d)));
}
function production(view){
  const counts={};
  for(const [key,v] of Object.entries(view.vertices)){
    if(!v.building||v.owner!==view.myIndex)continue;
    for(const h of GL.getVertexAdjacentHexes(view,key)){
      if(h.resource)counts[h.resource]=(counts[h.resource]??0)+(PIPS[h.number]??0)*(v.building==='city'?2:1);
    }
  }
  return counts;
}
class StrategicBrain extends Brain{
  constructor(seed){super('trader',seed);}
  siteScore(view,key,existing=production(view)){
    const hexes=GL.getVertexAdjacentHexes(view,key);
    const distinct=new Set(hexes.filter(h=>h.resource).map(h=>h.resource));
    const diversity=[...distinct].reduce((s,r)=>s+(!existing[r]?2.8:1/(1+existing[r]/5)),0);
    const strategic=hexes.reduce((s,h)=>s+(['grain','ore'].includes(h.resource)?(PIPS[h.number]??0)*.25:0),0);
    return vertexScore(view,key)+diversity+strategic;
  }
  chooseSetupSettlement(view,id){
    const existing=production(view);
    return this.best(legalSettlementSpots(view,id,true),v=>this.siteScore(view,v,existing));
  }
  chooseExpansionRoad(view,id){
    const legal=legalRoadSpots(view,id);
    const existing=production(view);
    const cache=new Map();
    const target=v=>{
      if(!cache.has(v)){
        const score=view.vertices[v]&&GL.canPlaceSettlement(view,id,v,true).valid?this.siteScore(view,v,existing):0;
        cache.set(v,score);
      }
      return cache.get(v);
    };
    // Prefer a direct new site, then an unoccupied corner one step beyond it.
    return this.best(legal,e=>{
      const ends=edgeEnds(view,e);
      return Math.max(0,...ends.map(v=>{
        if(view.vertices[v]?.building)return 0;
        return target(v)*1.4+Math.max(0,...GL.getAdjacentVertices(v,view.hexes).map(k=>target(canonical(view,k))))*.8;
      }));
    });
  }
  chooseSetupRoad(view,id){return this.chooseExpansionRoad(view,id);}
  chooseRobberHex(view){
    const blocked=new Set(view.robberBlocked??[]);
    const candidates=Object.keys(view.hexes).filter(k=>k!==view.robber&&!blocked.has(k));
    return this.best(candidates,k=>{
      const owners=GL.getPlayersOnHex(view,k,null);
      const own=owners.includes(view.myIndex)?-18:0;
      const rivals=owners.filter(i=>i!==view.myIndex).reduce((s,i)=>s+2+(view.players[i].victoryPoints??0)*.6,0);
      return own+rivals*(PIPS[view.hexes[k].number]??0);
    });
  }
  mainAction(view,id){
    const action=super.mainAction(view,id);
    if(action?.type==='placeRoad'){
      const edgeKey=this.chooseExpansionRoad(view,id);
      if(edgeKey)return {...action,payload:{edgeKey}};
    }
    if(action?.type==='placeSettlement'){
      const existing=production(view);
      const vertexKey=this.best(legalSettlementSpots(view,id,false),v=>this.siteScore(view,v,existing));
      if(vertexKey)return {...action,payload:{vertexKey}};
    }
    return action;
  }
  specialBuildAction(view,id){
    const action=super.specialBuildAction(view,id);
    if(action?.type==='placeRoad'){
      const edgeKey=this.chooseExpansionRoad(view,id);
      if(edgeKey)return {...action,payload:{edgeKey}};
    }
    return action;
  }
}
export function createBrain(difficulty,seed){
  return difficulty==='hard'?new StrategicBrain(seed):new Brain(difficulty==='easy'?'random':'builder',seed);
}

/** Which server bot owes an action; waitUntil is a finite human trade window. */
export function nextBotWork(game,now=Date.now()){
  if(!game||!['setup','playing'].includes(game.phase))return null;
  const players=game.players;
  const bot=i=>players[i]?.botDifficulty?players[i]:null;
  if(game.turnPhase==='main'&&game.tradeOffer){
    const offer=game.tradeOffer;
    const responder=players.find((p,i)=>p.botDifficulty&&i!==offer.from&&!offer.responses?.[p.id]);
    if(responder)return {playerId:responder.id,kind:'respond'};
    const proposer=bot(offer.from);
    const counterPlayerId=Object.keys(offer.counters??{})[0];
    if(proposer&&offer.id&&counterPlayerId)return {playerId:proposer.id,kind:'counter',counterPlayerId,tradeId:offer.id};
    if(proposer)return {playerId:proposer.id,kind:'cancel',waitUntil:proposer.botTradeUntil??now};
    return null;
  }
  if(game.phase==='setup'){
    const p=bot(game.currentPlayerIndex);
    return p?{playerId:p.id,kind:game.setupTurn?.settlement?'setupRoad':'setupSettlement'}:null;
  }
  if(game.turnPhase==='discard'){
    const pending=game.discardingPlayers.find(d=>bot(d.playerIndex));
    return pending?{playerId:players[pending.playerIndex].id,kind:'discard',count:pending.cardsToDiscard}:null;
  }
  if(game.specialBuildingPhase){
    const p=bot(game.specialBuildIndex);
    return p?{playerId:p.id,kind:'special'}:null;
  }
  const p=bot(game.currentPlayerIndex);
  return p&&['roll','robber','main'].includes(game.turnPhase)?{playerId:p.id,kind:game.turnPhase}:null;
}
const action=(type,payload={})=>({type,payload});
/** All candidates come from the same server validator as human city projects.
 * A defensive move is favored near a raid, but hard bots can take the last VP. */
function chooseCityProject(view,id,difficulty,seed){
  if(!isCitadel(view))return null;
  const me=view.players[view.myIndex], nearWin=(me?.victoryPoints??0)>=(view.settings?.victoryPoints??10)-1;
  const vertices=Object.entries(view.vertices??{}).filter(([,v])=>v.owner===view.myIndex&&v.building==='city');
  if(difficulty==='easy'&&seed%3!==0)return null;
  const ranked=[];
  for(const [key,v] of vertices)for(const project of ['garrison','workshop','repair']){
    if(!GL.canDevelopCity(view,id,key,project).valid)continue;
    const score=project==='workshop'?(nearWin?100:6):project==='repair'?9:(v.citadel?.damaged?12:(view.citadel?.marks??0)>=2?10:5);
    ranked.push({key,project,score});
  }
  ranked.sort((a,b)=>b.score-a.score);
  const pick=ranked[0];
  return pick?action('developCity',{vertexKey:pick.key,project:pick.project}):null;
}
/** Bots use only the public chart and their own hand. Prefer surveying
 * when one chart point would win or when a surplus supports the expense. */
function chooseSurvey(view,id,difficulty,seed){
  const me=view.players[view.myIndex],atlas=view.discovery;
  if(!atlas||!me||typeof me.resources!=='object')return null;
  const count=atlas.sites.filter(s=>s.owner===id).length;
  const nearWin=count%2===1&&(me.victoryPoints??0)>=(view.settings?.victoryPoints??10)-1;
  if(!nearWin&&((difficulty==='easy'&&seed%3!==0)||me.resources.wool+me.resources.grain<3))return null;
  const candidates=atlas.sites.filter(s=>GL.canSurvey(view,id,s.id).valid);
  if(!candidates.length)return null;
  const pick=candidates[seed%candidates.length];
  return action('surveySite',{siteId:pick.id});
}
// Contracts compete with construction rather than blindly consuming the hand.
// Near a win, prefer an immediately affordable point. Otherwise preserve
// resources for legal construction when the bot has few spare cards.
function chooseIndustry(view,id,difficulty,seed){
  const me=view.players[view.myIndex];
  if(!view.industry||!me||typeof me.resources!=='object')return null;
  const hand=me.resources;
  const f=view.industry.facilities.find(f=>f.playerId===id);
  if(f){
    const c=GL.canRunFacility(view,id,view.bank);
    return c.valid&&view.bank&&hand[c.output]<2&&Object.values(hand).reduce((sum,n)=>sum+n,0)>=4&&Object.keys(c.cost).some(r=>hand[r]>=2)?action('runFacility',{}):null;
  }
  if((me.victoryPoints??0)>(view.settings?.victoryPoints??10)-3||Object.values(hand).reduce((sum,n)=>sum+n,0)<6||['brick','lumber','ore'].some(r=>hand[r]<1)||(difficulty==='easy'&&seed%3!==0))return null;
  const choices=GL.RESOURCE_KEYS.filter(r=>GL.canBuildFacility(view,id,r).valid).sort((a,b)=>hand[a]-hand[b]);
  return choices.length?action('buildFacility',{output:choices[0]}):null;
}
function chooseContract(view,id,difficulty,seed){
  const me=view.players[view.myIndex];
  if(!view.dynasties||!me||typeof me.resources!=='object')return null;
  const nearWin=(me.victoryPoints??0)>=(view.settings?.victoryPoints??10)-1;
  if(!nearWin&&(Object.values(me.resources).reduce((s,n)=>s+n,0)<6||(difficulty==='easy'&&seed%3!==0)))return null;
  const valid=view.dynasties.offers.map(o=>GL.canFulfillContract(view,id,o.id)).filter(c=>c.valid);
  valid.sort((a,b)=>Object.entries(b.cost).reduce((s,[r,n])=>s+me.resources[r]-n,0)-Object.entries(a.cost).reduce((s,[r,n])=>s+me.resources[r]-n,0));
  return valid.length?action('fulfillContract',{contractId:valid[0].offer.id}):null;
}
/** No private state except the bot's own turn memory is needed by a decision. */
export function planBotAction(view,work,difficulty,{seed=Date.now(),proposedTrade=false}={}){
  const brain=createBrain(difficulty,seed);
  const id=work.playerId;
  brain.resetTurnMemory(String(view.turnNumber??0));
  brain.turnMemory.proposedTrade=proposedTrade;
  switch(work.kind){
    case 'setupSettlement':return action('placeSettlement',{vertexKey:brain.chooseSetupSettlement(view,id)});
    case 'setupRoad':return action('placeRoad',{edgeKey:brain.chooseSetupRoad(view,id)});
    case 'discard':return action('discardCards',{resources:brain.chooseDiscard(view,work.count)});
    case 'roll':{
      const pre=brain.preRollDevCard(view);
      return pre?action('playDevCard',pre):action('rollDice');
    }
    case 'robber':{
      const hexKey=brain.chooseRobberHex(view);
      const candidates=GL.getPlayersOnHex(view,hexKey,view.myIndex).map(i=>{
        const p=view.players[i];
        return {id:p.id,name:p.name,hasResources:Number(p.resources)>0,points:p.victoryPoints};
      });
      const withCards=candidates.filter(c=>c.hasResources).sort((a,b)=>b.points-a.points);
      const stealFromPlayerId=difficulty==='hard'?withCards[0]?.id:brain.chooseSteal(candidates);
      return action('moveRobber',{hexKey,...(stealFromPlayerId?{stealFromPlayerId}:{})});
    }
    case 'main':return chooseContract(view,id,difficulty,seed)??chooseSurvey(view,id,difficulty,seed)??chooseIndustry(view,id,difficulty,seed)??chooseCityProject(view,id,difficulty,seed)??brain.mainAction(view,id)??action('endTurn');
    case 'special':return chooseCityProject(view,id,difficulty,seed)??brain.specialBuildAction(view,id)??action('endSpecialBuild');
    case 'respond':return action('respondToTrade',{accept:brain.respondToTrade(view)});
    case 'counter':{
      const counter=view.tradeOffer?.counters?.[work.counterPlayerId];
      return action('resolveCounter',{tradeId:work.tradeId,counterPlayerId:work.counterPlayerId,
        accept:!!counter&&brain.respondToTrade({...view,tradeOffer:counter})});
    }
    case 'cancel':return action('cancelTrade');
    default:return null;
  }
}
export function fallbackBotAction(work,attempt){
  if(work.kind==='main')return action('endTurn');
  if(work.kind==='roll'&&attempt?.type!=='rollDice')return action('rollDice');
  if(work.kind==='special')return action('endSpecialBuild');
  if(work.kind==='respond'&&attempt?.payload?.accept)return action('respondToTrade',{accept:false});
  if(work.kind==='counter'&&attempt?.payload?.accept)return action('resolveCounter',{tradeId:work.tradeId,counterPlayerId:work.counterPlayerId,accept:false});
  return null;
}
