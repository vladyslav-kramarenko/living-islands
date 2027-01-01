import {test,expect} from './fixtures.js';

const sizes=[{width:1440,height:900},{width:1024,height:600},{width:1280,height:720}];
async function layoutSnapshot(page){
  return page.locator('.home-screen').evaluate(root=>{
    const panel=root.querySelector('.home-actions');
    const box=selector=>{const r=root.querySelector(selector).getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
    return {
      art:box('.home-scene'),header:box('.home-header'),footer:box('.home-version'),
      panelScroll:panel.scrollTop,panelClient:panel.clientHeight,panelHeight:panel.scrollHeight,
      rootScroll:root.scrollTop,rootClient:root.clientHeight,rootHeight:root.scrollHeight,
      docScroll:document.scrollingElement.scrollTop,
      docHeight:document.documentElement.scrollHeight,viewport:innerHeight,
    };
  });
}

test('wide game setup scrolls settings only; island, title and footer stay in place',async({page})=>{
  await page.setViewportSize(sizes[0]);
  await page.goto('/');
  const home=page.locator('.home-screen');
  await page.getByRole('button',{name:'Create game',exact:true}).click();
  await expect(home).toHaveAttribute('data-home-mode','create');
  await home.locator('input[autocomplete=nickname]').fill('Island tester');
  const rules=home.locator('button[aria-controls=create-table-rules]');
  await rules.click();
  await expect(rules).toHaveAttribute('aria-expanded','true');
  const submit=home.locator('form button[type=submit]');
  for(const size of sizes){
    await page.setViewportSize(size);
    await expect.poll(async()=>{
      const s=await layoutSnapshot(page);
      return s.art[3]>0&&s.rootHeight<=s.rootClient+1&&s.docHeight<=s.viewport+1;
    }).toBe(true);
    const panel=home.locator('.home-actions');
    await panel.evaluate(el=>{el.scrollTop=0;});
    const before=await layoutSnapshot(page);
    expect(before.panelHeight).toBeGreaterThan(before.panelClient);
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeInViewport();
    const after=await layoutSnapshot(page);
    expect(after.panelScroll).toBeGreaterThan(0);
    expect(after.rootScroll).toBe(0);
    expect(after.docScroll).toBe(0);
    expect(after.art).toEqual(before.art);
    expect(after.header).toEqual(before.header);
    expect(after.footer).toEqual(before.footer);
    await home.locator('input[autocomplete=nickname]').scrollIntoViewIfNeeded();
    await expect(home.locator('input[autocomplete=nickname]')).toBeInViewport();
  }

  // On a phone (including after resize) the original single-column form
  // still scrolls normally, without displaying the decorative island.
  await page.setViewportSize({width:393,height:700});
  await expect(home.locator('.home-scene')).toBeHidden();
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
  await home.getByRole('button',{name:'Back',exact:true}).scrollIntoViewIfNeeded();
  await home.getByRole('button',{name:'Back',exact:true}).click();
  await expect(home).toHaveAttribute('data-home-mode','menu');
});

test('wide join form keeps its artwork and footer without outer scrolling',async({page})=>{
  await page.setViewportSize({width:1280,height:720});
  await page.goto('/');
  await page.getByRole('button',{name:'Join by code',exact:true}).click();
  const home=page.locator('.home-screen');
  await expect(home).toHaveAttribute('data-home-mode','join');
  await expect(home.locator('input[placeholder=XXXXXX]')).toBeInViewport();
  const v=await layoutSnapshot(page);
  expect(v.art[3]).toBeGreaterThan(0);
  expect(v.rootHeight).toBeLessThanOrEqual(v.rootClient+1);
  expect(v.docHeight).toBeLessThanOrEqual(v.viewport+1);
});
