'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { TasksPage } = require('./pages/TasksPage');

function isoOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const SEED = {
  users: [
    { login: 'mgr@x', name: 'Керівник Олег', dept: 'Sales', role: 'Керівник', password: 'p' },
    { login: 'ann@x', name: 'Анна Коваль', dept: 'Sales', role: 'Співробітник', password: 'p' },
    { login: 'bob@x', name: 'Борис Мельник', dept: 'IT', role: 'Співробітник', password: 'p' },
  ],
  tasks: [
    {
      id: 'T-101',
      title: 'Прострочений звіт',
      status: 'В роботі',
      dept: 'Sales',
      executors: ['mgr@x', 'ann@x'],
      author: 'mgr@x',
      deadline: isoOffsetDays(-5),
      priority: 'Критичний',
    },
    {
      id: 'T-102',
      title: 'Дзвінок клієнту',
      status: 'Нова',
      dept: 'Sales',
      executors: ['mgr@x', 'bob@x'],
      author: 'mgr@x',
      deadline: isoOffsetDays(0),
      priority: 'Середній',
    },
    {
      id: 'T-103',
      title: 'Оновлення сервера',
      status: 'В роботі',
      dept: 'IT',
      executors: ['bob@x'],
      author: 'mgr@x',
      deadline: '',
      priority: 'Низький',
    },
  ],
};

test.describe('Filters and search', () => {
  test('filters by title/ID search, status chips, deadline, and priority', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();

    // Search by title
    await tasks.searchInActiveTab('Прострочений');
    await expect(tasks.taskCard('T-101')).toBeVisible();
    await expect(tasks.taskCard('T-102')).toBeHidden();

    // Clear search and search by ID
    await tasks.clearSearchInActiveTab();
    await expect(tasks.taskCard('T-102')).toBeVisible();
    await tasks.searchInActiveTab('T-102');
    await expect(tasks.taskCard('T-102')).toBeVisible();
    await expect(tasks.taskCard('T-101')).toBeHidden();
    await tasks.clearSearchInActiveTab();

    // Filter by deadline: overdue
    await tasks.filterExecByDeadline('overdue');
    await expect(tasks.taskCard('T-101')).toBeVisible();
    await expect(tasks.taskCard('T-102')).toBeHidden();

    // Filter by deadline: today
    await tasks.filterExecByDeadline('today');
    await expect(tasks.taskCard('T-102')).toBeVisible();
    await expect(tasks.taskCard('T-101')).toBeHidden();
    await tasks.filterExecByDeadline('');

    // Filter by priority
    await tasks.filterExecByPriority('Критичний');
    await expect(tasks.taskCard('T-101')).toBeVisible();
    await expect(tasks.taskCard('T-102')).toBeHidden();
    await tasks.filterExecByPriority('');

    // Status chip (available to Керівник)
    await tasks.selectExecStatusChip('Нові');
    await expect(tasks.taskCard('T-102')).toBeVisible();
    await expect(tasks.taskCard('T-101')).toBeHidden();
    await tasks.selectExecStatusChip('Всі');
  });

  test('executor filter in "Від мене" and "Всі" keeps independent state, aria-pressed, and resets cleanly', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();

    // In "Завдання від мене": select Анна Коваль
    await auth.navigateTo('Завдання від мене');
    await tasks.openExecFilter('mine');
    await tasks.searchExecFilter('mine', 'Анна');
    await tasks.selectExecFilterOption('mine', 'Анна Коваль');

    await expect(tasks.execFilterTrigger('mine')).toContainText('Анна Коваль');
    await expect(tasks.taskCard('T-101')).toBeVisible();
    await expect(tasks.taskCard('T-102')).toBeHidden();
    await expect(tasks.taskCard('T-103')).toBeHidden();

    // Re-open dropdown and verify aria-pressed="true" on Анна Коваль
    await tasks.openExecFilter('mine');
    await expect(
      tasks.execFilterDrop('mine').locator('.exi').filter({ hasText: 'Анна Коваль' })
    ).toHaveAttribute('aria-pressed', 'true');
    await tasks.execFilterTrigger('mine').click();

    // Switch to "Всі завдання": should still be "Всі виконавці" (independent state)
    await auth.navigateTo('Всі завдання');
    await expect(tasks.execFilterTrigger('all')).toContainText('Всі виконавці');
    await expect(tasks.taskCard('T-103')).toBeVisible();

    // Select Борис Мельник in "Всі завдання"
    await tasks.selectExecFilterOption('all', 'Борис Мельник');
    await expect(tasks.execFilterTrigger('all')).toContainText('Борис Мельник');
    await expect(tasks.taskCard('T-102')).toBeVisible();
    await expect(tasks.taskCard('T-103')).toBeVisible();
    await expect(tasks.taskCard('T-101')).toBeHidden();

    // Reset "Всі завдання" back to "Всі виконавці"
    await tasks.selectExecFilterOption('all', 'Всі виконавці');
    await expect(tasks.execFilterTrigger('all')).toContainText('Всі виконавці');
    await expect(tasks.taskCard('T-101')).toBeVisible();

    // Back to "Завдання від мене": Анна Коваль selection is preserved
    await auth.navigateTo('Завдання від мене');
    await expect(tasks.execFilterTrigger('mine')).toContainText('Анна Коваль');
  });
});
