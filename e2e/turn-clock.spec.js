import { test, expect } from './fixtures.js';

test('host may choose any advisory duration, including 24h, and reconnect to the same deadline', async ({ page, app, tableFor }) => {
  const session = await app.createGame();
  const clockRow = page.locator('[data-setting="Turn clock"]');
  const value = clockRow.locator('[data-setting-value]');
  await expect(value).toHaveText('No timer');
  const table = tableFor(session.roomCode);
  await table.addBots(1); // an independent socket observes the actual saved room rule
  await expect.poll(() => table.view?.settings?.clockMode).toBe('off');
  await page.getByRole('button', { name: 'Change rules', exact: true }).tap();
  const sheet = page.getByRole('dialog', { name: 'Table rules' });
  const duration = sheet.getByTestId('turn-duration');
  const hours = duration.getByRole('spinbutton', {name:'Hours',exact:true});
  const minutes = duration.getByRole('spinbutton', {name:'Minutes',exact:true});
  const seconds = duration.getByRole('spinbutton', {name:'Seconds',exact:true});
  await duration.getByRole('button',{name:'24 h',exact:true}).tap();
  await expect(hours).toHaveValue('24');
  await expect(minutes).toHaveValue('0');
  await expect(seconds).toBeDisabled();
  await hours.fill('1');
  await minutes.fill('30');
  await seconds.fill('15');
  await expect(hours).toHaveValue('1');
  await expect(minutes).toHaveValue('30');
  await expect(seconds).toHaveValue('15');
  await sheet.getByRole('button', { name: 'Save rules', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  // Scope the exact value separate from the adjacent House rule badge.
  // WebKit may coalesce bare text with the badge's text in getByText().
  await expect(value).toBeVisible();
  await expect(value).toHaveText('01:30:15');
  await expect(clockRow).toContainText('House rule');
  await expect.poll(() => table.view?.settings?.clockMode).toBe(5415);
  await table.addBots(1);
  await app.tapStart();
  const badge = page.getByTestId('turn-clock');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveAttribute('data-mode', '5415');
  const deadline = await badge.getAttribute('data-deadline');
  expect(Number(deadline)).toBeGreaterThan(Date.now() + 5400000);
  expect(Number(deadline)).toBeLessThanOrEqual(Date.now() + 5415000 + 3000);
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
