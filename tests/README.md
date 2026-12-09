# Тести TaskTracker

Локальні юніт-тести для серверної частини (`Code_v5_api.gs`) і фронтенду (`index.html`).
Запускаються на вбудованому раннері Node.js, сторонніх пакетів (`node_modules`) не потрібно.

## Вимоги

- Node.js 22+ (перевірено на v22.13.1)

## Запуск

Усі юніт-тести:

```bash
npm test
```

Окремий файл:

```bash
node --test tests/unit/gas-users-rename.test.js
node --test tests/unit/ui-filters.test.js
```

## Як це влаштовано

- `unit/gas-*.test.js` — тести функцій із `Code_v5_api.gs`. Код завантажується через `node:vm` у `helpers/gas-sandbox.js`, де таблиці, `DriveApp`, `PropertiesService`, `CacheService`, `MailApp` та `UrlFetchApp` замінені на легкі заглушки в пам'яті. У бойовий Google Apps Script і Telegram нічого не відправляється.
- `unit/ui-*.test.js` — тести клієнтських функцій з `index.html` через `helpers/ui-sandbox.js` із базовими заглушками `window`, `document` та `localStorage`.

Якщо в `Code_v5_api.gs` з'явиться виклик нового сервісу Google (наприклад, якогось методу `DriveApp` чи `CalendarApp`), його потрібно буде додати в `tests/helpers/gas-sandbox.js`.
