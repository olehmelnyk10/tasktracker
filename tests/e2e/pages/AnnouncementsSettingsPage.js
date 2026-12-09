'use strict';

class AnnouncementsPage {
  constructor(page) {
    this.page = page;
    this.section = page.locator('#tab-ann');
    this.modal = page.locator('#mAnn');
  }

  async openNew() {
    await this.section.getByRole('button', { name: '+ Додати' }).click();
    await this.modal.waitFor({ state: 'visible' });
  }

  async fillForm({ title, category, body, pinned, notify }) {
    if (title !== undefined) await this.modal.getByPlaceholder('Назва оголошення...').fill(title);
    if (category !== undefined) await this.modal.locator('#annCat').selectOption(category);
    if (body !== undefined) await this.modal.getByPlaceholder(/Текст оголошення/i).fill(body);
    if (pinned !== undefined) {
      if (pinned) await this.modal.locator('#annPinned').check();
      else await this.modal.locator('#annPinned').uncheck();
    }
    if (notify !== undefined) {
      if (notify) await this.modal.locator('#annNotify').check();
      else await this.modal.locator('#annNotify').uncheck();
    }
  }

  async submit() {
    await this.modal.getByRole('button', { name: /Опублікувати/ }).click();
    await this.modal.waitFor({ state: 'hidden' });
  }

  card(title) {
    const titleEl = this.page.locator('.ann-title').getByText(title, { exact: true });
    return this.section.locator('#annList .ann-card').filter({ has: titleEl }).first();
  }

  async openEdit(title) {
    await this.card(title).getByRole('button', { name: /Ред/ }).click();
    await this.modal.waitFor({ state: 'visible' });
  }

  async deleteCurrent() {
    this.page.once('dialog', (d) => d.accept());
    await this.modal.getByRole('button', { name: /Видалити/ }).click();
    await this.modal.waitFor({ state: 'hidden' });
  }
}

class SettingsPage {
  constructor(page) {
    this.page = page;
    this.section = page.locator('#tab-settings');
  }

  async toggleTheme() {
    await this.section.locator('#themeBtn').click();
  }

  async generateTgCode() {
    await this.section.getByRole('button', { name: "Отримати код прив'язки" }).click();
    await this.section.locator('#tgCB').waitFor({ state: 'visible' });
  }

  async disconnectTg() {
    await this.section.getByRole('button', { name: 'Відключити' }).click();
    await this.section.locator('#tgNL').waitFor({ state: 'visible' });
  }

  async setNotifPref(labelText, checked) {
    const cb = this.section.getByLabel(labelText);
    if (checked) await cb.check();
    else await cb.uncheck();
  }

  async saveNotifPrefs() {
    await this.section.getByRole('button', { name: 'Зберегти налаштування' }).click();
  }
}

module.exports = { AnnouncementsPage, SettingsPage };
