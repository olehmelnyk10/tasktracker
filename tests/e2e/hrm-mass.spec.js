'use strict';

// HRM scenario B (slide 15, mass flow): mass request HR-М-xxx with a facility, 5-stage funnel,
// partial fill keeps the vacancy open, a cancelled preboarding frees nothing and cancels its tasks,
// the last start closes the vacancy by hire.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage, isoDay } = require('./pages/HrmPage');

const CANDS = [
  { fullName: 'Оксана Кухарчук', phone: '+380501110001' },
  { fullName: 'Василь Скасований', phone: '+380501110002' },
  { fullName: 'Ірина Третя', phone: '+380501110003' }
];

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

test.describe('HRM scenario B: mass hiring', () => {
  test('mass request -> 2 slots -> partial fill -> cancelled preboarding -> closed by hire', async ({ page }) => {
    test.setTimeout(120000);
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    const table = (name) => {
      const rows = sb.rows(name);
      const h = rows[0];
      return rows.slice(1).filter((r) => r[0]).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
    };
    const vacancy = () => table('HR_Vacancies')[0];
    const onbOf = (name) => table('HR_Onboarding').find((o) => String(o.fullName) === name);
    await app.open();

    // 1. Manager files a mass request for a facility from the seeded directory.
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await hrm.createRequest('mass', { facilityName: 'Академія поліції', position: 'Кухар', slots: 2 });
    await hrm.expectToast('Заявку HR-М-001 подано');
    await expect(hrm.requestRow('HR-М-001')).toContainText('Академія поліції');
    const req = table('HR_Requests')[0];
    expect(req.type).toBe('mass');
    expect(String(req.facilityId)).toBe('FAC-0001');

    // 2. HR approves with the recruiter: an open vacancy with 2 slots.
    await relogin(auth, 'hr@x');
    await hrm.approveRequest('HR-М-001', { recruiter: 'rec@x' });
    await expect(hrm.vacModal).toContainText('0 із 2 місць заповнено');
    await hrm.closeModal(hrm.vacModal);

    // 3. Recruiter fills the 5-stage mass funnel with three candidates up to "Вихід погоджено".
    await relogin(auth, 'rec@x');
    await hrm.openFunnelFor('Кухар');
    const stages = await hrm.funnelBoard.locator('.hrm-col[data-stage]').evaluateAll((els) => els.map((e) => e.getAttribute('data-stage')));
    expect(stages).toEqual(['new', 'contact', 'interview', 'start_agreed', 'hired']);
    for (const c of CANDS) {
      await hrm.addCandidate(c);
      await hrm.moveCardTo(c.fullName, 'Контакт', 'contact');
      await hrm.moveCardTo(c.fullName, 'Співбесіда', 'interview');
      await hrm.moveCard(c.fullName, 'Вихід погоджено');
      await hrm.confirmStageDate(isoDay(1));
      await expect(hrm.column('start_agreed').locator('.hrm-card').filter({ hasText: c.fullName })).toBeVisible();
    }
    expect(table('HR_Onboarding').length).toBe(3);
    expect(table('HR_Onboarding').every((o) => o.status === 'Очікує виходу')).toBe(true);

    // 4. First start: 1 of 2 filled, the vacancy stays open.
    await hrm.openCandidateFromFunnel(CANDS[0].fullName);
    await hrm.confirmStartFromCandidate(isoDay(0));
    await hrm.expectToast('Вихід підтверджено');
    await hrm.closeModal(hrm.candCard);
    await expect(hrm.funnelSub).toContainText('1 із 2 місць заповнено');
    expect(vacancy().status).toBe('Відкрита');
    expect(Number(vacancy().slotsFilled)).toBe(1);
    expect(onbOf(CANDS[0].fullName).status).toBe('На адаптації');

    // 5. Second candidate does not show up: cancel the preboarding from the onboarding card.
    const cancelled = onbOf(CANDS[1].fullName);
    await hrm.openOnboarding(CANDS[1].fullName);
    await hrm.cancelPreboarding('Не вийшов на звʼязок');
    await hrm.expectToast('Передвихідну адаптацію скасовано');
    await expect(hrm.onbCard.locator('.hrm-app-h')).toContainText('Скасовано');
    expect(onbOf(CANDS[1].fullName).status).toBe('Скасовано');
    const tasks = table('HR_OnboardingTasks').filter((t) => t.onboardingId === cancelled.id);
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t) => t.status === 'Скасовано'), JSON.stringify(tasks.map((t) => t.status))).toBe(true);
    expect(Number(vacancy().slotsFilled)).toBe(1);
    expect(vacancy().status).toBe('Відкрита');
    await hrm.closeModal(hrm.onbCard);
    await hrm.openVacancies();
    await hrm.openVacancyTab('open');
    await expect(hrm.vacancyRow('Кухар')).toContainText('1 із 2 місць заповнено');

    // 6. Third start fills the last slot: 2 of 2, the vacancy is closed by hire.
    await hrm.openFunnelFor('Кухар');
    await hrm.openCandidateFromFunnel(CANDS[2].fullName);
    await hrm.confirmStartFromCandidate(isoDay(0));
    await hrm.expectToast('вакансію закрито наймом');
    await hrm.closeModal(hrm.candCard);
    expect(vacancy().status).toBe('Закрита наймом');
    expect(Number(vacancy().slotsFilled)).toBe(2);
    await hrm.openVacancies();
    await hrm.openVacancyTab('hired');
    await expect(hrm.vacancyRow('Кухар')).toContainText('2 із 2 місць заповнено');
    await hrm.openVacancyTab('open');
    await expect(hrm.vacancyRow('Кухар')).toHaveCount(0);
  });
});
