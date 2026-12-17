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
- `tests/e2e/*.spec.js` — бізнес-сценарії (логін, ролі, цикл задачі, фільтри, адмінка, аналітика, файли/база знань, графік, налаштування, співробітники, мобілка, HRM).
- `tests/e2e/pages/` — Page Objects. Якщо міняєш верстку чи тексти кнопок у `index.html`, правити локатори треба тут, а не в кожному `.spec.js`.
- `tests/e2e/helpers/e2e-harness.js` — міст між браузером і `gas-sandbox.js`. Перехоплює запити до `script.google.com` і перенаправляє їх у локальну пісочницю.
- `tests/e2e/helpers/static-server.js` — простий HTTP-сервер на порті `4173`, який Playwright сам піднімає перед E2E-тестами.

## Тести HRM

Юніти (`npm run test:unit`):

- `tests/unit/gas-hrm-foundation.test.js`, `gas-hrm-api.test.js` - аркуші `HR_*`, заявки, вакансії, воронки, адаптація, права.
- `tests/unit/gas-hrm-phase5.test.js` - закриття прогалин: каскадне перейменування логіна в усіх `HR_*`, міграція старого 8-колонкового `InfoRecords`, права на статті HR-розділів БЗ, `meHasOnboarding`, захист CSV від формул, KPI дашборда = drill-down, повна матриця ізоляції.
- `tests/unit/ui-hrm.test.js` - клієнтські функції HRM з `index.html`.

E2E (`npm run test:e2e`), сценарії зі слайду 15 ТЗ:

- `tests/e2e/hrm-expert.spec.js` - сценарій A: заявка керівника -> погодження HR -> рекрутер, підказка про дубль, пропуск "Тестове", одна картка адаптації без дублів при повторному збереженні та зміні дати, вихід на роботу, чек-лист, попередження при завершенні з відкритими задачами, KPI дашборда = drill-down.
- `tests/e2e/hrm-mass.spec.js` - сценарій B: масова заявка HR-М-xxx із закладом, 5 етапів, "1 із 2" (вакансія відкрита), `cancelPreboarding` (задачі скасовано, місце вільне), "2 із 2" -> "Закрита наймом".
- `tests/e2e/hrm-access-kb.spec.js` - сценарій C: шаблон чек-листа, стаття БЗ чернетка -> опубліковано, керівник іншого відділу не бачить кандидатів ні в реєстрі, ні в пошуку, ні за `#hrm-cand=` / `#hrm-vac=`, ні в CSV, ні в чернетці БЗ.

Допоміжне:

- `tests/e2e/pages/HrmPage.js` - Page Object HRM (заявки, вакансії, воронка, картка кандидата, адаптація, шаблони, дашборд, експорт CSV) і `isoDay(offset)` - локальна дата `YYYY-MM-DD`.
- `tests/e2e/helpers/hrm-seed.js` - користувачі для HRM (`admin@x`, `hr@x` з `hrAccess`, `rec@x` з `recruiterAccess`, `mgr@x` Sales, `mgr2@x` IT, співробітники) і `withFacilities: true`.
- `e2e-harness.js`: колонка `recruiterAccess` у `Users`, `seed.withFacilities` підключає `HrFacilitiesSeed.gs` (довідник закладів), `attachHarness()` повертає `sandbox` - через нього тест готує дані (`sb.api.*`) і перевіряє аркуші (`sb.rows(name)`).
- `ui-sandbox.js`: `location.hash`, заглушка `history` (`historyCalls`), `Blob` / `URL.createObjectURL` (`downloads`) для перевірки експорту, `element.click()`.
