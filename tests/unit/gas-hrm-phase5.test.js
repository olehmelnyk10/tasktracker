'use strict';
// HRM phase 5: gap coverage before the pilot - rename on every HR_* sheet, legacy InfoRecords
// migration, KB file rights, meHasOnboarding, CSV formula injection, full RBAC isolation matrix.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createSandbox } = require('../helpers/gas-sandbox');
const { createUiSandbox } = require('../helpers/ui-sandbox');

const j = v => JSON.parse(JSON.stringify(v));

const SEED_GS = path.resolve(__dirname, '..', '..', 'HrFacilitiesSeed.gs');
const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status', 'hrAccess', 'recruiterAccess'];
const TASKS_HDR = ['id', 'title', 'desc', 'dept', 'priority', 'deadline', 'executors', 'coExec', 'author', 'status', 'createdAt', 'updatedAt', 'revComment', 'waitReason'];
const LEGACY_INFO_HDR = ['id', 'dept', 'heading', 'category', 'content', 'author', 'createdAt', 'updatedAt'];
const INFO_NEW_HDR = ['status', 'tags', 'ownerLogin', 'visibilityRoles', 'editRoles'];
const NOT_FOUND = 'Не знайдено або немає доступу';
const B64 = Buffer.from('pdf').toString('base64');

function sandbox(extraSheets) {
  return createSandbox({
    extraGsPaths: [SEED_GS],
    sheets: Object.assign({
      Users: [
        USERS_HDR,
        ['admin', 'Адмін', 'IT', 'Адмін', 'x', '', '', 'admin@x', '', '', ''],
        ['hr', 'HR Олена', 'HR', 'Співробітник', 'x', '', '', 'hr@x', '', 'TRUE', ''],
        ['rec', 'Рекрутер Ігор', 'HR', 'Співробітник', 'x', '', '', 'rec@x', '', '', 'TRUE'],
        ['rec2', 'Рекрутер Два', 'HR', 'Співробітник', 'x', '', '', 'rec2@x', '', '', 'TRUE'],
        ['mgr', 'Керівник Продажів', 'Sales', 'Керівник', 'x', '', '', 'mgr@x', '', '', ''],
        ['mgr2', 'Керівник ІТ', 'IT', 'Керівник', 'x', '', '', 'mgr2@x', '', '', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'x', '', '', 'ann@x', '', '', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', 'x', '', '', 'bob@x', '', '', '']
      ],
      Tasks: [TASKS_HDR],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      Settings: [['key', 'value']]
    }, extraSheets || {})
  });
}

function openVacancy(t, opts) {
  const o = Object.assign({ type: 'expert', slots: 1, position: 'Бухгалтер', author: 'mgr', interviewers: [] }, opts || {});
  const req = t.api.saveHrRequest({ type: o.type, position: o.position, slots: o.slots, city: 'Київ' }, o.author);
  assert.equal(req.ok, true, JSON.stringify(req));
  const ap = t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec', interviewers: o.interviewers }, 'hr');
  assert.equal(ap.ok, true, JSON.stringify(ap));
  return { req, vacancyId: ap.vacancyId };
}

function addCandidate(t, vacancyId, phone, name) {
  const res = t.api.saveHrCandidate({ fullName: name || 'Петро Іваненко', phone: phone || '+38 (067) 111-22-33',
    email: (phone || '0671112233').replace(/\D/g, '') + '@example.com', vacancyId }, 'rec');
  assert.equal(res.ok, true, JSON.stringify(res));
  return res;
}

function move(t, appId, stage, extra, who) {
  const r = t.api.moveCandidateStage(appId, stage, extra || {}, who || 'rec');
  assert.equal(r.ok, true, stage + ': ' + JSON.stringify(r));
  return r;
}

// Values of one column of a sheet (header row excluded, empty id rows skipped).
function col(t, sheet, header) {
  const rows = t.rows(sheet);
  const c = rows[0].indexOf(header);
  assert.notEqual(c, -1, sheet + '.' + header + ' missing');
  return rows.slice(1).filter(r => r[0]).map(r => String(r[c] === undefined ? '' : r[c]));
}

describe('HRM phase 5: rename covers every HR_* login column', () => {
  it('rewrites plain and JSON-list login columns on all 10 HR sheets and InfoRecords.ownerLogin', () => {
    const t = sandbox();
    // bob: vacancy interviewer, application interviewer, mentor, newcomer, task assignee, completedBy, audit actor.
    const { vacancyId } = openVacancy(t, { interviewers: ['bob'] });
    const a = addCandidate(t, vacancyId);
    move(t, a.applicationId, 'screening');
    move(t, a.applicationId, 'interview', { interviewers: ['bob', 'mgr'] });
    move(t, a.applicationId, 'offer');
    const off = move(t, a.applicationId, 'offer_accepted', { plannedStartDate: '2026-01-10', mentorLogin: 'bob', employeeLogin: 'bob' });
    const tk = t.api.saveOnboardingTask({ onboardingId: off.onboardingId, title: 'Видати ноутбук', assigneeLogin: 'bob' }, 'hr');
    assert.equal(tk.ok, true, JSON.stringify(tk));
    assert.equal(t.api.toggleOnboardingTask(tk.id, true, 'bob').ok, true);
    // hr: reviewedBy, vacancy createdBy, template createdBy, facility createdBy, KB owner.
    assert.equal(t.api.saveChecklistTemplate({ name: 'Кухар', items: [{ block: 'week1', title: 'Інструктаж', assigneeRole: 'HR' }] }, 'hr').ok, true);
    t.run(`sh("HR_Facilities").appendRow(HRM_SHEETS.HR_Facilities.map(h => ({ id: "FAC-HR1", name: "Нова їдальня", region: "Київ", active: true, createdBy: "hr" })[h] ?? ""))`);
    assert.equal(t.api.saveInfoRecord({ dept: 'HR', heading: 'Скринінг', category: 'Рекрутинг', content: '...' }, 'hr').ok, true);

    assert.equal(t.api.updateUser('bob', { login: 'robert' }, 'admin').ok, true);
    assert.equal(t.api.updateUser('hr', { login: 'olena' }, 'admin').ok, true);

    const spec = j(t.run('HRM_LOGIN_COLUMNS'));
    assert.equal(Object.keys(spec).length, 10, 'all HR sheets are listed');
    for (const sheet of Object.keys(spec)) {
      for (const h of spec[sheet].plain || []) {
        for (const v of col(t, sheet, h)) assert.ok(!['bob', 'hr'].includes(v.toLowerCase()), sheet + '.' + h + ' = ' + v);
      }
      for (const h of spec[sheet].list || []) {
        for (const v of col(t, sheet, h)) {
          const arr = v ? JSON.parse(v) : [];
          assert.ok(!arr.includes('bob') && !arr.includes('hr'), sheet + '.' + h + ' = ' + v);
        }
      }
    }
    const has = (sheet, h, login) => col(t, sheet, h).some(v => (v.startsWith('[') ? JSON.parse(v) : [v]).includes(login));
    assert.ok(has('HR_Vacancies', 'interviewers', 'robert'));
    assert.ok(has('HR_CandidateVacancies', 'interviewers', 'robert'));
    assert.ok(has('HR_CandidateVacancies', 'interviewers', 'mgr'), 'other list members kept');
    assert.ok(has('HR_Onboarding', 'mentorLogin', 'robert'));
    assert.ok(has('HR_Onboarding', 'employeeLogin', 'robert'));
    assert.ok(has('HR_OnboardingTasks', 'assigneeLogin', 'robert'));
    assert.ok(has('HR_OnboardingTasks', 'completedBy', 'robert'));
    assert.ok(has('HR_AuditLog', 'actor', 'robert'));
    assert.ok(has('HR_Requests', 'reviewedBy', 'olena'));
    assert.ok(has('HR_Vacancies', 'createdBy', 'olena'));
    assert.ok(has('HR_ChecklistTemplates', 'createdBy', 'olena'));
    assert.ok(has('HR_Facilities', 'createdBy', 'olena'));
    assert.ok(has('HR_AuditLog', 'actor', 'olena'));
    assert.deepEqual(col(t, 'InfoRecords', 'ownerLogin'), ['olena']);

    // Access follows the new logins.
    const onb = t.api.getHrmOnboarding(off.onboardingId, 'robert');
    assert.equal(onb.ok, true, JSON.stringify(onb));
    assert.equal(t.api.getInfoRecords('', 'olena').records[0].canEdit, true, 'KB owner keeps edit rights');
    assert.equal(t.api.getHrmCandidate(a.id, 'robert').ok, true, 'interviewer keeps access');
    assert.equal(t.api.getHrmBootstrap('', 'olena').me.isHr, true);
  });
});

describe('HRM phase 5: legacy InfoRecords (8 columns) migration', () => {
  const legacy = () => ({
    InfoRecords: [LEGACY_INFO_HDR.slice(),
      ['OLD1', 'Sales', 'Прайс', '📋 Загальне', 'текст', 'Адмін', '01.01.2025', ''],
      ['OLD2', 'IT', 'VPN', '📋 Загальне', 'інструкція', 'Адмін', '02.01.2025', '']],
    InfoFiles: [['id', 'infoId', 'fileName', 'fileUrl', 'uploadedBy', 'uploadedAt'], ['F1', 'OLD1', 'price.pdf', 'https://x/1', 'admin', '']]
  });

  it('reads legacy rows as published without touching the header row', () => {
    const t = sandbox(legacy());
    const r = t.api.getInfoRecords('', 'ann');
    assert.equal(r.ok, true);
    assert.deepEqual(j(r.records.map(x => [x.id, x.status, x.ownerLogin])), [['OLD1', 'Опубліковано', ''], ['OLD2', 'Опубліковано', '']]);
    assert.equal(t.rows('InfoRecords')[0].length, 8, 'read does not migrate');
    assert.equal(t.api.getInfoFiles('OLD1', 'ann').files.length, 1, 'legacy files stay visible');
  });

  it('first save appends headers I-M, keeps old headers and rows', () => {
    const t = sandbox(legacy());
    const s = t.api.saveInfoRecord({ dept: 'HR', heading: 'Онбординг', category: 'Адаптація', content: '...', status: 'Чернетка' }, 'hr');
    assert.equal(s.ok, true, JSON.stringify(s));
    const rows = t.rows('InfoRecords');
    assert.deepEqual(rows[0].slice(0, 13), LEGACY_INFO_HDR.concat(INFO_NEW_HDR));
    assert.deepEqual(rows[1].slice(0, 8), ['OLD1', 'Sales', 'Прайс', '📋 Загальне', 'текст', 'Адмін', '01.01.2025', '']);
    assert.equal(rows[3][0], s.id);
    assert.equal(rows[3][8], 'Чернетка');
    assert.equal(rows[3][10], 'hr');
    const seen = t.api.getInfoRecords('', 'admin').records.map(x => x.id + ':' + x.status);
    assert.deepEqual(j(seen), ['OLD1:Опубліковано', 'OLD2:Опубліковано', s.id + ':Чернетка']);
    // A legacy row is edited in place and gets an owner.
    assert.equal(t.api.saveInfoRecord({ id: 'OLD1', dept: 'Sales', heading: 'Прайс 2', category: '📋 Загальне', content: 'новий' }, 'mgr').ok, true);
    assert.equal(t.rows('InfoRecords')[1][2], 'Прайс 2');
    assert.equal(t.rows('InfoRecords')[1][10], 'mgr');
    assert.equal(t.rows('InfoRecords').length, 4, 'no duplicate rows');
  });

  it('a formula or a foreign value in a new header cell blocks the save and is preserved', () => {
    const withFormula = legacy();
    withFormula.InfoRecords[0] = LEGACY_INFO_HDR.concat(['=COUNTA(A:A)']);
    const t = sandbox(withFormula);
    const r = t.api.saveInfoRecord({ dept: 'Sales', heading: 'X', category: '📋 Загальне', content: 'x' }, 'mgr');
    assert.equal(r.ok, false);
    assert.match(r.err, /формулу/);
    assert.equal(t.rows('InfoRecords')[0][8], '=COUNTA(A:A)', 'formula intact');
    assert.equal(t.rows('InfoRecords').length, 3, 'no row appended');

    const foreign = legacy();
    foreign.InfoRecords[0] = LEGACY_INFO_HDR.concat(['status', 'Мітки']);
    const t2 = sandbox(foreign);
    const r2 = t2.api.saveInfoRecord({ dept: 'Sales', heading: 'X', category: '📋 Загальне', content: 'x' }, 'mgr');
    assert.equal(r2.ok, false);
    assert.match(r2.err, /інше значення/);
    assert.equal(t2.rows('InfoRecords')[0][9], 'Мітки');
    assert.equal(t2.rows('InfoRecords').length, 3);
  });
});

describe('HRM phase 5: KB file rights for HR articles and drafts', () => {
  it('dept draft: only editors see and manage files; publish opens read-only access', () => {
    const t = sandbox();
    const s = t.api.saveInfoRecord({ dept: 'Sales', heading: 'Скрипт продажу', category: '📋 Загальне', content: '...', status: 'Чернетка' }, 'mgr');
    assert.equal(s.ok, true, JSON.stringify(s));
    assert.equal(t.api.uploadInfoFile(s.id, 'a.pdf', B64, 'application/pdf', 'mgr').ok, true);
    assert.equal(t.api.uploadInfoFile(s.id, 'b.pdf', B64, 'application/pdf', 'ann').ok, false, 'employee cannot upload');
    assert.equal(t.api.uploadInfoFile(s.id, 'b.pdf', B64, 'application/pdf', 'hr').ok, false, 'HR cannot upload to a non-HR draft');
    for (const who of ['ann', 'hr', 'rec']) assert.equal(t.api.getInfoFiles(s.id, who).err, NOT_FOUND, who);
    assert.equal(t.api.getInfoFiles(s.id, 'mgr2').files.length, 1, 'any manager can edit dept articles without editRoles');
    assert.equal(t.api.getInfoFiles(s.id, 'admin').files.length, 1);
    t.api.saveInfoRecord({ id: s.id, dept: 'Sales', heading: 'Скрипт продажу', category: '📋 Загальне', content: '...', status: 'Опубліковано' }, 'mgr');
    const fid = t.api.getInfoFiles(s.id, 'ann').files[0].id;
    assert.equal(t.api.deleteInfoFile(fid, 'ann').ok, false, 'reader cannot delete');
    assert.equal(t.api.getInfoFiles(s.id, 'ann').files.length, 1);
    assert.equal(t.api.deleteInfoFile(fid, 'mgr').ok, true);
  });

  it('HR sections without editRoles: only HR and admin create, edit and see drafts; managers read published', () => {
    const t = sandbox();
    assert.equal(t.api.saveInfoRecord({ dept: 'Sales', heading: 'x', category: 'Рекрутинг', content: 'x' }, 'mgr').ok, false,
      'manager cannot create in an HR section');
    const s = t.api.saveInfoRecord({ dept: 'HR', heading: 'Портрет кандидата', category: 'Рекрутинг', content: '...', status: 'Чернетка' }, 'hr');
    assert.equal(s.ok, true);
    for (const who of ['mgr', 'mgr2']) {
      assert.equal(t.api.getInfoRecords('', who).records.length, 0, who + ' draft hidden');
      assert.equal(t.api.saveInfoRecord({ id: s.id, dept: 'HR', heading: 'зламано', category: 'Рекрутинг', content: 'x' }, who).ok, false, who);
      assert.equal(t.api.deleteInfoRecord(s.id, who).ok, false, who);
    }
    assert.equal(t.api.getInfoRecords('', 'admin').records[0].canEdit, true);
    assert.equal(t.api.saveInfoRecord({ id: s.id, dept: 'HR', heading: 'Портрет кандидата', category: 'Рекрутинг', content: '...', status: 'Опубліковано' }, 'hr').ok, true);
    const m = t.api.getInfoRecords('', 'mgr2').records;
    assert.equal(m.length, 1, 'published, no visibility roles: readable by all');
    assert.equal(m[0].canEdit, false);
    assert.equal(t.api.saveInfoRecord({ dept: 'Sales', heading: 'Регламент', category: '📋 Загальне', content: 'x' }, 'mgr').ok, true,
      'managers still create dept articles');
  });

  it('HR article with editRoles: recruiter co-edits files, a manager outside the roles cannot', () => {
    const t = sandbox();
    const s = t.api.saveInfoRecord({ dept: 'HR', heading: 'Шаблон оферу', category: 'Рекрутинг', content: '...',
      status: 'Чернетка', editRoles: ['HR', 'Рекрутер'] }, 'hr');
    assert.equal(s.ok, true, JSON.stringify(s));
    assert.equal(t.api.uploadInfoFile(s.id, 'offer.docx', B64, 'application/octet-stream', 'rec').ok, true, 'recruiter in editRoles');
    assert.equal(t.api.uploadInfoFile(s.id, 'x.docx', B64, 'application/octet-stream', 'mgr').ok, false, 'manager not in editRoles');
    assert.equal(t.api.getInfoFiles(s.id, 'mgr').err, NOT_FOUND, 'draft hidden from managers');
    assert.equal(t.api.getInfoFiles(s.id, 'rec2').files.length, 1, 'any recruiter token edits');
    const fid = t.api.getInfoFiles(s.id, 'hr').files[0].id;
    assert.equal(t.api.deleteInfoFile(fid, 'mgr').ok, false);
    assert.equal(t.api.deleteInfoFile(fid, 'rec').ok, true);
    assert.equal(t.api.deleteInfoRecord(s.id, 'mgr').ok, false, 'manager cannot delete the HR article');
  });
});

describe('HRM phase 5: meHasOnboarding in getAppData', () => {
  it('false and no HR sheets before HRM is used', () => {
    const t = sandbox();
    for (const who of ['ann', 'mgr', 'hr']) {
      const d = t.api.getAppData(who);
      assert.equal(d.ok, true);
      assert.equal(d.meHasOnboarding, false, who);
    }
    assert.equal(t.api.getAppData('rec').meRecruiterAccess, true);
    assert.equal(t.api.getAppData('hr').meHrAccess, true);
    for (const name of ['HR_Requests', 'HR_Onboarding', 'HR_OnboardingTasks', 'HR_Facilities']) assert.equal(t.sheets[name], undefined, name);
  });

  it('true for manager, mentor, newcomer and task assignee of an active card; false after cancel', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    ['screening', 'interview', 'offer'].forEach(s => move(t, a.applicationId, s));
    const off = move(t, a.applicationId, 'offer_accepted', { plannedStartDate: '2026-02-02', mentorLogin: 'bob' });
    const tk = t.api.saveOnboardingTask({ onboardingId: off.onboardingId, title: 'Пропуск', assigneeLogin: 'ann' }, 'hr');
    assert.equal(tk.ok, true);
    const flag = who => t.api.getAppData(who).meHasOnboarding;
    assert.equal(flag('mgr'), true, 'manager = customer');
    assert.equal(flag('bob'), true, 'mentor');
    assert.equal(flag('ann'), true, 'assignee');
    assert.equal(flag('mgr2'), false, 'unrelated manager');
    assert.equal(flag('rec2'), false, 'unrelated recruiter');
    assert.equal(t.api.cancelPreboarding(off.onboardingId, 'Передумав', 'hr').ok, true);
    for (const who of ['mgr', 'bob', 'ann']) assert.equal(flag(who), false, who + ' after cancel');
  });
});

describe('HRM phase 5: dashboard drill-down and CSV export', () => {
  function hiredWorld() {
    const t = sandbox();
    const { vacancyId } = openVacancy(t, { position: '=HYPERLINK("http://evil","x")' });
    const a = addCandidate(t, vacancyId, '+380671112233', '@SUM(1+1)');
    ['screening', 'interview', 'offer'].forEach(s => move(t, a.applicationId, s));
    const off = move(t, a.applicationId, 'offer_accepted', { plannedStartDate: '2026-01-10' });
    assert.equal(t.api.confirmCandidateStart(off.onboardingId, '2026-01-10', false, 'hr').ok, true);
    return { t, vacancyId, a, off };
  }

  it('CSV built from a real server dashboard neutralizes formula-like cells', () => {
    const { t } = hiredWorld();
    const d = j(t.api.getHrDashboard({ month: '2026-01' }, 'hr'));
    assert.equal(d.kpi.closedByHire, 1);
    const u = createUiSandbox();
    const csv = u.api.hrmDashCsv(d, {});
    assert.ok(csv.startsWith('﻿'));
    assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil"",""x""\)"/, 'vacancy title is prefixed and quotes doubled');
    assert.match(csv, /"'@SUM\(1\+1\)"/, 'candidate name is prefixed');
    for (const cell of csv.split(/[;\r\n]+/)) assert.doesNotMatch(cell, /^"[=+\-@\t]/, cell);
  });

  it('CSV export button downloads the same text the export helper builds', () => {
    const { t } = hiredWorld();
    const d = j(t.api.getHrDashboard({ month: '2026-01' }, 'hr'));
    const u = createUiSandbox();
    u.sandbox.__d = d;
    u.run(`hrm.data = { seq:0 }; hrm.seq = 0; hrmDash.data = __d; hrmDash.want = ''; hrmDash.key = JSON.stringify(hrmDashFilters()) + '|' + hrm.seq;`);
    u.run(`document.getElementById = function(id) { return id === 'toasts' ? { appendChild: function(){} } : null; };`);
    u.api.hrmDashExport();
    assert.equal(u.downloads.length, 1);
    assert.equal(u.downloads[0].text, u.api.hrmDashCsv(d, { userName: u.api.hrmUserName }));
    assert.match(u.downloads[0].type, /text\/csv/);
  });

  it('every KPI equals its drill-down list and each item is openable by the same user', () => {
    const { t } = hiredWorld();
    const mass = openVacancy(t, { type: 'mass', position: 'Кухар', slots: 2 });
    const m = addCandidate(t, mass.vacancyId, '+380509998877', 'Ольга Кухар');
    ['contact', 'interview'].forEach(s => move(t, m.applicationId, s));
    move(t, m.applicationId, 'start_agreed', { plannedStartDate: '2026-01-20' });
    const opener = { vac: 'getHrmVacancy', onb: 'getHrmOnboarding' };
    for (const who of ['hr', 'rec', 'mgr', 'mgr2', 'rec2', 'ann']) {
      const d = t.api.getHrDashboard({ month: '2026-01' }, who);
      assert.equal(d.ok, true, who);
      assert.deepEqual(Object.keys(d.lists).sort(), Object.keys(d.kpi).sort(), who);
      for (const k of Object.keys(d.lists)) {
        assert.equal(d.kpi[k], d.lists[k].length, who + ' ' + k);
        for (const it of d.lists[k]) {
          const fn = it.requestId !== undefined && it.slotsTotal !== undefined ? opener.vac : (it.onboardingId ? null : opener.onb);
          if (!fn) continue; // task rows open through their onboarding card
          assert.equal(t.api[fn](it.id, who).ok, true, who + ' ' + k + ' ' + it.id);
        }
      }
    }
    const hr = t.api.getHrDashboard({ month: '2026-01' }, 'hr');
    assert.equal(hr.kpi.awaitingStart, 1);
    assert.equal(hr.kpi.openVacancies, 1, 'mass vacancy with 0 of 2 filled is open');
    for (const who of ['mgr2', 'rec2', 'ann']) {
      const d = t.api.getHrDashboard({ month: '2026-01' }, who);
      assert.equal(Object.values(d.kpi).reduce((s, n) => s + n, 0), 0, who + ' sees nothing');
    }
    assert.equal(t.api.getHrDashboard({ month: '2026-03' }, 'hr').kpi.startsInMonth, 0, 'month filter');
  });
});

describe('HRM phase 5: rights isolation matrix', () => {
  // Sales vacancy (customer mgr, recruiter rec). Candidate A has interviewer bob, candidate B has none.
  function world() {
    const t = sandbox();
    const { vacancyId, req } = openVacancy(t);
    const A = addCandidate(t, vacancyId, '+380671112233', 'Петро Іваненко');
    const B = addCandidate(t, vacancyId, '+380672223344', 'Марія Шевчук');
    move(t, A.applicationId, 'screening', { salaryExpectation: '50000' });
    move(t, A.applicationId, 'interview', { interviewers: ['bob'] });
    ['offer'].forEach(s => move(t, A.applicationId, s));
    const off = move(t, A.applicationId, 'offer_accepted', { plannedStartDate: '2026-01-10' });
    const kb = t.api.saveInfoRecord({ dept: 'HR', heading: 'Чернетка HR', category: 'Рекрутинг', content: '...', status: 'Чернетка' }, 'hr');
    t.api.uploadInfoFile(kb.id, 'draft.pdf', B64, 'application/pdf', 'hr');
    return { t, vacancyId, req, A, B, off, kb };
  }

  const OUTSIDERS = ['mgr2', 'rec2', 'ann'];

  it('outsiders (other dept manager, other recruiter, plain employee) get nothing on any path', () => {
    const { t, vacancyId, req, A, B, off, kb } = world();
    for (const who of OUTSIDERS) {
      const boot = t.api.getHrmBootstrap('', who);
      assert.equal(boot.ok, true, who);
      assert.equal(boot.vacancies.length + boot.candidates.length + boot.applications.length + boot.onboarding.length, 0, who);
      assert.equal(boot.requests.filter(r => r.id === req.id).length, 0, who + ' request');
      for (const [fn, id] of [['getHrmVacancy', vacancyId], ['getHrmRequest', req.id], ['getHrmCandidate', A.id],
        ['getHrmCandidate', B.id], ['getHrmOnboarding', off.onboardingId]]) {
        assert.equal(t.api[fn](id, who).err, NOT_FOUND, who + ' ' + fn);
      }
      for (const q of ['Петро', 'Шевчук', 'HR-Е-001', '0671112233']) {
        const s = t.api.searchHrm(q, who);
        assert.equal(s.candidates.length + s.vacancies.length + s.requests.length + (s.onboarding || []).length, 0, who + ' search ' + q);
      }
      assert.equal(t.api.moveCandidateStage(B.applicationId, 'screening', {}, who).ok, false, who + ' move');
      assert.equal(t.api.closeCandidateSelection(B.applicationId, 'Відмова компанії', '', who).ok, false, who + ' close');
      // Recruiters only learn a count of foreign matches; others are refused. No names or phones leak.
      const dup = j(t.api.checkCandidateDuplicate('+380671112233', '', who));
      assert.equal((dup.matches || []).length, 0, who + ' duplicate check');
      assert.doesNotMatch(JSON.stringify(dup), /Петро|0671112233/, who + ' duplicate payload');
      if (who === 'rec2') assert.equal(dup.hiddenMatches, 1);
      else assert.equal(dup.ok, false, who);
      assert.equal(t.api.getInfoFiles(kb.id, who).err, NOT_FOUND, who + ' KB draft files');
      assert.equal(t.api.getInfoRecords('', who).records.some(r => r.id === kb.id), false, who + ' KB draft');
    }
  });

  it('interviewer sees only the candidate assigned to them, masked and read-only', () => {
    const { t, vacancyId, A, B, off } = world();
    const boot = t.api.getHrmBootstrap('', 'bob');
    assert.deepEqual(j(boot.candidates.map(c => c.id)), [A.id]);
    assert.equal(boot.candidates[0].phone, undefined);
    assert.equal(boot.applications[0].salaryExpectation, undefined);
    assert.equal(t.api.getHrmVacancy(vacancyId, 'bob').ok, true, 'vacancy card in limited mode');
    assert.equal(t.api.getHrmCandidate(B.id, 'bob').err, NOT_FOUND);
    assert.equal(t.api.searchHrm('Шевчук', 'bob').candidates.length, 0);
    assert.equal(t.api.moveCandidateStage(A.applicationId, 'offer', {}, 'bob').ok, false, 'cannot move');
    assert.equal(t.api.getHrmOnboarding(off.onboardingId, 'bob').err, NOT_FOUND, 'not a participant of the onboarding');
    assert.equal(t.api.saveInterviewFeedback(A.applicationId, { managerScore: 4, managerFeedback: 'ок' }, 'bob').ok, true);
  });

  it('dept manager: masked candidates, no phone search; recruiter and HR: full', () => {
    const { t, A, B } = world();
    move(t, B.applicationId, 'screening');
    move(t, B.applicationId, 'interview');
    const m = t.api.getHrmBootstrap('', 'mgr');
    assert.equal(m.candidates.length, 2);
    assert.ok(m.candidates.every(c => c.phone === undefined && c.email === undefined));
    assert.ok(m.applications.every(a => a.accessLevel === 'mgr'));
    assert.equal(t.api.searchHrm('0672223344', 'mgr').candidates.length, 0);
    for (const who of ['rec', 'hr']) {
      const c = t.api.getHrmCandidate(B.id, who);
      assert.equal(c.candidate.phone, '+380672223344', who);
      assert.equal(t.api.getHrmCandidate(A.id, who).applications[0].salaryExpectation, '50000', who);
      assert.equal(t.api.searchHrm('0672223344', who).candidates.length, 1, who);
    }
    assert.equal(t.api.getInfoRecords('', 'hr').records.some(r => r.status === 'Чернетка'), true);
  });

  it('newcomer (self) sees only own tasks without HR result; Дирекція cannot overwrite interview feedback unless involved; updateHrOnboarding & brief sync work', () => {
    const t = sandbox();
    t.run(`sh("Users").appendRow(["dir", "Директор", "Керівництво", "Дирекція", "x", "", "", "dir@x", "", "", ""])`);
    const { vacancyId, req } = openVacancy(t);
    const A = addCandidate(t, vacancyId, '+380671112233', 'Петро Новачок');
    move(t, A.applicationId, 'screening');
    // Дирекція sees candidate masked for oversight, but cannot write interview feedback unless customer/interviewer
    assert.equal(t.api.getHrmCandidate(A.id, 'dir').ok, true);
    assert.equal(t.api.saveInterviewFeedback(A.applicationId, { managerScore: 5, managerFeedback: 'хак' }, 'dir').ok, false);
    // HR updates vacancy brief & city (synced to linked request) and history is returned
    assert.equal(t.api.updateHrVacancy(vacancyId, { city: 'Луцьк', reason: 'Заміна', duties: 'Облік', requirements: 'Досвід 2р' }, 'hr').ok, true);
    const vd = t.api.getHrmVacancy(vacancyId, 'hr');
    assert.equal(vd.vacancy.city, 'Луцьк');
    assert.equal(vd.request.reason, 'Заміна');
    assert.equal(vd.request.duties, 'Облік');
    assert.equal(vd.request.requirements, 'Досвід 2р');
    assert.ok(Array.isArray(vd.history) && vd.history.length >= 2);
    // Non-city facility group ("Інші заклади" on FAC-0001) does not pollute city
    const mReq = t.api.saveHrRequest({ type: 'mass', facilityId: 'FAC-0001', position: 'Кухар', slots: 1 }, 'mgr');
    assert.equal(t.api.getHrmRequest(mReq.id, 'hr').request.city, '');
    // Onboarding: HR binds newcomer account (ann) and updates checkpointDate; newcomer sees only own tasks
    move(t, A.applicationId, 'interview');
    move(t, A.applicationId, 'offer');
    const off = move(t, A.applicationId, 'offer_accepted', { plannedStartDate: '2026-02-01' });
    assert.equal(t.api.updateHrOnboarding(off.onboardingId, { employeeLogin: 'ann' }, 'mgr').ok, false, 'only HR binds newcomer account');
    assert.equal(t.api.updateHrOnboarding(off.onboardingId, { mentorLogin: 'bob', employeeLogin: 'ann', checkpointDate: '2026-03-05' }, 'hr').ok, true);
    const selfView = t.api.getHrmOnboarding(off.onboardingId, 'ann');
    assert.equal(selfView.ok, true);
    assert.equal(selfView.onboarding.accessLevel, 'self');
    assert.ok(selfView.tasks.length > 0 && selfView.tasks.length < 9, 'newcomer does not see HR/Sysadmin/Manager tasks');
    assert.ok(selfView.tasks.every(tk => tk.assigneeLogin === 'ann' || tk.assigneeRole === 'Новачок'));
    assert.equal(t.api.completeOnboarding(off.onboardingId, 'Внутрішній висновок HR', true, 'hr').ok, false, 'not started yet');
    t.api.confirmCandidateStart(off.onboardingId, '2026-02-01', false, 'hr');
    // Mentor (bob) sees only mentor tasks, can toggle own task, cannot toggle HR/Manager tasks
    const allTasks = t.api.getHrmOnboarding(off.onboardingId, 'hr').tasks;
    const hrTask = allTasks.find(tk => tk.assigneeRole === 'HR');
    const mentorView = t.api.getHrmOnboarding(off.onboardingId, 'bob');
    assert.equal(mentorView.onboarding.accessLevel, 'mentor');
    assert.ok(mentorView.tasks.length > 0 && mentorView.tasks.length < allTasks.length);
    assert.ok(mentorView.tasks.every(tk => tk.assigneeLogin === 'bob' || tk.assigneeRole === 'Наставник'));
    assert.equal(t.api.toggleOnboardingTask(hrTask.id, true, 'bob').ok, false, 'mentor cannot toggle HR task');
    assert.equal(t.api.toggleOnboardingTask(mentorView.tasks[0].id, true, 'bob').ok, true, 'mentor toggles own task');
    assert.equal(t.api.completeOnboarding(off.onboardingId, 'Внутрішній висновок HR', true, 'hr').ok, true);
    assert.equal(t.api.getHrmOnboarding(off.onboardingId, 'ann').onboarding.result, undefined, 'internal HR result hidden from newcomer');
    assert.equal(t.api.getHrmOnboarding(off.onboardingId, 'bob').onboarding.result, undefined, 'internal HR result hidden from mentor');
  });

  it('non-manager interviewer gets brief without salaryRange or request leak; reassigned recruiter loses request access', () => {
    const t = sandbox();
    const { vacancyId, req } = openVacancy(t, { interviewers: ['bob'] });
    t.api.updateHrVacancy(vacancyId, { salaryRange: '45 000 грн', duties: 'Звірки', requirements: '1С 8' }, 'hr');
    const bobBoot = t.api.getHrmBootstrap('', 'bob');
    assert.equal(bobBoot.requests.some(r => r.id === req.id), false, 'interviewer does not get internal request row');
    const bobVac = t.api.getHrmVacancy(vacancyId, 'bob').vacancy;
    assert.equal(bobVac.salaryRange, undefined, 'salaryRange masked for non-manager interviewer');
    assert.equal(bobVac.salaryMasked, true);
    assert.equal(bobVac.duties, 'Звірки', 'brief duties visible to interviewer');
    assert.equal(bobVac.requirements, '1С 8', 'brief requirements visible to interviewer');

    // Reassign vacancy from rec -> rec2: rec loses linked request access, rec2 gains it
    assert.equal(t.api.getHrmRequest(req.id, 'rec').ok, true);
    assert.equal(t.api.updateHrVacancy(vacancyId, { recruiterLogin: 'rec2' }, 'hr').ok, true);
    assert.equal(t.api.getHrmRequest(req.id, 'rec').err, NOT_FOUND, 'old recruiter loses request access');
    assert.equal(t.api.getHrmRequest(req.id, 'rec2').ok, true, 'new recruiter gains request access');
  });
});
