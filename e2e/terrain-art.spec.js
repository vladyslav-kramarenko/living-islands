import {test,expect,waitFor} from './fixtures.js';

test('material-painted large board keeps tile landmarks and input layers readable',async({page,app,tableFor})=>{
  await page.addInitScript(()=>localStorage.setItem('islands-art-style-v1','illustrated'));
  const asked=[];
  page.on('request',request=>{if(request.url().includes('.webp'))asked.push(request.url())});
  const session=await app.createGame({extended:true});
  const table=tableFor(session.roomCode);
  await table.addBots(1);
  await app.tapStart();
  await waitFor(()=>table.view?.phase==='setup');
  const board=page.locator('svg.island-map-svg');
  await expect(board).toBeVisible();
  const tileCount=Object.keys(table.view.hexes).length;
  await expect(board).toHaveAttribute('data-art-style','illustrated');
  expect(asked).toHaveLength(0);
  await expect(board.locator('[data-terrain-lighting="northwest"]')).toHaveCount(tileCount);
  await expect(board.locator('[data-hex]')).toHaveCount(tileCount);
  await expect(page.locator('.islands-water-background [data-water-lighting="northwest"]')).toHaveCount(1);
  await expect(board.locator('[data-water-lighting]')).toHaveCount(0);
  await expect(board.locator('[data-water-reflection="sun"]')).toHaveCount(1);
  const use=board.locator('use[href^="#li-mat-tree-"]').first();
  await expect(use).toBeAttached();
  // An unresolved SVG reference has an empty bounding box. Prove the shared
  // geometry binds through the actual SVG/browser rendering implementation.
  const materialRendered=await use.evaluate(el=>{
    const href=el.getAttribute('href');
    const ref=href&&document.getElementById(href.slice(1));
    const bounds=el.getBBox();
    return !!ref&&bounds.width>0&&bounds.height>0;
  });
  expect(materialRendered).toBe(true);
  expect(await board.locator('[data-terrain-lighting]').first().evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('none');
  const count=await board.evaluate(el=>el.querySelectorAll('*').length);
  expect(count).toBeLessThan(9000);
  // The materials must stay present at the actual user's zoom level.
  if(await page.getByRole('button',{name:'Zoom controls'}).isVisible())await page.getByRole('button',{name:'Zoom controls'}).tap();
  await page.getByRole('button',{name:'Zoom in'}).tap();
  await expect(board.locator('[data-terrain-lighting]')).toHaveCount(tileCount);
  await test.info().attach('art-pass-board',{body:await board.screenshot({animations:'disabled'}),contentType:'image/png'});
});
