'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { AdminPage } = require('./pages/AdminPage');
const { EmployeesPage } = require('./pages/EmployeesPage');

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

const DEPT_IT = 'Відділ інформаційних технологій';
const DEPT_MKT = 'Відділ маркетингу';
const DEPT_HR = 'Відділ кадрів';

function makeSeed(overrides = {}) {
  return {
    users: [
      { login: 'admin@x', name: 'Адмін Головний', dept: DEPT_IT, role: 'Адмін', password: 'p' },
      { login: 'hrboss@x', name: 'Олена Ейчар', dept: DEPT_HR, role: 'Керівник', password: 'p', hrAccess: true },
      { login: 'mgr@x', name: 'Богдан Керівник', dept: DEPT_MKT, role: 'Керівник', password: 'p', hrAccess: false },
      { login: 'emp@x', name: 'Анна Працівник', dept: DEPT_MKT, role: 'Співробітник', password: 'p' },
    ],
    employees: [
      {
        id: 'E-1',
        fullName: 'Петренко Іван Олегович',
        dept: DEPT_IT,
        position: 'Керівник ІТ',
        phone: '+380671112233',
        email: 'ivan@ramedas.com',
        city: 'Київ',
        workSchedule: 'Пн–Пт, 09:00–18:00',
        topics: 'Архітектура систем, серверна інфраструктура',
        birthDate: '1985-03-01',
        startDate: '2020-01-15',
      },
      {
        id: 'E-2',
        fullName: 'Сидоренко Андрій Петрович',
        dept: DEPT_IT,
        position: 'Розробник',
        phone: '+380672223344',
        email: 'andrii@ramedas.com',
        city: 'Львів',
        workSchedule: 'Пн–Пт, 10:00–19:00',
        managerId: 'E-1',
        topics: 'Інтеграції API, автоматизація звітів',
        birthDate: '1990-05-12',
        startDate: '2022-09-01',
      },
      {
        id: 'E-3',
        fullName: 'Коваль Марія Ігорівна',
        dept: DEPT_IT,
        position: 'Тестувальниця',
        phone: '+380673334455',
        email: 'maria@ramedas.com',
        city: 'Київ',
        workSchedule: 'Пн–Пт, 09:00–18:00',
        managerId: 'E-1',
        topics: 'Перевірка релізів, автотести',
        birthDate: '1993-11-20',
        startDate: '2023-02-10',
      },
      {
        id: 'E-4',
        fullName: 'Мельник Оксана Василівна',
        dept: DEPT_MKT,
        position: 'Маркетолог',
        phone: '+380674445566',
        email: 'oksana@ramedas.com',
        city: 'Одеса',
        workSchedule: 'Пн–Пт, 09:00–18:00',
        topics: 'Рекламні кампанії, брендинг, поліграфія',
        birthDate: '1991-07-04',
        startDate: '2021-04-19',
      },
    ],
    ...overrides,
  };
}

test.describe('Employees directory', () => {
  test('enforces access control, private HR dates, and manager navigation with back button', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    // 1. Regular Співробітник and Керівник without hrAccess: read-only, no HR dates, manager navigation works
    for (const login of ['emp@x', 'mgr@x']) {
      await auth.login(login, 'p');
      await auth.expectLoggedIn();

      await expect(auth.navButton('Співробітники')).toBeVisible();
      await auth.navigateTo('Співробітники');
      await expect(emp.tab).toBeVisible();
      await expect(emp.row('Петренко Іван Олегович')).toBeVisible();
      await expect(emp.addBtn).toBeHidden();

      // Open subordinate card -> no edit/delete/HR block
      await emp.openCard('Сидоренко Андрій Петрович');
      await expect(emp.viewBody).toContainText('Сидоренко Андрій Петрович');
      await expect(emp.viewFooter).toBeHidden();
      await expect(emp.viewEditBtn).toBeHidden();
      await expect(emp.viewDeleteBtn).toBeHidden();
      await expect(emp.viewHrBlock).toHaveCount(0);
      await expect(emp.viewBody).not.toContainText('12.05.1990');
      await expect(emp.viewBody).not.toContainText('01.09.2022');
      await expect(emp.viewBackBtn).toBeHidden();

      // Navigate to functional manager and return via "← Назад"
      await emp.viewBody.getByRole('button', { name: 'Петренко Іван Олегович' }).click();
      await expect(emp.viewBody).toContainText('Петренко Іван Олегович');
      await expect(emp.viewBody).toContainText('Керівник ІТ');
      await expect(emp.viewBackBtn).toBeVisible();

      await emp.viewBackBtn.click();
      await expect(emp.viewBody).toContainText('Сидоренко Андрій Петрович');
      await expect(emp.viewBackBtn).toBeHidden();

      await emp.closeCard();
      await auth.logout();
    }

    // 2. Керівник with hrAccess: true and Адмін: can add/edit/delete and see both dates in DD.MM.YYYY
    for (const login of ['hrboss@x', 'admin@x']) {
      await auth.login(login, 'p');
      await auth.expectLoggedIn();
      await auth.navigateTo('Співробітники');

      await expect(emp.addBtn).toBeVisible();
      await emp.openCard('Петренко Іван Олегович');
      await expect(emp.viewFooter).toBeVisible();
      await expect(emp.viewEditBtn).toBeVisible();
      await expect(emp.viewDeleteBtn).toBeVisible();
      await expect(emp.viewHrBlock).toBeVisible();
      await expect(emp.viewHrBlock).toContainText('01.03.1985');
      await expect(emp.viewHrBlock).toContainText('15.01.2020');

      await emp.closeCard();
      await auth.logout();
    }
  });

  test('supports search by name/position/topics, department and dynamic city filters, and filter reset', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('emp@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Співробітники');
    await expect(emp.list.locator('tr')).toHaveCount(4);

    // Dynamic city filter contains only cities present in employee cards (sorted uk)
    const cityOptions = await emp.cityFilter.locator('option').allTextContents();
    expect(cityOptions).toEqual(['Всі міста', 'Київ', 'Львів', 'Одеса']);

    // Search by full name
    await emp.searchInput.fill('Мельник');
    await expect(emp.list.locator('tr')).toHaveCount(1);
    await expect(emp.row('Мельник Оксана Василівна')).toBeVisible();
    await expect(emp.clearSearchBtn).toBeVisible();

    // Clear search button restores full list
    await emp.clearSearchBtn.click();
    await expect(emp.searchInput).toHaveValue('');
    await expect(emp.clearSearchBtn).toBeHidden();
    await expect(emp.list.locator('tr')).toHaveCount(4);

    // Search by position
    await emp.searchInput.fill('Тестувальниця');
    await expect(emp.list.locator('tr')).toHaveCount(1);
    await expect(emp.row('Коваль Марія Ігорівна')).toBeVisible();

    // Search by keyword in "topics"
    await emp.searchInput.fill('поліграфія');
    await expect(emp.list.locator('tr')).toHaveCount(1);
    await expect(emp.row('Мельник Оксана Василівна')).toBeVisible();
    await emp.clearSearchBtn.click();

    // Filter by department
    await emp.deptFilter.selectOption(DEPT_IT);
    await expect(emp.list.locator('tr')).toHaveCount(3);
    await expect(emp.list).not.toContainText('Мельник Оксана Василівна');

    // Combine with city filter
    await emp.cityFilter.selectOption('Львів');
    await expect(emp.list.locator('tr')).toHaveCount(1);
    await expect(emp.row('Сидоренко Андрій Петрович')).toBeVisible();

    // Empty result shows "Скинути фільтри" button and resets all filters
    await emp.cityFilter.selectOption('Одеса');
    await expect(emp.tableCard).toBeHidden();
    await expect(emp.emptyState).toBeVisible();
    await expect(emp.resetFiltersBtn).toBeVisible();

    await emp.resetFiltersBtn.click();
    await expect(emp.emptyState).toBeHidden();
    await expect(emp.tableCard).toBeVisible();
    await expect(emp.deptFilter).toHaveValue('');
    await expect(emp.cityFilter).toHaveValue('');
    await expect(emp.list.locator('tr')).toHaveCount(4);
  });

  test('validates form, creates card with new city, uploads/removes photo, and excludes self from manager list', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('hrboss@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Співробітники');
    await expect(emp.list.locator('tr')).toHaveCount(4);

    // 1. Required fields and invalid email validation
    await emp.openAddForm();

    await emp.formSaveBtn.click();
    await expect(emp.formModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText('Вкажіть ПІБ');

    await emp.formName.fill('Гончар Тарас Миколайович');
    await emp.formSaveBtn.click();
    await expect(emp.formModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText('Вкажіть відділ');

    await emp.formDept.selectOption(DEPT_HR);
    await emp.formSaveBtn.click();
    await expect(emp.formModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText('Вкажіть посаду');

    await emp.formPos.fill('HR-менеджер');
    await emp.formEmail.fill('invalid@bad..email');
    await emp.formSaveBtn.click();
    await expect(emp.formModal).toBeVisible();
    await expect(page.locator('#toasts')).toContainText('Некоректна пошта');

    // 2. Upload photo, verify preview, fill valid fields with new city "Вінниця", and save
    await emp.formEmail.fill('taras@ramedas.com');
    await emp.formCity.fill('Вінниця');
    await emp.formBirth.fill('1994-08-24');
    await emp.formStart.fill('2024-03-01');

    await emp.photoInput.setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await expect(emp.photoPreviewImg).toBeVisible();
    await expect(emp.photoRemoveBtn).toBeVisible();

    await emp.submitForm();

    // New card appears in list with photo and "Вінниця" appears dynamically in #empFC
    await expect(emp.row('Гончар Тарас Миколайович')).toBeVisible();
    await expect(emp.row('Гончар Тарас Миколайович').locator('img')).toBeVisible();
    const cityOptions = await emp.cityFilter.locator('option').allTextContents();
    expect(cityOptions).toContain('Вінниця');

    // 3. Edit created card: self is excluded from #efMgr; remove photo -> initials return
    await emp.openCard('Гончар Тарас Миколайович');
    await expect(emp.viewBody.locator('img')).toBeVisible();
    await emp.viewEditBtn.click();
    await expect(emp.formModal).toBeVisible();

    const mgrOptions = await emp.formMgr.locator('option').allTextContents();
    expect(mgrOptions).not.toContain('Гончар Тарас Миколайович');

    await emp.photoRemoveBtn.click();
    await expect(emp.photoPreviewImg).toHaveCount(0);
    await expect(emp.photoRemoveBtn).toBeHidden();
    await expect(emp.photoPreview).toContainText('ГТ');

    await emp.submitForm();

    // Photo removed in both card view and list row, initials remain
    await expect(emp.viewBody.locator('img')).toHaveCount(0);
    await expect(emp.viewBody.locator('.emp-av')).toContainText('ГТ');
    await emp.closeCard();
    await expect(emp.row('Гончар Тарас Миколайович').locator('img')).toHaveCount(0);
    await expect(emp.row('Гончар Тарас Миколайович').locator('.emp-av')).toContainText('ГТ');

    // Also verify editing an existing manager excludes self and descendants from #efMgr
    await emp.openCard('Петренко Іван Олегович');
    await emp.viewEditBtn.click();
    await expect(emp.formModal).toBeVisible();
    await expect(emp.formMgr.locator('option[value="E-1"]')).toHaveCount(0);

    // Manual free-text manager + manual DD.MM.YYYY start date
    await emp.formMgrText.fill('Зовнішній Куратор');
    await emp.formStart.fill('15.05.2018');
    await emp.submitForm();
    await expect(emp.viewBody).toContainText('Зовнішній Куратор');
    await expect(emp.viewBody).toContainText('15.05.2018');
  });

  test('deletes employee without subordinates via simple confirmation', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Співробітники');
    await expect(emp.list.locator('tr')).toHaveCount(4);

    await emp.openCard('Мельник Оксана Василівна');
    await emp.viewDeleteBtn.click();
    await expect(emp.deleteModal).toBeVisible();
    await expect(emp.deleteSimple).toBeVisible();
    await expect(emp.deleteComplex).toBeHidden();

    await emp.deleteConfirmBtn.click();
    await expect(emp.deleteModal).toBeHidden();
    await expect(emp.viewModal).toBeHidden();
    await expect(emp.list).not.toContainText('Мельник Оксана Василівна');
    await expect(emp.list.locator('tr')).toHaveCount(3);
  });

  test('deletes manager in "existing" mode with direct subordinate promotion', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Співробітники');

    await emp.openCard('Петренко Іван Олегович');
    await emp.viewDeleteBtn.click();
    await expect(emp.deleteModal).toBeVisible();
    await expect(emp.deleteComplex).toBeVisible();
    await expect(emp.deleteSubsList).toContainText('Сидоренко Андрій Петрович');
    await expect(emp.deleteSubsList).toContainText('Коваль Марія Ігорівна');

    await emp.deleteModeRadio('existing').check();
    await emp.deleteReassignSelect.selectOption('E-2');
    await emp.deleteConfirmBtn.click();

    await expect(emp.deleteModal).toBeHidden();
    await expect(emp.list).not.toContainText('Петренко Іван Олегович');

    // Promoted subordinate has cleared managerId
    await emp.openCard('Сидоренко Андрій Петрович');
    await expect(emp.viewBody).toContainText('Функціональний керівник—');
    await emp.closeCard();

    // Other subordinate is now managed by the promoted subordinate
    await emp.openCard('Коваль Марія Ігорівна');
    await expect(emp.viewBody.getByRole('button', { name: 'Сидоренко Андрій Петрович' })).toBeVisible();
  });

  test('deletes manager in "new" mode by creating a replacement manager inline', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Співробітники');

    await emp.openCard('Петренко Іван Олегович');
    await emp.viewDeleteBtn.click();
    await expect(emp.deleteComplex).toBeVisible();

    await emp.deleteModeRadio('new').check();
    await expect(emp.deleteNewBlock).toBeVisible();
    await emp.deleteNewName.fill('Шевченко Дмитро Олександрович');
    await emp.deleteNewDept.selectOption(DEPT_IT);
    await emp.deleteNewPos.fill('Технічний директор');
    await emp.deleteNewEmail.fill('dmytro@ramedas.com');

    await emp.deleteConfirmBtn.click();
    await expect(emp.deleteModal).toBeHidden();
    await expect(emp.list).not.toContainText('Петренко Іван Олегович');
    await expect(emp.row('Шевченко Дмитро Олександрович')).toBeVisible();

    for (const subName of ['Сидоренко Андрій Петрович', 'Коваль Марія Ігорівна']) {
      await emp.openCard(subName);
      await expect(emp.viewBody.getByRole('button', { name: 'Шевченко Дмитро Олександрович' })).toBeVisible();
      await emp.closeCard();
    }
  });

  test('deletes manager in "clear" mode clearing subordinates manager field', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Співробітники');

    await emp.openCard('Петренко Іван Олегович');
    await emp.viewDeleteBtn.click();
    await expect(emp.deleteComplex).toBeVisible();

    await emp.deleteModeRadio('clear').check();
    await emp.deleteConfirmBtn.click();
    await expect(emp.deleteModal).toBeHidden();
    await expect(emp.list).not.toContainText('Петренко Іван Олегович');

    for (const subName of ['Сидоренко Андрій Петрович', 'Коваль Марія Ігорівна']) {
      await emp.openCard(subName);
      await expect(emp.viewBody).toContainText('Функціональний керівник—');
      await emp.closeCard();
    }
  });

  test('toggles HR-access for Керівник in Admin tab and locks checkbox for Адмін', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const admin = new AdminPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Адмін');

    const mgrRoleCell = admin.userRow('mgr@x').locator('td').nth(3);
    await expect(mgrRoleCell).toContainText('Керівник');
    await expect(mgrRoleCell).not.toContainText('HR');

    // Enable HR-access for Керівник -> HR badge appears
    await admin.openEditUser('mgr@x');
    const hrCheckbox = admin.userModal.locator('#uHr');
    await expect(hrCheckbox).toBeEnabled();
    await expect(hrCheckbox).not.toBeChecked();
    await hrCheckbox.check();
    await admin.submitUserForm();

    await expect(mgrRoleCell).toContainText('HR');

    // Disable HR-access for Керівник -> HR badge disappears
    await admin.openEditUser('mgr@x');
    await expect(hrCheckbox).toBeChecked();
    await hrCheckbox.uncheck();
    await admin.submitUserForm();

    await expect(mgrRoleCell).not.toContainText('HR');

    // Switching role to Адмін auto-checks and disables #uHr
    await admin.openEditUser('mgr@x');
    await admin.userModal.locator('#uRl').selectOption('Адмін');
    await expect(hrCheckbox).toBeChecked();
    await expect(hrCheckbox).toBeDisabled();
    await expect(admin.userModal.locator('#uHrHint')).toBeVisible();
    await admin.userModal.locator('.mcl').click();

    // Opening an existing Адмін user also has #uHr checked and disabled
    await admin.openEditUser('admin@x');
    await expect(hrCheckbox).toBeChecked();
    await expect(hrCheckbox).toBeDisabled();
  });
});

test.describe('Employees mobile navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('opens Employees directory via mobile "Ще" menu as Співробітник', async ({ page }) => {
    const app = await attachHarness(page, makeSeed());
    const auth = new AuthPage(page);
    const emp = new EmployeesPage(page);
    await app.open();

    await auth.login('emp@x', 'p');
    await auth.expectLoggedIn();

    const moreBtn = page.getByRole('button', { name: 'Ще розділи' });
    await moreBtn.click();
    const moreMenu = page.getByRole('dialog', { name: 'Інші розділи' });
    await expect(moreMenu).toBeVisible();

    await expect(moreMenu.getByRole('button', { name: 'Співробітники' })).toBeVisible();
    await moreMenu.getByRole('button', { name: 'Співробітники' }).click();

    await expect(moreMenu).toBeHidden();
    await expect(emp.tab).toBeVisible();
    await expect(emp.row('Петренко Іван Олегович')).toBeVisible();
    await expect(emp.list.locator('tr')).toHaveCount(4);
  });
});
