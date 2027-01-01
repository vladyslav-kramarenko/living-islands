// @ts-check
/**
 * Phase 1.9 — layout and tap stop-gaps.
 *
 *  F24/U27  the turn card's button is never under the resource bar or nav
 *  F40/U01  a stray board tap while you owe a roll doesn't hide Roll
 *  F23/U08  number tokens, ports and the robber pass taps to the hex below
 *  U30      the install hint stays out of a game
 */
import { test, expect, waitFor } from './fixtures.js';

test('roll phase: Roll clears the resource bar at full scroll, and board taps leave it alone', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  await app.startAndPlayToRoll(table, session);

  const roll = page.locator('.island-map').getByRole('button', { name: /Roll the Dice/ });
  await expect(roll).toBeVisible();

  // The prompt is over the map and stays clear of the resource dock.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(200);
  const rollBox = await roll.boundingBox();
  const hudBox = await page.getByRole('toolbar', { name: 'Resources' }).boundingBox();
  if (!rollBox || !hudBox) throw new Error('missing Roll or resource bar box');
  expect(rollBox.y + rollBox.height, 'Roll ends above the resource bar').toBeLessThanOrEqual(hudBox.y);
  const { hit } = await app.hitAtCentre(roll);
  expect(hit, 'a tap on Roll lands on Roll').toMatch(/Roll the Dice/);

  // Stray taps on empty corners and the board while a roll is owed.
  const { tapVertex, vertexPoint } = await import('../playtest/ui/lib/board.js');
  const v = table.view;
  const empty = Object.keys(v.vertices).filter((k) => !v.vertices[k].building);
  let tested=0;
  for (const k of empty) {
    const pt=await vertexPoint(page,k);
    if(!pt || !pt.clear || !pt.hitBoard || pt.x>=rollBox.x&&pt.x<=rollBox.x+rollBox.width&&pt.y>=rollBox.y&&pt.y<=rollBox.y+rollBox.height)continue;
    await tapVertex(page,k);
    if(++tested===3)break;
  }
  expect(tested).toBe(3);
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Confirm' }), 'no pending build from a stray tap').toHaveCount(0);
  await expect(roll, 'Roll is still offered').toBeVisible();
  expect(table.view.hasRolledThisTurn).toBe(false);
});

test('number tokens and the robber pass taps through to the hex', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  table.uiPlayerId = session.playerId;
  await table.addBots(2);
  await app.tapStart();
  await waitFor(() => table.view?.phase === 'setup');
  await expect(page.locator('svg[aria-label="Catan board"]')).toBeVisible();

  const { hexPoint } = await import('../playtest/ui/lib/board.js');
  const v = table.view;
  // Every numbered hex (token at the centre) plus the robber's hex.
  const targets = Object.keys(v.hexes).filter((k) => v.hexes[k].number || k === v.robber);
  expect(targets.length).toBeGreaterThan(10);
  const misses = [];
  for (const hKey of targets) {
    const pt = await hexPoint(page, hKey, 'token');
    if (!pt) throw new Error('board not rendered');
    const got = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el?.closest('[data-hex]')?.getAttribute('data-hex') ?? `${el?.tagName ?? 'nothing'}`;
    }, [pt.x, pt.y]);
    if (got !== hKey) misses.push(`${hKey} -> ${got}`);
  }
  expect(misses, 'a tap on the token selects its hex').toEqual([]);
});

test('the install hint shows on the home screen but never inside a game', async ({ page, app, browserName }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', {name:'Install Living Islands'});
  const hint = page.getByRole('dialog', {name:'Install Living Islands'});
  // The redesigned home shows compact opt-in help on iPhone Safari.
  // Chromium only shows the affordance after beforeinstallprompt.
  if (browserName === 'webkit') {
    await expect(trigger).toBeVisible();
    await expect(hint).toHaveCount(0);
    await trigger.tap();
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('Add to Home Screen');
    await trigger.tap();
    await expect(hint).toHaveCount(0);
  }

  await app.createGame();
  await page.evaluate(() => localStorage.removeItem('pwa:installHintDismissed'));
  await page.reload();
  await expect(page.getByText('Share to Invite')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);
  await expect(hint, 'no install dialog while seated in a game').toHaveCount(0);
  await expect(trigger, 'no install affordance while seated in a game').toHaveCount(0);
});
