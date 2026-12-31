import {test,expect,WS_BASE,roomCode} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';
import {nextBotWork,planBotAction,fallbackBotAction} from '../party/bots.js';

test('host can fill specific empty seats with mixed bot difficulties',async ({page,app,tableFor})=>{
  const session=await app.createGame({extended:true});
  const table=tableFor(session.roomCode);
  await table.addBots(1);
  await expect(page.locator('[data-player="Bram"]')).toBeVisible();
  const add6=page.getByRole('combobox',{name:'Add bot to seat 6'});
  await add6.selectOption('hard');
  await expect(page.locator('[data-player="Bot 6"]')).toBeVisible();
  await expect.poll(()=>table.view?.players.find(p=>p.name==='Bot 6')?.colorIndex).toBe(5);
  const bot=table.view.players.find(p=>p.name==='Bot 6');
  const change=page.getByRole('combobox',{name:'Difficulty Bot 6'});
  await change.selectOption('easy');
  await expect.poll(()=>table.view?.players.find(p=>p.id===bot.id)?.botDifficulty).toBe('easy');
  const denied=await table.bots[0].client.call('addBot',{slot:2,difficulty:'easy'});
  expect(denied.ok).toBe(false);
  await page.getByRole('button',{name:'Remove Bot 6'}).tap();
  await expect(add6).toBeVisible();
  for(const slot of [3,4,5,6]){
    await page.getByRole('combobox',{name:'Add bot to seat '+slot}).selectOption(['easy','medium','hard'][slot%3]);
    await expect(page.locator('[data-player="Bot '+slot+'"]')).toBeVisible();
  }
  await expect.poll(()=>table.view?.players.length).toBe(6);
  expect(table.view.players.filter(p=>p.botDifficulty)).toHaveLength(4);
});

test('server alarms operate bot seats while the only human drives their own turns',async ()=>{
  test.setTimeout(90000);
  const host=new BotClient(WS_BASE+'/parties/main/'+roomCode(),'human');
  try{
    await host.ready;
    const created=await host.call('createGame',{playerName:'Human',isExtended:true,enableSpecialBuild:true});
    expect(created.ok).toBe(true);
    host.playerId=created.result.playerId;
    host.state=created.result.gameState;
    for(let slot=1;slot<6;slot++){
      const added=await host.call('addBot',{slot,difficulty:['easy','medium','hard'][slot%3]});
      expect(added.ok).toBe(true);
    }
    expect((await host.call('startGame')).ok).toBe(true);
    await expect.poll(()=>host.state?.phase).toBe('setup');
    const deadline=Date.now()+65000;
    let step=0;
    while(Date.now()<deadline){
      const v=host.state;
      if(v.phase==='playing'&&host.events.some(e=>e.type==='diceRolled'&&e.data.playerId!==host.playerId))break;
      const seq=host.stateSeq;
      const marked={...v,players:v.players.map(p=>p.id===host.playerId?{...p,botDifficulty:'medium'}:p)};
      const work=nextBotWork(marked);
      if(work?.playerId===host.playerId){
        const a=planBotAction(v,work,'medium',{seed:47+step++,proposedTrade:true});
        let r=await host.call(a.type,a.payload);
        if(!r.ok){
          const f=fallbackBotAction(work,a);
          expect(f,'mandatory human test action failed: '+r.error).toBeTruthy();
          r=await host.call(f.type,f.payload);
        }
        expect(r.ok).toBe(true);
      }
      await host.waitForState(seq,5000);
    }
    expect(host.state.phase).toBe('playing');
    expect(host.events.some(e=>e.type==='diceRolled'&&e.data.playerId!==host.playerId)).toBe(true);
    expect(Object.values(host.state.vertices).filter(v=>v.building).length).toBeGreaterThanOrEqual(12);
    expect(Object.values(host.state.edges).filter(e=>e.road).length).toBeGreaterThanOrEqual(12);
  }finally{host.close();}
});
