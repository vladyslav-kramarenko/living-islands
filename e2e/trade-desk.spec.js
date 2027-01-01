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
  await expect(market.locator('.trade-resource-grid')).toHaveCount(2);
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
  await expect(offer.locator('.trade-resource-grid')).toHaveCount(2);
  await offer.getByRole('button',{name:'Вы отдаёте: Добавить Кирпич'}).tap();
  await expect(offer.locator('.trade-give .trade-builder-tile').first().locator('.trade-qty')).toHaveText('2');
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
