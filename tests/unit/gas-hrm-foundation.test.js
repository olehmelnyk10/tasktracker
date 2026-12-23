'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createSandbox } = require('../helpers/gas-sandbox');

// Values from the vm realm have foreign prototypes; normalize before deepEqual.
const j = v => JSON.parse(JSON.stringify(v));

const SEED_GS = path.resolve(__dirname, '..', '..', 'HrFacilitiesSeed.gs');
const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status', 'hrAccess', 'recruiterAccess'];
const TASKS_HDR = ['id', 'title', 'desc', 'dept', 'priority', 'deadline', 'executors', 'coExec', 'author', 'status', 'createdAt', 'updatedAt', 'revComment', 'waitReason'];
const HRM_NAMES = ['HR_Requests', 'HR_Vacancies', 'HR_Candidates', 'HR_CandidateNotes', 'HR_CandidateFiles', 'HR_CandidateVacancies', 'HR_Onboarding',
  'HR_OnboardingTasks', 'HR_ChecklistTemplates', 'HR_Facilities', 'HR_AuditLog'];

function baseSheets(extra) {
  return Object.assign({
    Users: [
      USERS_HDR,
      ['admin', 'Адмін', 'IT', 'Адмін', 'adminpass', '', '', 'admin@x', '', '', ''],
      ['rec', 'Рекрутер', 'HR', 'Співробітник', 'p1', '111', '@rec', 'rec@x', '', '', 'TRUE'],
      ['hrrec', 'HR і рекрутер', 'HR', 'Співробітник', 'p2', '', '', 'hr@x', '', 'TRUE', 'так'],
      ['ann', 'Анна', 'Sales', 'Співробітник', 'p3', '', '', 'ann@x', ''],
      ['gone', 'Пішов', 'HR', 'Співробітник', 'p4', '', '', '', 'деактивований', '', 'TRUE']
    ],
    Tasks: [TASKS_HDR],
    AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
    Settings: [['key', 'value']]
  }, extra || {});
}

describe('HRM recruiterAccess in Users', () => {
  it('getUser reads col 11; short legacy rows → false', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.getUser('rec').recruiterAccess, true);
    assert.equal(t.api.getUser('hrrec').recruiterAccess, true);
    assert.equal(t.api.getUser('admin').recruiterAccess, false);
    assert.equal(t.api.getUser('ann').recruiterAccess, false);
  });

  it('loginUser returns recruiterAccess', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const res = t.api.loginUser('rec', 'p1');
    assert.equal(res.ok, true);
    assert.equal(res.user.recruiterAccess, true);
    assert.equal(t.api.loginUser('ann', 'p3').user.recruiterAccess, false);
  });

  it('getAppData exposes meRecruiterAccess and userList.recruiterAccess, without creating HRM sheets', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const res = t.api.getAppData('rec');
    assert.equal(res.ok, true);
    assert.equal(res.meRecruiterAccess, true);
    assert.equal(res.users.find(u => u.login === 'rec').recruiterAccess, true);
    assert.equal(res.users.find(u => u.login === 'ann').recruiterAccess, false);
    assert.equal(t.api.getAppData('ann').meRecruiterAccess, false);
    for (const n of HRM_NAMES) assert.equal(t.sheets[n], undefined, n + ' must not be created by getAppData');
  });

  it('addUser writes col 11 TRUE / blank', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.addUser({ login: 'r2', name: 'R2', dept: 'HR', role: 'Співробітник', password: 'x', recruiterAccess: true }, 'admin').ok, true);
    assert.equal(t.rows('Users').find(r => r[0] === 'r2')[10], 'TRUE');
    t.api.addUser({ login: 'r3', name: 'R3', dept: 'HR', role: 'Співробітник', password: 'x' }, 'admin');
    assert.equal(t.rows('Users').find(r => r[0] === 'r3')[10], '');
  });

  it('updateUser sets and clears recruiterAccess, keeps hrAccess and Telegram columns', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.updateUser('ann', { recruiterAccess: true }, 'admin').ok, true);
    assert.equal(t.rows('Users').find(r => r[0] === 'ann')[10], 'TRUE');
    assert.equal(t.api.updateUser('rec', { recruiterAccess: false }, 'admin').ok, true);
    const rec = t.rows('Users').find(r => r[0] === 'rec');
    assert.equal(rec[10], '');
    assert.equal(rec[5], '111');
    assert.equal(rec[6], '@rec');
    assert.equal(t.rows('Users').find(r => r[0] === 'hrrec')[9], 'TRUE');
    assert.equal(t.api.updateUser('ann', { recruiterAccess: true }, 'rec').ok, false, 'non-admin cannot change');
  });
});

describe('HRM role helpers', () => {
  it('hasRecruiterAccess requires active user with flag', () => {
    const t = createSandbox({ sheets: baseSheets() });
    assert.equal(t.api.hasRecruiterAccess(t.api.getUser('rec')), true);
    assert.equal(t.api.hasRecruiterAccess(t.api.getUser('gone')), false);
    assert.equal(t.api.hasRecruiterAccess(null), false);
  });

  it('HR access overrides recruiter; Адмін is HR', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const rec = t.api.getUser('rec');
    const hrrec = t.api.getUser('hrrec');
    const admin = t.api.getUser('admin');
    const ann = t.api.getUser('ann');
    assert.deepEqual([t.api.isHrmAdminOrHr(rec), t.api.isHrmRecruiter(rec)], [false, true]);
    assert.deepEqual([t.api.isHrmAdminOrHr(hrrec), t.api.isHrmRecruiter(hrrec)], [true, false]);
    assert.deepEqual([t.api.isHrmAdminOrHr(admin), t.api.isHrmRecruiter(admin)], [true, false]);
    assert.deepEqual([t.api.isHrmAdminOrHr(ann), t.api.isHrmRecruiter(ann)], [false, false]);
  });
});

describe('HRM templates', () => {
  it('expert funnel: 7 stages, only Тестове optional, offer_accepted triggers onboarding', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const f = t.api._hrmFunnelTemplate('expert');
    assert.deepEqual(j(f.stages.map(s => s.name)),
      ['Новий', 'Скринінг', 'Співбесіда', 'Тестове', 'Офер', 'Офер прийнято', 'Вийшов на роботу']);
    assert.deepEqual(j(f.stages.filter(s => s.optional).map(s => s.key)), ['test']);
    assert.equal(f.stages.find(s => s.triggersOnboarding).key, 'offer_accepted');
    assert.equal(f.stages.find(s => s.hired).key, 'hired');
  });

  it('mass funnel: 5 stages; template copies are mutable, originals frozen', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const f = t.api._hrmFunnelTemplate('mass');
    assert.deepEqual(j(f.stages.map(s => s.name)), ['Новий', 'Контакт', 'Співбесіда', 'Вихід погоджено', 'Вийшов']);
    f.stages.push({ key: 'x', name: 'X' });
    assert.equal(t.api._hrmFunnelTemplate('mass').stages.length, 5);
    assert.equal(t.run('Object.isFrozen(HRM_FUNNEL_TEMPLATES.mass.stages[0])'), true);
    assert.equal(t.api._hrmFunnelTemplate('nope'), null);
  });

  it('default checklist covers all 5 blocks with valid roles', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const blocks = t.run('HRM_ONBOARDING_BLOCKS.map(b => b.key)');
    const roles = t.run('HRM_ASSIGNEE_ROLES.slice()');
    const items = t.run('HRM_DEFAULT_CHECKLIST.items');
    assert.deepEqual(j([...new Set(items.map(i => i.block))]), j(blocks));
    for (const i of items) assert.ok(roles.includes(i.assigneeRole), i.assigneeRole);
  });
});

describe('HRM _ensureHrmSheets', () => {
  it('creates 11 sheets with headers and seeds default checklist once', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const res = t.api._ensureHrmSheets();
    assert.deepEqual(j(Object.keys(res)), HRM_NAMES);
    for (const n of HRM_NAMES) {
      assert.deepEqual(j(t.rows(n)[0]), j(t.run('HRM_SHEETS.' + n + '.slice()')), n);
    }
    assert.equal(t.rows('HR_ChecklistTemplates').length, 2);
    assert.equal(t.rows('HR_ChecklistTemplates')[1][0], 'CLT-DEFAULT');
    assert.equal(JSON.parse(t.rows('HR_ChecklistTemplates')[1][6]).length, 9);
    // No seed file loaded in this sandbox → facilities stay empty.
    assert.equal(t.rows('HR_Facilities').length, 1);

    // Repeated call (cache cleared) does not duplicate anything.
    t.run('CacheService.getScriptCache().remove("hrm_schema_v1")');
    t.api._ensureHrmSheets();
    assert.equal(t.rows('HR_ChecklistTemplates').length, 2);
  });

  it('appends missing trailing headers to an existing sheet and keeps data', () => {
    const t = createSandbox({ sheets: baseSheets({ HR_AuditLog: [['id', 'timestamp', 'actor'], ['A1', '2026-12-01', 'x']] }) });
    t.api._ensureHrmSheets();
    assert.deepEqual(j(t.rows('HR_AuditLog')[0]), j(t.run('HRM_SHEETS.HR_AuditLog.slice()')));
    assert.deepEqual(t.rows('HR_AuditLog')[1].slice(0, 3), ['A1', '2026-12-01', 'x']);
  });

  it('throws on header conflict', () => {
    const t = createSandbox({ sheets: baseSheets({ HR_Vacancies: [['id', 'WRONG']] }) });
    assert.throws(() => t.api._ensureHrmSheets(), /Конфлікт схеми аркуша «HR_Vacancies» у стовпці 2/);
  });

  it('_hrmAudit appends a row with formula-safe values', () => {
    const t = createSandbox({ sheets: baseSheets() });
    t.api._ensureHrmSheets();
    t.api._hrmAudit('REC', 'candidate', 'CV-1', 'STAGE_CHANGE', 'stage', 'new', 'screening', '=HACK()');
    const row = t.rows('HR_AuditLog')[1];
    assert.equal(row[2], 'rec');
    assert.equal(row[7], 'new');
    assert.equal(row[8], 'screening');
    assert.equal(row[9], "'=HACK()");
  });
});

describe('HRM facilities seed', () => {
  it('seedHrFacilities with explicit list is idempotent (by id and by name+region)', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const list = [
      ['FAC-1', 'Ліцей № 1', 'м. Луцьк', 'вул. Шкільна, 1', 'Л1'],
      { id: 'FAC-2', canonical_name: 'Гімназія', region: 'Ківерці', address: '', short_aliases: ['Г', 'Гім'], contacts: [{ phone: '0950000000' }] }
    ];
    const r1 = t.api.seedHrFacilities(list);
    assert.deepEqual([r1.ok, r1.created, r1.skipped], [true, 2, 0]);
    const rows = t.rows('HR_Facilities');
    assert.equal(rows.length, 3);
    assert.deepEqual(rows[2].slice(0, 8), ['FAC-2', 'Гімназія', 'Ківерці', '', '', 'Г; Гім', 'facilities.json', 'TRUE']);
    assert.ok(!JSON.stringify(rows).includes('0950000000'), 'contacts must not be stored');

    const r2 = t.api.seedHrFacilities(list.concat([['FAC-99', '  ліцей №  1 ', 'М. Луцьк', '', '']]));
    assert.deepEqual([r2.created, r2.skipped], [0, 3]);
    assert.equal(t.rows('HR_Facilities').length, 3);
  });

  it('without seed file and list → clear error', () => {
    const t = createSandbox({ sheets: baseSheets() });
    const r = t.api.seedHrFacilities();
    assert.equal(r.ok, false);
    assert.match(r.err, /HrFacilitiesSeed\.gs/);
  });

  it('with HrFacilitiesSeed.gs loaded, first _ensureHrmSheets seeds all 411 facilities once', () => {
    const t = createSandbox({ sheets: baseSheets(), extraGsPaths: [SEED_GS] });
    t.api._ensureHrmSheets();
    const rows = t.rows('HR_Facilities');
    assert.equal(rows.length, 412);
    assert.equal(new Set(rows.slice(1).map(r => r[0])).size, 411);
    const again = t.api.seedHrFacilities();
    assert.deepEqual([again.ok, again.created, again.skipped], [true, 0, 411]);
  });
});
