'use strict';

// Offer files in the "Умови оферу" panel: upload via the dedicated button and via saving offer terms,
// isolate from the general "Документи" section, delete one file, and keep the remaining file after reload.
const { test, expect } = require('@playwright/test');
const { attachHarness } = require('./helpers/e2e-harness');
const { hrmSeed } = require('./helpers/hrm-seed');
const { AuthPage } = require('./pages/AuthPage');
const { HrmPage } = require('./pages/HrmPage');

test.describe('HRM offer files', () => {
  test('attaches multiple offer files in Умови оферу without duplicating into Документи', async ({ page }) => {
    test.setTimeout(90000);
    const app = await attachHarness(page, hrmSeed());
    const sb = app.sandbox;

    // Seed an expert vacancy and candidate at the "Офер" stage.
    const req = sb.api.saveHrRequest({ type: 'expert', position: 'Бухгалтер', slots: 1, city: 'Київ' }, 'mgr@x');
    expect(req.ok, JSON.stringify(req)).toBe(true);
    const ap = sb.api.reviewHrRequest(req.id, 'approve', { recruiterLogin: 'rec@x' }, 'hr@x');
    expect(ap.ok, JSON.stringify(ap)).toBe(true);
    const cand = sb.api.saveHrCandidate({ fullName: 'Ірина Коваль', phone: '+380671234567', vacancyId: ap.vacancyId }, 'rec@x');
    expect(cand.ok, JSON.stringify(cand)).toBe(true);
    for (const st of ['screening', 'interview', 'offer']) {
      expect(sb.api.moveCandidateStage(cand.applicationId, st, {}, 'rec@x').ok).toBe(true);
    }

    const auth = new AuthPage(page);
    const hrm = new HrmPage(page);
    await app.open();
    await auth.login('rec@x', 'p');
    await auth.expectLoggedIn();

    await hrm.openFunnelFor('Бухгалтер');
    await hrm.openCandidateFromFunnel('Ірина Коваль');

    const offerSec = hrm.candCard.locator('#hrCdOfferFiles');
    await expect(offerSec).toBeVisible();
    await expect(offerSec).toContainText('Файли оферу не прикріплені');

    // 1. Attach first file via the dedicated button.
    await offerSec.locator('#hrCdOfFiles').setInputFiles({
      name: 'offer-draft.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 offer1')
    });
    await offerSec.getByRole('button', { name: 'Прикріпити файл' }).click();
    await hrm.expectToast('Файл оферу прикріплено');
    await expect(offerSec.locator('.hrm-file')).toHaveCount(1);
    await expect(offerSec).toContainText('offer-draft.pdf');
    await expect(hrm.candCard.locator('#hrCdFiles .hrm-file')).toHaveCount(0);

    // 2. Pick a second file and click "Зберегти умови оферу": both terms and file are saved.
    await hrm.candCard.locator('#hrCdOfSt').selectOption('Надіслано');
    await hrm.candCard.locator('#hrCdOfT').fill('Оклад 35 000 грн');
    await offerSec.locator('#hrCdOfFiles').setInputFiles({
      name: 'offer-signed.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('jpg-signed')
    });
    await hrm.candCard.getByRole('button', { name: 'Зберегти умови оферу' }).click();
    await hrm.expectToast('файли прикріплено');
    await expect(offerSec.locator('.hrm-file')).toHaveCount(2);
    await expect(offerSec).toContainText('offer-signed.jpg');
    await expect(hrm.candCard.locator('#hrCdFiles .hrm-file')).toHaveCount(0);

    const fileRows = () => sb.rows('HR_CandidateFiles').slice(1);
    expect(fileRows().length).toBe(2);
    const hdr = sb.rows('HR_CandidateFiles')[0];
    expect(fileRows().every(r => r[hdr.indexOf('kind')] === 'Офер' && r[hdr.indexOf('applicationId')] === cand.applicationId)).toBe(true);

    // 3. Delete one offer file and verify persistence after closing & reopening the modal.
    page.once('dialog', d => d.accept());
    await offerSec.locator('.hrm-file').filter({ hasText: 'offer-draft.pdf' }).locator('button').click();
    await expect(offerSec.locator('.hrm-file')).toHaveCount(1);
    await expect(offerSec).not.toContainText('offer-draft.pdf');
    await expect(offerSec).toContainText('offer-signed.jpg');

    await hrm.closeModal(hrm.candCard);
    await hrm.openCandidateFromFunnel('Ірина Коваль');
    await expect(hrm.candCard.locator('#hrCdOfferFiles .hrm-file')).toHaveCount(1);
    await expect(hrm.candCard.locator('#hrCdOfferFiles')).toContainText('offer-signed.jpg');
  });
});
