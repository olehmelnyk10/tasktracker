'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status'];
const TASKS_HDR = ['id', 'title', 'desc', 'dept', 'priority', 'deadline', 'executors', 'coExec', 'author', 'status', 'createdAt', 'updatedAt', 'revComment', 'waitReason'];

function baseSheets(extra) {
  return Object.assign({
    Users: [
      USERS_HDR,
      ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', ''],
      ['ann', 'Анна', 'Sales', 'Співробітник', 'pass1', '111222', '@ann_tg', 'ann@x', ''],
      ['ann_ops', 'Анна Опс', 'Ops', 'Співробітник', 'pass2', '', '', 'ops@x', ''],
      ['bob', 'Боб', 'Sales', 'Керівник', 'pass3', '', '', 'bob@x', '']
    ],
    Tasks: [TASKS_HDR],
    AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
    Settings: [['key', 'value']]
  }, extra || {});
}

describe('GAS users: loginUser, addUser, deleteUser', () => {
  it('loginUser validates credentials, missing fields, and deactivated accounts', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Users: [
          USERS_HDR,
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '999', '@adm', 'a@x', ''],
          ['off', 'Звільнений', 'IT', 'Співробітник', 'p1', '', '', '', 'деактивований']
        ]
      })
    });

    assert.equal(t.api.loginUser('', 'p').ok, false);
    assert.equal(t.api.loginUser('admin', 'wrong').err, 'Невірний пароль');
    assert.equal(t.api.loginUser('nobody', 'p').err, 'Користувача не знайдено');
    assert.match(t.api.loginUser('off', 'p1').err, /деактивовано/i);

    const ok = t.api.loginUser(' ADMIN ', 'adminpass');
    assert.equal(ok.ok, true);
    assert.equal(ok.user.login, 'admin');
    assert.equal(ok.user.tg, true);
  });

  it('addUser creates user for Адмін and rejects duplicates or non-admin', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.addUser({ login: 'newu', name: 'New', dept: 'IT', role: 'Співробітник', password: '123' }, 'bob').ok, false);
    assert.equal(t.api.addUser({ login: 'ann', name: 'Dup', dept: 'IT', role: 'Співробітник', password: '123' }, 'admin').ok, false);

    const res = t.api.addUser({ login: 'Kate', name: 'Катя', dept: 'HR', role: 'Співробітник', password: 'pw', email: 'k@x' }, 'admin');
    assert.equal(res.ok, true);
    const rows = t.rows('Users');
    const kate = rows.find(r => r[0] === 'kate');
    assert.ok(kate);
    assert.equal(kate[7], 'k@x');
  });

  it('deleteUser prevents deleting self or user with tasks, deletes idle user', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Tasks: [
          TASKS_HDR,
          ['T-1', 'Task', '', 'Sales', 'Середній', '2026-12-10', '["ann"]', '', 'bob', 'Нова', '2026-12-01', '2026-12-01', '', '']
        ]
      })
    });
    assert.equal(t.api.deleteUser('admin', 'admin').ok, false);
    assert.match(t.api.deleteUser('ann', 'admin').err, /задачі в історії/i);
    assert.equal(t.api.deleteUser('ann_ops', 'admin').ok, true);
    assert.equal(t.rows('Users').some(r => r[0] === 'ann_ops'), false);
  });
});

describe('GAS updateUser & cascade rename', () => {
  it('rejects collision with existing login and leaves all sheets untouched', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const res = t.api.updateUser('ann', { login: 'bob' }, 'admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /Логін вже існує: bob/);
    assert.ok(t.rows('Users').some(r => r[0] === 'ann'));
  });

  it('rejects empty, formula-prefixed, reserved, and hidden logins', () => {
    const t = createSandbox({ sheets: baseSheets() });
    for (const bad of ['', '   ', '=evil', '+evil', '-evil', '@evil', 'constructor', '__proto__', 'h', 'login', 'tasktracker_bot', '🎯test']) {
      const res = t.api.updateUser('ann', { login: bad }, 'admin');
      assert.equal(res.ok, false, `Expected failure for "${bad}"`);
    }
    assert.ok(t.rows('Users').some(r => r[0] === 'ann'));
  });

  it('performs atomic Users write, preserves F/G Telegram cols, and cascades across all sheets & day plans', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Tasks: [
          TASKS_HDR,
          ['T-1', 'Task 1', '', 'Sales', 'Високий', '2026-12-10', '["ann","ann_new"]', 'ann, bob', 'ann', 'В роботі', '2026-12-01', '2026-12-01', '', '']
        ],
        WorkloadLog: [
          ['login', 'date', 'start', 'end', 'status', 'note'],
          ['ann', '2026-12-05', '09:00', '18:00', 'Офіс', ''],
          ['ann_ops', '2026-12-05', '09:00', '18:00', 'Офіс', '']
        ],
        Comments: [
          ['id', 'taskId', 'author', 'text', 'ts'],
          ['C-1', 'T-1', 'ann', 'Привіт', '2026-12-01']
        ],
        TaskFiles: [
          ['id', 'taskId', 'name', 'url', 'uploadedBy', 'ts', 'kind'],
          ['F-1', 'T-1', 'doc.pdf', 'https://u', 'ann', '2026-12-01', 'file']
        ],
        InfoFiles: [
          ['id', 'infoId', 'name', 'url', 'uploadedBy', 'ts'],
          ['IF-1', 'I-1', 'kb.pdf', 'https://u', 'ann', '2026-12-01']
        ],
        TgCodes: [
          ['code', 'login', 'expires'],
          ['123456', 'ann', '2026-12-08']
        ],
        Settings: [
          ['key', 'value'],
          ['NOTIF_PREFS:ann', '{"tg":true,"email":false}']
        ]
      }),
      props: {
        'ttp_ann_2026-12-05': '[{"time":"10:00","text":"Call"}]',
        'ttp_ann_04.12.2026': '[{"time":"11:00","text":"Sync"}]',
        'ttp_ann_ops_2026-12-05': '[{"time":"09:00","text":"Ops"}]'
      }
    });

    const res = t.api.updateUser('ann', {
      login: 'ann_new',
      name: 'Анна Нова',
      dept: 'Marketing',
      role: 'Керівник',
      email: 'ann_new@x'
    }, 'admin');

    assert.equal(res.ok, true);
    assert.equal(res.renamedFrom, 'ann');
    assert.equal(res.renamedTo, 'ann_new');

    // Users: A:D updated, F:G preserved, password unchanged
    const uRow = t.rows('Users').find(r => r[0] === 'ann_new');
    assert.ok(uRow);
    assert.equal(uRow[1], 'Анна Нова');
    assert.equal(uRow[2], 'Marketing');
    assert.equal(uRow[3], 'Керівник');
    assert.equal(uRow[4], 'pass1');
    assert.equal(uRow[5], '111222');
    assert.equal(uRow[6], '@ann_tg');
    assert.equal(uRow[7], 'ann_new@x');

    // Tasks: deduplicated executors, coExec, author
    const task = t.rows('Tasks')[1];
    assert.deepEqual(JSON.parse(task[6]), ['ann_new']);
    assert.equal(task[7], '["ann_new","bob"]');
    assert.equal(task[8], 'ann_new');

    // WorkloadLog, Comments, TaskFiles, InfoFiles, TgCodes, Settings
    assert.equal(t.rows('WorkloadLog')[1][0], 'ann_new');
    assert.equal(t.rows('WorkloadLog')[2][0], 'ann_ops');
    assert.equal(t.rows('Comments')[1][2], 'ann_new');
    assert.equal(t.rows('TaskFiles')[1][4], 'ann_new');
    assert.equal(t.rows('InfoFiles')[1][4], 'ann_new');
    assert.equal(t.rows('TgCodes')[1][1], 'ann_new');
    assert.equal(t.rows('Settings')[1][0], 'NOTIF_PREFS:ann_new');

    // Day plans in PropertiesService (exact owner only, ISO + non-ISO)
    assert.equal(t.props['ttp_ann_2026-12-05'], undefined);
    assert.equal(t.props['ttp_ann_04.12.2026'], undefined);
    assert.equal(t.props['ttp_ann_new_2026-12-05'], '[{"time":"10:00","text":"Call"}]');
    assert.equal(t.props['ttp_ann_new_04.12.2026'], '[{"time":"11:00","text":"Sync"}]');
    assert.equal(t.props['ttp_ann_ops_2026-12-05'], '[{"time":"09:00","text":"Ops"}]');

    // AuditLog has USER_UPDATE old -> new
    const auditRow = t.rows('AuditLog').find(r => r[2] === 'USER_UPDATE');
    assert.ok(auditRow);
    assert.equal(auditRow[3], 'ann_new');
    assert.match(auditRow[4], /ann -> ann_new/);

    // getAppData visibility
    const oldData = t.api.getAppData('ann');
    assert.equal(oldData.ok, false);
    const newData = t.api.getAppData('ann_new');
    assert.equal(newData.ok, true);
    assert.equal(newData.tasks.length, 1);
    assert.equal(newData.tasks[0].id, 'T-1');
  });

  it('preflight rejects WorkloadLog date conflict before any writes', () => {
    const t = createSandbox({
      sheets: baseSheets({
        WorkloadLog: [
          ['login', 'date', 'start', 'end', 'status', 'note'],
          ['ann', '2026-12-05', '09:00', '18:00', 'Офіс', ''],
          ['ann_target', '2026-12-05', '10:00', '19:00', 'Віддалено', '']
        ],
        Tasks: [
          TASKS_HDR,
          ['T-1', 'Task', '', 'Sales', 'Середній', '', '["ann"]', '', 'bob', 'Нова', '', '', '', '']
        ]
      })
    });
    const res = t.api.updateUser('ann', { login: 'ann_target' }, 'admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /вже є графік на 2026-12-05/);
    // Nothing was mutated
    assert.equal(t.rows('Tasks')[1][6], '["ann"]');
    assert.ok(t.rows('Users').some(r => r[0] === 'ann'));
  });

  it('preflight rejects different day plan in target, but allows identical remainder', () => {
    const tConflict = createSandbox({
      sheets: baseSheets(),
      props: {
        'ttp_ann_2026-12-05': '[{"time":"10:00","text":"A"}]',
        'ttp_ann_target_2026-12-05': '[{"time":"10:00","text":"B"}]'
      }
    });
    const r1 = tConflict.api.updateUser('ann', { login: 'ann_target' }, 'admin');
    assert.equal(r1.ok, false);
    assert.match(r1.err, /вже є інший план дня/);
    assert.ok(tConflict.rows('Users').some(r => r[0] === 'ann'));

    const tSame = createSandbox({
      sheets: baseSheets(),
      props: {
        'ttp_ann_2026-12-05': '[{"time":"10:00","text":"Same"}]',
        'ttp_ann_target_2026-12-05': '[{"time":"10:00","text":"Same"}]'
      }
    });
    const r2 = tSame.api.updateUser('ann', { login: 'ann_target' }, 'admin');
    assert.equal(r2.ok, true);
    assert.equal(tSame.props['ttp_ann_2026-12-05'], undefined);
    assert.equal(tSame.props['ttp_ann_target_2026-12-05'], '[{"time":"10:00","text":"Same"}]');
  });

  it('profile-only edit keeps column A and historical AuditLog intact', () => {
    const t = createSandbox({
      sheets: baseSheets({
        AuditLog: [
          ['ts', 'actor', 'action', 'target', 'detail'],
          ['2026-12-01 10:00', 'ann', 'LOGIN', '', '']
        ]
      })
    });
    const res = t.api.updateUser('ann', { name: 'Анна П.', dept: 'HR', role: 'Керівник', password: 'newpw', email: 'p@x' }, 'admin');
    assert.equal(res.ok, true);
    const uRow = t.rows('Users').find(r => r[0] === 'ann');
    assert.equal(uRow[1], 'Анна П.');
    assert.equal(uRow[2], 'HR');
    assert.equal(uRow[3], 'Керівник');
    assert.equal(uRow[4], 'newpw');
    assert.equal(uRow[7], 'p@x');
    assert.equal(t.rows('AuditLog')[1][1], 'ann');
  });
});
