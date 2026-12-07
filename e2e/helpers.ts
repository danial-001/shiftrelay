import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const READ_BACK =
  'I have it: hand torque on every car at C-15 until the 07:30 re-calibration passes. Below 115 Nm I stop the line.';
/** Every Stop and Warn station in this morning's example handover, in the order the console lists them. */
export const NEEDS_READ_BACK = ['C-14', 'T-06', 'T-03', 'F-23'];

export function uniqueEmail(tag: string): string {
  return `${tag}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.org`;
}

/** Sign up with the Northgate example. Lands on the line console as Daniel Okafor (incoming morning lead). */
export async function signUpExample(page: Page, name = 'Ava Lindgren'): Promise<string> {
  const email = uniqueEmail('e2e');
  await page.goto('/signup');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
  await page.getByRole('button', { name: 'Open the example plant' }).click();
  await expect(page).toHaveURL(/\/line/, { timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Wheel nut runner' })).toBeVisible();
  return email;
}

export async function expectNoSeriousA11y(page: Page): Promise<void> {
  // Let entrance animations finish first: axe measures contrast on half-faded text as a failure.
  await page.waitForTimeout(1200);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([]);
}

/** Read every station with the keyboard (R marks the station read and jumps to the next unread one). */
export async function readAllStations(page: Page): Promise<void> {
  await page.locator('body').click({ position: { x: 5, y: 400 } });
  const counter = page.getByTestId('read-count');
  for (let i = 0; i < 40; i++) {
    const [done, total] = ((await counter.textContent()) ?? '').split('/').map(Number);
    if (done === total) return;
    await page.keyboard.press('r');
    await page.waitForTimeout(80);
  }
  throw new Error('Could not read every station');
}

export async function readBackAll(page: Page): Promise<void> {
  for (const code of NEEDS_READ_BACK) {
    await page.getByTestId(`station-${code}`).click();
    // Wait until the box belongs to this station before typing (WebKit can be faster than the re-render).
    const box = page.getByLabel(`Read-back for ${code} (needed)`);
    await expect(box).toBeVisible();
    await box.fill(READ_BACK);
    await expect(box).toHaveValue(READ_BACK);
  }
  await expect(page.getByText('Saved')).toBeVisible();
}
