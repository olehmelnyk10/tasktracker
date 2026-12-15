'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status'];
const TASKS_HDR = ['id', 'title', 'desc', 'type', 'status', 'dept', 'executors', 'coExec', 'author', 'deadline', 'startedAt', 'closedAt', 'meetLink', 'priority', 'revComment', 'waitReason'];

function makeEnv() {
  return createSandbox({
    tz: 'UTC',
    fetchResponse: JSON.stringify({ ok: true, result: { message_id: 1 } }),
    sheets: {
      Users: [
        USERS_HDR,
        ['mgr', 'Керівник', 'Sales', 'Керівник', 'secret1', '11111', '', 'm@x', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'secret2', '22222', '', 'ann@x', '']
      ],
      Tasks: [TASKS_HDR],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      TaskHistory: [['id', 'taskId', 'actor', 'eventType', 'field', 'oldValue', 'newValue', 'summary', 'ts']],
      Settings: [['key', 'value'], ['TG_TOKEN', 'BOT_TOK']]
    }
  });
}

function post(t, body) {
  const out = t.api.doPost({ postData: { contents: JSON.stringify(body) } });
  return JSON.parse(out.getContent());
}

describe('GAS API: silent calls and user list', () => {
  it('getRawUsers never returns passwords and keeps them in the sheet', () => {
    const t = makeEnv();
    const rows = t.api.getRawUsers();
    assert.equal(rows[0][4], 'password');
    assert.equal(rows[1][4], '');
    assert.equal(rows[2][4], '');
    assert.equal(rows[1][0], 'mgr');
    assert.equal(t.rows('Users')[1][4], 'secret1');
    assert.equal(t.api.loginUser('mgr', 'secret1').ok, true);
  });

  it('createTask via API notifies by default', () => {
    const t = makeEnv();
    const res = post(t, { fn: 'createTask', p: { data: { title: 'Звіт', executor: 'ann' }, caller: 'mgr' } });
    assert.equal(res.ok, true);
    assert.ok(t.calls.mail.length + t.calls.fetch.length > 0);
  });

  it('createTask and updateTaskStatus with silent: true send nothing', () => {
    const t = makeEnv();
    const res = post(t, { fn: 'createTask', p: { data: { title: 'Звіт', executor: 'ann' }, caller: 'mgr', silent: true } });
    assert.equal(res.ok, true);
    const upd = post(t, { fn: 'updateTaskStatus', p: { taskId: res.taskId, status: 'В роботі', caller: 'ann', silent: true } });
    assert.equal(upd.ok, true);
    assert.equal(t.calls.mail.length, 0);
    assert.equal(t.calls.fetch.length, 0);
  });

  it('a silent call does not silence the next request', () => {
    const t = makeEnv();
    post(t, { fn: 'createTask', p: { data: { title: 'Тихо', executor: 'ann' }, caller: 'mgr', silent: true } });
    post(t, { fn: 'createTask', p: { data: { title: 'Голосно', executor: 'ann' }, caller: 'mgr' } });
    assert.ok(t.calls.mail.length + t.calls.fetch.length > 0);
  });
});
