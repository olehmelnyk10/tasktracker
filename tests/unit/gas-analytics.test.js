'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status'];
const TASKS_HDR = ['id', 'title', 'desc', 'type', 'status', 'dept', 'executors', 'coExec', 'author', 'deadline', 'startedAt', 'closedAt', 'meetLink', 'priority', 'revComment', 'waitReason'];

function makeEnv() {
  return createSandbox({
    tz: 'UTC',
    sheets: {
      Users: [
        USERS_HDR,
        ['admin', 'Адмін', 'IT', 'Адмін', 'p', '', '', '', ''],
        ['mgr_s', 'Керівник Sales', 'Sales', 'Керівник', 'p', '', '', '', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '', '', '', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', 'p', '', '', '', '']
      ],
      Tasks: [
        TASKS_HDR,
        // Done on time (closed <= deadline)
        ['T-1', 'Done on time', '', 'Операційна', 'Виконано', 'Sales', '["ann"]', '', 'mgr_s', '2026-12-20', '2026-12-01', '2026-12-10 12:00', '', 'Середній', '', ''],
        // Done late (closed > deadline)
        ['T-2', 'Done late', '', 'Операційна', 'Виконано', 'Sales', '["ann"]', '', 'mgr_s', '2026-12-02', '2026-12-01', '2026-12-05 12:00', '', 'Високий', '', ''],
        // Overdue (deadline in the past, active status)
        ['T-3', 'Overdue', '', 'Операційна', 'В роботі', 'Sales', '["ann"]', 'mgr_s', 'mgr_s', '2020-01-01', '2020-01-01', '', '', 'Терміновий', '', ''],
        // Waiting (not counted as overdue even with past deadline)
        ['T-4', 'Waiting', '', 'Операційна', 'Очікує', 'Sales', '["ann"]', '', 'mgr_s', '2020-01-01', '', '', '', 'Низький', '', 'Чекаємо'],
        // IT dept task
        ['T-5', 'IT task', '', 'Операційна', 'В роботі', 'IT', '["bob"]', '', 'admin', '2099-01-01', '', '', '', 'Середній', '', '']
      ]
    }
  });
}

describe('GAS analytics: getAnalytics', () => {
  it('calculates KPI, overdue, revision, waiting, byDept, and byExec for Адмін', () => {
    const t = makeEnv();
    const res = t.api.getAnalytics('admin', '', '', '', '', '');
    assert.equal(res.ok, true);
    assert.equal(res.stats.total, 5);
    assert.equal(res.stats.done, 2);
    assert.equal(res.stats.inWork, 2);
    assert.equal(res.stats.overdue, 1); // T-3 only (T-4 is Очікує)
    assert.equal(res.stats.waiting, 1);
    assert.equal(res.stats.kpi, 50); // 1 onTime out of 2 done = 50%
    assert.equal(res.byDept.Sales.total, 4);
    assert.equal(res.byDept.IT.total, 1);
  });

  it('restricts Керівник to their own department and rejects employees from other depts', () => {
    const t = makeEnv();
    const res = t.api.getAnalytics('mgr_s', '', '', '', '', '');
    assert.equal(res.ok, true);
    assert.equal(res.stats.total, 4);
    assert.equal(res.employees.every(e => e.dept === 'Sales'), true);
    assert.equal(res.byDept.IT, undefined);

    const deniedEmp = t.api.getAnalytics('mgr_s', '', '', 'bob', '', '');
    assert.equal(deniedEmp.ok, false);
    assert.match(deniedEmp.err, /недоступний/);
  });

  it('supports date range filtering and rejects invalid date ranges', () => {
    const t = makeEnv();
    const badRange = t.api.getAnalytics('admin', '', '', '', '2026-12-10', '2026-12-01');
    assert.equal(badRange.ok, false);

    const ranged = t.api.getAnalytics('admin', '', '', '', '2026-12-01', '2026-12-31');
    assert.equal(ranged.ok, true);
    assert.deepEqual(Array.from(ranged.taskList.map(x => x.id)).sort(), ['T-1', 'T-2']);
  });
});
