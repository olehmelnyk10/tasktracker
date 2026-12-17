'use strict';
// KB: section-level view/edit settings for HR sections (Settings[KB_SECTION_ACCESS]).
// Order: admin and owner always edit -> article lists -> section lists -> defaults.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox } = require('../helpers/gas-sandbox');

const j = v => JSON.parse(JSON.stringify(v));
const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status', 'hrAccess', 'recruiterAccess'];

function sandbox() {
  return createSandbox({
    sheets: {
      Users: [
        USERS_HDR,
        ['admin', 'Адмін', 'IT', 'Адмін', 'x', '', '', 'admin@x', '', '', ''],
        ['hr', 'HR Олена', 'HR', 'Співробітник', 'x', '', '', 'hr@x', '', 'TRUE', ''],
        ['rec', 'Рекрутер Ігор', 'HR', 'Співробітник', 'x', '', '', 'rec@x', '', '', 'TRUE'],
        ['mgr', 'Керівник Продажів', 'Sales', 'Керівник', 'x', '', '', 'mgr@x', '', '', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'x', '', '', 'ann@x', '', '', '']
      ],
      Settings: [['key', 'value']]
    }
  });
}

const art = (extra) => Object.assign({ dept: 'HR', heading: 'Скринінг', category: 'Рекрутинг', content: '...' }, extra || {});
const sec = (t, who, name) => j(t.api.getInfoRecords('', who).sections).find(s => s.name === name);

describe('KB section access', () => {
  it('defaults: everyone sees published HR articles, only HR and admin create; sections are listed', () => {
    const t = sandbox();
    assert.equal(t.api.saveInfoRecord(art(), 'hr').ok, true);
    assert.equal(t.api.saveInfoRecord(art(), 'rec').ok, false, 'recruiter cannot create by default');
    const r = t.api.getInfoRecords('', 'ann');
    assert.equal(r.records.length, 1);
    assert.equal(r.canManageSections, false);
    assert.deepEqual(j(r.sections).map(s => s.name), ['Рекрутинг', 'Адаптація', 'HR-процеси', 'Робота в HRM']);
    assert.deepEqual(sec(t, 'ann', 'Рекрутинг'), { name: 'Рекрутинг', viewRoles: [], editRoles: [], canCreate: false, canView: true });
    assert.equal(sec(t, 'hr', 'Рекрутинг').canCreate, true);
    assert.equal(t.api.getInfoRecords('', 'hr').canManageSections, true);
  });

  it('only admin and HR manage sections; unknown section and tokens are rejected or dropped', () => {
    const t = sandbox();
    for (const who of ['mgr', 'rec', 'ann']) {
      assert.equal(t.api.saveKbSectionAccess('Рекрутинг', { viewRoles: ['HR'] }, who).ok, false, who);
    }
    assert.equal(t.api.saveKbSectionAccess('Загальне', { viewRoles: ['HR'] }, 'admin').err, 'Невідомий розділ');
    const res = t.api.saveKbSectionAccess('Рекрутинг', { viewRoles: ['HR', 'Бог', 'HR', 'Рекрутер'], editRoles: [] }, 'hr');
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.deepEqual(j(res.viewRoles), ['HR', 'Рекрутер']);
    const stored = t.rows('Settings').find(r => r[0] === 'KB_SECTION_ACCESS');
    assert.deepEqual(JSON.parse(stored[1]), { 'Рекрутинг': { viewRoles: ['HR', 'Рекрутер'], editRoles: [] } });
    assert.ok(t.rows('HR_AuditLog').some(r => r[4] === 'Рекрутинг' && r[5] === 'access'), 'change is audited');
    // A second save updates the same Settings row; clearing a section removes it from storage.
    assert.equal(t.api.saveKbSectionAccess('Рекрутинг', { viewRoles: [] }, 'admin').ok, true);
    const rows = t.rows('Settings').filter(r => r[0] === 'KB_SECTION_ACCESS');
    assert.equal(rows.length, 1);
    assert.deepEqual(JSON.parse(rows[0][1]), {});
  });

  it('section viewRoles hide published articles without own visibility; article visibility wins', () => {
    const t = sandbox();
    const a = t.api.saveInfoRecord(art({ heading: 'A' }), 'hr');
    const b = t.api.saveInfoRecord(art({ heading: 'B', visibilityRoles: ['Керівник'] }), 'hr');
    t.api.saveInfoRecord(art({ heading: 'C', category: 'Адаптація' }), 'hr');
    assert.equal(t.api.saveKbSectionAccess('Рекрутинг', { viewRoles: ['HR', 'Рекрутер'] }, 'hr').ok, true);
    const seen = who => j(t.api.getInfoRecords('', who).records).map(r => r.heading).sort();
    assert.deepEqual(seen('rec'), ['A', 'C'], 'recruiter: section allows A, article B is for managers only');
    assert.deepEqual(seen('ann'), ['C'], 'employee: A closed by section');
    assert.deepEqual(seen('mgr'), ['B', 'C'], 'manager: A closed by section, B opened by the article itself');
    assert.deepEqual(seen('admin'), ['A', 'B', 'C']);
    assert.equal(sec(t, 'ann', 'Рекрутинг').canView, false);
    assert.equal(sec(t, 'rec', 'Рекрутинг').canView, true);
    // Files follow the same rule.
    assert.equal(t.api.getInfoFiles(a.id, 'ann').ok, false);
    assert.equal(t.api.getInfoFiles(b.id, 'mgr').ok, true);
  });

  it('section editRoles grant create and edit; article editRoles and owner still win', () => {
    const t = sandbox();
    const own = t.api.saveInfoRecord(art({ heading: 'HR own' }), 'hr');
    const locked = t.api.saveInfoRecord(art({ heading: 'Locked', editRoles: ['HR'] }), 'hr');
    assert.equal(t.api.saveKbSectionAccess('Рекрутинг', { editRoles: ['Рекрутер'] }, 'hr').ok, true);
    assert.equal(sec(t, 'rec', 'Рекрутинг').canCreate, true);
    assert.equal(sec(t, 'rec', 'Адаптація').canCreate, false, 'other sections keep the HR default');
    const mine = t.api.saveInfoRecord(art({ heading: 'Rec own', status: 'Чернетка' }), 'rec');
    assert.equal(mine.ok, true, JSON.stringify(mine));
    assert.equal(t.api.saveInfoRecord(art({ category: 'Адаптація' }), 'rec').ok, false);
    const byId = who => Object.fromEntries(j(t.api.getInfoRecords('', who).records).map(r => [r.heading, r.canEdit]));
    assert.deepEqual(byId('rec'), { 'HR own': true, 'Locked': false, 'Rec own': true });
    // HR is no longer in the section editRoles: keeps own articles, loses the recruiter's draft.
    assert.deepEqual(byId('hr'), { 'HR own': true, 'Locked': true });
    assert.equal(t.api.saveInfoRecord(art({ id: own.id, heading: 'HR own 2' }), 'rec').ok, true, 'recruiter edits via section');
    assert.equal(t.api.saveInfoRecord(art({ id: locked.id, heading: 'x' }), 'rec').ok, false, 'article editRoles override section');
    assert.equal(t.api.deleteInfoRecord(own.id, 'mgr').ok, false);
    // Moving into a section the user cannot edit is refused.
    assert.equal(t.api.saveInfoRecord(art({ id: mine.id, heading: 'Rec own', category: 'Адаптація' }), 'rec').ok, false);
  });

  it('broken Settings value falls back to defaults', () => {
    const t = sandbox();
    t.rows('Settings').push(['KB_SECTION_ACCESS', '{not json']);
    assert.equal(t.api.saveInfoRecord(art(), 'hr').ok, true);
    assert.equal(t.api.getInfoRecords('', 'ann').records.length, 1);
    assert.equal(t.api.saveInfoRecord(art(), 'rec').ok, false);
  });
});
