import { expect, test } from '@playwright/test';
import { flagUrl, openDemoShop, signIn } from '../support/helpers.js';

const FLAG = 'payments-kill-switch';
const SWITCH = 'Enabled in production';

test('a kill switch turned off in production with a comment shows in the audit log and can be reverted', async ({
  page,
}) => {
  await signIn(page);
  const projectId = await openDemoShop(page);

  await page.goto(flagUrl(projectId, FLAG, '?env=production'));
  const toggle = page.getByRole('switch', { name: SWITCH });
  await expect(toggle).toBeChecked();

  // Production will not take the change without a reason.
  await toggle.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(dialog.getByText('A comment is required.')).toBeVisible();

  await dialog.getByRole('textbox', { name: /comment/i }).fill('Incident 42: provider timing out');
  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(toggle).not.toBeChecked();

  // The project audit log has the entry, with the reason.
  await page.goto(`/projects/${projectId}/audit`);
  const events = page.getByRole('list', { name: 'Audit events' });
  await expect(events.getByText('Incident 42: provider timing out').first()).toBeVisible();

  // Revert it from the flag's history.
  await page.goto(flagUrl(projectId, FLAG, '?env=production&tab=history'));
  await page.getByRole('button', { name: 'Revert' }).first().click();
  const revert = page.getByRole('dialog');
  await expect(
    revert.getByRole('heading', { name: 'Revert this change to production?' }),
  ).toBeVisible();
  await revert.getByRole('button', { name: 'Revert' }).click();
  await expect(revert.getByText('A comment is required.')).toBeVisible();
  await revert.getByRole('textbox', { name: /comment/i }).fill('Provider recovered');
  await revert.getByRole('button', { name: 'Revert' }).click();

  await page.goto(flagUrl(projectId, FLAG, '?env=production'));
  await expect(page.getByRole('switch', { name: SWITCH })).toBeChecked();
  await page.goto(`/projects/${projectId}/audit`);
  await expect(page.getByText('Provider recovered').first()).toBeVisible();
});
