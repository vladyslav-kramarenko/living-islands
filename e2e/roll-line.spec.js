// @ts-check
import { test, expect, waitFor } from './fixtures.js';

test('roll on the map, brief result, live matching numbers and history after reload', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  await app.startAndPlayToRoll(table, session);

  const roll=page.locator('.island-map').getByRole('button',{name:'Roll the Dice'});
  await expect(roll).toBeVisible();
  await expect(page.locator('.islands-turn-pane').getByRole('button',{name:'Roll the Dice'})).toHaveCount(0);
  await expect(roll.locator('.dice-face')).toHaveCount(2);
  await expect(page.locator('[data-roll-match]')).toHaveCount(0);
  await roll.tap();
  expect(await waitFor(() => table.view?.hasRolledThisTurn && table.view?.diceRoll)).toBeTruthy();
  const { die1, die2, total } = table.view.diceRoll;
  const matches=Object.values(table.view.hexes).filter(h=>h.number===total).length;
  await expect(page.getByTestId('roll-announcement')).toHaveText(`You rolled ${die1} + ${die2} = ${total}`);
  const cinematic=page.locator('[data-roll-cinematic]');
  await expect(cinematic.locator('.dice-face').nth(0)).toHaveAttribute('data-die-value',String(die1));
  await expect(cinematic.locator('.dice-face').nth(1)).toHaveAttribute('data-die-value',String(die2));
  await expect(roll).toHaveCount(0);
  await expect(cinematic).toHaveCount(0,{timeout:5000});
  await expect(page.getByTestId('roll-announcement')).toBeEmpty();
  await expect(page.locator('[data-roll-match="'+total+'"]')).toHaveCount(matches);
  await expect(page.getByTestId('roll-line')).toHaveCount(0);
  if(total!==7){
    await expect(page.getByText('Your move',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'End Turn'})).toBeEnabled();
  }

  await page.reload();
  await expect(page.locator('.island-map-svg')).toBeVisible({timeout:15000});
  await expect(page.locator('[data-roll-match="'+total+'"]')).toHaveCount(matches);
  await expect(page.getByTestId('roll-announcement')).toBeEmpty();
  await expect(page.getByTestId('roll-line')).toHaveCount(0);
  const history=await table.bots[0].client.call('getHistory');
  expect(history.ok).toBe(true);
  expect(history.result.records.some(e=>e.type==='diceRolled'&&e.playerId===session.playerId&&e.total===total)).toBe(true);
  if(total!==7){
    const oldTurn=table.view.turnNumber,oldIndex=table.view.currentPlayerIndex;
    const end=page.locator('.islands-map-container').getByRole('button',{name:'End Turn',exact:true});
    await expect(end).toBeEnabled();
    await end.tap();
    const confirm=page.getByRole('button',{name:'Confirm end turn'});
    await expect(confirm).toBeVisible();
    expect(table.view.currentPlayerIndex).toBe(oldIndex);
    await confirm.tap();
    expect(await waitFor(()=>table.view?.turnNumber>oldTurn||table.view?.currentPlayerIndex!==oldIndex)).toBeTruthy();
  }
});

// Drive only real authoritative rolls and end-turn actions. In a balanced
// deck there are six 7s; the opening two 3-player rounds suppress their
// robber consequence. Thus within seven rolls at least one numbered tile
// must match, without fake gameState messages or timing-dependent retries.
test('matching number rings reset when turn ownership changes',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  table.uiPlayerId=session.playerId;
  await page.getByRole('button',{name:'Change rules'}).tap();
  const rules=page.getByRole('dialog',{name:'Table rules'});
  await rules.getByRole('radio',{name:'Balanced'}).tap();
  await rules.getByRole('radio',{name:'After 2 rounds'}).tap();
  await rules.getByRole('button',{name:'Save rules'}).tap();
  await table.addBots(2);
  await app.tapStart();
  expect(await waitFor(()=>table.view?.phase==='setup')).toBeTruthy();
  await app.playSetup(table);
  let matched=false,ownConfirmation=false;
  for(let attempt=0;attempt<7;attempt++){
    const before=table.view,owner=before.currentPlayerIndex,isMine=owner===table.uiIndex;
    expect(before.turnPhase).toBe('roll');
    const turn=before.turnNumber;
    if(isMine)await page.locator('.island-map').getByRole('button',{name:'Roll the Dice'}).tap();
    else expect((await table.act(table.botAt(owner),'rollDice')).ok).toBe(true);
    expect(await waitFor(()=>table.view?.turnNumber===turn&&table.view?.hasRolledThisTurn&&table.view?.diceRoll)).toBeTruthy();
    const total=table.view.diceRoll.total;
    const matches=Object.values(table.view.hexes).filter(h=>h.number===total).length;
    const rings=page.locator('[data-roll-match="'+total+'"]');
    if(matches){
      matched=true;
      await expect(rings).toHaveCount(matches);
      for(const ring of await rings.all())await expect(ring).toBeVisible();
    }else{
      expect(total).toBe(7);
      await expect(page.locator('[data-roll-match]')).toHaveCount(0);
    }
    await expect(page.locator('[data-roll-cinematic]')).toHaveCount(0,{timeout:5000});
    if(isMine){
      await expect(page.locator('[data-turn-caption=true]')).toHaveText('Your move');
      await expect(page.locator('.islands-turn-pane .islands-turn-status')).toHaveCount(0);
      await expect(page.locator('.islands-mode')).toHaveCount(0);
      const end=page.locator('.islands-map-container').getByRole('button',{name:'End Turn',exact:true});
      await expect(end).toBeEnabled();
      await end.tap();
      const confirm=page.getByRole('button',{name:'Confirm end turn'});
      await expect(confirm).toBeVisible();
      await page.locator('.map-end-turn').getByRole('button',{name:'Cancel',exact:true}).tap();
      await expect(end).toBeEnabled();
      expect(table.view.currentPlayerIndex).toBe(owner);
      await end.tap();
      await expect(confirm).toBeVisible();
      await confirm.tap();
      await expect(confirm).toHaveCount(0);
      ownConfirmation=true;
    }else expect((await table.act(table.botAt(owner),'endTurn')).ok).toBe(true);
    expect(await waitFor(()=>table.view?.turnNumber!==turn&&table.view?.currentPlayerIndex!==owner&&!table.view?.hasRolledThisTurn&&table.view?.turnPhase==='roll')).toBeTruthy();
    await expect(page.locator('[data-roll-match]')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'End Turn'})).toHaveCount(0);
    const nextIsMine=table.view.currentPlayerIndex===table.uiIndex;
    await expect(page.getByRole('button',{name:'Roll the Dice'})).toHaveCount(nextIsMine?1:0);
    await expect(page.locator('.islands-player-card[data-active-turn=true]')).toHaveCount(1);
    if(!nextIsMine)await expect(page.locator('[data-turn-caption=true]')).toContainText('is planning');
    if(matched&&ownConfirmation)return;
  }
  throw new Error('Expected a numbered roll and real own-turn confirmation in seven authoritative turns');
});
