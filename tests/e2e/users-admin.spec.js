'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { AdminPage } = require('./pages/AdminPage');
const { TasksPage } = require('./pages/TasksPage');
const { WorkloadPage } = require('./pages/WorkloadPage');

const TODAY = new Date().toISOString().slice(0, 10);

const SEED = {
  users: [
    { login: 'admin@x', name: 'Адмін Головний', dept: 'IT', role: 'Адмін', password: 'p' },
    { login: 'old@x', name: 'Олена Петренко', dept: 'Sales', role: 'Керівник', password: 'p' },
    { login: 'bob@x', name: 'Боб Іванов', dept: 'Sales', role: 'Співробітник', password: 'p' },
  ],
  tasks: [
    {
      id: 'T-501',
      title: 'Задача для каскаду',
      status: 'В роботі',
      dept: 'Sales',
      executors: ['old@x'],
      author: 'admin@x',
      deadline: '2027-06-01',
      priority: 'Середній',
    },
    {
      id: 'T-502',
      title: 'Задача на передачу',
      status: 'Нова',
      dept: 'Sales',
      executors: ['bob@x'],
      author: 'admin@x',
      deadline: '2027-06-05',
      priority: 'Важливий',
    },
  ],
  dayPlans: [
    {
      login: 'old@x',
      date: TODAY,
      slots: [{ id: 's1', s: '10:00', e: '11:00', t: 'Ранковий синк' }],
    },
  ],
};

test.describe('Admin user management', () => {
  test('adds user, edits profile with cascade login rename, deactivates with transfer, reactivates, and deletes', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const admin = new AdminPage(page);
    const tasks = new TasksPage(page);
    const workload = new WorkloadPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Адмін');

    // 1. Add new idle user
    await admin.openAddUser();
    await admin.fillUserForm({
      name: 'Новий Працівник',
      login: 'newuser@x',
      password: 'p',
      role: 'Співробітник',
      dept: 'Відділ інформаційних технологій',
      email: 'newuser@x',
    });
    await admin.submitUserForm();
    await expect(admin.userRow('newuser@x')).toBeVisible();

    // 2. Edit profile + cascade rename old@x -> renamed@x
    await admin.openEditUser('old@x');
    await admin.fillUserForm({
      name: 'Олена Оновлена',
      login: 'renamed@x',
    });
    await admin.submitUserForm();
    await expect(admin.userRow('renamed@x')).toBeVisible();
    await expect(admin.userRow('renamed@x')).toContainText('Олена Оновлена');

    // 3. Deactivate bob@x and transfer his active task T-502 to renamed@x
    await admin.deactivateUser('bob@x', { transferTo: 'renamed@x' });
    await expect(admin.userRow('bob@x')).toContainText('Деактивований');

    // 4. Reactivate bob@x, then deactivate & delete idle newuser@x
    await admin.reactivateUser('bob@x');
    await expect(admin.userRow('bob@x')).toContainText('Активний');

    await admin.deactivateUser('newuser@x');
    await expect(admin.userRow('newuser@x')).toContainText('Деактивований');
    await admin.deleteUser('newuser@x');
    await expect(page.locator('#usrList')).not.toContainText('newuser@x');

    // 5. Log in as renamed@x and verify both cascade-renamed task (T-501), day plan, and transferred task (T-502)
    await auth.logout();
    await auth.login('renamed@x', 'p');
    await auth.expectLoggedIn();

    await expect(tasks.taskCard('T-501')).toBeVisible();
    await expect(tasks.taskCard('T-502')).toBeVisible();

    await auth.navigateTo('Графік');
    await workload.switchTab('Команда');
    await workload.openColleagueDayPlan('Олена Оновлена');
    await expect(workload.dayPlanModal).toContainText('Ранковий синк');
  });
});
