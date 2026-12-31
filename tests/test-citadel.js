import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {isCitadel} from '../shared/expansion-rules.js';
import {CITY_PROJECTS,RAID_LIMIT,cityYield} from '../shared/citadel-rules.js';
import {appendHistory,publicFrame} from '../shared/history.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction,fallbackBotAction,BOT_DIFFICULTIES} from '../party/bots.js';

const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(n=3,mode='citadel')=>GL.createGame('CITADEL',{id:pid(0),name:'Host',secret:'private'},n>4,false,{dice:'balanced'},mode,1);
assert(validate('createGame',{playerName:'Host',mode:'citadel',modeVersion:1}).ok);
assert(validate('createGame',{playerName:'Host',mode:'combined',modeVersion:1}).ok);
assert(!validate('createGame',{playerName:'Host',mode:'combined',modeVersion:2}).ok);
assert(validate('developCity',{vertexKey:'v_0_0_0',project:'garrison'}).ok);
assert(!validate('developCity',{vertexKey:'v_0_0_0',project:'__proto__'}).ok);
assert(!validate('developCity',{vertexKey:'v_0_0_0',project:['repair']}).ok);
assert(!GL.developCity(create(3,'base'),pid(0),'v_0_0_0','garrison').success);
assert(!GL.developCity(create(3,'archipelago'),pid(0),'v_0_0_0','garrison').success);

for(const mode of ['citadel','combined']){
  const g=create(3,mode);assert(isCitadel(g));assert.equal(g.citadel.marks,0);
  assert(GL.addPlayer(g,{id:pid(1),name:'Other'}).success);
  // Controlled midgame fixture on the sole 2-token hex. Establish a city
  // using the real upgrade command, then exercise every civic project.
  g.phase='playing';g.turnPhase='main';g.currentPlayerIndex=0;g.turnNumber=1;
  const h=Object.values(g.hexes).find(h=>h.number===2);
  const key=GL.vertexKey(h.q,h.r,0);
  g.vertices[key]={building:'settlement',owner:0};
  g.players[0].settlements=4;g.players[0].victoryPoints=1;
  Object.assign(g.players[0].resources,{brick:8,lumber:8,wool:6,grain:8,ore:8});
  assert(GL.upgradeToCity(g,pid(0),key).success);
  assert.deepEqual(g.vertices[key].citadel,{garrison:false,workshop:false,damaged:false});
  assert.equal(cityYield(g.vertices[key]),2);
  const before=JSON.stringify(g);
  assert(!GL.developCity(g,pid(1),key,'garrison').success);
  assert(!GL.developCity(g,pid(0),key,'repair').success);
  assert.equal(JSON.stringify(g),before);
  const raid=()=>{
    g.turnPhase='roll';g.citadel.marks=RAID_LIMIT-1;
    g.diceDeck=Array.from({length:6},()=>[1,1]);
    return GL.rollDice(g,pid(0));
  };
  let r=raid();
  assert(r.success);assert.equal(r.roll.total,2);assert.equal(r.raid.affected,1);
  assert.deepEqual(r.raid.vertices,[key]);assert(g.vertices[key].citadel.damaged);
  assert.equal(cityYield(g.vertices[key]),1);assert.equal(r.resourceGains[0][h.resource],1);
  assert.equal(g.citadel.marks,0);
  const damaged=JSON.stringify(g);
  assert(!GL.developCity(g,pid(0),key,'workshop').success);assert.equal(JSON.stringify(g),damaged);
  const brick=g.players[0].resources.brick,lumber=g.players[0].resources.lumber;
  assert(GL.developCity(g,pid(0),key,'repair').success);
  assert.equal(g.players[0].resources.brick,brick-CITY_PROJECTS.repair.brick);
  assert.equal(g.players[0].resources.lumber,lumber-CITY_PROJECTS.repair.lumber);
  assert.equal(cityYield(g.vertices[key]),2);
  assert(!GL.developCity(g,pid(0),key,'repair').success);
  r=raid();assert.equal(r.raid.affected,1);
  assert(GL.developCity(g,pid(0),key,'garrison').success);
  assert(g.vertices[key].citadel.garrison&&!g.vertices[key].citadel.damaged);
  r=raid();assert.equal(r.raid.affected,0);assert.equal(r.resourceGains[0][h.resource],2);
  const vp=g.players[0].victoryPoints;
  assert(GL.developCity(g,pid(0),key,'workshop').success);
  assert.equal(g.players[0].victoryPoints,vp+1);assert(g.vertices[key].citadel.workshop);
  const snapshot=JSON.stringify(g);
  assert(!GL.developCity(g,pid(0),key,'workshop').success);
  assert.equal(JSON.stringify(g),snapshot);
  const view=GL.getPlayerView(JSON.parse(snapshot),pid(1));
  assert.equal(view.mode,mode);assert(view.vertices[key].citadel.garrison);
  assert.equal(typeof view.players[0].resources,'number');
  const frame=publicFrame(g);assert(frame.vertices.find(v=>v[0]===key)[3].workshop);
  assert(!JSON.stringify(frame).includes('private'));
  const event=appendHistory(null,g,{type:'cityDeveloped',playerId:pid(0),project:'workshop'});
  assert.equal(event.meta.stats.players[pid(0)].cityProjects,1);
}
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
    default:throw new Error('Unknown bot command '+a.type);
  }
}
for(const mode of ['citadel','combined'])for(const n of [3,6]){
  const g=create(n,mode);g.players[0].botDifficulty='easy';
  for(let i=1;i<n;i++)assert(GL.addPlayer(g,{id:pid(i),name:'Bot '+i,botDifficulty:BOT_DIFFICULTIES[i%3]}).success);
  assert(GL.startGame(g).success);
  let steps=0,turns=0,projects=0;
  while(g.phase!=='finished'&&steps<900){
    const w=nextBotWork(g);assert(w);
    const p=g.players.find(p=>p.id===w.playerId);
    const proposedTrade=p.botTradeTurn===(g.turnNumber??0);
    const a=planBotAction(GL.getPlayerView(g,p.id),w,p.botDifficulty,{seed:700+steps*31,proposedTrade});
    assert(a&&validate(a.type,a.payload).ok);
    if(a.type==='proposeTrade')p.botTradeTurn=g.turnNumber??0;
    let result=execute(g,w,a);
    if(!result.success){const f=fallbackBotAction(w,a);assert(f,result.error);result=execute(g,w,f)}
    assert(result.success,result.error);
    if(a.type==='endTurn')turns++;
    if(a.type==='developCity')projects++;
    for(const player of g.players)assert(Object.values(player.resources).every(v=>v>=0));
    for(const v of Object.values(g.vertices))assert(!v.citadel?.garrison||!v.citadel?.damaged);
    steps++;
  }
  assert(g.phase==='finished'||g.phase==='playing'&&turns>=20);
  console.log(n+'-seat '+mode+': '+steps+' steps, '+turns+' turns, '+projects+' projects, '+g.citadel.raids+' raids, '+g.phase);
}
