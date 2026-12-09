'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');

const SEED = {
  users: [
    { login: 'admin@x', name: 'Адмін Тест', dept: 'IT', role: 'Адмін', password: 'p' },
    { login: 'dir@x', name: 'Директор Тест', dept: 'Керівництво', role: 'Дирекція', password: 'p' },
    { login: 'mgr@x', name: 'Керівник Тест', dept: 'Sales', role: 'Керівник', password: 'p' },
    { login: 'emp@x', name: 'Співробітник Тест', dept: 'Sales', role: 'Співробітник', password: 'p' },
    { login: 'off@x', name: 'Звільнений Тест', dept: 'Sales', role: 'Співробітник', password: 'p', active: false },
  ],
};

test.describe('Auth and role-based access', () => {
  test('shows error on wrong password and deactivated account', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    await app.open();

    await auth.login('emp@x', 'wrong-pass');
    await expect(auth.errorBox).toBeVisible();
    await expect(auth.errorBox).toContainText(/парол/i);

    await auth.login('off@x', 'p');
    await expect(auth.errorBox).toBeVisible();
    await expect(auth.errorBox).toContainText(/деактивов/i);
  });

  test('enforces tab visibility for Співробітник, Керівник, and Адмін', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    await app.open();

    // Співробітник
    await auth.login('emp@x', 'p');
    await auth.expectLoggedIn();
    await expect(auth.navButton('Мої завдання')).toBeVisible();
    await expect(auth.navButton('Графік')).toBeVisible();
    await expect(auth.navButton('База знань')).toBeVisible();
    await expect(auth.navButton('Оголошення')).toBeVisible();
    await expect(auth.navButton('Налаштування')).toBeVisible();
    await expect(auth.navButton('Архів')).toBeHidden();
    await expect(auth.navButton('Завдання від мене')).toBeHidden();
    await expect(auth.navButton('Всі завдання')).toBeHidden();
    await expect(auth.navButton('Аналітика')).toBeHidden();
    await expect(auth.navButton('Адмін')).toBeHidden();
    await auth.logout();

    // Керівник
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await expect(auth.navButton('Завдання від мене')).toBeVisible();
    await expect(auth.navButton('Всі завдання')).toBeVisible();
    await expect(auth.navButton('Архів')).toBeVisible();
    await expect(auth.navButton('Аналітика')).toBeVisible();
    await expect(auth.navButton('Адмін')).toBeHidden();
    await auth.logout();

    // Дирекція (starts on "Завдання від мене", no Архів/Всі завдання/Адмін)
    await auth.login('dir@x', 'p');
    await auth.expectLoggedIn();
    await expect(page.locator('#tab-mine')).toBeVisible();
    await expect(auth.navButton('Завдання від мене')).toBeVisible();
    await expect(auth.navButton('Мої завдання')).toBeVisible();
    await expect(auth.navButton('Аналітика')).toBeVisible();
    await expect(auth.navButton('Архів')).toBeHidden();
    await expect(auth.navButton('Всі завдання')).toBeHidden();
    await expect(auth.navButton('Адмін')).toBeHidden();
    await auth.logout();

    // Адмін
    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await expect(auth.navButton('Завдання від мене')).toBeVisible();
    await expect(auth.navButton('Всі завдання')).toBeVisible();
    await expect(auth.navButton('Аналітика')).toBeVisible();
    await expect(auth.navButton('Адмін')).toBeVisible();
  });

  test('persists session across page.reload() and clears on logout', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    await app.open();

    await auth.login('mgr@x', 'p', { remember: true });
    await auth.expectLoggedIn();
    await expect(page.locator('#pcNm')).toHaveText('Керівник Тест');

    await page.reload();
    await auth.expectLoggedIn();
    await expect(page.locator('#pcNm')).toHaveText('Керівник Тест');

    await auth.logout();
    await page.reload();
    await auth.expectAuthVisible();
  });
});
