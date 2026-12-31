import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {validate} from '../party/validate.js';
import {BOT_DIFFICULTIES,nextBotWork,planBotAction,fallbackBotAction} from '../party/bots.js';

const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const create=(extended=false)=>GL.createGame('BOTS',{id:pid(0),name:'Human',secret:'private'},extended,true);
const join=(g,slot,difficulty='medium')=>GL.addPlayer(g,{id:pid(slot),name:'Bot '+(slot+1),colorIndex:slot,botDifficulty:difficulty,secret:'private'});
{
  const g=create(true);
  assert(join(g,5,'hard').success);
  assert(!join(g,5).success);
  assert(!join(g,6).success);
  assert(GL.addPlayer(g,{id:pid(9),name:'Second'}).success);
  assert.equal(g.players.find(p=>p.id===pid(9)).colorIndex,1);
  for(const slot of [2,3,4])assert(join(g,slot,BOT_DIFFICULTIES[slot%3]).success);
  assert.equal(g.players.length,6);
  assert(!join(g,0).success);
  const view=GL.getPlayerView(g,pid(0));
  assert.equal(view.players.find(p=>p.id===pid(5)).botDifficulty,'hard');
  assert.equal(view.players.find(p=>p.id===pid(5)).secret,undefined);
  assert.equal(typeof view.players.find(p=>p.id===pid(5)).resources,'number');
  assert(GL.removePlayer(g,pid(5)).success);
  assert(join(g,5).success);
  assert(GL.removePlayer(g,pid(0)).success);
  assert.equal(g.hostId,pid(9));
  assert(GL.removePlayer(g,pid(9)).empty);
  assert.equal(g.players.length,0);
  assert(!join(create(),4).success);
  assert(validate('addBot',{slot:5,difficulty:'hard'}).ok);
  assert(!validate('addBot',{slot:6,difficulty:'hard'}).ok);
  assert(!validate('addBot',{slot:1,difficulty:'impossible'}).ok);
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
    default:throw new Error('Unknown bot action '+a.type);
  }
}

for(const n of [3,4,6]){
  const g=create(n===6);
  g.players[0].botDifficulty='easy';
  for(let i=1;i<n;i++)assert(join(g,i,BOT_DIFFICULTIES[i%3]).success);
  assert(GL.startGame(g).success);
  let steps=0, turns=0;
  while(g.phase!=='finished'&&steps<1000){
    const work=nextBotWork(g);
    assert(work,'no bot work in '+g.phase+'/'+g.turnPhase);
    const p=g.players.find(p=>p.id===work.playerId);
    const proposedTrade=p.botTradeTurn===(g.turnNumber??0);
    const a=planBotAction(GL.getPlayerView(g,p.id),work,p.botDifficulty,{seed:1000+steps*47,proposedTrade});
    assert(a&&validate(a.type,a.payload).ok,'invalid planned action: '+JSON.stringify(a));
    if(a.type==='proposeTrade')p.botTradeTurn=g.turnNumber??0;
    let result=execute(g,work,a);
    if(!result.success){
      const fallback=fallbackBotAction(work,a);
      assert(fallback,'failed mandatory '+a.type+': '+result.error);
      result=execute(g,work,fallback);
    }
    assert(result.success,'failed bot step '+JSON.stringify(a)+': '+result.error);
    if(a.type==='endTurn')turns++;
    for(const player of g.players)assert(Object.values(player.resources).every(v=>v>=0));
    steps++;
  }
  assert(g.phase==='finished'||g.phase==='playing'&&turns>=20,'bots must complete setup and advance game');
  console.log(n+'-seat autonomous game: '+steps+' steps, '+turns+' turns, '+g.phase);
}
