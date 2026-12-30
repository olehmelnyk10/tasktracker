'use strict';

class InfoPage {
  constructor(page) {
    this.page = page;
    this.section = page.locator('#tab-info');
    this.modal = page.locator('#mInfo');
  }

  async openNewRecord() {
    await this.section.getByRole('button', { name: '+ Додати' }).click();
    await this.modal.waitFor({ state: 'visible' });
  }

  async fillRecordForm({ dept, heading, category, content }) {
    if (dept !== undefined) await this.modal.locator('#iDp').selectOption(dept);
    if (heading !== undefined) await this.modal.getByPlaceholder('Назва запису...').fill(heading);
    if (category !== undefined) await this.modal.locator('#iCt').selectOption(category);
    if (content !== undefined) await this.modal.getByPlaceholder('Детальний опис, посилання, контакти...').fill(content);
  }

  async submitRecord() {
    await this.modal.getByRole('button', { name: 'Зберегти' }).click();
    await this.modal.waitFor({ state: 'hidden' });
  }

  recordItem(heading) {
    const headingEl = this.page
      .locator('summary > div:first-child > span:nth-child(2)')
      .getByText(heading, { exact: true });
    return this.section.locator('#infList details').filter({ has: headingEl }).first();
  }

  async openEditRecord(heading) {
    await this.recordItem(heading).getByRole('button', { name: 'Ред' }).click();
    await this.modal.waitFor({ state: 'visible' });
  }

  async uploadFile(filePath) {
    await this.modal.locator('#infoFileIn').setInputFiles(filePath);
    const upBtn = this.modal.getByRole('button', { name: 'Завантажити файл' });
    await upBtn.waitFor({ state: 'visible' });
    await upBtn.click();
  }

  async selectFiles(files) {
    await this.modal.locator('#infoFileIn').setInputFiles(files);
  }

  async expandRecord(heading) {
    const item = this.recordItem(heading);
    const isOpen = await item.evaluate((el) => el.open);
    if (!isOpen) await item.locator('summary').click();
    return item;
  }

  async deleteFile(fileName) {
    this.page.once('dialog', (d) => d.accept());
    const nameEl = this.page.locator('.fi-name').getByText(fileName, { exact: true });
    const row = this.modal.locator('#infoFilesList > div').filter({ has: nameEl }).first();
    await row.getByRole('button').click();
  }

  async deleteRecord() {
    this.page.once('dialog', (d) => d.accept());
    await this.modal.getByRole('button', { name: /Видалити/ }).click();
    await this.modal.waitFor({ state: 'hidden' });
  }

  async filterByDept(dept) {
    await this.section.locator('#infDF').selectOption(dept);
  }

  async search(query) {
    await this.section.getByPlaceholder('Пошук...').fill(query);
  }
}

module.exports = { InfoPage };
