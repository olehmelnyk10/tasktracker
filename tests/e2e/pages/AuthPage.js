'use strict';

class AuthPage {
  constructor(page) {
    this.page = page;
    this.authScreen = page.locator('#auth');
    this.appShell = page.locator('#app');
    this.loginInput = page.getByPlaceholder('your@email.com');
    this.passwordInput = page.getByPlaceholder('••••••••');
    this.rememberCheckbox = page.getByLabel("Запам'ятати мене");
    this.submitBtn = page.getByRole('button', { name: 'Увійти в систему' });
    this.errorBox = page.locator('#aErr');
  }

  async login(login, password, { remember = false } = {}) {
    await this.authScreen.waitFor({ state: 'visible' });
    await this.loginInput.fill(login);
    await this.passwordInput.fill(password);
    if (remember) {
      await this.rememberCheckbox.check();
    } else {
      await this.rememberCheckbox.uncheck();
    }
    await this.submitBtn.click();
  }

  async expectLoggedIn() {
    await this.appShell.waitFor({ state: 'visible' });
    await this.authScreen.waitFor({ state: 'hidden' });
  }

  async expectAuthVisible() {
    await this.authScreen.waitFor({ state: 'visible' });
  }

  async logout() {
    await this.page.locator('.sb-out').click();
    await this.expectAuthVisible();
  }

  navButton(label) {
    return this.page.locator('.sb-nav').getByRole('button', { name: new RegExp(label) });
  }

  async navigateTo(label) {
    await this.navButton(label).click();
  }
}

module.exports = { AuthPage };
