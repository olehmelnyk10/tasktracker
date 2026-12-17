'use strict';

// Funnel responsiveness with a slow backend (Apps Script answers in seconds):
// a move shows on the board at once with a "saving" mark, then "saved";
// moves the server would refuse (skipping a required stage) are blocked before they are shown;
// the trigger-stage dialog shows that it is saving.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage, isoDay } = require('./pages/HrmPage');

const SHOTS = process.env.FUNNEL_SHOTS;

async function relogin(auth, login) {
  await auth.logout();
  await auth.login(login, 'p');
  await auth.expectLoggedIn();
}

test.describe('HRM funnel feedback under latency', () => {
  test('optimistic move with saving mark, blocked stage skip, busy stage-date button', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1500, height: 900 });
    const app = await attachHarness(page, hrmSeed());
    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();

    await auth.login('mgr@x', 'p');
    await auth.expectLoggedIn();
    await hrm.createRequest('mass', { facilityName: 'Академія поліції', position: 'Кухар', slots: 2 });
    await relogin(auth, 'hr@x');
    await hrm.approveRequest('HR-М-001', { recruiter: 'rec@x' });
    await hrm.closeModal(hrm.vacModal);
    await relogin(auth, 'rec@x');
    await hrm.openFunnelFor('Кухар');
    await hrm.addCandidate({ fullName: 'Оксана Кухарчук', phone: '+380501110001' });
    await hrm.addCandidate({ fullName: 'Ірина Третя', phone: '+380501110002' });

    app.setLatency(1500);
    const logStart = app.apiLog.length;

    // 1. Drag: the card lands in the new column at once and says it is saving, then saved.
    await hrm.funnelCard('Оксана Кухарчук').dragTo(hrm.column('contact'));
    const moved = hrm.column('contact').locator('.hrm-card').filter({ hasText: 'Оксана Кухарчук' });
    await expect(moved).toBeVisible({ timeout: 500 });
    await expect(moved).toHaveClass(/is-saving/, { timeout: 500 });
    await expect(moved.locator('.hrm-save-ind')).toHaveText('Зберігається…');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/saving.png` });
    await expect(moved).toHaveClass(/is-saved/, { timeout: 4000 });
    await expect(moved.locator('.hrm-save-ind')).toHaveText('✓ Збережено');
    await expect(moved).not.toHaveClass(/is-saved/, { timeout: 4000 });
    await expect(moved).toHaveAttribute('aria-busy', 'false');
    // The move reply carries the updated row, so no bootstrap reload follows.
    const after = app.apiLog.slice(logStart).map((c) => c.fn).filter((fn) => fn !== 'checkCandidateDuplicate');
    expect(after).toEqual(['moveCandidateStage']);
    // Facilities came once with a version; later bootstraps send it back instead of downloading the list.
    const boots = app.apiLog.filter((c) => c.fn === 'getHrmBootstrap');
    expect(boots.length).toBeGreaterThan(1);
    expect(boots[boots.length - 1].p.facVer).toBeTruthy();

    // 2. A required stage cannot be skipped: not offered in the select, column dimmed while dragging.
    const opts = await hrm.funnelCard('Ірина Третя').locator('select.hrm-card-sel option').allInnerTexts();
    expect(opts).toEqual(['Перемістити на…', 'Контакт']);
    const src = await hrm.funnelCard('Ірина Третя').boundingBox();
    const dst = await hrm.column('interview').boundingBox();
    await page.mouse.move(src.x + 20, src.y + 10);
    await page.mouse.down();
    await page.mouse.move(src.x + 60, src.y + 30, { steps: 5 });
    await page.mouse.move(dst.x + 40, dst.y + 60, { steps: 10 });
    await expect(hrm.column('interview')).toHaveClass(/hrm-nodrop/);
    await expect(hrm.column('start_agreed')).toHaveClass(/hrm-nodrop/);
    await expect(hrm.column('contact')).not.toHaveClass(/hrm-nodrop/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/nodrop.png` });
    await page.mouse.up();
    await expect(hrm.column('new').locator('.hrm-card').filter({ hasText: 'Ірина Третя' })).toBeVisible();
    await expect(page.locator('.hrm-nodrop')).toHaveCount(0);

    // 3. Trigger stage: the confirm button shows progress while the onboarding card is created.
    await hrm.moveCardTo('Оксана Кухарчук', 'Співбесіда', 'interview');
    await hrm.moveCard('Оксана Кухарчук', 'Вихід погоджено');
    await hrm.stageDate.waitFor({ state: 'visible' });
    await hrm.stageDate.locator('#hrSdDate').fill(isoDay(3));
    const ok = hrm.stageDate.locator('#hrSdOk');
    await ok.click();
    await expect(ok).toBeDisabled();
    await expect(ok).toHaveText('Збереження…');
    await hrm.stageDate.waitFor({ state: 'hidden', timeout: 6000 });
    await expect(hrm.column('start_agreed').locator('.hrm-card').filter({ hasText: 'Оксана Кухарчук' })).toBeVisible();
  });
});
