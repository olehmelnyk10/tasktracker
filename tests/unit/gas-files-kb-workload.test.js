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
        ['mgr', 'Керівник', 'Sales', 'Керівник', 'p', '', '', 'm@x', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '', '', 'ann@x', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', 'p', '', '', 'bob@x', '']
      ],
      Tasks: [
        TASKS_HDR,
        ['T-1', 'Договір', '', 'Операційна', 'В роботі', 'Sales', '["ann"]', '', 'mgr', '2026-12-10', '', '', '', 'Середній', '', '']
      ],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      TaskHistory: [['id', 'taskId', 'actor', 'eventType', 'field', 'oldValue', 'newValue', 'summary', 'ts']],
      WorkloadLog: [['login', 'date', 'startTime', 'endTime', 'status', 'note', 'updatedAt']]
    }
  });
}

describe('GAS TaskFiles', () => {
  it('uploads file, adds drive link, lists files, and deletes with permission check', () => {
    const t = makeEnv();
    const up = t.api.uploadTaskFile('T-1', 'spec.pdf', Buffer.from('hello').toString('base64'), 'application/pdf', 'ann');
    assert.equal(up.ok, true);
    assert.equal(up.name, 'spec.pdf');

    const lnk = t.api.addDriveLinkToTask('T-1', 'https://drive.google.com/file/d/ABC123/view', 'Макет', 'ann');
    assert.equal(lnk.ok, true);

    const list = t.api.getTaskFiles('T-1');
    assert.equal(list.ok, true);
    assert.equal(list.files.length, 2);
    assert.equal(list.files[0].kind, 'file');
    assert.equal(list.files[1].kind, 'link');

    // Other regular employee cannot delete ann's link
    assert.equal(t.api.deleteTaskFile(list.files[1].id, 'bob').ok, false);
    // Ann can delete her link
    assert.equal(t.api.deleteTaskFile(list.files[1].id, 'ann').ok, true);
    assert.equal(t.api.getTaskFiles('T-1').files.length, 1);
  });

  it('deleteTaskFile extracts fileId from Drive URL and ignores missing Drive file', () => {
    const t = makeEnv();
    t.sheets.TaskFiles = require('../helpers/gas-sandbox').makeSheet([
      ['id', 'taskId', 'fileName', 'fileUrl', 'uploadedBy', 'uploadedAt', 'kind'],
      ['F-1', 'T-1', 'doc.pdf', 'https://drive.google.com/file/d/DRIVE_ID_1/view', 'ann', '2026-12-01', 'file']
    ]);
    const res = t.api.deleteTaskFile('F-1', 'ann');
    assert.equal(res.ok, true);
    assert.equal(t.rows('TaskFiles').length, 1);
  });
});

describe('GAS InfoRecords & InfoFiles (Knowledge Base)', () => {
  it('creates, updates, filters by dept, uploads/lists/deletes files, and deletes record', () => {
    const t = makeEnv();
    assert.equal(t.api.saveInfoRecord({ dept: 'Sales', heading: 'Регламент', content: 'Текст' }, 'ann').ok, false);

    const s1 = t.api.saveInfoRecord({ dept: 'Sales', heading: 'Регламент', content: 'Текст 1' }, 'mgr');
    assert.equal(s1.ok, true);
    assert.ok(s1.id);

    const s2 = t.api.saveInfoRecord({ dept: 'IT', heading: 'Деплой', content: 'Текст 2' }, 'mgr');
    assert.equal(s2.ok, true);

    // Update existing
    assert.equal(t.api.saveInfoRecord({ id: s1.id, dept: 'Sales', heading: 'Регламент v2', content: 'Оновлено' }, 'mgr').ok, true);

    const salesRecs = t.api.getInfoRecords('Sales', 'ann');
    assert.equal(salesRecs.ok, true);
    assert.equal(salesRecs.records.length, 1);
    assert.equal(salesRecs.records[0].heading, 'Регламент v2');

    // InfoFiles
    const up = t.api.uploadInfoFile(s1.id, 'guide.pdf', Buffer.from('pdf').toString('base64'), 'application/pdf', 'mgr');
    assert.equal(up.ok, true);
    const files = t.api.getInfoFiles(s1.id, 'mgr');
    assert.equal(files.files.length, 1);
    assert.equal(t.api.deleteInfoFile(files.files[0].id, 'mgr').ok, true);
    assert.equal(t.api.getInfoFiles(s1.id, 'mgr').files.length, 0);

    // Delete record
    assert.equal(t.api.deleteInfoRecord(s1.id, 'mgr').ok, true);
    assert.equal(t.api.getInfoRecords('Sales', 'ann').records.length, 0);
  });
});

describe('GAS WorkloadLog & DayPlan', () => {
  it('setWorkload creates and updates entries, getWorkloadForDate filters Керівник by dept', () => {
    const t = makeEnv();
    // Employee can set own workload, not someone else's
    assert.equal(t.api.setWorkload('bob', '2026-12-06', '09:00', '18:00', 'Зайнятий', '', 'ann').ok, false);
    assert.equal(t.api.setWorkload('ann', '2026-12-06', '09:00', '18:00', 'Зайнятий', 'Зустрічі', 'ann').ok, true);
    // Update same date
    assert.equal(t.api.setWorkload('ann', '2026-12-06', '10:00', '17:00', 'Відрядження', 'Київ', 'mgr').ok, true);
    assert.equal(t.rows('WorkloadLog').length, 2);

    // Керівник (Sales) sees only Sales users (mgr, ann), not bob (IT)
    const mgrWl = t.api.getWorkloadForDate('2026-12-06', 'mgr');
    assert.equal(mgrWl.ok, true);
    assert.deepEqual(Array.from(mgrWl.data.map(u => u.login)).sort(), ['ann', 'mgr']);
    const annWl = mgrWl.data.find(u => u.login === 'ann');
    assert.equal(annWl.status, 'Відрядження');
    assert.equal(annWl.activeTasks, 1);

    // Employee sees all active users
    const annView = t.api.getWorkloadForDate('2026-12-06', 'ann');
    assert.equal(annView.data.length, 3);
  });

  it('saveDayPlan and getUserDayPlan store and retrieve slots with workload', () => {
    const t = makeEnv();
    assert.equal(t.api.saveDayPlan('bob', '2026-12-06', [{ time: '09:00', text: 'X' }], 'ann').ok, false);
    const save = t.api.saveDayPlan('ann', '2026-12-06', [{ time: '09:00', text: 'Дзвінок' }], 'ann');
    assert.equal(save.ok, true);

    const plan = t.api.getUserDayPlan('ann', '2026-12-06', 'bob');
    assert.equal(plan.ok, true);
    assert.equal(plan.name, 'Анна');
    assert.deepEqual(JSON.parse(JSON.stringify(plan.slots)), [{ time: '09:00', text: 'Дзвінок' }]);
  });
});
