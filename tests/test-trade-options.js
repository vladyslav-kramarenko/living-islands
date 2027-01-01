import assert from 'node:assert/strict';
import * as GL from '../shared/gameLogic.js';
import {validate} from '../party/validate.js';
import {nextBotWork,planBotAction} from '../party/bots.js';
import {identifyTrade,tradeExpired,checkTrade,counterTrade,resolveCounter,tradeReceipts} from '../shared/tradeOptions.js';
import {normalizeTradePrefs,tradeShortfall,wantedTrade,shouldAutoDecline} from '../client/src/lib/trade-preferences.js';

const pid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const make=()=>{
  const g=GL.createGame('TEST',{id:pid(1),name:'First'},false,false);
  GL.addPlayer(g,{id:pid(2),name:'Second'});GL.addPlayer(g,{id:pid(3),name:'Third'});
  g.phase='playing';g.turnPhase='main';g.currentPlayerIndex=0;
  for(const p of g.players){p.resources={brick:3,lumber:3,wool:3,grain:3,ore:3};}
  assert(GL.proposeTrade(g,pid(1),{brick:1},{ore:1}).success);
  identifyTrade(g,pid(99),30,1000);return g;
};
{
 const g=make();
 assert.equal(g.tradeOffer.expiresAt,31000);
 assert(!tradeExpired(g,30999));assert(tradeExpired(g,31000));
 assert(!checkTrade(g,pid(98),1001).success);
 assert(!checkTrade(g,pid(99),31000).success);
 assert(checkTrade(g,pid(99),1001).success);
 assert(!counterTrade(g,pid(1),pid(99),{ore:1},{lumber:1},1001).success);
 assert(!counterTrade(g,pid(2),pid(99),{ore:9},{lumber:1},1001).success);
 assert(!counterTrade(g,pid(2),pid(99),{ore:1},{ore:1},1001).success);
 assert(!counterTrade(g,pid(2),pid(98),{ore:1},{lumber:1},1001).success);
 assert(counterTrade(g,pid(2),pid(99),{ore:2},{lumber:1},1001).success);
 assert.equal(g.tradeOffer.responses[pid(2)],'counter');
 assert(!counterTrade(g,pid(2),pid(99),{ore:1},{lumber:1},1001).success);
 assert(!resolveCounter(g,pid(3),pid(99),pid(2),true,1001).success);
 assert(resolveCounter(g,pid(1),pid(99),pid(2),true,1001).success);
 assert.equal(g.tradeOffer,null);
 assert.equal(g.players[0].resources.ore,5);assert.equal(g.players[0].resources.lumber,2);
 assert.equal(g.players[1].resources.ore,1);assert.equal(g.players[1].resources.lumber,4);
}
{
 const g=make();
 assert(counterTrade(g,pid(2),pid(99),{ore:2},{lumber:7},1001).success); // no rival affordability leak
 const before=JSON.stringify(g);
 assert(!resolveCounter(g,pid(1),pid(99),pid(2),true,1002).success);
 assert.equal(JSON.stringify(g),before);
 assert(resolveCounter(g,pid(1),pid(99),pid(2),false,1003).success);
 assert.equal(g.tradeOffer.responses[pid(2)],'decline');
 assert(GL.respondToTrade(g,pid(3),false).success);
 assert.equal(g.tradeOffer,null);
}
{
 const p=normalizeTradePrefs({receive:['brick','gold'],give:['ore'],autoDecline:true});
 const g=make();
 assert.deepEqual(p.receive,['brick']);
 assert(wantedTrade(g.tradeOffer,p));
 assert(!shouldAutoDecline(g.tradeOffer,p,{ore:0})); // insufficient only if enabled separately
 assert(shouldAutoDecline(g.tradeOffer,{...p,declineUnaffordable:true},{ore:0}));
 assert(shouldAutoDecline(g.tradeOffer,{...p,receive:['lumber']},{ore:5}));
 assert(!shouldAutoDecline(g.tradeOffer,{...p,receive:['lumber'],autoDecline:false},{ore:5}));
 assert.deepEqual(tradeShortfall({ore:1},{ore:3,brick:2}),{brick:2,ore:2});
}
{
 const args={offer:{brick:1},request:{ore:1}};
 assert(validate('proposeTrade',{...args,timeoutSeconds:30}).ok);
 assert(!validate('proposeTrade',{...args,timeoutSeconds:1}).ok);
 assert(validate('counterTrade',{...args,tradeId:pid(99)}).ok);
 assert(!validate('counterTrade',{...args,tradeId:'invalid'}).ok);
 assert(validate('resolveCounter',{tradeId:pid(99),counterPlayerId:pid(2),accept:true}).ok);
 assert(!validate('resolveCounter',{tradeId:pid(99),counterPlayerId:pid(2),accept:'yes'}).ok);
 assert(validate('respondToTrade',{accept:false}).ok);
}
{
 const g=make();g.players[0].botDifficulty='hard';g.players[0].botTradeUntil=Date.now()+9000;
 g.tradeOffer.expiresAt=Date.now()+30000;
 assert(counterTrade(g,pid(2),pid(99),{ore:2},{lumber:1}).success);
 assert(GL.respondToTrade(g,pid(3),false).success);
 const work=nextBotWork(g);assert.equal(work.kind,'counter');
 const action=planBotAction(GL.getPlayerView(g,pid(1)),work,'hard',{seed:42});
 assert.equal(action.type,'resolveCounter');assert(validate(action.type,action.payload).ok);
 assert(resolveCounter(g,pid(1),pid(99),pid(2),action.payload.accept).success);
}
console.log('Trade options: expiration, counters, privacy, affordability, validation and preferences passed.');

// The server captures only the negotiated terms, with one recipient per
// participant and mirrored amounts. The original offer is already gone
// when the persisted successful receipt is sent.
{
 const g=make();
 const receipts=tradeReceipts(g,pid(2));
 assert(GL.respondToTrade(g,pid(2),true).traded);
 assert.equal(g.tradeOffer,null);
 assert.deepEqual(receipts,[
  {playerId:pid(1),message:{type:'tradeReceipt',tradeId:pid(99),status:'completed',role:'proposer',counterparty:'Second',give:{brick:1},receive:{ore:1}}},
  {playerId:pid(2),message:{type:'tradeReceipt',tradeId:pid(99),status:'completed',role:'responder',counterparty:'First',give:{ore:1},receive:{brick:1}}}
 ]);
}
{
 const g=make();
 assert(counterTrade(g,pid(2),pid(99),{ore:2},{lumber:1},1001).success);
 assert.deepEqual(tradeReceipts(g,pid(3),true),[]);
 const receipts=tradeReceipts(g,pid(2),true);
 assert(resolveCounter(g,pid(1),pid(99),pid(2),true,1001).traded);
 assert.deepEqual(receipts[0].message.give,{lumber:1});
 assert.deepEqual(receipts[0].message.receive,{ore:2});
 assert.deepEqual(receipts[1].message.give,{ore:2});
 assert.deepEqual(receipts[1].message.receive,{lumber:1});
}
console.log('Trade receipt: private recipients, direct and counteroffer bundles passed.');
