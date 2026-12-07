import { expect, test } from '@playwright/test';
import { expectNoSeriousA11y, READ_BACK, readAllStations, readBackAll, signUpExample } from './helpers';

test.describe.configure({ mode: 'serial', timeout: 300_000 }); // full shift changes; this PC is slow

test('take the line: read every station, read back, acknowledge, seal, correct', async ({ page }) => {
  await signUpExample(page);
  await expect(page.getByTestId('viewing-as')).toContainText('DANIEL OKAFOR');
  // C-14 opens first, with the stuck action, the trail that explains it and the torque chart.
  await expect(page.getByText('Stuck 4×').first()).toBeVisible();
  await expect(page.getByText(/Why it says stuck 4×/i)).toBeVisible();
  await expect(page.getByRole('img', { name: /Wheel nut torque, last 48 hours/ })).toBeVisible();
  await expectNoSeriousA11y(page);

  const ack = page.getByTestId('acknowledge');
  await expect(ack).toBeDisabled();
  await expect(page.getByTestId('ack-hint')).toHaveText('5 stations still to read. Next: C-14.');

  await readAllStations(page);
  await expect(page.getByTestId('ack-hint')).toHaveText('C-14 needs a read-back.');
  await expect(ack).toBeDisabled();

  await readBackAll(page);
  await expect(page.getByTestId('ack-hint')).toHaveText('All 5 stations read. Ready to sign.');
  await expect(ack).toBeEnabled();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');

  const seal = page.getByTestId('seal-panel');
  await expect(seal).toBeVisible();
  await expect(seal).toContainText('Daniel Okafor');
  await expect(page.getByTestId('seal-hash')).toContainText('chain ✓ 21 handovers');

  // Even the author (Hannah) can't change her signed entry: the database refuses, with a plain message.
  const res = await page.evaluate(async () => {
    const token = () => document.cookie.split('; ').find((c) => c.startsWith('csrftoken='))!.split('=')[1]!;
    const send = (url: string, body: unknown, method = 'POST') =>
      fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token() }, body: JSON.stringify(body) });
    const me = await (await fetch('/api/auth/me')).json();
    const hannah = me.view_as.find((m: { name: string }) => m.name === 'Hannah Weber');
    const daniel = me.view_as.find((m: { name: string }) => m.name === 'Daniel Okafor');
    const d = await (await fetch('/api/handovers/current')).json();
    await send('/api/auth/view-as', { member_id: hannah.id });
    const r = await send(`/api/entries/${d.entries[0].id}`, { summary: 'rewritten after signing' }, 'PATCH');
    await send('/api/auth/view-as', { member_id: daniel.id });
    return { status: r.status, body: await r.json() };
  });
  expect(res.status).toBe(409);
  expect(res.body.error.message).toMatch(/can't be changed\. Add a correction instead\./);

  // A correction is added under the original.
  await page.getByTestId('station-C-14').click();
  await page.getByTestId('add-correction').click();
  await page.getByTestId('correction-text').fill('Spindle 3 read 116 Nm at 05:00, not 114 Nm.');
  await page.getByTestId('save-correction').click();
  await expect(page.getByTestId('correction').last()).toContainText('Spindle 3 read 116 Nm');
  await expect(page.getByTestId('correction').last()).toContainText('the signed text above is kept');
  await expect(page.getByTestId('summary')).toContainText('3% low');
});

test('acknowledge is blocked without a read-back, and the message names the station', async ({ page }) => {
  await signUpExample(page, 'Noah Berg');
  await readAllStations(page);
  await page.getByTestId('station-C-14').click();
  await page.getByLabel('Read-back for C-14 (needed)').fill(READ_BACK);
  await expect(page.getByText('Saved')).toBeVisible();
  await page.getByTestId('readback').fill('');
  await expect(page.getByText('Saved')).toBeVisible();
  await expect(page.getByTestId('ack-hint')).toHaveText('C-14 needs a read-back.');
  await expect(page.getByTestId('acknowledge')).toBeDisabled();
  // Straight to the API: refused with the station named.
  const res = await page.evaluate(async () => {
    const d = await (await fetch('/api/handovers/current')).json();
    const token = document.cookie.split('; ').find((c) => c.startsWith('csrftoken='))!.split('=')[1]!;
    const r = await fetch(`/api/handovers/${d.handover.id}/acknowledge`, { method: 'POST', headers: { 'X-CSRFToken': token } });
    return { status: r.status, body: await r.json() };
  });
  expect(res.status).toBe(422);
  expect(res.body.error.message).toBe('C-14 needs a read-back before you can acknowledge.');
});

test('handovers verify the chain; trends show numbers; hand over the next shift', async ({ page }) => {
  await signUpExample(page, 'Mia Laurent');
  await page.getByRole('link', { name: 'Handovers' }).click();
  await expect(page.getByTestId('history-item').first()).toBeVisible();
  await page.getByTestId('verify').click();
  await expect(page.getByTestId('verify-result')).toContainText('20 handovers, chain intact');
  await expectNoSeriousA11y(page);

  await page.getByRole('link', { name: 'Trends' }).click();
  await expect(page.getByText('Re-calibrate the nutrunner with the tool supplier')).toBeVisible();
  await expect(page.getByTestId('stat').first()).toHaveText('20');
  await expectNoSeriousA11y(page);

  await page.getByRole('link', { name: 'Team' }).click();
  await expect(page.getByRole('heading', { name: 'People & roles' })).toBeVisible();
  await expectNoSeriousA11y(page);

  // Take this morning's handover so the morning shift can hand over later.
  await page.getByRole('link', { name: 'Line', exact: true }).click();
  await readAllStations(page);
  await readBackAll(page);
  await expect(page.getByTestId('acknowledge')).toBeEnabled();
  await page.getByTestId('acknowledge').click();
  await expect(page.getByTestId('seal-panel')).toBeVisible();

  await page.getByRole('link', { name: 'Hand over', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Open issues · 5' })).toBeVisible();
  await page.getByTestId('summary-input').fill('Supplier re-calibrated the nutrunner at 07:40. Readings back to 124 Nm.');
  await page.getByTestId('new-action').fill('Check torque on the next 10 cars');
  await page.getByTestId('new-action-owner').selectOption({ label: 'Chloe Martin' });
  await page.getByTestId('new-action-due').fill('09:00');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await expect(page.getByText('Check torque on the next 10 cars')).toBeVisible();
  await expectNoSeriousA11y(page);
  await page.getByTestId('hand-over').click();
  await expect(page).toHaveURL(/\/history\/\d+/);
  await expect(page.getByText('Waiting for the next lead').first()).toBeVisible();
});

test('the console works on a phone without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signUpExample(page, 'Leo Varga');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Stations', exact: true }).click();
  await expect(page.getByTestId('station-T-06')).toBeVisible();
  await page.getByTestId('station-T-06').click();
  await expect(page.getByRole('heading', { name: 'Glazing robot' })).toBeVisible();
});
