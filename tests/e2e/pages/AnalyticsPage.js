'use strict';

class AnalyticsPage {
  constructor(page) {
    this.page = page;
    this.section = page.locator('#tab-stats');
  }

  async selectPeriod(period) {
    await this.section.locator('#stPer').selectOption(period);
  }

  async setCustomRange(from, to) {
    await this.selectPeriod('custom');
    await this.section.getByLabel('Дата початку діапазону').fill(from);
    await this.section.getByLabel('Дата завершення діапазону').fill(to);
  }

  async selectDept(dept) {
    await this.section.locator('#stDep').selectOption(dept);
  }

  async selectEmployee(login) {
    await this.section.getByLabel('Працівник').selectOption(login);
  }

  async apply() {
    await this.section.getByRole('button', { name: 'Застосувати' }).click();
    await this.section.locator('#stLoading').waitFor({ state: 'hidden' });
  }

  async getKpiValues() {
    return {
      total: (await this.section.locator('#stT').textContent()).trim(),
      done: (await this.section.locator('#stD').textContent()).trim(),
      overdue: (await this.section.locator('#stO').textContent()).trim(),
      revision: (await this.section.locator('#stR').textContent()).trim(),
      waiting: (await this.section.locator('#stW').textContent()).trim(),
      kpi: (await this.section.locator('#stK').textContent()).trim(),
    };
  }
}

module.exports = { AnalyticsPage };
