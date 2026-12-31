// @ts-check
/**
 * Phase 1.11 — U12: the turn card shows this turn's real roll, both dice and
 * who rolled, from the game state. It never shows the previous player's roll
 * as yours, and it survives a reload.
 */
import { test, expect, waitFor } from './fixtures.js';

test('roll line: prompt before rolling, both dice after, still there after a reload', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  await app.startAndPlayToRoll(table, session);

  const line = page.getByTestId('roll-line');
  await expect(line, 'my turn, not rolled: no stale roll from the last player').toHaveText('Roll to start your turn');

  await page.getByRole('button', { name: /Roll the Dice/ }).tap();
  await waitFor(() => table.view?.hasRolledThisTurn && table.view?.diceRoll);
  const { die1, die2, total } = table.view.diceRoll;
  const expected = `You rolled ${die1} + ${die2} = ${total}`;
  await expect(page.getByTestId('roll-announcement')).toHaveText(expected);
  const dice=line.locator('[data-die-value]');
  await expect(dice).toHaveCount(2);
  await expect(dice.nth(0)).toHaveAttribute('data-die-value',String(die1));
  await expect(dice.nth(1)).toHaveAttribute('data-die-value',String(die2));
  await expect(dice.nth(0).locator('circle')).toHaveCount(die1);
  await expect(dice.nth(1).locator('circle')).toHaveCount(die2);
  await expect(line.locator('.dice-total')).toHaveText(String(total));

  await page.reload();
  await expect(page.getByTestId('roll-announcement'), 'the roll survives a reload').toHaveText(expected, { timeout: 15_000 });
});
