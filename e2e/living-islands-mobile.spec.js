import { test, expect, waitFor } from './fixtures.js';

test('map zoom, living tiles and language switching work on a phone', async ({page,app,tableFor,browserName}) => {
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(2);
  await app.tapStart();
  await waitFor(()=>table.view?.phase==='setup');
  const svg=page.locator('svg.island-map-svg');
  await expect(svg).toBeVisible();
  await expect(page.locator('.islands-player-card[data-active-turn=true]')).toHaveCount(1);
  await expect(page.locator('.islands-player-turn')).toHaveCount(1);
  await expect(page.locator('.islands-resource[data-resource]')).toHaveCount(5);
  await expect(page.locator('.islands-resource-label')).toHaveCount(0);
  await expect(svg.locator('[data-port]')).toHaveCount(9);
  await expect(svg.locator('[data-hex]')).toHaveCount(19);
  const original=await svg.getAttribute('viewBox');
  await page.getByRole('button',{name:'Zoom in',exact:true}).tap();
  await expect(page.getByRole('button',{name:'Fit board'})).toHaveText('140%');
  expect(await svg.getAttribute('viewBox')).not.toBe(original);
  const animation=svg.locator('.li-sway').first();
  await expect(animation).toBeAttached();
  expect(await animation.evaluate(el=>getComputedStyle(el).animationName)).toBe('li-sway');
  await page.getByRole('button',{name:'Toggle terrain animation'}).tap();
  expect(await animation.evaluate(el=>getComputedStyle(el).animationPlayState)).toBe('paused');
  await page.getByRole('button',{name:'Toggle terrain animation'}).tap();
  if(browserName==='chromium'){
    const box=await svg.boundingBox(), x=box.x+box.width/2,y=box.y+box.height/2;
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-35,y,id:0},{x:x+35,y,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-65,y,id:0},{x:x+65,y,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    expect(await page.getByRole('button',{name:'Fit board'}).textContent()).not.toBe('140%');
    await cdp.detach();
  }
  await page.getByRole('button',{name:'Fit board'}).tap();
  await expect(page.getByRole('button',{name:'Fit board'})).toHaveText('100%');
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  expect(await page.getByRole('combobox',{name:'Язык'}).evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('none');
  await expect(page.getByRole('button',{name:'Обмен',exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Язык'}).selectOption('uk');
  await expect(page.getByRole('button',{name:'Обмін',exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Мова'}).selectOption('en');
  await expect(page.getByRole('button',{name:'Trade',exact:true})).toBeVisible();
  const turn=await page.locator('.islands-turn-pane').boundingBox();
  const resources=await page.locator('.game-resource-hud').boundingBox();
  expect(turn.y+turn.height).toBeLessThanOrEqual(resources.y);
  await page.screenshot({path:test.info().outputPath('living-islands-mobile.png')});
});

test('large map selection is sent to the server and renders 30 tiles', async ({page,app,tableFor})=>{
  const session=await app.createGame({extended:true});
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await expect(page.getByText('Large map',{exact:true})).toBeVisible();
  await table.addBots(2);
  await app.tapStart();
  await waitFor(()=>table.view?.phase==='setup');
  await expect(page.locator('svg.island-map-svg [data-hex]')).toHaveCount(30);
  expect(table.view.isExtended).toBe(true);
  await app.playSetup(table);
  await expect(page.locator('svg.island-map-svg [data-building=settlement]:not([data-ghost])')).toHaveCount(6);
  await expect(page.locator('svg.island-map-svg [data-road=built]')).toHaveCount(6);
  await expect(page.locator('svg.island-map-svg [data-road=built]').first().locator('rect')).not.toHaveCount(0);
  await page.screenshot({path:test.info().outputPath('living-islands-stone-roads.png')});
});
