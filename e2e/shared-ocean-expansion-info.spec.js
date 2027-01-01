import {test,expect} from './fixtures.js';

test('one ocean extends behind title, island and menu in both art styles',async({page})=>{
  await page.goto('/');
  const home=page.locator('.home-screen'),ocean=home.locator('svg[data-ocean-desk=shared]'),art=home.locator('[data-home-island]');
  for(const style of ['realistic','illustrated']){
    await page.evaluate(s=>localStorage.setItem('islands-art-style-v1',s),style);
    await page.reload();
    await expect(art).toHaveAttribute('data-home-island',style);
    await expect(ocean).toHaveCount(1);
    await expect(ocean.locator('[data-water-ripples]')).toHaveCount(2);
    await expect(art.locator('[data-water-ripples],[data-water-lighting]')).toHaveCount(0);
    await expect(art.locator('[data-coastline=shallows]')).toHaveCount(1);
    await expect(art.locator('[data-water-foam=coastal]')).toHaveCount(1);
    for(const viewport of [{width:320,height:568},{width:393,height:700},{width:740,height:360},{width:1024,height:768}]){
      await page.setViewportSize(viewport);
      await expect.poll(()=>home.evaluate(el=>{
        const a=el.getBoundingClientRect(),b=el.querySelector('[data-ocean-desk]').getBoundingClientRect();
        return Math.abs(a.left-b.left)<1&&Math.abs(a.top-b.top)<1&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1&&
          el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&
          getComputedStyle(el.querySelector('[data-ocean-desk]')).pointerEvents==='none'&&
          [...el.querySelectorAll('.home-menu-button')].every(btn=>{
            const r=btn.getBoundingClientRect();return btn.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
          });
      })).toBe(true);
    }
  }
});

test('every expansion can be read before enabling it without changing the selection',async({page,app})=>{
  await page.setViewportSize({width:320,height:568});
  await page.goto('/');
  await app.dismissInstallHint();
  await page.getByRole('button',{name:'Create game',exact:true}).tap();
  const choices=page.getByTestId('expansion-choices');
  const ids=['archipelago','citadel','nature','discovery','dynasties','industry'];
  for(const locale of ['en','ru','uk']){
    await page.locator('.home-version select').selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('lang',locale);
    for(const id of ids){
      const card=choices.locator('[data-expansion-id='+id+']'),info=card.locator('.expansion-info'),check=card.getByRole('checkbox');
      await expect(check).not.toBeChecked();
      await info.tap();
      await expect(info).toHaveAttribute('aria-expanded','true');
      await expect(card.locator('[data-mode-rules='+id+']')).toBeVisible();
      await expect(choices.locator('[data-mode-rules]')).toHaveCount(1);
      await expect(check).not.toBeChecked();
      await expect(choices).toHaveAttribute('data-modules','');
      expect(await info.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44})).toBe(true);
      await info.tap();
      await expect(info).toHaveAttribute('aria-expanded','false');
    }
  }
  const card=choices.locator('[data-expansion-id=industry]');
  await card.getByRole('checkbox').check();
  await card.locator('.expansion-info').tap();
  await expect(card.getByRole('checkbox')).toBeChecked();
  await expect(choices).toHaveAttribute('data-modules','industry');
});
