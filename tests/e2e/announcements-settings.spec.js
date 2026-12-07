'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { AnnouncementsPage, SettingsPage } = require('./pages/AnnouncementsSettingsPage');

const SEED = {
  users: [
    { login: 'admin@x', name: 'Адмін Тест', dept: 'IT', role: 'Адмін', password: 'p' },
    { login: 'emp@x', name: 'Співробітник Тест', dept: 'Sales', role: 'Співробітник', password: 'p' },
  ],
  settings: {
    TG_TOKEN: 'mock-tg-token',
    TG_BOT_NAME: 'RamPulsTestBot',
  },
};

test.describe('Announcements and Settings', () => {
  test('Admin creates, pins, and deletes announcement; Employee views it', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const ann = new AnnouncementsPage(page);
    await app.open();

    // Admin creates two announcements, one pinned
    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Оголошення');

    await ann.openNew();
    await ann.fillForm({
      title: 'Звичайна новина',
      category: 'Загальне',
      body: 'Оновлення графіку на тиждень',
      pinned: false,
      notify: false,
    });
    await ann.submit();

    await ann.openNew();
    await ann.fillForm({
      title: 'Важливе закріплене',
      category: 'Важливо',
      body: 'Загальні збори у пʼятницю',
      pinned: true,
      notify: false,
    });
    await ann.submit();

    // Unpinned announcement created after the pinned one, so it is the most
    // recent. Pin priority must still place the pinned card first.
    await ann.openNew();
    await ann.fillForm({
      title: 'Свіжа новина',
      category: 'Загальне',
      body: 'Щойно додано після закріпленого',
      pinned: false,
      notify: false,
    });
    await ann.submit();

    // Pinned card appears first, despite a newer unpinned one
    await expect(ann.section.locator('#annList .ann-card').first()).toContainText('Важливе закріплене');
    await expect(ann.card('Важливе закріплене')).toContainText('Закріплено');

    // Employee sees announcements and has no "+ Додати" button
    await auth.logout();
    await page.reload();
    await auth.login('emp@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Оголошення');
    await expect(ann.section.getByRole('button', { name: '+ Додати' })).toBeHidden();
    await expect(ann.card('Важливе закріплене')).toBeVisible();
    await expect(ann.card('Звичайна новина')).toBeVisible();

    // Admin deletes pinned announcement
    await auth.logout();
    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Оголошення');
    await ann.openEdit('Важливе закріплене');
    await ann.deleteCurrent();
    await expect(ann.section.locator('#annList')).not.toContainText('Важливе закріплене');
  });

  test('toggles theme with reload persistence, generates Telegram code, and saves notification prefs', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const settings = new SettingsPage(page);
    await app.open();

    await auth.login('emp@x', 'p', { remember: true });
    await auth.expectLoggedIn();
    await auth.navigateTo('Налаштування');

    // Toggle theme -> light and verify persistence after reload
    await settings.toggleTheme();
    await expect(page.locator('body')).toHaveClass(/light/);
    await page.reload();
    await auth.expectLoggedIn();
    await expect(page.locator('body')).toHaveClass(/light/);

    // Generate Telegram code
    await auth.navigateTo('Налаштування');
    await settings.generateTgCode();
    const codeText = (await page.locator('#tgCV').textContent()).trim();
    expect(codeText).toMatch(/^[A-Z0-9]{4,}$/);

    // Update notification preferences and verify persistence after reload
    await settings.setNotifPref('Нові коментарі до задач', false);
    await settings.saveNotifPrefs();

    await page.reload();
    await auth.expectLoggedIn();
    await auth.navigateTo('Налаштування');
    await expect(settings.section.getByLabel('Нові коментарі до задач')).not.toBeChecked();
  });

  test('disconnects linked Telegram and persists across reload', async ({ page }) => {
    const linkedSeed = {
      ...SEED,
      users: [
        { login: 'emp@x', name: 'Співробітник Тест', dept: 'Sales', role: 'Співробітник', password: 'p', tgId: '987654321' },
      ],
    };
    const app = await attachHarness(page, linkedSeed);
    const auth = new AuthPage(page);
    const settings = new SettingsPage(page);
    await app.open();

    await auth.login('emp@x', 'p', { remember: true });
    await auth.expectLoggedIn();
    await auth.navigateTo('Налаштування');

    await expect(settings.section.locator('#tgLK')).toBeVisible();
    await settings.disconnectTg();
    await expect(settings.section.getByRole('button', { name: "Отримати код прив'язки" })).toBeVisible();

    await page.reload();
    await auth.expectLoggedIn();
    await auth.navigateTo('Налаштування');
    await expect(settings.section.locator('#tgLK')).toBeHidden();
  });
});
