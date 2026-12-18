import { expect, test } from '@playwright/test';
import { uniqueEmail } from '../support/helpers.js';

test('a visitor registers, creates a project and sees each SDK key exactly once', async ({
  page,
}) => {
  await page.goto('/register');
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('new-user'));
  await page.getByLabel('Password').fill('a-long-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();

  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Onboarding Co');
  await page.getByRole('button', { name: 'Create project' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Onboarding Co is ready' })).toBeVisible();
  await expect(dialog.getByRole('alert')).toContainText('shown only once');
  const developmentKey = (
    await dialog.getByLabel('development SDK key', { exact: true }).textContent()
  ).trim();
  const productionKey = (
    await dialog.getByLabel('production SDK key', { exact: true }).textContent()
  ).trim();
  expect(developmentKey).toMatch(/^sy_dev_/);
  expect(productionKey).toMatch(/^sy_prod_/);
  expect(developmentKey).not.toBe(productionKey);

  await dialog.getByRole('button', { name: 'I have saved my keys' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f]{24}$/);
  const projectId = page.url().split('/').pop();

  // Gone for good: neither the settings page nor a reload shows the full key again.
  await page.goto(`/projects/${projectId}/settings`);
  await expect(page.getByRole('heading', { name: /settings/i }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(developmentKey)).toHaveCount(0);
  await expect(page.getByText(productionKey)).toHaveCount(0);
  await expect(page.getByText(developmentKey.slice(0, 11), { exact: false }).first()).toBeVisible();
});
