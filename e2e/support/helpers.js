import { expect } from '@playwright/test';

// The demo account `npm run seed` creates, which every run's fresh database starts with.
export const DEMO = { email: 'demo@switchyard.dev', password: 'demo-password-123' };

// The app is reached through Vite (same origin, ADR 004). The SDK API is for servers, so it is called directly.
export const API_ORIGIN = 'http://localhost:4000';

export const uniqueEmail = (label) =>
  `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

export async function signIn(page, { email, password } = DEMO) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
}

/** Opens the seeded "Demo Shop" from the projects list and returns its id. */
export async function openDemoShop(page) {
  await page.goto('/projects');
  await page.getByRole('link', { name: /Demo Shop/ }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f]{24}$/);
  return page.url().split('/').pop();
}

export const flagUrl = (projectId, flagKey, query = '') =>
  `/projects/${projectId}/flags/${flagKey}${query}`;

/** Opens Review & save, optionally writes a comment, and confirms. */
export async function reviewAndSave(page, comment) {
  await page.getByRole('button', { name: 'Review & save' }).click();
  const dialog = page.getByRole('dialog');
  if (comment) await dialog.getByRole('textbox', { name: /comment/i }).fill(comment);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
}
