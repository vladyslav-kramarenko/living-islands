import { test, expect, waitFor } from './fixtures.js';

test('map zoom, living tiles and language switching work on a phone', async ({page,app,tableFor,browserName}) => {
  await page.addInitScript(()=>localStorage.setItem('islands-art-style-v1','illustrated'));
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
  const zoom=page.getByRole('button',{name:'Zoom controls'});
  await expect(zoom).toHaveText('');
  await expect(page.getByRole('button',{name:'Fit board'})).toBeHidden();
  await zoom.tap();
  await expect(page.getByRole('button',{name:'Fit board'})).toHaveText('100%');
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
    await expect(page.locator('[data-zoom-feedback]')).toHaveText(/^\d+%$/);
    await expect(page.locator('[data-zoom-feedback]')).not.toHaveText('140%');
    await expect(zoom).toHaveText('');
    await cdp.detach();
  }
  if(await zoom.isVisible()&&!(await page.getByRole('button',{name:'Fit board'}).isVisible()))await zoom.tap();
  await page.getByRole('button',{name:'Fit board'}).tap();
  await expect(zoom).toHaveText('');
  await expect(page.locator('[data-zoom-feedback]')).toHaveText('100%');
  await expect(page.locator('[data-zoom-feedback]')).toHaveCount(0,{timeout:3500});
  await expect(page.getByRole('button',{name:'Zoom in'})).toBeHidden();
  await settings.tap();
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  expect(await page.getByRole('combobox',{name:'Язык'}).evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('none');
  await expect(page.getByRole('button',{name:'Обмен',exact:true})).toBeVisible();
  app.sockets[0].send(JSON.stringify({type:'stealResult',variant:'stolen',resource:'brick',otherPlayer:'Яся'}));
  const loss=page.locator('[data-steal-result=stolen]');
  await expect(loss).toHaveText('Яся забирает у вас−1');
  await expect(loss.locator('[data-resource=brick] svg')).toHaveCount(1);
  await expect(loss.getByRole('img',{name:'−1 Кирпич'})).toBeVisible();
  await loss.tap();
  // The popup tap is outside Settings and intentionally closes its menu.
  const languageMenuTrigger=page.locator('[data-settings-menu] .settings-trigger');
  await expect(languageMenuTrigger).toHaveAttribute('aria-expanded','false');
  await languageMenuTrigger.tap();
  await expect(page.getByRole('combobox',{name:'Язык'}).locator('option[value="uk"]')).toHaveText('UA');
  await page.getByRole('combobox',{name:'Язык'}).selectOption('uk');
  await expect(page.locator('html')).toHaveAttribute('lang','uk');
  await expect(page.getByRole('button',{name:'Обмін',exact:true})).toBeVisible();
  app.sockets[0].send(JSON.stringify({type:'stealResult',variant:'stole',resource:'ore',otherPlayer:'Яся'}));
  const gain=page.locator('[data-steal-result=stole]');
  await expect(gain).toHaveText('Ви забираєте у гравця «Яся»+1');
  await expect(gain.locator('[data-resource=ore] svg')).toHaveCount(1);
  await gain.tap();
  await expect(languageMenuTrigger).toHaveAttribute('aria-expanded','false');
  await languageMenuTrigger.tap();
  await page.getByRole('combobox',{name:'Мова'}).selectOption('en');
  await settings.tap();
  await expect(page.getByRole('button',{name:'Trade',exact:true})).toBeVisible();
  app.sockets[0].send(JSON.stringify({type:'stealResult',variant:'stolen',resource:'wool',otherPlayer:'Yasya'}));
  await expect(loss).toHaveText('Yasya stole from you−1');
  await expect(loss.locator('[data-resource=wool] svg')).toHaveCount(1);
  await loss.tap();
  await page.getByRole('button',{name:'Game log',exact:true}).tap();
  await expect(page.getByRole('dialog',{name:'Game log'})).toBeVisible();
  await page.getByRole('dialog',{name:'Game log'}).getByRole('button',{name:'Close'}).tap();
  await expect(page.getByRole('dialog',{name:'Game log'})).toHaveCount(0);
  const turn=await page.locator('.islands-turn-pane').boundingBox();
  const resources=await page.locator('.game-resource-hud').boundingBox();
  if(turn)expect(turn.y+turn.height).toBeLessThanOrEqual(resources.y);
  await page.screenshot({path:test.info().outputPath('living-islands-mobile.png')});
  // Desktop-site mode on a tall phone and a true desktop both devote the
  // full width to the island, rather than wasting a third on a sidebar.
  await page.setViewportSize({width:980,height:1500});
  await expect.poll(async()=> (await page.locator('.island-map').boundingBox()).width).toBeGreaterThan(950);
  await page.setViewportSize({width:1440,height:900});
  await expect.poll(async()=> (await page.locator('.island-map').boundingBox()).width).toBeGreaterThan(1400);
  await page.screenshot({path:test.info().outputPath('living-islands-desktop.png')});
  await settings.click();
  await page.getByRole('button',{name:'Controls on right'}).click();
  await expect(page.locator('.islands-shell')).toHaveAttribute('data-panel-layout','right');
  const sideMap=await page.locator('.island-map').boundingBox();
  const sidePanel=await page.locator('.game-bottom-nav').boundingBox();
  expect(sideMap.x+sideMap.width).toBeLessThanOrEqual(sidePanel.x+1);
  await settings.click();
  await page.getByRole('button',{name:'Controls at bottom'}).click();
  await expect.poll(async()=> (await page.locator('.island-map').boundingBox()).width).toBeGreaterThan(1400);
  // No clipped header/controls on a narrow phone, including setup actions.
  await page.setViewportSize({width:320,height:580});
  await expect(page.locator('.islands-water-background')).toBeAttached();
  await expect(page.locator('.islands-title')).toHaveCount(0);
  await expect(page.getByText('THE ISLAND',{exact:true})).toHaveCount(0);
  expect(await page.locator('.islands-header-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const bounds=await settings.boundingBox();
  expect(bounds.x+bounds.width).toBeLessThanOrEqual(320);
  const hud=await page.locator('.game-resource-hud').boundingBox();
  const nav=await page.locator('.game-bottom-nav').boundingBox();
  expect(hud.y+hud.height).toBeLessThanOrEqual(nav.y+1);
  expect(nav.y+nav.height).toBeLessThanOrEqual(580);
  await page.screenshot({path:test.info().outputPath('living-islands-320-ocean-hud.png')});
});


// Real six-seat room supplies the board/players. Snapshot variants then
// exercise every supported roster size, worst-case names and two awards
// without mutating the server or spending five complete setup sequences.
test('every seat stays visible from 2 to 6 players on a narrow phone',async({page,app,tableFor})=>{
  const session=await app.createGame({extended:true});
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(5);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup'&&table.view?.players.length===6,15000)).toBeTruthy();
  const roster=page.locator('.islands-players');
  await expect(roster.locator('.islands-player-card')).toHaveCount(6);
  const source=structuredClone(table.view);
  const local=source.players.find(p=>p.id===session.playerId);
  const seats=[local,...source.players.filter(p=>p.id!==session.playerId)].map((p,i)=>({
    ...p,name:i===0?'Very long local name':'Very long player name '+i,victoryPoints:10+i,
    hasLongestRoad:i===0,hasLargestArmy:i===0,connected:i%2===0,
  }));
  for(const width of [320,360,390]){
    await page.setViewportSize({width,height:650});
    for(const count of [2,3,4,5,6]){
      app.sockets[0].send(JSON.stringify({type:'gameState',state:{
        ...source,myIndex:0,players:seats.slice(0,count),currentPlayerIndex:count-1,
      }}));
      await expect(roster.locator('.islands-player-card')).toHaveCount(count);
      await expect(roster.locator('[data-active-turn=true]')).toHaveAttribute('data-player',seats[count-1].name);
      const fit=await roster.evaluate(el=>{
        const outer=el.getBoundingClientRect(), slack=1;
        const inside=(r,b)=>r.left>=b.left-slack&&r.right<=b.right+slack&&r.top>=b.top-slack&&r.bottom<=b.bottom+slack;
        const cards=[...el.querySelectorAll('.islands-player-card')];
        return {
          noScroll:el.scrollWidth<=el.clientWidth+slack&&el.scrollLeft===0,
          allInside:cards.every(c=>{
            const rect=c.getBoundingClientRect();
            const avatar=c.querySelector('.islands-player-avatar>span').getBoundingClientRect();
            const score=c.querySelector('.islands-player-score').getBoundingClientRect();
            const name=c.querySelector('.islands-player-name').getBoundingClientRect();
            return inside(rect,outer)&&inside(avatar,rect)&&inside(score,rect)&&inside(name,rect)&&avatar.right<=score.left+slack&&name.width>0;
          }),
          sameRow:cards.every(c=>Math.abs(c.getBoundingClientRect().top-cards[0].getBoundingClientRect().top)<slack),
        };
      });
      expect(fit,`width ${width}, ${count} players`).toEqual({noScroll:true,allInside:true,sameRow:true});
      expect(await page.locator('.islands-header-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    }
  }
  await page.screenshot({path:test.info().outputPath('six-seat-roster-390.png')});
  await page.getByRole('button',{name:'Settings',exact:true}).tap();
  await expect(page.locator('[data-settings-dropdown]')).toBeVisible();
  await page.getByRole('button',{name:'Settings',exact:true}).tap();
  if(await page.getByRole('button',{name:'Zoom controls'}).isVisible())await page.getByRole('button',{name:'Zoom controls'}).tap();
  await page.getByRole('button',{name:'Zoom in',exact:true}).tap();
  await expect(page.getByRole('button',{name:'Fit board'})).toHaveText('140%');
});

test('large map selection is sent to the server and renders 30 tiles', async ({page,app,tableFor})=>{
  await page.addInitScript(()=>localStorage.setItem('islands-art-style-v1','illustrated'));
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
  const actions=page.locator('.map-placement-actions');
  await expect(actions).toHaveAttribute('data-placement-target',eKey);
  await expect(actions.getByRole('button',{name:'Confirm',exact:true})).toBeEnabled();
  const assertNear=async()=>{
    const b=await actions.boundingBox(),r=await road.boundingBox(),m=await page.locator('.island-map-svg').boundingBox();
    expect(b.width).toBe(96);
    expect(b.height).toBe(44);
    expect(b.x).toBeGreaterThanOrEqual(m.x-1);
    expect(b.y).toBeGreaterThanOrEqual(m.y-1);
    expect(b.x+b.width).toBeLessThanOrEqual(m.x+m.width+1);
    expect(b.y+b.height).toBeLessThanOrEqual(m.y+m.height+1);
    expect(Math.hypot(b.x+b.width/2-r.x-r.width/2,b.y+b.height/2-r.y-r.height/2)).toBeLessThan(130);
  };
  await assertNear();
  const originalViewport=page.viewportSize();
  await page.setViewportSize({width:1024,height:768});
  await expect.poll(async()=>{try{await assertNear();return true;}catch{return false;}}).toBe(true);
  await page.setViewportSize(originalViewport);
  await expect.poll(async()=>{try{await assertNear();return true;}catch{return false;}}).toBe(true);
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

test('four control positions fit, remain functional and survive reload',async({page,app,tableFor})=>{
  await page.addInitScript(()=>{if(!localStorage.getItem('islands-panel-layout'))localStorage.setItem('islands-panel-layout','side');});
  const session=await app.createGame(),table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await table.addBots(2);await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup',10000)).toBeTruthy();
  const shell=page.locator('.islands-shell'),nav=page.locator('.game-bottom-nav'),settings=page.getByRole('button',{name:'Settings',exact:true});
  await expect(shell).toHaveAttribute('data-panel-layout','right');
  const choose=async position=>{
    await settings.click();
    const picker=page.locator('.settings-layout-picker');
    await expect(picker.locator('button')).toHaveCount(4);
    await expect(picker.locator('button[aria-pressed=true]')).toHaveCount(1);
    await picker.locator('[data-control-layout='+position+']').click();
    await expect(shell).toHaveAttribute('data-panel-layout',position);
    await expect(settings).toHaveAttribute('aria-expanded','false');
  };
  const check=position=>shell.evaluate((el,position)=>{
    const board=el.querySelector('.islands-board-pane').getBoundingClientRect(),header=el.querySelector('.islands-header').getBoundingClientRect();
    const nav=el.querySelector('.game-bottom-nav'),n=nav.getBoundingClientRect(),res=el.querySelector('.game-resource-hud').getBoundingClientRect();
    const buttons=[...nav.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
    const within=r=>r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;
    const order=position==='top'?header.bottom<=n.top+1&&n.bottom<=board.top+1:
      position==='bottom'?board.bottom<=n.top+1:
      position==='left'?n.right<=board.left+1:n.left>=board.right-1;
    const oneLine=buttons.every(r=>position==='left'||position==='right'?Math.abs(r.x-buttons[0].x)<2:Math.abs(r.y-buttons[0].y)<2);
    return {order,oneLine,allInView:[board,n,res,...buttons].every(within),mapPositive:board.width>100&&board.height>70,buttons:buttons.length===6,resourceBelow:res.top>=board.bottom-1,navFits:nav.scrollHeight<=nav.clientHeight+1&&nav.scrollWidth<=nav.clientWidth+1};
  },position);
  for(const size of [{width:320,height:580},{width:393,height:740},{width:740,height:360},{width:1440,height:900}]){
    await page.setViewportSize(size);
    for(const position of ['bottom','top','left','right']){
      await choose(position);
      await expect.poll(()=>check(position)).toEqual({order:true,oneLine:true,allInView:true,mapPositive:true,buttons:true,resourceBelow:true,navFits:true});
    }
  }
  await page.setViewportSize({width:393,height:740});
  await choose('left');
  await nav.getByRole('button',{name:'Trade',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Marketplace'})).toBeVisible();
  await page.getByRole('dialog',{name:'Marketplace'}).getByRole('button',{name:'Close'}).click();
  await expect(nav.getByRole('button',{name:'Board',exact:true})).toHaveAttribute('aria-current','page');
  await page.reload();
  await expect(shell).toHaveAttribute('data-panel-layout','left',{timeout:15000});
  await expect.poll(()=>check('left')).toEqual({order:true,oneLine:true,allInView:true,mapPositive:true,buttons:true,resourceBelow:true,navFits:true});
  await settings.click();
  await expect(page.locator('[data-control-layout=left]')).toHaveAttribute('aria-pressed','true');
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await expect(page.getByRole('button',{name:'Управление справа'})).toBeVisible();
  await page.getByRole('combobox',{name:'Язык'}).selectOption('uk');
  await expect(page.getByRole('button',{name:'Керування зліва'})).toBeVisible();
});
