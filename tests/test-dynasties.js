import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {MODULE_REGISTRY,MODULE_IDS,MODULE_PROTOCOL_VERSION,moduleIds,canReadModules} from '../shared/module-registry.js';
import {CONTRACT_TYPES,CONTRACT_LIMIT,MAX_CONTRACT_ID,canFulfillContract,contractCount,publicDynasties} from '../shared/dynasty-rules.js';
import {appendHistory,publicFrame} from '../shared/history.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction,fallbackBotAction,BOT_DIFFICULTIES} from '../party/bots.js';
const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(ids=['dynasties'],n=2,extra={})=>GL.createGame('DYNAST',{id:pid(0),name:'Host',secret:'private'},n>4,false,{dice:'balanced',...extra},undefined,1,ids,MODULE_PROTOCOL_VERSION);

const V3_IDS=MODULE_REGISTRY.filter(m=>m.minCapability<=3).map(m=>m.id);
for(let bits=0;bits<2**V3_IDS.length;bits++){
  const ids=V3_IDS.filter((_,i)=>bits&(1<<i)),g=create(ids),required=Math.max(0,...MODULE_REGISTRY.filter(m=>ids.includes(m.id)).map(m=>m.minCapability));
  assert.deepEqual(moduleIds(g),ids);
  const payload={playerName:'Tester',modules:[...ids].reverse(),moduleVersion:MODULE_PROTOCOL_VERSION};
  const wire=validate('createGame',payload);assert(wire.ok);assert.deepEqual(wire.payload.modules,ids);
  for(let v=1;v<=MODULE_PROTOCOL_VERSION;v++){
    assert.equal(validate('createGame',{...payload,moduleVersion:v}).ok,v>=required);
    assert.equal(canReadModules(g,v),v>=required);
  }
  assert.equal(canReadModules(g,undefined),required===0);
  for(const playerId of [pid(0),'spectator'])assert.equal(!!GL.getPlayerView(g,playerId).dynasties,ids.includes('dynasties'));
  assert.equal(!!g.dynasties,ids.includes('dynasties'));
}
for(const v of [null,-1,MAX_CONTRACT_ID+1,'1',1.1,{},undefined])assert(!validate('fulfillContract',{contractId:v}).ok);
const sanitized=validate('fulfillContract',{contractId:1,cost:{brick:0},playerId:pid(1)});
assert(sanitized.ok);assert.deepEqual(sanitized.payload,{contractId:1});
for(const cost of Object.values(CONTRACT_TYPES))assert.equal(Object.values(cost).reduce((s,n)=>s+n,0),4);
const g=create();assert(GL.addPlayer(g,{id:pid(1),name:'Other'}).success);
const fail=(id,o)=>{const before=JSON.stringify(g);assert(!GL.fulfillContract(g,id,o).success);assert.equal(JSON.stringify(g),before)};
fail(pid(0),0);
g.phase='playing';g.turnPhase='main';g.currentPlayerIndex=0;g.turnNumber=1;
fail(pid(0),0); // no cargo
Object.assign(g.players[0].resources,{brick:6,lumber:6,wool:6,ore:6,grain:6});
fail(pid(1),0);fail(pid(0),-1);fail(pid(0),MAX_CONTRACT_ID+1);
g.tradeOffer={from:0};fail(pid(0),0);g.tradeOffer=null;
g.turnPhase='roll';fail(pid(0),0);g.turnPhase='main';
g.specialBuildingPhase=true;fail(pid(0),0);g.specialBuildingPhase=false;
const prior=GL.bankCounts(g);
assert(canFulfillContract(GL.getPlayerView(g,pid(0)),pid(0),0).valid);
assert(!canFulfillContract(GL.getPlayerView(g,'spectator'),pid(0),0).valid);
let r=GL.fulfillContract(g,pid(0),0);assert(r.success);assert.equal(r.count,1);assert.equal(r.kind,'harbor');assert.equal(r.point,1);assert.equal(g.players[0].victoryPoints,1);
for(const resource of GL.RESOURCE_KEYS)assert.equal(GL.bankCounts(g)[resource],prior[resource]+(CONTRACT_TYPES.harbor[resource]??0));
assert.equal(g.dynasties.offers.length,3);assert.equal(new Set(g.dynasties.offers.map(o=>o.kind)).size,3);
assert(!g.dynasties.offers.some(o=>o.id===0));fail(pid(0),1);
const saved=JSON.parse(JSON.stringify(g));assert.deepEqual(publicDynasties(saved.dynasties),publicDynasties(g.dynasties));assert(!GL.fulfillContract(saved,pid(0),1).success);
g.dynasties.futureSecret='PRIVATE_FIELD';assert(!JSON.stringify(GL.getPlayerView(g,'spectator')).includes('PRIVATE_FIELD'));delete g.dynasties.futureSecret;
assert(!Object.hasOwn(GL.getPlayerView(g,pid(0)).dynasties,'nextId'));
const record=appendHistory(null,g,{type:'contractFulfilled',playerId:pid(0),contractId:0,cost:{brick:777},secret:'PRIVATE_FIELD'});
assert.equal(record.record.contractKind,'harbor');assert.equal(record.meta.stats.players[pid(0)].contracts,1);assert(!JSON.stringify(record).includes('PRIVATE_FIELD'));assert(!Object.hasOwn(record.record,'cost'));assert.deepEqual(publicFrame(g).dynasties,{completed:1});
const next=()=>{assert(GL.endTurn(g,pid(0)).success);g.turnPhase='main';assert(GL.endTurn(g,pid(1)).success);g.turnPhase='main'};
next();fail(pid(0),0);r=GL.fulfillContract(g,pid(0),1);assert(r.success);assert.equal(r.count,2);next();fail(pid(0),2);
assert.equal(g.players[0].victoryPoints,2);
const classic=create([]);assert(!GL.fulfillContract(classic,pid(0),0).success);
const win=create();win.phase='playing';win.turnPhase='main';win.turnNumber=1;win.players[0].victoryPoints=9;
Object.assign(win.players[0].resources,CONTRACT_TYPES.harbor);
assert(GL.fulfillContract(win,pid(0),0).success);assert.equal(win.phase,'finished');assert.equal(win.winner,pid(0));
// Fill all twelve contracts; identities and kinds never collide, last offer
// generation stays within the bounded wire range. Real score path stays <15.
const six=create(['dynasties'],6,{victoryPoints:15});
for(let i=1;i<6;i++)assert(GL.addPlayer(six,{id:pid(i),name:'P'+i}).success);
six.phase='playing';six.turnPhase='main';
const used=new Set();
for(let turn=1;turn<=12;turn++){
  six.currentPlayerIndex=(turn-1)%6;six.turnNumber=turn;
  const me=six.players[six.currentPlayerIndex],offer=six.dynasties.offers[turn%3];
  assert(!used.has(offer.id));used.add(offer.id);
  Object.assign(me.resources,CONTRACT_TYPES[offer.kind]);
  assert(GL.fulfillContract(six,me.id,offer.id).success);
  assert.equal(new Set(six.dynasties.offers.map(o=>o.kind)).size,3);
  assert(six.dynasties.offers.every(o=>o.id<=MAX_CONTRACT_ID&&!used.has(o.id)));
}
assert.equal(six.dynasties.completed.length,12);assert(six.players.every(p=>contractCount(six.dynasties,p.id)===2));
// Planner chooses finishing VP using only public offers and private own hand.
const bot=create();bot.phase='playing';bot.turnPhase='main';bot.turnNumber=1;bot.players[0].victoryPoints=9;Object.assign(bot.players[0].resources,CONTRACT_TYPES.harbor);
const a=planBotAction(GL.getPlayerView(bot,pid(0)),{playerId:pid(0),kind:'main'},'hard',{seed:12});assert.equal(a.type,'fulfillContract');assert(GL.fulfillContract(bot,pid(0),a.payload.contractId).success);
function execute(g,w,a){
  const id=w.playerId,p=a.payload??{};
  switch(a.type){
    case 'fulfillContract':return GL.fulfillContract(g,id,p.contractId);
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

let deliveries=0;
for(const ids of [['dynasties'],V3_IDS])for(const n of [3,6]){
  const game=create(ids,n);game.players[0].botDifficulty='easy';
  for(let i=1;i<n;i++)assert(GL.addPlayer(game,{id:pid(i),name:'Bot '+i,botDifficulty:BOT_DIFFICULTIES[i%3]}).success);
  assert(GL.startGame(game).success);
  let steps=0,turns=0;
  while(game.phase!=='finished'&&steps<1100){
    const work=nextBotWork(game);assert(work);
    const p=game.players.find(p=>p.id===work.playerId),action=planBotAction(GL.getPlayerView(game,p.id),work,p.botDifficulty,{seed:2027+steps*43,proposedTrade:p.botTradeTurn===(game.turnNumber??0)});
    assert(action&&validate(action.type,action.payload).ok);
    if(action.type==='proposeTrade')p.botTradeTurn=game.turnNumber??0;
    let result=execute(game,work,action);
    if(!result.success){const f=fallbackBotAction(work,action);assert(f,result.error);result=execute(game,work,f)}
    assert(result.success,result.error);
    if(action.type==='endTurn')turns++;
    for(const r of GL.RESOURCE_KEYS){const held=game.players.reduce((s,p)=>{assert(p.resources[r]>=0);return s+p.resources[r]},0);assert(held<=GL.bankSupply(game))}
    for(const p of game.players)assert(contractCount(game.dynasties,p.id)<=2);
    steps++;
  }
  deliveries+=game.dynasties.completed.length;
  assert(game.phase==='finished'||game.phase==='playing'&&turns>=20);
  console.log(n+' seats '+ids.join('+')+': '+steps+' actions, '+turns+' turns, '+game.dynasties.completed.length+' deliveries, '+game.phase);
}
assert(deliveries>0);
console.log('32 combinations, v1–3 capability, stale/repeated delivery, bank, score/winner, public view/history, all 12 rewards and bots passed');
