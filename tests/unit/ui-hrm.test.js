'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createUiSandbox } = require('../helpers/ui-sandbox');

const GS = fs.readFileSync(path.join(__dirname, '..', '..', 'Code_v5_api.gs'), 'utf8');
const plain = (v) => JSON.parse(JSON.stringify(v));

// Param keys the server router reads for a given function: case "fn": return _ok(fn(p.a, p.b ...)).
function routeKeys(fn) {
  const m = GS.match(new RegExp('case "' + fn + '":[^\\n]*'));
  assert.ok(m, 'route for ' + fn + ' not found');
  const line = m[0].replace(/\|\|\s*p\.[A-Za-z0-9_]+/g, ""); // drop fallback aliases like p.a || p.b
  const keys = [];
  const re = /\bp\.([A-Za-z0-9_]+)/g;
  let k;
  while ((k = re.exec(line))) if (keys.indexOf(k[1]) === -1) keys.push(k[1]);
  return keys;
}

const HRM_FNS = ['getHrmBootstrap', 'getHrmRequest', 'getHrmVacancy', 'getHrmCandidate', 'getHrmOnboarding', 'searchHrm',
  'saveHrRequest', 'reviewHrRequest', 'updateHrVacancy', 'checkCandidateDuplicate', 'saveHrCandidate',
  'attachCandidateToVacancy', 'moveCandidateStage', 'saveInterviewFeedback', 'closeCandidateSelection', 'uploadHrResume',
  'confirmCandidateStart', 'cancelPreboarding', 'updateHrOnboarding', 'saveOnboardingTask', 'toggleOnboardingTask', 'completeOnboarding',
  'saveChecklistTemplate', 'deleteChecklistTemplate', 'getHrDashboard', 'addCandidateNote', 'deleteCandidateNote',
  'uploadHrCandidateFile', 'deleteHrCandidateFile'];

describe('UI HRM: API mapping, canon, demo', () => {
  it('_argsToParams maps every HRM function to the keys _route reads, caller last', () => {
    const u = createUiSandbox();
    HRM_FNS.forEach((fn) => {
      const keys = routeKeys(fn);
      const args = keys.map((_, i) => 'v' + i);
      const mapped = plain(u.api._argsToParams(fn, args));
      assert.deepEqual(Object.keys(mapped).sort(), keys.slice().sort(), fn);
      assert.equal(mapped.caller, 'v' + (keys.length - 1), fn + ': caller must be the last positional arg');
    });
  });

  it('uploadHrResume goes through POST like other file uploads', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
    assert.match(src, /FILE_FNS\s*=\s*\[[^\]]*'uploadHrResume'/);
    assert.match(src, /FILE_FNS\s*=\s*\[[^\]]*'uploadHrCandidateFile'/);
  });

  it('hrmCanon normalizes Latin/Cyrillic look-alikes and number padding', () => {
    const u = createUiSandbox();
    assert.equal(u.api.hrmCanon('hr-е-1'), 'HR-E-001');
    assert.equal(u.api.hrmCanon('HR-M-12'), 'HR-M-012');
    assert.equal(u.api.hrmMatch('', ['x']), true);
  });

  it('_hrmDemo answers every HRM function and ignores non-HRM ones', () => {
    const u = createUiSandbox();
    assert.equal(u.api._hrmDemo('getTasks', []), null);
    HRM_FNS.forEach((fn) => {
      const res = u.api._hrmDemo(fn, []);
      assert.ok(res && typeof res === 'object', fn + ' returned nothing');
      assert.doesNotMatch(String(res.err || ''), /Unknown function/, fn);
    });
    const boot = plain(u.api._hrmDemo('getHrmBootstrap', []));
    assert.equal(boot.ok, true);
    ['requests', 'vacancies', 'facilities', 'users', 'constants'].forEach((k) => assert.ok(boot[k], k));
    const app = boot.applications[0];
    const up = plain(u.api._hrmDemo('uploadHrCandidateFile', [app.candidateId, 'offer.pdf', 'JVBERi0=', 'application/pdf', 'Офер', app.id]));
    assert.equal(up.ok, true);
    assert.equal(up.file.kind, 'Офер');
    assert.equal(up.file.applicationId, app.id);
    const bad = plain(u.api._hrmDemo('uploadHrCandidateFile', [app.candidateId, 'offer.pdf', 'JVBERi0=', 'application/pdf', 'Офер', '']));
    assert.equal(bad.ok, false);
  });

  it('hrmTabVisible: plain staff sees no HRM section until a flag or the bootstrap brings data', () => {
    const u = createUiSandbox();
    u.run(`me = { login:'ann', name:'Анна', role:'Співробітник', hrAccess:false, recruiterAccess:false }; hrm.data = null;`);
    ['hrreq', 'hrdash', 'hrvac', 'hrcand', 'hronb'].forEach((t) => assert.equal(u.api.hrmTabVisible(t), false, t));
    assert.equal(u.api.hrmCanCreateRequest(), false);
    u.run(`me.hasSelection = true;`);
    assert.equal(u.api.hrmTabVisible('hrvac'), true, 'interviewer sees vacancies before the bootstrap');
    assert.equal(u.api.hrmTabVisible('hrcand'), true);
    assert.equal(u.api.hrmTabVisible('hrreq'), false);
    u.run(`me.hasSelection = false;`);
    u.run(`me = { login:'boss', role:'Керівник' }; hrm.data = null;`);
    assert.equal(u.api.hrmTabVisible('hrreq'), true);
    assert.equal(u.api.hrmCanCreateRequest(), true);
    u.run(`me = { login:'ann', name:'Анна', role:'Співробітник', hrAccess:false, recruiterAccess:false }; hrm.data = null;`);
    u.run(`hrm.data = { me:{ isHr:false, isRecruiter:false, isManager:false }, onboardingTasks:[{ id:'x' }] };`);
    assert.equal(u.api.hrmTabVisible('hronb'), true);
    u.run(`me = { login:'rec', role:'Співробітник', recruiterAccess:true }; hrm.data = null;`);
    assert.equal(u.api.hrmTabVisible('hrvac'), true);
    assert.equal(u.api.hrmTabVisible('hronb'), false);
  });

  it('hrmTabVisible: getAppData flag meHasOnboarding shows "Адаптація" before the bootstrap', () => {
    const u = createUiSandbox();
    u.run(`me = { login:'bondar', role:'Співробітник', hasOnboarding:true }; hrm.data = null;`);
    assert.equal(u.api.hrmTabVisible('hronb'), true);
    assert.equal(u.api.hrmTabVisible('hrcand'), false);
    assert.equal(u.api._hrmDemoHasOnb('bondar'), true, 'mentor of a pending demo onboarding');
    assert.equal(u.api._hrmDemoHasOnb('kravch'), true, 'assignee of a demo onboarding task');
    assert.equal(u.api._hrmDemoHasOnb('savch'), false);
  });
});

describe('UI HRM demo: phase 3 flows', () => {
  const call = (u, fn, ...args) => plain(u.api._hrmDemo(fn, args));

  it('bootstrap carries seeded candidates, onboarding, templates and full access', () => {
    const u = createUiSandbox();
    const b = call(u, 'getHrmBootstrap');
    assert.ok(b.candidates.length >= 8 && b.applications.length >= 9);
    assert.ok(b.onboarding.length >= 3 && b.onboardingTasks.length > 0);
    assert.ok(b.checklistTemplates.some((t) => t.id === 'CLT-DEFAULT' && t.isDefault));
    assert.equal(b.constants.onboardingBlocks.length, 5);
    assert.ok(b.applications.every((a) => a.accessLevel === 'full'));
    const c = call(u, 'getHrmCandidate', 'C-4');
    assert.equal(c.ok, true);
    assert.ok(c.applications.length && c.vacancies.length && c.history.length);
  });

  it('duplicate check blocks a save unless allowDuplicate, attach is idempotent', () => {
    const u = createUiSandbox();
    const dup = call(u, 'checkCandidateDuplicate', '067 111 22 33', '');
    assert.equal(dup.duplicate, true);
    assert.equal(dup.matches[0].id, 'C-1');
    const blocked = call(u, 'saveHrCandidate', { fullName:'Петро С.', phone:'+380671112233', vacancyId:'V-2' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.duplicate, true);
    const forced = call(u, 'saveHrCandidate', { fullName:'Петро С.', phone:'+380671112233', vacancyId:'V-2', allowDuplicate:true });
    assert.equal(forced.ok, true);
    assert.ok(forced.applicationId);
    const again = call(u, 'attachCandidateToVacancy', forced.id, 'V-2');
    assert.equal(again.existing, true);
  });

  it('move to the trigger stage needs a date, creates onboarding, confirm start fills the vacancy', () => {
    const u = createUiSandbox();
    assert.match(call(u, 'moveCandidateStage', 'A-4', 'hired', {}).err, /окремою дією/);
    assert.equal(call(u, 'moveCandidateStage', 'A-4', 'offer_accepted', {}).ok, false);
    const mv = call(u, 'moveCandidateStage', 'A-4', 'offer_accepted', { plannedStartDate:'2030-01-10', mentorLogin:'koval' });
    assert.equal(mv.ok, true);
    assert.ok(mv.onboardingId);
    const onb = call(u, 'getHrmOnboarding', mv.onboardingId);
    assert.equal(onb.onboarding.status, 'Очікує виходу');
    assert.equal(onb.onboarding.mentorLogin, 'koval');
    assert.ok(onb.tasks.length >= 9);
    const st = call(u, 'confirmCandidateStart', mv.onboardingId, '2030-01-10', false);
    assert.equal(st.ok, true);
    assert.equal(st.vacancyStatus, 'Закрита наймом');
    const app = call(u, 'getHrmCandidate', 'C-4').applications.find((a) => a.id === 'A-4');
    assert.equal(app.selectionStatus, 'Найнято');
    assert.equal(app.offerStatus, 'Прийнято');
  });

  it('skipping a required stage is refused, closing selection needs a known reason', () => {
    const u = createUiSandbox();
    assert.match(call(u, 'moveCandidateStage', 'A-8', 'offer', {}).err, /пропустити/);
    assert.equal(call(u, 'closeCandidateSelection', 'A-8', 'Щось інше', '').ok, false);
    assert.equal(call(u, 'closeCandidateSelection', 'A-8', 'Відмова компанії', 'Не підходить').ok, true);
    assert.equal(call(u, 'moveCandidateStage', 'A-8', 'screening', {}).ok, false);
  });

  it('complete onboarding warns about open required tasks, then succeeds with force', () => {
    const u = createUiSandbox();
    const w = call(u, 'completeOnboarding', 'ONB-2', 'Добре', false);
    assert.equal(w.ok, false);
    assert.equal(w.warning, true);
    assert.ok(w.openTasks.length > 0);
    const f = call(u, 'completeOnboarding', 'ONB-2', 'Добре', true);
    assert.equal(f.ok, true);
    assert.equal(f.forcedOpenTasks, w.openTasks.length);
    assert.equal(call(u, 'toggleOnboardingTask', w.openTasks[0].id, true).ok, false, 'completed onboarding is read-only');
  });

  it('templates: default cannot be deleted, used template is deactivated', () => {
    const u = createUiSandbox();
    assert.equal(call(u, 'deleteChecklistTemplate', 'CLT-DEFAULT').ok, false);
    assert.equal(call(u, 'deleteChecklistTemplate', 'CLT-2').deactivated, true);
    assert.equal(call(u, 'saveChecklistTemplate', { name:'Порожній', items:[] }).ok, false);
    const s = call(u, 'saveChecklistTemplate', { name:'Новий', items:[{ block:'day1', title:'Пункт', assigneeRole:'HR', offsetDays:0 }] });
    assert.equal(s.ok, true);
  });
});

describe('UI HRM: phase 4 dashboard, deep links, KB demo', () => {
  const call = (u, fn, ...args) => plain(u.api._hrmDemo(fn, args));

  it('hrmDashCsv: BOM, ";" separator, quotes escaped, formulas neutralised', () => {
    const u = createUiSandbox();
    const r = { today: '2026-12-16', month: '2026-12', filters: { dept: 'HR' },
      kpi: { openVacancies: 1 },
      lists: { openVacancies: [{ title: '=HYPERLINK("x")', dept: 'HR', city: 'Київ "центр"', slotsFilled: 0, slotsTotal: 2 }] } };
    const csv = u.api.hrmDashCsv(r, {});
    assert.equal(csv.charCodeAt(0), 0xFEFF);
    assert.match(csv, /"Підрозділ";"HR"/);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
    assert.match(csv, /"Київ ""центр"""/);
    assert.match(csv, /"Відкриті вакансії";1;"Станом на сьогодні"/);
    assert.ok(csv.indexOf('\r\n') !== -1);
    assert.equal(u.api.hrmCsvCell('-5'), '"\'-5"');
    assert.equal(u.api.hrmCsvCell(7), '7');
  });

  it('hrmParseLinkHash accepts known kinds only', () => {
    const u = createUiSandbox();
    assert.deepEqual(plain(u.api.hrmParseLinkHash('#hrm-vac=V-1')), { kind: 'hrm-vac', id: 'V-1' });
    assert.deepEqual(plain(u.api.hrmParseLinkHash('#info=I%2D5')), { kind: 'info', id: 'I-5' });
    assert.equal(plain(u.api.hrmParseLinkHash('#info=%E0')).id, '');
    assert.equal(u.api.hrmParseLinkHash('#task=T-1'), null);
    assert.equal(u.api.hrmParseLinkHash('#hrm-x=1'), null);
    assert.equal(u.api.hrmParseLinkHash(''), null);
  });

  it('demo getHrDashboard: KPI equals list length, filters narrow, items carry links', () => {
    const u = createUiSandbox();
    const d = call(u, 'getHrDashboard', {});
    assert.equal(d.ok, true);
    for (const k of Object.keys(d.lists)) assert.equal(d.kpi[k], d.lists[k].length, k);
    assert.equal(Object.keys(d.kpi).length, 6);
    const all = d.lists.openVacancies.length;
    assert.ok(all > 0);
    const none = call(u, 'getHrDashboard', { dept: 'no-such-dept' });
    assert.equal(none.kpi.openVacancies, 0);
    assert.ok(d.lists.openVacancies.every((v) => 'requestId' in v));
    const onb = d.lists.onAdaptation.concat(d.lists.awaitingStart);
    assert.ok(onb.every((o) => o.candidateId), 'onboarding items have candidateId');
    assert.equal(call(u, 'getHrmVacancy', 'V-404').err, 'Не знайдено або немає доступу');
  });

  it('demo KB carries HR sections, statuses and the vacancy kbLink', () => {
    const u = createUiSandbox();
    const hr = u.api.DEMO.info.filter((r) => /Рекрутинг|Адаптація|HR-процеси|Робота в HRM/.test(r.category));
    assert.ok(hr.length >= 6);
    assert.ok(hr.some((r) => r.status === 'Чернетка') && hr.some((r) => r.status === 'Архів'));
    assert.ok(u.api.DEMO.info.some((r) => r.id === 'I-5'), 'vacancy kbLink target exists');
    assert.ok(u.api.NOTIF_PREF_KEYS.indexOf('hrm') !== -1);
  });
});

describe('UI HRM phase 5: KB rights, hash links, CSV download', () => {
  it('KB form: HR sections are offered only to HR and admin; an editable HR article keeps its group', () => {
    const u = createUiSandbox();
    const gen = u.setElement('iCtGen'), hr = u.setElement('iCtHr');
    u.run(`me = { login:'mgr', role:'Керівник', hrAccess:false };`);
    u.api.kbFormCats();
    assert.equal(gen.disabled, false);
    assert.equal(hr.disabled, true, 'manager cannot pick an HR section for a new article');
    assert.equal(u.api.kbCanCreateHr(), true, 'the add button stays for dept articles');
    u.api.kbFormCats({ category:'Рекрутинг', isHrSection:true, canEdit:true });
    assert.equal(hr.disabled, false, 'editing an HR article granted by editRoles');
    u.run(`me = { login:'hr', role:'Співробітник', hrAccess:true };`);
    u.api.kbFormCats();
    assert.equal(gen.disabled, true);
    assert.equal(hr.disabled, false);
    u.run(`me = { login:'ann', role:'Співробітник', hrAccess:false };`);
    assert.equal(u.api.kbCanCreateHr(), false);
    u.run(`me = { login:'admin', role:'Адмін' };`);
    assert.equal(u.api.kbCanCreateHrSection(), true);
  });

  it('hrmClearLinkHash drops an HRM deep link from the URL through history.replaceState', () => {
    const u = createUiSandbox({ hash: '#hrm-cand=C-1' });
    u.api.hrmClearLinkHash();
    assert.equal(u.api.location.hash, '');
    assert.deepEqual(plain(u.historyCalls), [{ op: 'replace', url: 'https://example.github.io/tasktracker/' }]);
    const v = createUiSandbox({ hash: '#task=T-1' });
    v.api.hrmClearLinkHash();
    assert.equal(v.api.location.hash, '#task=T-1', 'task links are not HRM links');
    assert.equal(v.historyCalls.length, 0);
  });

  it('hrmParseDate & hrmParseDateTime parse UA dd.MM.yyyy and ISO dates, and hrmDashCsv maps block keys to Ukrainian', () => {
    const u = createUiSandbox();
    assert.deepEqual(plain(u.api.hrmParseDate('18.12.2026')), { ok: true, iso: '2026-12-18' });
    assert.deepEqual(plain(u.api.hrmParseDate('2026-12-18')), { ok: true, iso: '2026-12-18' });
    assert.equal(u.api.hrmParseDate('31.02.2026').ok, false);
    assert.deepEqual(plain(u.api.hrmParseDateTime('18.12.2026 14:30')), { ok: true, iso: '2026-12-18 14:30' });
    const csv = u.api.hrmDashCsv({
      today: '2026-12-16', month: '2026-12', filters: {}, kpi: { overdueTasks: 1 },
      lists: { overdueTasks: [{ fullName: 'Іван', title: 'Доступи', block: 'before', deadline: '2026-12-15', assigneeLogin: 'admin', required: true }] }
    }, {});
    assert.match(csv, /"До виходу"/, 'block key translated to Ukrainian');
    assert.doesNotMatch(csv, /"before"/);
  });
});

describe('UI KB: section access', () => {
  const META = {
    ok: true, records: [], canManageSections: false,
    sections: [
      { name: 'Рекрутинг', viewRoles: ['HR', 'Рекрутер'], editRoles: ['Рекрутер'], canCreate: true, canView: true },
      { name: 'Адаптація', viewRoles: [], editRoles: [], canCreate: false, canView: true },
      { name: 'HR-процеси', viewRoles: ['HR'], editRoles: [], canCreate: false, canView: false },
      { name: 'Робота в HRM', viewRoles: [], editRoles: [], canCreate: false, canView: true }
    ]
  };

  it('saveKbSectionAccess maps to the keys _route reads, caller last', () => {
    const u = createUiSandbox();
    const keys = routeKeys('saveKbSectionAccess');
    assert.deepEqual(keys.slice().sort(), ['access', 'caller', 'section']);
    const mapped = plain(u.api._argsToParams('saveKbSectionAccess', ['Рекрутинг', { viewRoles: ['HR'] }, 'hr']));
    assert.deepEqual(mapped, { section: 'Рекрутинг', access: { viewRoles: ['HR'] }, caller: 'hr' });
  });

  it('create rights follow the server section list; without it HR and admin keep the old default', () => {
    const u = createUiSandbox();
    u.run(`me = { login:'rec', role:'Співробітник', hrAccess:false, recruiterAccess:true };`);
    assert.equal(u.api.kbCanCreateIn('Рекрутинг'), false, 'no section list yet: HR only');
    assert.equal(u.api.kbCanManageSections(), false);
    u.api.kbSetData(META);
    assert.equal(u.api.kbCanCreateIn('Рекрутинг'), true);
    assert.equal(u.api.kbCanCreateIn('Адаптація'), false);
    assert.equal(u.api.kbCanCreateHrSection(), true);
    assert.equal(u.api.kbCanCreateHr(), true, 'add button shows for the recruiter');
    assert.equal(u.api.kbSecSummary('Рекрутинг'), 'бачать: HR, Рекрутер · редагують: Рекрутер');
    assert.equal(u.api.kbSecSummary('Адаптація'), 'бачать: усі · редагують: HR');
    u.run(`me = { login:'admin', role:'Адмін' };`);
    assert.equal(u.api.kbCanCreateIn('Адаптація'), true);
    assert.equal(u.api.kbCanManageSections(), true);
    u.run(`me = { login:'hr', role:'Співробітник', hrAccess:true };`);
    u.api.kbSetData(Object.assign({}, META, { canManageSections: true }));
    assert.equal(u.api.kbCanManageSections(), true);
  });

  it('kbFormCats disables HR options the user cannot create in, except the edited article section', () => {
    const u = createUiSandbox();
    u.setElement('iCtGen');
    const opts = ['Рекрутинг', 'Адаптація', 'HR-процеси', 'Робота в HRM'].map((v) => ({ value: v, textContent: v, disabled: false }));
    const hr = u.setElement('iCtHr');
    hr.querySelectorAll = (sel) => (sel === 'option' ? opts : []);
    u.run(`me = { login:'rec', role:'Співробітник', hrAccess:false, recruiterAccess:true };`);
    u.api.kbSetData(META);
    u.api.kbFormCats();
    assert.equal(hr.disabled, false);
    assert.deepEqual(opts.map((o) => o.disabled), [false, true, true, true]);
    u.api.kbFormCats({ category: 'Адаптація', isHrSection: true, canEdit: true });
    assert.deepEqual(opts.map((o) => o.disabled), [false, false, true, true]);
  });

  it('demo mock returns sections and stores section access', async () => {
    const u = createUiSandbox();
    u.run(`DEMO.me = { login:'admin', role:'Адмін' };`);
    u.api.setTimeout = (fn) => { fn(); return 0; }; // the sandbox stubs timers; run the mock synchronously
    const demo = (fn, args) => new Promise((res) => u.api._demoAPI(fn, args, (r) => res(plain(r))));
    assert.equal((await demo('saveKbSectionAccess', ['Адаптація', { viewRoles: ['HR'], editRoles: [] }, 'admin'])).ok, true);
    const got = await demo('getInfoRecords', ['', 'admin']);
    assert.equal(got.canManageSections, true);
    assert.deepEqual(got.sections.find((s) => s.name === 'Адаптація').viewRoles, ['HR']);
  });

  it('hrmDeptOptions includes Виробництво and merges user departments', () => {
    const u = createUiSandbox();
    u.run(`hrm.data = { users: [{ login:'u1', name:'Юзер', dept:'Окремий відділ', active:true }] };`);
    const opts = plain(u.api.hrmDeptOptions());
    assert.ok(opts.includes('Виробництво'), 'Виробництво must be in HRM department options');
    assert.ok(opts.includes('Окремий відділ'), 'active user department must be merged');
  });

  it('demo mock supports uploadInfoFile, getInfoFiles, deleteInfoFile and cleans up on record delete', async () => {
    const u = createUiSandbox();
    u.run(`DEMO.me = { login:'admin', role:'Адмін' }; DEMO.infoFiles = [];`);
    u.api.setTimeout = (fn) => { fn(); return 0; };
    const demo = (fn, args) => new Promise((res) => u.api._demoAPI(fn, args, (r) => res(plain(r))));
    const saved = await demo('saveInfoRecord', [{ heading: 'Регламент', content: 'Текст', dept: 'Відділ кадрів', category: 'Документи' }, 'admin']);
    assert.equal(saved.ok, true);
    const up1 = await demo('uploadInfoFile', [saved.id, 'rules.pdf', 'JVBERi0=', 'application/pdf', 'admin']);
    const up2 = await demo('uploadInfoFile', [saved.id, 'form.docx', 'UEsDBAo=', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'admin']);
    assert.equal(up1.ok, true);
    assert.equal(up2.ok, true);
    assert.notEqual(up1.id, up2.id);
    assert.equal((await demo('getInfoFiles', [saved.id, 'admin'])).files.length, 2);
    assert.equal((await demo('deleteInfoFile', [up1.id, 'admin'])).ok, true);
    assert.deepEqual((await demo('getInfoFiles', [saved.id, 'admin'])).files.map((f) => f.name), ['form.docx']);
    assert.equal((await demo('deleteInfoRecord', [saved.id, 'admin'])).ok, true);
    assert.equal((await demo('getInfoFiles', [saved.id, 'admin'])).files.length, 0);
  });

  it('onInfoFileSel queues valid multi-files up to 20MB, skips >20MB, and removeSelectedInfoFile drops one', () => {
    const u = createUiSandbox();
    const toasts = [];
    u.sandbox.__toasts = toasts;
    u.run(`toast = function(m, t){ __toasts.push({ m, t }); };`);
    const inp = u.setElement('infoFileIn');
    u.setElement('infoFilesSelectedList');
    const upB = u.setElement('infoFileUpB');
    const hint = u.setElement('infoFileCreateHint');
    const f1 = { name: 'a.pdf', size: 19 * 1024 * 1024, type: 'application/pdf' };
    const f2 = { name: 'big.zip', size: 21 * 1024 * 1024, type: 'application/zip' };
    const f3 = { name: 'b.docx', size: 2048, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    inp.files = [f1, f2, f3];
    u.api.onInfoFileSel();
    assert.equal(u.run('selectedInfoFiles.length'), 2);
    assert.equal(toasts.length, 1);
    assert.match(toasts[0].m, /20 МБ/);
    assert.equal(hint.style.display, '');
    assert.equal(upB.style.display, 'none');
    u.api.removeSelectedInfoFile(f1);
    assert.equal(u.run('selectedInfoFiles.length'), 1);
    assert.equal(u.run('selectedInfoFiles[0].name'), 'b.docx');
  });

  it('hrmRequestDepts: _argsToParams, _demoAPI, and restricted HRM nav for allowed dept staff', async () => {
    const u = createUiSandbox();
    assert.deepEqual(plain(u.api._argsToParams('getHrmRequestDepts', ['admin'])), { caller: 'admin' });
    assert.deepEqual(plain(u.api._argsToParams('saveHrmRequestDepts', [['Sales'], 'admin'])), { depts: ['Sales'], caller: 'admin' });

    u.run(`me = { login:'adm_staff', name:'Олена', role:'Співробітник', dept:'Адміністративно-господарський', hrmRequestAccess:true }; hrm.data = null;`);
    assert.equal(u.api.hrmCanCreateRequest(), true);
    assert.equal(u.api.hrmTabVisible('hrreq'), true);
    ['hrdash', 'hrvac', 'hrfunnel', 'hrcand', 'hronb'].forEach((t) => assert.equal(u.api.hrmTabVisible(t), false, t));

    u.api.setTimeout = (fn) => { fn(); return 0; };
    const demo = (fn, args) => new Promise((res) => u.api._demoAPI(fn, args, (r) => res(plain(r))));
    assert.deepEqual((await demo('getHrmRequestDepts', ['demo'])).depts, ['Адміністративно-господарський']);
    assert.deepEqual((await demo('saveHrmRequestDepts', [['Sales'], 'demo'])).depts, ['Sales']);
    assert.equal((await demo('getAppData', ['demo'])).meHrmRequestAccess, false);
  });
});
