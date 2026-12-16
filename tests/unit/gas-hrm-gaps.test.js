'use strict';
// Spec-gap fixes: access-right audit, auto-only "Закрита наймом", recruiter offer notice,
// interview feedback reminders, delta rescheduling of deadlines, cancel on move back.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createSandbox } = require('../helpers/gas-sandbox');

const SEED_GS = path.resolve(__dirname, '..', '..', 'HrFacilitiesSeed.gs');
const USERS_HDR = ['login', 'name', 'dept', 'role', 'password', 'tgChatId', 'tgUsername', 'email', 'status', 'hrAccess', 'recruiterAccess'];
const TASKS_HDR = ['id', 'title', 'desc', 'dept', 'priority', 'deadline', 'executors', 'coExec', 'author', 'status', 'createdAt', 'updatedAt', 'revComment', 'waitReason'];

function sandbox() {
  return createSandbox({
    extraGsPaths: [SEED_GS],
    sheets: {
      Users: [
        USERS_HDR,
        ['admin', 'Адмін', 'IT', 'Адмін', 'x', '', '', 'admin@x', '', '', ''],
        ['hr', 'HR Олена', 'HR', 'Співробітник', 'x', '', '', 'hr@x', '', 'TRUE', ''],
        ['rec', 'Рекрутер Ігор', 'HR', 'Співробітник', 'x', '', '', 'rec@x', '', '', 'TRUE'],
        ['mgr', 'Керівник Продажів', 'Sales', 'Керівник', 'x', '', '', 'mgr@x', '', '', ''],
        ['mgr2', 'Керівник ІТ', 'IT', 'Керівник', 'x', '', '', 'mgr2@x', '', '', ''],
        ['bob', 'Боб', 'IT', 'Співробітник', 'x', '', '', 'bob@x', '', '', '']
      ],
      Tasks: [TASKS_HDR],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      Settings: [['key', 'value']]
    }
  });
}

function openVacancy(t, slots) {
  const req = t.api.saveHrRequest({ type: 'expert', position: 'Бухгалтер', slots: slots || 1, city: 'Київ' }, 'mgr');
  assert.equal(req.ok, true, JSON.stringify(req));
  const ap = t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec' }, 'hr');
  assert.equal(ap.ok, true, JSON.stringify(ap));
  return ap.vacancyId;
}

function addCandidate(t, vacancyId, phone, name) {
  const res = t.api.saveHrCandidate({ fullName: name || 'Петро Іваненко', phone: phone || '0671112233',
    email: (phone || '0671112233') + '@example.com', vacancyId }, 'rec');
  assert.equal(res.ok, true, JSON.stringify(res));
  return res.applicationId;
}

function toOffer(t, appId, who) {
  for (const st of ['screening', 'interview', 'offer']) {
    const r = t.api.moveCandidateStage(appId, st, {}, who || 'rec');
    assert.equal(r.ok, true, st + ': ' + JSON.stringify(r));
  }
}

function accept(t, appId, date, who) {
  const r = t.api.moveCandidateStage(appId, 'offer_accepted', { plannedStartDate: date }, who || 'rec');
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}

// Rows of an HR sheet as objects keyed by header.
function table(t, name) {
  const rows = t.rows(name);
  const hdr = rows[0];
  return rows.slice(1).map(r => Object.fromEntries(hdr.map((h, i) => [h, r[i]])));
}

const accessLog = t => table(t, 'HR_AuditLog').filter(r => r.entityType === 'user' && r.action === 'access');

describe('HRM spec gaps', () => {
  it('access-right changes are written to HR_AuditLog', () => {
    const t = sandbox();
    openVacancy(t); // creates HR_* sheets
    assert.equal(t.api.updateUser('bob', { hrAccess: true }, 'admin').ok, true);
    assert.equal(t.api.updateUser('bob', { role: 'Керівник', recruiterAccess: true }, 'admin').ok, true);
    assert.equal(t.api.updateUser('bob', { name: 'Боб Новий' }, 'admin').ok, true, 'no access change');
    assert.equal(t.api.addUser({ login: 'neo', name: 'Нео', dept: 'HR', role: 'Співробітник', password: 'x', recruiterAccess: true }, 'admin').ok, true);
    assert.equal(t.api.deactivateUser('neo', '', 'admin').ok, true);

    const log = accessLog(t).map(r => [r.entityId, r.field, String(r.oldValue), String(r.newValue)]);
    assert.deepEqual(log, [
      ['bob', 'hrAccess', '', 'TRUE'],
      ['bob', 'role', 'Співробітник', 'Керівник'],
      ['bob', 'recruiterAccess', '', 'TRUE'],
      ['neo', 'role', '', 'Співробітник'],
      ['neo', 'recruiterAccess', '', 'TRUE'],
      ['neo', 'status', 'active', 'inactive']
    ]);
    assert.ok(accessLog(t).every(r => r.actor === 'admin'));
  });

  it('"Закрита наймом" is not set by hand; lowering slots to filled closes on the last start date', () => {
    const t = sandbox();
    const vid = openVacancy(t, 3);
    const a1 = addCandidate(t, vid, '0671111111', 'Перший');
    const a2 = addCandidate(t, vid, '0672222222', 'Другий');
    toOffer(t, a1); accept(t, a1, '2026-01-10');
    assert.equal(t.api.confirmCandidateStart(a1, '2026-01-10', false, 'rec').ok, true);
    toOffer(t, a2); accept(t, a2, '2026-01-20');

    const manual = t.api.updateHrVacancy(vid, { status: 'Закрита наймом' }, 'hr');
    assert.equal(manual.ok, false);
    assert.match(manual.err, /автоматично/);

    const blocked = t.api.updateHrVacancy(vid, { slotsTotal: 1 }, 'hr');
    assert.equal(blocked.ok, false, 'candidate waiting to start');
    assert.match(blocked.err, /очікують виходу/);

    const ok = t.api.updateHrVacancy(vid, { slotsTotal: 2 }, 'hr');
    assert.equal(ok.ok, true, JSON.stringify(ok));
    assert.equal(ok.status, 'Відкрита', 'one slot still waiting');

    assert.equal(t.api.confirmCandidateStart(a2, '2026-01-21', false, 'rec').vacancyStatus, 'Закрита наймом');

    // Separate vacancy: 2 slots, 1 hired, HR decides one is enough.
    const vid2 = openVacancy(t, 2);
    const b1 = addCandidate(t, vid2, '0673333333', 'Третій');
    toOffer(t, b1); accept(t, b1, '2026-02-03');
    t.api.confirmCandidateStart(b1, '2026-02-03', false, 'rec');
    const close = t.api.updateHrVacancy(vid2, { slotsTotal: 1 }, 'hr');
    assert.equal(close.ok, true, JSON.stringify(close));
    assert.equal(close.status, 'Закрита наймом');
    const v2 = table(t, 'HR_Vacancies').find(v => v.id === vid2);
    assert.equal(String(v2.closedAt).substring(0, 10), '2026-02-03', 'closedAt = actual start date, not today');
  });

  it('accepted offer notifies the recruiter', () => {
    const t = sandbox();
    const vid = openVacancy(t);
    const a = addCandidate(t, vid);
    toOffer(t, a, 'hr');
    const before = t.calls.mail.length;
    accept(t, a, '2026-01-10', 'hr');
    const sent = t.calls.mail.slice(before).filter(m => /Офер прийнято/.test(m[0].subject)).map(m => m[0].to);
    assert.ok(sent.includes('rec@x'), JSON.stringify(sent));
    assert.ok(sent.includes('mgr@x'), JSON.stringify(sent));
  });

  it('interview feedback reminders: day 1 to interviewers, day 3 also to recruiter, none after feedback', () => {
    const t = sandbox();
    const vid = openVacancy(t);
    const today = t.api._hrmToday();
    const a1 = addCandidate(t, vid, '0671111111', 'Перший');
    const a2 = addCandidate(t, vid, '0672222222', 'Другий');
    const a3 = addCandidate(t, vid, '0673333333', 'Третій');
    t.api.moveCandidateStage(a1, 'screening', { interviewers: ['mgr2'], interviewAt: t.api._hrmAddDays(today, -1) + ' 10:00' }, 'rec');
    t.api.moveCandidateStage(a2, 'screening', { interviewers: ['mgr2'], interviewAt: t.api._hrmAddDays(today, -3) }, 'rec');
    t.api.moveCandidateStage(a3, 'screening', { interviewers: ['mgr2'], interviewAt: t.api._hrmAddDays(today, -1) }, 'rec');
    assert.equal(t.api.saveInterviewFeedback(a3, { managerScore: 4 }, 'mgr2').ok, true);

    const before = t.calls.mail.length;
    t.api.hrmFeedbackReminders();
    const sent = t.calls.mail.slice(before).map(m => m[0].to + ' | ' + m[0].subject);
    assert.ok(sent.some(s => s === 'mgr2@x | Очікуємо ваш фідбек: Перший'), JSON.stringify(sent));
    assert.ok(sent.some(s => s === 'mgr2@x | Очікуємо ваш фідбек: Другий'), JSON.stringify(sent));
    assert.ok(sent.some(s => s === 'rec@x | Фідбек не надано 3 дні: Другий'), JSON.stringify(sent));
    assert.ok(!sent.some(s => /Третій/.test(s)), 'feedback already given');
    assert.ok(!sent.some(s => /rec@x.*Перший/.test(s)), 'recruiter only on day 3');
  });

  it('planned date change shifts deadlines by the same delta and keeps manual edits', () => {
    const t = sandbox();
    const vid = openVacancy(t);
    const a = addCandidate(t, vid);
    toOffer(t, a);
    const onbId = accept(t, a, '2026-01-10').onboardingId;
    const tasks0 = t.api.getHrmOnboarding(onbId, 'hr').tasks;
    const manual = tasks0[0], tpl = tasks0[1];
    assert.equal(t.api.saveOnboardingTask({ id: manual.id, deadline: '2026-01-25' }, 'hr').ok, true);

    accept(t, a, '2026-01-12'); // planned +2 days
    const tasks1 = t.api.getHrmOnboarding(onbId, 'hr').tasks;
    assert.equal(tasks1.find(x => x.id === manual.id).deadline, '2026-01-27', 'manual deadline shifted, not reset');
    assert.equal(tasks1.find(x => x.id === tpl.id).deadline, t.api._hrmAddDays(tpl.deadline, 2));

    // Mentor change with no date change must not touch deadlines.
    assert.equal(t.api.updateHrOnboarding(onbId, { mentorLogin: 'bob' }, 'hr').ok, true);
    const tasks2 = t.api.getHrmOnboarding(onbId, 'hr').tasks;
    assert.equal(tasks2.find(x => x.id === manual.id).deadline, '2026-01-27');

    // Actual start 1 day later than planned shifts again by 1.
    t.api.confirmCandidateStart(onbId, '2026-01-13', false, 'rec');
    const tasks3 = t.api.getHrmOnboarding(onbId, 'hr').tasks;
    assert.equal(tasks3.find(x => x.id === manual.id).deadline, '2026-01-28');
  });

  it('moving the candidate back before the trigger stage cancels pre-boarding', () => {
    const t = sandbox();
    const vid = openVacancy(t);
    const a = addCandidate(t, vid);
    toOffer(t, a);
    const onbId = accept(t, a, '2026-01-10').onboardingId;

    const back = t.api.moveCandidateStage(a, 'offer', {}, 'rec');
    assert.equal(back.ok, true, JSON.stringify(back));
    assert.equal(back.onboardingCancelled, true);
    assert.equal(back.onboardingId, '');
    const o = t.api.getHrmOnboarding(onbId, 'hr');
    assert.equal(o.onboarding.status, 'Скасовано');
    assert.ok(o.tasks.every(tk => tk.status === 'Скасовано'));
    const app = table(t, 'HR_CandidateVacancies').find(x => x.id === a);
    assert.equal(app.selectionStatus, 'В роботі', 'candidate stays in selection');

    const again = accept(t, a, '2026-01-15');
    assert.ok(again.onboardingId && again.onboardingId !== onbId, 'new onboarding card on re-accept');
  });
});
