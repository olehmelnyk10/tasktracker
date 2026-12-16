'use strict';

// HRM scenario A (slide 15, expert flow): request -> HR approval -> recruiter funnel with a duplicate
// hint and the optional "Тестове" stage skipped -> one onboarding card -> start -> checklist ->
// completion warning -> dashboard KPIs equal their drill-down lists.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage, isoDay } = require('./pages/HrmPage');

const KPI_KEYS = ['openVacancies', 'closedByHire', 'onAdaptation', 'awaitingStart', 'startsInMonth', 'overdueTasks'];

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

async function expectKpisMatchDrill(hrm) {
  await hrm.openDashboard();
  await hrm.waitDashboardLoaded();
  const seen = {};
  for (const k of KPI_KEYS) {
    const d = await hrm.drill(k);
    expect(d.headCount, k + ' header').toBe(d.value);
    expect(d.rows, k + ' rows').toBe(d.value);
    seen[k] = d.value;
  }
  return seen;
}

test.describe('HRM scenario A: expert vacancy', () => {
  test('request -> vacancy -> funnel -> single onboarding -> start -> checklist -> dashboard', async ({ page }) => {
    test.setTimeout(90000);
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    // Existing profile in the base: the recruiter must get a duplicate hint for this phone.
    const old = sb.api.saveHrCandidate({ fullName: 'Петро Іваненко', phone: '+380671112233', email: 'petro@example.com', recruiterLogin: 'rec@x' }, 'hr@x');
    expect(old.ok, JSON.stringify(old)).toBe(true);

    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();

    // 1. Manager of Sales files an expert request.
    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await hrm.createRequest('expert', { position: 'Бухгалтер', slots: 1, city: 'Київ' });
    await hrm.expectToast('Заявку HR-Е-001 подано');
    await expect(hrm.requestRow('HR-Е-001')).toContainText('Нова');

    // 2. HR approves and assigns the recruiter; a vacancy opens with 0 of 1 filled.
    await relogin(auth, 'hr@x');
    await hrm.approveRequest('HR-Е-001', { recruiter: 'rec@x' });
    await expect(hrm.vacModal).toContainText('0 із 1 місця заповнено');
    await hrm.closeModal(hrm.vacModal);
    await expect(hrm.requestRow('HR-Е-001')).toContainText('Вакансію відкрито');

    // 3. Recruiter adds the candidate: duplicate hint, attach the existing profile instead of a copy.
    await relogin(auth, 'rec@x');
    await hrm.openFunnelFor('Бухгалтер');
    await hrm.startAddCandidate({ fullName: 'Петро Іваненко', phone: '+38 (067) 111-22-33' });
    const dup = hrm.candForm.locator('#hrCfDup .hrm-dup');
    await expect(dup).toContainText('Можливий дублікат кандидата');
    await expect(dup).toContainText('Петро Іваненко');
    await dup.getByRole('button', { name: 'Прикріпити до вакансії' }).click();
    await hrm.candForm.waitFor({ state: 'hidden' });
    await expect(hrm.funnelCard('Петро Іваненко')).toBeVisible();
    expect(sb.rows('HR_Candidates').slice(1).filter((r) => r[0]).length).toBe(1);

    // 4. Funnel: Новий -> Скринінг -> Співбесіда -> Офер (optional "Тестове" skipped).
    await hrm.moveCardTo('Петро Іваненко', 'Скринінг', 'screening');
    await hrm.moveCardTo('Петро Іваненко', 'Співбесіда', 'interview');
    await hrm.moveCardTo('Петро Іваненко', 'Офер', 'offer');
    await expect(hrm.column('test').locator('.hrm-card')).toHaveCount(0);

    // 5. Offer accepted -> exactly one onboarding card "Очікує виходу".
    await hrm.moveCard('Петро Іваненко', 'Офер прийнято');
    await hrm.confirmStageDate(isoDay(5));
    await hrm.expectToast('картку адаптації створено');
    await expect(hrm.column('offer_accepted').locator('.hrm-card').filter({ hasText: 'Петро Іваненко' })).toBeVisible();
    const onbRows = () => sb.rows('HR_Onboarding').slice(1).filter((r) => r[0]);
    expect(onbRows().length).toBe(1);

    // 6. Re-save of the offer and a planned-date change do not create duplicates.
    await hrm.openCandidateFromFunnel('Петро Іваненко');
    await hrm.candCard.getByRole('button', { name: 'Зберегти умови оферу' }).click();
    await hrm.expectToast('Умови оферу збережено');
    expect(onbRows().length).toBe(1);
    // The card re-renders after the offer save; retry until the move lands on the fresh render.
    await expect(async () => {
      await hrm.candCard.locator('#hrCdStage').selectOption({ label: 'Офер' });
      await hrm.candCard.getByRole('button', { name: 'Перемістити' }).click();
      await expect(hrm.candCard.getByRole('button', { name: 'Підтвердити прийняття оферу' })).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 10000 });
    await hrm.candCard.getByRole('button', { name: 'Підтвердити прийняття оферу' }).click();
    await hrm.confirmStageDate(isoDay(7));
    expect(onbRows().length).toBe(1);
    const hdr = sb.rows('HR_Onboarding')[0];
    expect(String(onbRows()[0][hdr.indexOf('plannedStartDate')])).toContain(isoDay(7));
    expect(String(onbRows()[0][hdr.indexOf('status')])).toBe('Очікує виходу');

    // 7. Confirm the start: "На адаптації", the only slot is filled, vacancy closed by hire.
    // The candidate card stays open after the stage-date modal.
    await expect(hrm.candCard).toBeVisible();
    await hrm.confirmStartFromCandidate(isoDay(0));
    await hrm.expectToast('вакансію закрито наймом');
    expect(String(onbRows()[0][hdr.indexOf('status')])).toBe('На адаптації');
    expect(onbRows().length).toBe(1);
    await hrm.closeModal(hrm.candCard);
    await hrm.openVacancies();
    await hrm.openVacancyTab('hired');
    await expect(hrm.vacancyRow('Бухгалтер')).toContainText('1 із 1 місця заповнено');

    // 8. Manager works the checklist and tries to complete with open required tasks.
    await relogin(auth, 'mgr@x');
    await hrm.openOnboarding('Петро Іваненко');
    await expect(hrm.onbCard.locator('.hrm-app-h')).toContainText('На адаптації');
    await expect(hrm.onbCard.locator('.hrm-app-h')).toContainText('Виконано 0 із 9');
    await hrm.toggleTask('Підготувати робоче місце', true);
    await expect(hrm.onbCard.locator('.hrm-app-h')).toContainText('Виконано 1 із 9');
    await hrm.toggleTask('Познайомити з командою', true);
    await expect(hrm.onbCard.locator('.hrm-app-h')).toContainText('Виконано 2 із 9');

    // 9. Dashboard (manager scope): every KPI equals its drill-down list.
    await hrm.closeModal(hrm.onbCard);
    const kpi = await expectKpisMatchDrill(hrm);
    expect(kpi.onAdaptation).toBe(1);
    expect(kpi.startsInMonth).toBe(1);
    expect(kpi.closedByHire).toBe(1);
    expect(kpi.openVacancies).toBe(0);
    expect(kpi.awaitingStart).toBe(0);
    // "До виходу" tasks were due yesterday; one of the two is still open.
    expect(kpi.overdueTasks).toBe(1);

    // 10. Completion with open required tasks warns; forcing completes the card.
    await hrm.openOnboarding('Петро Іваненко');
    await hrm.tryCompleteOnboarding('Адаптацію пройдено');
    await expect(hrm.prompt.locator('#hrPrWarn')).toContainText('Є незакриті обовʼязкові задачі (6)');
    await expect(hrm.prompt.locator('#hrPrOk')).toHaveText('Завершити попри відкриті задачі');
    expect(String(onbRows()[0][hdr.indexOf('status')])).toBe('На адаптації');
    await hrm.prompt.locator('#hrPrOk').click();
    await hrm.prompt.waitFor({ state: 'hidden' });
    await hrm.expectToast('відкритих обовʼязкових задач: 6');
    await expect(hrm.onbCard.locator('.hrm-app-h')).toContainText('Завершено');
    expect(String(onbRows()[0][hdr.indexOf('status')])).toBe('Завершено');

    // HR sees the same numbers in its own scope after completion.
    await hrm.closeModal(hrm.onbCard);
    await relogin(auth, 'hr@x');
    const kpiHr = await expectKpisMatchDrill(hrm);
    expect(kpiHr.onAdaptation).toBe(0);
    expect(kpiHr.startsInMonth).toBe(1);
    expect(kpiHr.overdueTasks).toBe(0);
  });
});
