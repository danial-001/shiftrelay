// Hosted smoke test: BASE_URL=https://… npx playwright test e2e/smoke.spec.ts --project=chromium
import { expect, test } from '@playwright/test';
import { readAllStations, readBackAll, signUpExample } from './helpers';

test('hosted: health, headers, sign up, acknowledge, sealed edit refused, delete line', async ({ page, request }) => {
  test.setTimeout(300_000); // round trips to the Singapore region
  const health = await request.get('/api/health');
  expect(health.ok()).toBe(true);
  expect((await health.json()).db).toBe('ok');
  const home = await request.get('/');
  for (const h of ['content-security-policy', 'strict-transport-security', 'x-content-type-options', 'referrer-policy']) {
    expect(home.headers()[h], h).toBeTruthy();
  }

  await signUpExample(page, 'Smoke Test');
  await readAllStations(page);
  await readBackAll(page);
  await expect(page.getByTestId('acknowledge')).toBeEnabled();
  await page.getByTestId('acknowledge').click();
  await expect(page.getByTestId('seal-panel')).toBeVisible();
  const status = await page.evaluate(async () => {
    const token = () => document.cookie.split('; ').find((c) => c.startsWith('csrftoken='))!.split('=')[1]!;
    const send = (url: string, body: unknown, method = 'POST') =>
      fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token() }, body: JSON.stringify(body) });
    const me = await (await fetch('/api/auth/me')).json();
    const hannah = me.view_as.find((m: { name: string }) => m.name === 'Hannah Weber');
    const d = await (await fetch('/api/handovers/current')).json();
    await send('/api/auth/view-as', { member_id: hannah.id });
    const r = await send(`/api/entries/${d.entries[0].id}`, { summary: 'x' }, 'PATCH');
    await send('/api/auth/view-as', { member_id: me.real_member.id });
    return r.status;
  });
  expect(status).toBe(409);

  await page.getByRole('link', { name: 'Team' }).click();
  await page.getByLabel(/Type .* to confirm/).fill('Final assembly · Line 3');
  await page.getByRole('button', { name: 'Delete line' }).click();
  await expect(page).toHaveURL(/\/$/);
});
