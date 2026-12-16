'use strict';

// HRM scenario C: HR maintains checklist templates and HR-section KB articles (draft -> published),
// and a manager of another department gets no candidate data through any channel: registry,
// search, deep links #hrm-cand= / #hrm-vac=, dashboard CSV export or a draft KB article.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { HRM_USERS, hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { InfoPage } = require('./pages/InfoPage');
const { HrmPage } = require('./pages/HrmPage');

const NO_ACCESS = 'Не знайдено або немає доступу';

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

function table(sb, name) {
  const rows = sb.rows(name);
  const h = rows[0];
  return rows.slice(1).filter((r) => r[0]).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}

test.describe('HRM scenario C: templates, KB and cross-department isolation', () => {
  test('HR adds a checklist template', async ({ page }) => {
    const app = await attachHarness(page, hrmSeed());
    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();
    await auth.login('hr@x', 'p');
    await auth.expectLoggedIn();

    await hrm.openTemplates();
    await hrm.createTemplate({
      name: 'Кухар - заклад',
      position: 'Кухар',
      items: [{ blockName: 'Перший день', title: 'Видати санітарну книжку', role: 'HR', required: true }]
    });
    await expect(hrm.tplModal).toContainText('Кухар - заклад');
    const tpl = table(app.sandbox, 'HR_ChecklistTemplates').find((t) => t.name === 'Кухар - заклад');
    expect(tpl, 'template row').toBeTruthy();
    expect(String(tpl.items)).toContain('Видати санітарну книжку');
  });

  test('HR-section KB article: draft hidden from another manager, published is read-only for them', async ({ page }) => {
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    const auth = new AuthPage(page);
    const info = new InfoPage(page);
    const hrm = new HrmPage(page);
    await app.open();

    // HR writes a draft in the "Адаптація" section.
    await auth.login('hr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('База знань');
    await info.openNewRecord();
    await info.fillRecordForm({ heading: 'Регламент першого дня', category: 'Адаптація', content: 'Чернетка для HR' });
    await info.modal.locator('#iSt').selectOption('Чернетка');
    await info.submitRecord();
    await expect(info.recordItem('Регламент першого дня')).toBeVisible();
    const rec = table(sb, 'InfoRecords').find((r) => r.heading === 'Регламент першого дня');
    expect(rec, 'saved KB row').toBeTruthy();
    const kbId = String(rec.id);

    // Manager of another department: the draft is neither listed nor reachable by link.
    await relogin(auth, 'mgr2@x');
    await auth.navigateTo('База знань');
    await expect(info.section.locator('#infList')).not.toContainText('Регламент першого дня');
    await hrm.gotoHash('#info=' + kbId);
    await hrm.expectToast(NO_ACCESS);
    await expect(page.locator('#mInfoView, #mInfo').filter({ hasText: 'Чернетка для HR' })).toHaveCount(0);

    // HR publishes it.
    await relogin(auth, 'hr@x');
    await auth.navigateTo('База знань');
    await info.openEditRecord('Регламент першого дня');
    await info.modal.locator('#iSt').selectOption('Опубліковано');
    await info.submitRecord();

    // Now the manager reads it but cannot edit an HR-section article.
    await relogin(auth, 'mgr2@x');
    await auth.navigateTo('База знань');
    const item = info.recordItem('Регламент першого дня');
    await expect(item).toBeVisible();
    await expect(item.getByRole('button', { name: 'Ред' })).toHaveCount(0);
  });

  test('manager of another department sees no candidate data through any channel', async ({ page }) => {
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    // Sales vacancy with a candidate, seeded through the API (same server code as the UI path).
    const req = sb.api.saveHrRequest({ type: 'expert', position: 'Секретна вакансія', slots: 1, city: 'Київ' }, 'mgr@x');
    expect(req.ok, JSON.stringify(req)).toBe(true);
    const ap = sb.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec@x' }, 'hr@x');
    expect(ap.ok, JSON.stringify(ap)).toBe(true);
    const cand = sb.api.saveHrCandidate({ fullName: 'Таємний Кандидат', phone: '+380509998877', email: 'secret@example.com', vacancyId: ap.vacancyId }, 'rec@x');
    expect(cand.ok, JSON.stringify(cand)).toBe(true);
    const candId = table(sb, 'HR_Candidates').find((c) => c.fullName === 'Таємний Кандидат').id;
    const vacId = ap.vacancyId;

    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();
    await auth.login('mgr2@x', 'p');
    await auth.expectLoggedIn();

    // Registry and search.
    await hrm.openCandidates();
    await expect(hrm.candList).not.toContainText('Таємний Кандидат');
    await page.locator('#hrCandSr').fill('Таємний');
    await expect(hrm.candList).not.toContainText('Таємний Кандидат');
    await page.locator('#hrCandSr').fill('0509998877');
    await expect(hrm.candList).not.toContainText('Таємний Кандидат');
    await hrm.openVacancies();
    await expect(hrm.vacList).not.toContainText('Секретна вакансія');

    // Deep links.
    await hrm.gotoHash('#hrm-cand=' + candId);
    await hrm.expectToast(NO_ACCESS);
    await expect(hrm.candCard).toBeHidden();
    await hrm.gotoHash('#hrm-vac=' + vacId);
    await expect(hrm.toasts.getByText(NO_ACCESS)).toHaveCount(2);
    await expect(hrm.vacModal).toBeHidden();

    // Dashboard KPIs and CSV export.
    await hrm.openDashboard();
    await hrm.waitDashboardLoaded();
    expect(await hrm.kpiValue('openVacancies')).toBe(0);
    const csv = await hrm.exportCsv();
    expect(csv.name).toMatch(/^HR_dashboard_.*\.csv$/);
    expect(csv.text).not.toContain('Секретна вакансія');
    expect(csv.text).not.toContain('Таємний Кандидат');
    expect(csv.text).not.toContain('0509998877');

    // Positive control: HR's export of the same data contains the vacancy.
    await relogin(auth, 'hr@x');
    await hrm.openDashboard();
    await hrm.waitDashboardLoaded();
    expect(await hrm.kpiValue('openVacancies')).toBe(1);
    const hrCsv = await hrm.exportCsv();
    expect(hrCsv.text).toContain('Секретна вакансія');
  });
  test('same-department manager sees the vacancy but candidates only after becoming their interviewer', async ({ page }) => {
    const users = HRM_USERS.concat([{ login: 'mgr3@x', name: 'Керівник Продажів 2', dept: 'Sales', role: 'Керівник' }]);
    const app = await attachHarness(page, hrmSeed({ users }));
    const sb = app.sandbox;
    // Sales vacancy filed by mgr@x (the customer) with two candidates.
    const req = sb.api.saveHrRequest({ type: 'expert', position: 'Менеджер з продажу', slots: 1, city: 'Київ' }, 'mgr@x');
    expect(req.ok, JSON.stringify(req)).toBe(true);
    const ap = sb.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec@x' }, 'hr@x');
    expect(ap.ok, JSON.stringify(ap)).toBe(true);
    const c1 = sb.api.saveHrCandidate({ fullName: 'Перший Кандидат', phone: '+380501112233', vacancyId: ap.vacancyId }, 'rec@x');
    const c2 = sb.api.saveHrCandidate({ fullName: 'Другий Кандидат', phone: '+380504445566', vacancyId: ap.vacancyId }, 'rec@x');
    expect(c1.ok && c2.ok).toBe(true);
    const cands = table(sb, 'HR_Candidates');
    const id1 = cands.find((c) => c.fullName === 'Перший Кандидат').id;

    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();
    await auth.login('mgr3@x', 'p');
    await auth.expectLoggedIn();

    // The vacancy is visible, its funnel is empty with an explanation.
    await hrm.openFunnelFor('Менеджер з продажу');
    await expect(page.locator('#hrFunEmpty')).toHaveText('Кандидати видно замовнику та інтервʼюерам');
    await expect(hrm.funnelBoard.locator('.hrm-card[data-app]')).toHaveCount(0);
    await hrm.gotoHash('#hrm-vac=' + ap.vacancyId);
    await expect(hrm.vacModal).toBeVisible();
    await expect(hrm.vacModal.locator('#hrVcCandHidden')).toHaveText('Кандидати видно замовнику та інтервʼюерам');
    await hrm.closeModal(hrm.vacModal);

    // Candidate registry and deep link.
    await hrm.openCandidates();
    await expect(hrm.candList).not.toContainText('Перший Кандидат');
    await hrm.gotoHash('#hrm-cand=' + id1);
    await hrm.expectToast(NO_ACCESS);
    await expect(hrm.candCard).toBeHidden();

    // Recruiter names mgr3 as interviewer of the second candidate only.
    const mv = sb.api.moveCandidateStage(c2.applicationId, 'screening', { interviewers: ['mgr3@x'] }, 'rec@x');
    expect(mv.ok, JSON.stringify(mv)).toBe(true);
    await relogin(auth, 'mgr3@x');
    await hrm.openFunnelFor('Менеджер з продажу');
    await expect(hrm.funnelCard('Другий Кандидат')).toBeVisible();
    await expect(hrm.funnelCard('Перший Кандидат')).toHaveCount(0);

    // Positive control: the customer sees both candidates.
    await relogin(auth, 'mgr@x');
    await hrm.openFunnelFor('Менеджер з продажу');
    await expect(hrm.funnelCard('Перший Кандидат')).toBeVisible();
    await expect(hrm.funnelCard('Другий Кандидат')).toBeVisible();
  });

  test('HR-section access: HR limits who sees and edits the section, a recruiter then creates there', async ({ page }) => {
    const app = await attachHarness(page, hrmSeed());
    const auth = new AuthPage(page);
    const info = new InfoPage(page);
    await app.open();

    // HR publishes an article without its own access settings.
    await auth.login('hr@x', 'p');
    await auth.expectLoggedIn();
    await auth.navigateTo('База знань');
    await info.openNewRecord();
    await info.fillRecordForm({ heading: 'Скрипт скринінгу', category: 'Рекрутинг', content: 'Питання для дзвінка' });
    await info.submitRecord();
    await expect(info.recordItem('Скрипт скринінгу')).toBeVisible();

    // Section "Рекрутинг": visible to HR and recruiters, editable by recruiters.
    await info.section.locator('#infSecTabs').getByRole('button', { name: /^Рекрутинг/ }).click();
    await info.section.locator('#kbSecBtn').click();
    const m = page.locator('#mKbSec');
    await expect(m).toBeVisible();
    await m.locator('#kbSecVis').getByLabel('HR', { exact: true }).check();
    await m.locator('#kbSecVis').getByLabel('Рекрутер').check();
    await m.locator('#kbSecEdr').getByLabel('Рекрутер').check();
    await m.getByRole('button', { name: 'Зберегти' }).click();
    await expect(m).toBeHidden();
    const stored = app.sandbox.rows('Settings').find((r) => r[0] === 'KB_SECTION_ACCESS');
    expect(JSON.parse(stored[1])['Рекрутинг']).toEqual({ viewRoles: ['HR', 'Рекрутер'], editRoles: ['Рекрутер'] });

    // An employee outside the section no longer sees the article.
    await relogin(auth, 'ann@x');
    await auth.navigateTo('База знань');
    await expect(info.section.locator('#infList')).not.toContainText('Скрипт скринінгу');

    // The recruiter sees it, may edit it and may create a new article in the section.
    await relogin(auth, 'rec@x');
    await auth.navigateTo('База знань');
    const item = info.recordItem('Скрипт скринінгу');
    await expect(item).toBeVisible();
    await expect(item.getByRole('button', { name: 'Ред' })).toHaveCount(1);
    await info.openNewRecord();
    await info.fillRecordForm({ heading: 'Шаблон вакансії', category: 'Рекрутинг', content: 'Опис' });
    await info.submitRecord();
    await expect(info.recordItem('Шаблон вакансії')).toBeVisible();
  });
});
