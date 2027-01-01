import {test,expect} from './fixtures.js';

const viewports=[
  {width:320,height:568},{width:360,height:640},{width:393,height:700},
  {width:568,height:320},{width:740,height:360},{width:1024,height:768},{width:1440,height:900}
];
async function assertFits(page){
  const home=page.locator('.home-screen');
  await expect(home).toHaveAttribute('data-home-mode','menu');
  await expect.poll(()=>home.evaluate(el=>{
    const controls=[...el.querySelectorAll('.home-menu-button,.home-resume,.home-recent-controls button,.home-version select,.home-version-link,.home-install-trigger')];
    const r=el.getBoundingClientRect();
    const [create,join]=el.querySelectorAll('.home-menu-button');
    const a=create.getBoundingClientRect(),b=join.getBoundingClientRect();
    const language=el.querySelector('.home-version select').getBoundingClientRect();
    const artwork=el.querySelector('.home-scene').getBoundingClientRect();
    return Math.abs(a.top-b.top)<1&&Math.abs(a.width-b.width)<1&&b.left>a.right&&language.top>=artwork.bottom-1&&
      el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&
      document.documentElement.scrollHeight<=window.innerHeight+1&&
      document.documentElement.scrollWidth<=window.innerWidth+1&&
      controls.every(c=>{
        const b=c.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
        return b.top>=r.top-1&&b.bottom<=r.bottom+1&&b.left>=r.left-1&&b.right<=r.right+1&&c.contains(hit);
      });
  })).toBe(true);
}

test('decorative one-screen home with responsive menu and all saved seats',async({page})=>{
  await page.addInitScript(()=>{if(!localStorage.getItem('islands-art-style-v1'))localStorage.setItem('islands-art-style-v1','realistic');});
  await page.goto('/');
  const home=page.locator('.home-screen');
  const art=page.locator('[data-home-island]');
  const language=page.locator('.home-version select');
  await expect(art).toHaveAttribute('data-home-island','realistic');
  await expect(art.locator('[data-hex]')).toHaveCount(7);
  await expect(art.locator('[data-terrain-photo]')).toHaveCount(7);
  await expect(art.locator('[data-home-dice]')).toHaveCount(1);
  await expect(art.locator('[data-port]')).toHaveCount(1);
  await expect(art.locator('[data-road=built][data-road-style=pavers]')).toHaveCount(5);
  await expect(art.locator('[data-road-paver]').first()).toBeAttached();
  await expect(page.getByRole('dialog',{name:'Install Living Islands'})).toHaveCount(0);
  await expect(home.locator('.home-resume')).toHaveCount(0);
  for(const size of viewports){
    await page.setViewportSize(size);
    await assertFits(page);
  }

  // Populate local recent-room cache with synthetic seats (no attempt to
  // contact a server). Real rejoin is covered by leave-is-confirmed-and-rejoinable.
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('clubcatan',1);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('profile'))db.createObjectStore('profile',{keyPath:'id'});
      if(!db.objectStoreNames.contains('recentRooms')){
        const store=db.createObjectStore('recentRooms',{keyPath:'code'});
        store.createIndex('joinedAt','joinedAt');
      }
      if(!db.objectStoreNames.contains('activeGame'))db.createObjectStore('activeGame',{keyPath:'roomCode'});
      if(!db.objectStoreNames.contains('settings'))db.createObjectStore('settings',{keyPath:'id'});
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('recentRooms','readwrite'),store=tx.objectStore('recentRooms');
      for(let i=1;i<=4;i++)store.put({code:'TEST0'+i,playerId:'test-seat-'+i,secret:'synthetic-test',name:i===4?'Длинное имя игрока для теста':'Player '+i,joinedAt:i});
      tx.oncomplete=()=>{db.close();resolve(null);};tx.onerror=()=>{db.close();reject(tx.error);};
    };
  }));
  await page.reload();
  const resume=home.locator('.home-resume');
  await expect(resume).toHaveAttribute('data-recent-code','TEST04');
  await expect(home.locator('.home-recent-controls')).toContainText('1/4');
  await page.setViewportSize({width:320,height:568});
  await page.getByRole('button',{name:'Next game'}).tap();
  await expect(resume).toHaveAttribute('data-recent-code','TEST03');
  await page.getByRole('button',{name:'Previous game'}).tap();
  await expect(resume).toHaveAttribute('data-recent-code','TEST04');
  for(const locale of ['en','ru','uk']){
    await language.selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('lang',locale);
    for(const size of viewports){
      await page.setViewportSize(size);
      await assertFits(page);
    }
  }
  await language.selectOption('ru');
  await page.setViewportSize({width:393,height:700});
  await page.screenshot({path:test.info().outputPath('home-realistic-ru.png')});
  // A different stored art preference uses the original illustrated assets.
  await page.evaluate(()=>localStorage.setItem('islands-art-style-v1','illustrated'));
  await page.reload();
  await expect(art).toHaveAttribute('data-home-island','illustrated');
  await expect(art.locator('[data-terrain-photo]')).toHaveCount(0);
  await expect(art.locator('[data-road=built][data-road-style=bevel]')).toHaveCount(5);
  await expect(art.locator('[data-road-slab]')).toHaveCount(5);
  await expect(art.locator('[data-road-paver]')).toHaveCount(0);
  await assertFits(page);
  await page.screenshot({path:test.info().outputPath('home-illustrated-ru.png')});
  // Original form and invitation flow are still reachable.
  await page.getByRole('button',{name:'Создать игру',exact:true}).tap();
  await expect(home).toHaveAttribute('data-home-mode','create');
  await expect(home.locator('input[autocomplete=nickname]')).toBeVisible();
  await page.getByRole('button',{name:'Назад',exact:true}).tap();
  await page.getByRole('button',{name:'Войти по коду',exact:true}).tap();
  await expect(home.locator('input[placeholder=XXXXXX]')).toBeVisible();
});

test('release notice keeps the home actions and saved game visible in every language',async({page})=>{
  await page.goto('/');
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('clubcatan',1);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains('profile'))db.createObjectStore('profile',{keyPath:'id'});
      if(!db.objectStoreNames.contains('recentRooms')){const store=db.createObjectStore('recentRooms',{keyPath:'code'});store.createIndex('joinedAt','joinedAt');}
      if(!db.objectStoreNames.contains('activeGame'))db.createObjectStore('activeGame',{keyPath:'roomCode'});
      if(!db.objectStoreNames.contains('settings'))db.createObjectStore('settings',{keyPath:'id'});
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const db=req.result,tx=db.transaction('recentRooms','readwrite');tx.objectStore('recentRooms').put({code:'TEST01',playerId:'test-seat-1',secret:'synthetic-test',name:'Saved player',joinedAt:1});tx.oncomplete=()=>{db.close();resolve(null)};tx.onerror=()=>reject(tx.error)};
  }));
  await page.route('**/__client-version.json*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({build:'0000000',version:'1.2.0'})}));
  await page.reload();
  const home=page.locator('.home-screen'),notice=home.locator('.home-entry-card[data-notice-kind=update]'),language=home.locator('.home-version select');
  await expect(notice).toBeVisible();
  await expect(home.locator('.home-resume')).toBeVisible();
  const fits=()=>home.evaluate(el=>{
    const card=el.querySelector('.home-entry-card'),copy=card.querySelector('.home-notice-copy'),btn=card.querySelector('.home-notice-action'),dismiss=card.querySelector('.home-notice-dismiss');
    const rect=el.getBoundingClientRect(),c=card.getBoundingClientRect(),p=copy.getBoundingClientRect(),a=btn.getBoundingClientRect(),d=dismiss.getBoundingClientRect();
    const contained=r=>r.top>=rect.top-1&&r.bottom<=rect.bottom+1&&r.left>=rect.left-1&&r.right<=rect.right+1;
    return el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&el.scrollTop===0&&
      c.height<=150&&p.width>=120&&a.top>=p.bottom-1&&a.height>=44&&d.height>=44&&d.width>=44&&
      [c,p,a,d,...[...el.querySelectorAll('.home-menu-button,.home-resume,.home-version select')].map(x=>x.getBoundingClientRect())].every(contained);
  });
  for(const locale of ['en','ru','uk']){
    await language.selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('lang',locale);
    for(const size of [{width:320,height:568},{width:393,height:700},{width:568,height:320},{width:740,height:360},{width:1024,height:768}]){
      await page.setViewportSize(size);
      await expect.poll(fits).toBe(true);
    }
  }
  await language.selectOption('en');
  await page.setViewportSize({width:320,height:568});
  await expect(notice).toContainText('Your saved games will stay.');
  await notice.getByRole('button',{name:'Dismiss'}).tap();
  await expect(notice).toHaveCount(0);
  await expect(home.locator('.home-resume')).toBeVisible();
  await assertFits(page);
});
