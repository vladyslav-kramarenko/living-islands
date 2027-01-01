// @ts-check
/**
 * Phase 2.5 table rules: set on the Create screen, shown in the lobby,
 * changed by the host before Start, and in force in the game.
 */
import { test, expect, App, UI_NAME, waitFor } from './fixtures.js';
import { BASE_URL } from '../playwright.config.js';

/** A rules row in the lobby card: its value and whether it's marked as a house rule. */
const row = (page, label) => page.locator(`[data-setting="${label}"]`);

test('house rules chosen on the Create screen reach the lobby and the server', async ({ page, app, tableFor }) => {
  await page.goto('/');
  await app.dismissInstallHint();
  await page.getByRole('button', { name: /Create game/ }).first().tap();
  await page.getByPlaceholder('Name or nickname').fill(UI_NAME);
  const toggle = page.getByRole('button', { name: /Table rules/ });
  await expect(toggle).toContainText('Official rules');
  await toggle.tap();
  await page.getByRole('radio', { name: 'Balanced' }).tap();
  await page.getByRole('radio', { name: 'On' }).tap();
  await page.getByRole('radio', { name: 'Hidden' }).tap();
  await page.getByRole('button', { name: 'More points' }).tap();
  await page.getByRole('button', { name: 'More points' }).tap();
  await page.getByRole('radio', { name: '9 cards' }).tap();
  await page.getByRole('radio', { name: 'After 2 rounds' }).tap();
  const duration = page.getByTestId('turn-duration');
  await duration.getByRole('button',{name:'10 min',exact:true}).tap();
  await expect(toggle).toContainText('7 house rules');
  await duration.getByRole('button',{name:'Off',exact:true}).tap();
  await expect(toggle).toContainText('6 house rules');
  await duration.getByRole('spinbutton',{name:'Seconds',exact:true}).fill('45');
  await expect(toggle).toContainText('7 house rules');
  await expect(page.getByTestId('points-to-win')).toHaveText('12');
  await page.getByRole('button', { name: /Start Planning/ }).tap();
  await expect(page.getByText('Share to Invite')).toBeVisible({ timeout: 15_000 });

  await expect(row(page, 'Dice')).toContainText('Balanced');
  await expect(row(page, 'Dice')).toContainText('House rule');
  await expect(row(page, 'Points to win')).toContainText('12');
  await expect(row(page, 'Bank cards')).toContainText('Hidden');
  await expect(row(page, 'Friendly robber')).toContainText('On');
  await expect(row(page, 'Discard on a 7 above')).toContainText('9 cards');
  await expect(row(page, 'Robber on a 7')).toContainText('After 2 rounds');
  await expect(row(page, 'Turn clock')).toContainText('00:00:45');

  // The server holds the same rules.
  const session = await app.session();
  const table = tableFor(session.roomCode);
  await table.addBots(1);
  await waitFor(() => table.view?.settings);
  expect(table.view.settings).toEqual({
    dice: 'balanced', friendlyRobber: true, hideBank: true, victoryPoints: 12, discardLimit: 9, robberFreeRounds: 2, clockMode: 45,
  });
});

test('the host changes the rules in the lobby; a guest sees it and cannot change them', async ({ page, app, browser }) => {
  const session = await app.createGame();
  await expect(row(page, 'Dice')).toContainText('Random');
  await expect(row(page, 'Dice')).not.toContainText('House rule');

  // A friend joins from another phone.
  const ctx = await browser.newContext({ ...test.info().project.use, baseURL: BASE_URL });
  const guestPage = await ctx.newPage();
  const guest = new App(guestPage);
  await guest.joinGame(session.roomCode, { name: 'Gus' });
  await expect(guestPage.getByText('Share to Invite')).toBeVisible({ timeout: 15_000 });
  await expect(guestPage.getByRole('button', { name: 'Change rules' }), 'guests have no Change rules button').toHaveCount(0);

  await page.getByRole('button', { name: 'Change rules' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Table rules' });
  await sheet.getByRole('radio', { name: 'Balanced' }).tap();
  await sheet.getByRole('button', { name: 'Fewer points' }).tap();
  await sheet.getByRole('button', { name: 'Save rules' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(row(page, 'Dice')).toContainText('Balanced');
  await expect(row(page, 'Points to win')).toContainText('9');

  await expect(row(guestPage, 'Dice'), 'the guest sees the new rules').toContainText('Balanced');
  await expect(row(guestPage, 'Points to win')).toContainText('9');
  await expect(guestPage.getByText(`${UI_NAME} changed the table rules`)).toBeVisible();
  await ctx.close();
});

test('with hidden bank cards, the bank trade panel shows no counts', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  table.uiPlayerId = session.playerId;

  await page.getByRole('button', { name: 'Change rules' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Table rules' });
  await sheet.getByRole('radio', { name: 'Hidden' }).tap();
  await sheet.getByRole('button', { name: 'Save rules' }).tap();
  await expect(row(page, 'Bank cards')).toContainText('Hidden');

  await table.addBots(2);
  await app.tapStart();
  await waitFor(() => table.view?.phase === 'setup');
  await page.getByRole('button', { name: 'Trade' }).tap();
  const market = page.getByRole('dialog', { name: 'Marketplace' });
  await market.getByRole('tab', { name: 'Bank' }).tap();
  const incoming = market.locator('.trade-get');
  await expect(incoming.getByRole('button')).toHaveCount(5);
  await expect(incoming.getByText(/^bank \d+$/i), 'no bank counts when hidden').toHaveCount(0);
});

test('an official game shows the bank counts in the trade panel', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  table.uiPlayerId = session.playerId;
  await table.addBots(2);
  await app.tapStart();
  await waitFor(() => table.view?.phase === 'setup');
  await page.getByRole('button', { name: 'Trade' }).tap();
  const market = page.getByRole('dialog', { name: 'Marketplace' });
  await market.getByRole('tab', { name: 'Bank' }).tap();
  const incoming = market.locator('.trade-get');
  await expect(incoming.getByRole('button')).toHaveCount(5);
  const counts = incoming.getByText(/^bank \d+$/i);
  await expect(counts).toHaveCount(5);
  for (const count of await counts.all()) await expect(count).toBeVisible();
});
