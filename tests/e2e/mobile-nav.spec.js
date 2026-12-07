'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');

test.use({ viewport: { width: 390, height: 844 } });

const SEED = {
  users: [
    { login: 'admin@x', name: 'Адмін Моб', dept: 'IT', role: 'Адмін', password: 'p' },
    { login: 'emp@x', name: 'Працівник Моб', dept: 'Sales', role: 'Співробітник', password: 'p' },
  ],
};

test.describe('Mobile navigation', () => {
  test('navigates via bottom bar and "Ще" menu with role filtering and Escape close', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    await app.open();

    // Staff mobile nav: Задачі, Новини, Графік, Ще
    await auth.login('emp@x', 'p');
    await auth.expectLoggedIn();

    const mnav = page.locator('#mnav');
    await expect(mnav).toBeVisible();
    await expect(mnav.getByRole('button', { name: 'Новини' })).toBeVisible();
    await expect(mnav.getByRole('button', { name: 'Графік' })).toBeVisible();

    const moreBtn = page.getByRole('button', { name: 'Ще розділи' });
    await moreBtn.click();
    const moreMenu = page.getByRole('dialog', { name: 'Інші розділи' });
    await expect(moreMenu).toBeVisible();
    await expect(moreBtn).toHaveAttribute('aria-expanded', 'true');

    // Staff should only see База знань, Оголошення, Налаштування in "Ще"
    await expect(moreMenu.getByRole('button', { name: 'База знань' })).toBeVisible();
    await expect(moreMenu.getByRole('button', { name: 'Налаштування' })).toBeVisible();
    await expect(moreMenu.getByRole('button', { name: 'Адмін' })).toBeHidden();
    await expect(moreMenu.getByRole('button', { name: 'Аналітика' })).toBeHidden();

    // Escape closes mobile more menu
    await page.keyboard.press('Escape');
    await expect(moreMenu).toBeHidden();
    await expect(moreBtn).toHaveAttribute('aria-expanded', 'false');

    // Navigate via "Ще" -> База знань
    await moreBtn.click();
    await moreMenu.getByRole('button', { name: 'База знань' }).click();
    await expect(moreMenu).toBeHidden();
    await expect(page.locator('#tab-info')).toBeVisible();

    // Mobile header logout -> Admin sees Адмін in "Ще"
    await page.locator('.mhd-out').click();
    await auth.expectAuthVisible();
    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();

    await moreBtn.click();
    await expect(moreMenu.getByRole('button', { name: 'Адмін' })).toBeVisible();
    await moreMenu.getByRole('button', { name: 'Адмін' }).click();
    await expect(page.locator('#tab-admin')).toBeVisible();
  });
});
