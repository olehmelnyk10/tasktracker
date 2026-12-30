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
const NOT_FOUND = 'Не знайдено або немає доступу';

function sandbox() {
  return createSandbox({
    extraGsPaths: [SEED_GS],
    sheets: {
      Users: [
        USERS_HDR,
        ['admin', 'Адмін', 'IT', 'Адмін', 'x', '', '', 'admin@x', '', '', ''],
        ['hr', 'HR Олена', 'HR', 'Співробітник', 'x', '', '', 'hr@x', '', 'TRUE', ''],
        ['rec', 'Рекрутер Ігор', 'HR', 'Співробітник', 'x', '', '', 'rec@x', '', '', 'TRUE'],
        ['rec2', 'Рекрутер Два', 'HR', 'Співробітник', 'x', '', '', 'rec2@x', '', '', 'TRUE'],
        ['mgr', 'Керівник Продажів', 'Sales', 'Керівник', 'x', '', '', 'mgr@x', '', '', ''],
        ['mgr2', 'Керівник ІТ', 'IT', 'Керівник', 'x', '', '', 'mgr2@x', '', '', ''],
        ['mgr3', 'Керівник Продажів 2', 'Sales', 'Керівник', 'x', '', '', 'mgr3@x', '', '', ''],
        ['dir', 'Директор', 'Керівництво', 'Дирекція', 'x', '', '', 'dir@x', '', '', ''],
        ['ann', 'Анна', 'Sales', 'Співробітник', 'x', '', '', 'ann@x', '', '', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', 'x', '', '', 'bob@x', '', '', '']
      ],
      Tasks: [TASKS_HDR],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      Settings: [['key', 'value']]
    }
  });
}

// mgr files an expert request, HR approves it with rec as recruiter.
function openVacancy(t, opts) {
  const o = Object.assign({ type: 'expert', slots: 1, position: 'Бухгалтер', author: 'mgr' }, opts || {});
  const req = t.api.saveHrRequest({ type: o.type, position: o.position, slots: o.slots, city: 'Київ' }, o.author);
  assert.equal(req.ok, true, JSON.stringify(req));
  const ap = t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec' }, 'hr');
  assert.equal(ap.ok, true, JSON.stringify(ap));
  return { req, vacancyId: ap.vacancyId };
}

function addCandidate(t, vacancyId, phone, name) {
  const res = t.api.saveHrCandidate({ fullName: name || 'Петро Іваненко', phone: phone || '+38 (067) 111-22-33',
    email: (phone || '0671112233').replace(/\D/g, '') + '@example.com', vacancyId }, 'rec');
  assert.equal(res.ok, true, JSON.stringify(res));
  return res;
}

function toOfferAccepted(t, appId, date) {
  for (const st of ['screening', 'interview', 'offer']) {
    const r = t.api.moveCandidateStage(appId, st, {}, 'rec');
    assert.equal(r.ok, true, st + ': ' + JSON.stringify(r));
  }
  return t.api.moveCandidateStage(appId, 'offer_accepted', { plannedStartDate: date || '2026-01-10' }, 'rec');
}

describe('HRM requests and vacancies', () => {
  it('numbers requests per type with Cyrillic prefixes; drafts stay private to the author', () => {
    const t = sandbox();
    const a = t.api.saveHrRequest({ type: 'expert', position: 'Юрист', slots: 1 }, 'mgr');
    const b = t.api.saveHrRequest({ type: 'mass', position: 'Кухар', slots: 5 }, 'mgr');
    const d = t.api.saveHrRequest({ type: 'expert', position: 'Аналітик', draft: true }, 'mgr');
    assert.equal(a.number, 'HR-Е-001');
    assert.equal(b.number, 'HR-М-001');
    assert.equal(a.status, 'Нова');
    assert.equal(d.status, 'Чернетка');
    assert.equal(d.number, 'HR-Е-002');
    assert.equal(t.api.getHrmRequest(d.id, 'hr').err, NOT_FOUND, 'HR does not see foreign drafts');
    assert.equal(t.api.getHrmRequest(d.id, 'mgr').ok, true);
    assert.equal(t.api.saveHrRequest({ type: 'other', position: 'X' }, 'mgr').ok, false);
  });

  it('return with comment, author resubmits, approve opens a vacancy visible to the recruiter', () => {
    const t = sandbox();
    const req = t.api.saveHrRequest({ type: 'expert', position: 'Бухгалтер', slots: 2 }, 'mgr');
    assert.equal(t.api.reviewHrRequest(req.id, 'return', {}, 'hr').ok, false, 'comment is required');
    assert.equal(t.api.reviewHrRequest(req.id, 'return', { returnComment: 'Вкажіть ЗП' }, 'rec').ok, false, 'recruiter is not HR');
    const ret = t.api.reviewHrRequest(req.id, 'return', { returnComment: 'Вкажіть ЗП' }, 'hr');
    assert.equal(ret.status, 'На уточненні');
    assert.equal(t.api.getHrmRequest(req.id, 'mgr').request.returnComment, 'Вкажіть ЗП');
    assert.equal(t.api.saveHrRequest({ id: req.id, salaryRange: '30-35k' }, 'mgr').status, 'Нова');

    const ap = t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec' }, 'hr');
    assert.equal(ap.ok, true);
    assert.equal(t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec' }, 'hr').ok, false, 'no second vacancy');
    const boot = t.api.getHrmBootstrap('', 'rec');
    assert.equal(boot.vacancies.length, 1);
    assert.equal(boot.vacancies[0].recruiterLogin, 'rec');
    assert.equal(boot.vacancies[0].slotsTotal, 2);
    assert.equal(boot.vacancies[0].status, 'Відкрита');
    assert.equal(t.api.getHrmBootstrap('', 'rec2').vacancies.length, 0, 'other recruiter sees nothing');
    assert.ok(t.calls.mail.some(m => m[0].to === 'rec@x'), 'recruiter notified');
  });

  it('approve requires a recruiter-flagged user', () => {
    const t = sandbox();
    const req = t.api.saveHrRequest({ type: 'expert', position: 'Юрист' }, 'mgr');
    assert.equal(t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'ann' }, 'hr').ok, false);
  });

  it('updateHrVacancy: HR reassigns recruiter, stages and kbLinks are stored as JSON', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const stages = j(t.api.getHrmVacancy(vacancyId, 'hr').vacancy.stages);
    assert.deepEqual(stages.map(s => s.key), ['new', 'screening', 'interview', 'test', 'offer', 'offer_accepted', 'hired']);
    const res = t.api.updateHrVacancy(vacancyId, { recruiterLogin: 'rec2', interviewers: ['mgr'], kbLinks: ['KB1'] }, 'hr');
    assert.equal(res.ok, true, JSON.stringify(res));
    const v = t.api.getHrmVacancy(vacancyId, 'rec2').vacancy;
    assert.equal(v.recruiterLogin, 'rec2');
    assert.equal(j(v.kbLinks)[0].recordId, 'KB1');
    assert.equal(t.api.getHrmVacancy(vacancyId, 'rec').err, NOT_FOUND);
    assert.equal(t.api.updateHrVacancy(vacancyId, { status: 'На паузі' }, 'mgr').ok, false, 'manager cannot edit');
    assert.equal(t.api.updateHrVacancy(vacancyId, { status: 'На паузі' }, 'rec2').ok, true);
  });
});

describe('HRM candidates and funnel', () => {
  it('duplicate check does not leak foreign candidates', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    addCandidate(t, vacancyId);
    const own = t.api.checkCandidateDuplicate('0671112233', '', 'rec');
    assert.equal(own.duplicate, true);
    assert.equal(own.matches.length, 1);
    assert.equal(own.matches[0].matchedBy, 'phone');
    const foreign = t.api.checkCandidateDuplicate('+380671112233', '', 'rec2');
    assert.equal(foreign.duplicate, true);
    assert.equal(foreign.matches.length, 0);
    assert.equal(foreign.hiddenMatches, 1);
    assert.equal(t.api.checkCandidateDuplicate('0671112233', '', 'mgr').ok, false, 'manager has no access');
    const dup = t.api.saveHrCandidate({ fullName: 'Інший', email: '0671112233@EXAMPLE.com' }, 'rec2');
    assert.equal(dup.ok, false);
    assert.equal(dup.duplicate, true);
    assert.equal(dup.matches.length, 0);
    assert.equal(t.api.saveHrCandidate({ fullName: 'Інший', email: '0671112233@example.com', allowDuplicate: true }, 'rec2').ok, true);
  });

  it('optional "test" stage can be skipped, required stages cannot; history is recorded', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const { applicationId } = addCandidate(t, vacancyId);
    assert.equal(t.api.moveCandidateStage(applicationId, 'interview', {}, 'rec').ok, false, 'screening is required');
    assert.equal(t.api.moveCandidateStage(applicationId, 'screening', {}, 'rec').ok, true);
    assert.equal(t.api.moveCandidateStage(applicationId, 'interview', {}, 'rec').ok, true);
    const r = t.api.moveCandidateStage(applicationId, 'offer', { salaryExpectation: '40000' }, 'rec');
    assert.equal(r.ok, true, 'test skipped');
    assert.equal(r.prevStage, 'interview');
    assert.equal(t.api.moveCandidateStage(applicationId, 'hired', {}, 'rec').ok, false, 'hired only via confirmCandidateStart');
    assert.equal(t.api.moveCandidateStage(applicationId, 'offer_accepted', {}, 'rec').ok, false, 'planned date required');
    assert.equal(t.api.moveCandidateStage(applicationId, 'screening', {}, 'mgr').ok, false, 'manager cannot move');
    const app = t.rows('HR_CandidateVacancies')[1];
    assert.equal(app[4], 'interview');
    assert.equal(app[6], 'rec');
    assert.ok(t.rows('HR_AuditLog').filter(r => r[5] === 'stage').length >= 3);
  });

  it('accepted offer creates exactly one onboarding; re-save and date change do not duplicate tasks', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const { applicationId } = addCandidate(t, vacancyId);
    const r1 = toOfferAccepted(t, applicationId, '2026-03-02');
    assert.equal(r1.ok, true, JSON.stringify(r1));
    const taskCount = t.rows('HR_OnboardingTasks').length;
    assert.ok(taskCount > 0);
    const r2 = t.api.moveCandidateStage(applicationId, 'offer_accepted', { plannedStartDate: '2026-03-09', mentorLogin: 'ann' }, 'rec');
    assert.equal(r2.ok, true, JSON.stringify(r2));
    assert.equal(r2.onboardingId, r1.onboardingId);
    assert.equal(t.rows('HR_Onboarding').length, 2, 'header + one card');
    assert.equal(t.rows('HR_OnboardingTasks').length, taskCount, 'no duplicate tasks');
    const onb = t.api.getHrmOnboarding(r1.onboardingId, 'hr');
    assert.equal(onb.onboarding.status, 'Очікує виходу');
    assert.equal(onb.onboarding.plannedStartDate, '2026-03-09');
    assert.equal(onb.onboarding.managerLogin, 'mgr');
    const day1 = onb.tasks.find(tk => tk.block === 'day1');
    assert.equal(day1.deadline, '2026-03-09', 'deadlines shifted');
    assert.ok(onb.tasks.filter(tk => tk.assigneeRole === 'Наставник').every(tk => tk.assigneeLogin === 'ann'));
    assert.equal(t.api.getHrmOnboarding(r1.onboardingId, 'ann').ok, true, 'mentor sees the card');
  });

  it('mass funnel uses start_agreed as trigger', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t, { type: 'mass', position: 'Кухар' });
    const { applicationId } = addCandidate(t, vacancyId);
    t.api.moveCandidateStage(applicationId, 'contact', {}, 'rec');
    t.api.moveCandidateStage(applicationId, 'interview', {}, 'rec');
    const r = t.api.moveCandidateStage(applicationId, 'start_agreed', { plannedStartDate: '2026-02-01' }, 'rec');
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(r.onboardingId);
  });

  it('feedback: interviewer manager scores, recruiter is notified', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const { applicationId } = addCandidate(t, vacancyId);
    t.api.moveCandidateStage(applicationId, 'screening', { interviewers: ['mgr2'] }, 'rec');
    assert.ok(t.calls.mail.some(m => m[0].to === 'mgr2@x'), 'feedback request sent');
    assert.equal(t.api.saveInterviewFeedback(applicationId, { managerScore: 7 }, 'mgr2').ok, false);
    assert.equal(t.api.saveInterviewFeedback(applicationId, { managerScore: 4, managerFeedback: 'ок' }, 'mgr2').ok, true);
    assert.equal(t.api.saveInterviewFeedback(applicationId, { managerScore: 4 }, 'bob').ok, false);
    const cand = t.api.getHrmVacancy(vacancyId, 'mgr2');
    assert.equal(cand.ok, true, 'interviewer sees the vacancy');
    assert.equal(cand.candidates[0].phone, undefined, 'contacts masked');
  });

  it('closeCandidateSelection validates reason and cancels pending onboarding', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const { applicationId } = addCandidate(t, vacancyId);
    const off = toOfferAccepted(t, applicationId, '2026-03-02');
    assert.equal(t.api.closeCandidateSelection(applicationId, 'bad', '', 'rec').ok, false);
    const reason = j(t.api.getHrmBootstrap('', 'rec').constants.closeReasons)[0];
    assert.equal(t.api.closeCandidateSelection(applicationId, reason, 'передумав', 'rec').ok, true);
    assert.equal(t.api.getHrmOnboarding(off.onboardingId, 'hr').onboarding.status, 'Скасовано');
  });

  it('uploadHrResume stores the file, masks the link for managers', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const { id, applicationId } = addCandidate(t, vacancyId);
    for (const st of ['screening', 'interview']) t.api.moveCandidateStage(applicationId, st, {}, 'rec');
    assert.equal(t.api.uploadHrResume(id, 'cv.exe', 'AAAA', 'application/x-msdownload', 'rec').ok, false);
    const up = t.api.uploadHrResume(id, 'cv.pdf', Buffer.from('pdf').toString('base64'), 'application/pdf', 'rec');
    assert.equal(up.ok, true, JSON.stringify(up));
    assert.ok(t.api.getHrmCandidate(id, 'rec').candidate.resumeUrl);
    const m = t.api.getHrmCandidate(id, 'mgr');
    assert.equal(m.ok, true);
    assert.equal(m.candidate.resumeUrl, undefined);
    assert.equal(m.candidate.masked, true);
  });
});

describe('HRM onboarding and hire', () => {
  it('confirm start: 2-slot vacancy goes 1/2, then closes with "Закрита наймом"', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t, { slots: 2 });
    const a1 = addCandidate(t, vacancyId, '0671111111', 'Перший');
    const a2 = addCandidate(t, vacancyId, '0672222222', 'Другий');
    assert.equal(t.api.confirmCandidateStart(a1.applicationId, '', false, 'hr').ok, false, 'needs onboarding first');
    toOfferAccepted(t, a1.applicationId, '2026-01-10');
    toOfferAccepted(t, a2.applicationId, '2026-01-12');

    const byRec = t.api.confirmCandidateStart(a1.applicationId, '2026-01-10', false, 'rec');
    assert.equal(byRec.ok, false, 'only HR confirms the actual start');
    assert.match(byRec.err, /HR/);
    const c1 = t.api.confirmCandidateStart(a1.applicationId, '2026-01-10', false, 'hr');
    assert.equal(c1.ok, true, JSON.stringify(c1));
    assert.equal(c1.slotsFilled, 1);
    assert.equal(c1.vacancyStatus, 'Відкрита');
    assert.equal(t.api.getHrmOnboarding(c1.onboardingId, 'rec').onboarding.status, 'На адаптації');
    assert.equal(t.api.confirmCandidateStart(c1.onboardingId, '', false, 'hr').ok, false, 'not twice');

    const c2 = t.api.confirmCandidateStart(a2.applicationId, '2026-01-12', true, 'hr');
    assert.equal(c2.ok, true, JSON.stringify(c2));
    assert.equal(c2.slotsFilled, 2);
    assert.equal(c2.vacancyStatus, 'Закрита наймом');
    assert.ok(c2.employeeId, 'employee card created by HR: ' + JSON.stringify(c2));
    assert.ok(t.rows('Employees').some(r => r.includes('Другий')));
    const app = t.api.getHrmCandidate(a2.id, 'hr').applications[0];
    assert.equal(app.stage, 'hired');
    assert.equal(app.selectionStatus, 'Найнято');
  });

  it('recruiter cannot confirm the actual start; the onboarding card keeps waiting', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    const off = toOfferAccepted(t, a.applicationId);
    const c = t.api.confirmCandidateStart(a.applicationId, '2026-01-10', true, 'rec');
    assert.equal(c.ok, false);
    assert.match(c.err, /HR/);
    assert.equal(t.api.getHrmOnboarding(off.onboardingId, 'hr').onboarding.status, 'Очікує виходу');
  });

  it('cancelPreboarding: card cancelled, open tasks closed, vacancy slot stays open', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    const off = toOfferAccepted(t, a.applicationId, '2026-03-02');
    assert.equal(t.api.cancelPreboarding(off.onboardingId, '', 'rec').ok, false, 'reason required');
    assert.equal(t.api.cancelPreboarding(off.onboardingId, 'не вийшов', 'mgr').ok, false, 'manager cannot');
    const r = t.api.cancelPreboarding(off.onboardingId, 'не вийшов', 'rec');
    assert.equal(r.ok, true, JSON.stringify(r));
    const onb = t.api.getHrmOnboarding(off.onboardingId, 'hr');
    assert.equal(onb.onboarding.status, 'Скасовано');
    assert.equal(onb.onboarding.cancelReason, 'не вийшов');
    assert.ok(onb.tasks.every(tk => tk.status === 'Скасовано'));
    const v = t.api.getHrmVacancy(vacancyId, 'hr').vacancy;
    assert.equal(v.status, 'Відкрита');
    assert.equal(Number(v.slotsFilled), 0);
    // A new accepted offer for the same application is not possible (selection closed), but a new candidate can be hired.
    const b = addCandidate(t, vacancyId, '0673333333', 'Новий');
    assert.equal(toOfferAccepted(t, b.applicationId, '2026-03-10').ok, true);
  });

  it('tasks: toggle by assignee, custom task, completeOnboarding warns then force', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    const off = toOfferAccepted(t, a.applicationId, '2026-01-10');
    t.api.confirmCandidateStart(off.onboardingId, '2026-01-10', false, 'hr');

    const tasks = t.api.getHrmOnboarding(off.onboardingId, 'hr').tasks;
    const mgrTask = tasks.find(tk => tk.assigneeLogin === 'mgr');
    assert.ok(mgrTask, 'manager has tasks');
    assert.equal(t.api.toggleOnboardingTask(mgrTask.id, true, 'bob').ok, false);
    assert.equal(t.api.toggleOnboardingTask(mgrTask.id, true, 'mgr').ok, true);

    const add = t.api.saveOnboardingTask({ onboardingId: off.onboardingId, block: 'week1', title: 'Доступ до 1С',
      assigneeRole: 'HR', deadline: '2026-01-15', required: true }, 'hr');
    assert.equal(add.ok, true, JSON.stringify(add));

    const warn = t.api.completeOnboarding(off.onboardingId, 'Пройшов', false, 'mgr');
    assert.equal(warn.ok, false);
    assert.equal(warn.warning, true);
    assert.ok(warn.openTasks.length > 0);
    assert.ok(warn.openTasks.some(tk => tk.title === 'Доступ до 1С'));
    assert.equal(t.api.completeOnboarding(off.onboardingId, 'Пройшов', true, 'mgr2').ok, false, 'other manager denied');
    const done = t.api.completeOnboarding(off.onboardingId, 'Пройшов', true, 'mgr');
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.status, 'Завершено');
    assert.ok(done.forcedOpenTasks > 0);
  });

  it('checklist templates: CRUD, default is protected, used template is deactivated', () => {
    const t = sandbox();
    assert.equal(t.api.saveChecklistTemplate({ name: 'X', items: [{ block: 'day1', title: 'a', assigneeRole: 'HR' }] }, 'rec').ok, false);
    assert.equal(t.api.saveChecklistTemplate({ name: 'X', items: [{ block: 'zzz', title: 'a', assigneeRole: 'HR' }] }, 'hr').ok, false);
    const s = t.api.saveChecklistTemplate({ name: 'Бухгалтер', position: 'Бухгалтер',
      items: [{ block: 'day1', title: 'Робоче місце', assigneeRole: 'Керівник' }, { block: 'week1', title: 'Інструктаж', assigneeRole: 'HR', required: false }] }, 'hr');
    assert.equal(s.ok, true, JSON.stringify(s));
    assert.equal(t.api.deleteChecklistTemplate('CLT-DEFAULT', 'hr').ok, false);
    assert.equal(t.api.saveChecklistTemplate({ id: 'CLT-DEFAULT', active: false }, 'hr').ok, false);

    // Template chosen by position: the new onboarding gets 2 tasks.
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    const off = toOfferAccepted(t, a.applicationId, '2026-03-02');
    assert.equal(t.api.getHrmOnboarding(off.onboardingId, 'hr').tasks.length, 2);
    const del = t.api.deleteChecklistTemplate(s.id, 'hr');
    assert.equal(del.deactivated, true);
    const s2 = t.api.saveChecklistTemplate({ name: 'Тимчасовий', items: [{ block: 'day1', title: 'x', assigneeRole: 'HR' }] }, 'hr');
    assert.equal(t.api.deleteChecklistTemplate(s2.id, 'hr').deleted, true);
  });
});

describe('HRM RBAC, search and dashboard', () => {
  function world() {
    const t = sandbox();
    const { vacancyId, req } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    t.api.moveCandidateStage(a.applicationId, 'screening', { salaryExpectation: '50000' }, 'rec');
    // Handed over to the customer for evaluation.
    t.api.moveCandidateStage(a.applicationId, 'interview', {}, 'rec');
    return { t, vacancyId, req, a };
  }

  it('customer (request author) sees masked data; other dept manager gets nothing', () => {
    const { t, vacancyId, req, a } = world();
    const boot = t.api.getHrmBootstrap('', 'mgr');
    assert.equal(boot.vacancies.length, 1);
    assert.equal(boot.candidates.length, 1);
    assert.equal(boot.candidates[0].phone, undefined);
    assert.equal(boot.candidates[0].email, undefined);
    assert.equal(boot.applications[0].salaryExpectation, undefined);
    assert.equal(boot.applications[0].accessLevel, 'mgr');

    const other = t.api.getHrmBootstrap('', 'mgr2');
    assert.equal(other.requests.length + other.vacancies.length + other.candidates.length + other.applications.length, 0);
    assert.equal(t.api.getHrmVacancy(vacancyId, 'mgr2').err, NOT_FOUND);
    assert.equal(t.api.getHrmRequest(req.id, 'mgr2').err, NOT_FOUND);
    assert.equal(t.api.getHrmCandidate(a.id, 'mgr2').err, NOT_FOUND);
    assert.equal(t.api.getHrmCandidate('nope', 'mgr2').err, NOT_FOUND, 'same message for missing ids');
    const s = t.api.searchHrm('Петро', 'mgr2');
    assert.equal(s.candidates.length + s.vacancies.length + s.requests.length, 0);
    const d = t.api.getHrDashboard({}, 'mgr2');
    assert.equal(d.kpi.openVacancies, 0);

    const full = t.api.getHrmCandidate(a.id, 'rec');
    assert.equal(full.candidate.phone, '+38 (067) 111-22-33');
    assert.equal(full.applications[0].salaryExpectation, '50000');
    assert.ok(full.history.length > 0);
  });

  it('same-dept manager without a role sees the vacancy but none of its candidates', () => {
    const { t, vacancyId, req, a } = world();
    const boot = t.api.getHrmBootstrap('', 'mgr3');
    assert.equal(boot.requests.length, 1, 'request of own dept stays visible');
    assert.equal(boot.vacancies.length, 1, 'vacancy card stays visible');
    assert.equal(boot.vacancies[0].accessLevel, 'mgr');
    assert.equal(boot.vacancies[0].candidatesAccess, 'none');
    assert.equal(boot.applications.length, 0, 'funnel is empty');
    assert.equal(boot.candidates.length, 0);

    const vac = t.api.getHrmVacancy(vacancyId, 'mgr3');
    assert.equal(vac.ok, true);
    assert.equal(vac.vacancy.candidatesAccess, 'none');
    assert.equal(vac.applications.length + vac.candidates.length, 0);
    assert.equal(t.api.getHrmRequest(req.id, 'mgr3').ok, true);
    assert.equal(t.api.getHrmCandidate(a.id, 'mgr3').err, NOT_FOUND, 'direct #hrm-cand link is refused');
    assert.equal(t.api.searchHrm('Петро', 'mgr3').candidates.length, 0);
    assert.equal(t.api.searchHrm('Бухгалтер', 'mgr3').vacancies.length, 1);
    const fb = t.api.saveInterviewFeedback(a.applicationId, { managerScore: 4 }, 'mgr3');
    assert.equal(fb.ok, false, 'no feedback without being customer / interviewer');

    // Onboarding of the customer's hire is not visible either; vacancy KPI is.
    toOfferAccepted(t, a.applicationId, '2026-01-10');
    const d = t.api.getHrDashboard({ month: '2026-01' }, 'mgr3');
    assert.equal(d.kpi.openVacancies, 1);
    assert.equal(d.kpi.awaitingStart, 0);
    assert.equal(t.api.getHrDashboard({ month: '2026-01' }, 'mgr').kpi.awaitingStart, 1, 'customer sees it');
  });

  it('interviewer of one candidate sees only that candidate; vacancy interviewer and customer see handed-over ones', () => {
    const { t, vacancyId, a } = world();
    const b = addCandidate(t, vacancyId, '0675556677', 'Ольга Шевчук');
    t.api.moveCandidateStage(b.applicationId, 'screening', { interviewers: ['mgr3'] }, 'rec');

    const boot = t.api.getHrmBootstrap('', 'mgr3');
    assert.deepEqual(j(boot.applications.map(x => x.id)), [b.applicationId]);
    assert.deepEqual(j(boot.candidates.map(x => x.id)), [b.id]);
    assert.equal(boot.candidates[0].phone, undefined, 'still masked');
    assert.equal(boot.vacancies[0].candidatesAccess, 'own');
    assert.equal(t.api.getHrmCandidate(b.id, 'mgr3').ok, true);
    assert.equal(t.api.getHrmCandidate(a.id, 'mgr3').err, NOT_FOUND);
    assert.equal(t.api.getHrmVacancy(vacancyId, 'mgr3').applications.length, 1);
    assert.equal(t.api.searchHrm('Петро', 'mgr3').candidates.length, 0);
    assert.equal(t.api.searchHrm('Ольга', 'mgr3').candidates.length, 1);
    assert.equal(t.api.saveInterviewFeedback(b.applicationId, { managerScore: 4 }, 'mgr3').ok, true);
    assert.equal(t.api.saveInterviewFeedback(a.applicationId, { managerScore: 4 }, 'mgr3').ok, false);

    const cust = t.api.getHrmBootstrap('', 'mgr');
    assert.deepEqual(j(cust.applications.map(x => x.id)), [a.applicationId], 'customer sees only candidates handed over at the interview stage');
    assert.equal(cust.vacancies[0].candidatesAccess, 'handed');
    assert.equal(t.api.getHrmCandidate(b.id, 'mgr').err, NOT_FOUND);
    assert.equal(t.api.saveInterviewFeedback(b.applicationId, { managerScore: 5 }, 'mgr').ok, false);
    t.api.moveCandidateStage(b.applicationId, 'interview', {}, 'rec');
    assert.equal(t.api.getHrmBootstrap('', 'mgr').applications.length, 2, 'visible once handed over');
    assert.equal(t.api.saveInterviewFeedback(a.applicationId, { managerScore: 5 }, 'mgr').ok, true);

    const dir = t.api.getHrmBootstrap('', 'dir');
    assert.equal(dir.applications.length, 2, 'Дирекція sees all candidates');
    assert.ok(dir.candidates.every(c => c.phone === undefined), 'masked for Дирекція');
    assert.equal(t.api.getHrmCandidate(a.id, 'dir').ok, true);

    assert.equal(t.api.updateHrVacancy(vacancyId, { interviewers: ['mgr3'] }, 'hr').ok, true);
    const vi = t.api.getHrmBootstrap('', 'mgr3');
    assert.equal(vi.applications.length, 2, 'vacancy interviewer sees all candidates');
    assert.equal(vi.vacancies[0].candidatesAccess, 'handed');
    assert.equal(t.api.saveInterviewFeedback(a.applicationId, { managerScore: 3 }, 'mgr3').ok, true);
  });

  it('plain employee cannot create a hiring request and sees nothing (spec: a manager creates it)', () => {
    const { t } = world();
    const res = t.api.saveHrRequest({ type: 'mass', position: 'Офіціант' }, 'ann');
    assert.equal(res.ok, false);
    assert.match(res.err, /лише керівники та HR/);
    const draft = t.api.saveHrRequest({ type: 'mass', position: 'Офіціант', draft: true }, 'ann');
    assert.equal(draft.ok, false, 'drafts are refused too');
    const boot = t.api.getHrmBootstrap('', 'ann');
    assert.equal(boot.requests.length, 0);
    assert.equal(boot.vacancies.length, 0);
    assert.equal(boot.candidates.length, 0);
    assert.equal(t.api.saveHrRequest({ type: 'mass', position: 'Офіціант' }, 'rec').ok, true, 'recruiter may create');
    assert.equal(t.api.saveHrRequest({ type: 'mass', position: 'Офіціант' }, 'dir').ok, true, 'Дирекція may create');
  });

  it('getAppData meHasSelection: customer / vacancy or candidate interviewer of an active selection', () => {
    const { t, vacancyId, a } = world();
    const flag = who => t.api.getAppData(who).meHasSelection;
    assert.equal(flag('ann'), false);
    t.api.updateHrVacancy(vacancyId, { interviewers: ['ann'] }, 'hr');
    assert.equal(flag('ann'), true, 'vacancy interviewer');
    t.api.updateHrVacancy(vacancyId, { interviewers: [] }, 'hr');
    assert.equal(flag('ann'), false);
    t.api.moveCandidateStage(a.applicationId, 'interview', { interviewers: ['ann'] }, 'rec');
    assert.equal(flag('ann'), true, 'interviewer of one candidate');
    t.api.updateHrVacancy(vacancyId, { status: 'Скасована' }, 'hr');
    assert.equal(flag('ann'), false, 'inactive vacancy does not count');
  });

  it('Дирекція sees all non-draft requests, vacancies, masked candidates, onboarding and dashboard across depts', () => {
    const { t, a } = world();
    t.api.saveHrRequest({ type: 'expert', position: 'Чернетка чужа', draft: true }, 'mgr2');
    const itVac = openVacancy(t, { author: 'mgr2', position: 'Сисадмін' });
    const off = toOfferAccepted(t, a.applicationId, '2026-01-10');

    const boot = t.api.getHrmBootstrap('', 'dir');
    assert.equal(boot.requests.length, 2, 'sees Sales + IT submitted requests, not mgr2 draft');
    assert.equal(boot.vacancies.length, 2, 'sees vacancies across all depts');
    assert.equal(boot.candidates.length, 1);
    assert.equal(boot.candidates[0].phone, undefined, 'private candidate contacts stay masked for Дирекція without hrAccess');
    assert.equal(boot.onboarding.length, 1, 'sees onboarding across all depts');
    assert.equal(boot.vacancies.find(v => v.id === itVac.vacancyId).accessLevel, 'mgr');
    assert.equal(t.api.getHrDashboard({ month: '2026-01' }, 'dir').kpi.openVacancies, 2);
    // Read-only across depts: cannot complete or toggle tasks where not manager/mentor/assignee
    assert.equal(t.api.completeOnboarding(off.onboardingId, 'ok', true, 'dir').ok, false);
  });

  it('search: Latin prefix finds Cyrillic number, phone search only at full level', () => {
    const { t } = world();
    assert.equal(t.api.searchHrm('HR-E-001', 'hr').requests.length, 1);
    assert.equal(t.api.searchHrm('hr-e-1', 'hr').vacancies.length, 1);
    assert.equal(t.api.searchHrm('HR-Е-001', 'rec').vacancies.length, 1);
    assert.equal(t.api.searchHrm('0671112233', 'rec').candidates.length, 1);
    assert.equal(t.api.searchHrm('0671112233', 'mgr').candidates.length, 0, 'no phone search for managers');
    assert.equal(t.api.searchHrm('Петро', 'mgr').candidates.length, 1, 'name search ok');
  });

  it('dashboard KPIs equal drill-down lengths and respect filters', () => {
    const { t, a } = world();
    t.api.moveCandidateStage(a.applicationId, 'interview', {}, 'rec');
    t.api.moveCandidateStage(a.applicationId, 'offer_accepted', {}, 'rec'); // blocked: offer not skippable
    t.api.moveCandidateStage(a.applicationId, 'offer', {}, 'rec');
    const off = t.api.moveCandidateStage(a.applicationId, 'offer_accepted', { plannedStartDate: '2026-01-10' }, 'rec');
    t.api.confirmCandidateStart(off.onboardingId, '2026-01-10', false, 'hr');
    const d = t.api.getHrDashboard({ month: '2026-01' }, 'hr');
    assert.equal(d.ok, true);
    for (const k of Object.keys(d.lists)) assert.equal(d.kpi[k], d.lists[k].length, k);
    assert.equal(d.kpi.closedByHire, 1);
    assert.equal(d.kpi.onAdaptation, 1);
    assert.equal(d.kpi.startsInMonth, 1);
    assert.ok(d.kpi.overdueTasks > 0, 'past deadlines are overdue');
    assert.equal(t.api.getHrDashboard({ month: '2026-01', dept: 'IT' }, 'hr').kpi.closedByHire, 0);
    assert.equal(t.api.getHrDashboard({ month: '2026-01', location: 'киів' }, 'hr').kpi.closedByHire, 0);
    assert.equal(t.api.getHrDashboard({ month: '2026-01', location: 'Київ' }, 'hr').kpi.closedByHire, 1);
    assert.equal(t.api.getHrDashboard({ month: '2026-01', recruiter: 'rec2' }, 'hr').kpi.closedByHire, 0);
    assert.equal(t.api.getHrDashboard({ month: '2026-01' }, 'mgr').kpi.onAdaptation, 1);
    const v = d.lists.closedByHire[0], o = d.lists.onAdaptation[0];
    assert.ok(v.id && v.requestId, 'vacancy item links to request');
    assert.equal(o.candidateId, a.id, 'onboarding item links to candidate');
    assert.ok(o.vacancyId && o.candidateVacancyId);
  });

  it('routes are registered in doGet', () => {
    const t = sandbox();
    const fns = ['getHrmRequestDepts', 'saveHrmRequestDepts', 'getHrmBootstrap', 'getHrmRequest', 'getHrmVacancy', 'getHrmCandidate', 'getHrmOnboarding', 'searchHrm',
      'saveHrRequest', 'reviewHrRequest', 'updateHrVacancy', 'checkCandidateDuplicate', 'saveHrCandidate',
      'attachCandidateToVacancy', 'moveCandidateStage', 'saveInterviewFeedback', 'closeCandidateSelection',
      'uploadHrResume', 'confirmCandidateStart', 'cancelPreboarding', 'saveOnboardingTask', 'toggleOnboardingTask',
      'completeOnboarding', 'saveChecklistTemplate', 'deleteChecklistTemplate', 'getHrDashboard'];
    for (const fn of fns) {
      const out = t.api._route(fn, { caller: 'nobody' });
      const body = JSON.parse(out.getContent());
      assert.notEqual(String(body.err || body.error || ''), 'Unknown function: ' + fn, fn);
    }
  });
});

describe('HRM rename, KB, notifications', () => {
  it('renaming a login rewrites HR_* references', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    toOfferAccepted(t, a.applicationId);
    assert.equal(t.api.updateUser('rec', { login: 'igor' }, 'admin').ok, true);
    assert.equal(t.api.getHrmVacancy(vacancyId, 'igor').vacancy.recruiterLogin, 'igor');
    assert.equal(t.api.getHrmCandidate(a.id, 'igor').candidate.createdBy, 'igor');
    for (const name of ['HR_Requests', 'HR_Vacancies', 'HR_Candidates', 'HR_CandidateVacancies', 'HR_Onboarding', 'HR_OnboardingTasks']) {
      assert.ok(!t.rows(name).some(r => r.includes('rec')), name + ' still has old login');
    }
  });

  it('KB: HR sections, statuses and visibility roles', () => {
    const t = sandbox();
    assert.equal(t.api.saveInfoRecord({ dept: 'HR', heading: 'Загальне', category: '📋 Загальне', content: 'x' }, 'hr').ok, false,
      'HR user cannot create outside HR sections');
    const s = t.api.saveInfoRecord({ dept: 'HR', heading: 'Як проводити скринінг', category: 'Рекрутинг', content: '...',
      status: 'Чернетка', tags: 'скринінг, кандидати', visibilityRoles: ['HR', 'Рекрутер'] }, 'hr');
    assert.equal(s.ok, true, JSON.stringify(s));
    assert.equal(t.api.getInfoRecords('', 'rec').records.length, 0, 'draft hidden');
    assert.equal(t.api.getInfoRecords('', 'hr').records[0].status, 'Чернетка');
    assert.equal(t.api.saveInfoRecord({ id: s.id, dept: 'HR', heading: 'Як проводити скринінг', category: 'Рекрутинг',
      content: '...', status: 'Опубліковано' }, 'hr').ok, true);
    const rec = t.api.getInfoRecords('', 'rec').records;
    assert.equal(rec.length, 1);
    assert.deepEqual(j(rec[0].tags), ['скринінг', 'кандидати']);
    assert.equal(rec[0].ownerLogin, 'hr');
    assert.equal(rec[0].isHrSection, true);
    assert.equal(rec[0].canEdit, false);
    assert.equal(t.api.getInfoRecords('', 'ann').records.length, 0, 'not in visibilityRoles');
    assert.equal(t.api.getInfoRecords('', 'admin').records.length, 1);
    assert.equal(t.api.saveInfoRecord({ dept: 'HR', heading: 'x', category: 'Рекрутинг', status: 'Бог' }, 'hr').ok, false);
  });

  it('KB files follow record access: draft/restricted hidden, HR can upload to own HR article', () => {
    const t = sandbox();
    const b64 = Buffer.from('pdf').toString('base64');
    const s = t.api.saveInfoRecord({ dept: 'HR', heading: 'Скринінг', category: 'Рекрутинг', content: '...',
      status: 'Чернетка', visibilityRoles: ['HR', 'Рекрутер'] }, 'hr');
    assert.equal(s.ok, true, JSON.stringify(s));
    const up = t.api.uploadInfoFile(s.id, 'guide.pdf', b64, 'application/pdf', 'hr');
    assert.equal(up.ok, true, 'owner HR uploads: ' + JSON.stringify(up));
    assert.equal(t.api.uploadInfoFile(s.id, 'x.pdf', b64, 'application/pdf', 'rec').ok, false, 'viewer cannot upload');
    assert.equal(t.api.uploadInfoFile('NOPE', 'x.pdf', b64, 'application/pdf', 'admin').ok, false, 'missing record');
    assert.equal(t.api.getInfoFiles(s.id, 'hr').files.length, 1);
    for (const who of ['rec', 'ann', undefined]) {
      const r = t.api.getInfoFiles(s.id, who);
      assert.equal(r.ok, false, String(who));
      assert.equal(r.files.length, 0, String(who));
    }
    assert.equal(t.api.getInfoFiles(s.id, 'rec').err, NOT_FOUND, 'same message as a missing record');
    t.api.saveInfoRecord({ id: s.id, dept: 'HR', heading: 'Скринінг', category: 'Рекрутинг', content: '...', status: 'Опубліковано' }, 'hr');
    assert.equal(t.api.getInfoFiles(s.id, 'rec').files.length, 1, 'published + role -> visible');
    assert.equal(t.api.getInfoFiles(s.id, 'ann').ok, false, 'not in visibilityRoles');
    const fid = t.api.getInfoFiles(s.id, 'hr').files[0].id;
    assert.equal(t.api.deleteInfoFile(fid, 'rec').ok, false, 'viewer cannot delete');
    assert.equal(t.api.deleteInfoFile(fid, 'hr').ok, true);
    const rec = t.api.getInfoRecords('', 'hr').records[0];
    assert.match(rec.updatedAt, /^\d{2}\.\d{2}\.\d{4}/, 'updatedAt formatted');
  });

  it('hrmOnboardingReminders: no-op without HR sheets, reminds about tomorrow deadlines', () => {
    const t0 = sandbox();
    t0.api.hrmOnboardingReminders();
    assert.equal(t0.sheets.HR_Onboarding, undefined, 'does not create sheets');

    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    // "before" block has offset -1, so planned = today + 2 puts its deadlines on tomorrow.
    const planned = t.api._hrmAddDays(t.api._hrmToday(), 2);
    toOfferAccepted(t, a.applicationId, planned);
    const before = t.calls.mail.length;
    t.api.hrmOnboardingReminders();
    const sent = t.calls.mail.slice(before).map(m => m[0].subject);
    assert.ok(sent.some(s => s.indexOf('дедлайн завтра') !== -1), JSON.stringify(sent));
  });

  it('notification prefs: "hrm" key exists, missing keys keep stored value', () => {
    const t = sandbox();
    assert.equal(t.api.saveNotifPrefs({ hrm: false }, 'rec').ok, true);
    assert.equal(t.api.getNotifPrefs('rec').hrm, false);
    t.api.saveNotifPrefs({ comments: false }, 'rec');
    const p = t.api.getNotifPrefs('rec');
    assert.equal(p.hrm, false, 'old clients do not reset hrm');
    assert.equal(p.comments, false);
    const before = t.calls.mail.length;
    openVacancy(t);
    assert.equal(t.calls.mail.filter((m, i) => i >= before && m[0].to === 'rec@x').length, 0, 'muted');
  });
});

describe('HRM: fewer reloads and smaller bootstrap', () => {
  it('moveCandidateStage returns the updated application row', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    const r = t.api.moveCandidateStage(a.applicationId, 'screening', {}, 'rec');
    assert.equal(r.ok, true);
    assert.equal(r.application.id, a.applicationId);
    assert.equal(r.application.stage, 'screening');
    assert.equal(r.application.stageChangedBy, 'rec');
    const boot = t.api.getHrmBootstrap('', 'rec').applications.find(x => x.id === a.applicationId);
    assert.deepEqual(j(r.application), j(boot), 'same shape as the bootstrap row');
  });

  it('toggleOnboardingTask returns the updated task row', () => {
    const t = sandbox();
    const { vacancyId } = openVacancy(t);
    const a = addCandidate(t, vacancyId);
    const off = toOfferAccepted(t, a.applicationId, '2026-01-10');
    t.api.confirmCandidateStart(off.onboardingId, '2026-01-10', false, 'hr');
    const tk = t.api.getHrmOnboarding(off.onboardingId, 'hr').tasks.find(x => x.assigneeLogin === 'mgr');
    const r = t.api.toggleOnboardingTask(tk.id, true, 'mgr');
    assert.equal(r.task.id, tk.id);
    assert.equal(r.task.status, 'Готово');
    assert.equal(r.task.completedBy, 'mgr');
  });

  it('facilities: full list with a version, null when the client holds that version', () => {
    const t = sandbox();
    const first = t.api.getHrmBootstrap('', 'rec');
    assert.equal(first.facilities.length, 411);
    assert.ok(first.facilitiesVer);
    const again = t.api.getHrmBootstrap(first.facilitiesVer, 'rec');
    assert.equal(again.facilities, null);
    assert.equal(again.facilitiesVer, first.facilitiesVer);
    assert.equal(t.api.getHrmBootstrap('stale', 'rec').facilities.length, 411);
  });

  it('facilities are cached in chunks under the 100KB CacheService limit', () => {
    const t = sandbox();
    const first = t.api.getHrmBootstrap('', 'rec');
    const meta = JSON.parse(t.run('CacheService.getScriptCache().get(HRM_FACILITIES_CACHE_KEY)'));
    assert.equal(meta.ver, first.facilitiesVer);
    assert.ok(meta.n > 1, 'split into several values');
    for (let i = 0; i < meta.n; i++) {
      const part = t.run('CacheService.getScriptCache().get(HRM_FACILITIES_CACHE_KEY + "_' + i + '")');
      assert.ok(Buffer.byteLength(part, 'utf8') < 100 * 1024, 'chunk ' + i);
    }
    // Served from cache: the sheet is not needed for the second call.
    t.sheets.HR_Facilities._rows.splice(1);
    assert.equal(t.api.getHrmBootstrap('', 'rec').facilities.length, 411);
  });
});

describe('HRM funnel templates (ТЗ п.42: HR configures the funnel)', () => {
  const route = (t, fn, p) => { const o = t.api._route(fn, p); return JSON.parse(o && o.getContent ? o.getContent() : JSON.stringify(o)); };
  it('only HR edits a template; new vacancies copy it, existing ones keep their stages; reset restores', () => {
    const t = sandbox();
    const { vacancyId: oldVac } = openVacancy(t);
    const base = j(t.api.getHrmBootstrap('', 'hr').constants.funnels.expert.stages);
    const custom = base.filter(s => s.key !== 'test').map(s => s.key === 'screening' ? { ...s, name: 'Телефонне інтервʼю' } : s);
    custom.splice(3, 0, { key: 'custom_1', name: 'Перевірка СБ', optional: false });

    for (const who of ['rec', 'mgr', 'ann']) {
      assert.equal(route(t, 'saveHrmFunnelTemplate', { type: 'expert', stages: custom, caller: who }).ok, false, who);
    }
    assert.equal(t.api.saveHrmFunnelTemplate('expert', [{ key: 'screening', name: 'x' }], 'hr').ok, false, 'system stages required');
    assert.equal(t.api.saveHrmFunnelTemplate('nope', custom, 'hr').ok, false);

    const r = route(t, 'saveHrmFunnelTemplate', { type: 'expert', stages: custom, caller: 'hr' });
    assert.equal(r.ok, true, JSON.stringify(r));
    const tpl = t.api.getHrmBootstrap('', 'hr').constants.funnels.expert;
    assert.equal(tpl.custom, true);
    assert.deepEqual(j(tpl.stages.map(s => s.name)), ['Новий', 'Телефонне інтервʼю', 'Співбесіда', 'Перевірка СБ', 'Офер', 'Офер прийнято', 'Вийшов на роботу']);
    assert.equal(tpl.stages.find(s => s.key === 'offer_accepted').triggersOnboarding, true, 'system flags kept');

    const { vacancyId: newVac } = openVacancy(t, { position: 'Економіст' });
    assert.ok(j(t.api.getHrmVacancy(newVac, 'hr').vacancy.stages).some(s => s.name === 'Перевірка СБ'), 'new vacancy copies the template');
    assert.deepEqual(j(t.api.getHrmVacancy(oldVac, 'hr').vacancy.stages), base, 'existing vacancy unchanged');

    assert.equal(t.api.saveHrmFunnelTemplate('expert', null, 'hr').ok, true);
    const back = t.api.getHrmBootstrap('', 'hr').constants.funnels.expert;
    assert.equal(back.custom, undefined);
    assert.deepEqual(j(back.stages), base);
  });
});

describe('HRM request access by department (Settings[HRM_REQUEST_DEPTS])', () => {
  it('defaults to Адміністративно-господарський; staff there create and see only their own requests', () => {
    const t = sandbox();
    t.api.addUser({ login: 'adm1', name: 'Олена АГВ', dept: 'Адміністративно-господарський', role: 'Співробітник', password: 'x', email: 'a1@x' }, 'admin');
    t.api.addUser({ login: 'adm2', name: 'Ігор АГВ', dept: 'Адміністративно-господарський', role: 'Співробітник', password: 'x', email: 'a2@x' }, 'admin');

    assert.equal(t.api.getAppData('adm1').meHrmRequestAccess, true);
    assert.equal(t.api.getAppData('ann').meHrmRequestAccess, false);
    assert.equal(t.api.loginUser('adm1', 'x').user.hrmRequestAccess, true);
    assert.equal(t.api.getHrmBootstrap('', 'adm1').me.canCreateRequest, true);

    const r1 = t.api.saveHrRequest({ type: 'mass', facilityName: 'Школа 153', dept: 'Виробництво', position: 'Кухар', slots: 1 }, 'adm1');
    const r2 = t.api.saveHrRequest({ type: 'mass', facilityName: 'Школа 10', dept: 'Виробництво', position: 'Кухар', slots: 1 }, 'adm2');
    const rMgr = t.api.saveHrRequest({ type: 'expert', dept: 'IT', position: 'Сисадмін', slots: 1 }, 'mgr');
    assert.equal(r1.ok, true, JSON.stringify(r1));
    assert.equal(r2.ok, true, JSON.stringify(r2));
    assert.equal(rMgr.ok, true);

    // Each plain employee sees only their own request, even when dept inside the request is Виробництво.
    const list1 = j(t.api.getHrmBootstrap('', 'adm1').requests).map(r => r.id);
    const list2 = j(t.api.getHrmBootstrap('', 'adm2').requests).map(r => r.id);
    assert.deepEqual(list1, [r1.id]);
    assert.deepEqual(list2, [r2.id]);
    assert.equal(t.api.getHrmBootstrap('', 'adm1').vacancies.length, 0);
    assert.equal(t.api.getHrmBootstrap('', 'adm1').candidates.length, 0);
    assert.equal(t.api.getHrmRequest(r2.id, 'adm1').ok, false);
    assert.equal(t.api.saveHrRequest({ id: r1.id, slots: 2 }, 'adm1').ok, true, 'author can edit own request');
  });

  it('only admin reads/updates HRM_REQUEST_DEPTS and changes apply immediately (including empty list)', () => {
    const t = sandbox();
    t.api.addUser({ login: 'adm1', name: 'Олена АГВ', dept: 'Адміністративно-господарський', role: 'Співробітник', password: 'x', email: 'a1@x' }, 'admin');
    for (const who of ['hr', 'rec', 'mgr', 'ann']) {
      assert.equal(t.api.getHrmRequestDepts(who).ok, false, who + ' cannot read');
      assert.equal(t.api.saveHrmRequestDepts(['Sales'], who).ok, false, who + ' cannot write');
    }
    assert.deepEqual(j(t.api.getHrmRequestDepts('admin').depts), ['Адміністративно-господарський']);

    const saved = t.api.saveHrmRequestDepts(['Sales', 'Sales', '  '], 'admin');
    assert.equal(saved.ok, true);
    assert.deepEqual(j(saved.depts), ['Sales']);
    assert.ok(t.rows('HR_AuditLog').some(r => r[3] === 'HrmSettings' && r[4] === 'HRM_REQUEST_DEPTS'));
    assert.equal(t.api.getAppData('ann').meHrmRequestAccess, true);
    assert.equal(t.api.getAppData('adm1').meHrmRequestAccess, false);
    assert.equal(t.api.saveHrRequest({ type: 'mass', position: 'Кухар' }, 'ann').ok, true);
    assert.equal(t.api.saveHrRequest({ type: 'mass', position: 'Кухар' }, 'adm1').ok, false);

    // Clearing all departments stores [] without falling back to default.
    const cleared = t.api.saveHrmRequestDepts([], 'admin');
    assert.equal(cleared.ok, true);
    assert.deepEqual(j(cleared.depts), []);
    assert.deepEqual(j(t.api.getHrmRequestDepts('admin').depts), []);
    assert.equal(t.api.getAppData('ann').meHrmRequestAccess, false);
    assert.equal(t.api.getAppData('adm1').meHrmRequestAccess, false);
  });
});

describe('HRM vacancy sync from linked request', () => {
  it('exposes address, schedule, contact, conditions, selectionInfo, comment on Vacancy and syncs HR edits back to Request', () => {
    const t = sandbox();
    const mReq = t.api.saveHrRequest({
      type: 'mass',
      dept: 'Виробництво',
      facilityName: 'Школа №34',
      city: 'Київ',
      address: 'вул. Межова 22',
      schedule: 'Пн-Пт 7:00-16:00',
      contact: 'Біньковська Олена',
      reason: 'Розширення штату',
      conditions: 'ЗП 1600 за зміну',
      position: 'Кухар',
      slots: 2,
    }, 'mgr');
    assert.equal(mReq.ok, true);
    const ap = t.api.reviewHrRequest(mReq.id, 'approve', { recruiterLogin: 'rec' }, 'hr');
    assert.equal(ap.ok, true);

    const vacRec = t.api.getHrmVacancy(ap.vacancyId, 'rec').vacancy;
    assert.equal(vacRec.facilityName, 'Школа №34');
    assert.equal(vacRec.address, 'вул. Межова 22');
    assert.equal(vacRec.schedule, 'Пн-Пт 7:00-16:00');
    assert.equal(vacRec.contact, 'Біньковська Олена');
    assert.equal(vacRec.conditions, 'ЗП 1600 за зміну');
    assert.equal(vacRec.reason, 'Розширення штату');
    assert.equal(t.api.searchHrm('Межова', 'rec').vacancies.length, 1);

    // HR updates vacancy fields -> synced back to the request
    const upd = t.api.updateHrVacancy(ap.vacancyId, {
      facilityName: 'Школа №35',
      address: 'вул. Межова 24',
      schedule: 'Пн-Пт 8:00-17:00',
      contact: 'Біньковська О. 0501112233',
      conditions: 'ЗП 1800 за зміну',
    }, 'hr');
    assert.equal(upd.ok, true);

    const rAfter = t.api.getHrmRequest(mReq.id, 'rec').request;
    assert.equal(rAfter.facilityName, 'Школа №35');
    assert.equal(rAfter.address, 'вул. Межова 24');
    assert.equal(rAfter.schedule, 'Пн-Пт 8:00-17:00');
    assert.equal(rAfter.contact, 'Біньковська О. 0501112233');
    assert.equal(rAfter.conditions, 'ЗП 1800 за зміну');

    const vAfter = t.api.getHrmVacancy(ap.vacancyId, 'rec').vacancy;
    assert.equal(vAfter.facilityName, 'Школа №35');
    assert.equal(vAfter.address, 'вул. Межова 24');
    assert.equal(vAfter.schedule, 'Пн-Пт 8:00-17:00');
    assert.equal(vAfter.contact, 'Біньковська О. 0501112233');
    assert.equal(vAfter.conditions, 'ЗП 1800 за зміну');
  });
});
