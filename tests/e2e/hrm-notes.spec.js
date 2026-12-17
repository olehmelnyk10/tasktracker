'use strict';

// Candidate interaction log: the recruiter adds a private note that shows up in the unified
// timeline together with stage changes; the department manager of the vacancy does not see it.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage } = require('./pages/HrmPage');

const NOTE = 'Дзвінок: просить 40 000 грн, готовий вийти з понеділка';

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

test.describe('HRM candidate notes', () => {
  test('recruiter adds a note to the timeline; department manager does not see it', async ({ page }) => {
    test.setTimeout(60000);
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    const req = sb.api.saveHrRequest({ type: 'expert', position: 'Бухгалтер', slots: 1, city: 'Київ' }, 'mgr@x');
    expect(req.ok, JSON.stringify(req)).toBe(true);
    const ap = sb.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec@x' }, 'hr@x');
    expect(ap.ok, JSON.stringify(ap)).toBe(true);
    const cand = sb.api.saveHrCandidate({ fullName: 'Петро Іваненко', phone: '+380671112233', email: 'petro@example.com', vacancyId: ap.vacancyId }, 'rec@x');
    expect(cand.ok, JSON.stringify(cand)).toBe(true);
    expect(sb.api.moveCandidateStage(cand.applicationId, 'screening', {}, 'rec@x').ok).toBe(true);

    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();

    // Recruiter: note bound to the vacancy appears in the timeline with type and author,
    // next to the stage change.
    await auth.login('rec@x', 'p');
    await auth.expectLoggedIn();
    await hrm.openFunnelFor('Бухгалтер');
    await hrm.openCandidateFromFunnel('Петро Іваненко');
    await expect(hrm.candTimeline).toContainText('Етап: Новий → Скринінг');
    await hrm.addNote({ type: 'Дзвінок', text: NOTE, vacancy: 'Бухгалтер' });
    const note = hrm.timelineNote(NOTE);
    await expect(note).toContainText('Дзвінок');
    await expect(note).toContainText('Бухгалтер');
    await expect(note.getByRole('button', { name: 'Видалити нотатку' })).toBeVisible();
    // Newest first: the note is above the stage change.
    await expect(hrm.candTimeline.locator('.hrm-tl-i').first()).toContainText(NOTE);
    const rows = sb.rows('HR_CandidateNotes').slice(1);
    expect(rows.length).toBe(1);
    expect(rows[0][5]).toBe('rec@x'); // authorLogin
    await hrm.closeModal(hrm.candCard);

    // Department manager of the vacancy: the card opens, the note does not.
    await relogin(auth, 'mgr@x');
    await hrm.openFunnelFor('Бухгалтер');
    await hrm.openCandidateFromFunnel('Петро Іваненко');
    await expect(hrm.candTimeline).toContainText('доступ за роллю');
    await expect(hrm.candCard).not.toContainText(NOTE);
    await expect(hrm.candCard.locator('#hrCdNoteForm')).toHaveCount(0);
    await expect(hrm.candTimeline.locator('.hrm-tl-note')).toHaveCount(0);
  });
});
