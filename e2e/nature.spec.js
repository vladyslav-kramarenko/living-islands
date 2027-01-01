import {test,expect,waitFor} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';

test('three module toggles compose independently without creating combinatorial modes',async({page,app})=>{
  await page.goto('/');
  await app.dismissInstallHint();
  await page.getByRole('button',{name:'Create game',exact:true}).tap();
  const choices=page.getByTestId('expansion-choices');
  const names=['Archipelago','Citadel','Living Nature'];
  const ids=['archipelago','citadel','nature'];
  for(let bits=0;bits<8;bits++){
    for(let i=0;i<3;i++)await choices.getByRole('checkbox',{name:names[i],exact:true}).setChecked(!!(bits&(1<<i)));
    await expect(choices).toHaveAttribute('data-modules',ids.filter((_,i)=>bits&(1<<i)).join(','));
  }
});
test('nature survives join, old-client rejection, lobby, mobile map and reload',async({page,app,tableFor})=>{
  const session=await app.createGame({mode:'combined',nature:true,clockSeconds:5415});
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await expect(page.locator('[data-mode-rules="nature"]')).toBeVisible();
  const outdated=new BotClient(table.url,'Old client');
  try{
    await outdated.ready;
    const oldJoin=await outdated.call('joinGame',{playerName:'Old',modeVersion:1});
    expect(oldJoin.ok).toBe(false);
    expect(oldJoin.error).toContain('Refresh');
    const oldSpectate=await outdated.call('joinAsSpectator',{playerName:'Old',modeVersion:1});
    expect(oldSpectate.ok).toBe(false);
  } finally {outdated.close()}
  await table.addBots(2);
  await expect.poll(()=>table.view?.modules).toEqual(['archipelago','citadel','nature']);
  expect(table.view.settings.clockMode).toBe(5415);
  await app.tapStart();
  await waitFor(()=>table.view?.phase==='setup');
  const chip=page.getByTestId('nature-weather');
  await expect(chip).toHaveAttribute('data-weather','rain');
  await chip.tap();
  const dialog=page.getByRole('dialog',{name:'Living Nature'});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Next round/)).toBeVisible();
  await dialog.getByRole('button',{name:'Close',exact:true}).tap();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(chip).toHaveAttribute('data-weather','rain');
  await expect(page.getByRole('button',{name:'Citadel projects'})).toBeVisible();
});
