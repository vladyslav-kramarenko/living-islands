import {test,expect,WS_BASE,roomCode,waitFor} from './fixtures.js';
import {BotClient} from '../playtest/lib/client.js';
import {canDevelopCity} from '../shared/gameLogic.js';
import {nextBotWork,planBotAction,fallbackBotAction} from '../party/bots.js';

test('create Citadel and inspect defense meter on phone',async({page,app,tableFor})=>{
  const session=await app.createGame({mode:'citadel'});
  const table=tableFor(session.roomCode);table.uiPlayerId=session.playerId;
  await expect(page.locator('[data-mode-rules="citadel"]')).toBeVisible();
  await table.addBots(2);
  await expect.poll(()=>table.view?.mode).toBe('citadel');
  await app.tapStart();
  await expect(page.locator('[data-citadel-meter="0"]')).toBeVisible();
  await page.getByRole('button',{name:'Building costs',exact:true}).tap();
  const reference=page.getByRole('dialog',{name:'Building costs'});
  for(const [project,cost] of Object.entries({garrison:{brick:1,ore:2},workshop:{grain:2,wool:1},repair:{brick:1,lumber:1}})){
    const row=reference.locator('[data-cost='+project+']');
    for(const [resource,amount] of Object.entries(cost))await expect(row.locator('[data-resource='+resource+']')).toHaveCount(amount);
  }
  await expect(reference.locator('[data-cost=ship]')).toHaveCount(0);
  await reference.getByRole('button',{name:'Close'}).tap();
  await page.getByRole('button',{name:'Citadel projects'}).tap();
  await expect(page.getByRole('dialog',{name:'Citadel projects'})).toBeVisible();
  await expect(page.getByText('Upgrade a settlement to a city to unlock its projects.')).toBeVisible();
  await page.getByRole('dialog',{name:'Citadel projects'}).getByRole('button',{name:'Close'}).tap();
  await expect(page.getByRole('dialog',{name:'Citadel projects'})).toBeHidden();
  await page.reload();
  await expect(page.locator('[data-citadel-meter="0"]')).toBeVisible();
});

test('build an affordable civic project through the real board and retain it after reload',async({page,app})=>{
  test.setTimeout(120000);
  const code=roomCode(),url=WS_BASE+'/parties/main/'+code;
  const clients=[], identities=new Map(),traded=new Map();
  try{
    for(let i=0;i<3;i++){
      const c=new BotClient(url,'Civic '+(i+1));clients.push(c);await c.ready;
      const args={playerName:c.label,modeVersion:1};
      const r=i===0?await c.call('createGame',{...args,mode:'citadel',settings:{dice:'balanced'}}):await c.call('joinGame',args);
      expect(r.ok).toBe(true);c.playerId=r.result.playerId;c.state=r.result.gameState;
      identities.set(c.playerId,{roomCode:code,playerId:c.playerId,secret:r.result.secret,name:c.label});
    }
    const host=clients[0];expect((await host.call('startGame')).ok).toBe(true);
    let chosen;
    for(let step=0;step<600;step++){
      const view=host.state;if(view.phase==='finished')break;
      const plannedView={...view,players:view.players.map(p=>({...p,botDifficulty:'hard'}))};
      const w=nextBotWork(plannedView,0);
      expect(w,'an obligation must exist').toBeTruthy();
      const c=clients.find(x=>x.playerId===w.playerId),v=c.state;
      if(w.kind==='main'&&!v.tradeOffer){
        for(const [key,piece] of Object.entries(v.vertices??{})){
          if(piece.building!=='city'||piece.owner!==v.myIndex)continue;
          const project=['garrison','workshop'].find(p=>canDevelopCity(v,c.playerId,key,p).valid);
          if(project){chosen={c,key,project};break}
        }
      }
      if(chosen)break;
      const a=planBotAction(v,w,'hard',{seed:1000+step*47,proposedTrade:traded.get(c.playerId)===v.turnNumber});
      expect(a).toBeTruthy();
      if(a.type==='proposeTrade')traded.set(c.playerId,v.turnNumber);
      const seq=host.stateSeq;
      let r=await c.call(a.type,a.payload);
      if(!r.ok){const f=fallbackBotAction(w,a);expect(f,r.error).toBeTruthy();r=await c.call(f.type,f.payload);}
      expect(r.ok,r.error).toBe(true);
      expect(await host.waitForState(seq,4000),'no authoritative state after '+a.type).toBe(true);
    }
    expect(chosen,'no affordable city project during test simulation').toBeTruthy();
    const {c,key,project}=chosen, identity=identities.get(c.playerId);
    const observer=clients.find(x=>x!==c);
    c.close();
    await page.addInitScript(session=>{localStorage.setItem('clubcatan:session',JSON.stringify(session));},identity);
    await page.goto('/');
    await expect(page.getByRole('button',{name:'Citadel projects'})).toBeVisible();
    await page.getByRole('button',{name:'Citadel projects'}).tap();
    const row=page.locator('[data-citadel-city="'+key+'"]');
    const build=row.locator('[data-city-project="'+project+'"]');
    await expect(build).toBeEnabled();
    await build.tap();
    await expect.poll(()=>observer.state?.vertices?.[key]?.citadel?.[project]).toBe(true);
    await expect(build).toBeDisabled();
    await page.getByRole('dialog',{name:'Citadel projects'}).getByRole('button',{name:'Close'}).tap();
    await expect(page.locator('[data-citadel-marker="'+key+'"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-citadel-marker="'+key+'"]')).toBeVisible();
  }finally{for(const c of clients)c.close();}
});
