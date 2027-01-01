import {test,expect,waitFor,roomCode} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';
import * as GL from '../shared/gameLogic.js';
import {legalRoadSpots,legalSettlementSpots} from '../playtest/lib/brain.js';
import {CONTRACT_TYPES} from '../shared/dynasty-rules.js';

test('all five modules: trade contracts fit one screen, old client rejected, chart reloads',async({page,app,tableFor})=>{
  const session=await app.createGame({mode:'combined',nature:true,discovery:true,dynasties:true});
  const table=tableFor(session.roomCode);table.uiPlayerId=session.playerId;
  await expect(page.locator('[data-mode-rules="dynasties"]')).toBeVisible();
  const old=new BotClient(table.url,'V2 client');
  try{await old.ready;const r=await old.call('joinGame',{playerName:'V2',modeVersion:1,moduleVersion:2});expect(r.ok).toBe(false);expect(r.error).toContain('Refresh')}finally{old.close()}
  await table.addBots(2);
  await expect.poll(()=>table.view?.modules).toEqual(['archipelago','citadel','nature','discovery','dynasties']);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup')).toBeTruthy();
  const market=page.getByTestId('dynasty-market');
  await expect(market).toBeVisible();
  await market.tap();
  const dialog=page.getByRole('dialog',{name:'Trading Dynasties'});
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-contract-id]')).toHaveCount(3);
  await expect(dialog.getByTestId('confirm-contract')).toBeDisabled();
  expect(await dialog.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2);
  const invalid=await table.bots[0].client.call('fulfillContract',{contractId:0});
  expect(invalid.ok).toBe(false);
  await dialog.getByRole('button',{name:'Close',exact:true}).tap();
  await page.reload();await expect(market).toBeVisible();await market.tap();
  await expect(dialog.locator('[data-contract-id]')).toHaveCount(3);
});

test('socket cargo settlement, unique refill, replay rejection and spectator view',async({tableFor})=>{
  const table=tableFor(roomCode());
  await table.addBots(2,{host:true,hostOptions:{modules:['dynasties'],moduleVersion:3,settings:{dice:'balanced',discardLimit:9,robberFreeRounds:2}}});
  expect(await waitFor(()=>table.view?.phase==='waiting')).toBeTruthy();
  const host=table.bots[0];let target=null,offer=null;
  // Reserve a legal initial settlement adjacent to all three resources for
  // any currently offered contract. The balanced dice deck then supplies
  // the second needed card in at most one deck if the tile isn't blocked.
  for(let i=0;i<20&&!target;i++){
    const view=table.view;
    for(const o of view.dynasties.offers){
      const rs=Object.keys(CONTRACT_TYPES[o.kind]);
      const key=Object.keys(view.vertices).find(k=>rs.every(r=>GL.getVertexAdjacentHexes(view,k).some(h=>h.resource===r)));
      if(key){target=key;offer=o;break;}
    }
    if(!target)expect((await table.act(host,'shuffleBoard')).ok).toBe(true);
  }
  expect(target).toBeTruthy();expect(offer).toBeTruthy();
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
  const buyer=table.botAt(0),cost=CONTRACT_TYPES[offer.kind];
  // No economic actions other than this delivery; send real rolls/end turns.
  // Keep robber on unoccupied tiles. Discard other cargo first to preserve
  // the four-card order; after a discard (>9 cards) at least five remain.
  let delivered=false;
  for(let i=0;i<180&&!delivered;i++){
    const v=table.view;
    const actor=v.turnPhase==='discard'?table.botAt(v.discardingPlayers[0].playerIndex):table.botAt(v.currentPlayerIndex);
    expect(await waitFor(()=>actor.client.state?.turnNumber===v.turnNumber&&actor.client.state?.turnPhase===v.turnPhase&&actor.client.state.currentPlayerIndex===v.currentPlayerIndex)).toBeTruthy();
    const bv=actor.client.state;
    let result;
    if(v.turnPhase==='roll')result=await table.act(actor,'rollDice');
    else if(v.turnPhase==='discard'){
      const count=v.discardingPlayers.find(d=>d.playerIndex===bv.myIndex).cardsToDiscard;
      let left=count;const resources={};
      const hand=bv.players[bv.myIndex].resources;
      for(const r of GL.RESOURCE_KEYS){const available=actor.playerId===buyer.playerId?Math.max(0,hand[r]-(cost[r]??0)):hand[r];const take=Math.min(left,available);if(take)resources[r]=take;left-=take;}
      expect(left).toBe(0);result=await table.act(actor,'discardCards',{resources});
    }else if(v.turnPhase==='robber'){
      const hexKey=Object.keys(v.hexes).find(k=>k!==v.robber&&!bv.robberBlocked.includes(k)&&GL.getPlayersOnHex(v,k,null).length===0);
      expect(hexKey).toBeTruthy();result=await table.act(actor,'moveRobber',{hexKey});
    }else if(v.turnPhase==='main'){
      if(actor.playerId===buyer.playerId&&GL.canFulfillContract(bv,buyer.playerId,offer.id).valid){
        const before=bv.players[bv.myIndex].resources,score=bv.players[bv.myIndex].victoryPoints;
        result=await table.act(actor,'fulfillContract',{contractId:offer.id});
        expect(result.ok).toBe(true);expect(result.result.count).toBe(1);
        await expect.poll(()=>table.view.dynasties.completed.length).toBe(1);
        expect(await waitFor(()=>actor.client.state?.dynasties.completed.length===1)).toBeTruthy();
        expect(actor.client.state.players[bv.myIndex].victoryPoints).toBe(score+1);
        for(const r of GL.RESOURCE_KEYS)expect(actor.client.state.players[bv.myIndex].resources[r]).toBe(before[r]-(cost[r]??0));
        expect(table.view.dynasties.offers).toHaveLength(3);
        expect(table.view.dynasties.offers.some(o=>o.id===offer.id)).toBe(false);
        const duplicate=await actor.client.call('fulfillContract',{contractId:offer.id});expect(duplicate.ok).toBe(false);
        delivered=true;
      }else result=await table.act(actor,'endTurn');
    }else throw Error(v.turnPhase);
    expect(result.ok).toBe(true);
  }
  expect(delivered).toBe(true);
  const viewer=new BotClient(table.url,'Viewer');
  try{
    await viewer.ready;const joined=await viewer.call('joinAsSpectator',{playerName:'Viewer',modeVersion:1,moduleVersion:3});
    expect(joined.ok).toBe(true);expect(joined.result.gameState.dynasties.completed[0].playerId).toBe(buyer.playerId);
    expect(joined.result.gameState.dynasties.nextId).toBeUndefined();
    expect((await viewer.call('fulfillContract',{contractId:1})).ok).toBe(false);
  }finally{viewer.close()}
});
