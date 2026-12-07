'use strict';

class TasksPage {
  constructor(page) {
    this.page = page;
    this.taskModal = page.locator('#mTask');
    this.detailsModal = page.locator('#mDet');
    this.waitModal = page.locator('#mWait');
    this.revModal = page.locator('#mRev');
    this.filesModal = page.locator('#mFiles');
  }

  async openNewTaskModal() {
    await this.page.getByRole('button', { name: '+ Нова задача' }).first().click();
    await this.taskModal.waitFor({ state: 'visible' });
  }

  async fillTaskForm({ title, desc, type, priority, dept, executors, coExecs, deadline, status }) {
    if (title !== undefined) {
      await this.taskModal.getByPlaceholder('Чітко та конкретно...').fill(title);
    }
    if (desc !== undefined) {
      await this.taskModal.getByPlaceholder('Деталі завдання...').fill(desc);
    }
    if (type !== undefined) {
      await this.taskModal.locator('#fTy').selectOption(type);
    }
    if (priority !== undefined) {
      await this.taskModal.locator('#fPr').selectOption(priority);
    }
    if (dept !== undefined) {
      await this.taskModal.locator('#fDp').selectOption(dept);
    }
    if (executors !== undefined) {
      await this._selectMultiUsers('#exD', '#exDrop', '#exSelClr', executors);
    }
    if (coExecs !== undefined) {
      await this._selectMultiUsers('#coD', '#coDrop', '#coSelClr', coExecs);
    }
    if (deadline !== undefined) {
      await this.taskModal.locator('#fDl').fill(deadline);
    }
    if (status !== undefined) {
      await this.taskModal.locator('#fSt').selectOption(status);
    }
  }

  async _selectMultiUsers(triggerSel, dropSel, clearSel, namesOrLogins) {
    const trigger = this.taskModal.locator(triggerSel);
    const drop = this.taskModal.locator(dropSel);
    await trigger.click();
    await drop.waitFor({ state: 'visible' });

    const clearBtn = drop.locator(clearSel);
    if (await clearBtn.isVisible()) {
      await clearBtn.click();
    }

    // Uncheck any currently checked items if clear button wasn't visible
    const checked = drop.locator('input[type="checkbox"]:checked');
    const count = await checked.count();
    for (let i = 0; i < count; i++) {
      await checked.nth(0).click();
    }

    for (const target of namesOrLogins) {
      await drop.locator('.exin').getByText(target, { exact: true }).click();
    }
    // Close dropdown by clicking trigger again
    await trigger.click();
  }

  executorTrigger() {
    return this.taskModal.locator('#exD');
  }

  async openExecutorDropdown() {
    await this.executorTrigger().click();
    await this.taskModal.locator('#exDrop').waitFor({ state: 'visible' });
  }

  async searchExecutorDropdown(query) {
    await this.taskModal.locator('#exDrop').getByPlaceholder("Введіть прізвище або ім'я...").fill(query);
  }

  async showAllDeptsInExecutorDropdown() {
    await this.taskModal.getByRole('button', { name: 'Показати з усіх відділів' }).click();
  }

  async selectExecutorInDropdown(name) {
    await this.taskModal.locator('#exDrop .exin').getByText(name, { exact: true }).click();
  }

  async closeExecutorDropdown() {
    await this.executorTrigger().click();
    await this.taskModal.locator('#exDrop').waitFor({ state: 'hidden' });
  }

  async submitTaskForm() {
    await this.taskModal.locator('#fSBtn').click();
    await this.taskModal.waitFor({ state: 'hidden' });
  }

  visibleSection() {
    return this.page.locator('section:visible');
  }

  taskCard(titleOrId) {
    const escaped = String(titleOrId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (/^T-\d+$/i.test(String(titleOrId).trim())) {
      return this.visibleSection()
        .locator('.tc')
        .filter({ has: this.page.locator('.tcid', { hasText: new RegExp(`^${escaped}\\s*·`, 'i') }) });
    }
    return this.visibleSection()
      .locator('.tc')
      .filter({ has: this.page.getByText(titleOrId, { exact: true }) });
  }

  async searchInActiveTab(query) {
    const input = this.visibleSection().getByPlaceholder('Пошук...');
    await input.fill(query);
  }

  async clearSearchInActiveTab() {
    await this.visibleSection().getByRole('button', { name: 'Очистити пошук' }).click();
  }

  async selectExecStatusChip(label) {
    await this.page.locator('#exFilt').getByRole('button', { name: label, exact: true }).click();
  }

  async filterExecByDeadline(value) {
    await this.page.getByLabel('Фільтр за дедлайном').selectOption(value);
  }

  async filterExecByPriority(value) {
    await this.page.getByLabel('Фільтр за пріоритетом').selectOption(value);
  }

  async filterMineByStatus(status) {
    await this.page.locator('#mnFS').selectOption(status);
  }

  async filterAllByStatus(status) {
    await this.page.locator('#alFS').selectOption(status);
  }

  async filterAllByDept(dept) {
    await this.page.locator('#alFD').selectOption(dept);
  }

  execFilterTrigger(kind) {
    return this.page.locator(kind === 'mine' ? '#mnFE' : '#alFE');
  }

  execFilterDrop(kind) {
    return this.page.locator(kind === 'mine' ? '#mnFEDrop' : '#alFEDrop');
  }

  async openExecFilter(kind) {
    await this.execFilterTrigger(kind).click();
    await this.execFilterDrop(kind).waitFor({ state: 'visible' });
  }

  async searchExecFilter(kind, query) {
    await this.execFilterDrop(kind).getByPlaceholder('Пошук за ПІБ або логіном...').fill(query);
  }

  async selectExecFilterOption(kind, text) {
    const drop = this.execFilterDrop(kind);
    if (!(await drop.isVisible())) {
      await this.openExecFilter(kind);
    }
    await drop.locator('.exi').filter({ hasText: text }).first().click();
  }

  async openTaskDetails(titleOrId) {
    const card = this.taskCard(titleOrId);
    const detBtn = card.getByRole('button', { name: /Деталі/ });
    if (await detBtn.count()) {
      await detBtn.first().click();
    } else {
      // In "Мої завдання", the first icon button in .tca (or eye button) opens details
      await card.locator('.tca button[onclick*="openDet"]').click();
    }
    await this.detailsModal.waitFor({ state: 'visible' });
  }

  async openTaskEditFromDetails() {
    await this.detailsModal.getByRole('button', { name: 'Редагувати' }).click();
    await this.taskModal.waitFor({ state: 'visible' });
  }

  async clickDetailAction(label) {
    await this.detailsModal.locator('#dAct').getByRole('button', { name: new RegExp(label) }).click();
  }

  async submitWaitReason({ preset, note } = {}) {
    await this.waitModal.waitFor({ state: 'visible' });
    if (preset) {
      await this.waitModal.getByRole('button', { name: preset }).click();
    }
    if (note !== undefined) {
      await this.waitModal.getByPlaceholder(/чекаємо підписаний договір/i).fill(note);
    }
    await this.waitModal.getByRole('button', { name: 'Поставити на очікування' }).click();
    await this.waitModal.waitFor({ state: 'hidden' });
  }

  async submitRevisionComment(comment) {
    await this.revModal.waitFor({ state: 'visible' });
    await this.revModal.getByPlaceholder('Що потрібно виправити...').fill(comment);
    await this.revModal.getByRole('button', { name: /Повернути/ }).click();
    await this.revModal.waitFor({ state: 'hidden' });
  }

  async addCommentInDetails(text) {
    const input = this.detailsModal.getByPlaceholder('Написати коментар...');
    await input.fill(text);
    await this.detailsModal.locator('#dCmBtn').click();
  }

  async switchDetailsActivityTab(tabLabel) {
    await this.detailsModal.locator('.act-tabs').getByRole('button', { name: new RegExp(tabLabel) }).click();
  }

  async closeDetails() {
    await this.detailsModal.getByRole('button', { name: 'Закрити' }).click();
    await this.detailsModal.waitFor({ state: 'hidden' });
  }

  async openFilesFromDetails() {
    await this.detailsModal.locator('#dFilesBtn').click();
    await this.filesModal.waitFor({ state: 'visible' });
  }

  async uploadTaskFiles(filePaths) {
    await this.filesModal.locator('#fiIn').setInputFiles(filePaths);
    const upBtn = this.filesModal.getByRole('button', { name: 'Завантажити на Google Drive' });
    await upBtn.waitFor({ state: 'visible' });
    await upBtn.click();
  }

  async addDriveLink(url, name) {
    await this.filesModal.getByPlaceholder('https://drive.google.com/...').fill(url);
    if (name !== undefined) {
      await this.filesModal.getByPlaceholder("Назва (необов'язково)").fill(name);
    }
    await this.filesModal.getByRole('button', { name: 'Додати посилання' }).click();
  }

  async deleteTaskFile(fileName) {
    this.page.once('dialog', (d) => d.accept());
    const row = this.filesModal
      .locator('#fiList .fi-item')
      .filter({ has: this.page.locator('.fi-name').getByText(fileName, { exact: true }) });
    await row.getByRole('button').click();
  }

  async closeFilesModal() {
    await this.filesModal.locator('.mcl').click();
    await this.filesModal.waitFor({ state: 'hidden' });
  }
}

module.exports = { TasksPage };
