'use strict';

const { expect } = require('@playwright/test');

// Page Object for the HRM module: requests, vacancies, funnel, candidates, onboarding,
// checklist templates and the HR dashboard. Selectors follow index.html (hrm* render functions).
class HrmPage {
  constructor(page) {
    this.page = page;
    this.toasts = page.locator('#toasts');
    // modals
    this.typeModal = page.locator('#mHrType');
    this.reqForm = page.locator('#mHrReqForm');
    this.reqView = page.locator('#mHrReqView');
    this.vacModal = page.locator('#mHrVac');
    this.candForm = page.locator('#mHrCandForm');
    this.candCard = page.locator('#mHrCand');
    this.stageDate = page.locator('#mHrStageDate');
    this.startModal = page.locator('#mHrStart');
    this.prompt = page.locator('#mHrPrompt');
    this.onbCard = page.locator('#mHrOnb');
    this.tplModal = page.locator('#mHrTpl');
    // lists
    this.reqList = page.locator('#hrReqList');
    this.vacList = page.locator('#hrVacList');
    this.funnelBoard = page.locator('#hrFunBoard');
    this.funnelSub = page.locator('#hrFunSub');
    this.candList = page.locator('#hrCandList');
    this.onbList = page.locator('#hrOnbList');
    this.dashKpi = page.locator('#hrDashKpi');
    this.dashDrill = page.locator('#hrDashDrill');
  }

  // ── navigation ──
  async openTab(id) {
    await this.page.locator('#pc-' + id).click();
  }
  async openRequests() { await this.openTab('hrreq'); }
  async openVacancies() { await this.openTab('hrvac'); }
  async openCandidates() { await this.openTab('hrcand'); }
  async openOnboardingList() { await this.openTab('hronb'); }
  async openDashboard() { await this.openTab('hrdash'); }

  async expectToast(text) {
    await expect(this.toasts).toContainText(text);
  }

  // Sets the URL hash in place (hashchange -> deep link handler), like a pasted link.
  async gotoHash(hash) {
    await this.page.evaluate((h) => { window.location.hash = h; }, hash);
  }

  // ── requests ──
  async createRequest(type, fields) {
    await this.openRequests();
    await this.page.locator('#hrReqAddBtn').click();
    await this.typeModal.waitFor({ state: 'visible' });
    await this.typeModal.locator('.hrm-type').filter({ hasText: type === 'mass' ? 'Масовий підбір' : 'Експертна вакансія' }).click();
    await this.reqForm.waitFor({ state: 'visible' });
    if (fields.facilityName) {
      await this.reqForm.locator('#hrRf_facilityName').fill(fields.facilityName);
    }
    for (const [k, v] of Object.entries(fields)) {
      if (k === 'facilityName') continue;
      const el = this.reqForm.locator('#hrRf_' + k);
      const tag = await el.evaluate((n) => n.tagName);
      if (tag === 'SELECT') await el.selectOption(String(v));
      else await el.fill(String(v));
    }
    await this.reqForm.locator('#hrRfSubmit').click();
    await this.reqForm.waitFor({ state: 'hidden' });
  }

  requestRow(text) {
    return this.reqList.locator('tr[data-hr-req]').filter({ hasText: text });
  }

  async approveRequest(text, { recruiter, title } = {}) {
    await this.openRequests();
    await this.requestRow(text).click();
    await this.reqView.waitFor({ state: 'visible' });
    await this.reqView.getByRole('button', { name: 'Погодити і відкрити вакансію' }).click();
    await this.reqView.locator('#hrRvRecruiter').selectOption(recruiter);
    if (title) await this.reqView.locator('#hrRvTitleInp').fill(title);
    await this.reqView.getByRole('button', { name: 'Відкрити вакансію', exact: true }).click();
    await this.vacModal.waitFor({ state: 'visible' });
  }

  async closeModal(modal) {
    await modal.locator('.mcl').first().click();
    await modal.waitFor({ state: 'hidden' });
  }

  // ── vacancies / funnel ──
  vacancyRow(title) {
    return this.vacList.locator('tr[data-hr-vac]').filter({ hasText: title });
  }

  async openVacancyTab(key) {
    await this.page.locator('#hrVacTabs [data-vac-tab="' + key + '"]').click();
  }

  async openFunnelFor(title) {
    await this.openVacancies();
    await this.vacancyRow(title).getByRole('button', { name: 'Воронка' }).click();
    await expect(this.page.locator('#hrFunTitle')).toContainText(title);
  }

  funnelCard(name) {
    return this.funnelBoard.locator('.hrm-card[data-app]').filter({ hasText: name });
  }

  column(stageKey) {
    return this.funnelBoard.locator('.hrm-col[data-stage="' + stageKey + '"]');
  }

  // Opens the candidate form from the funnel and fills it; the duplicate check runs on input.
  async startAddCandidate({ fullName, phone, email }) {
    await this.page.locator('#hrFunAdd').click();
    await this.candForm.waitFor({ state: 'visible' });
    await this.candForm.locator('#hrCf_fullName').fill(fullName);
    if (phone) await this.candForm.locator('#hrCf_phone').fill(phone);
    if (email) await this.candForm.locator('#hrCf_email').fill(email);
  }

  async addCandidate(data) {
    await this.startAddCandidate(data);
    await this.candForm.locator('#hrCfSave').click();
    await this.candForm.waitFor({ state: 'hidden' });
    await expect(this.funnelCard(data.fullName)).toBeVisible();
  }

  // Moves a card with its "Перемістити на…" select. Trigger stages open the planned-date modal.
  async moveCard(name, stageName) {
    await this.funnelCard(name).locator('select.hrm-card-sel').selectOption({ label: stageName });
  }

  async moveCardTo(name, stageName, stageKey) {
    await this.moveCard(name, stageName);
    await expect(this.column(stageKey).locator('.hrm-card').filter({ hasText: name })).toBeVisible();
  }

  async confirmStageDate(date, { mentor } = {}) {
    await this.stageDate.waitFor({ state: 'visible' });
    await this.stageDate.locator('#hrSdDate').fill(date);
    if (mentor) await this.stageDate.locator('#hrSdMentor').selectOption(mentor);
    await this.stageDate.getByRole('button', { name: 'Підтвердити' }).click();
    await this.stageDate.waitFor({ state: 'hidden' });
  }

  // ── candidate card ──
  async openCandidateFromFunnel(name) {
    await this.funnelCard(name).locator('.hrm-card-n').click();
    await this.candCard.waitFor({ state: 'visible' });
    await expect(this.candCard.locator('#hrCdBody .hrm-sec').first()).toBeVisible();
  }

  async confirmStartFromCandidate(date) {
    await this.candCard.getByRole('button', { name: 'Підтвердити вихід на роботу' }).click();
    await this.startModal.waitFor({ state: 'visible' });
    if (date) await this.startModal.locator('#hrStDate').fill(date);
    await this.startModal.getByRole('button', { name: 'Підтвердити вихід' }).click();
    await this.startModal.waitFor({ state: 'hidden' });
  }

  // Unified "Історія взаємодій" section of the candidate card (notes + stage history).
  get candTimeline() {
    return this.candCard.locator('#hrCdTimeline');
  }

  timelineNote(text) {
    return this.candTimeline.locator('.hrm-tl-note').filter({ hasText: text });
  }

  async addNote({ type, text, vacancy }) {
    const form = this.candCard.locator('#hrCdNoteForm');
    if (type) await form.locator('#hrCdNoteType').selectOption(type);
    if (vacancy !== undefined) await form.locator('#hrCdNoteApp').selectOption(vacancy ? { label: vacancy } : '');
    await form.locator('#hrCdNoteText').fill(text);
    await form.getByRole('button', { name: 'Додати нотатку' }).click();
    await this.expectToast('Нотатку додано');
    await expect(this.timelineNote(text)).toBeVisible();
  }

  async openOnboardingFromCandidate() {
    await this.candCard.getByRole('button', { name: 'Картка адаптації' }).click();
    await this.onbCard.waitFor({ state: 'visible' });
    await expect(this.onbCard.locator('#hrObBody .hrm-app-h')).toBeVisible();
  }

  // ── onboarding ──
  onbRow(name) {
    return this.onbList.locator('tr[data-hr-onb]').filter({ hasText: name });
  }

  async openOnbTab(key) {
    await this.page.locator('#hrOnbTabs [data-onb-tab="' + key + '"]').click();
  }

  async openOnboarding(name) {
    await this.openOnboardingList();
    await this.openOnbTab('all');
    await this.onbRow(name).click();
    await this.onbCard.waitFor({ state: 'visible' });
    await expect(this.onbCard.locator('#hrObBody .hrm-app-h')).toBeVisible();
  }

  onbTask(title) {
    return this.onbCard.locator('.hrm-task[data-task]').filter({ hasText: title });
  }

  async toggleTask(title, done = true) {
    const cb = this.onbTask(title).locator('input[type="checkbox"]');
    if (done) await cb.check(); else await cb.uncheck();
  }

  onbAction(name) {
    return this.onbCard.locator('#hrObActions').getByRole('button', { name });
  }

  async cancelPreboarding(reason) {
    await this.onbAction('Скасувати передвихідну адаптацію').click();
    await this.prompt.waitFor({ state: 'visible' });
    await this.prompt.locator('#hrPrVal').fill(reason);
    await this.prompt.locator('#hrPrOk').click();
    await this.prompt.waitFor({ state: 'hidden' });
  }

  // First attempt; returns once the prompt shows the open-tasks warning.
  async tryCompleteOnboarding(result) {
    await this.onbAction('Завершити адаптацію').click();
    await this.prompt.waitFor({ state: 'visible' });
    if (result) await this.prompt.locator('#hrPrVal').fill(result);
    await this.prompt.locator('#hrPrOk').click();
  }

  // ── checklist templates ──
  async openTemplates() {
    await this.openOnboardingList();
    await this.page.locator('#hrOnbTpl').click();
    await this.tplModal.waitFor({ state: 'visible' });
  }

  async createTemplate({ name, position, items }) {
    await this.tplModal.getByRole('button', { name: '+ Новий шаблон' }).click();
    await this.tplModal.locator('#hrTp_name').fill(name);
    if (position) await this.tplModal.locator('#hrTp_position').fill(position);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const block = this.tplModal.locator('.hrm-blk').filter({ hasText: it.blockName });
      await block.getByRole('button', { name: '+ Пункт' }).click();
      await this.tplModal.locator('#hrTi_title_' + i).fill(it.title);
      if (it.role) await this.tplModal.locator('#hrTi_role_' + i).selectOption(it.role);
      if (it.required === false) await this.tplModal.locator('#hrTi_req_' + i).uncheck();
    }
    await this.tplModal.getByRole('button', { name: 'Зберегти шаблон' }).click();
    await this.expectToast('Шаблон збережено');
  }

  // ── dashboard ──
  kpi(key) {
    return this.dashKpi.locator('[data-kpi="' + key + '"]');
  }

  async kpiValue(key) {
    return Number((await this.kpi(key).locator('.hrm-kpi-v').innerText()).trim());
  }

  // Opens the drill-down of one KPI and returns { value, header count, row count }.
  async drill(key) {
    const value = await this.kpiValue(key);
    await this.kpi(key).click();
    await expect(this.dashDrill).toBeVisible();
    const head = (await this.dashDrill.locator('.hrm-drill-h span').first().innerText()).trim();
    const headCount = Number(head.split('·').pop().trim());
    const rows = await this.dashDrill.locator('.hrm-drill-r').count();
    await this.kpi(key).click();
    await expect(this.dashDrill).toBeHidden();
    return { value, headCount, rows };
  }

  async waitDashboardLoaded() {
    await expect(this.page.locator('#hrDashSt')).toContainText('Станом на');
    await expect(this.kpi('openVacancies')).toBeVisible();
  }

  // Clicks "Експорт CSV" and returns the downloaded text.
  async exportCsv() {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.page.locator('#hrDashExport').click(),
    ]);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const ch of stream) chunks.push(ch);
    return { name: download.suggestedFilename(), text: Buffer.concat(chunks).toString('utf8') };
  }
}

// Local YYYY-MM-DD with a day offset (browser and Node share the machine clock).
function isoDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

module.exports = { HrmPage, isoDay };
