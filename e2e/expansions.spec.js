import { test, expect, waitFor } from './fixtures.js';
import * as GL from '../shared/gameLogic.js';
import {routeKindForEdge} from '../shared/expansion-rules.js';
import {isVertexOnEdge} from '../client/src/lib/hex-math.js';
import {tapVertex,tapEdge} from '../playtest/ui/lib/board.js';

test('select Archipelago, confirm a maritime link, and reconnect',async({page,app,tableFor})=>{
  const session=await app.createGame({mode:'archipelago',extended:true});
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await expect(page.locator('[data-mode-rules="archipelago"]')).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Add bot to seat 6'})).toBeVisible();
  await table.addBots(2);
  await expect.poll(()=>table.view?.mode).toBe('archipelago');
  expect(table.view.maxPlayers).toBe(6);
  await app.tapStart();
  await waitFor(()=>table.view?.phase==='setup');
  if(table.uiObligation()!=='setup')await table.runBotsUntilUi({timeoutMs:15000,whilePhase:'setup'});
  expect(table.uiObligation()).toBe('setup');
  const g=table.view;
  let chosen;
  const seaEdges=Object.keys(g.edges).filter(k=>routeKindForEdge(g,k)==='ship');
  for(const vKey of Object.keys(g.vertices)){
    if(!GL.canPlaceSettlement(g,session.playerId,vKey,true).valid)continue;
    const sim={...g,setupTurn:{settlement:vKey,road:null}};
    const edge=seaEdges.find(k=>isVertexOnEdge(vKey,k)&&GL.canPlaceRoad(sim,session.playerId,k).valid);
    if(edge){chosen={vKey,edge};break}
  }
  expect(chosen,'the home island has a legal coastal departure').toBeTruthy();
  await tapVertex(page,chosen.vKey);
  await tapEdge(page,chosen.edge);
  await expect(page.locator('[data-ship="ghost"]')).toBeVisible();
  await page.getByRole('button',{name:'Confirm',exact:true}).tap();
  await expect.poll(()=>Object.values(table.view.edges).filter(e=>e.routeKind==='ship'&&e.owner===table.uiIndex).length).toBeGreaterThan(0);
  await expect(page.locator('[data-ship="built"]').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-ship="built"]').first()).toBeVisible();
  await expect(page.locator('.island-map[data-map-mode="archipelago"]')).toBeVisible();
  await expect(page.locator('[data-turn-caption]')).toBeVisible();
  await page.getByRole('button',{name:'Building costs',exact:true}).tap();
  const ref=page.getByRole('dialog',{name:'Building costs'});
  await expect(ref.locator('[data-cost=ship] [data-resource=lumber]')).toHaveCount(1);
  await expect(ref.locator('[data-cost=ship] [data-resource=brick]')).toHaveCount(1);
  await expect(ref.locator('[data-cost=garrison]')).toHaveCount(0);
  await ref.getByRole('button',{name:'Close'}).tap();
});
