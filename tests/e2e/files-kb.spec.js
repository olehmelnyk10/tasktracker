'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { TasksPage } = require('./pages/TasksPage');
const { InfoPage } = require('./pages/InfoPage');

const SEED = {
  users: [
    { login: 'mgr@x', name: 'Керівник Олег', dept: 'Sales', role: 'Керівник', password: 'p' },
    { login: 'ann@x', name: 'Анна Виконавець', dept: 'Sales', role: 'Співробітник', password: 'p' },
  ],
  tasks: [
    {
      id: 'T-201',
      title: 'Договір з постачальником',
      status: 'В роботі',
      dept: 'Sales',
      executors: ['ann@x'],
      author: 'mgr@x',
      deadline: '2027-06-01',
      priority: 'Середній',
    },
  ],
};

test.describe('Task files and Knowledge Base', () => {
  test('uploads task file, adds Drive link, deletes, and persists across reload', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const tasks = new TasksPage(page);
    await app.open();

    await auth.login('ann@x', 'p');
    await auth.expectLoggedIn();

    await tasks.openTaskDetails('T-201');
    await tasks.openFilesFromDetails();

    // Upload file via setInputFiles
    await tasks.uploadTaskFiles({
      name: 'contract.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 test'),
    });
    await expect(tasks.filesModal.locator('#fiList')).toContainText('contract.pdf');

    // Add Drive link
    await tasks.addDriveLink('https://drive.google.com/file/d/XYZ123/view', 'Специфікація');
    await expect(tasks.filesModal.locator('#fiList')).toContainText('Специфікація');

    // Delete uploaded file, keep link
    await tasks.deleteTaskFile('contract.pdf');
    await expect(tasks.filesModal.locator('#fiList')).not.toContainText('contract.pdf');
    await expect(tasks.filesModal.locator('#fiList')).toContainText('Специфікація');

    await tasks.closeFilesModal();
    await tasks.closeDetails();

    // Verify persistence after reload
    await page.reload();
    await auth.expectLoggedIn();
    await tasks.openTaskDetails('T-201');
    await tasks.openFilesFromDetails();
    await expect(tasks.filesModal.locator('#fiList')).toContainText('Специфікація');
    await expect(tasks.filesModal.locator('#fiList')).not.toContainText('contract.pdf');
  });

  test('creates, edits, searches, attaches/deletes file, and deletes Knowledge Base record', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const info = new InfoPage(page);
    await app.open();

    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('База знань');

    // Create record
    await info.openNewRecord();
    await info.fillRecordForm({
      dept: 'Відділ маркетингу',
      heading: 'Регламент продажів',
      category: 'Документи',
      content: 'Крок 1: Кваліфікація ліда',
    });
    await info.submitRecord();
    await expect(info.recordItem('Регламент продажів')).toBeVisible();

    // Edit record + upload & delete file
    await info.openEditRecord('Регламент продажів');
    await info.fillRecordForm({
      heading: 'Регламент продажів v2',
      content: 'Оновлений текст регламенту',
    });
    await info.uploadFile({
      name: 'guide.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello kb'),
    });
    await expect(info.modal.locator('#infoFilesList')).toContainText('guide.txt');
    await info.deleteFile('guide.txt');
    await expect(info.modal.locator('#infoFilesList')).not.toContainText('guide.txt');
    await info.submitRecord();

    // Search
    await info.search('v2');
    await expect(info.recordItem('Регламент продажів v2')).toBeVisible();
    await info.search('неіснуючий');
    await expect(info.section.locator('#infEmpty')).toBeVisible();
    await info.search('');

    // Delete record
    await info.openEditRecord('Регламент продажів v2');
    await info.deleteRecord();
    await expect(info.section.locator('#infEmpty')).toBeVisible();
  });
});
