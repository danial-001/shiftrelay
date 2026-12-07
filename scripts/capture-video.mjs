/* global window */
// Captures the real app for the story video: 1920×1080 screenshots at 2× pixel density, plus the on-screen
// position of every element the camera moves to. Run against a LOCAL server started with
// SHIFTRELAY_DEMO_CLOCK=2026-12-07T05:04:30+00:00 so the handover happens at 06:04 plant time (Europe/Berlin).
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3291';
if (!/127\.0\.0\.1|localhost/.test(base)) throw new Error('Capture from a local server only.');
const out = 'video/public/shots';
await mkdir(out, { recursive: true });
const clock = new Date(process.env.BROWSER_CLOCK ?? '2026-12-07T05:04:40Z');
const READ_BACKS = {
  'T-06': 'Marcus fits the new nozzle at 08:00. Two skips in a row and I stop T-06.',
  'T-03': 'I call logistics at 07:00. No truck at gate 4 by 07:15, we open the 2 spare boxes.',
  'F-23': 'Chloe inspects the 12 held cars at 10:00. More than 20 on hold and I call the plant manager.',
  'C-14': 'I have C-14: hand torque on every car at C-15 until the 07:30 re-calibration passes. Below 115 Nm I stop the line.',
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
page.setDefaultTimeout(90_000);
// Shift only the wall clock (Date). Animation timing (performance.now, requestAnimationFrame) stays real.
await page.addInitScript((target) => {
  const Real = Date;
  const offset = target - Real.now();
  class ShiftedDate extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(Real.now() + offset);
    }
    static now() {
      return Real.now() + offset;
    }
  }
  window.Date = ShiftedDate;
}, clock.getTime());
page.on('pageerror', (e) => console.log('pageerror:', e.message));

const boxes = {};
const selectors = {
  topbar: '.topbar', shiftbar: '.shiftbar', due: '[data-testid="due"]', linemap: '.linemap', mapC14: '[data-testid="map-C-14"]',
  list: '.pane-list', cardC14: '[data-testid="station-C-14"]', cardT06: '[data-testid="station-T-06"]', detail: '.pane-detail',
  head: '.dh', summary: '.summary', chart: '.chart', actions: '.pane-detail .box:has(.actions-row)', stuck: '.dh .tag-carried',
  trail: 'section[aria-label="Carried across shifts"]', ifthen: '.ifthen', sign: '.sign', rblist: '.rb-list', readcount: '[data-testid="read-count"]',
  markread: '[data-testid="mark-read"]', readback: '[data-testid="readback"]', ack: '[data-testid="acknowledge"]', hint: '[data-testid="ack-hint"]',
  seal: '[data-testid="seal-panel"]', hash: '[data-testid="seal-hash"]', correction: '[data-testid="correction"]',
  verify: '[data-testid="verify-result"]', timeline: '.page-inner', stats: '.page-inner .grid-2', mostcarried: '.page-inner section.card',
  form: '.auth-form', hero: '.auth-hero h1', steps: '.steps',
};

async function shot(name) {
  await page.waitForTimeout(1600); // let Motion settle
  await page.mouse.move(1915, 1075);
  await page.screenshot({ path: `${out}/${name}.png` });
  const found = {};
  for (const [key, sel] of Object.entries(selectors)) {
    const el = page.locator(sel).last();
    if ((await el.count()) && (await el.isVisible())) {
      const b = await el.boundingBox();
      if (b) found[key] = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
    }
  }
  boxes[name] = found;
  console.log('captured', name);
}

await page.goto(`${base}/`, { waitUntil: 'networkidle' });
await shot('signin');

await page.goto(`${base}/signup`, { waitUntil: 'networkidle' });
await page.getByLabel('Your name').fill('Ava Lindgren');
await page.getByLabel('Work email').fill(`video.${Date.now()}@example.org`);
await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
await page.getByRole('button', { name: 'Open the example plant' }).click();
await page.waitForURL(/\/line/);
await page.getByRole('heading', { name: 'Wheel nut runner' }).waitFor();
await shot('console-0');

await page.mouse.click(1900, 1060);
for (let i = 1; i <= 5; i++) {
  await page.keyboard.press('r');
  await page.waitForTimeout(400);
  if (i === 2 || i === 4) await shot(`console-read-${i}`);
}
await page.getByTestId('station-C-14').click();
await shot('console-read');
for (const [code, text] of Object.entries(READ_BACKS)) {
  await page.getByTestId(`station-${code}`).click();
  await page.getByTestId('readback').fill(text);
}
await page.getByText('Saved').waitFor();
await page.getByTestId('ack-hint').filter({ hasText: 'Ready to sign' }).waitFor();
await shot('console-ready');

await page.getByTestId('acknowledge').click();
await page.getByTestId('seal-panel').waitFor();
await shot('console-sealed');
// The video's "refused edit" card must show the same time as the sealed plate.
boxes.meta = { ackTime: /at (\d\d:\d\d)/.exec((await page.getByTestId('seal-panel').textContent()) ?? '')?.[1] ?? '06:05' };

await page.getByTestId('add-correction').click();
await page.getByTestId('correction-text').fill('Spindle 3 read 116 Nm at 05:00, not 114 Nm.');
await page.getByTestId('save-correction').click();
await page.getByTestId('correction').last().waitFor();
await page.waitForTimeout(4000);
await shot('console-corrected');

await page.goto(`${base}/history`, { waitUntil: 'networkidle' });
await page.getByTestId('verify').click();
await page.getByTestId('verify-result').waitFor();
await shot('history');

await page.goto(`${base}/insights`, { waitUntil: 'networkidle' });
await shot('insights');

await writeFile(`${out}/boxes.json`, JSON.stringify(boxes, null, 2));
await browser.close();
console.log('done');
