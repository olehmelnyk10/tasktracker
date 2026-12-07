'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { WorkloadPage } = require('./pages/WorkloadPage');

const TODAY = new Date().toISOString().slice(0, 10);

const SEED = {
  users: [
    { login: 'mgr@x', name: 'Керівник Олег', dept: 'Sales', role: 'Керівник', password: 'p' },
    { login: 'ann@x', name: 'Анна Коваль', dept: 'Sales', role: 'Співробітник', password: 'p' },
  ],
};

test.describe('Workload and Day Plan', () => {
  test('employee sets own status, manager saves day plan slots and views colleague status & plan', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const workload = new WorkloadPage(page);
    await app.open();

    // 1. Employee sets own status for today
    await auth.login('ann@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Графік');

    await workload.setDate(TODAY);
    await workload.setMyStatus({
      startTime: '10:00',
      endTime: '17:00',
      status: 'Зайнятий',
      note: 'Переговори з клієнтом',
    });

    // 2. Manager sets own day plan slots and views colleague in Team tab
    await auth.logout();
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Графік');

    await workload.setDate(TODAY);
    await workload.addDayPlanSlot({
      start: '11:00',
      end: '12:00',
      text: 'Щотижневий синк',
    });
    await expect(workload.section.locator('#planSlots')).toContainText('Щотижневий синк');

    // Switch to Team tab and verify colleague status
    await workload.switchTab('Команда');
    await expect(workload.teamRow('Анна Коваль')).toContainText('Зайнятий');
    await expect(workload.teamRow('Анна Коваль')).toContainText('10:00 – 17:00');

    // Open own colleague day plan modal to verify server-saved slots
    await workload.openColleagueDayPlan('Керівник Олег');
    await expect(workload.dayPlanModal).toContainText('Щотижневий синк');
    await workload.closeColleagueDayPlan();

    // Reload and verify day plan persistence
    await page.reload();
    await auth.expectLoggedIn();
    await auth.navigateTo('Графік');
    await expect(workload.section.locator('#planSlots')).toContainText('Щотижневий синк');
  });
});
