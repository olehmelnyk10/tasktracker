'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { TasksPage } = require('./pages/TasksPage');
const { AdminPage } = require('./pages/AdminPage');

const SEED = {
  users: [
    { login: 'admin@x', name: 'Адмін', dept: 'Відділ інформаційних технологій', role: 'Адмін', password: 'p' },
    { login: 'ann@x', name: 'Анна Виконавець', dept: 'Відділ маркетингу', role: 'Співробітник', password: 'p' },
    { login: 'off_busy@x', name: 'Звільнений ІзЗадачею', dept: 'Відділ маркетингу', role: 'Співробітник', password: 'p', active: false },
  ],
  tasks: [
    {
      id: 'T-701',
      title: 'Існуюча задача',
      status: 'В роботі',
      dept: 'Відділ маркетингу',
      executors: ['ann@x'],
      author: 'admin@x',
      deadline: '2027-08-01',
      priority: 'Середній',
    },
    {
      id: 'T-702',
      title: 'Задача на перевірці',
      status: 'На перевірці',
      dept: 'Відділ маркетингу',
      executors: ['off_busy@x'],
      author: 'admin@x',
      deadline: '2027-08-05',
      priority: 'Важливий',
    },
  ],
};

test.describe('Form validations and error handling', () => {
  test('validates empty task fields, wait reason, and revision comment without closing modals', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Завдання від мене');

    // 1. Empty title -> stays open + toast
    await tasks.openNewTaskModal();
    await tasks.taskModal.locator('#fSBtn').click();
    await expect(tasks.taskModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText(/назв/i);

    // 2. Title filled, no executors -> stays open + toast
    await tasks.fillTaskForm({ title: 'Без виконавця' });
    await tasks.taskModal.locator('#fSBtn').click();
    await expect(tasks.taskModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText(/виконавц/i);
    await tasks.taskModal.locator('.mcl').click();

    // 3. Empty wait reason -> wait modal stays open
    await tasks.openTaskDetails('T-701');
    await tasks.clickDetailAction('Поставити на очікування');
    await tasks.waitModal.getByRole('button', { name: 'Поставити на очікування' }).click();
    await expect(tasks.waitModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText(/причину/i);
    await tasks.waitModal.locator('.mcl').click();

    // 4. Empty revision comment -> rev modal stays open
    await tasks.openTaskDetails('T-702');
    await tasks.clickDetailAction('Повернути');
    await tasks.revModal.getByRole('button', { name: /Повернути/ }).click();
    await expect(tasks.revModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText(/коментар/i);
  });

  test('prevents deleting user with tasks, rejects duplicate login, and recovers from API failure', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const admin = new AdminPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Адмін');

    // User with tasks has disabled "Вид" button
    await expect(admin.userRow('off_busy@x').getByRole('button', { name: 'Вид' })).toBeDisabled();

    // Duplicate login rejected
    await admin.openAddUser();
    await admin.fillUserForm({
      name: 'Дублікат',
      login: 'ann@x',
      password: 'p',
      role: 'Співробітник',
      dept: 'Відділ маркетингу',
    });
    await admin.submitUserForm();
    await expect(page.locator('#toasts')).toContainText(/існує|вже/i);

    // Simulated API error on createTask -> shows error toast, then succeeds on retry
    await auth.navigateTo('Завдання від мене');
    await tasks.openNewTaskModal();
    await tasks.fillTaskForm({
      title: 'Задача після помилки',
      dept: 'Відділ маркетингу',
      executors: ['Анна Виконавець'],
    });

    app.failNext('createTask', 'Тимчасова помилка сервера');
    await tasks.taskModal.locator('#fSBtn').click();
    await expect(page.locator('#toasts')).toContainText('Тимчасова помилка сервера');
    await expect(tasks.taskModal).toBeVisible();
    await expect(tasks.taskModal.locator('#fSBtn')).toBeEnabled();
    await expect(tasks.taskModal.locator('#fTi')).toHaveValue('Задача після помилки');
    await expect(tasks.taskCard('Задача після помилки')).toHaveCount(0);

    // Retry directly from the still-open modal without losing entered data
    await tasks.submitTaskForm();
    await expect(tasks.taskCard('Задача після помилки')).toBeVisible();
  });
});
