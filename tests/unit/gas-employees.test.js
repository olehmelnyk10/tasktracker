'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status', 'hrAccess'];
const EMP_HDR = ['id', 'fullName', 'dept', 'position', 'phone', 'email', 'birthDate', 'managerId',
  'city', 'workSchedule', 'startDate', 'topics', 'photoUrl', 'createdAt', 'updatedAt', 'updatedBy'];

function empRow(o) {
  return [
    o.id, o.fullName || '', o.dept || '', o.position || '', o.phone || '', o.email || '',
    o.birthDate || '', o.managerId || '', o.city || '', o.workSchedule || '',
    o.startDate || '', o.topics || '', o.photoUrl || '',
    o.createdAt || '2024-01-01 10:00:00', o.updatedAt || '2024-01-01 10:00:00', o.updatedBy || 'admin'
  ];
}

function baseSheets(extra) {
  return Object.assign({
    Users: [
      USERS_HDR,
      ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '', ''],
      ['ann', 'Анна', 'Sales', 'Співробітник', 'pass1', '', '', 'ann@x', '', ''],
      ['boss', 'Бос', 'Sales', 'Керівник', 'pass2', '', '', 'boss@x', '', ''],
      ['hrboss', 'Ейчар Бос', 'HR', 'Керівник', 'pass3', '', '', 'hrboss@x', '', 'TRUE'],
      ['gone', 'Звільнений', 'IT', 'Співробітник', 'pass4', '', '', 'gone@x', 'деактивований', '']
    ],
    Employees: [EMP_HDR],
    Tasks: [['id', 'title', 'desc', 'dept', 'priority', 'deadline', 'executors', 'coExec', 'author', 'status', 'createdAt', 'updatedAt', 'revComment', 'waitReason']],
    AuditLog: [['timestamp', 'actor', 'action', 'targetId', 'detail']],
    Settings: [['key', 'value']]
  }, extra || {});
}

function employeesFixture() {
  return [
    EMP_HDR,
    // Іван — керівник двох підлеглих
    empRow({ id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник відділу', birthDate: '1985-03-01', startDate: '2020-01-15' }),
    // Андрій і Богдан — підлеглі Івана
    empRow({ id: 'E-2', fullName: 'Андрій Сидоренко', dept: 'IT', position: 'Розробник', managerId: 'E-1', birthDate: '1990-05-12', startDate: '2022-09-01' }),
    empRow({ id: 'E-3', fullName: 'Богдан Коваль', dept: 'IT', position: 'Тестувальник', managerId: 'E-1', birthDate: '1993-11-20', startDate: '2023-02-10' })
  ];
}

function rowById(t, id) {
  return t.rows('Employees').find(r => String(r[0]) === id);
}

describe('GAS getEmployees: приватність і зв\'язки', () => {
  it('Співробітник без hrAccess не отримує ключів birthDate/startDate', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.getEmployees('ann');
    assert.equal(res.ok, true);
    assert.equal(res.canEdit, false);
    assert.ok(res.items.length >= 3);
    res.items.forEach(item => {
      assert.equal('birthDate' in item, false, 'birthDate must be absent for ' + item.id);
      assert.equal('startDate' in item, false, 'startDate must be absent for ' + item.id);
    });
  });

  it('Керівник без hrAccess також не бачить приватних дат', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.getEmployees('boss');
    assert.equal(res.ok, true);
    assert.equal(res.canEdit, false);
    res.items.forEach(item => {
      assert.equal('birthDate' in item, false);
      assert.equal('startDate' in item, false);
    });
  });

  it('Адмін бачить обидві дати у форматі YYYY-MM-DD і canEdit=true', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.getEmployees('admin');
    assert.equal(res.ok, true);
    assert.equal(res.canEdit, true);
    const ivan = res.items.find(i => i.id === 'E-1');
    assert.equal(ivan.birthDate, '1985-03-01');
    assert.equal(ivan.startDate, '2020-01-15');
  });

  it('Керівник із hrAccess: true бачить дати й canEdit=true', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.getEmployees('hrboss');
    assert.equal(res.ok, true);
    assert.equal(res.canEdit, true);
    const andrew = res.items.find(i => i.id === 'E-2');
    assert.equal(andrew.birthDate, '1990-05-12');
    assert.equal(andrew.startDate, '2022-09-01');
  });

  it('рахує managerName та subordinatesCount і сортує за ПІБ (uk)', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.getEmployees('admin');
    const byId = {};
    res.items.forEach(i => { byId[i.id] = i; });

    assert.equal(byId['E-1'].subordinatesCount, 2);
    assert.equal(byId['E-2'].subordinatesCount, 0);
    assert.equal(byId['E-2'].managerId, 'E-1');
    assert.equal(byId['E-2'].managerName, 'Іван Петренко');
    assert.equal(byId['E-1'].managerName, '');

    const names = Array.from(res.items, i => i.fullName);
    assert.deepEqual(names, ['Андрій Сидоренко', 'Богдан Коваль', 'Іван Петренко']);
  });

  it('відхиляє неавторизованого та деактивованого', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    assert.equal(t.api.getEmployees('nobody').err, 'Не авторизовано');
    assert.equal(t.api.getEmployees('gone').err, 'Акаунт деактивовано');
  });
});

describe('GAS saveEmployee: права, валідація, нормалізація', () => {
  it('відмовляє без HR-прав', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.saveEmployee({ fullName: 'Новий', dept: 'IT', position: 'Dev' }, 'ann');
    assert.equal(res.ok, false);
    assert.equal(res.err, 'Недостатньо прав');
  });

  it('валідує обов\'язкові поля fullName/dept/position', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    assert.equal(t.api.saveEmployee({ fullName: '  ', dept: 'IT', position: 'Dev' }, 'admin').ok, false);
    assert.equal(t.api.saveEmployee({ fullName: 'Імʼя', dept: '', position: 'Dev' }, 'admin').ok, false);
    assert.equal(t.api.saveEmployee({ fullName: 'Імʼя', dept: 'IT', position: '   ' }, 'admin').ok, false);
  });

  it('створює картку, обрізає city та захищає +380 від формули', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.saveEmployee({
      fullName: 'Олена Ткачук', dept: 'HR', position: 'Рекрутер',
      phone: '+380501112233', city: '  Київ  '
    }, 'admin');
    assert.equal(res.ok, true);
    assert.match(res.id, /^E-/);

    const row = rowById(t, res.id);
    assert.ok(row);
    assert.equal(row[8], 'Київ');
    assert.equal(row[4], "'+380501112233");
    assert.equal(t.api.getEmployees('admin').items.find(i => i.id === res.id).phone, '+380501112233');
  });

  it('забороняє робити керівника самим собою', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.saveEmployee({ id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'X', managerId: 'E-1' }, 'admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /сам собі/i);
  });

  it('відхиляє неіснуючий managerId', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.saveEmployee({ fullName: 'Новий', dept: 'IT', position: 'Dev', managerId: 'E-NOPE' }, 'admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /Керівника не знайдено/);
  });

  it('приймає ручний ввід керівника (managerName) без managerId і повертає його у getEmployees', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.saveEmployee({
      fullName: 'Олена Ручна', dept: 'HR', position: 'Рекрутер',
      managerId: '', managerName: 'Зовнішній Керівник'
    }, 'admin');
    assert.equal(res.ok, true);
    const saved = t.api.getEmployees('admin').items.find(i => i.id === res.id);
    assert.equal(saved.managerId, '');
    assert.equal(saved.managerName, 'Зовнішній Керівник');
  });

  it('при редагуванні зберігає createdAt і photoUrl, якщо photoUrl не передано', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Employees: [
          EMP_HDR,
          empRow({ id: 'E-9', fullName: 'Старе Імʼя', dept: 'IT', position: 'Dev', photoUrl: 'https://drive/photo.jpg', createdAt: '2021-06-01 09:00:00' })
        ]
      })
    });
    const res = t.api.saveEmployee({ id: 'E-9', fullName: 'Нове Імʼя', dept: 'Ops', position: 'Lead' }, 'admin');
    assert.equal(res.ok, true);
    const row = rowById(t, 'E-9');
    assert.equal(row[1], 'Нове Імʼя');
    assert.equal(row[13], '2021-06-01 09:00:00');
    assert.equal(row[12], 'https://drive/photo.jpg');
  });

  it('відхиляє некоректну, формульну або дату зі сміттям до запису в аркуш', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const beforeLen = t.rows('Employees').length;
    const beforeE1 = rowById(t, 'E-1').slice();

    const bad = t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', birthDate: 'не-дата'
    }, 'admin');
    assert.equal(bad.ok, false);
    assert.match(bad.err, /Некоректна дата/);

    const formula = t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', startDate: '=NOW()'
    }, 'admin');
    assert.equal(formula.ok, false);
    assert.match(formula.err, /Некоректна дата/);

    const trailingJunk = t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', birthDate: '1990-05-12oops'
    }, 'admin');
    assert.equal(trailingJunk.ok, false);
    assert.match(trailingJunk.err, /Некоректна дата/);

    assert.equal(t.rows('Employees').length, beforeLen, 'жодного рядка не додано');
    assert.deepEqual(rowById(t, 'E-1'), beforeE1, 'наявний рядок E-1 не змінився');
  });

  it('оборотно зберігає значення з провідним апострофом (включно з \'\' та \'=) і захищає AuditLog від формул', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    for (const sample of ["'O'Connor", "''Double", "'=SUM(1,2)"]) {
      const res = t.api.saveEmployee({ fullName: sample, dept: 'IT', position: 'Dev' }, 'admin');
      assert.equal(res.ok, true);
      assert.equal(t.api.getEmployees('admin').items.find(i => i.id === res.id).fullName, sample);
    }

    const fRes = t.api.saveEmployee({
      fullName: '=HYPERLINK("http://evil")', dept: 'IT', position: 'Dev'
    }, 'admin');
    assert.equal(fRes.ok, true);
    const auditRows = t.rows('AuditLog');
    const lastDetail = auditRows[auditRows.length - 1][4];
    assert.equal(lastDetail.charAt(0), "'", 'деталь аудиту екранована від формули');
  });

  it('порожні дати лишаються порожніми (не падають)', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.saveEmployee({
      fullName: 'Без Дат', dept: 'IT', position: 'Dev', birthDate: '', startDate: '   '
    }, 'admin');
    assert.equal(res.ok, true);
    const row = rowById(t, res.id);
    assert.equal(row[6], '');
    assert.equal(row[10], '');
  });

  it('відхиляє опосередкований цикл підпорядкування (A→B→A)', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Employees: [
          EMP_HDR,
          empRow({ id: 'E-A', fullName: 'Альфа', dept: 'IT', position: 'Dev', managerId: 'E-B' }),
          empRow({ id: 'E-B', fullName: 'Бета', dept: 'IT', position: 'Lead' })
        ]
      })
    });
    // E-B стає підлеглим E-A, хоча E-A вже підлеглий E-B → цикл
    const res = t.api.saveEmployee({ id: 'E-B', fullName: 'Бета', dept: 'IT', position: 'Lead', managerId: 'E-A' }, 'admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /цикл/i);
    assert.equal(rowById(t, 'E-B')[7], '', 'managerId не змінено');
  });

  it('не зациклюється на вже наявному циклі в даних', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Employees: [
          EMP_HDR,
          empRow({ id: 'E-X', fullName: 'Ікс', dept: 'IT', position: 'Dev', managerId: 'E-Y' }),
          empRow({ id: 'E-Y', fullName: 'Ігрек', dept: 'IT', position: 'Lead', managerId: 'E-X' }),
          empRow({ id: 'E-Z', fullName: 'Зет', dept: 'IT', position: 'QA' })
        ]
      })
    });
    // Оновлення наявної картки E-Z під E-X: обхід E-X→E-Y→E-X має спрацювати через seen-guard
    const res = t.api.saveEmployee({ id: 'E-Z', fullName: 'Зет', dept: 'IT', position: 'QA', managerId: 'E-X' }, 'admin');
    assert.equal(res.ok, true);
    assert.equal(rowById(t, 'E-Z')[7], 'E-X');
  });

  it('повторно перевіряє HR-доступ після взяття лока та повідомляє про збій flush()', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    // Симулюємо відкликання HR-доступу під час очікування лока
    t.sandbox.LockService = {
      getScriptLock: () => ({
        waitLock: () => {
          const uRows = t.rows('Users');
          const hrRow = uRows.find(r => r[0] === 'hrboss');
          if (hrRow) hrRow[9] = '';
        },
        releaseLock: () => {}
      })
    };
    const revoked = t.api.saveEmployee({ fullName: 'Хтось', dept: 'IT', position: 'Dev' }, 'hrboss');
    assert.equal(revoked.ok, false);
    assert.equal(revoked.err, 'Недостатньо прав');

    const t2 = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    t2.sandbox.SpreadsheetApp.flush = () => { throw new Error('network timeout'); };
    const failedFlush = t2.api.saveEmployee({ fullName: 'Тест Flush', dept: 'IT', position: 'Dev' }, 'admin');
    assert.equal(failedFlush.ok, false);
    assert.equal(failedFlush.uncertain, true);
    assert.match(failedFlush.err, /network timeout/);
  });

  it('повертає "Система зайнята", якщо не вдалося взяти лок (save і delete)', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    t.sandbox.LockService = { getScriptLock: () => ({ waitLock: () => { throw new Error('busy'); }, releaseLock: () => {} }) };

    const save = t.api.saveEmployee({ fullName: 'Тест', dept: 'IT', position: 'Dev' }, 'admin');
    assert.equal(save.ok, false);
    assert.equal(save.err, 'Система зайнята, спробуйте ще раз');

    const del = t.api.deleteEmployee('E-2', 'clear', '', null, 'admin');
    assert.equal(del.ok, false);
    assert.equal(del.err, 'Система зайнята, спробуйте ще раз');

    // дані не змінені
    assert.ok(rowById(t, 'E-2'));
  });
});

describe('GAS deleteEmployee: режими перенесення підлеглих', () => {
  it('видаляє без підлеглих', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.deleteEmployee('E-2', 'clear', '', null, 'admin');
    assert.equal(res.ok, true);
    assert.equal(res.reassignedCount, 0);
    assert.equal(rowById(t, 'E-2'), undefined);
  });

  it('mode=existing переносить підлеглих на вказаного керівника', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.deleteEmployee('E-1', 'existing', 'E-3', null, 'admin');
    assert.equal(res.ok, true);
    assert.equal(res.reassignedCount, 2);
    assert.equal(rowById(t, 'E-1'), undefined);
    // E-2 переведено під E-3, а у підвищеного E-3 старий managerId очищено
    assert.equal(rowById(t, 'E-2')[7], 'E-3');
    assert.equal(rowById(t, 'E-3')[7], '');
  });

  it('mode=new створює нового керівника і переносить підлеглих', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.deleteEmployee('E-1', 'new', '', { fullName: 'Новий Бос', dept: 'IT', position: 'Керівник' }, 'admin');
    assert.equal(res.ok, true);
    assert.equal(res.reassignedCount, 2);
    assert.match(res.newManagerId, /^E-/);

    const boss = rowById(t, res.newManagerId);
    assert.ok(boss);
    assert.equal(boss[1], 'Новий Бос');
    assert.equal(rowById(t, 'E-2')[7], res.newManagerId);
    assert.equal(rowById(t, 'E-3')[7], res.newManagerId);
    assert.equal(rowById(t, 'E-1'), undefined);
  });

  it('mode=existing: підвищений підлеглий не лишається підлеглим сам собі', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.deleteEmployee('E-1', 'existing', 'E-2', null, 'admin');
    assert.equal(res.ok, true);
    assert.equal(res.reassignedCount, 2);
    // E-2 сам став керівником → його managerId очищено, E-3 переведено під E-2
    assert.equal(rowById(t, 'E-2')[7], '');
    assert.equal(rowById(t, 'E-3')[7], 'E-2');
    assert.equal(rowById(t, 'E-1'), undefined);
  });

  it('mode=new валідує обов\'язкові поля нового керівника', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.deleteEmployee('E-1', 'new', '', { fullName: '', dept: 'IT', position: 'X' }, 'admin');
    assert.equal(res.ok, false);
    // ціль не видалена
    assert.ok(rowById(t, 'E-1'));
  });

  it('mode=clear очищає managerId у підлеглих', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res = t.api.deleteEmployee('E-1', 'clear', '', null, 'admin');
    assert.equal(res.ok, true);
    assert.equal(res.reassignedCount, 2);
    assert.equal(rowById(t, 'E-2')[7], '');
    assert.equal(rowById(t, 'E-3')[7], '');
    assert.equal(rowById(t, 'E-1'), undefined);
  });

  it('mode=existing відхиляє самого себе та неіснуючого', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const self = t.api.deleteEmployee('E-1', 'existing', 'E-1', null, 'admin');
    assert.equal(self.ok, false);
    assert.match(self.err, /самого себе/i);

    const missing = t.api.deleteEmployee('E-1', 'existing', 'E-NOPE', null, 'admin');
    assert.equal(missing.ok, false);
    assert.match(missing.err, /Керівника не знайдено/);

    const empty = t.api.deleteEmployee('E-1', 'existing', '', null, 'admin');
    assert.equal(empty.ok, false);

    // ціль незмінна після відмов
    assert.ok(rowById(t, 'E-1'));
    assert.equal(rowById(t, 'E-2')[7], 'E-1');
  });

  it('mode=existing відхиляє нащадка перенесеного підлеглого (захист від циклу)', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Employees: [
          EMP_HDR,
          empRow({ id: 'E-1', fullName: 'Директор', dept: 'IT', position: 'Dir' }),
          empRow({ id: 'E-2', fullName: 'Тімлід', dept: 'IT', position: 'Lead', managerId: 'E-1' }),
          empRow({ id: 'E-4', fullName: 'Джуніор', dept: 'IT', position: 'Dev', managerId: 'E-2' })
        ]
      })
    });
    const res = t.api.deleteEmployee('E-1', 'existing', 'E-4', null, 'admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /цикл/i);
    assert.ok(rowById(t, 'E-1'));
    assert.equal(rowById(t, 'E-2')[7], 'E-1');
  });

  it('mode=new відкочує нового керівника і підлеглих при збої deleteRow', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const beforeE1 = rowById(t, 'E-1').slice();
    const beforeE2 = rowById(t, 'E-2').slice();
    const beforeE3 = rowById(t, 'E-3').slice();
    const empSheet = t.sandbox.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Employees');
    const origDeleteRow = empSheet.deleteRow.bind(empSheet);
    let failFirst = true;
    empSheet.deleteRow = row => {
      if (failFirst) { failFirst = false; throw new Error('delete failed'); }
      return origDeleteRow(row);
    };
    const res = t.api.deleteEmployee('E-1', 'new', '', { fullName: 'Новий Бос', dept: 'IT', position: 'Lead' }, 'admin');
    assert.equal(res.ok, false);
    assert.equal(t.rows('Employees').length, 4, 'створеного керівника відкочено');
    assert.deepEqual(Array.from(rowById(t, 'E-1')), beforeE1, 'цільовий рядок E-1 незмінний');
    assert.deepEqual(Array.from(rowById(t, 'E-2')), beforeE2, 'підлеглий E-2 повністю відновлений (включно з updatedAt/updatedBy)');
    assert.deepEqual(Array.from(rowById(t, 'E-3')), beforeE3, 'підлеглий E-3 повністю відновлений (включно з updatedAt/updatedBy)');
  });

  it('відхиляє невідомий режим та відсутнього співробітника', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    assert.equal(t.api.deleteEmployee('E-1', 'bogus', '', null, 'admin').ok, false);
    assert.equal(t.api.deleteEmployee('E-404', 'clear', '', null, 'admin').err, 'Співробітника не знайдено');
  });

  it('відмовляє без HR-прав', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    assert.equal(t.api.deleteEmployee('E-1', 'clear', '', null, 'ann').err, 'Недостатньо прав');
  });
});

describe('GAS seedEmployeesFromUsers: одноразова міграція', () => {
  it('переносить лише активних і не створює дублікатів при повторному виклику', () => {
    const t = createSandbox({ sheets: baseSheets() });

    const first = t.api.seedEmployeesFromUsers();
    assert.equal(first.ok, true);

    const names = t.rows('Employees').slice(1).map(r => r[1]);
    assert.deepEqual(names.slice().sort(), ['Адмін', 'Анна', 'Бос', 'Ейчар Бос'].sort());
    assert.equal(names.includes('Звільнений'), false);

    // email підтягується з 8-ї колонки
    const ann = t.rows('Employees').find(r => r[1] === 'Анна');
    assert.equal(ann[5], 'ann@x');
    assert.equal(ann[2], 'Sales');
    assert.equal(ann[15], 'seed');

    const second = t.api.seedEmployeesFromUsers();
    assert.equal(second.ok, true);
    assert.equal(second.created, 0);
    assert.equal(t.rows('Employees').length, 1 + 4, 'повторний запуск не додає дублікатів');
  });

  it('використовує login як email, якщо логін містить @', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Users: [
          USERS_HDR,
          ['admin', 'Адмін', 'IT', 'Адмін', 'pw', '', '', '', '', ''],
          ['kate@x.com', 'Катя', 'HR', 'Співробітник', 'pw', '', '', '', '', '']
        ]
      })
    });
    t.api.seedEmployeesFromUsers();
    const kate = t.rows('Employees').find(r => r[1] === 'Катя');
    assert.equal(kate[5], 'kate@x.com');
  });
  it('не трактує властивості Object.prototype як дублікат і бере скрипт-лок', () => {
    const t = createSandbox({
      sheets: baseSheets({
        Users: [
          USERS_HDR,
          ['ctor@x.com', 'constructor', 'IT', 'Співробітник', 'pw', '', '', 'ctor@x.com', '', '']
        ]
      })
    });
    const res = t.api.seedEmployeesFromUsers();
    assert.equal(res.ok, true);
    assert.equal(res.created, 1);
    assert.ok(t.rows('Employees').find(r => r[1] === 'constructor'));

    t.sandbox.LockService = { getScriptLock: () => ({ waitLock: () => { throw new Error('busy'); }, releaseLock: () => {} }) };
    const busy = t.api.seedEmployeesFromUsers();
    assert.equal(busy.ok, false);
    assert.equal(busy.err, 'Система зайнята, спробуйте ще раз');
  });
});

describe('GAS initSheets: аркуш Employees', () => {
  it('створює Employees з 16 заголовками у заданому порядку, якщо аркуша ще немає', () => {
    const sheets = baseSheets();
    delete sheets.Employees;
    const t = createSandbox({ sheets });
    t.api.initSheets();
    assert.deepEqual(Array.from(t.rows('Employees')[0]), EMP_HDR);
  });

  it('дописує заголовки у наявний порожній аркуш Employees і повідомляє про конфлікт схеми', () => {
    const tEmpty = createSandbox({ sheets: baseSheets({ Employees: [] }) });
    tEmpty.api.initSheets();
    assert.deepEqual(Array.from(tEmpty.rows('Employees')[0]), EMP_HDR);

    const tConflict = createSandbox({ sheets: baseSheets({ Employees: [['wrongCol', 'other']] }) });
    assert.throws(() => tConflict.api.initSheets(), /Конфлікт схеми/);
    assert.deepEqual(Array.from(tConflict.rows('Employees')[0]), ['wrongCol', 'other'], 'дані не перезаписані');
  });

  it('не перезаписує наявний аркуш Employees із даними', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    t.api.initSheets();
    assert.equal(t.rows('Employees').length, 4);
    assert.equal(t.api.getEmployees('admin').items.length, 3);
  });

  it('_empSheet відхиляє невалідний порядок заголовків у getEmployees і не перезаписує формулу в рядку 1', () => {
    const badOrder = createSandbox({ sheets: baseSheets({ Employees: [['fullName', 'id']] }) });
    const res = badOrder.api.getEmployees('admin');
    assert.equal(res.ok, false);
    assert.match(res.err, /Конфлікт схеми/);

    const tFormula = createSandbox({ sheets: baseSheets({ Employees: [[''], ['E-1']] }) });
    const empSh = tFormula.sandbox.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Employees');
    const origGetRange = empSh.getRange.bind(empSh);
    empSh.getRange = (r, c, nr, nc) => {
      const rng = origGetRange(r, c, nr, nc);
      if (r === 1 && c === 1 && (nr === undefined || nr === 1) && (nc === undefined || nc === 1)) {
        rng.getFormula = () => '=IMPORTRANGE("x","y")';
      }
      return rng;
    };
    assert.throws(() => tFormula.api.initSheets(), /містить формулу/);
  });

  it('повторює генерацію ID при колізії в saveEmployee та фіксує невизначений відкат при збої flush/restore', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    // Підміняємо getUuid: перший виклик дає колізію з E-1 (якщо E-11111111 існує)
    const empSh = t.sandbox.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Employees');
    empSh.appendRow(empRow({ id: 'E-AAAAAAAA', fullName: 'Колізія', dept: 'IT', position: 'Dev' }));
    let calls = 0;
    t.sandbox.Utilities.getUuid = () => (++calls === 1 ? 'aaaaaaaa-0000' : 'bbbbbbbb-0000');
    const created = t.api.saveEmployee({ fullName: 'Унікальний', dept: 'IT', position: 'Dev' }, 'admin');
    assert.equal(created.ok, true);
    assert.equal(created.id, 'E-BBBBBBBB');

    // Збій відновлення підлеглих → замісний керівник лишається, uncertain=true
    const t2 = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const sh2 = t2.sandbox.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Employees');
    const origGetRange2 = sh2.getRange.bind(sh2);
    let failRestore = false;
    sh2.deleteRow = () => { failRestore = true; throw new Error('delete boom'); };
    sh2.getRange = (r, c, nr, nc) => {
      const rng = origGetRange2(r, c, nr, nc);
      if (failRestore && c === 8) {
        rng.setValue = () => { throw new Error('restore boom'); };
      }
      return rng;
    };
    const delRes = t2.api.deleteEmployee('E-1', 'new', '', { fullName: 'Заміна', dept: 'IT', position: 'Lead' }, 'admin');
    assert.equal(delRes.ok, false);
    assert.equal(delRes.uncertain, true);
    assert.equal(t2.rows('Employees').length, 5, 'замісний керівник збережений, бо відкат підлеглих неповний');
  });
});

describe('GAS uploadEmployeePhoto та очищення фото в saveEmployee/deleteEmployee', () => {
  const TINY_JPG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');

  it('відмовляє без HR-прав, для неавторизованого та деактивованого', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    for (const login of ['ann', 'boss', 'gone', 'nobody']) {
      const res = t.api.uploadEmployeePhoto('photo.jpg', TINY_JPG_B64, 'image/jpeg', login);
      assert.equal(res.ok, false, 'should reject ' + login);
      assert.equal(res.err, 'Недостатньо прав');
    }
    assert.equal(t.calls.drive.length, 0);
  });

  it('відхиляє невалідні MIME-типи (зокрема image/svg+xml та application/pdf)', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    for (const badMime of ['image/svg+xml', 'application/pdf', 'text/html', '']) {
      const res = t.api.uploadEmployeePhoto('a.svg', TINY_JPG_B64, badMime, 'admin');
      assert.equal(res.ok, false, 'should reject mime ' + badMime);
      assert.match(res.err, /JPEG, PNG або WebP/);
    }
    assert.equal(t.calls.drive.length, 0);
  });

  it('відхиляє порожні дані та файл розміром > 2 МБ', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    assert.equal(t.api.uploadEmployeePhoto('a.jpg', '', 'image/jpeg', 'admin').ok, false);
    assert.equal(t.api.uploadEmployeePhoto('a.jpg', '   ', 'image/jpeg', 'admin').ok, false);

    const tooBig = Buffer.alloc(2 * 1024 * 1024 + 1, 0x41).toString('base64');
    const bigRes = t.api.uploadEmployeePhoto('big.jpg', tooBig, 'image/jpeg', 'admin');
    assert.equal(bigRes.ok, false);
    assert.match(bigRes.err, /2 МБ/);
    assert.equal(t.calls.drive.length, 0);
  });

  it('успішно завантажує фото в RamPuls_EmployeePhotos із thumbnail URL та аудитом', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const res1 = t.api.uploadEmployeePhoto('../evil photo!.png', TINY_JPG_B64, 'image/png', 'hrboss');
    assert.equal(res1.ok, true);
    assert.ok(res1.fileId);
    assert.equal(res1.url, 'https://drive.google.com/thumbnail?id=' + res1.fileId + '&sz=w400');

    const createdFolder = t.calls.drive.filter(c => c.op === 'createFolder');
    assert.equal(createdFolder.length, 1);
    assert.equal(createdFolder[0].name, 'RamPuls_EmployeePhotos');

    const createdFile = t.calls.drive.find(c => c.op === 'createFile' && c.id === res1.fileId);
    assert.ok(createdFile);
    assert.equal(createdFile.folder, 'RamPuls_EmployeePhotos');
    assert.match(createdFile.name, /^[A-Za-z0-9]/);

    // Повторне завантаження використовує вже створену папку та fallback-ім'я
    const res2 = t.api.uploadEmployeePhoto('...', TINY_JPG_B64, 'image/webp', 'admin');
    assert.equal(res2.ok, true);
    assert.equal(t.calls.drive.filter(c => c.op === 'createFolder').length, 1);
    const createdFile2 = t.calls.drive.find(c => c.op === 'createFile' && c.id === res2.fileId);
    assert.equal(createdFile2.name, 'emp_photo.jpg');

    const auditUpload = t.rows('AuditLog').find(r => r[2] === 'EMP_PHOTO_UPLOAD' && r[3] === res1.fileId);
    assert.ok(auditUpload);
  });

  it('saveEmployee відхиляє невалідний photoUrl (javascript:/data:) без запису', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    for (const badUrl of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'ftp://files.x/a.jpg']) {
      const res = t.api.saveEmployee({
        id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: badUrl
      }, 'admin');
      assert.equal(res.ok, false, 'should reject ' + badUrl);
      assert.match(res.err, /посилання на фото/i);
    }
    assert.equal(rowById(t, 'E-1')[12], '');
  });

  it('saveEmployee переміщує старе фото з RamPuls_EmployeePhotos у кошик при заміні та видаленні', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const up1 = t.api.uploadEmployeePhoto('p1.jpg', TINY_JPG_B64, 'image/jpeg', 'admin');
    const up2 = t.api.uploadEmployeePhoto('p2.jpg', TINY_JPG_B64, 'image/jpeg', 'admin');
    assert.equal(up1.ok, true);
    assert.equal(up2.ok, true);

    // Прив'язуємо перше фото до E-1
    const s1 = t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: up1.url
    }, 'admin');
    assert.equal(s1.ok, true);
    assert.equal(t.sandbox.DriveApp.getFileById(up1.fileId).isTrashed(), false);

    // Заміна фото на up2 → up1 має піти в кошик, up2 лишається
    const s2 = t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: up2.url
    }, 'admin');
    assert.equal(s2.ok, true);
    assert.equal(t.sandbox.DriveApp.getFileById(up1.fileId).isTrashed(), true);
    assert.equal(t.sandbox.DriveApp.getFileById(up2.fileId).isTrashed(), false);

    // Видалення фото (photoUrl: '') → up2 має піти в кошик
    const s3 = t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: ''
    }, 'admin');
    assert.equal(s3.ok, true);
    assert.equal(rowById(t, 'E-1')[12], '');
    assert.equal(t.sandbox.DriveApp.getFileById(up2.fileId).isTrashed(), true);
  });

  it('deleteEmployee переміщує фото з RamPuls_EmployeePhotos у кошик, але не чіпає сторонні файли/URL', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });
    const up = t.api.uploadEmployeePhoto('emp.jpg', TINY_JPG_B64, 'image/jpeg', 'admin');
    assert.equal(up.ok, true);

    // E-2 отримує фото з RamPuls_EmployeePhotos
    assert.equal(t.api.saveEmployee({
      id: 'E-2', fullName: 'Андрій Сидоренко', dept: 'IT', position: 'Розробник', managerId: 'E-1', photoUrl: up.url
    }, 'admin').ok, true);

    // E-3 отримує Drive thumbnail URL файлу з іншої папки (OtherFolder)
    const foreignDriveUrl = 'https://drive.google.com/thumbnail?id=FOREIGN_999&sz=w400';
    assert.equal(t.api.saveEmployee({
      id: 'E-3', fullName: 'Богдан Коваль', dept: 'IT', position: 'Тестувальник', managerId: 'E-1', photoUrl: foreignDriveUrl
    }, 'admin').ok, true);

    // Видаляємо E-2 → його фото з RamPuls_EmployeePhotos іде в кошик
    assert.equal(t.api.deleteEmployee('E-2', 'clear', '', null, 'admin').ok, true);
    assert.equal(t.sandbox.DriveApp.getFileById(up.fileId).isTrashed(), true);

    // Видаляємо E-3 → сторонній файл НЕ чіпається
    const trashedBefore = t.calls.drive.filter(c => c.op === 'setTrashed').length;
    assert.equal(t.api.deleteEmployee('E-3', 'clear', '', null, 'admin').ok, true);
    assert.equal(t.calls.drive.filter(c => c.op === 'setTrashed').length, trashedBefore);
    assert.equal(t.sandbox.DriveApp.getFileById('FOREIGN_999').isTrashed(), false);

    // Зовнішній non-Drive URL на E-1 також не чіпається при заміні
    assert.equal(t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: 'https://cdn.example.com/old.jpg'
    }, 'admin').ok, true);
    assert.equal(t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: ''
    }, 'admin').ok, true);
    assert.equal(t.calls.drive.filter(c => c.op === 'setTrashed').length, trashedBefore);
  });

  it('cleanupOrphanEmployeePhotos видаляє старі незбережені фото, лишаючи прив\'язані та свіжі в межах grace period', () => {
    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }), now: now - 3 * DAY });

    // 1) Старе прив'язане фото (3 дні тому) — має залишитися
    const saved = t.api.uploadEmployeePhoto('saved.jpg', TINY_JPG_B64, 'image/jpeg', 'admin');
    assert.equal(t.api.saveEmployee({
      id: 'E-1', fullName: 'Іван Петренко', dept: 'IT', position: 'Керівник', photoUrl: saved.url
    }, 'admin').ok, true);

    // 2) Старе сирітське фото (3 дні тому, не збережене в картку) — має піти в кошик
    const oldOrphan = t.api.uploadEmployeePhoto('old_orphan.jpg', TINY_JPG_B64, 'image/jpeg', 'admin');

    // 3) Свіже сирітське фото (1 година тому, в межах 24h grace period) — має залишитися
    t.clock.set(now - 60 * 60 * 1000);
    const freshOrphan = t.api.uploadEmployeePhoto('fresh_orphan.jpg', TINY_JPG_B64, 'image/jpeg', 'admin');

    const res = t.api.cleanupOrphanEmployeePhotos();
    assert.equal(res.ok, true);
    assert.equal(res.trashed, 1);
    assert.equal(t.sandbox.DriveApp.getFileById(saved.fileId).isTrashed(), false);
    assert.equal(t.sandbox.DriveApp.getFileById(oldOrphan.fileId).isTrashed(), true);
    assert.equal(t.sandbox.DriveApp.getFileById(freshOrphan.fileId).isTrashed(), false);
  });

  it('getEmployees кешує hr і public окремо та скидає кеш після saveEmployee і deleteEmployee', () => {
    const t = createSandbox({ sheets: baseSheets({ Employees: employeesFixture() }) });

    // HR-запит прогріває hr-кеш із приватними датами
    const hr1 = t.api.getEmployees('admin');
    assert.equal(hr1.ok, true);
    assert.equal(hr1.canEdit, true);
    assert.ok('birthDate' in hr1.items[0]);

    // Не-HR запит одразу після HR не отримує приватних дат
    const pub1 = t.api.getEmployees('ann');
    assert.equal(pub1.ok, true);
    assert.equal(pub1.canEdit, false);
    assert.equal('birthDate' in pub1.items[0], false);
    assert.equal('startDate' in pub1.items[0], false);

    // Додавання співробітника просуває покоління кешу й скидає старі ключі
    const gen0 = t.api._empCacheGen();
    const addRes = t.api.saveEmployee({
      fullName: 'Новий Співробітник', dept: 'IT', position: 'Тестувальник'
    }, 'admin');
    assert.equal(addRes.ok, true);
    const gen1 = t.api._empCacheGen();
    assert.notEqual(gen1, gen0);

    // Навіть якщо застарілий читач запише у старе покоління gen0, пост-мутаційне gen1 не отруїться
    t.sandbox.CacheService.getScriptCache().put(t.api._empCacheKey(false, gen0), JSON.stringify([]), 120);

    const pub2 = t.api.getEmployees('ann');
    assert.ok(pub2.items.some(e => e.id === addRes.id));

    // Видалення співробітника також просуває покоління
    const delRes = t.api.deleteEmployee(addRes.id, 'clear', '', null, 'admin');
    assert.equal(delRes.ok, true);
    assert.notEqual(t.api._empCacheGen(), gen1);

    const hr2 = t.api.getEmployees('admin');
    assert.equal(hr2.items.some(e => e.id === addRes.id), false);
  });
});
