import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {MODULE_REGISTRY,MODULE_IDS,MODULE_PROTOCOL_VERSION,moduleIds,canReadModules} from '../shared/module-registry.js';
import {createDiscoveryAtlas,publicDiscovery,isSurveyFrontier,canSurvey,surveyCount,ISLAND_TYPES} from '../shared/discovery-rules.js';
import {appendHistory,publicFrame} from '../shared/history.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction,fallbackBotAction,BOT_DIFFICULTIES} from '../party/bots.js';

const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(ids=['discovery'],n=2,extra={})=>GL.createGame('ATLAS',{id:pid(0),name:'Host',secret:'private'},n>4,false,{dice:'balanced',...extra},undefined,1,ids,MODULE_PROTOCOL_VERSION);
const V2_IDS=MODULE_REGISTRY.filter(m=>m.minCapability<=2).map(m=>m.id);
for(let bits=0;bits<2**V2_IDS.length;bits++){
  const ids=V2_IDS.filter((_,i)=>bits&(1<<i));
  const payload={playerName:'Tester',modules:[...ids].reverse(),moduleVersion:2,settings:{clockMode:5415}};
  const wire=validate('createGame',payload);assert(wire.ok);assert.deepEqual(wire.payload.modules,ids);
  assert.equal(validate('createGame',{...payload,moduleVersion:1}).ok,!ids.includes('discovery'));
  const g=create(ids);assert.deepEqual(moduleIds(g),ids);assert.equal(!!g.discovery,ids.includes('discovery'));
  assert(canReadModules(g,2));assert.equal(canReadModules(g,1),!ids.includes('discovery'));
  assert.equal(canReadModules(g,undefined),!ids.includes('nature')&&!ids.includes('discovery'));
  assert.equal(!!GL.getPlayerView(g,pid(0)).discovery,ids.includes('discovery'));
}
for(const value of [null,-1,20,'0',0.5,{},undefined])assert(!validate('surveySite',{siteId:value}).ok);
for(let id=0;id<20;id++)assert(validate('surveySite',{siteId:id}).ok);
assert(!validate('createGame',{playerName:'Tester',modules:['discovery'],moduleVersion:1}).ok);
assert(!validate('createGame',{playerName:'Tester',modules:['discovery'],moduleVersion:MODULE_PROTOCOL_VERSION+1}).ok);
for(const extended of [false,true]){
  const a=createDiscoveryAtlas(extended,()=>0.41),b=createDiscoveryAtlas(extended,()=>0.71);
  assert.equal(a.sites.length,extended?20:12);
  assert.notDeepEqual(a.sites.map(s=>s.type),b.sites.map(s=>s.type));
  assert.equal(new Set(a.sites.map(s=>s.type)).size,Object.keys(ISLAND_TYPES).length);
  assert(a.sites.every(s=>!s.owner));
  assert(publicDiscovery(a).sites.every(s=>Object.keys(s).sort().join(',')==='id,owner'));
  assert.deepEqual(a.sites.filter(s=>isSurveyFrontier(a,s.id)).map(s=>s.id),Array.from({length:a.height},(_,i)=>i*a.width));
}
const g=create(['archipelago','citadel','nature','discovery']);
assert(GL.addPlayer(g,{id:pid(1),name:'Other'}).success);
g.discovery.sites[0].type='summit';g.discovery.sites[1].type='timber';
g.discovery.sites[2].type='orchard';g.discovery.sites[3].type='clay';
function noLeak(view){
  assert(view.discovery.sites.every(s=>s.owner?!!ISLAND_TYPES[s.type]:Object.keys(s).sort().join(',')==='id,owner'));
  assert(!JSON.stringify(view).includes('private'));
}
noLeak(GL.getPlayerView(g,pid(0)));noLeak(GL.getPlayerView(g,pid(1)));noLeak(GL.getPlayerView(g,'spectator'));
assert(!GL.surveySite(g,pid(0),0).success);
g.phase='playing';g.turnPhase='main';g.currentPlayerIndex=0;g.turnNumber=1;
Object.assign(g.players[0].resources,{grain:5,wool:5});
function failed(id,site){
  const before=JSON.stringify(g);
  assert(!GL.surveySite(g,id,site).success);
  assert.equal(JSON.stringify(g),before);
}
failed(pid(1),0);failed(pid(0),1);failed(pid(0),-1);failed(pid(0),12);
g.tradeOffer={from:0};failed(pid(0),0);g.tradeOffer=null;
g.turnPhase='roll';failed(pid(0),0);g.turnPhase='main';
assert(canSurvey(GL.getPlayerView(g,pid(0)),pid(0),0).valid);
assert(!canSurvey(GL.getPlayerView(g,pid(1)),pid(1),0).valid);
let result=GL.surveySite(g,pid(0),0);assert(result.success);assert.equal(result.type,'summit');assert.equal(result.resource,'ore');assert.equal(result.point,0);
assert.equal(g.players[0].resources.grain,4);assert.equal(g.players[0].resources.wool,4);assert.equal(g.players[0].resources.ore,1);
assert.equal(g.discovery.lastSurveyTurn,1);assert.equal(surveyCount(g.discovery,pid(0)),1);
assert(isSurveyFrontier(g.discovery,1));
failed(pid(0),0);failed(pid(0),1);
const saved=JSON.parse(JSON.stringify(g));
assert.deepEqual(publicDiscovery(saved.discovery),publicDiscovery(g.discovery));
assert(!GL.surveySite(saved,pid(0),1).success);
noLeak(GL.getPlayerView(saved,pid(0)));noLeak(GL.getPlayerView(saved,'spectator'));
const event=appendHistory(null,g,{type:'siteSurveyed',playerId:pid(0),siteId:0,malicious:JSON.stringify(g.discovery)});
assert.equal(event.record.islandType,'summit');assert.equal(event.meta.stats.players[pid(0)].surveys,1);
assert(!JSON.stringify(event).includes('timber'));assert.deepEqual(publicFrame(g).discovery,{surveyed:1});

// Actual turn boundary and second reward. Resource sample is withheld when
// the bank has none, while the survey and the chart point still count.
function next(){assert(GL.endTurn(g,pid(0)).success);g.turnPhase='main';assert(GL.endTurn(g,pid(1)).success);g.turnPhase='main'}
next();
g.players[1].resources.lumber=GL.bankSupply(g);
result=GL.surveySite(g,pid(0),1);assert(result.success);assert.equal(result.point,1);assert.equal(result.resource,null);
assert.equal(g.players[0].victoryPoints,1);assert.equal(g.players[0].resources.lumber,0);
next();result=GL.surveySite(g,pid(0),2);assert(result.success);assert.equal(result.point,0);assert.equal(result.resource,'grain');
next();result=GL.surveySite(g,pid(0),3);assert(result.success);assert.equal(result.point,1);assert.equal(g.players[0].victoryPoints,2);
next();failed(pid(0),4);assert.equal(surveyCount(g.discovery,pid(0)),4);
for(const r of GL.RESOURCE_KEYS)assert(GL.bankCounts(g)[r]>=0);

// A survey point can win the game through the ordinary winner path.
const win=create();GL.addPlayer(win,{id:pid(1),name:'Other'});
win.phase='playing';win.turnPhase='main';win.turnNumber=1;win.currentPlayerIndex=0;
win.players[0].resources.wool=win.players[0].resources.grain=2;
assert(GL.surveySite(win,pid(0),0).success);
win.turnNumber=3;win.players[0].victoryPoints=9;
assert(GL.surveySite(win,pid(0),1).success);assert.equal(win.phase,'finished');assert.equal(win.winner,pid(0));
noLeak(GL.getPlayerView(win,'spectator'));
const base=create([]);assert(!GL.surveySite(base,pid(0),0).success);
// Planner only sees fogged public sites, picks a valid frontier and does not
// try a second survey after state changes.
const bot=create();GL.addPlayer(bot,{id:pid(1),name:'Other'});
bot.phase='playing';bot.turnPhase='main';bot.turnNumber=1;bot.currentPlayerIndex=0;
Object.assign(bot.players[0].resources,{grain:4,wool:4});
const a=planBotAction(GL.getPlayerView(bot,pid(0)),{playerId:pid(0),kind:'main'},'hard',{seed:71});
assert.equal(a.type,'surveySite');assert(canSurvey(bot,pid(0),a.payload.siteId).valid);
assert(GL.surveySite(bot,pid(0),a.payload.siteId).success);
assert.notEqual(planBotAction(GL.getPlayerView(bot,pid(0)),{playerId:pid(0),kind:'main'},'hard',{seed:72}).type,'surveySite');

function execute(g,w,a){
  const id=w.playerId,p=a.payload??{};
  switch(a.type){
    case 'surveySite':return GL.surveySite(g,id,p.siteId);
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
    default:throw Error(a.type);
  }
}
for(const ids of [['discovery'],['archipelago','citadel','nature','discovery']])for(const n of [3,6]){
  const game=create(ids,n);game.players[0].botDifficulty='easy';
  for(let i=1;i<n;i++)assert(GL.addPlayer(game,{id:pid(i),name:'Bot '+i,botDifficulty:BOT_DIFFICULTIES[i%3]}).success);
  assert(GL.startGame(game).success);
  let steps=0,turns=0,surveys=0;
  while(game.phase!=='finished'&&steps<1100){
    const w=nextBotWork(game);assert(w);
    const p=game.players.find(p=>p.id===w.playerId);
    const a=planBotAction(GL.getPlayerView(game,p.id),w,p.botDifficulty,{seed:2027+steps*43,proposedTrade:p.botTradeTurn===(game.turnNumber??0)});
    assert(a&&validate(a.type,a.payload).ok);
    if(a.type==='proposeTrade')p.botTradeTurn=game.turnNumber??0;
    let r=execute(game,w,a);
    if(!r.success){const f=fallbackBotAction(w,a);assert(f,r.error);r=execute(game,w,f)}
    assert(r.success,r.error);
    if(a.type==='endTurn')turns++;
    if(a.type==='surveySite')surveys++;
    for(const r of GL.RESOURCE_KEYS){const held=game.players.reduce((s,p)=>{assert(p.resources[r]>=0);return s+p.resources[r]},0);assert(held<=GL.bankSupply(game))}
    for(const p of game.players)assert(surveyCount(game.discovery,p.id)<=4);
    noLeak(GL.getPlayerView(game,'spectator'));
    steps++;
  }
  assert(game.phase==='finished'||game.phase==='playing'&&turns>=20);
  assert(surveys>0);
  console.log(n+' seats '+ids.join('+')+': '+steps+' actions, '+turns+' turns, '+surveys+' surveys, '+game.phase);
}
console.log('Sixteen combinations, protocol compatibility, hidden atlas, valid survey, bank conservation, history, replay-safe limit, winning and autonomous games passed');
