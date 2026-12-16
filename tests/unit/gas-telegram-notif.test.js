'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status'];
const TASKS_HDR = ['id', 'title', 'desc', 'type', 'status', 'dept', 'executors', 'coExec', 'author', 'deadline', 'startedAt', 'closedAt', 'meetLink', 'priority', 'revComment', 'waitReason'];

function tomorrowIso(t) {
  const todayIso = t.run('Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd")');
  const [y, m, d] = todayIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0)).toISOString().slice(0, 10);
}

describe('GAS Telegram & Notifications', () => {
  it('_tgEsc escapes HTML special characters', () => {
    const t = createSandbox();
    assert.equal(t.api._tgEsc('<b>A & B</b>'), '&lt;b&gt;A &amp; B&lt;/b&gt;');
  });

  it('_isDuplicateTgUpdate detects duplicates via CacheService and PropertiesService', () => {
    const t = createSandbox();
    assert.equal(t.api._isDuplicateTgUpdate(1001), false);
    assert.equal(t.api._isDuplicateTgUpdate(1001), true);
    assert.equal(t.api._isDuplicateTgUpdate(''), false);
    // Persisted in PropertiesService
    const seen = JSON.parse(t.props.tg_seen_updates);
    assert.ok(seen.includes('1001'));
  });

  it('_tgBind binds chatId, clears duplicate chatId from other users, and rejects expired codes', () => {
    const now = Date.now();
    const t = createSandbox({
      sheets: {
        Users: [
          USERS_HDR,
          ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '', '', 'ann@x', ''],
          ['bob', 'Боб', 'IT', 'Співробітник', 'p', '555000', '', 'bob@x', '']
        ],
        TgCodes: [
          ['code', 'login', 'createdAt', 'expiresAt'],
          ['GOOD1', 'ann', '', String(now + 600000)],
          ['EXP01', 'bob', '', String(now - 1000)]
        ],
        AuditLog: [['ts', 'actor', 'action', 'target', 'detail']]
      }
    });

    t.api._tgBind('BOT_TOK', '555000', 'good1');
    const ann = t.rows('Users').find(r => r[0] === 'ann');
    const bob = t.rows('Users').find(r => r[0] === 'bob');
    assert.equal(ann[5], '555000');
    assert.equal(bob[5], ''); // duplicate cleared
    assert.ok(t.calls.fetch.some(c => c.url.includes('sendMessage') && c.opts.payload.includes('прив')));

    // Expired code
    t.api._tgBind('BOT_TOK', '777', 'EXP01');
    assert.ok(t.calls.fetch.some(c => c.opts.payload.includes('прострочено')));
  });

  it('_clearBlockedTgId and _tgSendWithLog (403) unbind blocked chatId and disconnectTg clears user', () => {
    const t = createSandbox({
      fetchResponse: JSON.stringify({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }),
      sheets: {
        Users: [
          USERS_HDR,
          ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '403403', '', 'ann@x', ''],
          ['bob', 'Боб', 'IT', 'Співробітник', 'p', '888999', '', 'bob@x', '']
        ],
        AuditLog: [['ts', 'actor', 'action', 'target', 'detail']]
      }
    });

    const res = t.api._tgSendWithLog('BOT_TOK', '403403', 'Hello');
    assert.equal(res.error_code, 403);
    assert.equal(t.rows('Users').find(r => r[0] === 'ann')[5], '');
    assert.ok(t.rows('AuditLog').some(r => r[2] === 'TG_UNBOUND_403'));

    // disconnectTg
    assert.equal(t.api.disconnectTg('bob').ok, true);
    assert.equal(t.rows('Users').find(r => r[0] === 'bob')[5], '');
    assert.ok(t.rows('AuditLog').some(r => r[2] === 'TG_DISCONNECT'));
  });

  it('morningDigest and deadlineReminders send Telegram and Email notifications', () => {
    const t = createSandbox({
      fetchResponse: JSON.stringify({ ok: true, result: { message_id: 1 } }),
      sheets: {
        Users: [
          USERS_HDR,
          ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '12345', '', 'ann@x', ''],
          ['mgr', 'Керівник', 'Sales', 'Керівник', 'p', '', '', 'mgr@x', '']
        ],
        Tasks: [TASKS_HDR],
        Settings: [
          ['key', 'value'],
          ['TG_TOKEN', 'BOT_TOK']
        ]
      }
    });

    const tmr = tomorrowIso(t);
    t.sheets.Tasks.appendRow(['T-10', 'Звіт за місяць', '', 'Операційна', 'В роботі', 'Sales', '["ann"]', '', 'mgr', tmr, '', '', '', 'Високий', '', '']);

    t.api.morningDigest();
    assert.ok(t.calls.fetch.some(c => c.opts.payload.includes('Доброго ранку')));
    assert.ok(t.calls.mail.some(m => m[0].to === 'ann@x' && m[0].subject.includes('Ваші задачі на сьогодні')));

    const prevFetch = t.calls.fetch.length;
    const prevMail = t.calls.mail.length;
    t.api.deadlineReminders();
    assert.ok(t.calls.fetch.length > prevFetch);
    assert.ok(t.calls.mail.length > prevMail);
    assert.ok(t.calls.mail.some(m => m[0].subject.includes('Дедлайн завтра')));
  });

  it('_notifyMany batches multiple Telegram recipients via UrlFetchApp.fetchAll', () => {
    const t = createSandbox({
      fetchResponse: JSON.stringify({ ok: true, result: { message_id: 2 } }),
      sheets: {
        Users: [
          USERS_HDR,
          ['ann', 'Анна', 'Sales', 'Співробітник', 'p', '11111', '', 'ann@x', ''],
          ['bob', 'Боб', 'IT', 'Співробітник', 'p', '22222', '', 'bob@x', ''],
          ['off', 'Деакт', 'IT', 'Співробітник', 'p', '33333', '', 'off@x', 'деактивований']
        ],
        Settings: [
          ['key', 'value'],
          ['TG_TOKEN', 'BOT_TOK']
        ]
      }
    });

    t.api._notifyMany(['ann', 'bob', 'off'], '🎯 Нова задача', 'Деталі', 'newTask');
    assert.equal(t.calls.fetchAll, 1);
    assert.equal(t.calls.fetch.length, 2);
    assert.equal(t.calls.mail.length, 2);
  });
});
