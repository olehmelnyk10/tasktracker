'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status', 'hrAccess'];
const TASKS_HDR = ['id', 'title', 'desc', 'dept', 'priority', 'deadline', 'executors', 'coExec', 'author', 'status', 'createdAt', 'updatedAt', 'revComment', 'waitReason'];

function baseSheets(extra) {
  return Object.assign({
    Users: [
      USERS_HDR,
      ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '', ''],
      ['ann', 'Анна', 'Sales', 'Співробітник', 'pass1', '111222', '@ann_tg', 'ann@x', '', ''],
      ['boss', 'Бос', 'Sales', 'Керівник', 'pass2', '', '', 'boss@x', '', 'TRUE'],
      ['hr_staff', 'Ейчар', 'HR', 'Співробітник', 'pass3', '', '', 'hr@x', '', 'так']
    ],
    Tasks: [TASKS_HDR],
    AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
    Settings: [['key', 'value']]
  }, extra || {});
}

describe('GAS _isHrFlag', () => {
  it('accepts boolean true and truthy string variants', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api._isHrFlag(true), true);
    for (const v of ['TRUE', 'true', 'True', '1', 'так', ' Так ', ' true ']) {
      assert.equal(t.api._isHrFlag(v), true, `Expected true for "${v}"`);
    }
  });

  it('rejects empty, false, and invalid values', () => {
    const t = createSandbox({ sheets: baseSheets() });
    for (const v of [false, '', '   ', null, undefined, 0, '0', 'no', 'ні', 'false', 'yes', 2, {}]) {
      assert.equal(t.api._isHrFlag(v), false, `Expected false for ${String(v)}`);
    }
  });
});

describe('GAS hasHrAccess', () => {
  it('Адмін has access regardless of hrAccess flag', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.hasHrAccess({ active: true, role: 'Адмін', hrAccess: false }), true);
  });

  it('Керівник with hrAccess → true, without → false', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.hasHrAccess({ active: true, role: 'Керівник', hrAccess: true }), true);
    assert.equal(t.api.hasHrAccess({ active: true, role: 'Керівник', hrAccess: false }), false);
  });

  it('Співробітник with hrAccess → true', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.hasHrAccess({ active: true, role: 'Співробітник', hrAccess: true }), true);
  });

  it('deactivated user with hrAccess → false; null → false', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.hasHrAccess({ active: false, role: 'Керівник', hrAccess: true }), false);
    assert.equal(t.api.hasHrAccess(null), false);
  });
});

describe('GAS getUser / loginUser carry hrAccess', () => {
  it('getUser reads 10th column and treats short 9-column rows as false', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status'],
          ['nine', 'Девʼять', 'IT', 'Співробітник', 'p', '', '', '', ''],
          ['ten', 'Десять', 'IT', 'Керівник', 'p', '', '', '', '', 'TRUE']
        ]
      })
    });
    assert.equal(t.api.getUser('nine').hrAccess, false);
    assert.equal(t.api.getUser('ten').hrAccess, true);
  });

  it('loginUser returns hrAccess for accessible account', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const ok = t.api.loginUser('boss', 'pass2');
    assert.equal(ok.ok, true);
    assert.equal(ok.user.hrAccess, true);

    const noHr = t.api.loginUser('ann', 'pass1');
    assert.equal(noHr.user.hrAccess, false);
  });

  it('loginUser on legacy 9-column row returns hrAccess false', () => {
    const t = createSandbox({
      sheets: {
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status'],
          ['legacy', 'Легасі', 'IT', 'Керівник', 'pw', '', '', '', '']
        ],
        Tasks: [TASKS_HDR],
        AuditLog: [['ts', 'actor', 'action', 'target', 'detail']]
      }
    });
    const res = t.api.loginUser('legacy', 'pw');
    assert.equal(res.ok, true);
    assert.equal(res.user.hrAccess, false);
  });
});

describe('GAS getAppData hrAccess fields', () => {
  it('exposes hrAccess per user and meHrAccess for Адмін', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const data = t.api.getAppData('admin');
    assert.equal(data.ok, true);
    assert.equal(data.meHrAccess, true);

    const byLogin = {};
    data.users.forEach(u => { byLogin[u.login] = u; });
    assert.equal(byLogin.boss.hrAccess, true);
    assert.equal(byLogin.ann.hrAccess, false);
    assert.equal(byLogin.hr_staff.hrAccess, true);
  });

  it('meHrAccess reflects Керівник with hrAccess', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const data = t.api.getAppData('boss');
    assert.equal(data.ok, true);
    assert.equal(data.meHrAccess, true);
  });

  it('meHrAccess false for Співробітник without hrAccess', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const data = t.api.getAppData('ann');
    assert.equal(data.ok, true);
    assert.equal(data.meHrAccess, false);
  });
});

describe('GAS addUser / updateUser write hrAccess', () => {
  it('addUser writes 10th column TRUE when hrAccess set, blank otherwise', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const res = t.api.addUser({ login: 'kate', name: 'Катя', dept: 'HR', role: 'Керівник', password: 'pw', hrAccess: true }, 'admin');
    assert.equal(res.ok, true);
    const kate = t.rows('Users').find(r => r[0] === 'kate');
    assert.ok(kate);
    assert.equal(kate[9], 'TRUE');

    t.api.addUser({ login: 'noa', name: 'Ноа', dept: 'IT', role: 'Співробітник', password: 'pw' }, 'admin');
    const noa = t.rows('Users').find(r => r[0] === 'noa');
    assert.equal(noa[9], '');
  });

  it('updateUser sets and clears hrAccess while preserving F/G Telegram columns', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const resOn = t.api.updateUser('ann', { hrAccess: true }, 'admin');
    assert.equal(resOn.ok, true);
    let row = t.rows('Users').find(r => r[0] === 'ann');
    assert.equal(row[9], 'TRUE');
    assert.equal(row[5], '111222');
    assert.equal(row[6], '@ann_tg');

    const resOff = t.api.updateUser('boss', { hrAccess: false }, 'admin');
    assert.equal(resOff.ok, true);
    row = t.rows('Users').find(r => r[0] === 'boss');
    assert.equal(row[9], '');
  });

  it('updateUser leaves hrAccess untouched when field omitted', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const res = t.api.updateUser('boss', { name: 'Бос Бос' }, 'admin');
    assert.equal(res.ok, true);
    const row = t.rows('Users').find(r => r[0] === 'boss');
    assert.equal(row[9], 'TRUE');
  });

  it('short 9-column user remains readable after hrAccess update', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status'],
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', ''],
          ['legacy', 'Легасі', 'IT', 'Керівник', 'pw', '', '', '', '']
        ]
      })
    });
    assert.equal(t.api.getUser('legacy').hrAccess, false);
    const res = t.api.updateUser('legacy', { hrAccess: true }, 'admin');
    assert.equal(res.ok, true);
    const row = t.rows('Users').find(r => r[0] === 'legacy');
    assert.equal(row[9], 'TRUE');
    assert.equal(t.api.getUser('legacy').hrAccess, true);
  });
});

describe('GAS initSheets hrAccess migration', () => {
  it('adds hrAccess header (col J) to an existing 9-column Users sheet without touching data', () => {
    const t = createSandbox({
      sheets: {
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status'],
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', ''],
          ['ann', 'Анна', 'Sales', 'Співробітник', 'pass1', '111222', '@ann_tg', 'ann@x', '']
        ],
        Tasks: [TASKS_HDR],
        AuditLog: [['ts', 'actor', 'action', 'target', 'detail']]
      }
    });
    t.api.initSheets();
    const users = t.rows('Users');
    assert.equal(users[0][9], 'hrAccess');
    // Не перезаписує наявні заголовки 1..9
    assert.deepEqual(users[0].slice(0, 9), ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status']);
    // Дані збережено
    assert.equal(users[1][0], 'admin');
    assert.equal(users[2][5], '111222');
    assert.equal(users[2][6], '@ann_tg');
  });

  it('keeps an existing matching hrAccess header and reports no conflict', () => {
    const t = createSandbox({
      sheets: {
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status', 'hrAccess'],
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '']
        ],
        Tasks: [TASKS_HDR]
      }
    });
    t.api.initSheets();
    assert.equal(t.rows('Users')[0][9], 'hrAccess');
    const logs = t.log.map(a => String(a[0])).join('\n');
    assert.match(logs, /✅ Всі листи ініціалізовано/);
  });

  it('reports a conflict for a different non-empty header without changing it', () => {
    const t = createSandbox({
      sheets: {
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status', 'HR_CUSTOM'],
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '']
        ],
        Tasks: [TASKS_HDR]
      }
    });
    t.api.initSheets();
    // Значення не перезаписано
    assert.equal(t.rows('Users')[0][9], 'HR_CUSTOM');
    const logs = t.log.map(a => String(a[0])).join('\n');
    assert.match(logs, /інше значення/);
    assert.doesNotMatch(logs, /✅ Всі листи ініціалізовано/);
  });

  it('preserves a formula in the header cell and reports the conflict instead of overwriting', () => {
    const t = createSandbox({
      sheets: {
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status', '=""'],
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '']
        ],
        Tasks: [TASKS_HDR]
      }
    });
    t.api.initSheets();
    // Формулу не перезаписали
    assert.equal(t.rows('Users')[0][9], '=""');
    // Конфлікт залоговано, успішний лог не виведено
    const logs = t.log.map(a => String(a[0])).join('\n');
    assert.match(logs, /hrAccess/);
    assert.doesNotMatch(logs, /✅ Всі листи ініціалізовано/);
  });

  it('reports a write failure instead of swallowing it, and skips the success log', () => {
    const t = createSandbox({
      sheets: {
        Users: [
          ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status'],
          ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '']
        ],
        Tasks: [TASKS_HDR]
      }
    });
    // Імітуємо захищений аркуш: запис J1 кидає помилку
    const usersSheet = t.sheets.Users;
    const origGetRange = usersSheet.getRange.bind(usersSheet);
    usersSheet.getRange = function (r, c, nr, nc) {
      const rng = origGetRange(r, c, nr, nc);
      if (r === 1 && c === 10) {
        return { getFormula: () => '', getValues: () => [['']], setValue() { throw new Error('protected'); } };
      }
      return rng;
    };

    assert.doesNotThrow(() => t.api.initSheets());
    assert.equal(t.rows('Users')[0][9], undefined);
    const logs = t.log.map(a => String(a[0])).join('\n');
    assert.match(logs, /не встановлено/);
    assert.doesNotMatch(logs, /✅ Всі листи ініціалізовано/);
  });
});
