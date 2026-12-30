'use strict';

// Full RBAC & UI walkthrough across every HRM role from Section 6 of the spec:
// HR, Recruiter (assigned vs unassigned), Directorate (company-wide read-only oversight),
// Customer-Manager, Same-dept non-evaluator Manager, Other-dept Manager,
// Non-manager Interviewer (brief visible, salaryRange & request hidden, feedback writable),
// Mentor (own tasks only), Newcomer (own tasks only, HR result hidden), Plain Employee,
// plus live DD.MM.YYYY digit mask and dark-themed Facility combobox.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { HRM_USERS, hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage } = require('./pages/HrmPage');

const USERS = HRM_USERS.concat([
  { login: 'rec2@x', name: 'Рекрутер Другий', dept: 'HR', role: 'Співробітник', recruiterAccess: true },
  { login: 'dir@x', name: 'Директор Ярослав', dept: 'Керівництво', role: 'Дирекція' },
  { login: 'mgr_same@x', name: 'Інший Керівник Продажів', dept: 'Sales', role: 'Керівник' },
  { login: 'mentor@x', name: 'Наставник Віктор', dept: 'Sales', role: 'Співробітник' },
  { login: 'newbie@x', name: 'Новачок Тарас', dept: 'Sales', role: 'Співробітник' },
  { login: 'plain@x', name: 'Звичайний Працівник', dept: 'Logistics', role: 'Співробітник' }
]);

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

test.describe('HRM full role matrix & UI polish', () => {
  test('enforces Section 6 RBAC across all 10 roles, live DD.MM.YYYY mask, and facility combobox', async ({ page }) => {
    test.setTimeout(120000);
    const app = await attachHarness(page, hrmSeed({ users: USERS }));
    const sb = app.sandbox;
    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();

    // 0. Admin logs in first so we also verify #pc-admin & #addAnnBtn do NOT leak after logout -> Manager/HR/Directorate
    await auth.login('admin@x', 'p');
    await auth.expectLoggedIn();
    await expect(page.locator('#pc-admin')).toBeVisible();

    // 1. Customer-Manager (mgr@x) creates an expert request typing bare digits into desiredStartDate
    await relogin(auth, 'mgr@x');
    await expect(page.locator('#pc-admin')).toBeHidden();
    await expect(page.locator('#addAnnBtn')).toBeHidden();
    await hrm.openRequests();
    await page.locator('#hrReqAddBtn').click();
    await hrm.typeModal.waitFor({ state: 'visible' });
    // First check Mass form facility combobox dropdown & autofill
    await hrm.typeModal.locator('.hrm-type').filter({ hasText: 'Масовий підбір' }).click();
    await hrm.reqForm.waitFor({ state: 'visible' });
    const facInp = hrm.reqForm.locator('#hrRf_facilityName');
    await facInp.click();
    await facInp.type('Академія');
    await expect(hrm.reqForm.locator('#hrRfFacDrop')).toBeVisible();
    await hrm.reqForm.locator('#hrRfFacItems .emp-mgr-opt').filter({ hasText: 'Академія поліції' }).first().click();
    await expect(hrm.reqForm.locator('#hrRfFacBadge')).toHaveText(/з довідника/i);
    await expect(hrm.reqForm.locator('#hrRf_city')).toHaveValue(''); // "Інші заклади" not leaked into city
    await hrm.closeModal(hrm.reqForm);

    // Submit expert request with bare-digit live date mask: "25012027" -> "25.01.2027"
    await page.locator('#hrReqAddBtn').click();
    await hrm.typeModal.locator('.hrm-type').filter({ hasText: 'Експертна вакансія' }).click();
    await hrm.reqForm.waitFor({ state: 'visible' });
    await hrm.reqForm.locator('#hrRf_position').fill('Фінансовий аналітик');
    await hrm.reqForm.locator('#hrRf_city').fill('Київ');
    await hrm.reqForm.locator('#hrRf_salaryRange').fill('40 000 - 50 000 грн');
    await hrm.reqForm.locator('#hrRf_duties').fill('Бюджетування та управлінська звітність');
    await hrm.reqForm.locator('#hrRf_requirements').fill('Excel, Power BI, досвід 2+ роки');
    const dsInp = hrm.reqForm.locator('#hrRf_desiredStartDate');
    await dsInp.click();
    await dsInp.type('25012027');
    await expect(dsInp).toHaveValue('25.01.2027');
    await hrm.reqForm.locator('#hrRfSubmit').click();
    await hrm.reqForm.waitFor({ state: 'hidden' });

    // 2. HR approves request, assigns rec@x; rec@x adds candidate + private note + interviewer bob@x
    await relogin(auth, 'hr@x');
    await expect(page.locator('#pc-admin')).toBeHidden();
    await hrm.approveRequest('HR-Е-001', { recruiter: 'rec@x' });
    await expect(hrm.vacModal.locator('#hrVc_duties')).toHaveValue('Бюджетування та управлінська звітність');
    await expect(hrm.vacModal.locator('#hrVc_requirements')).toHaveValue('Excel, Power BI, досвід 2+ роки');
    await hrm.closeModal(hrm.vacModal);

    await relogin(auth, 'rec@x');
    // Pure recruiter: no "Всі рекрутери" dropdowns, no Admin tab
    await expect(page.locator('#pc-admin')).toBeHidden();
    await hrm.openVacancies();
    await expect(page.locator('#hrVacFR')).toBeHidden();
    await hrm.openFunnelFor('Фінансовий аналітик');
    await hrm.addCandidate({ fullName: 'Тарас Новаченко', phone: '+380671234567', email: 'taras@example.com' });
    await hrm.moveCardTo('Тарас Новаченко', 'Скринінг', 'screening');
    await hrm.moveCardTo('Тарас Новаченко', 'Співбесіда', 'interview');

    // Add bob@x (plain Співробітник) as candidate interviewer & add private recruiter note
    const appRow = sb.rows('HR_CandidateVacancies')[1];
    const appId = appRow[0];
    const candId = appRow[1];
    const vacId = appRow[2];
    expect(sb.api.moveCandidateStage(appId, 'interview', {
      interviewers: ['bob@x'],
      salaryExpectation: '48 000 грн',
      offerTerms: '45 000 грн на руки'
    }, 'rec@x').ok).toBe(true);
    expect(sb.api.addCandidateNote(candId, { type: 'Дзвінок', text: 'Секретна нотатка рекрутера' }, 'rec@x').ok).toBe(true);

    // 3. Unassigned Recruiter (rec2@x): sees 0 requests, 0 vacancies, 0 candidates
    await relogin(auth, 'rec2@x');
    await hrm.openRequests();
    await expect(hrm.reqList.locator('tr')).toHaveCount(0);
    await hrm.openVacancies();
    await expect(hrm.vacList.locator('tr')).toHaveCount(0);
    await hrm.openCandidates();
    await expect(hrm.candList.locator('tr')).toHaveCount(0);

    // 4. Non-manager Interviewer (bob@x, Співробітник):
    //    - Does NOT see manager's internal Request in Заявки
    //    - Sees Vacancy brief (duties/requirements) on Vacancy card, but salaryRange is masked!
    //    - Sees Candidate masked (no phone/email/salary/notes), CAN submit interview feedback!
    await relogin(auth, 'bob@x');
    // Spec: only managers / HR create requests, so the "Заявки" section is hidden for staff;
    // getAppData meHasSelection shows "Вакансії" / "Кандидати" before the HRM bootstrap.
    await expect(page.locator('#pc-hrreq')).toBeHidden();
    await expect(page.locator('#pc-hrvac')).toBeVisible();
    await expect(page.locator('#pc-hrcand')).toBeVisible();
    await hrm.openVacancies();
    await hrm.vacancyRow('Фінансовий аналітик').click();
    await hrm.vacModal.waitFor({ state: 'visible' });
    await expect(hrm.vacModal).toContainText('Бюджетування та управлінська звітність');
    await expect(hrm.vacModal).toContainText('Excel, Power BI, досвід 2+ роки');
    await expect(hrm.vacModal).not.toContainText('40 000 - 50 000 грн');
    await expect(hrm.vacModal).toContainText('доступ за роллю');
    await expect(hrm.vacModal.locator('#hrVcSave')).toBeHidden();
    await hrm.closeModal(hrm.vacModal);

    await hrm.openCandidates();
    await expect(hrm.candList).not.toContainText('0671234567');
    await hrm.candList.locator('tr').filter({ hasText: 'Тарас Новаченко' }).click();
    await hrm.candCard.waitFor({ state: 'visible' });
    await expect(hrm.candCard).not.toContainText('taras@example.com');
    await expect(hrm.candCard).not.toContainText('48 000 грн');
    await expect(hrm.candCard).not.toContainText('Секретна нотатка рекрутера');
    await hrm.candCard.locator('#hrCdScore').selectOption('5');
    await hrm.candCard.locator('#hrCdFb').fill('Сильний аналітик, рекомендую');
    await hrm.candCard.getByRole('button', { name: 'Зберегти фідбек' }).click();
    await hrm.expectToast('Фідбек збережено');
    await hrm.closeModal(hrm.candCard);

    // 5. Same-dept non-evaluator Manager (mgr_same@x): sees Vacancy card with hint, sees 0 candidates
    await relogin(auth, 'mgr_same@x');
    await hrm.openVacancies();
    await expect(hrm.vacList.locator('tr')).toHaveCount(1);
    await hrm.openCandidates();
    await expect(hrm.candList.locator('tr')).toHaveCount(0);

    // 6. Other-dept Manager (mgr2@x) & Plain Employee (plain@x): total isolation
    await relogin(auth, 'mgr2@x');
    await hrm.openVacancies();
    await expect(hrm.vacList.locator('tr')).toHaveCount(0);
    await hrm.openCandidates();
    await expect(hrm.candList.locator('tr')).toHaveCount(0);

    await relogin(auth, 'plain@x');
    for (const tab of ['hrreq', 'hrdash', 'hrvac', 'hrcand', 'hronb', 'admin']) {
      await expect(page.locator('#pc-' + tab)).toBeHidden();
    }
    await expect(page.locator('#sb-hrm-lbl')).toBeHidden();
    // A pasted link to an HRM section falls back to "Мої завдання" instead of an empty HRM page.
    await page.evaluate(() => goTab('hrreq'));
    await expect(page.locator('#tab-hrreq')).toBeHidden();
    await expect(page.locator('#tab-exec')).toBeVisible();

    // 7. Directorate (dir@x): company-wide oversight (sees vacancy & candidate masked, read-only on feedback!)
    await relogin(auth, 'dir@x');
    await hrm.openCandidates();
    await hrm.candList.locator('tr').filter({ hasText: 'Тарас Новаченко' }).click();
    await hrm.candCard.waitFor({ state: 'visible' });
    await expect(hrm.candCard).toContainText('Сильний аналітик, рекомендую');
    await expect(hrm.candCard).not.toContainText('0671234567');
    await expect(hrm.candCard).not.toContainText('Секретна нотатка рекрутера');
    await expect(hrm.candCard.locator('#hrCdFb')).toHaveCount(0); // Read-only for oversight Дирекція!
    await hrm.closeModal(hrm.candCard);

    // 8. Move candidate to Onboarding -> Start -> bind Mentor (mentor@x) & Newcomer (newbie@x)
    expect(sb.api.moveCandidateStage(appId, 'offer', {}, 'rec@x').ok).toBe(true);
    const off = sb.api.moveCandidateStage(appId, 'offer_accepted', {
      plannedStartDate: '2026-12-20',
      mentorLogin: 'mentor@x'
    }, 'rec@x');
    expect(off.ok).toBe(true);
    expect(sb.api.confirmCandidateStart(off.onboardingId, '2026-12-20', false, 'hr@x').ok).toBe(true);
    expect(sb.api.updateHrOnboarding(off.onboardingId, { employeeLogin: 'newbie@x' }, 'hr@x').ok).toBe(true);

    // 9. Mentor (mentor@x): sees Адаптація immediately on login, sees ONLY mentor tasks, can tick own task
    await relogin(auth, 'mentor@x');
    await expect(page.locator('#pc-hronb')).toBeVisible();
    await expect(page.locator('#pc-hrreq')).toBeHidden();
    await expect(page.locator('#pc-hrvac')).toBeHidden();
    await expect(page.locator('#pc-hrcand')).toBeHidden();
    await hrm.openOnboardingList();
    await expect(page.locator('#hrOnbTpl')).toBeHidden();
    await hrm.openOnboarding('Тарас Новаченко');
    await expect(hrm.onbCard).toContainText('Ви бачите лише задачі наставника');
    await expect(hrm.onbCard).not.toContainText('Створити облікові записи та доступи'); // Sysadmin task hidden
    await expect(hrm.onbCard.getByRole('button', { name: 'Завершити адаптацію' })).toHaveCount(0);
    const mentorCheckbox = hrm.onbCard.locator('.hrm-task input[type="checkbox"]').first();
    await expect(mentorCheckbox).toBeEnabled();
    await mentorCheckbox.check();
    await hrm.closeModal(hrm.onbCard);

    // 10. Newcomer (newbie@x): while active, ticks own task; after completion, still sees Адаптація & HR result stays hidden
    await relogin(auth, 'newbie@x');
    await expect(page.locator('#pc-hronb')).toBeVisible();
    await hrm.openOnboardingList();
    await hrm.openOnboarding('Тарас Новаченко');
    await expect(hrm.onbCard).toContainText('Ви бачите лише власні задачі адаптації');
    await expect(hrm.onbCard).toContainText('Пройти посадові інструкції');
    await expect(hrm.onbCard).not.toContainText('Створити облікові записи та доступи');
    const newbieCheckbox = hrm.onbCard.locator('.hrm-task input[type="checkbox"]').first();
    await expect(newbieCheckbox).toBeEnabled();
    await newbieCheckbox.check();
    await hrm.closeModal(hrm.onbCard);

    expect(sb.api.completeOnboarding(off.onboardingId, 'Службовий висновок HR: випробувальний пройдено', true, 'hr@x').ok).toBe(true);
    await relogin(auth, 'newbie@x');
    await expect(page.locator('#pc-hronb')).toBeVisible();
    await hrm.openOnboardingList();
    await page.locator('#hrOnbTabs [data-onb-tab="done"]').click();
    await hrm.openOnboarding('Тарас Новаченко');
    await expect(hrm.onbCard).not.toContainText('Службовий висновок HR');
    await hrm.closeModal(hrm.onbCard);
  });

  test('syncs facility, address, schedule, contact, conditions from Request to Vacancy for recruiter and HR', async ({ page }) => {
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;
    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);

    const req = sb.api.saveHrRequest({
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
    }, 'mgr@x');
    expect(req.ok).toBe(true);
    const ap = sb.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec@x' }, 'hr@x');
    expect(ap.ok).toBe(true);

    await app.open();
    await auth.login('rec@x', 'p');
    await auth.expectLoggedIn();

    await hrm.openVacancies();
    await expect(hrm.vacList).toContainText('вул. Межова 22');
    await hrm.vacancyRow('Кухар').click();
    await hrm.vacModal.waitFor({ state: 'visible' });
    await expect(hrm.vacModal).toContainText('Школа №34');
    await expect(hrm.vacModal).toContainText('вул. Межова 22');
    await expect(hrm.vacModal).toContainText('Пн-Пт 7:00-16:00');
    await expect(hrm.vacModal).toContainText('Біньковська Олена');
    await expect(hrm.vacModal).toContainText('ЗП 1600 за зміну');
    await hrm.closeModal(hrm.vacModal);

    // HR edits address & conditions inside Vacancy -> synced back to Request
    await relogin(auth, 'hr@x');
    await hrm.openVacancies();
    await hrm.vacancyRow('Кухар').click();
    await hrm.vacModal.waitFor({ state: 'visible' });
    await hrm.vacModal.locator('#hrVc_address').fill('вул. Межова 99');
    await hrm.vacModal.locator('#hrVc_conditions').fill('ЗП 1800 за зміну');
    await hrm.vacModal.locator('#hrVcSave').click();
    await hrm.vacModal.waitFor({ state: 'hidden' });

    const rAfter = sb.api.getHrmRequest(req.id, 'hr@x').request;
    expect(rAfter.address).toBe('вул. Межова 99');
    expect(rAfter.conditions).toBe('ЗП 1800 за зміну');
  });
});
