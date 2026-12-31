import {test,expect,WS_BASE} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';

test('history is authoritative after reload and replay boards are read-only',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  await app.startAndPlayToRoll(table,session);
  const watcher=table.bots[0].client;
  const result=await watcher.call('getHistory');
  expect(result.ok).toBe(true);
  expect(result.result.records.some(e=>e.type==='gameStarted')).toBe(true);
  expect(result.result.records.some(e=>e.type==='settlementPlaced')).toBe(true);
  expect(result.result.stats).toBe(null);
  expect(JSON.stringify(result.result)).not.toMatch(/"secret"|"resources"|"developmentCards"|"diceDeck"/);
  const stranger=new BotClient(WS_BASE+'/parties/main/'+session.roomCode,'unbound');
  try{await stranger.ready;expect((await stranger.call('getHistory')).ok).toBe(false);}
  finally{stranger.close();}
  await page.reload();
  await expect(page.getByRole('button',{name:'Game log',exact:true})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Game log',exact:true}).tap();
  const history=page.getByRole('dialog',{name:'Game log'});
  await expect(history.locator('[data-replay-board]')).toBeVisible();
  await expect(history.locator('[data-history-seq="1"]')).toBeVisible();
  await history.locator('[data-history-seq="1"]').tap();
  await expect(history.locator('[data-history-seq="1"]')).toHaveAttribute('aria-pressed','true');
  await expect(history.getByRole('button',{name:'Previous move'})).toBeDisabled();
  await history.getByRole('button',{name:'Next move'}).tap();
  await expect(history.locator('[data-history-seq="2"]')).toHaveAttribute('aria-pressed','true');
  await history.getByRole('button',{name:'Close'}).tap();
  await expect(history).toHaveCount(0);
});
