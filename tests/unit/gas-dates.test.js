'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

describe('GAS dates: _sheetTz, _cellIso, _fmtDateUA, _fmtDateTimeUA', () => {
  it('_sheetTz returns spreadsheet timezone and caches it', () => {
    const t = createSandbox({ tz: 'Europe/Kyiv' });
    assert.equal(t.api._sheetTz(), 'Europe/Kyiv');
  });

  it('_cellIso handles empty, null, undefined, and dash', () => {
    const t = createSandbox();
    assert.equal(t.api._cellIso(null), '');
    assert.equal(t.api._cellIso(undefined), '');
    assert.equal(t.api._cellIso(''), '');
    assert.equal(t.api._cellIso('—'), '');
    assert.equal(t.api._cellIso('   '), '');
  });

  it('_cellIso formats Date objects in sheet timezone', () => {
    const t = createSandbox({ tz: 'UTC' });
    const d1 = new Date('2026-05-10T00:00:00Z');
    assert.equal(t.api._cellIso(d1, true), '2026-05-10');
    assert.equal(t.api._cellIso(d1, false), '2026-05-10');

    const d2 = new Date('2026-05-10T14:30:00Z');
    assert.equal(t.api._cellIso(d2, true), '2026-05-10');
    assert.equal(t.api._cellIso(d2, false), '2026-05-10 14:30');
    assert.equal(t.api._cellIso(new Date('invalid')), '');
  });

  it('_cellIso parses ISO, UA (dd.MM.yyyy), and English Date.toString() strings', () => {
    const t = createSandbox();
    assert.equal(t.api._cellIso("'2026-03-15T09:45:00", false), '2026-03-15 09:45');
    assert.equal(t.api._cellIso('2026-03-15 00:00', false), '2026-03-15');
    assert.equal(t.api._cellIso('2026-03-15 09:45', true), '2026-03-15');

    assert.equal(t.api._cellIso('04.12.2026', true), '2026-12-04');
    assert.equal(t.api._cellIso('04.12.2026 16:20', false), '2026-12-04 16:20');
    assert.equal(t.api._cellIso('04.12.2026 00:00', false), '2026-12-04');

    assert.equal(t.api._cellIso('Fri Dec 04 2026 08:15:00 GMT+0200', false), '2026-12-04 08:15');
    assert.equal(t.api._cellIso('Fri Dec 04 2026', true), '2026-12-04');
  });

  it('_fmtDateUA and _fmtDateTimeUA format ISO/Date values into dd.MM.yyyy[ HH:mm]', () => {
    const t = createSandbox({ tz: 'UTC' });
    assert.equal(t.api._fmtDateUA(''), '—');
    assert.equal(t.api._fmtDateUA('2026-12-04 14:25'), '04.12.2026');
    assert.equal(t.api._fmtDateUA(new Date('2026-01-09T12:00:00Z')), '09.01.2026');

    assert.equal(t.api._fmtDateTimeUA(null), '—');
    assert.equal(t.api._fmtDateTimeUA('2026-12-04'), '04.12.2026');
    assert.equal(t.api._fmtDateTimeUA('2026-12-04 14:25'), '04.12.2026 14:25');
  });
});
