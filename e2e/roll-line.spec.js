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

// The persisted highlight uses the server's current-turn snapshot, not the
// old cinematic event. Simulate the next turn with no roll yet.
test('matching number rings reset when turn ownership changes',async({page,app,tableFor})=>{
  const session=await app.createGame();
  const table=tableFor(session.roomCode);
  await app.startAndPlayToRoll(table,session);
  const state=structuredClone(table.view);
  state.myIndex=table.uiIndex;
  const total=Object.values(state.hexes).find(h=>h.number&&h.number!==7).number;
  const die1=Math.max(1,total-6),die2=total-die1;
  const matches=Object.values(state.hexes).filter(h=>h.number===total).length;
  app.sockets[0].send(JSON.stringify({type:'gameState',state:{...state,phase:'playing',turnPhase:'main',hasRolledThisTurn:true,diceRoll:{die1,die2,total}}}));
  await expect(page.locator('[data-roll-match="'+total+'"]')).toHaveCount(matches);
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
  await end.tap();
  await expect(confirm).toBeVisible();
  app.sockets[0].send(JSON.stringify({type:'gameState',state:{...state,currentPlayerIndex:(state.currentPlayerIndex+1)%state.players.length,turnPhase:'roll',hasRolledThisTurn:false,diceRoll:null}}));
  await expect(page.locator('[data-roll-match]')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Roll the Dice'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'End Turn'})).toHaveCount(0);
  await expect(confirm).toHaveCount(0);
  await expect(page.locator('[data-turn-caption=true]')).toContainText('is planning');
  await expect(page.locator('.islands-player-card[data-active-turn=true]')).toHaveCount(1);
});
