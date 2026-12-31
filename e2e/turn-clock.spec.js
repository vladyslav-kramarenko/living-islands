import { test, expect } from './fixtures.js';

test('host may choose an advisory asynchronous clock and reconnect to the same deadline', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const clockRow = page.locator('[data-setting="Turn clock"]');
  const value = clockRow.locator('[data-setting-value]');
  await expect(value).toHaveText('No timer');
  const table = tableFor(session.roomCode);
  await table.addBots(1); // an independent socket observes the actual saved room rule
  await expect.poll(() => table.view?.settings?.clockMode).toBe('off');
  await page.getByRole('button', { name: 'Change rules', exact: true }).tap();
  const sheet = page.getByRole('dialog', { name: 'Table rules' });
  const asyncRadio = sheet.getByRole('radio', { name: '24 hours (async)', exact: true });
  await asyncRadio.tap();
  await expect(asyncRadio).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Save rules', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  // Scope the exact value separate from the adjacent House rule badge.
  // WebKit may coalesce bare text with the badge's text in getByText().
  await expect(value).toBeVisible();
  await expect(value).toHaveText('24 hours (async)');
  await expect(clockRow).toContainText('House rule');
  await expect.poll(() => table.view?.settings?.clockMode).toBe('async');
  await table.addBots(1);
  await app.tapStart();
  const badge = page.getByTestId('turn-clock');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveAttribute('data-mode', 'async');
  const deadline = await badge.getAttribute('data-deadline');
  expect(Number(deadline)).toBeGreaterThan(Date.now() + 23 * 3600000);
  expect(Number(deadline)).toBeLessThanOrEqual(Date.now() + 24 * 3600000 + 3000);
  await page.reload();
  await expect(badge).toHaveAttribute('data-deadline', deadline);
  await expect(badge).toHaveAttribute('data-overdue', 'false');
});

test('turn-alert permission is requested only from the user switch', async ({ page, app, tableFor }) => {
  await page.addInitScript(() => {
    let calls = 0;
    class FakeNotification {
      static permission = 'default';
      static requestPermission() {
        calls++;
        this.permission = 'granted';
        return Promise.resolve('granted');
      }
    }
    Object.defineProperty(window, 'Notification', { configurable: true, value: FakeNotification });
    window.alertPermissionCalls = () => calls;
  });
  const session = await app.createGame();
  const table = tableFor(session.roomCode);
  await table.addBots(2);
  await app.tapStart();
  await expect(page.getByTestId('turn-clock')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Settings',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Settings',exact:true}).tap();
  const alertSwitch = page.getByRole('switch', { name: 'Hidden-tab turn alerts' });
  await expect(alertSwitch).toHaveAttribute('aria-checked','false');
  expect(await page.evaluate(() => window.alertPermissionCalls())).toBe(0);
  await alertSwitch.tap();
  await expect(alertSwitch).toHaveAttribute('aria-checked','true');
  expect(await page.evaluate(() => window.alertPermissionCalls())).toBe(1);
  await alertSwitch.tap();
  await expect(alertSwitch).toHaveAttribute('aria-checked','false');
  expect(await page.evaluate(() => window.alertPermissionCalls())).toBe(1);
});
