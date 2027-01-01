import { test, expect, UI_NAME } from './fixtures.js';

test('public create waits for a security check, shows capacity failure, and keeps the form',async({page,app})=>{
  await page.route('**/api/room-admission/config',route=>route.fulfill({json:{required:true,siteKey:'test-site'}}));
  // Browser UI test only. Actual Turnstile verification is not mocked in
  // application code; Cloudflare integration is a separate preflight gate.
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',route=>route.fulfill({
    contentType:'application/javascript',body:`
      window.turnstile={
        render(el,o){window.completeGuestCheck=()=>o.callback('test-widget-token');return 'test-widget';},
        reset(){window.guestCheckResets=(window.guestCheckResets||0)+1;},
        remove(){}
      };`
  }));
  let submitCount=0;
  await page.route('**/api/room-admission/create',route=>{
    submitCount++;
    expect(route.request().postDataJSON()).toEqual({token:'test-widget-token'});
    return route.fulfill({status:429,json:{error:'ROOM_CAPACITY'}});
  });
  await page.goto('/');
  await app.dismissInstallHint();
  await page.getByRole('button',{name:/Create game/}).first().tap();
  await page.getByPlaceholder('Name or nickname').fill(UI_NAME);
  const create=page.getByRole('button',{name:'Start Planning'});
  await expect(create).toBeDisabled();
  await expect.poll(()=>page.evaluate(()=>typeof window.completeGuestCheck)).toBe('function');
  await page.evaluate(()=>window.completeGuestCheck());
  await expect(create).toBeEnabled();
  await create.tap();
  await expect(page.getByRole('alert')).toContainText('All guest rooms are occupied.');
  await expect(page.getByPlaceholder('Name or nickname')).toHaveValue(UI_NAME);
  await expect(create).toBeDisabled();
  expect(submitCount).toBe(1);
  expect(await app.session()).toBeNull();
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('test-widget-token');
});

test('private preview create form loads no Turnstile script',async({page,app})=>{
  let requests=0;
  page.on('request',r=>{if(r.url().includes('challenges.cloudflare.com'))requests++;});
  await page.goto('/');
  await app.dismissInstallHint();
  await page.getByRole('button',{name:/Create game/}).first().tap();
  await page.getByPlaceholder('Name or nickname').fill(UI_NAME);
  await expect(page.getByRole('button',{name:'Start Planning'})).toBeEnabled();
  expect(requests).toBe(0);
});
