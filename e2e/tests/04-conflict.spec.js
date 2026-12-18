import { expect, test } from '@playwright/test';
import { flagUrl, openDemoShop, reviewAndSave, signIn } from '../support/helpers.js';

const FLAG = 'homepage-hero';

test('two tabs: the second save is refused with a conflict banner, and reapplying keeps both changes', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  await signIn(first);
  const projectId = await openDemoShop(first);
  const url = flagUrl(projectId, FLAG, '?env=development');
  await first.goto(url);

  // The second tab opens the same config, at the same version.
  const second = await context.newPage();
  await second.goto(url);
  await expect(second.getByRole('textbox', { name: 'Targeting keys for bold' })).toBeVisible();

  // The first tab saves an individual target.
  await first.getByRole('textbox', { name: 'Targeting keys for bold' }).fill('alice');
  await first.keyboard.press('Enter');
  await reviewAndSave(first);
  await expect(first.getByText('Changes saved')).toBeVisible();

  // The second tab, still on the old version, saves a different change: the off variation.
  await second.getByRole('combobox', { name: 'Off variation' }).selectOption('bold');
  await reviewAndSave(second);

  const banner = second.getByRole('alert').filter({ hasText: 'Someone else changed this' });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('demo@switchyard.dev');
  await expect(banner).toContainText('Your changes have not been saved.');
  // Nothing was thrown away: the draft is still there, and can go on top of their version.
  await expect(second.getByRole('combobox', { name: 'Off variation' })).toHaveValue('bold');
  await banner.getByRole('button', { name: 'Reapply mine on top' }).click();
  await expect(second.getByText('alice', { exact: true })).toBeVisible();
  await reviewAndSave(second);
  await expect(second.getByText('Changes saved')).toBeVisible();

  // Both changes survived.
  await second.reload();
  await expect(second.getByText('alice', { exact: true })).toBeVisible();
  await expect(second.getByRole('combobox', { name: 'Off variation' })).toHaveValue('bold');
  await context.close();
});
