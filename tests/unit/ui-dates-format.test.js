'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createUiSandbox } = require('../helpers/ui-sandbox');

describe('UI dates-format: parseDateParts, fmtDeadline, deadlineToInput, isDeadlineOverdue, fmtDate', () => {
  it('parseDateParts parses ISO, UA, and English date strings', () => {
    const u = createUiSandbox();
    assert.equal(u.api.parseDateParts(''), null);
    assert.equal(u.api.parseDateParts('—'), null);
    assert.deepEqual(JSON.parse(JSON.stringify(u.api.parseDateParts("'2026-12-04T15:30"))), {
      y: '2026', m: '12', d: '04', hh: '15', mi: '30'
    });
    assert.deepEqual(JSON.parse(JSON.stringify(u.api.parseDateParts('04.12.2026 09:05'))), {
      y: '2026', m: '12', d: '04', hh: '09', mi: '05'
    });
    assert.deepEqual(JSON.parse(JSON.stringify(u.api.parseDateParts('Fri Dec 4 2026 08:15'))), {
      y: '2026', m: '12', d: '04', hh: '08', mi: '15'
    });
  });

  it('fmtDeadline, deadlineToInput, and fmtDate format dates consistently', () => {
    const u = createUiSandbox();
    assert.equal(u.api.fmtDeadline('2026-12-04'), '04.12.2026');
    assert.equal(u.api.fmtDeadline('—'), '—');
    assert.equal(u.api.deadlineToInput('04.12.2026'), '2026-12-04');
    assert.equal(u.api.deadlineToInput(''), '');

    assert.equal(u.api.fmtDate(''), '—');
    assert.equal(u.api.fmtDate('2026-12-04'), '04.12.2026');
    assert.equal(u.api.fmtDate('2026-12-04 14:20'), '04.12.2026 14:20');
  });

  it('isDeadlineOverdue uses Kyiv time and ignores Виконано/Скасовано', () => {
    const u = createUiSandbox();
    u.run(`Date = class extends Date {
      constructor(...args) {
        super(...(args.length ? args : ['2026-12-06T22:30:00Z']));
      }
    };`);
    assert.equal(u.api.isDeadlineOverdue('2026-12-06', 'В роботі'), true);
    assert.equal(u.api.isDeadlineOverdue('2026-12-07', 'В роботі'), false);
    assert.equal(u.api.isDeadlineOverdue('2026-12-08', 'В роботі'), false);
    assert.equal(u.api.isDeadlineOverdue('2026-12-07 00:29', 'В роботі'), true);
    assert.equal(u.api.isDeadlineOverdue('2026-12-07 00:30', 'В роботі'), false);
    assert.equal(u.api.isDeadlineOverdue('2026-12-01', 'Виконано'), false);
    assert.equal(u.api.isDeadlineOverdue('2026-12-01', 'Скасовано'), false);
    assert.equal(u.api.isDeadlineOverdue('', 'В роботі'), false);
  });
});
