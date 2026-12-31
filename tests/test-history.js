import assert from 'node:assert/strict';
import {appendHistory,publicFrame,historyPageBounds,HISTORY_LIMIT,HISTORY_PAGE,historyKey} from '../shared/history.js';
import {validate} from '../party/validate.js';

const g={phase:'setup',turnNumber:0,turnPhase:'roll',currentPlayerIndex:0,robber:'0,0',diceDeck:[6,6],
  vertices:{v_0_0_0:{building:'settlement',owner:0},v_0_0_1:{building:null,owner:null}},
  edges:{e_0_0_0:{road:true,owner:0}},players:[
    {id:'a',victoryPoints:1,secret:'secret-value',resources:{ore:9},developmentCards:['Knight'],hiddenVictoryPoints:2},
    {id:'b',victoryPoints:1,joinToken:'join-value',resources:{brick:1},botDifficulty:'hard'}
  ]};
let a=appendHistory(null,g,{type:'gameStarted',playerId:'a'});
assert.equal(a.meta.partial,false);
assert.equal(a.meta.last,1);
assert.equal(a.record.frame.vertices.length,1);
assert.equal(a.record.frame.roads.length,1);
assert.equal(a.record.frame.scores[0],1);
assert(!JSON.stringify(a.record).includes('secret-value'));
assert(!JSON.stringify(a.record).includes('join-value'));
assert(!JSON.stringify(a.record).includes('developmentCards'));
assert(!JSON.stringify(a.record).includes('resources'));
assert(!JSON.stringify(a.record).includes('diceDeck'));
const base=structuredClone(a.meta);
g.phase='playing';g.turnNumber=3;
a=appendHistory(a.meta,g,{type:'diceRolled',playerId:'b',total:8,gains:[{ore:2},{brick:1}]});
assert.equal(a.meta.stats.dice[8],1);
assert.equal(a.meta.stats.players.a.production.ore,2);
assert.equal(a.meta.stats.players.b.production.brick,1);
assert.equal(a.meta.stats.players.b.rolls,1);
assert.equal(base.stats.dice[8],0);
assert(!JSON.stringify(a.record).includes('gains'));
a=appendHistory(a.meta,g,{type:'tradeAccepted',playerId:'a',counterpartyId:'b',resources:{ore:9}});
assert.equal(a.meta.stats.players.a.playerTrades,1);
assert.equal(a.meta.stats.players.b.playerTrades,1);
assert(!JSON.stringify(a.record).includes('resources'));
a=appendHistory(a.meta,g,{type:'portTrade',playerId:'a'});
a=appendHistory(a.meta,g,{type:'bankTrade',playerId:'b'});
a=appendHistory(a.meta,g,{type:'roadPlaced',playerId:'a'});
assert.equal(a.meta.stats.players.a.portTrades,1);
assert.equal(a.meta.stats.players.b.bankTrades,1);
assert.equal(a.meta.stats.players.a.roads,1);
const partial=appendHistory(null,g,{type:'roadPlaced',playerId:'a'});
assert.equal(partial.meta.partial,true);
assert.equal(appendHistory(a.meta,g,{type:'stealResult',resource:'ore'}),null);
while(a.meta.last<HISTORY_LIMIT+2)a=appendHistory(a.meta,g,{type:'turnEnded',playerId:'b'});
assert.equal(a.meta.first,3);
assert.equal(a.prune,historyKey(2));
assert.equal(a.meta.stats.dice[8],1);
assert.deepEqual(historyPageBounds(a.meta),{start:a.meta.last-HISTORY_PAGE+1,end:a.meta.last});
assert.deepEqual(historyPageBounds(a.meta,6),{start:3,end:5});
assert.equal(publicFrame({...g,phase:'finished'}).scores[0],1);
assert(validate('getHistory',{}).ok);
assert(validate('getHistory',{before:12}).ok);
assert(!validate('getHistory',{before:-1}).ok);
assert(!validate('getHistory',{before:1.4}).ok);
console.log('History journal: retention, pagination, aggregate statistics, private-field isolation passed');
