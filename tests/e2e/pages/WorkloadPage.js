'use strict';

class WorkloadPage {
  constructor(page) {
    this.page = page;
    this.section = page.locator('#tab-workload');
    this.dayPlanModal = page.locator('#mDayPlan');
  }

  async setDate(isoDate) {
    await this.section.locator('#wlDate').fill(isoDate);
  }

  async switchTab(label) {
    await this.section.locator('#wlTabs').getByRole('button', { name: label }).click();
  }

  async setMyStatus({ startTime, endTime, status, note }) {
    if (startTime !== undefined) await this.section.locator('#wlS').fill(startTime);
    if (endTime !== undefined) await this.section.locator('#wlE').fill(endTime);
    if (status !== undefined) await this.section.locator('#wlSt').selectOption(status);
    if (note !== undefined) await this.section.getByPlaceholder("Необов'язково...").fill(note);
    await this.section.getByRole('button', { name: 'Зберегти статус дня' }).click();
  }

  async addDayPlanSlot({ start, end, text }) {
    await this.section.getByRole('button', { name: '+ Додати проміжок' }).click();
    if (start !== undefined) await this.section.locator('#slS').fill(start);
    if (end !== undefined) await this.section.locator('#slE').fill(end);
    await this.section.getByPlaceholder('Нарада, звіт, дзвінок...').fill(text);
    await this.section.locator('#slotForm').getByRole('button', { name: 'Додати' }).click();
  }

  teamRow(name) {
    return this.section.locator('#wlTeam .wlr').filter({ hasText: name }).first();
  }

  async openColleagueDayPlan(name) {
    await this.teamRow(name).click();
    await this.dayPlanModal.waitFor({ state: 'visible' });
  }

  async closeColleagueDayPlan() {
    await this.dayPlanModal.locator('.mcl').click();
    await this.dayPlanModal.waitFor({ state: 'hidden' });
  }
}

module.exports = { WorkloadPage };
