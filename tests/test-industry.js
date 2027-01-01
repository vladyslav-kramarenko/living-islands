import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {MODULE_REGISTRY,MODULE_IDS,MODULE_PROTOCOL_VERSION,moduleIds,canReadModules} from '../shared/module-registry.js';
import {FACTORY_COST,RECIPES,facilityFor,publicIndustry} from '../shared/industrial-rules.js';
import {appendHistory,publicFrame} from '../shared/history.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction,fallbackBotAction,BOT_DIFFICULTIES} from '../party/bots.js';
const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(ids=['industry'],n=2,settings={})=>GL.createGame('INDUST',{id:pid(0),name:'Host',secret:'private'},n>4,false,{dice:'balanced',...settings},undefined,1,ids,MODULE_PROTOCOL_VERSION);
for(let bits=0;bits<2**MODULE_IDS.length;bits++){
 const ids=MODULE_IDS.filter((_,i)=>bits&(1<<i)),g=create(ids),required=Math.max(0,...MODULE_REGISTRY.filter(m=>ids.includes(m.id)).map(m=>m.minCapability));
 assert.deepEqual(moduleIds(g),ids);assert.equal(!!g.industry,ids.includes('industry'));
 for(let v=1;v<=MODULE_PROTOCOL_VERSION;v++){
  assert.equal(validate('createGame',{playerName:'Test',modules:[...ids].reverse(),moduleVersion:v}).ok,v>=required);
  assert.equal(canReadModules(g,v),v>=required);
 }
 assert.equal(canReadModules(g,undefined),required===0);
 for(const p of [pid(0),'spectator'])assert.equal(!!GL.getPlayerView(g,p).industry,ids.includes('industry'));
}
for(const r of GL.RESOURCE_KEYS){assert(validate('buildFacility',{output:r}).ok);assert.equal(Object.values(RECIPES).filter(c=>r in c).length,2);assert(!Object.hasOwn(RECIPES[r],r));assert.equal(Object.keys(RECIPES[r]).length,2);}
for(const r of [null,undefined,{},'__proto__','bogus',1])assert(!validate('buildFacility',{output:r}).ok);
assert.deepEqual(validate('runFacility',{output:'ore',cost:{}}).payload,{});
for(const output of GL.RESOURCE_KEYS){
 const game=create();assert(GL.addPlayer(game,{id:pid(1),name:'Other'}).success);
 const p=game.players[0],other=game.players[1];
 const fail=(f,...args)=>{const before=JSON.stringify(game);assert(!f(game,...args).success);assert.equal(JSON.stringify(game),before)};
 fail(GL.buildFacility,pid(0),output);game.phase='playing';game.turnPhase='main';game.turnNumber=1;game.currentPlayerIndex=0;
 fail(GL.buildFacility,pid(0),output);Object.assign(p.resources,Object.fromEntries(GL.RESOURCE_KEYS.map(r=>[r,5])));
 fail(GL.buildFacility,pid(1),output);fail(GL.buildFacility,pid(0),'__proto__');game.tradeOffer={};fail(GL.buildFacility,pid(0),output);game.tradeOffer=null;
 let bank=GL.bankCounts(game);assert(GL.buildFacility(game,pid(0),output).success);
 for(const r of GL.RESOURCE_KEYS)assert.equal(GL.bankCounts(game)[r],bank[r]+(FACTORY_COST[r]??0));
 assert.equal(p.victoryPoints,0);fail(GL.buildFacility,pid(0),output);fail(GL.runFacility,pid(0));
 game.turnNumber=3;game.specialBuildingPhase=true;fail(GL.runFacility,pid(0));game.specialBuildingPhase=false;
 const stock=GL.bankCounts(game)[output];other.resources[output]+=stock;fail(GL.runFacility,pid(0));other.resources[output]-=stock;
 assert(GL.canRunFacility(GL.getPlayerView(game,pid(0)),pid(0),GL.bankCounts(game)).valid);assert(!GL.canRunFacility(GL.getPlayerView(game,'spectator'),pid(0)).valid);
 bank=GL.bankCounts(game);assert(GL.runFacility(game,pid(0)).success);
 for(const r of GL.RESOURCE_KEYS)assert.equal(GL.bankCounts(game)[r],bank[r]+(RECIPES[output][r]??0)-(r===output?1:0));
 fail(GL.runFacility,pid(0));assert(!GL.runFacility(JSON.parse(JSON.stringify(game)),pid(0)).success);
 facilityFor(game.industry,pid(0)).futurePrivate='PRIVATE_FIELD';assert(!JSON.stringify(GL.getPlayerView(game,'spectator')).includes('PRIVATE_FIELD'));
 const rec=appendHistory(null,game,{type:'facilityRun',playerId:pid(0),output:'fake',private:'PRIVATE_FIELD'});
 assert.equal(rec.record.output,output);assert.equal(rec.meta.stats.players[pid(0)].factoryRuns,1);assert(!JSON.stringify(rec).includes('PRIVATE_FIELD'));assert.deepEqual(publicFrame(game).industry,{facilities:1,runs:1});
 game.turnNumber=5;assert(GL.runFacility(game,pid(0)).success);assert.equal(p.victoryPoints,0);
}
const old=create([]);assert(!GL.buildFacility(old,pid(0),'ore').success);
const hidden=create(['industry'],2,{hideBank:true});hidden.phase='playing';hidden.turnPhase='main';hidden.turnNumber=1;Object.assign(hidden.players[0].resources,{brick:4,lumber:4,ore:4,wool:4,grain:4});assert(GL.buildFacility(hidden,pid(0),'ore').success);hidden.turnNumber=3;assert(!Object.hasOwn(GL.getPlayerView(hidden,pid(0)),'bank'));assert(GL.canRunFacility(GL.getPlayerView(hidden,pid(0)),pid(0)).valid);assert(GL.runFacility(hidden,pid(0)).success);
// Deterministic bot scenario: choose a missing output, build once, then run
// on a subsequent eligible turn with surplus inputs. Autonomous random maps
// below may legitimately never make a workshop economical.
const bot=create();bot.phase='playing';bot.turnPhase='main';bot.turnNumber=1;
Object.assign(bot.players[0].resources,{brick:2,lumber:3,wool:0,grain:3,ore:3});
let planned=planBotAction(GL.getPlayerView(bot,pid(0)),{playerId:pid(0),kind:'main'},'hard',{seed:12});
assert.equal(planned.type,'buildFacility');assert.equal(planned.payload.output,'wool');assert(GL.buildFacility(bot,pid(0),'wool').success);
bot.turnNumber=3;planned=planBotAction(GL.getPlayerView(bot,pid(0)),{playerId:pid(0),kind:'main'},'hard',{seed:12});assert.equal(planned.type,'runFacility');assert(GL.runFacility(bot,pid(0)).success);
function execute(g,w,a){
  const id=w.playerId,p=a.payload??{};
  switch(a.type){
    case 'buildFacility':return GL.buildFacility(g,id,p.output);
    case 'runFacility':return GL.runFacility(g,id);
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

let runs=0;
for(const ids of [['industry'],MODULE_IDS])for(const n of [3,6]){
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
    assert.equal(new Set(game.industry.facilities.map(f=>f.playerId)).size,game.industry.facilities.length);
    steps++;
  }
  const count=game.industry.facilities.reduce((s,f)=>s+f.runs,0);runs+=count;
  assert(game.phase==='finished'||game.phase==='playing'&&turns>=20);
  console.log(n+' seats '+ids.join('+')+': '+steps+' actions, '+turns+' turns, '+count+' conversions, '+game.phase);
}
console.log("Autonomous conversions (diagnostic, not a balance guarantee):",runs);
console.log('64 combinations, v1–4 capability, bank-conserved facilities and processing, public journal, bots passed');
