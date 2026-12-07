'use strict';

const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { AuthPage } = require('./pages/AuthPage');
const { AnalyticsPage } = require('./pages/AnalyticsPage');

const NOW = new Date();
const THIS_MONTH = NOW.toISOString().slice(0, 7);
const TODAY = NOW.toISOString().slice(0, 10);

const SEED = {
  users: [
    { login: 'admin@x', name: 'Адмін', dept: 'Відділ інформаційних технологій', role: 'Адмін', password: 'p' },
    { login: 'mgr_s@x', name: 'Керівник Sales', dept: 'Відділ маркетингу', role: 'Керівник', password: 'p' },
    { login: 'ann@x', name: 'Анна Sales', dept: 'Відділ маркетингу', role: 'Співробітник', password: 'p' },
    { login: 'bob@x', name: 'Боб IT', dept: 'Відділ інформаційних технологій', role: 'Співробітник', password: 'p' },
  ],
  tasks: [
    // Done on time (Відділ маркетингу)
    {
      id: 'T-1',
      title: 'Sales Done On Time',
      status: 'Виконано',
      dept: 'Відділ маркетингу',
      executors: ['ann@x'],
      author: 'mgr_s@x',
      deadline: `${THIS_MONTH}-28`,
      startedAt: `${THIS_MONTH}-01`,
      closedAt: `${THIS_MONTH}-05 12:00`,
      priority: 'Середній',
    },
    // Overdue (Відділ маркетингу)
    {
      id: 'T-2',
      title: 'Sales Overdue',
      status: 'В роботі',
      dept: 'Відділ маркетингу',
      executors: ['ann@x'],
      author: 'mgr_s@x',
      deadline: '2020-01-15',
      startedAt: '2020-01-10',
      priority: 'Критичний',
    },
    // Waiting (Відділ маркетингу)
    {
      id: 'T-3',
      title: 'Sales Waiting',
      status: 'Очікує',
      dept: 'Відділ маркетингу',
      executors: ['ann@x'],
      author: 'mgr_s@x',
      deadline: '2020-01-10',
      waitReason: 'Чекаємо клієнта',
      priority: 'Низький',
    },
    // IT task
    {
      id: 'T-4',
      title: 'IT Task',
      status: 'На доопрацювання',
      dept: 'Відділ інформаційних технологій',
      executors: ['bob@x'],
      author: 'admin@x',
      deadline: '2027-01-10',
      startedAt: `${THIS_MONTH}-02`,
      revComment: 'Потрібен рефакторинг',
      priority: 'Важливий',
    },
  ],
};

test.describe('Analytics', () => {
  test('displays KPI cards and filters by period, custom dates, dept, and employee for Admin', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const analytics = new AnalyticsPage(page);
    await app.open();

    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Аналітика');

    // Initial month load (includes T-1, T-4 in current month? Let's use quarter/custom to be deterministic)
    await analytics.setCustomRange('2020-01-01', '2027-12-31');
    await analytics.apply();

    const allKpi = await analytics.getKpiValues();
    expect(allKpi.total).toBe('4');
    expect(allKpi.done).toBe('1');
    expect(allKpi.overdue).toBe('1');
    expect(allKpi.revision).toBe('1');
    expect(allKpi.waiting).toBe('1');
    expect(allKpi.kpi).toBe('100%');

    // Filter by dept = Відділ маркетингу
    await analytics.selectDept('Відділ маркетингу');
    await analytics.apply();
    const salesKpi = await analytics.getKpiValues();
    expect(salesKpi.total).toBe('3');
    expect(salesKpi.revision).toBe('0');

    // Filter by employee = bob@x (after resetting dept)
    await analytics.selectDept('');
    await analytics.selectEmployee('bob@x');
    await analytics.apply();
    const bobKpi = await analytics.getKpiValues();
    expect(bobKpi.total).toBe('1');
    expect(bobKpi.revision).toBe('1');

    // A range that excludes every seeded task must yield zero
    await analytics.selectDept('');
    await analytics.selectEmployee('');
    await analytics.setCustomRange('2019-01-01', '2019-12-31');
    await analytics.apply();
    const emptyKpi = await analytics.getKpiValues();
    expect(emptyKpi.total).toBe('0');

    // Preset period (quarter) uses a rolling lower-bound window, so the 2020
    // tasks are always excluded while tasks dated on/after the window stay in.
    const quarterFromIso = new Date(NOW.getTime() - 90 * 86400000).toISOString().slice(0, 10);
    const expectedQuarter = SEED.tasks.filter((t) => {
      const refDay = (t.closedAt || t.deadline || '').slice(0, 10);
      return refDay && refDay >= quarterFromIso;
    }).length;
    await analytics.selectPeriod('quarter');
    await analytics.apply();
    const quarterKpi = await analytics.getKpiValues();
    expect(quarterKpi.total).toBe(String(expectedQuarter));
  });

  test('restricts Керівник to their own department', async ({ page }) => {
    const app = await attachHarness(page, SEED);
    const auth = new AuthPage(page);
    const analytics = new AnalyticsPage(page);
    await app.open();

    await auth.login('mgr_s@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('Аналітика');

    await analytics.setCustomRange('2020-01-01', '2027-12-31');
    await analytics.apply();

    const kpi = await analytics.getKpiValues();
    expect(kpi.total).toBe('3');
    await expect(analytics.section.locator('#stDB')).toContainText('Відділ маркетингу');
    await expect(analytics.section.locator('#stDB')).not.toContainText('Відділ інформаційних технологій');
    await expect(analytics.section.locator('#stExec')).not.toContainText('Боб IT');

    // A range that excludes every seeded task must yield zero
    await analytics.setCustomRange('2019-01-01', '2019-12-31');
    await analytics.apply();
    const emptyKpi = await analytics.getKpiValues();
    expect(emptyKpi.total).toBe('0');
  });
});
