# Запуск тестів

Тут живуть юніт-тести (для `Code_v5_api.gs` і клієнтських функцій з `index.html`) та E2E-тести на Playwright. Усе крутиться локально в пам'яті: на реальний Google Apps Script, Google Drive чи в Telegram нічого не летить.

## Перше налаштування

Потрібен Node.js 22+. Один раз перед першим запуском:

```bash
npm install
npx playwright install chromium
```

## Команди

Усе разом (спочатку швидкі юніти, потім браузерні E2E):

```bash
npm test
```

Окремо юніти (~200 мс, без браузера):

```bash
npm run test:unit
```

Окремо E2E:

```bash
npm run test:e2e
```

Якщо треба подивитися, що саме відбувається в браузері або покроково подебажити тест, зручно запускати з UI-режимом Playwright або з видимим вікном:

```bash
npx playwright test --ui
npx playwright test --headed
```

Запуск одного файлу (зручно, коли правиш щось конкретне):

```bash
npx playwright test tests/e2e/task-lifecycle.spec.js
node --test tests/unit/gas-tasks-core.test.js
```

## Якщо тест впав

Після падіння Playwright зберігає скріншот і trace у `test-results/`. Відкрити звіт по останньому прогону:

```bash
npx playwright show-report
```

## Де що лежить

- `tests/unit/` — юніт-тести GAS-бекенду та утиліт фронту.
- `tests/e2e/*.spec.js` — бізнес-сценарії (логін, ролі, цикл задачі, фільтри, адмінка, аналітика, файли/база знань, графік, налаштування, співробітники, мобілка).
- `tests/e2e/pages/` — Page Objects. Якщо міняєш верстку чи тексти кнопок у `index.html`, правити локатори треба тут, а не в кожному `.spec.js`.
- `tests/e2e/helpers/e2e-harness.js` — міст між браузером і `gas-sandbox.js`. Перехоплює запити до `script.google.com` і перенаправляє їх у локальну пісочницю.
- `tests/e2e/helpers/static-server.js` — простий HTTP-сервер на порті `4173`, який Playwright сам піднімає перед E2E-тестами.
