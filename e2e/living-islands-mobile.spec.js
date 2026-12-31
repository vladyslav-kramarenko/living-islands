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
  const smallPort=svg.locator('[data-port-size=small]').first();
  const largePort=svg.locator('[data-port-size=large]').first();
  await expect(smallPort.locator('[data-dock-walkway]')).toHaveCount(2);
  await expect(largePort.locator('[data-dock-walkway]')).toHaveCount(3);
  await expect(largePort.locator('[data-dock-walkway=shore]')).toHaveCount(2);
  await expect(svg.locator('[data-port-boat]')).toHaveCount(0);
  await expect(svg.locator('[data-port-voyage]')).toHaveCount(0);
  // Server event drives the exact harbor, never an idle timer.
  app.sockets[0].send(JSON.stringify({type:'portTrade',portIndex:0,playerId:session.playerId}));
  await expect(svg.locator('[data-port]').first().locator('[data-port-voyage]')).toHaveCount(1);
  await expect(svg.locator('[data-port-voyage]')).toHaveCount(1);
  await expect(smallPort.locator('[data-port-building=mini-fort] [data-port-sign="2:1"]')).toHaveCount(1);
  await expect(largePort.locator('[data-port-building=fort] [data-port-sign="3:1"]')).toHaveCount(1);
  await expect(smallPort.locator('[data-port-tower]')).toHaveCount(2);
  await expect(largePort.locator('[data-port-tower]')).toHaveCount(3);
  await expect(svg.locator('[data-hex]')).toHaveCount(19);
  await expect(svg.locator('[data-ocean=layered]')).toHaveCount(1);
  await expect(svg.locator('[data-coastline=shallows]')).toHaveCount(1);
  await expect(svg.locator('[data-water-ripples]')).toHaveCount(2);
  await expect(svg.locator('[data-water-foam=coastal] path').first()).toHaveAttribute('d', /M.+Q/);
  const waterMotion=svg.locator('.li-ocean-foam');
  await expect(svg.locator('[data-field-bale]').first()).toBeAttached();
  await expect(svg.locator('[data-pasture-sheep]').first()).toBeAttached();
  const robber=svg.locator('[data-robber=outlaw]');
  await expect(robber).toHaveCount(1);
  await expect(robber).toHaveAttribute('data-robber-hex',table.view.robber);
  expect(await robber.evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('none');
  // The settings overlay must receive hits above the scrolling player row.
  const settings=page.getByRole('button',{name:'Settings',exact:true});
  await settings.tap();
  await expect(settings).toHaveAttribute('aria-expanded','true');
  const dropdown=page.locator('[data-settings-dropdown]');
  await expect(dropdown).toBeVisible();
  expect(await dropdown.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const cards=[...document.querySelectorAll('.islands-player-card')];
    const overlap=cards.map(card=>{
      const r=card.getBoundingClientRect();
      return {left:Math.max(r.left,rect.left),right:Math.min(r.right,rect.right),top:Math.max(r.top,rect.top),bottom:Math.min(r.bottom,rect.bottom)};
    }).find(r=>r.right-r.left>2 && r.bottom-r.top>2);
    const x=overlap?(overlap.left+overlap.right)/2:(rect.left+rect.right)/2;
    const y=overlap?(overlap.top+overlap.bottom)/2:(rect.top+rect.bottom)/2;
    return el.contains(document.elementFromPoint(x,y));
  })).toBe(true);
  await settings.tap();
  await expect(dropdown).toHaveCount(0);
  const original=await svg.getAttribute('viewBox');
  await page.getByRole('button',{name:'Zoom in',exact:true}).tap();
  await expect(page.getByRole('button',{name:'Fit board'})).toHaveText('140%');
  expect(await svg.getAttribute('viewBox')).not.toBe(original);
  const animation=svg.locator('.li-sway').first();
  await expect(animation).toBeAttached();
  expect(await animation.evaluate(el=>getComputedStyle(el).animationName)).toBe('li-sway');
  await page.getByRole('button',{name:'Toggle terrain animation'}).tap();
  expect(await animation.evaluate(el=>getComputedStyle(el).animationPlayState)).toBe('paused');
  expect(await waterMotion.evaluate(el=>getComputedStyle(el).animationPlayState)).toBe('paused');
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
  await page.getByRole('button',{name:'Game log',exact:true}).tap();
  await expect(page.getByRole('dialog',{name:'Game log'})).toBeVisible();
  await page.getByRole('dialog',{name:'Game log'}).getByRole('button',{name:'Close'}).tap();
  await expect(page.getByRole('dialog',{name:'Game log'})).toHaveCount(0);
  const turn=await page.locator('.islands-turn-pane').boundingBox();
  const resources=await page.locator('.game-resource-hud').boundingBox();
  expect(turn.y+turn.height).toBeLessThanOrEqual(resources.y);
  await page.screenshot({path:test.info().outputPath('living-islands-mobile.png')});
  // Desktop-site mode on a tall phone and a true desktop both devote the
  // full width to the island, rather than wasting a third on a sidebar.
  await page.setViewportSize({width:980,height:1500});
  await expect.poll(async()=> (await page.locator('.island-map').boundingBox()).width).toBeGreaterThan(950);
  await page.setViewportSize({width:1440,height:900});
  await expect.poll(async()=> (await page.locator('.island-map').boundingBox()).width).toBeGreaterThan(1400);
  await page.screenshot({path:test.info().outputPath('living-islands-desktop.png')});
  await page.getByRole('button',{name:'Move panels to side'}).click();
  await expect(page.locator('.islands-shell')).toHaveAttribute('data-panel-layout','side');
  const sideMap=await page.locator('.island-map').boundingBox();
  const sidePanel=await page.locator('.islands-turn-pane').boundingBox();
  expect(sideMap.x+sideMap.width).toBeLessThanOrEqual(sidePanel.x);
  await page.getByRole('button',{name:'Move panels to bottom'}).click();
  await expect.poll(async()=> (await page.locator('.island-map').boundingBox()).width).toBeGreaterThan(1400);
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
  await table.runBotsUntilUi({timeoutMs:15000});
  await expect(page.getByText(/Tap a vertex/)).toBeVisible();
  const {tapVertex,tapEdge}=await import('../playtest/ui/lib/board.js');
  const {canPlaceSettlement,canPlaceRoad}=await import('../shared/gameLogic.js');
  const vKey=Object.keys(table.view.vertices).find(k=>canPlaceSettlement(table.view,session.playerId,k,true).valid);
  const eKey=Object.keys(table.view.edges).find(k=>canPlaceRoad({...table.view,setupTurn:{settlement:vKey}},session.playerId,k).valid);
  await tapVertex(page,vKey);
  const house=page.locator('[data-placement-preview=settlement]');
  await expect(house).toHaveAttribute('data-selected-key',vKey);
  await expect(house).toHaveAttribute('opacity','1');
  await expect(house.locator('[data-cottage=hex-house]')).toHaveCount(1);
  await expect(house.locator('[data-building-foundation=hex]')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Confirm',exact:true})).toBeDisabled();
  // Touch selection is deterministic: one real tap, one state change. A
  // synthetic compatibility click must not toggle the selection a second time.
  await tapVertex(page,vKey);
  await expect(house).toHaveCount(0);
  await tapVertex(page,vKey);
  await expect(house).toHaveAttribute('data-selected-key',vKey);
  await tapEdge(page,eKey);
  const road=page.locator('[data-placement-preview=road]');
  await expect(road).toHaveAttribute('data-selected-key',eKey);
  await expect(road).toHaveAttribute('opacity','1');
  await expect(page.locator('[data-selection-badge]')).toHaveCount(2);
  await expect(page.locator('[data-selected-piece]')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Confirm',exact:true})).toBeEnabled();
  await page.screenshot({path:test.info().outputPath('living-islands-selected-preview.png')});
  await page.getByRole('button',{name:'Reset',exact:true}).tap();
  await expect(page.locator('[data-placement-preview]')).toHaveCount(0);
  await app.playSetup(table);
  await expect(page.locator('svg.island-map-svg [data-building=settlement]:not([data-ghost])')).toHaveCount(6);
  await expect(page.locator('svg.island-map-svg [data-road=built]')).toHaveCount(6);
  const networks=page.locator('svg.island-map-svg [data-road-network]');
  await expect(networks).toHaveCount(3);
  for(const network of await networks.all()){
    const d=await network.locator('path').first().getAttribute('d');
    expect(d.match(/M/g)).toHaveLength(2);
  }
  await expect(page.locator('svg.island-map-svg [data-road=built]').first().locator('rect')).not.toHaveCount(0);
  await page.screenshot({path:test.info().outputPath('living-islands-stone-roads.png')});
  const {getVertexAdjacentHexes}=await import('../shared/gameLogic.js');
  const [vertex,building]=Object.entries(table.view.vertices).find(([k,v])=>v.building&&getVertexAdjacentHexes(table.view,k).some(h=>h.resource&&`${h.q},${h.r}`!==table.view.robber));
  const h=getVertexAdjacentHexes(table.view,vertex).find(h=>h.resource&&`${h.q},${h.r}`!==table.view.robber);
  const first=Math.max(1,h.number-6);
  // Production source is public, and the actual payout controls the bundle.
  app.sockets[0].send(JSON.stringify({type:'diceRolled',roll:{die1:first,die2:h.number-first,total:h.number},playerId:session.playerId}));
  app.sockets[0].send(JSON.stringify({type:'resourcesDistributed',fromRoll:h.number,allGains:[{playerIndex:building.owner,gains:{[h.resource]:1}}]}));
  await expect(page.locator('[data-roll-cinematic]')).toHaveAttribute('data-roll-cinematic',String(h.number));
  await expect(page.locator('[data-harvest-hex]').first()).toBeAttached();
  await expect(page.locator(`[data-resource-flight="${h.resource}"]`)).toHaveCount(1);
  await expect(page.locator('[data-resource-flight]').first()).toHaveAttribute('data-resource-amount','1');
  await expect(page.locator('[data-roll-cinematic]')).toHaveCount(0,{timeout:4000});
});
