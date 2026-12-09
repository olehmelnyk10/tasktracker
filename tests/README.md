# Тести TaskTracker

У проєкті є локальні юніт-тести (`tests/unit/`) і повні браузерні E2E-тести на базі Playwright (`tests/e2e/`). Усе працює офлайн у пам'яті — у бойовий Google Apps Script і Telegram нічого не відправляється.

## Одноразове встановлення (для E2E)

Потрібен Node.js 22+. Перед першим запуском E2E встановіть залежності та браузер Chromium:

```bash
npm install
npx playwright install chromium
```

## Запуск

- Усі тести (unit + E2E):
  ```bash
  npm test
  ```
- Тільки юніт-тести (швидко, без браузера):
  ```bash
  npm run test:unit
  ```
- Тільки E2E-тести:
  ```bash
  npm run test:e2e
  ```
- Інтерактивний режим Playwright UI:
  ```bash
  npx playwright test --ui
  ```
- Один конкретний файл:
  ```bash
  node --test tests/unit/gas-users-rename.test.js
  npx playwright test tests/e2e/task-lifecycle.spec.js
  ```

## Як це влаштовано

- `unit/gas-*.test.js` — тести серверних функцій із `Code_v5_api.gs` у `node:vm` (`helpers/gas-sandbox.js`).
- `unit/ui-*.test.js` — тести клієнтських утиліт із `index.html` (`helpers/ui-sandbox.js`).
- `e2e/*.spec.js` — бізнес-сценарії у реальному Chromium проти `index.html` на локальному статичному сервері (`127.0.0.1:4173`).
- `e2e/helpers/e2e-harness.js` — адаптер бекенду: перехоплює запити до GAS API через `page.route()` і маршрутизує їх у `gas-sandbox.js`.
- `e2e/pages/` — Page Objects (`AuthPage`, `TasksPage`, `AdminPage`, `AnalyticsPage`, `WorkloadPage`, `InfoPage`, `AnnouncementsSettingsPage`, `EmployeesPage`), які інкапсулюють локатори та типові дії.
