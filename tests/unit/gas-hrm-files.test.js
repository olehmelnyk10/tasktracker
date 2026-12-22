'use strict';
// Candidate documents (HR_CandidateFiles): upload, kinds and limits, privacy, delete rules, Drive trash, audit, login rename.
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

const filesOf = (t, candId, who) => {
  const r = t.api.getHrmCandidate(candId, who);
  assert.equal(r.ok, true, JSON.stringify(r));
  return r.files;
};

const PDF = Buffer.from('%PDF-1.4 test').toString('base64');
const up = (t, candId, who, name, kind, mime) =>
  t.api.uploadHrCandidateFile(candId, name || 'doc.pdf', PDF, mime || 'application/pdf', kind, who);

describe('HRM candidate documents', () => {
  it('stores several files per candidate with kind, uploader and a Drive link', () => {
    const { t, candidateId } = setup();
    const a = up(t, candidateId, 'rec', 'medbook.jpg', 'Медкнижка', 'image/jpeg');
    assert.equal(a.ok, true, JSON.stringify(a));
    assert.equal(up(t, candidateId, 'hr', 'diploma.pdf', 'Диплом / сертифікат').ok, true);
    assert.equal(up(t, candidateId, 'rec', 'other.pdf').ok, true, 'kind defaults to Інше');
    const rows = table(t, 'HR_CandidateFiles');
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map(r => r.kind), ['Медкнижка', 'Диплом / сертифікат', 'Інше']);
    assert.equal(rows[0].uploadedBy, 'rec');
    assert.match(rows[0].fileUrl, /^https:\/\/drive\.google\.com\//);
    assert.equal(t.calls.drive.filter(c => c.op === 'createFile').length, 3);
    const files = filesOf(t, candidateId, 'rec');
    assert.equal(files.length, 3);
    assert.ok(files.every(f => f.fileUrl && !('_row' in f)));
    // The resume stays separate: documents do not touch it.
    assert.equal(t.api.getHrmCandidate(candidateId, 'rec').candidate.resumeUrl, '');
    const aud = table(t, 'HR_AuditLog').filter(x => x.entityType === 'candidate' && x.action === 'file');
    assert.equal(aud.length, 3);
    assert.equal(aud[0].detail, 'medbook.jpg');
  });

  it('validates kind, type, size and the per-candidate limit', () => {
    const { t, candidateId } = setup();
    assert.match(up(t, candidateId, 'rec', 'x.pdf', 'Паспорт').err, /Невідомий тип документа/);
    assert.match(up(t, candidateId, 'rec', 'x.exe', 'Інше', 'application/x-msdownload').err, /Непідтримуваний/);
    assert.match(t.api.uploadHrCandidateFile(candidateId, 'x.pdf', '', 'application/pdf', 'Інше', 'rec').err, /Порожній/);
    const big = 'A'.repeat(14 * 1024 * 1024 + 4);
    assert.match(t.api.uploadHrCandidateFile(candidateId, 'x.pdf', big, 'application/pdf', 'Інше', 'rec').err, /завеликий/);
    assert.equal(up(t, candidateId, 'rec', 'a/b:c?.pdf').ok, true);
    assert.equal(table(t, 'HR_CandidateFiles')[0].fileName, 'a_b_c_.pdf', 'unsafe characters replaced');
    for (let i = 1; i < 30; i++) assert.equal(up(t, candidateId, 'rec', 'f' + i + '.pdf').ok, true, 'file ' + i);
    assert.match(up(t, candidateId, 'rec', 'one-more.pdf').err, /30 документів/);
    assert.equal(table(t, 'HR_CandidateFiles').length, 30);
  });

  it('is private: managers and unrelated recruiters neither see nor upload', () => {
    const { t, candidateId } = setup();
    assert.equal(up(t, candidateId, 'rec').ok, true);
    const m = t.api.getHrmCandidate(candidateId, 'mgr');
    assert.equal(m.ok, true);
    assert.equal(m.files.length, 0, 'manager with masked access gets an empty list');
    assert.equal(up(t, candidateId, 'mgr').ok, false);
    assert.equal(up(t, candidateId, 'rec3').err, NOT_FOUND);
    assert.equal(up(t, 'C-NOPE', 'rec').err, NOT_FOUND);
    const id = table(t, 'HR_CandidateFiles')[0].id;
    assert.equal(t.api.deleteHrCandidateFile(id, 'mgr').err, NOT_FOUND);
    assert.equal(t.api.deleteHrCandidateFile(id, 'rec3').err, NOT_FOUND);
    assert.equal(table(t, 'HR_CandidateFiles').length, 1);
  });

  it('uploader or HR deletes; the Drive file goes to trash and the audit keeps the name', () => {
    const { t, candidateId, vacancyId } = setup();
    const f1 = up(t, candidateId, 'rec', 'mine.pdf').id;
    const f2 = up(t, candidateId, 'hr', 'from-hr.pdf').id;
    const f3 = up(t, candidateId, 'rec', 'third.pdf').id;
    // rec2 gets full access as recruiter of the vacancy, but did not upload these files.
    assert.equal(t.api.updateHrVacancy(vacancyId, { recruiterLogin: 'rec2' }, 'hr').ok, true);
    assert.match(t.api.deleteHrCandidateFile(f1, 'rec2').err || '', /завантажив, або HR|Не знайдено/);
    assert.match(t.api.deleteHrCandidateFile(f2, 'rec').err, /завантажив, або HR/);
    assert.equal(t.api.deleteHrCandidateFile(f1, 'rec').ok, true, 'uploader');
    assert.equal(t.api.deleteHrCandidateFile(f3, 'hr').ok, true, 'HR deletes files of others');
    assert.deepEqual(table(t, 'HR_CandidateFiles').map(r => r.id), [f2]);
    assert.equal(t.calls.drive.filter(c => c.op === 'setTrashed' && c.trashed).length, 2);
    const del = table(t, 'HR_AuditLog').filter(x => x.action === 'fileDelete');
    assert.deepEqual(del.map(x => [x.detail, x.actor]), [['mine.pdf', 'rec'], ['third.pdf', 'hr']]);
    assert.equal(t.api.deleteHrCandidateFile(f1, 'rec').err, NOT_FOUND, 'already deleted');
  });

  it('login rename cascades to uploadedBy', () => {
    const { t, candidateId } = setup();
    assert.equal(up(t, candidateId, 'rec').ok, true);
    assert.equal(t.api.updateUser('rec', { login: 'rec_new' }, 'admin').ok, true);
    assert.equal(table(t, 'HR_CandidateFiles')[0].uploadedBy, 'rec_new');
    const files = filesOf(t, candidateId, 'rec_new');
    assert.equal(files.length, 1);
    assert.equal(t.api.deleteHrCandidateFile(files[0].id, 'rec_new').ok, true, 'renamed uploader keeps delete right');
  });

  it('bootstrap exposes the document kinds', () => {
    const { t } = setup();
    const b = t.api.getHrmBootstrap('', 'rec');
    assert.deepEqual(JSON.parse(JSON.stringify(b.constants.fileKinds)), ['Медкнижка', 'Диплом / сертифікат', 'Портфоліо', 'Інше']);
  });
});
