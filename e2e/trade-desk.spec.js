import {test,expect,waitFor} from './fixtures.js';
import {BUILDING_COSTS} from '../shared/gameLogic.js';

test('compact mobile offer, visual cost reference and fullscreen',async({page,app,tableFor,browserName})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(2);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup',10000)).toBeTruthy();
  await expect(page.locator('.island-map')).toBeVisible();
  await page.setViewportSize({width:360,height:740});

  const fullscreen=page.getByRole('button',{name:'Enter fullscreen'});
  if(browserName==='chromium'&&await fullscreen.count()){
    await fullscreen.tap();
    await expect(page.getByRole('button',{name:'Exit fullscreen'})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Exit fullscreen'}).tap();
    await expect(fullscreen).toHaveAttribute('aria-pressed','false');
  }
  await page.getByRole('button',{name:'Building costs',exact:true}).tap();
  const reference=page.getByRole('dialog',{name:'Building costs'});
  await expect(reference).toBeVisible();
  for(const [kind,cost] of Object.entries(BUILDING_COSTS)){
    const row=reference.locator('[data-cost='+kind+']');
    for(const [resource,amount] of Object.entries(cost)){
      await expect(row.locator('[data-resource='+resource+']')).toHaveCount(amount);
    }
  }
  await reference.getByRole('button',{name:'Close'}).tap();
  await page.getByRole('button',{name:'Trade',exact:true}).tap();
  const market=page.getByRole('dialog',{name:'Marketplace'});
  await market.getByRole('tab',{name:'With Players'}).tap();
  await expect(market.locator('.trade-matrix-row')).toHaveCount(5);
  await expect(market.getByRole('button',{name:'Offer to everyone'})).toBeDisabled();
  await market.getByRole('button',{name:'Close'}).tap();

  // Deterministic UI fixture: inject a recipient-visible snapshot into the
  // real browser's game socket, without mutating live server state. This
  // spec tests the UI, not server-side trade settlement.
  const state=structuredClone(table.view),myIndex=table.uiIndex;
  const from=state.players.findIndex(p=>p.id!==session.playerId);
  state.myIndex=myIndex;
  state.players[myIndex].resources={brick:3,lumber:0,wool:1,grain:0,ore:0};
  const show=(id,request)=>app.sockets[0].send(JSON.stringify({type:'gameState',state:{...state,tradeOffer:{id,from,offer:{ore:1},request,responses:{},counters:{}}}}));
  await page.getByRole('button',{name:'Settings',exact:true}).tap();
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await page.locator('[data-settings-menu] > button').tap();
  show('layout-offer',{brick:1});
  const offer=page.locator('.trade-incoming');
  await expect(offer).toBeVisible();
  const box=await offer.boundingBox();
  expect(box.height).toBeLessThan(250);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x+box.width).toBeLessThanOrEqual(360);
  await expect(offer.locator('.trade-give [data-resource=brick]')).toHaveText('−1');
  await expect(offer.locator('.trade-get [data-resource=ore]')).toHaveText('+1');
  await expect(offer.getByRole('button',{name:'Принять',exact:true})).toBeEnabled();
  await expect(offer.locator('.trade-actions button')).toHaveCount(3);
  const actionBoxes=await offer.locator('.trade-actions button').evaluateAll(bs=>bs.map(b=>b.getBoundingClientRect().top));
  expect(Math.max(...actionBoxes)-Math.min(...actionBoxes)).toBeLessThan(2);
  await offer.getByRole('button',{name:'Свернуть обмен'}).tap();
  await expect(offer).toHaveCount(0);
  await page.locator('.trade-minimized').tap();
  await offer.getByRole('button',{name:'Встречное',exact:true}).tap();
  await expect(offer.locator('.trade-matrix-row')).toHaveCount(5);
  await offer.getByRole('button',{name:'Вы отдаёте: Добавить Кирпич'}).tap();
  await expect(offer.locator('.trade-give.trade-stepper[data-resource=brick] .trade-stepper-count')).toHaveText('2');
  await offer.getByRole('button',{name:'Отмена',exact:true}).tap();
  show('inadequate-offer',{brick:4});
  await expect(offer.getByRole('button',{name:'Принять',exact:true})).toBeDisabled();
  await expect(offer.getByText(/Не хватает/)).toBeVisible();
});

test('private trade receipt confirms settlement and closes the initiator market',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(2);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup',10000)).toBeTruthy();
  await expect(page.locator('.island-map')).toBeVisible();
  await page.setViewportSize({width:360,height:740});
  const state=structuredClone(table.view),myIndex=table.uiIndex;
  state.myIndex=myIndex;
  const other=state.players.find(p=>p.id!==session.playerId);
  const send=message=>app.sockets[0].send(JSON.stringify(message));
  const offer={id:'receipt-trade',from:myIndex,offer:{brick:1},request:{ore:2},responses:{},counters:{}};
  send({type:'gameState',state:{...state,tradeOffer:offer}});
  await page.getByRole('button',{name:'Trade',exact:true}).tap();
  const market=page.getByRole('dialog',{name:'Marketplace'});
  await expect(market).toBeVisible();
  // A disappearing offer alone does not indicate a successful settlement.
  send({type:'gameState',state:{...state,tradeOffer:null}});
  await expect(market).toBeVisible();
  await expect(page.locator('.trade-receipt')).toHaveCount(0);
  send({type:'tradeReceipt',tradeId:offer.id,role:'proposer',status:'declined'});
  await expect(page.locator('.trade-receipt')).toHaveText(/Offer declined/);
  await expect(market).toBeVisible();
  await page.locator('.trade-receipt').getByRole('button',{name:'Close'}).tap();
  send({type:'gameState',state:{...state,tradeOffer:{...offer,id:'completed-trade'}}});
  send({type:'gameState',state:{...state,tradeOffer:null}});
  send({type:'tradeReceipt',tradeId:'completed-trade',role:'proposer',status:'completed',counterparty:other.name,give:{brick:1},receive:{ore:2}});
  await expect(market).toHaveCount(0);
  const receipt=page.locator('.trade-receipt');
  await expect(receipt).toContainText('Trade completed');
  await expect(receipt).toContainText(other.name);
  await expect(receipt.locator('.trade-give [data-resource=brick]')).toHaveText('−1');
  await expect(receipt.locator('.trade-get [data-resource=ore]')).toHaveText('+2');
  const bounds=await receipt.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x+bounds.width).toBeLessThanOrEqual(360);
  await receipt.getByRole('button',{name:'Close'}).tap();
  await expect(receipt).toHaveCount(0);
});

test('bank market fits one screen before and after selecting resources',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(2);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup',10000)).toBeTruthy();
  await table.runBotsUntilUi({timeoutMs:15000,whilePhase:'setup'});
  await expect(page.locator('.island-map')).toBeVisible();
  await page.getByRole('button',{name:'Settings',exact:true}).tap();
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await page.locator('[data-settings-menu] > button').tap();

  // Deterministic affordable bank choices using a recipient-visible snapshot.
  // Gameplay and the real bank RPC are covered separately by logic tests.
  const state=structuredClone(table.view),myIndex=table.uiIndex;
  state.myIndex=myIndex;
  state.currentPlayerIndex=myIndex;
  state.phase='playing';
  state.turnPhase='main';
  state.hasRolledThisTurn=true;
  state.tradeOffer=null;
  state.tradeRatios={brick:4,lumber:4,wool:4,grain:4,ore:3};
  state.players[myIndex].resources={brick:0,lumber:1,wool:2,grain:1,ore:6};
  state.bank={brick:20,lumber:21,wool:22,grain:0,ore:16};
  app.sockets[0].send(JSON.stringify({type:'gameState',state}));
  await page.setViewportSize({width:320,height:568});
  await page.locator('.game-bottom-nav').getByRole('button',{name:'Обмен',exact:true}).tap();
  const market=page.locator('.trade-market[data-market-mode=bank]');
  const submit=market.getByRole('button',{name:'Обменять',exact:true});
  const give=resource=>market.locator('.trade-give .trade-bank-tile[data-resource='+resource+']');
  const get=resource=>market.locator('.trade-get .trade-bank-tile[data-resource='+resource+']');
  const fits=()=>market.evaluate(el=>{
    const body=el.querySelector('.trade-bank-content'),footer=el.querySelector('.trade-bank-footer');
    const b=body.getBoundingClientRect(),f=footer.getBoundingClientRect(),panel=el.getBoundingClientRect();
    return body.scrollHeight<=body.clientHeight+1&&body.scrollTop===0&&
      [...body.querySelectorAll('.trade-bank-tile')].every(tile=>{
        const r=tile.getBoundingClientRect();
        return r.top>=b.top-1&&r.bottom<=b.bottom+1&&r.width>=44&&r.height>=44;
      })&&f.top>=b.bottom-1&&f.bottom<=panel.bottom+1&&panel.bottom<=window.innerHeight+1&&panel.top>=-1;
  });
  await expect(submit).toBeDisabled();
  await expect.poll(fits).toBe(true);
  await expect(give('lumber')).toBeDisabled();
  await expect(get('grain')).toBeDisabled();
  await give('ore').tap();
  await expect(give('ore')).toHaveAttribute('aria-pressed','true');
  await expect(get('ore')).toBeDisabled();
  await get('brick').tap();
  await expect(submit).toBeEnabled();
  await expect(submit.locator('[data-direction=give]')).toHaveText('−3');
  await expect(submit.locator('[data-direction=receive]')).toHaveText('+1');
  await expect(market.locator('.trade-exchange')).toHaveCount(0);
  await expect.poll(fits).toBe(true);
  for(const size of [{width:360,height:620},{width:393,height:740},{width:740,height:360}]){
    await page.setViewportSize(size);
    await expect.poll(fits).toBe(true);
    await expect(submit).toBeEnabled();
  }
  await get('brick').tap();
  await expect(submit).toBeDisabled();
  await expect.poll(fits).toBe(true);
});

test('player market composition fits mobile without scrolling and preserves draft in preferences',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(2);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup',10000)).toBeTruthy();
  await expect(page.locator('.island-map')).toBeVisible();
  const state=structuredClone(table.view),myIndex=table.uiIndex;
  state.myIndex=myIndex;state.currentPlayerIndex=myIndex;state.phase='playing';state.turnPhase='main';state.hasRolledThisTurn=true;state.tradeOffer=null;
  state.players[myIndex].resources={brick:3,lumber:0,wool:1,grain:1,ore:2};
  app.sockets[0].send(JSON.stringify({type:'gameState',state}));
  await page.setViewportSize({width:320,height:568});
  await page.getByRole('button',{name:'Trade',exact:true}).tap();
  const market=page.getByRole('dialog',{name:'Marketplace'});
  await market.getByRole('tab',{name:'With Players'}).tap();
  const give=r=>market.locator('.trade-give.trade-stepper[data-resource='+r+']');
  const want=r=>market.locator('.trade-get.trade-stepper[data-resource='+r+']');
  const add=s=>s.locator('.trade-stepper-add'),remove=s=>s.locator('.trade-stepper-remove');
  const submit=market.getByRole('button',{name:'Offer to everyone'});
  const fits=()=>market.evaluate(el=>{
    const body=el.querySelector('.trade-player-content'),footer=el.querySelector('.trade-player-footer');
    const b=body.getBoundingClientRect(),f=footer.getBoundingClientRect(),panel=el.getBoundingClientRect();
    return body.scrollHeight<=body.clientHeight+1&&body.scrollTop===0&&
      [...el.querySelectorAll('.trade-stepper button')].every(btn=>{
        const r=btn.getBoundingClientRect();
        return r.top>=b.top-1&&r.bottom<=b.bottom+1&&r.width>=40&&r.height>=44;
      })&&f.top>=b.bottom-1&&f.bottom<=panel.bottom+1&&panel.bottom<=window.innerHeight+1&&panel.top>=-1&&panel.x>=0&&panel.right<=window.innerWidth+1;
  });
  await expect(submit).toBeDisabled();
  await expect.poll(fits).toBe(true);
  await expect(add(give('lumber'))).toBeDisabled();
  await add(give('brick')).tap();
  await add(give('brick')).tap();
  await expect(give('brick').locator('output')).toHaveText('2');
  await expect(add(want('brick'))).toBeDisabled();
  await add(want('ore')).tap();
  await expect(submit).toBeEnabled();
  await remove(give('brick')).tap();
  await expect(give('brick').locator('output')).toHaveText('1');
  await market.locator('.trade-timeout select').selectOption('30');
  await market.getByRole('button',{name:'Incoming trade preferences'}).tap();
  await expect(market.getByRole('heading',{name:'Incoming trade preferences'})).toBeVisible();
  await market.getByRole('button',{name:'Back to trade'}).tap();
  await expect(give('brick').locator('output')).toHaveText('1');
  await expect(want('ore').locator('output')).toHaveText('1');
  await expect(market.locator('.trade-timeout select')).toHaveValue('30');
  for(const size of [{width:320,height:568},{width:360,height:620},{width:393,height:740},{width:740,height:360}]){
    await page.setViewportSize(size);
    await expect.poll(fits).toBe(true);
    await expect(submit).toBeEnabled();
  }
  await remove(want('ore')).tap();
  await expect(submit).toBeDisabled();
  await expect.poll(fits).toBe(true);
  await market.getByRole('button',{name:'Close'}).tap();
  await page.getByRole('button',{name:'Settings',exact:true}).tap();
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await page.locator('[data-settings-menu] > button').tap();
  await page.setViewportSize({width:320,height:568});
  await page.locator('.game-bottom-nav').getByRole('button',{name:'Обмен',exact:true}).tap();
  await page.locator('.trade-market').getByRole('tab',{name:/игроками/i}).tap();
  await expect.poll(()=>page.locator('.trade-market').evaluate(el=>{
    const body=el.querySelector('.trade-player-content');
    return body.scrollHeight<=body.clientHeight+1&&body.scrollTop===0;
  })).toBe(true);
});
