import { expect, test } from '@playwright/test';

// If this fails, nothing else in the suite means anything: the stack did not start.
test('the app, the API behind its proxy and the seeded demo user are all up', async ({
  page,
  request,
}) => {
  expect((await request.get('/api/v1/auth/me')).status()).toBe(401);

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Email' }).fill('demo@switchyard.dev');
  await page.getByLabel('Password').fill('demo-password-123');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Demo Shop/ })).toBeVisible();
});
