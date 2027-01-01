import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {MODULE_REGISTRY,MODULE_IDS,MODULE_PROTOCOL_VERSION,moduleIds,normalizeGameModules,legacyModeFor,canReadModules} from '../shared/module-registry.js';
import {weatherForGame,WEATHER_CYCLE} from '../shared/nature-rules.js';
import {isArchipelago,isCitadel} from '../shared/expansion-rules.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction,fallbackBotAction,BOT_DIFFICULTIES} from '../party/bots.js';
const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(ids=[],n=2,extra={})=>GL.createGame('NATURE',{id:pid(0),name:'Host',secret:'private'},n>4,false,{dice:'balanced',...extra},undefined,1,ids,MODULE_PROTOCOL_VERSION);

// v1 rooms remain compatible after introducing later modules.
const V1_IDS=MODULE_REGISTRY.filter(m=>m.minCapability<=1).map(m=>m.id);
for(let bits=0;bits<2**V1_IDS.length;bits++){
  const ids=V1_IDS.filter((_,i)=>bits&(1<<i));
  const reversed=[...ids].reverse();
  const wire=validate('createGame',{playerName:'Tester',modules:reversed,moduleVersion:1,settings:{clockMode:5415}});
  assert(wire.ok);
  assert.deepEqual(wire.payload.modules,ids);
  assert.equal(wire.payload.mode,legacyModeFor(ids));
  const g=create(reversed);
  assert.deepEqual(moduleIds(g),ids);
  assert.equal(isArchipelago(g),ids.includes('archipelago'));
  assert.equal(isCitadel(g),ids.includes('citadel'));
  assert.equal(!!weatherForGame(g),ids.includes('nature'));
  assert.equal(canReadModules(g,undefined),!ids.includes('nature'));
  assert(canReadModules(g,1));
  assert.deepEqual(moduleIds(GL.getPlayerView(g,pid(0))),ids);
  assert.deepEqual(moduleIds(GL.getPlayerView(g,'spectator')),ids);
  assert.deepEqual(moduleIds(JSON.parse(JSON.stringify(g))),ids);
}
for(const payload of [
  {modules:null,moduleVersion:1},
  {modules:'nature',moduleVersion:1},
  {modules:['nature','nature'],moduleVersion:1},
  {modules:['unknown'],moduleVersion:1},
  {modules:['__proto__'],moduleVersion:1},
  {modules:[{id:'nature'}],moduleVersion:1},
  {modules:['nature'],moduleVersion:MODULE_PROTOCOL_VERSION+1},
  {modules:['nature']},
  {moduleVersion:1},
  {mode:'combined',modules:['nature'],moduleVersion:1},
])assert(!validate('createGame',{playerName:'Tester',...payload}).ok,JSON.stringify(payload));
for(const name of ['joinGame','joinAsSpectator','reconnect']){
  const payload=name==='reconnect'?{playerId:pid(0)}:{playerName:'Tester'};
  assert(validate(name,{...payload,moduleVersion:1}).ok);
  for(const v of [null,0,MODULE_PROTOCOL_VERSION+1,'1',1.1])assert(!validate(name,{...payload,moduleVersion:v}).ok);
}
for(const mode of ['base','archipelago','citadel','combined']){
  const g=GL.createGame('LEGACY',{id:pid(0),name:'Host'},false,false,{},mode,1);
  assert(!Object.hasOwn(g,'modules'));
  assert.deepEqual(moduleIds(g),V1_IDS.filter(id=>id!=='nature'&&(mode===id||mode==='combined')));
  assert(canReadModules(g,undefined));
  assert.equal(weatherForGame(g),null);
}
assert.throws(()=>normalizeGameModules('base',1,['citadel'],1));

// Weather progression is exactly one phase per table round, including 2–6 players.
assert.equal(new Set(WEATHER_CYCLE.map(w=>w.resource)).size,5);
for(let n=2;n<=6;n++){
  const g=create(['nature'],n);
  for(let i=1;i<n;i++)assert(GL.addPlayer(g,{id:pid(i),name:'P'+i}).success);
  for(let turn=1;turn<=(n*11);turn++){
    g.turnNumber=turn;
    const w=weatherForGame(g);
    assert.equal(w.round,Math.floor((turn-1)/n)+1);
    assert.equal(w.id,WEATHER_CYCLE[Math.floor((turn-1)/n)%5].id);
    assert.equal(weatherForGame(JSON.parse(JSON.stringify(g))).id,w.id);
  }
  // Real turn transitions and failed actions (including no advancing on a roll).
  g.phase='playing';g.turnPhase='main';g.currentPlayerIndex=0;g.turnNumber=1;
  assert(!GL.endTurn(g,pid(1)).success);
  assert.equal(g.turnNumber,1);
  for(let i=0;i<n;i++){
    assert(GL.endTurn(g,pid(i)).success);
    if(i<n-1)assert.equal(weatherForGame(g).id,'rain');
    g.turnPhase='main';
  }
  assert.equal(weatherForGame(g).id,'breeze');
}

// Deterministic harvest fixture for every combined mode. Balance is the
// normal production plus ONE card per receiving player only when affordable.
function harvest(ids,{bank=19,blocked=false,damaged=false,otherTurn=false,seven=false,multiple=false}={}){
  const g=create(ids);
  GL.addPlayer(g,{id:pid(1),name:'Other'});
  g.phase='playing';g.turnPhase='roll';g.turnNumber=otherTurn?3:1;
  g.currentPlayerIndex=0;
  const h=Object.values(g.hexes).find(h=>h.resource==='grain');
  for(const tile of Object.values(g.hexes))if(tile!==h&&tile.number===2)tile.number=3;
  h.number=2;
  if(blocked)g.robber=h.q+','+h.r;
  const v0=GL.vertexKey(h.q,h.r,0),v1=GL.vertexKey(h.q,h.r,3);
  g.vertices[v0]={building:'city',owner:0,...(damaged?{citadel:{damaged:true}}:{})};
  g.vertices[v1]={building:'settlement',owner:1};
  if(multiple){
    // A second producing building in the same player's hand still earns one bonus.
    g.vertices[GL.vertexKey(h.q,h.r,2)]={building:'settlement',owner:0};
  }
  g.players[0].resources.grain=GL.bankSupply(g)-bank;
  g.diceDeck=Array.from({length:6},()=>seven?[3,4]:[1,1]);
  const turnBefore=g.turnNumber;
  const result=GL.rollDice(g,pid(0));assert(result.success);
  assert.equal(g.turnNumber,turnBefore);
  assert(GL.bankCounts(g).grain>=0);
  return {g,gains:result.resourceGains,shortages:result.shortages};
}
for(const ids of [['nature'],['archipelago','nature'],['citadel','nature'],['archipelago','citadel','nature']]){
  let r=harvest(ids);assert.equal(r.gains[0].grain,3);assert.equal(r.gains[1].grain,2);
  r=harvest(ids,{multiple:true});assert.equal(r.gains[0].grain,4);assert.equal(r.gains[1].grain,2);
  r=harvest(ids,{bank:4});assert.equal(r.gains[0].grain,2);assert.equal(r.gains[1].grain,1);assert.equal(r.shortages.length,0);
  r=harvest(ids,{bank:2});assert.equal(r.gains[0].grain,0);assert.equal(r.gains[1].grain,0);assert.equal(r.shortages.length,1);
  r=harvest(ids,{blocked:true});assert.equal(r.gains[0].grain,0);assert.equal(r.gains[1].grain,0);
  r=harvest(ids,{otherTurn:true});assert.equal(r.gains[0].grain,2);assert.equal(r.gains[1].grain,1);
  r=harvest(ids,{seven:true});assert.equal(r.gains,null);
}
const damaged=harvest(['citadel','nature'],{damaged:true});assert.equal(damaged.gains[0].grain,2);
const base=harvest([]);assert.equal(base.gains[0].grain,2);assert.equal(base.gains[1].grain,1);

function execute(g,w,a){
  const id=w.playerId,p=a.payload??{};
  switch(a.type){
    case 'placeSettlement':return GL.placeSettlement(g,id,p.vertexKey);
    case 'placeRoad':return GL.placeRoad(g,id,p.edgeKey);
    case 'rollDice':return GL.rollDice(g,id);
    case 'discardCards':return GL.discardCards(g,id,p.resources);
    case 'moveRobber':return GL.moveRobber(g,id,p.hexKey,p.stealFromPlayerId);
    case 'upgradeToCity':return GL.upgradeToCity(g,id,p.vertexKey);
    case 'developCity':return GL.developCity(g,id,p.vertexKey,p.project);
    case 'buyDevCard':return GL.buyDevCard(g,id);
    case 'playDevCard':return GL.playDevCard(g,id,p.cardType,p.params);
    case 'bankTrade':return GL.bankTrade(g,id,p.giveResource,p.giveAmount,p.getResource);
    case 'proposeTrade':return GL.proposeTrade(g,id,p.offer,p.request);
    case 'respondToTrade':return GL.respondToTrade(g,id,p.accept);
    case 'cancelTrade':return GL.cancelTrade(g,id);
    case 'endTurn':return GL.endTurn(g,id);
    case 'endSpecialBuild':return GL.endSpecialBuild(g,id);
    default:throw new Error('Unknown bot action '+a.type);
  }
}
for(const ids of [['nature'],['archipelago','citadel','nature']])for(const n of [3,6]){
  const g=create(ids,n);g.players[0].botDifficulty='easy';
  for(let i=1;i<n;i++)assert(GL.addPlayer(g,{id:pid(i),name:'Bot '+i,botDifficulty:BOT_DIFFICULTIES[i%3]}).success);
  assert(GL.startGame(g).success);
  let steps=0,turns=0;
  while(g.phase!=='finished'&&steps<900){
    const w=nextBotWork(g);assert(w);
    const p=g.players.find(p=>p.id===w.playerId);
    const a=planBotAction(GL.getPlayerView(g,p.id),w,p.botDifficulty,{seed:2027+steps*43,proposedTrade:p.botTradeTurn===(g.turnNumber??0)});
    assert(a&&validate(a.type,a.payload).ok);
    if(a.type==='proposeTrade')p.botTradeTurn=g.turnNumber??0;
    let result=execute(g,w,a);
    if(!result.success){const f=fallbackBotAction(w,a);assert(f,result.error);result=execute(g,w,f)}
    assert(result.success,result.error);
    if(a.type==='endTurn')turns++;
    for(const r of GL.RESOURCE_KEYS){
      const held=g.players.reduce((s,p)=>{assert(p.resources[r]>=0);return s+p.resources[r]},0);
      assert(held<=GL.bankSupply(g));
    }
    steps++;
  }
  assert(g.phase==='finished'||g.phase==='playing'&&turns>=20);
  console.log(n+' seats '+ids.join('+')+': '+steps+' actions, '+turns+' turns, '+g.phase);
}
console.log('All eight module combinations, legacy/capability contract, weather rotation, bank conservation, robber and damaged-city interaction passed');
