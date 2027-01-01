import {test,expect,waitFor,roomCode} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';
import * as GL from '../shared/gameLogic.js';
import {legalRoadSpots,legalSettlementSpots} from '../playtest/lib/brain.js';
import {FACTORY_COST,RECIPES,facilityFor} from '../shared/industrial-rules.js';

test('all six modules: workshop recipes fit one screen, old client rejected, reload',async({page,app,tableFor})=>{
  const session=await app.createGame({mode:'combined',nature:true,discovery:true,dynasties:true,industry:true});
  const table=tableFor(session.roomCode);table.uiPlayerId=session.playerId;
  await expect(page.locator('[data-mode-rules="industry"]')).toBeVisible();
  const old=new BotClient(table.url,'V3 client');
  try{await old.ready;const r=await old.call('joinGame',{playerName:'V3',modeVersion:1,moduleVersion:3});expect(r.ok).toBe(false);expect(r.error).toContain('Refresh')}finally{old.close()}
  await table.addBots(2);
  await expect.poll(()=>table.view?.modules).toEqual(['archipelago','citadel','nature','discovery','dynasties','industry']);
  await app.tapStart();expect(await waitFor(()=>table.view?.phase==='setup')).toBeTruthy();
  const button=page.getByTestId('industry-tool');await expect(button).toBeVisible();await button.tap();
  const dialog=page.getByRole('dialog',{name:'Industrial Era'});await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-recipe]')).toHaveCount(5);
  await dialog.locator('[data-recipe="ore"]').tap();await expect(dialog.getByTestId('industry-confirm')).toBeDisabled();
  expect(await dialog.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2);
  expect((await table.bots[0].client.call('buildFacility',{output:'ore'})).ok).toBe(false);
  await dialog.getByRole('button',{name:'Close',exact:true}).tap();await page.reload();await expect(button).toBeVisible();await button.tap();
  await expect(dialog.locator('[data-recipe]')).toHaveCount(5);
});

test('socket workshop construction, next-turn bank processing, duplicate rejection and spectator view',async({tableFor})=>{
  const table=tableFor(roomCode());
  await table.addBots(2,{host:true,hostOptions:{modules:['industry'],moduleVersion:4,settings:{dice:'balanced',discardLimit:9,robberFreeRounds:2}}});
  expect(await waitFor(()=>table.view?.phase==='waiting')).toBeTruthy();
  const host=table.bots[0];let target=null;const output='ore';
  // Reserve a legal initial settlement adjacent to all three resources for
  // workshop materials; balanced dice supply inputs over subsequent turns.
  for(let i=0;i<20&&!target;i++){
    const view=table.view;
    {
      const rs=Object.keys(FACTORY_COST);
      const key=Object.keys(view.vertices).find(k=>rs.every(r=>GL.getVertexAdjacentHexes(view,k).some(h=>h.resource===r)));
      if(key)target=key;
    }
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
      const key=v.setupPhase===1&&v.currentPlayerIndex===0?target:legalSettlementSpots(bv,actor.playerId,true).find(k=>{
        if(GL.areVerticesEqual(k,target))return false;
        const simulated={...bv,vertices:{...bv.vertices,[k]:{building:'settlement',owner:bv.myIndex}}};
        return GL.canPlaceSettlement(simulated,actor.playerId,target,true).valid;
      });
      expect(key).toBeTruthy();expect((await table.act(actor,'placeSettlement',{vertexKey:key})).ok).toBe(true);
    }else{
      const key=legalRoadSpots(bv,actor.playerId)[0];expect(key).toBeTruthy();expect((await table.act(actor,'placeRoad',{edgeKey:key})).ok).toBe(true);
    }
  }
  expect(await waitFor(()=>table.view?.phase==='playing')).toBeTruthy();
  const buyer=table.botAt(0);let built=false,processed=false;
  // No unrelated economic actions; send real rolls/end turns.
  // Keep robber on unoccupied tiles. Discard other cargo first to preserve
  // materials; after a discard (>9 cards) at least five remain.
  for(let i=0;i<240&&!processed;i++){
    const v=table.view;
    const actor=v.turnPhase==='discard'?table.botAt(v.discardingPlayers[0].playerIndex):table.botAt(v.currentPlayerIndex);
    expect(await waitFor(()=>actor.client.state?.turnNumber===v.turnNumber&&actor.client.state?.turnPhase===v.turnPhase&&actor.client.state.currentPlayerIndex===v.currentPlayerIndex)).toBeTruthy();
    const bv=actor.client.state;
    let result;
    if(v.turnPhase==='roll')result=await table.act(actor,'rollDice');
    else if(v.turnPhase==='discard'){
      const count=v.discardingPlayers.find(d=>d.playerIndex===bv.myIndex).cardsToDiscard;
      let left=count;const resources={};
      const hand=bv.players[bv.myIndex].resources,cost=built?RECIPES[output]:FACTORY_COST;
      for(const r of GL.RESOURCE_KEYS){const available=actor.playerId===buyer.playerId?Math.max(0,hand[r]-(cost[r]??0)):hand[r];const take=Math.min(left,available);if(take)resources[r]=take;left-=take;}
      expect(left).toBe(0);result=await table.act(actor,'discardCards',{resources});
    }else if(v.turnPhase==='robber'){
      const hexKey=Object.keys(v.hexes).find(k=>k!==v.robber&&!bv.robberBlocked.includes(k)&&GL.getPlayersOnHex(v,k,null).length===0);
      expect(hexKey).toBeTruthy();result=await table.act(actor,'moveRobber',{hexKey});
    }else if(v.turnPhase==='main'){
      if(actor.playerId===buyer.playerId&&!built&&GL.canBuildFacility(bv,buyer.playerId,output).valid){
        const before=bv.players[bv.myIndex].resources,score=bv.players[bv.myIndex].victoryPoints;
        result=await table.act(actor,'buildFacility',{output});expect(result.ok).toBe(true);
        expect(await waitFor(()=>facilityFor(actor.client.state?.industry,buyer.playerId)?.output===output)).toBeTruthy();
        for(const r of GL.RESOURCE_KEYS)expect(actor.client.state.players[bv.myIndex].resources[r]).toBe(before[r]-(FACTORY_COST[r]??0));
        expect(actor.client.state.players[bv.myIndex].victoryPoints).toBe(score);
        expect((await actor.client.call('runFacility',{})).ok).toBe(false);
        expect((await actor.client.call('buildFacility',{output:'brick'})).ok).toBe(false);
        built=true;
      }else if(actor.playerId===buyer.playerId&&built&&GL.canRunFacility(bv,buyer.playerId,bv.bank).valid){
        const before=bv.players[bv.myIndex].resources;
        result=await table.act(actor,'runFacility',{});expect(result.ok).toBe(true);
        expect(await waitFor(()=>facilityFor(actor.client.state?.industry,buyer.playerId)?.runs===1)).toBeTruthy();
        for(const r of GL.RESOURCE_KEYS)expect(actor.client.state.players[bv.myIndex].resources[r]).toBe(before[r]-(RECIPES[output][r]??0)+(r===output?1:0));
        expect((await actor.client.call('runFacility',{})).ok).toBe(false);processed=true;
      }else result=await table.act(actor,'endTurn');
    }else throw Error(v.turnPhase);
    expect(result.ok).toBe(true);
  }
  expect(built).toBe(true);expect(processed).toBe(true);
  const viewer=new BotClient(table.url,'Viewer');
  try{
    await viewer.ready;const joined=await viewer.call('joinAsSpectator',{playerName:'Viewer',modeVersion:1,moduleVersion:4});
    expect(joined.ok).toBe(true);expect(facilityFor(joined.result.gameState.industry,buyer.playerId)?.runs).toBe(1);
    expect(facilityFor(joined.result.gameState.industry,buyer.playerId)?.output).toBe(output);
    expect((await viewer.call('runFacility',{})).ok).toBe(false);
  }finally{viewer.close()}
});
