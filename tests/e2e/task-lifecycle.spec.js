'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { TasksPage } = require('./pages/TasksPage');

const SEED = {
  users: [
    { login: 'mgr@x', name: 'Керівник Саша', dept: 'Відділ маркетингу', role: 'Керівник', password: 'p' },
    { login: 'ann@x', name: 'Анна Виконавець', dept: 'Відділ маркетингу', role: 'Співробітник', password: 'p' },
  ],
};

test.describe('Task lifecycle', () => {
  test('creates, edits, runs full status cycle with comments & history, and cancels to archive', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    // 1. Manager creates task
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Завдання від мене');

    await tasks.openNewTaskModal();
    await tasks.fillTaskForm({
      title: 'Підготувати комерційну пропозицію',
      desc: 'Для нового клієнта',
      priority: 'Важливий',
      dept: 'Відділ маркетингу',
      executors: ['Анна Виконавець'],
      deadline: '2027-05-10',
    });
    await tasks.submitTaskForm();

    await expect(tasks.taskCard('Підготувати комерційну пропозицію')).toBeVisible();

    // 2. Manager edits task
    await tasks.openTaskDetails('Підготувати комерційну пропозицію');
    await tasks.openTaskEditFromDetails();
    await tasks.fillTaskForm({
      title: 'Підготувати КП (оновлено)',
      priority: 'Критичний',
    });
    await tasks.submitTaskForm();
    await tasks.closeDetails();

    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toBeVisible();

    // 3. Executor takes task -> В роботі -> Очікує (with reason) -> Продовжити -> На перевірці
    await auth.logout();
    await auth.login('ann@x', 'p');
    await auth.expectLoggedIn();

    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toBeVisible();

    // Нова -> В роботі
    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.clickDetailAction('Взяти в роботу');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('В роботі');

    // В роботі -> Очікує with reason
    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.clickDetailAction('Поставити на очікування');
    await tasks.submitWaitReason({ preset: 'Документ / оплата', note: 'Чекаємо реквізити' });
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('Очікує');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('Чекаємо реквізити');

    // Очікує -> В роботі
    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.clickDetailAction('Продовжити роботу');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('В роботі');

    // В роботі -> На перевірці
    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.clickDetailAction('Надіслати на перевірку');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('На перевірці');

    // 4. Author returns for revision with comment
    await auth.logout();
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Завдання від мене');

    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.clickDetailAction('Повернути');
    await tasks.submitRevisionComment('Додай розрахунок ПДВ');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('Доопрацювання');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('Додай розрахунок ПДВ');

    // 5. Executor adds comment, checks history, sends back for review
    await auth.logout();
    await auth.login('ann@x', 'p');
    await auth.expectLoggedIn();

    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.addCommentInDetails('ПДВ додано в таблицю');
    await expect(tasks.detailsModal.locator('#dActList')).toContainText('ПДВ додано в таблицю');

    await tasks.switchDetailsActivityTab('Історія змін');
    await expect(tasks.detailsModal.locator('#dActList')).toContainText(/створ|статус|На доопрацювання/i);

    await tasks.clickDetailAction('Після виправлення');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('На перевірці');

    // 6. Author accepts task -> Виконано (moves to Archive)
    await auth.logout();
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Завдання від мене');

    await tasks.openTaskDetails('Підготувати КП (оновлено)');
    await tasks.clickDetailAction('Прийняти');

    await auth.navigateTo('Архів');
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toBeVisible();
    await expect(tasks.taskCard('Підготувати КП (оновлено)')).toContainText('Виконано');

    // 7. Create another task and cancel it (moves to Archive as Скасовано)
    await auth.navigateTo('Завдання від мене');
    await tasks.openNewTaskModal();
    await tasks.fillTaskForm({
      title: 'Зайва задача',
      dept: 'Відділ маркетингу',
      executors: ['Анна Виконавець'],
    });
    await tasks.submitTaskForm();
    await expect(tasks.taskCard('Зайва задача')).toBeVisible();

    await tasks.openTaskDetails('Зайва задача');
    await tasks.openTaskEditFromDetails();
    await tasks.fillTaskForm({ status: 'Скасовано' });
    await tasks.submitTaskForm();
    await tasks.closeDetails();

    await auth.navigateTo('Архів');
    await expect(tasks.taskCard('Зайва задача')).toBeVisible();
    await expect(tasks.taskCard('Зайва задача')).toContainText('Скасовано');
  });
});
