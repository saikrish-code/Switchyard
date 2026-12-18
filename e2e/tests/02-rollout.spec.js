import { expect, test } from '@playwright/test';
import { flagUrl, openDemoShop, reviewAndSave, signIn } from '../support/helpers.js';

// These three tests are one story told in order (create, ask the Playground, ramp), so they share a
// flag and run one after another.
test.describe.configure({ mode: 'serial' });

const FLAG = 'e2e-rollout';
let projectId;

test.beforeEach(async ({ page }) => {
  await signIn(page);
  projectId ??= await openDemoShop(page);
});

test('create a flag, add a rule and a 10% rollout, and save', async ({ page }) => {
  await page.goto(`/projects/${projectId}`);
  await page.getByRole('button', { name: 'Create flag' }).click();

  const dialog = page.getByRole('dialog', { name: 'Create flag' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('E2E rollout');
  await dialog.getByRole('textbox', { name: 'Key' }).fill(FLAG);
  await dialog.getByRole('button', { name: 'Create flag' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('link', { name: 'E2E rollout' })).toBeVisible();

  await page.goto(flagUrl(projectId, FLAG, '?env=development'));
  await expect(page.getByRole('switch', { name: 'Enabled in development' })).toBeVisible();

  // Rule 1: people in India get the new experience.
  await page.getByRole('button', { name: 'Add rule' }).click();
  await page.getByRole('textbox', { name: 'Rule 1 clause 1: attribute' }).fill('country');
  await page.getByRole('textbox', { name: 'Rule 1 clause 1: values' }).fill('IN');
  await page.keyboard.press('Enter');

  // Everyone else: 10% of them get it.
  await page
    .getByRole('group', { name: 'Default rule: what to serve' })
    .getByRole('button', {
      name: 'Percentage rollout',
    })
    .click();
  await page.getByRole('spinbutton', { name: 'Default rule: true percent' }).fill('10');
  await expect(page.getByRole('spinbutton', { name: 'Default rule: false percent' })).toHaveValue(
    '90',
  );

  await reviewAndSave(page);
  await expect(page.getByText('Changes saved')).toBeVisible();

  // The flag starts disabled everywhere (SPEC D5), so turn it on in development to try it.
  await page.getByRole('switch', { name: 'Enabled in development' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('switch', { name: 'Enabled in development' })).toBeChecked();

  // What was saved is what comes back after a reload.
  await page.reload();
  await expect(page.getByRole('spinbutton', { name: 'Default rule: true percent' })).toHaveValue(
    '10',
  );
  await expect(page.getByRole('textbox', { name: 'Rule 1 clause 1: attribute' })).toHaveValue(
    'country',
  );
});

test('the Playground explains a targeting match and a rollout split', async ({ page }) => {
  await page.goto(`/projects/${projectId}/playground`);
  await page.getByRole('main').getByLabel('Environment').selectOption('development');

  const evaluate = async (context) => {
    await page.getByRole('textbox', { name: 'Context (JSON)' }).fill(JSON.stringify(context));
    await page.getByRole('button', { name: 'Evaluate' }).click();
    const row = page.getByRole('button', { name: /E2E rollout|e2e-rollout/ });
    await expect(row).toBeVisible();
    if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
    // Only this flag's own result: the seeded flags are evaluated too, and some of them match as well.
    return page
      .getByRole('list', { name: 'Evaluation results' })
      .getByRole('listitem')
      .filter({ has: row })
      .first();
  };

  // Matches rule 1 (country is IN).
  const matched = await evaluate({ targetingKey: 'user-1', country: 'IN' });
  await expect(matched.getByText('Targeting match').first()).toBeVisible();
  await expect(matched.getByText(/^Passed:/).first()).toBeVisible();

  // Matches no rule, so the 10% rollout decides, and the trace shows the bucket it used.
  const split = await evaluate({ targetingKey: 'user-1', country: 'US' });
  await expect(split.getByText('Rollout split').first()).toBeVisible();
  await expect(split.getByRole('img', { name: /^Bucket \d+ of 10000/ })).toBeVisible();
});

test('ramp the rollout from 10% to 25%, and the new split is what is saved', async ({ page }) => {
  await page.goto(flagUrl(projectId, FLAG, '?env=development'));
  const box = page.getByRole('spinbutton', { name: 'Default rule: true percent' });
  await expect(box).toHaveValue('10');

  await box.fill('25');
  await expect(page.getByRole('spinbutton', { name: 'Default rule: false percent' })).toHaveValue(
    '75',
  );
  await reviewAndSave(page);
  await expect(page.getByText('Changes saved')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('spinbutton', { name: 'Default rule: true percent' })).toHaveValue(
    '25',
  );

  // The change is on record: who, and what it changed.
  await page.goto(flagUrl(projectId, FLAG, '?env=development&tab=history'));
  await expect(page.getByText('demo@switchyard.dev').first()).toBeVisible();
});
