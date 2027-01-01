import {test,expect,waitFor,roomCode} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';
import * as GL from '../shared/gameLogic.js';
import {legalRoadSpots,legalSettlementSpots} from '../playtest/lib/brain.js';

function assertFog(atlas){
  expect(atlas.sites.every(s=>s.owner?typeof s.type==='string':Object.keys(s).sort().join(',')==='id,owner')).toBe(true);
}

test('discovery combines with nature and both prior modules; fogged chart survives reload',async({page,app,tableFor})=>{
  const session=await app.createGame({mode:'combined',nature:true,discovery:true,clockSeconds:5415});
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await expect(page.locator('[data-mode-rules="discovery"]')).toBeVisible();
  const old=new BotClient(table.url,'V1 client');
  try{
    await old.ready;
    const rejected=await old.call('joinGame',{playerName:'V1',modeVersion:1,moduleVersion:1});
    expect(rejected.ok).toBe(false);expect(rejected.error).toContain('Refresh');
  }finally{old.close()}
  await table.addBots(2);
  await expect.poll(()=>table.view?.modules).toEqual(['archipelago','citadel','nature','discovery']);
  assertFog(table.view.discovery);
  expect(table.view.settings.clockMode).toBe(5415);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup')).toBeTruthy();
  const chart=page.getByTestId('discovery-chart'),weather=page.getByTestId('nature-weather');
  await expect(chart).toBeVisible();await expect(weather).toBeVisible();
  const a=await chart.boundingBox(),b=await weather.boundingBox();
  expect(a.x).toBeGreaterThanOrEqual(b.x+b.width-1);
  await chart.tap();
  const dialog=page.getByRole('dialog',{name:'Age of Discovery'}),atlas=dialog.getByTestId('discovery-atlas');
  await expect(dialog).toBeVisible();
  await expect(atlas.locator('[data-revealed=false]')).toHaveCount(12);
  await expect(atlas.locator('[data-frontier=true]')).toHaveCount(3);
  await expect(dialog.getByTestId('confirm-survey')).toBeDisabled();
  await dialog.getByRole('button',{name:'Close',exact:true}).tap();
  await page.reload();await expect(chart).toBeVisible();await chart.tap();
  await expect(dialog.getByTestId('discovery-atlas').locator('[data-revealed=false]')).toHaveCount(12);
});

// Use the real Worker and normal setup commands. Reserve a second settlement
// next to wool and grain so the first actor can pay a survey on turn 1.
test('authoritative socket survey reveals only the selected sector and rejects duplicate',async({tableFor})=>{
  const table=tableFor(roomCode());
  await table.addBots(2,{host:true,hostOptions:{modules:['discovery'],moduleVersion:2,settings:{robberFreeRounds:2}}});
  expect(await waitFor(()=>table.view?.phase==='waiting')).toBeTruthy();
  const host=table.bots[0];
  let target=null;
  for(let i=0;i<20&&!target;i++){
    const view=table.view;
    target=Object.keys(view.vertices).find(v=>{
      const rs=GL.getVertexAdjacentHexes(view,v).map(h=>h.resource);
      return rs.includes('wool')&&rs.includes('grain');
    });
    if(!target)expect((await table.act(host,'shuffleBoard')).ok).toBe(true);
  }
  expect(target).toBeTruthy();
  await table.startAsHostBot();
  expect(await waitFor(()=>table.view?.phase==='setup')).toBeTruthy();
  for(let i=0;i<8&&table.view.phase==='setup';i++){
    const v=table.view,actor=table.botAt(v.currentPlayerIndex);
    expect(await waitFor(()=>actor.client.state?.phase===v.phase&&actor.client.state.currentPlayerIndex===v.currentPlayerIndex&&actor.client.state.setupPhase===v.setupPhase&&actor.client.state.setupTurn?.settlement===v.setupTurn?.settlement)).toBeTruthy();
    const bv=actor.client.state;
    if(!v.setupTurn?.settlement){
      let key;
      if(v.setupPhase===1&&v.currentPlayerIndex===0)key=target;
      else key=legalSettlementSpots(bv,actor.playerId,true).find(k=>{
        if(GL.areVerticesEqual(k,target))return false;
        const simulated={...bv,vertices:{...bv.vertices,[k]:{building:'settlement',owner:bv.myIndex}}};
        return GL.canPlaceSettlement(simulated,actor.playerId,target,true).valid;
      });
      expect(key).toBeTruthy();
      expect((await table.act(actor,'placeSettlement',{vertexKey:key})).ok).toBe(true);
    }else{
      const key=legalRoadSpots(bv,actor.playerId)[0];
      expect(key).toBeTruthy();
      expect((await table.act(actor,'placeRoad',{edgeKey:key})).ok).toBe(true);
    }
  }
  expect(await waitFor(()=>table.view?.phase==='playing')).toBeTruthy();
  const actor=table.botAt(table.view.currentPlayerIndex);
  expect(await waitFor(()=>actor.client.state?.phase==='playing')).toBeTruthy();
  const hand=actor.client.state.players[actor.client.state.myIndex].resources;
  expect(hand.wool).toBeGreaterThanOrEqual(1);expect(hand.grain).toBeGreaterThanOrEqual(1);
  expect((await table.act(actor,'rollDice')).ok).toBe(true);
  expect(await waitFor(()=>table.view?.turnPhase==='main')).toBeTruthy();
  assertFog(table.view.discovery);
  const invalid=await actor.client.call('surveySite',{siteId:1});expect(invalid.ok).toBe(false);
  const success=await table.act(actor,'surveySite',{siteId:0});
  expect(success.ok).toBe(true);expect(success.result.count).toBe(1);
  await expect.poll(()=>table.view.discovery.sites[0].owner).toBe(actor.playerId);
  expect(table.view.discovery.sites[0].type).toBe(success.result.type);
  assertFog(table.view.discovery);expect(table.view.discovery.sites.filter(s=>s.owner).length).toBe(1);
  const duplicate=await actor.client.call('surveySite',{siteId:1});expect(duplicate.ok).toBe(false);
  const viewer=new BotClient(table.url,'Viewer');
  try{
    await viewer.ready;
    const joined=await viewer.call('joinAsSpectator',{playerName:'Viewer',modeVersion:1,moduleVersion:2});
    expect(joined.ok).toBe(true);assertFog(joined.result.gameState.discovery);
    expect(joined.result.gameState.discovery.sites[0].type).toBe(success.result.type);
  }finally{viewer.close()}
});
