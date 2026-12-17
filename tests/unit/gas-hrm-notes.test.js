'use strict';
// Candidate interaction log (HR_CandidateNotes): create, delete rules, privacy, search masking, audit, login rename.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createSandbox } = require('../helpers/gas-sandbox');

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
        ['rec2', 'Рекрутер Анна', 'HR', 'Співробітник', 'x', '', '', 'rec2@x', '', '', 'TRUE'],
        ['rec3', 'Рекрутер Олег', 'HR', 'Співробітник', 'x', '', '', 'rec3@x', '', '', 'TRUE'],
        ['mgr', 'Керівник Продажів', 'Sales', 'Керівник', 'x', '', '', 'mgr@x', '', '', ''],
        ['mgr2', 'Керівник ІТ', 'IT', 'Керівник', 'x', '', '', 'mgr2@x', '', '', '']
      ],
      Tasks: [TASKS_HDR],
      AuditLog: [['ts', 'actor', 'action', 'target', 'detail']],
      Settings: [['key', 'value']]
    }
  });
}

function openVacancy(t, mgrLogin, recLogin, position) {
  const req = t.api.saveHrRequest({ type: 'expert', position: position || 'Бухгалтер', slots: 1, city: 'Київ' }, mgrLogin || 'mgr');
  assert.equal(req.ok, true, JSON.stringify(req));
  const ap = t.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: recLogin || 'rec' }, 'hr');
  assert.equal(ap.ok, true, JSON.stringify(ap));
  return ap.vacancyId;
}

function addCandidate(t, vacancyId) {
  const res = t.api.saveHrCandidate({ fullName: 'Петро Іваненко', phone: '0671112233', email: 'petro@example.com', vacancyId }, 'rec');
  assert.equal(res.ok, true, JSON.stringify(res));
  return { candidateId: res.id || res.candidateId, applicationId: res.applicationId };
}

function table(t, name) {
  const rows = t.rows(name);
  const hdr = rows[0];
  return rows.slice(1).map(r => Object.fromEntries(hdr.map((h, i) => [h, r[i]])));
}

function setup() {
  const t = sandbox();
  const vacancyId = openVacancy(t);
  const { candidateId, applicationId } = addCandidate(t, vacancyId);
  assert.ok(candidateId, 'candidate id returned');
  // Handed over to the customer (mgr) for evaluation.
  for (const st of ['screening', 'interview']) assert.equal(t.api.moveCandidateStage(applicationId, st, {}, 'rec').ok, true, st);
  return { t, vacancyId, candidateId, applicationId };
}

const notesOf = (t, candId, who) => {
  const r = t.api.getHrmCandidate(candId, who);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.notes;
};

describe('HRM candidate notes', () => {
  it('recruiter adds a note: stored, returned in the card, audited', () => {
    const { t, candidateId, applicationId } = setup();
    const r = t.api.addCandidateNote(candidateId, { type: 'Дзвінок', text: 'Готовий вийти з понеділка', applicationId }, 'rec');
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match(r.id, /^CNT/);

    const rows = table(t, 'HR_CandidateNotes');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].candidateId, candidateId);
    assert.equal(rows[0].applicationId, applicationId);
    assert.equal(rows[0].type, 'Дзвінок');
    assert.equal(rows[0].authorLogin, 'rec');
    assert.ok(rows[0].createdAt);

    const notes = notesOf(t, candidateId, 'rec');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].text, 'Готовий вийти з понеділка');
    assert.equal(notesOf(t, candidateId, 'hr').length, 1, 'HR sees it');

    const aud = table(t, 'HR_AuditLog').filter(a => a.entityType === 'candidateNote');
    assert.equal(aud.length, 1);
    assert.equal(aud[0].entityId, r.id);
    assert.equal(aud[0].action, 'create');
    assert.equal(aud[0].actor, 'rec');
  });

  it('validates type, text and application ownership', () => {
    const { t, candidateId } = setup();
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'без типу' }, 'rec').ok, true, 'type defaults to Нотатка');
    assert.equal(table(t, 'HR_CandidateNotes')[0].type, 'Нотатка');
    assert.equal(t.api.addCandidateNote(candidateId, { type: 'Лист', text: 'x' }, 'rec').ok, false);
    assert.equal(t.api.addCandidateNote(candidateId, { type: 'Дзвінок', text: '   ' }, 'rec').ok, false);
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'x'.repeat(5001) }, 'rec').ok, false);
    const foreign = t.api.addCandidateNote(candidateId, { text: 'x', applicationId: 'APP-NOPE' }, 'rec');
    assert.equal(foreign.err, NOT_FOUND);
    // Formula injection is neutralised in the stored cell.
    assert.equal(t.api.addCandidateNote(candidateId, { text: '=HYPERLINK("x")' }, 'rec').ok, true);
    assert.ok(!String(t.rows('HR_CandidateNotes')[2][4]).startsWith('='));
  });

  it('department manager neither sees nor writes notes, even with a direct id', () => {
    const { t, candidateId } = setup();
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'Приватно: просить 40 000' }, 'rec').ok, true);
    const card = t.api.getHrmCandidate(candidateId, 'mgr');
    assert.equal(card.ok, true, 'manager opens the masked card');
    assert.deepEqual(JSON.parse(JSON.stringify(card.notes)), []);
    assert.ok(!JSON.stringify(card).includes('40 000'), 'note text does not leak anywhere in the card');

    const add = t.api.addCandidateNote(candidateId, { text: 'спроба' }, 'mgr');
    assert.equal(add.err, NOT_FOUND);
    const noteId = table(t, 'HR_CandidateNotes')[0].id;
    assert.equal(t.api.deleteCandidateNote(noteId, 'mgr').err, NOT_FOUND);
    assert.equal(table(t, 'HR_CandidateNotes').length, 1);
  });

  it('searchHrm matches note text only for full access', () => {
    const { t, candidateId } = setup();
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'Домовились про пробну зміну' }, 'rec').ok, true);
    const ids = who => JSON.parse(JSON.stringify(t.api.searchHrm('пробну зміну', who).candidates.map(c => c.id)));
    assert.deepEqual(ids('rec'), [candidateId]);
    assert.deepEqual(ids('hr'), [candidateId]);
    assert.deepEqual(ids('mgr'), [], 'manager cannot find a candidate by private note text');
    assert.deepEqual(ids('rec3'), []);
  });

  it('recruiter of another vacancy does not see notes bound to a foreign application', () => {
    const { t, candidateId, applicationId } = setup();
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'По бухгалтеру', applicationId }, 'rec').ok, true);
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'Загальна' }, 'rec').ok, true);

    // rec3 has no vacancy with this candidate: no access at all.
    assert.equal(t.api.getHrmCandidate(candidateId, 'rec3').err, NOT_FOUND);
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'x' }, 'rec3').err, NOT_FOUND);

    // HR attaches the candidate to rec2's vacancy: rec2 sees general notes only.
    const vac2 = openVacancy(t, 'mgr2', 'rec2', 'Програміст');
    const at = t.api.attachCandidateToVacancy(candidateId, vac2, 'hr');
    assert.equal(at.ok, true, JSON.stringify(at));
    const seen = JSON.parse(JSON.stringify(notesOf(t, candidateId, 'rec2').map(n => n.text)));
    assert.deepEqual(seen, ['Загальна']);
    const bound = table(t, 'HR_CandidateNotes').find(n => n.applicationId === applicationId);
    assert.equal(t.api.deleteCandidateNote(bound.id, 'rec2').err, NOT_FOUND);
    assert.equal(t.api.searchHrm('бухгалтеру', 'rec2').candidates.length, 0);
    // rec2 cannot bind a note to rec's application either.
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'x', applicationId }, 'rec2').err, NOT_FOUND);
    // The second vacancy's customer does not even see the candidate until it is handed over.
    assert.equal(t.api.getHrmCandidate(candidateId, 'mgr2').err, NOT_FOUND);
    const app2 = table(t, 'HR_CandidateVacancies').find(a => a.vacancyId === vac2).id;
    for (const st of ['screening', 'interview']) assert.equal(t.api.moveCandidateStage(app2, st, {}, 'rec2').ok, true, st);
    // Once handed over, the customer still has no note access.
    assert.deepEqual(JSON.parse(JSON.stringify(notesOf(t, candidateId, 'mgr2'))), []);
  });

  it('delete: author within 24h, never a non-author; HR any time; audited', () => {
    const { t, candidateId, applicationId } = setup();
    const n1 = t.api.addCandidateNote(candidateId, { text: 'перша', applicationId }, 'rec').id;
    const n2 = t.api.addCandidateNote(candidateId, { text: 'друга' }, 'rec').id;
    const n3 = t.api.addCandidateNote(candidateId, { text: 'від HR' }, 'hr').id;

    // A recruiter with full access is still not the author of the HR note.
    const vac2 = openVacancy(t, 'mgr2', 'rec2', 'Програміст');
    assert.equal(t.api.attachCandidateToVacancy(candidateId, vac2, 'hr').ok, true);
    assert.match(t.api.deleteCandidateNote(n3, 'rec').err, /автор або HR/);
    assert.match(t.api.deleteCandidateNote(n2, 'rec2').err, /автор або HR/);

    assert.equal(t.api.deleteCandidateNote(n1, 'rec').ok, true, 'author within 24h');

    // Age the second note beyond 24 hours.
    const rows = t.rows('HR_CandidateNotes');
    const ci = rows[0].indexOf('createdAt');
    const r2 = rows.find(r => r[0] === n2);
    r2[ci] = '2020-01-01 09:00:00';
    assert.match(t.api.deleteCandidateNote(n2, 'rec').err, /24 годин/);
    assert.equal(t.api.deleteCandidateNote(n2, 'hr').ok, true, 'HR deletes old notes of others');

    assert.deepEqual(table(t, 'HR_CandidateNotes').map(n => n.id), [n3]);
    const del = table(t, 'HR_AuditLog').filter(a => a.entityType === 'candidateNote' && a.action === 'delete');
    assert.deepEqual(del.map(a => [a.entityId, a.actor]), [[n1, 'rec'], [n2, 'hr']]);
    assert.ok(del[0].detail.includes('перша'), 'deleted text kept in the audit trail');
  });

  it('login rename cascades to authorLogin', () => {
    const { t, candidateId } = setup();
    assert.equal(t.api.addCandidateNote(candidateId, { text: 'нотатка' }, 'rec').ok, true);
    assert.equal(t.api.updateUser('rec', { login: 'rec_new' }, 'admin').ok, true);
    assert.equal(table(t, 'HR_CandidateNotes')[0].authorLogin, 'rec_new');
    const notes = notesOf(t, candidateId, 'rec_new');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].authorLogin, 'rec_new');
    assert.equal(t.api.deleteCandidateNote(notes[0].id, 'rec_new').ok, true, 'renamed author keeps delete right');
  });
});
