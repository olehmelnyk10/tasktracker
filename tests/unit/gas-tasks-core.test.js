'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status'];
const TASKS_HDR = ['id', 'title', 'desc', 'type', 'status', 'dept', 'executors', 'coExec', 'author', 'deadline', 'startedAt', 'closedAt', 'meetLink', 'priority', 'revComment', 'waitReason'];

function makeEnv(extraTasks) {
  return createSandbox({
    tz: 'UTC',
    sheets: {
      Users: [
        USERS_HDR,
        ['admin', 'Адмін', 'IT', 'Адмін', 'p', '', '', 'a@x', ''],
        ['mgr', 'Керівник', 'Sales', 'Керівник', 'p', '', '', 'm@x', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '', '', 'ann@x', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', 'p', '', '', 'bob@x', ''],
        ['off', 'Звільнений', 'Sales', 'Співробітник', 'p', '', '', '', 'деактивований']
      ],
      Tasks: [TASKS_HDR, ...(extraTasks || [])],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      TaskHistory: [['id', 'taskId', 'actor', 'eventType', 'field', 'oldValue', 'newValue', 'summary', 'ts']],
      Settings: [['key', 'value']]
    }
  });
}

describe('GAS tasks-core: parseExecs, createTask, updateTaskStatus, editTask, deleteTask, getAppData', () => {
  it('parseExecs handles JSON arrays, comma/plain strings, and empty values', () => {
    const t = makeEnv();
    assert.deepEqual(Array.from(t.api.parseExecs('["Ann","bob"]')), ['ann', 'bob']);
    assert.deepEqual(Array.from(t.api.parseExecs('ann')), ['ann']);
    assert.deepEqual(Array.from(t.api.parseExecs('')), []);
    assert.deepEqual(Array.from(t.api.parseExecs(null)), []);
  });

  it('createTask validates role, fields, deactivated users, and writes task + calendar meetLink', () => {
    const t = makeEnv();
    assert.equal(t.api.createTask({ title: 'X', executor: 'ann' }, 'ann').ok, false);
    assert.equal(t.api.createTask({ title: '', executor: 'ann' }, 'mgr').ok, false);
    assert.equal(t.api.createTask({ title: 'No exec' }, 'mgr').ok, false);
    assert.match(t.api.createTask({ title: 'Off', executor: 'off' }, 'mgr').err, /деактивованого/);

    const res = t.api.createTask({
      title: 'Щотижнева нарада',
      desc: 'Деталі',
      type: 'Нарада',
      dept: 'Sales',
      executors: ['ann', 'bob'],
      coExecs: ['bob', 'mgr'],
      deadline: '2026-12-15 10:30',
      priority: 'Високий'
    }, 'mgr');

    assert.equal(res.ok, true);
    assert.ok(res.taskId);
    const row = t.rows('Tasks')[1];
    assert.equal(row[1], 'Щотижнева нарада');
    assert.equal(row[4], 'Нова');
    assert.deepEqual(JSON.parse(row[6]), ['ann', 'bob']);
    assert.equal(row[7], '["mgr"]'); // bob deduplicated from coExecs
    assert.equal(row[9], '2026-12-15');
    assert.match(row[12], /meet\.google\.com/);
    assert.equal(t.calls.calendar.length, 1);
    assert.ok(t.rows('AuditLog').some(r => r[2] === 'CREATE' && r[3] === res.taskId));
    assert.ok(t.rows('TaskHistory').some(r => r[1] === res.taskId && r[5] === 'CREATE'));
  });

  it('updateTaskStatus enforces status rules, waitReason, close permissions, and timestamps', () => {
    const t = makeEnv([
      ['T-1', 'Робота', '', 'Операційна', 'Нова', 'Sales', '["ann"]', '', 'mgr', '2026-12-20', '', '', '', 'Середній', '', '']
    ]);

    assert.equal(t.api.updateTaskStatus('T-1', 'Невідомий', 'ann').ok, false);
    assert.match(t.api.updateTaskStatus('T-1', 'Очікує', 'ann', '', '').err, /причину очікування/);

    // Executor starts task -> startedAt populated
    assert.equal(t.api.updateTaskStatus('T-1', 'В роботі', 'ann').ok, true);
    assert.ok(t.rows('Tasks')[1][10]);

    // Executor sets Очікує with reason
    assert.equal(t.api.updateTaskStatus('T-1', 'Очікує', 'ann', '', 'Чекаємо клієнта').ok, true);
    assert.match(t.rows('Tasks')[1][15], /Чекаємо клієнта/);

    // Executor cannot close task
    assert.match(t.api.updateTaskStatus('T-1', 'Виконано', 'ann').err, /лише автор/);

    // Author returns for revision -> clears waitReason, sets revComment
    assert.equal(t.api.updateTaskStatus('T-1', 'На доопрацювання', 'mgr', 'Додай файл').ok, true);
    assert.equal(t.rows('Tasks')[1][15], '');
    assert.match(t.rows('Tasks')[1][14], /Додай файл/);

    // Author closes task -> closedAt populated
    assert.equal(t.api.updateTaskStatus('T-1', 'Виконано', 'mgr').ok, true);
    assert.equal(t.rows('Tasks')[1][4], 'Виконано');
    assert.ok(t.rows('Tasks')[1][11]);
  });

  it('editTask updates fields and deleteTask enforces permissions', () => {
    const t = makeEnv([
      ['T-1', 'Стара назва', 'Опис', 'Операційна', 'Нова', 'Sales', '["ann"]', '', 'mgr', '2026-12-20', '', '', '', 'Середній', '', '']
    ]);

    const ed = t.api.editTask('T-1', { title: 'Нова назва', priority: 'Терміновий', deadline: '2026-12-25' }, 'mgr');
    assert.equal(ed.ok, true);
    assert.equal(t.rows('Tasks')[1][1], 'Нова назва');
    assert.equal(t.rows('Tasks')[1][9], '2026-12-25');
    assert.equal(t.rows('Tasks')[1][13], 'Терміновий');

    // Regular employee cannot delete
    assert.equal(t.api.deleteTask('T-1', 'ann').ok, false);
    // Author manager can delete
    assert.equal(t.api.deleteTask('T-1', 'mgr').ok, true);
    assert.equal(t.rows('Tasks').length, 1);
  });

  it('getAppData filters task visibility by role (Адмін, Керівник, Співробітник)', () => {
    const t = makeEnv([
      ['T-1', 'Sales task', '', 'Операційна', 'Нова', 'Sales', '["ann"]', '', 'mgr', '2026-12-20', '', '', '', 'Середній', '', ''],
      ['T-2', 'IT task', '', 'Операційна', 'Нова', 'IT', '["bob"]', '', 'admin', '2026-12-20', '', '', '', 'Середній', '', '']
    ]);

    const adm = t.api.getAppData('admin');
    assert.equal(adm.ok, true);
    assert.equal(adm.tasks.length, 2);

    const mgr = t.api.getAppData('mgr');
    assert.deepEqual(Array.from(mgr.tasks.map(x => x.id)), ['T-1']);

    const ann = t.api.getAppData('ann');
    assert.deepEqual(Array.from(ann.tasks.map(x => x.id)), ['T-1']);

    const bob = t.api.getAppData('bob');
    assert.deepEqual(Array.from(bob.tasks.map(x => x.id)), ['T-2']);
  });

  it('createTask returns full task object matching getAppData shape', () => {
    const t = makeEnv();
    const res = t.api.createTask({
      title: 'Швидка задача',
      desc: 'Детальний опис',
      type: 'Проєктна',
      priority: 'Важливий',
      dept: 'Sales',
      executors: ['ann'],
      coExecs: ['bob'],
      deadline: '2026-12-30'
    }, 'mgr');

    assert.equal(res.ok, true);
    assert.ok(res.task);
    assert.equal(res.task.id, res.taskId);
    assert.equal(res.task.title, 'Швидка задача');
    assert.equal(res.task.status, 'Нова');
    assert.deepEqual(Array.from(res.task.executors), ['ann']);
    assert.equal(res.task.execNames, 'Анна');
    assert.deepEqual(Array.from(res.task.coExecs), ['bob']);
    assert.equal(res.task.coExecNames, 'Боб');
    assert.equal(res.task.author, 'mgr');
    assert.equal(res.task.authorName, 'Керівник');
    assert.equal(res.task.deadline, '2026-12-30');
    assert.equal(res.task.isAuthor, true);
    assert.equal(res.task.isExec, false);
  });

  it('getAppData returns only active tasks and getArchiveTasks returns archived tasks with role visibility', () => {
    const t = makeEnv([
      ['T-1', 'Active Sales', '', 'Операційна', 'В роботі', 'Sales', '["ann"]', '', 'mgr', '2026-12-20', '', '', '', 'Середній', '', ''],
      ['T-2', 'Done Sales', '', 'Операційна', 'Виконано', 'Sales', '["ann"]', '', 'mgr', '2026-12-10', '', '2026-12-09 12:00', '', 'Середній', '', ''],
      ['T-3', 'Cancelled IT', '', 'Операційна', 'Скасовано', 'IT', '["bob"]', '', 'admin', '2026-12-15', '', '2026-12-09 13:00', '', 'Низький', '', '']
    ]);

    const appAdm = t.api.getAppData('admin');
    assert.equal(appAdm.ok, true);
    assert.equal(appAdm.archiveDeferred, true);
    assert.deepEqual(Array.from(appAdm.tasks.map(x => x.id)), ['T-1']);

    const archAdm = t.api.getArchiveTasks('admin');
    assert.equal(archAdm.ok, true);
    assert.deepEqual(Array.from(archAdm.tasks.map(x => x.id)), ['T-2', 'T-3']);

    const archMgr = t.api.getArchiveTasks('mgr');
    assert.deepEqual(Array.from(archMgr.tasks.map(x => x.id)), ['T-2']);

    const archBob = t.api.getArchiveTasks('bob');
    assert.deepEqual(Array.from(archBob.tasks.map(x => x.id)), ['T-3']);
  });

  it('editTask and updateTaskStatus return updated task object', () => {
    const t = makeEnv([
      ['T-1', 'Початкова', 'Опис', 'Операційна', 'Нова', 'Sales', '["ann"]', '', 'mgr', '2026-12-20', '', '', '', 'Середній', '', '']
    ]);

    const ed = t.api.editTask('T-1', { title: 'Оновлена', priority: 'Критичний', deadline: '2026-12-28' }, 'mgr');
    assert.equal(ed.ok, true);
    assert.ok(ed.task);
    assert.equal(ed.task.title, 'Оновлена');
    assert.equal(ed.task.priority, 'Критичний');
    assert.equal(ed.task.deadline, '2026-12-28');

    const st = t.api.updateTaskStatus('T-1', 'Очікує', 'ann', '', 'Чекаємо рахунок');
    assert.equal(st.ok, true);
    assert.ok(st.task);
    assert.equal(st.task.status, 'Очікує');
    assert.match(st.task.waitReason, /Чекаємо рахунок/);
  });
});
