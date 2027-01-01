import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {normalizeMode,modeFromExpansions,isArchipelago,isSea,isMainLand,isRemoteLand,routeKindForEdge} from '../shared/expansion-rules.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction,fallbackBotAction,BOT_DIFFICULTIES} from '../party/bots.js';

const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(extended=false,mode='archipelago')=>GL.createGame('ISLES',{id:pid(0),name:'Host',secret:'private'},extended,false,{},mode,1);
const canonical=(g,key)=>Object.keys(g.vertices).find(k=>GL.areVerticesEqual(k,key))??key;
const ends=(g,key)=>{const [,q,r,d]=/^e_(-?\d+)_(-?\d+)_([0-5])$/.exec(key);return [canonical(g,GL.vertexKey(+q,+r,+d)),canonical(g,GL.vertexKey(+q,+r,(+d+1)%6))]};

assert.deepEqual(normalizeMode(),{mode:'base',modeVersion:1});
assert.equal(modeFromExpansions(false,false),'base');
assert.equal(modeFromExpansions(true,false),'archipelago');
assert.equal(modeFromExpansions(false,true),'citadel');
assert.equal(modeFromExpansions(true,true),'combined');
const customClockRoom=GL.createGame('BOTH-CLOCK',{id:pid(0),name:'Host',secret:'private'},true,false,{clockMode:5415},'combined',1);
assert.equal(customClockRoom.mode,'combined');
assert.equal(customClockRoom.settings.clockMode,5415);
assert.equal(validate('createGame',{playerName:'Host',mode:'combined',modeVersion:1,settings:{clockMode:5415}}).ok,true);
assert.equal(validate('createGame',{playerName:'Host',mode:'combined',modeVersion:1,settings:{clockMode:86401}}).ok,false);

assert.throws(()=>normalizeMode('unsupported',1));
assert.deepEqual(normalizeMode('combined',1),{mode:'combined',modeVersion:1});
assert.throws(()=>normalizeMode('archipelago',2));
assert(!validate('createGame',{playerName:'Host',mode:'unsupported'}).ok);
assert(validate('createGame',{playerName:'Host',mode:'combined',modeVersion:1}).ok);
assert(!validate('createGame',{playerName:'Host',mode:['base','archipelago']}).ok);
assert(!validate('createGame',{playerName:'Host',mode:'archipelago',modeVersion:2}).ok);
assert(!validate('createGame',{playerName:'Host',expansions:['archipelago','citadel']}).ok);
assert(validate('createGame',{playerName:'Host'}).ok);
assert.equal(validate('createGame',{playerName:'Host',mode:'archipelago',modeVersion:1}).payload.mode,'archipelago');
const classic=create(false,'base');
assert.equal(classic.mode,'base');
assert(!Object.values(classic.hexes).some(isSea));
delete classic.mode;delete classic.modeVersion;
assert(!isArchipelago(classic));assert.equal(routeKindForEdge(classic,Object.keys(classic.edges)[0]),'road');
assert(GL.shuffleBoard(classic).success);
assert.equal(Object.keys(classic.hexes).length,19);

function mapChecks(g,extended){
  assert(isArchipelago(g));
  const all=Object.values(g.hexes);
  const home=all.filter(isMainLand),remote=all.filter(isRemoteLand),sea=all.filter(isSea);
  assert.equal(home.length+remote.length,extended?30:19);
  assert(home.length>remote.length&&remote.length>0&&sea.length>0);
  assert.deepEqual(new Set(home.map(h=>h.resource).filter(Boolean)),new Set(GL.RESOURCE_KEYS));
  for(const h of sea){assert.equal(h.resource,null);assert.equal(h.number,null)}
  for(const p of g.ports)for(const v of p.vertices){assert(g.vertices[v]);assert(GL.getVertexAdjacentHexes(g,v).some(h=>!isSea(h)))}
  for(const key of Object.keys(g.edges)){
    const [,q,r,d]=/^e_(-?\d+)_(-?\d+)_([0-5])$/.exec(key);
    for(const e of GL.getEquivalentEdges(+q,+r,+d)) {
      const alias=GL.edgeKey(e.q,e.r,e.dir);
      if(g.edges[alias])assert.equal(routeKindForEdge(g,key),routeKindForEdge(g,alias));
    }
  }
  assert(GL.redNumbersApart(g.hexes));
}
for(const mode of ['archipelago','combined'])for(const extended of [false,true])for(let i=0;i<8;i++){
  const g=create(extended,mode);mapChecks(g,extended);
  const oldKeys=Object.keys(g.hexes);assert(GL.shuffleBoard(g).success);
  assert.deepEqual(Object.keys(g.hexes),oldKeys);mapChecks(g,extended);
  assert.equal(g.maxPlayers,extended?6:4);
  assert.equal(GL.getPlayerView(g,pid(0)).mode,mode);
}

// Deterministic topology fixture: a path of actual engine commands from a
// home building, across the channel to the first legal remote settlement.
for(const mode of ['archipelago','combined']){
  const g=create(false,mode);const id=pid(0);
  g.phase='setup';g.setupTurn={settlement:null,road:null};
  const allV=[...new Set(Object.keys(g.vertices).map(k=>canonical(g,k)))];
  const home=allV.filter(k=>GL.getVertexAdjacentHexes(g,k).some(isMainLand));
  const remote=allV.filter(k=>GL.getVertexAdjacentHexes(g,k).some(isRemoteLand));
  const water=allV.find(k=>GL.getVertexAdjacentHexes(g,k).every(isSea));
  assert(water);assert(!GL.canPlaceSettlement(g,id,water,true).valid);
  assert(!GL.canPlaceSettlement(g,id,remote[0],true).valid);
  const incidence=new Map();
  for(const k of Object.keys(g.edges)){
    const [a,b]=ends(g,k);
    for(const [from,to] of [[a,b],[b,a]]) {
      const arr=incidence.get(from)??[];
      if(!arr.some(x=>x.to===to))arr.push({to,k});
      incidence.set(from,arr);
    }
  }
  function plan(starts,eligible){
    const seen=new Set(starts),queue=starts.map(v=>({v,path:[]}));
    while(queue.length){
      const {v,path}=queue.shift();
      if(path.length&&eligible(v,path))return {v,path};
      for(const e of incidence.get(v)??[]){
        if(seen.has(e.to))continue;
        seen.add(e.to);queue.push({v:e.to,path:[...path,e.k]});
      }
    }
  }
  let start,pathEnd;
  for(const v of home){
    pathEnd=plan([v],(to,path)=>remote.includes(to)&&path.length>=2&&path.some(k=>routeKindForEdge(g,k)==='ship'));
    if(pathEnd){start=v;break}
  }
  assert(pathEnd,'a maritime route must reach the remote island');
  assert(GL.placeSettlement(g,id,start).success);
  assert.equal(g.players[0].islandBonus,undefined);
  // Set up this one-player controlled midgame fixture (no fabricated route).
  g.setupTurn=null;g.phase='playing';g.turnPhase='main';g.turnNumber=1;
  Object.assign(g.players[0].resources,{brick:15,lumber:15,wool:1,grain:1});
  const originalRoads=g.players[0].roads,originalVP=g.players[0].victoryPoints;
  for(const key of pathEnd.path){
    assert(GL.placeRoad(g,id,key).success,'failed crossing route '+key);
    assert.equal(g.edges[key].routeKind,routeKindForEdge(g,key));
  }
  assert.equal(g.players[0].roads,originalRoads-pathEnd.path.length);
  assert.equal(g.players[0].resources.brick,15-pathEnd.path.length);
  assert.equal(g.players[0].resources.lumber,15-pathEnd.path.length);
  assert(GL.placeSettlement(g,id,pathEnd.v).success);
  assert.equal(g.players[0].islandBonus,2);
  assert.equal(g.players[0].victoryPoints,originalVP+3+(g.players[0].hasLongestRoad?2:0));
  assert.equal(GL.getPlayerView(g,pid(0)).players[0].islandBonus,2);
  const before=JSON.stringify(g);
  assert(!GL.placeSettlement(g,id,pathEnd.v).success);
  assert.equal(JSON.stringify(g),before);
  const ship=pathEnd.path.find(k=>routeKindForEdge(g,k)==='ship');
  const [,q,r,d]=/^e_(-?\d+)_(-?\d+)_([0-5])$/.exec(ship);
  for(const e of GL.getEquivalentEdges(+q,+r,+d))assert(!GL.placeRoad(g,id,GL.edgeKey(e.q,e.r,e.dir)).success);
  assert.equal(JSON.stringify(g),before);
  g.turnPhase='robber';const sea=Object.keys(g.hexes).find(k=>isSea(g.hexes[k]));
  assert(GL.robberBlockedHexes(g).includes(sea));
  const robberBefore=JSON.stringify(g);assert(!GL.moveRobber(g,id,sea).success);assert.equal(JSON.stringify(g),robberBefore);
  // Keep the same public mode through JSON storage serialization/reconnect.
  assert.equal(GL.getPlayerView(JSON.parse(JSON.stringify(g)),id).mode,mode);
  console.log(mode+' crossing route:',pathEnd.path.length,'pieces; first discovery +2 VP');
}

function execute(g,work,a){
  const id=work.playerId,p=a.payload??{};
  switch(a.type){
    case 'placeSettlement':return GL.placeSettlement(g,id,p.vertexKey);
    case 'placeRoad':return GL.placeRoad(g,id,p.edgeKey);
    case 'rollDice':return GL.rollDice(g,id);
    case 'discardCards':return GL.discardCards(g,id,p.resources);
    case 'moveRobber':return GL.moveRobber(g,id,p.hexKey,p.stealFromPlayerId);
    case 'upgradeToCity':return GL.upgradeToCity(g,id,p.vertexKey);
    case 'buyDevCard':return GL.buyDevCard(g,id);
    case 'playDevCard':return GL.playDevCard(g,id,p.cardType,p.params);
    case 'bankTrade':return GL.bankTrade(g,id,p.giveResource,p.giveAmount,p.getResource);
    case 'proposeTrade':return GL.proposeTrade(g,id,p.offer,p.request);
    case 'respondToTrade':return GL.respondToTrade(g,id,p.accept);
    case 'cancelTrade':return GL.cancelTrade(g,id);
    case 'endTurn':return GL.endTurn(g,id);
    case 'endSpecialBuild':return GL.endSpecialBuild(g,id);
    default:throw new Error('Unhandled action '+a.type);
  }
}
for(const n of [3,6]){
  const g=create(n===6);g.players[0].botDifficulty='easy';
  for(let i=1;i<n;i++)assert(GL.addPlayer(g,{id:pid(i),name:'Bot '+i,botDifficulty:BOT_DIFFICULTIES[i%3]}).success);
  assert(GL.startGame(g).success);
  let steps=0,turns=0;
  while(g.phase!=='finished'&&steps<900){
    const work=nextBotWork(g);assert(work);
    const p=g.players.find(p=>p.id===work.playerId);
    const proposedTrade=p.botTradeTurn===(g.turnNumber??0);
    const a=planBotAction(GL.getPlayerView(g,p.id),work,p.botDifficulty,{seed:900+steps*47,proposedTrade});
    assert(a&&validate(a.type,a.payload).ok,'invalid bot action');
    if(a.type==='proposeTrade')p.botTradeTurn=g.turnNumber??0;
    let result=execute(g,work,a);
    if(!result.success){const f=fallbackBotAction(work,a);assert(f,result.error);result=execute(g,work,f);}
    assert(result.success,result.error);
    if(a.type==='endTurn')turns++;
    for(const p of g.players) {
      assert(Object.values(p.resources).every(v=>v>=0));
      assert.equal(p.roads+Object.values(g.edges).filter(e=>e.road&&g.players[e.owner]?.id===p.id).length,15);
    }
    steps++;
  }
  assert(g.phase==='finished'||g.phase==='playing'&&turns>=20);
  console.log(n+'-seat Archipelago: '+steps+' steps, '+turns+' turns, '+g.phase+'; '+Object.values(g.edges).filter(e=>e.routeKind==='ship').length+' ships');
}
