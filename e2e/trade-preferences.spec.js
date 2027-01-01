import {test,expect,waitFor} from './fixtures.js';
test('per-seat incoming filters can be changed without waiting for a turn',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  await table.addBots(2);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup',10000)).toBeTruthy();
  await page.getByRole('button',{name:'Trade',exact:true}).tap();
  await page.getByRole('tab',{name:'With Players'}).tap();
  await page.getByRole('button',{name:'Incoming trade preferences',exact:true}).tap();
  await page.getByRole('button',{name:'I want to receive: Brick',exact:true}).tap();
  await page.getByLabel('Keep all offers minimized',{exact:true}).check();
  await page.getByLabel('Automatically decline nonmatching offers',{exact:true}).check();
  const prefs=await page.evaluate(id=>JSON.parse(localStorage.getItem('islands-trade:'+id)),session.playerId);
  expect(prefs).toMatchObject({receive:['brick'],give:[],quiet:true,autoDecline:true,declineUnaffordable:false});
  await page.getByRole('button',{name:'Close',exact:true}).tap();
  await expect(page.getByText('Marketplace',{exact:true})).not.toBeVisible();
});
