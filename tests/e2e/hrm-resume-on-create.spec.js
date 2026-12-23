'use strict';

// The "Новий кандидат" form takes a resume file next to the profile link:
// the candidate is saved first, then the file is uploaded to that candidate.
// A bad file type is refused before anything is saved. Extra documents are
// attached the same way and managed later in the candidate card.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage } = require('./pages/HrmPage');

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

test.describe('HRM resume file in the new-candidate form', () => {
  test('uploads the resume together with a new candidate', async ({ page }) => {
    test.setTimeout(90000);
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();

    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await hrm.createRequest('mass', { facilityName: 'Академія поліції', position: 'Кухар', slots: 1 });
    await relogin(auth, 'hr@x');
    await hrm.approveRequest('HR-М-001', { recruiter: 'rec@x' });
    await hrm.closeModal(hrm.vacModal);
    await relogin(auth, 'rec@x');
    await hrm.openFunnelFor('Кухар');

    // Wrong type: refused on the client, nothing is saved.
    const candCount = sb.rows('HR_Candidates').length;
    await hrm.startAddCandidate({ fullName: 'Анастасія Буленок', phone: '+380964863393' });
    await hrm.candForm.locator('#hrCf_comment').fill('QA profile comment');
    const fileInp = hrm.candForm.locator('#hrCf_resume');
    await fileInp.setInputFiles({ name: 'cv.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') });
    await hrm.candForm.locator('#hrCfSave').click();
    await expect(page.locator('#toasts .tst').filter({ hasText: 'Підтримуються PDF' }).first()).toBeVisible();
    await expect(hrm.candForm).toBeVisible();
    expect(sb.rows('HR_Candidates').length).toBe(candCount);

    // Valid PDF: candidate is created and the resume link is stored on it.
    await fileInp.setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
    // Plus two extra documents of one kind, uploaded after the candidate is saved.
    await hrm.candForm.locator('#hrCf_docKind').selectOption('Медкнижка');
    await hrm.candForm.locator('#hrCf_docs').setInputFiles([
      { name: 'med-1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('jpg1') },
      { name: 'med-2.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 med') },
    ]);
    await hrm.candForm.locator('#hrCfSave').click();
    await hrm.candForm.waitFor({ state: 'hidden' });
    await expect(hrm.funnelCard('Анастасія Буленок')).toBeVisible();
    await expect.poll(() => {
      const c = sb.rows('HR_Candidates').slice(1).find(r => r.indexOf('Анастасія Буленок') !== -1);
      return c ? c.some(v => /^https?:\/\//.test(String(v))) : false;
    }).toBe(true);
    const files = () => sb.rows('HR_CandidateFiles').slice(1);
    await expect.poll(() => files().length).toBe(2);
    expect(files().map(r => r[2])).toEqual(['Медкнижка', 'Медкнижка']);

    // Candidate card: the documents are listed, one more is added, one is deleted.
    await hrm.openCandidateFromFunnel('Анастасія Буленок');
    const resume = hrm.candCard.locator('#hrCdResumeSection');
    await expect(resume.getByRole('link', { name: 'Відкрити резюме' })).toBeVisible();
    await expect(resume.locator('#hrCdResume')).toBeVisible();
    await expect(resume.getByRole('button', { name: 'Замінити резюме' })).toBeVisible();
    await expect(resume).not.toContainText('QA profile comment');
    await expect(hrm.candCard.locator('#hrCdBody .hrm-sec').first()).toContainText('QA profile comment');
    const sec = hrm.candCard.locator('#hrCdFiles');
    await expect(sec.locator('.hrm-file')).toHaveCount(2);
    await expect(sec).toContainText('med-1.jpg');

    // Profile editing contains no file controls and preserves the attachments.
    const resumeLink = await resume.getByRole('link', { name: 'Відкрити резюме' }).getAttribute('href');
    await hrm.candCard.getByRole('button', { name: 'Редагувати профіль' }).click();
    await expect(hrm.candForm).toBeVisible();
    await expect(hrm.candForm.locator('input[type=file]')).toHaveCount(0);
    await hrm.candForm.locator('#hrCf_comment').fill('Updated QA profile comment');
    await hrm.candForm.locator('#hrCfSave').click();
    await hrm.candForm.waitFor({ state: 'hidden' });
    await expect(hrm.candCard.locator('#hrCdBody .hrm-sec').first()).toContainText('Updated QA profile comment');
    await expect(resume.getByRole('link', { name: 'Відкрити резюме' })).toHaveAttribute('href', resumeLink);
    await expect(sec.locator('.hrm-file')).toHaveCount(2);

    await sec.locator('#hrCdDocKind').selectOption('Диплом / сертифікат');
    await sec.locator('#hrCdDocs').setInputFiles({ name: 'diploma.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 d') });
    await sec.getByRole('button', { name: 'Додати документи' }).click();
    await expect(hrm.candCard.locator('#hrCdFiles .hrm-file')).toHaveCount(3);
    await expect(hrm.candCard.locator('#hrCdFiles')).toContainText('diploma.pdf');
    expect(files().length).toBe(3);

    page.once('dialog', d => d.accept());
    await hrm.candCard.locator('#hrCdFiles .hrm-file').filter({ hasText: 'med-1.jpg' }).locator('button').click();
    await expect(hrm.candCard.locator('#hrCdFiles .hrm-file')).toHaveCount(2);
    await expect(hrm.candCard.locator('#hrCdFiles')).not.toContainText('med-1.jpg');
    expect(files().length).toBe(2);

    await hrm.closeModal(hrm.candCard);
    await relogin(auth, 'hr@x');
    await hrm.openFunnelFor('Кухар');
    await hrm.openCandidateFromFunnel('Анастасія Буленок');
    await hrm.candCard.getByRole('button', { name: 'Редагувати профіль' }).click();
    await expect(hrm.candForm.locator('#hrCf_recruiterLogin')).toBeVisible();
    await expect(hrm.candForm.locator('.hrm-form > div:has(#hrCf_source) + div')).toContainText('Рекрутер');
    await expect(hrm.candForm.locator('.hrm-form > div:has(#hrCf_profileUrl)')).toHaveCSS('grid-column-start', 'span 2');
  });
});
