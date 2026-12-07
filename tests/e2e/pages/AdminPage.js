'use strict';

class AdminPage {
  constructor(page) {
    this.page = page;
    this.userModal = page.locator('#mUser');
    this.deactModal = page.locator('#mDeactUser');
  }

  userRow(text) {
    return this.page.locator('#usrList tr').filter({ hasText: text }).first();
  }

  async openAddUser() {
    await this.page.locator('#tab-admin').getByRole('button', { name: '+ Додати' }).click();
    await this.userModal.waitFor({ state: 'visible' });
  }

  async fillUserForm({ name, login, password, role, dept, email }) {
    if (name !== undefined) {
      await this.userModal.getByPlaceholder("Прізвище Ім'я По-батькові").fill(name);
    }
    if (login !== undefined) {
      await this.userModal.getByPlaceholder('email@gmail.com').fill(login);
    }
    if (password !== undefined) {
      await this.userModal.locator('#uPs').fill(password);
    }
    if (role !== undefined) {
      await this.userModal.locator('#uRl').selectOption(role);
    }
    if (dept !== undefined) {
      await this.userModal.locator('#uDp').selectOption(dept);
    }
    if (email !== undefined) {
      await this.userModal.getByPlaceholder(/real@email\.com/).fill(email);
    }
  }

  async submitUserForm() {
    await this.userModal.getByRole('button', { name: /Зберегти/ }).click();
    await this.userModal.waitFor({ state: 'hidden' });
  }

  async openEditUser(loginOrName) {
    await this.userRow(loginOrName).getByRole('button', { name: 'Ред' }).click();
    await this.userModal.waitFor({ state: 'visible' });
  }

  async deactivateUser(loginOrName, { transferTo } = {}) {
    await this.userRow(loginOrName).getByRole('button', { name: 'Деакт' }).click();
    await this.deactModal.waitFor({ state: 'visible' });
    if (transferTo) {
      await this.deactModal.locator('#duTransfer').selectOption(transferTo);
    }
    await this.deactModal.getByRole('button', { name: 'Деактивувати' }).click();
    await this.deactModal.waitFor({ state: 'hidden' });
  }

  async reactivateUser(loginOrName) {
    this.page.once('dialog', (d) => d.accept());
    await this.userRow(loginOrName).getByRole('button', { name: 'Віднов' }).click();
  }

  async deleteUser(loginOrName) {
    this.page.once('dialog', (d) => d.accept());
    await this.userRow(loginOrName).getByRole('button', { name: 'Вид' }).click();
  }
}

module.exports = { AdminPage };
