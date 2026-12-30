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

  test('admin grants Sales dept HRM request access; plain Sales employee sees only Заявки and own requests', async ({ page }) => {
    const seedWithExistingReq = Object.assign({}, SEED, {
      users: SEED.users.concat([
        { login: 'sales2@x', name: 'Марія Продажі', dept: 'Sales', role: 'Співробітник', password: 'p' },
      ]),
    });
    const app = await attachHarness(page, seedWithExistingReq);
    const auth = new AuthPage(page);
    await app.open();

    // Seed one request from old@x (manager) to confirm bob@x does not see it
    app.sandbox.api.saveHrRequest({ type: 'mass', facilityName: 'Школа 1', dept: 'Виробництво', position: 'Мийник', slots: 1 }, 'old@x');

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Адмін');

    const box = page.locator('#admHrmReqDepts');
    await box.getByLabel('Адміністративно-господарський').waitFor({ state: 'visible' });
    await expect(box.getByLabel('Адміністративно-господарський')).toBeChecked();
    await box.getByLabel('Sales').check();
    await page.locator('#admHrmReqSave').click();
    await expect(page.locator('#admHrmReqSave')).toBeEnabled();

    await auth.logout();
    await auth.login('bob@x', 'p');
    await auth.expectLoggedIn();

    // Plain Sales employee sees only "Заявки" in HRM sidebar
    await expect(page.locator('#pc-hrreq')).toBeVisible();
    await expect(page.locator('#pc-hrdash')).toBeHidden();
    await expect(page.locator('#pc-hrvac')).toBeHidden();
    await expect(page.locator('#pc-hrcand')).toBeHidden();
    await expect(page.locator('#pc-hronb')).toBeHidden();

    await page.locator('#pc-hrreq').click();
    await page.locator('#tab-hrreq').waitFor({ state: 'visible' });
    await expect(page.locator('#hrReqList')).not.toContainText('Мийник');

    await page.locator('#hrReqAddBtn').click();
    await page.locator('#mHrType .hrm-type').filter({ hasText: 'Масовий підбір' }).click();
    await page.locator('#hrRf_facilityName').fill('Школа №153');
    await page.locator('#hrRf_position').fill('Кухар');
    await page.locator('#hrRf_dept').selectOption('Виробництво');
    await page.locator('#hrRfSubmit').click();
    await page.locator('#mHrReqForm').waitFor({ state: 'hidden' });

    await expect(page.locator('#hrReqList')).toContainText('Кухар');
    await expect(page.locator('#hrReqList')).not.toContainText('Мийник');
  });
});
