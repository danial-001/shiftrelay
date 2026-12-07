import { expect, test } from '@playwright/test';
import { expectNoSeriousA11y } from './helpers';

test('sign-in page states the problem, credits the photo and passes axe', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /At 06:00 the night lead goes home/ })).toBeVisible();
  await expect(page.getByText('Read back', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lenny Kuhne' })).toHaveAttribute('href', 'https://unsplash.com/@lennykuhne');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(/are made up/)).toBeVisible();
  await expectNoSeriousA11y(page);
});

test('wrong password shows a plain message', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Work email').fill(`nobody.${Date.now()}.${test.info().project.name}@example.org`);
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText("That email and password don't match.");
});

test('no horizontal scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
