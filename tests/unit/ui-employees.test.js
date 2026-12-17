'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createUiSandbox } = require('../helpers/ui-sandbox');

const emp = (over) => Object.assign({
  id: 'E-1',
  fullName: 'Петренко Іван Олегович',
  position: 'Технічний директор',
  dept: 'Технологічний відділ',
  city: 'Київ',
  topics: 'Архітектура рішень, технічні стандарти'
}, over || {});

describe('UI employees: _argsToParams, _empMatches, city filter, initials, _safePhotoUrl', () => {
  it('_argsToParams maps getEmployees to { caller }', () => {
    const u = createUiSandbox();
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('getEmployees', ['ann']))),
      { caller: 'ann' }
    );
  });

  it('_empMatches searches fullName, position and topics case-insensitively', () => {
    const u = createUiSandbox();
    const e = emp();

    assert.equal(u.api._empMatches(e, '', '', ''), true);
    assert.equal(u.api._empMatches(e, 'петренко', '', ''), true);
    assert.equal(u.api._empMatches(e, 'ПЕТРЕНКО', '', ''), true);
    assert.equal(u.api._empMatches(e, 'директор', '', ''), true);
    assert.equal(u.api._empMatches(e, 'стандарти', '', ''), true);
    assert.equal(u.api._empMatches(e, 'мельник', '', ''), false);

    // multi-token query is AND across the whole haystack
    assert.equal(u.api._empMatches(e, 'петренко директор', '', ''), true);
    assert.equal(u.api._empMatches(e, 'петренко бухгалтер', '', ''), false);
  });

  it('_empMatches applies dept and city filters, combined with search via AND', () => {
    const u = createUiSandbox();
    const e = emp();

    assert.equal(u.api._empMatches(e, '', 'Технологічний відділ', ''), true);
    assert.equal(u.api._empMatches(e, '', 'Відділ кадрів', ''), false);
    assert.equal(u.api._empMatches(e, '', '', 'Київ'), true);
    assert.equal(u.api._empMatches(e, '', '', 'Львів'), false);

    // all three conditions must hold at once
    assert.equal(u.api._empMatches(e, 'петренко', 'Технологічний відділ', 'Київ'), true);
    assert.equal(u.api._empMatches(e, 'петренко', 'Технологічний відділ', 'Львів'), false);
    assert.equal(u.api._empMatches(e, 'мельник', 'Технологічний відділ', 'Київ'), false);

    assert.equal(u.api._empMatches(null, '', '', ''), false);
  });

  it('_empCityOptions returns unique, non-empty cities sorted by uk locale', () => {
    const u = createUiSandbox();
    const list = [
      { city: 'Київ' }, { city: 'Львів' }, { city: 'Київ' },
      { city: '  ' }, { city: '' }, { city: null }, {},
      { city: 'Дніпро' }, { city: 'Одеса' }, { city: ' Львів ' }
    ];
    const cities = JSON.parse(JSON.stringify(u.api._empCityOptions(list)));
    assert.deepEqual(cities, ['Дніпро', 'Київ', 'Львів', 'Одеса']);
    assert.deepEqual(JSON.parse(JSON.stringify(u.api._empCityOptions([]))), []);
    assert.deepEqual(JSON.parse(JSON.stringify(u.api._empCityOptions(null))), []);
  });

  it('_empInitials takes the first letter of the first two words and falls back to "?"', () => {
    const u = createUiSandbox();
    assert.equal(u.api._empInitials('Петренко Іван Олегович'), 'ПІ');
    assert.equal(u.api._empInitials('  мельник   оксана '), 'МО');
    assert.equal(u.api._empInitials('Petrenko'), 'P');
    assert.equal(u.api._empInitials(''), '?');
    assert.equal(u.api._empInitials(null), '?');
  });

  it('_safePhotoUrl allows only http(s) and blocks javascript:/data: outside demo mode', () => {
    const u = createUiSandbox();
    // Sandbox has a hardcoded GAS_API_URL → demo mode is off, so data: is rejected.
    assert.equal(u.api._safePhotoUrl('https://cdn.example.com/a.png'), 'https://cdn.example.com/a.png');
    assert.equal(u.api._safePhotoUrl('http://cdn.example.com/a.png'), 'http://cdn.example.com/a.png');
    assert.equal(u.api._safePhotoUrl('HTTPS://CDN.EXAMPLE.COM/A.PNG'), 'HTTPS://CDN.EXAMPLE.COM/A.PNG');
    assert.equal(u.api._safePhotoUrl('javascript:alert(1)'), '');
    assert.equal(u.api._safePhotoUrl('  javascript:alert(1)  '), '');
    assert.equal(u.api._safePhotoUrl('data:image/png;base64,AAAA'), '');
    assert.equal(u.api._safePhotoUrl('ftp://example.com/a.png'), '');
    assert.equal(u.api._safePhotoUrl(''), '');
    assert.equal(u.api._safePhotoUrl(null), '');
    assert.equal(u.api._safePhotoUrl(undefined), '');
  });

  it('_safePhotoUrl allows data:image/ only in demo mode (no GAS_API_URL)', () => {
    const u = createUiSandbox();
    u.run('GAS_API_URL = "";');
    assert.equal(u.api._safePhotoUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
    // Non-image data URIs stay blocked even in demo mode
    assert.equal(u.api._safePhotoUrl('data:text/html,<script>'), '');
  });

  it('DEMO.employees has 6–8 realistic cards across cities with an empty-position card', () => {
    const u = createUiSandbox();
    const emps = JSON.parse(JSON.stringify(u.api.DEMO.employees));
    assert.ok(emps.length >= 6 && emps.length <= 8, 'expected 6–8 demo cards');
    const cities = new Set(emps.map(e => e.city));
    ['Київ', 'Львів', 'Дніпро', 'Одеса'].forEach(c => assert.ok(cities.has(c), 'missing city ' + c));
    assert.ok(emps.some(e => !String(e.position || '').trim()), 'expected a card with empty position');
    assert.ok(emps.some(e => e.managerId), 'expected a manager hierarchy');
    emps.forEach(e => {
      assert.ok(/^\+380\d+$/.test(e.phone), 'phone should be +380… : ' + e.phone);
      assert.ok(String(e.email || '').includes('@'), 'email missing');
      assert.ok(e.workSchedule && e.topics, 'schedule/topics missing for ' + e.fullName);
    });
  });
});

// ── Phase 4: save/delete params, validation, candidate helpers, UA_CITIES ─────
describe('UI employees: _argsToParams for saveEmployee/deleteEmployee', () => {
  it('maps saveEmployee to { data, caller }', () => {
    const u = createUiSandbox();
    const data = { id: 'E-1', fullName: 'Тест Тестович' };
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('saveEmployee', [data, 'admin']))),
      { data, caller: 'admin' }
    );
  });

  it('maps deleteEmployee with explicit mode/reassignToId/newManager/caller', () => {
    const u = createUiSandbox();
    const nm = { fullName: 'Новий Керівник', dept: 'Відділ кадрів', position: 'Шеф' };
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('deleteEmployee', ['E-1', 'existing', 'E-2', nm, 'admin']))),
      { id: 'E-1', reassignMode: 'existing', reassignToId: 'E-2', newManager: nm, caller: 'admin' }
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('deleteEmployee', ['E-1', 'new', '', nm, 'admin']))),
      { id: 'E-1', reassignMode: 'new', reassignToId: '', newManager: nm, caller: 'admin' }
    );
  });

  it('applies deleteEmployee defaults (mode=clear, empty reassign, null newManager)', () => {
    const u = createUiSandbox();
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('deleteEmployee', ['E-1']))),
      { id: 'E-1', reassignMode: 'clear', reassignToId: '', newManager: null }
    );
    const r = u.api._argsToParams('deleteEmployee', ['E-1', '', null, null, 'ann']);
    assert.equal(r.reassignMode, 'clear');
    assert.equal(r.reassignToId, '');
    assert.equal(r.caller, 'ann');
  });
});

describe('UI employees: validateEmpForm', () => {
  const valid = () => ({ fullName: 'Петренко Іван', dept: 'Відділ кадрів', position: 'Менеджер' });

  it('requires fullName, dept and position (trimmed, non-empty)', () => {
    const u = createUiSandbox();
    assert.equal(u.api.validateEmpForm({}), 'Вкажіть ПІБ');
    assert.equal(u.api.validateEmpForm({ fullName: '   ', dept: 'X', position: 'Y' }), 'Вкажіть ПІБ');
    assert.equal(u.api.validateEmpForm({ fullName: 'A', dept: '  ', position: 'Y' }), 'Вкажіть відділ');
    assert.equal(u.api.validateEmpForm({ fullName: 'A', dept: 'X', position: '   ' }), 'Вкажіть посаду');
    assert.equal(u.api.validateEmpForm(valid()), '');
    assert.equal(u.api.validateEmpForm(null), 'Вкажіть ПІБ');
  });

  it('accepts a valid email and rejects a malformed one', () => {
    const u = createUiSandbox();
    const ok = Object.assign(valid(), { email: 'name@ramedas.com' });
    assert.equal(u.api.validateEmpForm(ok), '');
    for (const bad of ['name@ramedas', 'name ramedas.com', '@ramedas.com', 'name@.com', 'name@ramedas.', 'name@ramedas..com']) {
      assert.equal(u.api.validateEmpForm(Object.assign(valid(), { email: bad })), 'Некоректна пошта', bad);
    }
  });

  it('accepts a valid phone and rejects too-short or invalid-character phones', () => {
    const u = createUiSandbox();
    for (const good of ['+380501234567', '+380 50 123 45 67', '(044) 123-45-67', '1234567']) {
      assert.equal(u.api.validateEmpForm(Object.assign(valid(), { phone: good })), '', good);
    }
    // fewer than 7 digits
    assert.equal(u.api.validateEmpForm(Object.assign(valid(), { phone: '+380 12' })), 'Некоректний телефон');
    // invalid characters
    assert.equal(u.api.validateEmpForm(Object.assign(valid(), { phone: '+380abc1234567' })), 'Некоректний телефон');
    assert.equal(u.api.validateEmpForm(Object.assign(valid(), { phone: '+380_123_4567' })), 'Некоректний телефон');
  });

  it('ignores empty optional fields', () => {
    const u = createUiSandbox();
    assert.equal(u.api.validateEmpForm(Object.assign(valid(), { email: '', phone: '', city: '', topics: '' })), '');
    assert.equal(u.api.validateEmpForm(Object.assign(valid(), { email: '   ', phone: '   ' })), '');
  });

  it('parses manual DD.MM.YYYY and ISO dates and rejects invalid dates', () => {
    const u = createUiSandbox();
    assert.equal(u.api._parseEmpDateInput('15.05.2018'), '2018-05-15');
    assert.equal(u.api._parseEmpDateInput('2024-03-01'), '2024-03-01');
    assert.equal(u.api._parseEmpDateInput(''), '');
    assert.equal(u.api._parseEmpDateInput('31.02.2024'), null);
    assert.equal(u.api._fmtEmpDateInput('2018-05-15'), '15.05.2018');
    assert.equal(u.api.validateEmpForm(Object.assign(valid(), { startDate: '15.05.2018', birthDate: '24.08.1994' })), '');
    assert.match(u.api.validateEmpForm(Object.assign(valid(), { startDate: '31.02.2024' })), /дата початку роботи/i);
    assert.match(u.api.validateEmpForm(Object.assign(valid(), { birthDate: 'не-дата' })), /дата народження/i);
    assert.equal(u.api._parseEmpDateInput('20112001'), '2001-11-20');
  });

  it('auto-formats bare digits into DD.MM.YYYY (and HH:MM) live while typing', () => {
    const u = createUiSandbox();
    assert.equal(u.api._formatUaDateLive('20'), '20');
    assert.equal(u.api._formatUaDateLive('201'), '20.1');
    assert.equal(u.api._formatUaDateLive('2011'), '20.11');
    assert.equal(u.api._formatUaDateLive('20112'), '20.11.2');
    assert.equal(u.api._formatUaDateLive('20112001'), '20.11.2001');
    assert.equal(u.api._formatUaDateLive('5.'), '05.');
    assert.equal(u.api._formatUaDateLive('05.4.'), '05.04.');
    assert.equal(u.api._formatUaDateLive('1994-08-24'), '24.08.1994');
    assert.equal(u.api._formatUaDateLive('201120261430', true), '20.11.2026 14:30');
    assert.equal(u.api._formatUaDateLive('не-дата'), 'не-дата');
  });
});

describe('UI employees: manager candidate selection (cycle prevention)', () => {
  // E-1 ← E-2 ← E-3 ; E-1 ← E-4 ← E-5 ; E-1 ← E-6
  const hierarchy = [
    { id: 'E-1', fullName: 'Один', managerId: '' },
    { id: 'E-2', fullName: 'Два', managerId: 'E-1' },
    { id: 'E-3', fullName: 'Три', managerId: 'E-2' },
    { id: 'E-4', fullName: 'Чотири', managerId: 'E-1' },
    { id: 'E-5', fullName: 'Пʼять', managerId: 'E-4' },
    { id: 'E-6', fullName: 'Шість', managerId: 'E-1' }
  ];
  function seed() {
    const u = createUiSandbox();
    u.run('employeesList = ' + JSON.stringify(hierarchy) + ';');
    return u;
  }
  const ids = (arr) => JSON.parse(JSON.stringify(arr)).map(x => x.id).sort();

  it('_empDescendantIds returns all transitive descendants', () => {
    const u = seed();
    assert.deepEqual(
      Object.keys(JSON.parse(JSON.stringify(u.run('_empDescendantIds("E-1")')))).sort(),
      ['E-2', 'E-3', 'E-4', 'E-5', 'E-6']
    );
    assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(u.run('_empDescendantIds("E-3")')))), []);
  });

  it('empManagerCandidates excludes the card itself and all its descendants', () => {
    const u = seed();
    // Editing E-2: exclude E-2 and its descendant E-3 → E-1, E-4, E-5, E-6
    assert.deepEqual(ids(u.run('empManagerCandidates("E-2")')), ['E-1', 'E-4', 'E-5', 'E-6']);
    // Editing the root E-1: everything is a descendant → no candidates
    assert.deepEqual(ids(u.run('empManagerCandidates("E-1")')), []);
    // Creating a new card (no id): every existing card is a candidate
    assert.deepEqual(ids(u.run('empManagerCandidates(null)')), ['E-1', 'E-2', 'E-3', 'E-4', 'E-5', 'E-6']);
  });

  it('empDeleteCandidates keeps direct subordinates but excludes indirect descendants of them', () => {
    const u = seed();
    // Deleting E-1: direct subs E-2,E-4,E-6 are allowed; indirect descendants E-3,E-5 are not
    assert.deepEqual(ids(u.run('empDeleteCandidates("E-1")')), ['E-2', 'E-4', 'E-6']);
    // Deleting E-2: only sub E-3 (a leaf) → no indirect exclusion, all others allowed
    assert.deepEqual(ids(u.run('empDeleteCandidates("E-2")')), ['E-1', 'E-3', 'E-4', 'E-5', 'E-6']);
    // Deleting a card that doesn't exist as manager still excludes itself
    assert.ok(!ids(u.run('empDeleteCandidates("E-3")')).includes('E-3'));
  });
});

describe('UI employees: UA_CITIES', () => {
  it('is a non-empty list with no duplicates', () => {
    const u = createUiSandbox();
    const cities = JSON.parse(JSON.stringify(u.run('UA_CITIES')));
    assert.ok(Array.isArray(cities));
    assert.ok(cities.length >= 450 && cities.length <= 460, 'expected 450–460 cities, got ' + cities.length);
    assert.equal(new Set(cities).size, cities.length, 'UA_CITIES must not contain duplicates');
    cities.forEach(c => assert.equal(c, String(c).trim(), 'city must be trimmed'));
    cities.forEach(c => assert.ok(c, 'city must be non-empty'));
  });

  it('contains key Ukrainian cities with current names', () => {
    const u = createUiSandbox();
    const cities = JSON.parse(JSON.stringify(u.run('UA_CITIES')));
    const set = new Set(cities);
    ['Київ', 'Львів', 'Одеса', 'Харків', 'Дніпро', 'Кропивницький', 'Кам\'янське',
      'Звягель', 'Самар', 'Шептицький', 'Чорноморськ', 'Південне', 'Маріуполь', 'Кривий Ріг', 'Вінниця'
    ].forEach(c => assert.ok(set.has(c), 'UA_CITIES missing: ' + c));
  });

  it('is sorted by the Ukrainian alphabet', () => {
    const u = createUiSandbox();
    const cities = JSON.parse(JSON.stringify(u.run('UA_CITIES')));
    const sorted = cities.slice().sort((a, b) => a.localeCompare(b, 'uk'));
    assert.deepEqual(cities, sorted);
  });
});

// ── loadEmployees request lifecycle ───────────────────────────────────────────
// Спільний каркас: мок google.script.run із ручним керуванням відповідями,
// щоб відтворити порядок надходження запитів (включно зі зворотним).
const VIEW_IDS = ['empList', 'empTableCard', 'empEmpty', 'empCount', 'empFD', 'empFC', 'empSr',
  'empClearSearch', 'empResetBtn', 'addEmpBtn', 'empLoading', 'toasts'];
// DOM-вузли, яких торкається справжній logout() (через _syncTgUI/barOff/тощо).
const LOGOUT_IDS = ['mEmpView', 'empViewBody', 'tbar', 'tgNL', 'tgLK', 'tgCB', 'tgCV', 'tgCI',
  'tgDeepLink', 'tgStatus', 'app', 'auth', 'aPs', 'aRemember', 'aErr'];

function setupLifecycleSandbox() {
  const u = createUiSandbox();
  VIEW_IDS.concat(LOGOUT_IDS).forEach(id => u.setElement(id));
  // sessionStorage відсутній у спільному хелпері — додаємо, щоб logout() працював.
  const store = {};
  u.sandbox.sessionStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { Object.keys(store).forEach(k => delete store[k]); }
  };
  u.run(`
    me = { login:'admin', role:'Адмін', hrAccess:true };
    var google = { script: { run: null } };
    window.__pending = [];
    google.script.run = {
      withSuccessHandler: function(cb){ this._ok = cb; return this; },
      withFailureHandler: function(cb){ this._err = cb; return this; },
      getEmployees: function(){ window.__pending.push({ ok:this._ok, err:this._err }); }
    };
  `);
  return u;
}

const items = (ids) => ids.map(id => ({
  id, fullName: 'Особа ' + id, position: 'Посада', dept: 'Відділ', city: 'Київ', topics: ''
}));

describe('UI employees: loadEmployees request lifecycle', () => {
  it('ignores an out-of-order response and keeps the latest refresh', () => {
    const u = setupLifecycleSandbox();

    u.api.loadEmployees(true); // req #1 (stale)
    u.api.loadEmployees(true); // req #2 (latest)
    assert.equal(u.run('window.__pending.length'), 2);

    // Latest resolves first, then the stale one — each in its own turn
    // so the latest handler actually runs (empLoadSeq already invalidated #1).
    u.run('window.__pending[1].ok({ ok:true, items:' + JSON.stringify(items(['E-1', 'E-2'])) + ' });');
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList.map(function(e){return e.id;})'))), ['E-1', 'E-2']);

    u.run('window.__pending[0].ok({ ok:true, items:' + JSON.stringify(items(['E-9'])) + ' });');
    // Stale response must not change state
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList.map(function(e){return e.id;})'))), ['E-1', 'E-2']);
    assert.equal(u.run('employeesLoaded'), true);
    assert.equal(u.elements.empLoading.style.display, 'none');
  });

  it('ignores a response that arrives after logout', () => {
    const u = setupLifecycleSandbox();

    u.api.loadEmployees(true); // pending request of the current session
    assert.equal(u.run('window.__pending.length'), 1);

    // Real logout(): bumps sessionSeq, clears employees state and the view.
    u.run('logout();');
    assert.equal(u.run('me'), null);
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList'))), []);
    assert.equal(u.run('employeesLoaded'), false);
    assert.equal(u.elements.mEmpView.style.display, 'none');

    // The in-flight response lands after the session ended and must be ignored:
    // no state mutation, no toast, no view re-render.
    u.run('window.__pending[0].ok({ ok:true, items:' + JSON.stringify(items(['E-1'])) + ' });');
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList'))), []);
    assert.equal(u.run('employeesLoaded'), false);
    assert.equal(u.elements.toasts.children.length, 0);
    assert.equal(u.elements.empViewBody.innerHTML, '');
  });

  it('a failed refresh preserves the previously loaded records', () => {
    const u = setupLifecycleSandbox();

    // Successful first load populates the cache.
    u.api.loadEmployees();
    u.run('window.__pending[0].ok({ ok:true, items:' + JSON.stringify(items(['E-1', 'E-2'])) + ' });');
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList.map(function(e){return e.id;})'))), ['E-1', 'E-2']);
    assert.equal(u.elements.empTableCard.style.display, '');

    // Forced refresh fails at the transport level → cache and table stay intact.
    u.api.loadEmployees(true);
    u.run('window.__pending[1].err({ message:"boom" });');
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList.map(function(e){return e.id;})'))), ['E-1', 'E-2']);
    assert.equal(u.run('employeesLoaded'), true);
    assert.equal(u.elements.empTableCard.style.display, '');
    assert.equal(u.elements.empLoading.style.display, 'none');

    // Forced refresh rejected by the server (ok:false) → same guarantee.
    u.api.loadEmployees(true);
    u.run('window.__pending[2].ok({ ok:false, err:"Відмовлено" });');
    assert.deepEqual(JSON.parse(JSON.stringify(u.run('employeesList.map(function(e){return e.id;})'))), ['E-1', 'E-2']);
    assert.equal(u.run('employeesLoaded'), true);
    assert.equal(u.elements.empTableCard.style.display, '');
  });
});

// ── Phase 5: employee photo upload transport, demo API, form photo state ─────
describe('UI employees: uploadEmployeePhoto transport & form state', () => {
  it('_argsToParams maps uploadEmployeePhoto to { fileName, base64, mimeType, caller }', () => {
    const u = createUiSandbox();
    assert.deepEqual(
      JSON.parse(JSON.stringify(u.api._argsToParams('uploadEmployeePhoto', ['avatar.jpg', 'AAAA', 'image/jpeg', 'admin']))),
      { fileName: 'avatar.jpg', base64: 'AAAA', mimeType: 'image/jpeg', caller: 'admin' }
    );
  });

  it('uploadEmployeePhoto uses POST via FILE_FNS in GitHub Pages mode', () => {
    const u = createUiSandbox();
    const fetchCalls = [];
    u.sandbox.AbortController = globalThis.AbortController;
    u.sandbox.fetch = (url, opts) => {
      fetchCalls.push({ url, opts });
      return Promise.resolve({ text: () => Promise.resolve(JSON.stringify({ ok: true, url: 'https://drive.google.com/thumbnail?id=F1&sz=w400', fileId: 'F1' })) });
    };
    u.api._callAPI('uploadEmployeePhoto', ['photo.jpg', 'AAAA', 'image/jpeg', 'admin'], () => {}, () => {});
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].opts.method, 'POST');
    const body = JSON.parse(fetchCalls[0].opts.body);
    assert.equal(body.fn, 'uploadEmployeePhoto');
    assert.deepEqual(body.p, { fileName: 'photo.jpg', base64: 'AAAA', mimeType: 'image/jpeg', caller: 'admin' });
  });

  it('_demoAPI uploadEmployeePhoto validates HR rights, MIME and size', () => {
    const u = createUiSandbox();
    u.sandbox.setTimeout = (fn) => { fn(); return 0; };
    u.run('GAS_API_URL = "";');

    let res = null;
    u.run('DEMO.me = { login:"ann", role:"Співробітник", hrAccess:false };');
    u.api._demoAPI('uploadEmployeePhoto', ['a.jpg', 'AAAA', 'image/jpeg', 'ann'], r => { res = r; });
    assert.equal(res.ok, false);
    assert.equal(res.err, 'Недостатньо прав');

    u.run('DEMO.me = { login:"admin", role:"Адмін", hrAccess:true };');
    u.api._demoAPI('uploadEmployeePhoto', ['a.svg', 'AAAA', 'image/svg+xml', 'admin'], r => { res = r; });
    assert.equal(res.ok, false);

    u.api._demoAPI('uploadEmployeePhoto', ['a.jpg', 'AAAA', 'image/jpeg', 'admin'], r => { res = r; });
    assert.equal(res.ok, true);
    assert.equal(res.url, 'data:image/jpeg;base64,AAAA');
    assert.match(res.fileId, /^demo-photo-/);
  });

  it('_readEmpForm omits photoUrl when clean on edit and includes it when dirty or new with photo', () => {
    const u = createUiSandbox();
    ['efName', 'efDept', 'efPos', 'efPhone', 'efEmail', 'efCity', 'efSched', 'efMgr', 'efTopics', 'efBirth', 'efStart',
      'efPhotoPreview', 'efPhotoInp', 'efPhotoUploadBtn', 'efPhotoRemoveBtn', 'efSaveBtn'].forEach(id => u.setElement(id));
    u.elements.efName.value = 'Іван Петренко';
    u.elements.efDept.value = 'IT';
    u.elements.efPos.value = 'Dev';

    // Editing with untouched photo → photoUrl omitted (undefined)
    u.run('editEmpId = "E-1"; _efPhotoUrl = "https://drive.google.com/thumbnail?id=X&sz=w400"; _efPhotoDirty = false;');
    const cleanEdit = JSON.parse(JSON.stringify(u.api._readEmpForm()));
    assert.equal('photoUrl' in cleanEdit, false);

    // Removing photo marks dirty and sends photoUrl: ""
    u.api.removeEmpPhoto();
    const afterRemove = JSON.parse(JSON.stringify(u.api._readEmpForm()));
    assert.equal(afterRemove.photoUrl, '');

    // Creating new card with uploaded photo sends photoUrl
    u.run('editEmpId = null; _efPhotoUrl = "https://drive.google.com/thumbnail?id=Y&sz=w400"; _efPhotoDirty = false;');
    const newWithPhoto = JSON.parse(JSON.stringify(u.api._readEmpForm()));
    assert.equal(newWithPhoto.photoUrl, 'https://drive.google.com/thumbnail?id=Y&sz=w400');
  });
});
