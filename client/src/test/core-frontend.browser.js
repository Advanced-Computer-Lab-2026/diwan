import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

// All API calls are intercepted. This check never contacts the backend or writes data.
const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { host: '127.0.0.1', port: 0 } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const account = { _id: 'admin-id', fullName: 'Administrator', email: 'admin@example.com', role: 'admin' };
  const course = { id: 'course-id', code: 'CSEN 301', name: 'Data Structures', type: 'core', creditHours: 6, studyPlan: [], offeringSeasons: ['Winter'], prerequisites: [], requiredBy: [] };
  let deletion;
  let finishTermSave;
  let termWrites = 0;
  let resets = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (status, body) => route.fulfill({ status, json: body });
    if (path === '/api/auth/me') return reply(200, { user: account });
    if (path === '/api/terms') {
      if (route.request().method() === 'POST') {
        termWrites += 1;
        await new Promise((resolve) => { finishTermSave = resolve; });
        return reply(201, { data: { name: 'Winter 2026/2027' } });
      }
      return reply(200, { data: [], total: 0 });
    }
    if (path === '/api/auth/forgot-password') return reply(200, { message: 'If eligible, a code was sent.', cooldownSeconds: 60 });
    if (path === '/api/auth/reset-password') {
      expect(route.request().postDataJSON().otp).toBe('012345');
      resets += 1;
      return reply(200, { message: 'Password reset.' });
    }
    if (path === '/api/courses/course-id') {
      if (route.request().method() === 'DELETE') {
        await new Promise((resolve) => { deletion = resolve; });
        return reply(409, { code: 'COURSE_IN_USE', message: 'Course is in use.', details: [{ source: 'offering', id: 'offering-id', label: 'Winter 2026/2027' }] });
      }
      return reply(200, { data: course });
    }
    return reply(404, { message: 'No mocked resource.' });
  });
  const base = server.resolvedUrls.local[0];
  await page.goto(`${base}catalogue/course-id`);
  const trigger = page.getByRole('button', { name: 'Delete', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => Boolean(document.activeElement.closest('dialog')) || document.activeElement === document.body)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole('button', { name: 'Delete course' }).click();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect.poll(() => typeof deletion).toBe('function');
  deletion();
  await expect(dialog.getByRole('alert')).toContainText('Winter 2026/2027');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();

  await page.goto(`${base}terms/new`);
  await page.getByLabel('Academic year', { exact: true }).fill('2026/2027');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'User accounts' }).click();
  const unsaved = page.getByRole('dialog');
  await expect(unsaved.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await unsaved.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByLabel('Academic year', { exact: true })).toHaveValue('2026/2027');
  await page.getByRole('link', { name: 'Cancel', exact: true }).click();
  await unsaved.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page).toHaveURL(`${base}terms`);

  await page.getByRole('link', { name: 'New term', exact: true }).click();
  const termValues = { academicYear: '2026/2027', termStart: '2026-09-01', termEnd: '2027-01-31', teachingStart: '2026-09-02', teachingEnd: '2027-01-20', advisingDeadline: '2026-09-15', swapDeadline: '2026-09-20' };
  for (const [id, value] of Object.entries(termValues)) await page.locator(`#${id}`).fill(value);
  await page.getByRole('button', { name: 'Create term' }).click();
  await expect(page.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  await page.getByRole('link', { name: 'Cancel', exact: true }).click();
  await expect(unsaved).toHaveAccessibleName('Save in progress');
  await expect(unsaved.getByRole('button', { name: 'Discard changes' })).toHaveCount(0);
  await expect(unsaved.getByRole('button', { name: 'Keep editing' })).toBeFocused();
  await unsaved.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(`${base}terms/new`);
  await page.evaluate(() => window.history.back());
  await expect(unsaved).toHaveAccessibleName('Save in progress');
  await expect(page).toHaveURL(`${base}terms/new`);
  await page.keyboard.press('Escape');
  await expect(unsaved).not.toBeVisible();

  const promptPromise = page.waitForEvent('dialog');
  // Dismissing beforeunload can leave Playwright waiting for a navigation that never occurs.
  const reload = page.reload({ timeout: 1500 }).catch((error) => { if (!error.message.includes('ERR_ABORTED') && error.name !== 'TimeoutError') throw error; });
  const prompt = await promptPromise;
  expect(prompt.type()).toBe('beforeunload');
  await prompt.dismiss();
  await reload;
  await expect(page.locator('#academicYear')).toHaveValue('2026/2027');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'User accounts' }).click();
  await expect(unsaved).toHaveAccessibleName('Save in progress');
  await expect(unsaved.getByRole('button', { name: 'Discard changes' })).toHaveCount(0);
  await expect.poll(() => typeof finishTermSave).toBe('function');
  finishTermSave();
  await expect(page).toHaveURL(`${base}terms`);
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(termWrites).toBe(1);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(`${base}forgot-password`);
    await page.getByLabel('GUC email').fill('student@example.com');
    await page.getByRole('button', { name: 'Send reset code' }).click();
    await expect(page.getByLabel('Reset code')).toBeFocused();
    await page.getByLabel('Reset code').fill('012345');
    await page.getByLabel('New password', { exact: true }).fill('new-password');
    await page.getByLabel('Confirm new password').fill('new-password');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page).toHaveURL(`${base}login`);
    await expect(page.getByRole('heading', { name: 'Sign in to Diwan' })).toBeVisible();
  }
  expect(resets).toBe(2);
  console.log('Chromium passed: native modal focus/Escape/return focus, pending lock, blockers, term pending-save navigation barrier and reload warning, desktop/mobile reset. All APIs mocked.');
} finally {
  await browser?.close();
  await server.close();
}
