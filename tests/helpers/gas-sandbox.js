'use strict';
/**
 * СТАРТОВИЙ хелпер для юніт-тестів Code_v5_api.gs.
 * Побудований на базі харнеса, яким уже перевіряли rename-логіку (43/43 PASS).
 *
 * ВАЖЛИВО: перед комітом прогнати smoke-тести пісочниці (roundtrip getValues/setValues/
 * appendRow/deleteRow/Properties), щоб переконатись, що мок поводиться як справжній Sheets.
 *
 * Використання:
 *   const { createSandbox } = require('./helpers/gas-sandbox');
 *   const t = createSandbox({ sheets: { Users: [[...], ...], Tasks: [...] } });
 *   const res = t.api.updateUser('old@x', { login: 'new@x' }, 'admin@x');
 *   t.rows('Users') // поточні рядки аркуша в пам'яті
 *
 * НЕ комітити/не пушити без перевірки.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DEFAULT_GS = path.resolve(__dirname, '..', '..', 'Code_v5_api.gs');

// Значення клітинки клонуємо: Date — окремим обʼєктом (Sheets віддає новий Date),
// решта типів — як є.
function cloneCell(v) {
  return (v instanceof Date) ? new Date(v.getTime()) : v;
}

// Порожні клітинки Sheets віддає як '' (не null/undefined);
// провідний одинарний апостроф Google Sheets споживає як текстовий префікс при читанні getValues().
function cellValue(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && v.charAt(0) === "'") return v.slice(1);
  return cloneCell(v);
}

function makeSheet(rows) {
  const data = (rows || []).map(r => r.map(cloneCell));
  const ensure = (r, c) => {
    while (data.length < r) data.push([]);
    const row = data[r - 1];
    while (row.length < c) row.push('');
  };
  const isBlank = v => v === '' || v === null || v === undefined;

  // Останній рядок із вмістом (0/false — теж вміст), як у Sheets
  const lastContentRow = () => {
    for (let i = data.length - 1; i >= 0; i--) {
      const row = data[i] || [];
      if (row.some(v => !isBlank(v))) return i + 1;
    }
    return 0;
  };
  // Остання колонка із вмістом у межах рядків із вмістом
  const lastContentCol = rowsCount => {
    let col = 0;
    for (let i = 0; i < rowsCount; i++) {
      const row = data[i] || [];
      for (let j = row.length - 1; j >= 0; j--) {
        if (!isBlank(row[j])) { if (j + 1 > col) col = j + 1; break; }
      }
    }
    return col;
  };

  return {
    _rows: data,
    // The mock grid grows on write, so it never runs out of columns
    getMaxColumns() { return Math.max(26, ...data.map(r => r.length)); },
    insertColumnsAfter() {},
    getDataRange() {
      // Межі — за вмістом у момент створення діапазону (як у Sheets),
      // значення читаються актуальні в цих межах.
      const height = lastContentRow();
      const width = lastContentCol(height);
      return {
        getValues: () => {
          const out = [];
          for (let i = 0; i < height; i++) {
            const row = data[i] || [];
            const r = [];
            for (let j = 0; j < width; j++) r.push(cellValue(row[j]));
            out.push(r);
          }
          return out;
        }
      };
    },
    getRange(r, c, nr, nc) {
      // Дефолт лише для пропущеного аргументу; явний 0 — помилка, як у Sheets.
      // Координати одно-базові, тому мають бути додатними цілими.
      if (!Number.isInteger(r) || r < 1) throw new Error('The row of the range must be at least 1');
      if (!Number.isInteger(c) || c < 1) throw new Error('The column of the range must be at least 1');
      if (nr === undefined) nr = 1;
      if (nc === undefined) nc = 1;
      if (!Number.isInteger(nr) || nr < 1) throw new Error('The number of rows in the range must be at least 1');
      if (!Number.isInteger(nc) || nc < 1) throw new Error('The number of columns in the range must be at least 1');
      return {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = data[r - 1 + i] || [];
            const rr = [];
            for (let j = 0; j < nc; j++) rr.push(cellValue(row[c - 1 + j]));
            out.push(rr);
          }
          return out;
        },
        // Як у Sheets: порожній рядок, якщо у клітинці немає формули.
        getFormula() {
          const row = data[r - 1] || [];
          const cell = row[c - 1];
          return (typeof cell === 'string' && cell.charAt(0) === '=') ? cell : '';
        },
        // setValue записує в усі клітинки діапазону (як у Sheets), не лише в першу
        setValue(v) {
          for (let i = 0; i < nr; i++) {
            for (let j = 0; j < nc; j++) { ensure(r + i, c + j); data[r + i - 1][c + j - 1] = cloneCell(v); }
          }
          return this;
        },
        setNumberFormat() { return this; },
        setValues(vals) {
          if (!Array.isArray(vals) || vals.length !== nr) {
            throw new Error('setValues: range expects ' + nr + ' row(s), got ' + (Array.isArray(vals) ? vals.length : typeof vals));
          }
          for (const row of vals) {
            if (!Array.isArray(row) || row.length !== nc) {
              throw new Error('setValues: range expects ' + nc + ' column(s) per row');
            }
          }
          for (let i = 0; i < nr; i++) {
            for (let j = 0; j < nc; j++) { ensure(r + i, c + j); data[r + i - 1][c + j - 1] = cloneCell(vals[i][j]); }
          }
          return this;
        }
      };
    },
    // Додає після останнього рядка з вмістом (а не після довжини масиву).
    // Повертає аркуш — Apps Script дозволяє ланцюжок.
    appendRow(arr) {
      const row = arr.map(cloneCell);
      const dest = lastContentRow() + 1;
      while (data.length < dest - 1) data.push([]);
      data[dest - 1] = row;
      return this;
    },
    getLastRow() { return lastContentRow(); },
    getMaxRows() { return data.length; },
    // Одно-базові індекси; invalid/поза межами — помилка без зміни даних.
    // Повертає аркуш для ланцюжка.
    deleteRow(i) {
      if (!Number.isInteger(i) || i < 1 || i > data.length) {
        throw new Error('The row number must be between 1 and the last row');
      }
      data.splice(i - 1, 1);
      return this;
    }
  };
}

// Скільки хвилин зсув часового поясу `tz` відносно UTC на момент `date`.
// Підтримує "UTC", "GMT", фіксовані "GMT+02:00"/"GMT+2", IANA ("Europe/Kyiv").
function tzOffsetMinutes(tz, date) {
  if (!tz) return -date.getTimezoneOffset();
  const s = String(tz).trim();
  const m = s.match(/^(?:GMT|UTC)(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/i);
  if (m) {
    if (!m[1]) return 0;
    const sign = m[1] === '-' ? -1 : 1;
    return sign * (Number(m[2]) * 60 + Number(m[3] || 0));
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: s, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(date);
    const get = t => Number(parts.find(p => p.type === t).value);
    const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    return Math.round((asUTC - date.getTime()) / 60000);
  } catch (_) {
    return -date.getTimezoneOffset();
  }
}

// Перетворює поля рядка на "стіні" часового поясу `tz` у момент UTC.
function wallTimeToDate(y, mo, d, h, mi, s, tz) {
  const base = Date.UTC(y, mo - 1, d, h, mi, s);
  let ts = base - tzOffsetMinutes(tz, new Date(base)) * 60000;
  ts = base - tzOffsetMinutes(tz, new Date(ts)) * 60000;
  return new Date(ts);
}

// Дата/час у часовому поясі `tz` (а не хоста).
function zonedParts(date, tz) {
  const off = tzOffsetMinutes(tz, date);
  const shifted = new Date(date.getTime() + off * 60000);
  return {
    y: shifted.getUTCFullYear(),
    mo: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    mi: shifted.getUTCMinutes(),
    s: shifted.getUTCSeconds()
  };
}

// Розбиває SimpleDateFormat-патерн на токени дат і літерали в лапках:
// "yyyy-MM-dd'T'HH:mm" -> {tokens:['yyyy','-','MM','dd','T','HH',':','mm']}.
// Вміст лапок стає літералом без самих лапок, як у Apps Script.
function tokenizePattern(fmt) {
  const out = [];
  const tokenRx = /^(yyyy|MM|dd|HH|mm|ss)/;
  let i = 0;
  while (i < fmt.length) {
    const ch = fmt[i];
    if (ch === "'") {
      if (fmt[i + 1] === "'") { out.push({ lit: "'" }); i += 2; continue; }
      let j = i + 1, buf = '', closed = false;
      while (j < fmt.length) {
        if (fmt[j] === "'") {
          if (fmt[j + 1] === "'") { buf += "'"; j += 2; continue; }
          closed = true;
          break;
        }
        buf += fmt[j++];
      }
      // Незакритий лапковий літерал — невалідний патерн, як у SimpleDateFormat.
      if (!closed) return null;
      out.push({ lit: buf });
      i = j + 1;
      continue;
    }
    const rest = fmt.slice(i);
    const tok = rest.match(tokenRx);
    if (tok) { out.push({ tok: tok[1] }); i += tok[1].length; continue; }
    // Непідтримувані літери патерну (X, T, z...) — не літерали: повертаємо
    // null, щоб parseDate не приймав «сміттєвий» формат за валідний.
    if (/[A-Za-z]/.test(ch)) return null;
    let buf = ch;
    i++;
    while (i < fmt.length && fmt[i] !== "'" && !fmt.slice(i).match(tokenRx) && !/[A-Za-z]/.test(fmt[i])) { buf += fmt[i++]; }
    out.push({ lit: buf });
  }
  return out;
}

function fmtDate(d, tz, f) {
  const date = d instanceof Date ? d : new Date(d);
  if (!Number.isFinite(date.getTime())) return ''; // невалідна дата
  const p = n => String(n).padStart(2, '0');
  const z = zonedParts(date, tz);
  const parts = tokenizePattern(String(f));
  if (!parts) return ''; // непідтримуваний патерн — порожній рядок, як і домовлено
  const val = { yyyy: z.y, MM: p(z.mo), dd: p(z.d), HH: p(z.h), mm: p(z.mi), ss: p(z.s) };
  return parts
    .map(t => (t.tok !== undefined ? String(val[t.tok]) : t.lit))
    .join('');
}

// Розбір `s` за форматом `f` і часовим поясом `tz`. Формат може мати поля
// yyyy/MM/dd/HH/mm/ss у будь-якому порядку та з будь-якими роздільниками.
// Повертає null для непідтримуваного формату чи некоректної дати, щоб тест явно
// падав, а не мовчки брав хост-дату.
const DATE_FIELD_ORDER = { yyyy: 'y', MM: 'mo', dd: 'd', HH: 'h', mm: 'mi', ss: 's' };
// Розрядність: рік — рівно 4; решта — 1..2, якщо між полями є роздільник
// (SimpleDateFormat не вимагає провідних нулів у розділених полях).
const DATE_FIELD_MAX = { yyyy: 4, MM: 2, dd: 2, HH: 2, mm: 2, ss: 2 };

function fieldPattern(tok, ambiguous) {
  if (tok === 'yyyy') return '(\\d{4})';
  const max = DATE_FIELD_MAX[tok];
  return ambiguous ? '(\\d{2})' : '(\\d{1,' + max + '})';
}

function parseDate(s, tz, f) {
  const parts = tokenizePattern(String(f || ''));
  if (!parts || !parts.some(t => t.tok)) return null;

  let regex = '^';
  const order = [];
  for (let k = 0; k < parts.length; k++) {
    const part = parts[k];
    if (part.tok !== undefined) {
      // Суміжні числові поля без роздільника (MMdd) потребують фіксованої ширини
      const prev = parts[k - 1];
      const next = parts[k + 1];
      const ambiguous = (prev && prev.tok !== undefined) || (next && next.tok !== undefined);
      regex += fieldPattern(part.tok, ambiguous);
      order.push(part.tok);
    } else {
      regex += part.lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  regex += '$';

  const match = String(s).match(new RegExp(regex));
  if (!match) return null;

  // Як SimpleDateFormat: без року — 1970, без решти полів — їхні мінімуми
  const v = { y: 1970, mo: 1, d: 1, h: 0, mi: 0, s: 0 };
  order.forEach((tok, idx) => { v[DATE_FIELD_ORDER[tok]] = Number(match[idx + 1]); });

  if (v.mo < 1 || v.mo > 12 || v.d < 1 || v.d > 31 || v.h > 23 || v.mi > 59 || v.s > 59) return null;

  const date = wallTimeToDate(v.y, v.mo, v.d, v.h, v.mi, v.s, tz);
  const back = zonedParts(date, tz);
  if (back.y !== v.y || back.mo !== v.mo || back.d !== v.d || back.h !== v.h || back.mi !== v.mi) return null;
  return date;
}

function createSandbox(opts) {
  opts = opts || {};
  const sheetData = opts.sheets || {};
  const sheets = {};
  Object.keys(sheetData).forEach(n => { sheets[n] = makeSheet(sheetData[n]); });

  // Кожен scope (script/user/document) має власне сховище, як в Apps Script.
  // opts.props привʼязаний до script-scope (його повертає t.props).
  // Script Properties зберігає значення рядками, тож і початкові значення
  // приводимо до String(), як це робить setProperty.
  const toStringProps = src => {
    // Прототип-вільне сховище: ключ "__proto__" має лишатися звичайною
    // рядковою властивістю, як у справжніх Script Properties.
    const out = Object.create(null);
    Object.keys(src || {}).forEach(k => { out[k] = String(src[k]); });
    return out;
  };
  const props = toStringProps(opts.props);
  const userPropsStore = toStringProps(opts.userProps);
  const docPropsStore = toStringProps(opts.documentProps);
  const calls = { fetch: [], mail: [], calendar: [], drive: [] };
  const log = [];
  // Кеш з TTL і керованим годинником, щоб тести могли перевіряти
  // прострочення без реальних затримок.
  const cacheMap = Object.create(null);
  let cacheNow = typeof opts.now === 'number' ? opts.now : Date.now();
  const clock = {
    now: () => cacheNow,
    set: ms => { cacheNow = ms; },
    advance: ms => { cacheNow += ms; }
  };
  const CACHE_DEFAULT_TTL = 600;
  const cacheGet = k => {
    const entry = cacheMap[k];
    if (!entry) return null;
    if (entry.expiresAt !== null && cacheNow >= entry.expiresAt) { delete cacheMap[k]; return null; }
    return entry.value;
  };
  const cachePut = (k, v, expirationInSeconds) => {
    const ttl = expirationInSeconds === undefined ? CACHE_DEFAULT_TTL : Number(expirationInSeconds);
    cacheMap[k] = { value: String(v), expiresAt: ttl > 0 ? cacheNow + ttl * 1000 : null };
  };
  let uuidCounter = 0;

  const spreadsheet = {
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => { sheets[n] = makeSheet([]); return sheets[n]; },
    getSpreadsheetTimeZone: () => opts.tz || 'Europe/Kyiv',
    getId: () => opts.ssId || 'MOCK_SS_ID',
    getSheets: () => Object.values(sheets),
    getUrl: () => 'https://docs.google.com/spreadsheets/d/MOCK/edit'
  };

  const makePropsStore = store => {
    // Лише власні ключі: getProperty('toString') має давати null, а не
    // успадкований метод прототипу.
    const own = k => Object.prototype.hasOwnProperty.call(store, k);
    const api = {
      // Прототип-вільна копія, щоб "__proto__" повертався як власний ключ,
      // а не спрацьовував як setter прототипу.
      getProperties: () => Object.assign(Object.create(null), store),
      getProperty: k => (own(k) ? store[k] : null),
      setProperty: (k, v) => { store[k] = String(v); return api; },
      deleteProperty: k => { if (own(k)) delete store[k]; return api; }
    };
    return api;
  };
  const scriptProps = makePropsStore(props);
  const userProps = makePropsStore(userPropsStore);
  const docProps = makePropsStore(docPropsStore);

  const utilities = {
    getUuid: () => String(++uuidCounter).padStart(8, '0') + '-0000-4000-8000-' + String(uuidCounter).padStart(12, '0'),
    formatDate: fmtDate,
    parseDate: parseDate,
    base64Decode: (s) => Array.from(Buffer.from(String(s || ''), 'base64')),
    newBlob: (bytes, mime, name) => ({
      getUrl: () => 'https://drive.mock/' + encodeURIComponent(name || 'file'),
      getName: () => name || 'file',
      setSharing() { return this; }
    }),
    sleep: () => {}
  };

  let driveFileSeq = 0;
  const driveFolders = Object.create(null);
  const driveFiles = Object.create(null);
  const makeIter = (arr) => {
    let idx = 0;
    return { hasNext: () => idx < arr.length, next: () => arr[idx++] };
  };
  const makeDriveFile = (id, name, folder) => {
    const rec = { id, name: name || 'file', folder, trashed: false, sharing: null, createdAt: clock.now() };
    const fileObj = {
      getId: () => rec.id,
      getName: () => rec.name,
      getUrl: () => 'https://drive.google.com/file/d/' + rec.id + '/view',
      getDateCreated: () => new Date(rec.createdAt),
      setSharing(access, perm) { rec.sharing = { access, perm }; return this; },
      setTrashed(v) {
        rec.trashed = Boolean(v);
        calls.drive.push({ op: 'setTrashed', id: rec.id, trashed: rec.trashed });
        return this;
      },
      isTrashed: () => rec.trashed,
      getParents: () => makeIter(rec.folder ? [rec.folder] : [])
    };
    driveFiles[id] = { rec, fileObj };
    return fileObj;
  };
  const makeDriveFolder = (name) => {
    const folderName = name || 'MockFolder';
    const folderFiles = [];
    const folderObj = {
      getName: () => folderName,
      setSharing() { return this; },
      getFiles: () => makeIter(folderFiles.slice()),
      createFile: (blob) => {
        const id = 'FILE_' + (++driveFileSeq);
        const fname = (blob && typeof blob.getName === 'function') ? blob.getName() : 'file';
        calls.drive.push({ op: 'createFile', id, name: fname, folder: folderName });
        const f = makeDriveFile(id, fname, folderObj);
        folderFiles.push(f);
        return f;
      }
    };
    return folderObj;
  };
  const driveApp = {
    getFoldersByName: (n) => makeIter(driveFolders[n] ? [driveFolders[n]] : []),
    createFolder: (n) => {
      calls.drive.push({ op: 'createFolder', name: n });
      const f = makeDriveFolder(n);
      driveFolders[n] = f;
      return f;
    },
    getFolderById: () => makeDriveFolder('MockFolder'),
    getFileById: (id) => {
      if (driveFiles[id]) return driveFiles[id].fileObj;
      return makeDriveFile(id || 'FILE_ID', 'external', makeDriveFolder('OtherFolder'));
    },
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE' },
    Permission: { VIEW: 'VIEW', NONE: 'NONE' }
  };
  const calendarApp = {
    getDefaultCalendar: () => ({
      createEvent: (...a) => {
        calls.calendar.push(a);
        return { getId: () => 'evt@google.com', getUrl: () => 'https://calendar.mock/evt' };
      }
    })
  };

  const sandbox = {
    // Мок-функції повертають хост-`Date`; віддаємо той самий конструктор у контекст,
    // щоб `instanceof Date` всередині Code_v5_api.gs працював однаково.
    Date,
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, flush: () => {} },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    PropertiesService: { getScriptProperties: () => scriptProps, getUserProperties: () => userProps, getDocumentProperties: () => docProps },
    Utilities: utilities,
    Logger: { log: (...a) => log.push(a) },
    ContentService: {
      MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
      createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => cacheGet(k),
        put: (k, v, expirationInSeconds) => { cachePut(k, v, expirationInSeconds); },
        getAll: ks => { const o = {}; (ks || []).forEach(k => { const v = cacheGet(k); if (v != null) o[k] = v; }); return o; },
        putAll: (vals, expirationInSeconds) => { Object.keys(vals || {}).forEach(k => cachePut(k, vals[k], expirationInSeconds)); },
        remove: k => { delete cacheMap[k]; }
      })
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        calls.fetch.push({ url, opts: o });
        return { getContentText: () => (opts.fetchResponse || '{}'), getResponseCode: () => 200, getHeaders: () => ({}) };
      },
      fetchAll: (reqs) => {
        calls.fetchAll = (calls.fetchAll || 0) + 1;
        return (reqs || []).map(r => {
          const url = typeof r === 'string' ? r : r.url;
          calls.fetch.push({ url, opts: r });
          return { getContentText: () => (opts.fetchResponse || '{}'), getResponseCode: () => 200, getHeaders: () => ({}) };
        });
      }
    },
    MailApp: { sendEmail: (...a) => { calls.mail.push(a); } },
    DriveApp: driveApp,
    CalendarApp: calendarApp,
    ScriptApp: {
      WeekDay: { MONDAY: 'MONDAY', TUESDAY: 'TUESDAY' },
      getService: () => ({ getUrl: () => 'https://script.google.com/mock' })
    },
    Session: { getActiveUser: () => ({ getEmail: () => 'test@example.com' }) },
    console
  };

  vm.createContext(sandbox);
  const gsPath = opts.gsPath || DEFAULT_GS;
  const code = fs.readFileSync(gsPath, 'utf8');
  vm.runInContext(code, sandbox, { filename: 'Code_v5_api.gs' });
  // Extra project .gs files (e.g. HrFacilitiesSeed.gs): in Apps Script all files share
  // one global scope, so they are loaded into the same context.
  (opts.extraGsPaths || []).forEach(p => {
    vm.runInContext(fs.readFileSync(p, 'utf8'), sandbox, { filename: path.basename(p) });
  });

  // api.updateUser(...) -> реальна функція з vm-контексту
  const api = new Proxy({}, { get: (_t, k) => sandbox[k] });

  return {
    sandbox,
    api,
    sheets,
    props,
    calls,
    log,
    clock,
    run: (js) => vm.runInContext(js, sandbox),
    rows: (name) => (sheets[name] ? sheets[name]._rows : undefined),
    setProps: (obj) => { Object.keys(obj || {}).forEach(k => { props[k] = String(obj[k]); }); }
  };
}

module.exports = { createSandbox, makeSheet, DEFAULT_GS, fmtDate, parseDate };
