// Regenerates the README screenshots: node scripts/screenshots.mjs [base-url]
// Run it against a local stack seeded with `npm run seed` (it signs in as the public demo user).
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5173';
const out = 'docs/images';
const channel = process.env.E2E_BROWSER_CHANNEL ?? 'chrome';

const browser = await chromium.launch({ channel });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
const settle = (ms = 900) => page.waitForTimeout(ms); // let entrance animations finish

await page.goto(`${base}/login`);
await settle();
await page.screenshot({ path: `${out}/login.png` });

await page.getByRole('textbox', { name: 'Email' }).fill('demo@switchyard.dev');
await page.getByRole('textbox', { name: 'Password' }).fill('demo-password-123');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByRole('heading', { name: 'Projects' }).waitFor();

const projectId = await page.evaluate(async () => {
  const res = await fetch('/api/v1/projects', { credentials: 'include' });
  return (await res.json()).data[0].id;
});

await page.goto(`${base}/projects/${projectId}`);
await page.getByRole('table').waitFor();
await settle(1500); // the summary numbers count up once
await page.screenshot({ path: `${out}/dashboard.png` });

await page.setViewportSize({ width: 1440, height: 1200 }); // tall enough to show a rule and the default rule
await page.goto(`${base}/projects/${projectId}/flags/free-shipping-threshold`);
await page.getByRole('tab', { name: 'Targeting' }).waitFor();
await settle();
await page.screenshot({ path: `${out}/targeting.png` });

await page.setViewportSize({ width: 1440, height: 1250 }); // room for the expanded trace and bucket bar
await page.goto(`${base}/projects/${projectId}/playground`);
await page.getByRole('button', { name: 'Indian user' }).click();
await page.getByRole('button', { name: 'Evaluate' }).click();
await page.getByRole('list', { name: 'Evaluation results' }).waitFor();
await page.getByRole('button', { name: /homepage-hero/ }).click();
await settle(1500);
await page.screenshot({ path: `${out}/playground.png` });

await page.setViewportSize({ width: 1440, height: 1000 });
await page.goto(`${base}/projects/${projectId}/flags/homepage-hero?tab=simulator`);
await page.getByRole('button', { name: 'Run simulation' }).click();
await page.getByText(/Chi-square/).waitFor();
await page.getByText(/Chi-square/).scrollIntoViewIfNeeded();
await settle(1000);
await page.screenshot({ path: `${out}/simulator.png` });

await browser.close();
console.log(`Wrote screenshots to ${out}/`);
