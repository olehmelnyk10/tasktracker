'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { TasksPage } = require('./pages/TasksPage');

const SEED = {
  users: [
    { login: 'mgr@x', name: 'Керівник Олег', dept: 'Відділ маркетингу', role: 'Керівник', password: 'p' },
    { login: 'ann@x', name: 'Анна Основна', dept: 'Відділ маркетингу', role: 'Співробітник', password: 'p' },
    { login: 'bob@x', name: 'Борис Суміжний', dept: 'Відділ інформаційних технологій', role: 'Співробітник', password: 'p' },
  ],
  tasks: [
    {
      id: 'T-801',
      title: 'Спільна кампанія',
      status: 'В роботі',
      dept: 'Відділ маркетингу',
      executors: ['ann@x'],
      coExec: ['bob@x'],
      author: 'mgr@x',
      deadline: '2027-09-01',
      priority: 'Важливий',
    },
  ],
};

test.describe('Advanced task scenarios (coExecs, cross-dept search, deep-link)', () => {
  test('co-executor sees task in "Мої завдання" and executor filter matches co-executors', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    // Manager filters by coExec (Борис Суміжний) in "Завдання від мене"
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Завдання від мене');

    await tasks.selectExecFilterOption('mine', 'Борис Суміжний');
    await expect(tasks.taskCard('T-801')).toBeVisible();

    // Manager opens new task modal, selects dept Відділ маркетингу, then clicks "Показати з усіх відділів" to find Борис
    await tasks.openNewTaskModal();
    await tasks.fillTaskForm({
      title: 'Крос-віддільна задача',
      dept: 'Відділ маркетингу',
    });
    await tasks.openExecutorDropdown();
    await tasks.searchExecutorDropdown('Борис');
    await tasks.showAllDeptsInExecutorDropdown();
    await tasks.selectExecutorInDropdown('Борис Суміжний');
    await tasks.closeExecutorDropdown();
    await expect(tasks.executorTrigger()).toContainText('Борис Суміжний');
    await tasks.submitTaskForm();

    // Log in as Борис Суміжний -> sees both T-801 (coExec) and new task (exec)
    await auth.logout();
    await auth.login('bob@x', 'p');
    await auth.expectLoggedIn();
    await expect(tasks.taskCard('T-801')).toBeVisible();
    await expect(tasks.taskCard('Крос-віддільна задача')).toBeVisible();
  });

  test('opens task details directly from URL deep-link and handles invalid task link', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);

    // Valid deep-link opens details immediately after login
    await app.open('/#task=T-801');
    await auth.login('ann@x', 'p');
    await auth.expectLoggedIn();

    await expect(tasks.detailsModal).toBeVisible();
    await expect(tasks.detailsModal).toContainText('Спільна кампанія');
    await tasks.closeDetails();

    // Invalid deep-link shows exact error toast, cleans URL, and keeps details modal closed
    await app.open('/#task=T-99999');
    await expect(page.locator('#toasts')).toContainText('Задачу за посиланням не знайдено або вона вам недоступна');
    await expect(page).not.toHaveURL(/#task=/);
    await expect(tasks.detailsModal).toBeHidden();
  });
});
