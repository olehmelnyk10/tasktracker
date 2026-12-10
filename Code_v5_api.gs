/**
 * TaskTracker v5 — Рамедас Україна
 * ─────────────────────────────────
 * Виправлення v5:
 *  1. Telegram: детальне логування, виправлена прив'язка
 *  2. Статус "На роботі" замість "Вільний" скрізь
 *  3. Права: Виконано/Скасовано — тільки автор задачі
 *  4. Ролі: Співробітник (новий) = Працівник
 *  5. getWorkloadForDate доступний ВСІМ (не тільки менеджерам)
 *  6. getUserDayPlan доступний ВСІМ
 *  7. Telegram sendMessage з повним логуванням відповіді
 */

const TZ       = "Europe/Kyiv";
const ROLE_MGR = ["Адмін", "Дирекція", "Керівник"];
// Всі ролі системи
const ALL_ROLES = ["Адмін", "Дирекція", "Керівник", "Співробітник"];
// Статус "На роботі" замість старого "Вільний"
const STATUS_AT_WORK = "На роботі";

// ─── ВХІДНА ТОЧКА ────────────────────────────────
// ─── CORS ────────────────────────────────────────────────────
function _cors(out) {
  return out.setMimeType(ContentService.MimeType.JSON);
}
function _ok(data) {
  return _cors(ContentService.createTextOutput(JSON.stringify(data)));
}
function _err(msg) {
  return _cors(ContentService.createTextOutput(JSON.stringify({ ok: false, err: String(msg) })));
}

// ─── GET: ?fn=loginUser&p={"login":"...","password":"..."} ────
function doGet(e) {
  try {
    const p = e && e.parameter ? e.parameter : {};
    const fn = p.fn || "";
    let params = {};
    try { params = p.p ? JSON.parse(p.p) : {}; } catch(_) {}
    if (!fn) return _ok({ ok: true, app: "TaskTracker", version: "5.0" });
    return _route(fn, params);
  } catch(err) { return _err("doGet: " + err.message); }
}

// ─── РОУТЕР ──────────────────────────────────────────────────
function _route(fn, p) {
  switch (fn) {
    case "loginUser":          return _ok(loginUser(p.login, p.password));
    case "getAppData":         return _ok(getAppData(p.caller));
    case "getArchiveTasks":    return _ok(getArchiveTasks(p.caller));
    case "getRawUsers":        return _ok({ ok: true, rows: getRawUsers() });
    case "createTask":         return _ok(createTask(p.data, p.caller));
    case "updateTaskStatus":   return _ok(updateTaskStatus(p.taskId, p.status, p.caller, p.revComment||"", p.waitReason||""));
    case "editTask":           return _ok(editTask(p.taskId, p.data, p.caller));
    case "deleteTask":         return _ok(deleteTask(p.taskId, p.caller));
    case "addComment":         return _ok(addComment(p.taskId, p.text, p.caller));
    case "getComments":        return _ok({ ok: true, comments: getComments(p.taskId) });
    case "getTaskActivity":    return _ok(getTaskActivity(p.taskId, p.caller));
    case "uploadTaskFile":     return _ok(uploadTaskFile(p.taskId, p.fileName, p.base64, p.mimeType, p.caller));
    case "addDriveLinkToTask": return _ok(addDriveLinkToTask(p.taskId, p.url, p.name, p.caller));
    case "getTaskFiles":       return _ok(getTaskFiles(p.taskId));
    case "deleteTaskFile":     return _ok(deleteTaskFile(p.fileId, p.caller));
    case "getAnalytics":       return _ok(getAnalytics(p.caller, p.dept||"", p.period||"month", p.employee||"", p.dateFrom||"", p.dateTo||""));
    case "setWorkload":        return _ok(setWorkload(p.login, p.date, p.startTime, p.endTime, p.status, p.note, p.caller));
    case "getWorkloadForDate": return _ok(getWorkloadForDate(p.date, p.caller));
    case "getUserDayPlan":     return _ok(getUserDayPlan(p.login, p.date, p.caller));
    case "saveDayPlan":        return _ok(saveDayPlan(p.login, p.date, p.slots, p.caller));
    case "getInfoRecords":     return _ok(getInfoRecords(p.dept||"", p.caller));
    case "saveInfoRecord":     return _ok(saveInfoRecord(p.rec, p.caller));
    case "deleteInfoRecord":   return _ok(deleteInfoRecord(p.id, p.caller));
    case "uploadInfoFile":     return _ok(uploadInfoFile(p.infoId, p.fileName, p.base64, p.mimeType, p.caller));
    case "getInfoFiles":       return _ok(getInfoFiles(p.infoId));
    case "deleteInfoFile":     return _ok(deleteInfoFile(p.fileId, p.caller));
    case "addUser":            return _ok(addUser(p.data, p.caller));
    case "updateUser":         return _ok(updateUser(p.oldLogin, p.data, p.caller));
    case "deleteUser":         return _ok(deleteUser(p.login, p.caller));
    case "deactivateUser":     return _ok(deactivateUser(p.login, p.transferTo||"", p.caller));
    case "reactivateUser":     return _ok(reactivateUser(p.login, p.caller));
    case "generateTgCode":     return _ok(generateTgCode(p.caller));
    case "getTgBotName":       return _ok(getTgBotName());
    case "getNotifPrefs":      return _ok({ ok: true, prefs: getNotifPrefs(p.caller) });
    case "saveNotifPrefs":     return _ok(saveNotifPrefs(p.prefs, p.caller));
    case "registerWebhookUI":  return _ok(registerWebhookUI(p.caller, p.url));
    case "disconnectTg":       return _ok(disconnectTg(p.caller));
    case "getAnnouncements":   return _ok(getAnnouncements());
    case "saveAnnouncement":   return _ok(saveAnnouncement(p.data, p.caller));
    case "deleteAnnouncement": return _ok(deleteAnnouncement(p.id, p.caller));
    case "getEmployees":       return _ok(getEmployees(p.caller));
    case "saveEmployee":       return _ok(saveEmployee(p.data, p.caller));
    case "deleteEmployee":     return _ok(deleteEmployee(p.id, p.reassignMode||"clear", p.reassignToId||"", p.newManager||null, p.caller));
    case "uploadEmployeePhoto":return _ok(uploadEmployeePhoto(p.fileName, p.base64, p.mimeType, p.caller));
    default:                   return _err("Unknown function: " + fn);
  }
}

function getAppUrl() {
  try { return ScriptApp.getService().getUrl(); } catch(_) { return ""; }
}

// ─── ДОПОМІЖНІ ───────────────────────────────────
function ss()     { return SpreadsheetApp.getActiveSpreadsheet(); }
function sh(name) { return ss().getSheetByName(name); }

function getOrCreate(name, headers) {
  let s = sh(name);
  if (!s) {
    s = ss().insertSheet(name);
    if (headers && headers.length) s.appendRow(headers);
  } else if (headers && headers.length && s.getLastRow() === 0) {
    s.appendRow(headers);
  }
  return s;
}

// Безпечна міграція наявного аркуша: дописує заголовок у конкретну колонку,
// лише якщо там порожньо. Наявні заголовки/дані не перезаписуються.
// Формулу або інше непорожнє значення в клітинці не чіпаємо — повідомляємо про конфлікт.
function _ensureHeaderCell(sheet, col, header) {
  if (!sheet) throw new Error("Аркуш для заголовка «" + header + "» не знайдено");
  const range = sheet.getRange(1, col);
  const formula = range.getFormula();
  if (formula) {
    throw new Error("Клітинка заголовка «" + header + "» (стовпець " + col +
      ") містить формулу " + formula + " — заголовок не встановлено, щоб не перезаписати її");
  }
  const raw = range.getValues()[0][0];
  const cur = String(raw === null || raw === undefined ? "" : raw).trim();
  if (!cur) {
    range.setValue(header); // порожньо — пишемо; помилка запису (напр. захист) прокидається далі
  } else if (cur !== header) {
    throw new Error("Клітинка заголовка «" + header + "» (стовпець " + col +
      ") містить інше значення «" + cur + "» — заголовок не змінено");
  }
  // cur === header — уже правильний заголовок, нічого не робимо
}

const NOTIF_KEYS = ["newTask", "comments", "status", "deadline", "executors", "reminders"];

function getNotifPrefs(login) {
  const prefs = {};
  NOTIF_KEYS.forEach(k => { prefs[k] = true; });
  const cl = String(login || "").toLowerCase().trim();
  if (!cl) return prefs;
  try {
    const raw = cfg("NOTIF_PREFS:" + cl);
    if (raw) {
      const parsed = JSON.parse(raw);
      NOTIF_KEYS.forEach(k => {
        if (parsed[k] !== undefined) prefs[k] = Boolean(parsed[k]);
      });
    }
  } catch(_) {}
  return prefs;
}

function saveNotifPrefs(prefs, callerLogin) {
  try {
    const u = getUser(callerLogin);
    if (!u || !u.active) return { ok: false, err: u ? "Акаунт деактивовано" : "Не авторизовано" };
    const cl = u.login;
    const clean = {};
    NOTIF_KEYS.forEach(k => {
      clean[k] = prefs && prefs[k] !== undefined ? Boolean(prefs[k]) : true;
    });
    const key = "NOTIF_PREFS:" + cl;
    const sheet = getOrCreate("Settings", ["key", "value"]);
    const rows = sheet.getDataRange().getValues();
    let updated = false;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === key) {
        sheet.getRange(i + 1, 2).setValue(JSON.stringify(clean));
        updated = true;
        break;
      }
    }
    if (!updated) sheet.appendRow([key, JSON.stringify(clean)]);
    _invalidateCfgCache();
    return { ok: true, prefs: clean };
  } catch(e) { return { ok: false, err: e.message }; }
}

let _cfgCache = null;
function _invalidateCfgCache() { _cfgCache = null; }
function cfg(key) {
  try {
    if (!_cfgCache) {
      const s = sh("Settings");
      if (!s) return "";
      const map = new Map();
      const rows = s.getDataRange().getValues();
      for (const r of rows) {
        const k = String(r[0]).trim();
        if (k && !map.has(k)) map.set(k, String(r[1]).trim());
      }
      _cfgCache = map;
    }
    return _cfgCache.get(String(key).trim()) || "";
  } catch(_) { return ""; }
}

let _cachedSheetTz = "";
function _sheetTz() {
  if (!_cachedSheetTz) {
    try { _cachedSheetTz = ss().getSpreadsheetTimeZone() || TZ; }
    catch(_) { _cachedSheetTz = TZ; }
  }
  return _cachedSheetTz;
}

const _EN_MONTHS = {Jan:"01",Feb:"02",Mar:"03",Apr:"04",May:"05",Jun:"06",Jul:"07",Aug:"08",Sep:"09",Oct:"10",Nov:"11",Dec:"12"};

function _cellIso(val, dateOnly) {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return "";
    const s = Utilities.formatDate(val, _sheetTz(), dateOnly ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm");
    return dateOnly ? s : s.replace(/ 00:00$/, "");
  }
  const str = String(val).trim().replace(/^'+/, "");
  if (!str || str === "—") return "";
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  if (m) {
    const d = m[1] + "-" + m[2] + "-" + m[3];
    if (dateOnly) return d;
    return (m[4] && m[4] !== "00:00") ? (d + " " + m[4]) : d;
  }
  m = str.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}:\d{2})(?::\d{2})?)?$/);
  if (m) {
    const d = m[3] + "-" + m[2] + "-" + m[1];
    if (dateOnly) return d;
    return (m[4] && m[4] !== "00:00") ? (d + " " + m[4]) : d;
  }
  m = str.match(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{4})(?:\s+(\d{2}:\d{2})(?::\d{2})?(?:\s+GMT[+-]\d{4}(?:\s+\([^)]+\))?)?)?$/);
  if (m && _EN_MONTHS[m[1]]) {
    const d = m[3] + "-" + _EN_MONTHS[m[1]] + "-" + String(m[2]).padStart(2, "0");
    if (dateOnly) return d;
    return (m[4] && m[4] !== "00:00") ? (d + " " + m[4]) : d;
  }
  return "";
}

function _fmtDateUA(val) {
  const iso = _cellIso(val, true);
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? (m[3] + "." + m[2] + "." + m[1]) : iso;
}

function _fmtDateTimeUA(val) {
  const iso = _cellIso(val, false);
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?$/);
  if (!m) return iso;
  return m[3] + "." + m[2] + "." + m[1] + (m[4] ? " " + m[4] : "");
}

function _isSkipUserRow(r) {
  if (!r || !r[0]) return true;
  const lg = String(r[0]).toLowerCase().trim();
  if (!lg || lg === "login" || lg === "h" || lg.indexOf("tasktracker") !== -1 || lg.indexOf("🎯") !== -1) return true;
  if (String(r[1]||"").toLowerCase().trim() === "name" && String(r[3]||"").toLowerCase().trim() === "role") return true;
  return false;
}

function nowStr() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm:ss");
}

function uid() {
  return "T-" + Utilities.getUuid().substring(0, 8).toUpperCase();
}

function parseExecs(raw) {
  if (!raw || raw === "[]" || raw === "null" || raw === "undefined") return [];
  try {
    const a = JSON.parse(raw);
    if (Array.isArray(a)) return a.map(s => String(s).toLowerCase().trim()).filter(Boolean);
  } catch(_) {}
  return String(raw).split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
}

// Суміжні виконавці (колонка 8): JSON-масив ["a@x","b@x"] або "" якщо порожньо;
// толерантно читає legacy-рядок з одним логіном (або через кому).
function parseCoExecs(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map(s => String(s || "").toLowerCase().trim()).filter(Boolean))];
  }
  if (raw === null || raw === undefined) return [];
  const str = String(raw).trim();
  if (!str || str === "[]" || str === "null" || str === "undefined") return [];
  try {
    const a = JSON.parse(str);
    if (Array.isArray(a)) {
      return [...new Set(a.map(s => String(s || "").toLowerCase().trim()).filter(Boolean))];
    }
  } catch(_) {}
  return [...new Set(str.split(",").map(s => s.trim().toLowerCase()).filter(Boolean))];
}

function serialCoExecs(arr) {
  const clean = parseCoExecs(arr);
  return clean.length ? JSON.stringify(clean) : "";
}

function audit(actor, action, target, detail) {
  try {
    getOrCreate("AuditLog", ["timestamp","actor","action","targetId","detail"])
      .appendRow([
        nowStr(),
        _litHistoryText(actor||"", 200),
        _litHistoryText(action||"", 100),
        _litHistoryText(target||"", 200),
        _litHistoryText(detail||"", 400)
      ]);
  } catch(_) {}
}

function _resolveUserNames(logins) {
  return (logins || []).map(l => {
    const u = getUser(l);
    return u ? u.name : l;
  });
}

function _litHistoryText(val, maxLen) {
  let s = String(val === null || val === undefined ? "" : val).substring(0, maxLen);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s.substring(0, maxLen - 1);
  return s;
}

function logTaskHistory(taskId, actorLogin, eventType, field, oldValue, newValue, summary) {
  try {
    if (!taskId) return;
    const cl = String(actorLogin || "").toLowerCase().trim();
    const u  = cl ? getUser(cl) : null;
    const actorName = u ? u.name : (actorLogin || "Система");
    getOrCreate("TaskHistory", ["id","taskId","timestamp","actor","actorName","eventType","field","oldValue","newValue","summary"])
      .appendRow([
        Utilities.getUuid().substring(0,8).toUpperCase(),
        String(taskId),
        nowStr(),
        cl,
        actorName,
        String(eventType || ""),
        String(field || ""),
        _litHistoryText(oldValue, 300),
        _litHistoryText(newValue, 300),
        _litHistoryText(summary, 400)
      ]);
  } catch(_) {}
}

function _normTgId(val) {
  if (val === null || val === undefined || val === "") return "";
  return String(val).trim().replace(/\.0$/, "");
}

function _tgEsc(s) {
  return String(s === null || s === undefined ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function _isUserActive(statusVal) {
  return String(statusVal || "").toLowerCase().trim() !== "деактивований";
}

// Прапорець HR-доступу з 10-ї колонки Users (J). Порожнє/невалідне — false.
function _isHrFlag(val) {
  if (val === true) return true;
  const s = String(val === null || val === undefined ? "" : val).trim().toLowerCase();
  return s === "true" || s === "1" || s === "так";
}

// Чи може користувач керувати довідником «Співробітники»:
// активний Адмін або активний користувач із hrAccess === true (будь-яка роль).
function hasHrAccess(u) {
  return Boolean(u && u.active && (u.role === "Адмін" || u.hrAccess === true));
}

let _usersCache = null;
function _invalidateUsersCache() { _usersCache = null; }
function _getUsersMap(fresh) {
  if (_usersCache && !fresh) return _usersCache;
  const map = new Map();
  try {
    const rows = sh("Users").getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (_isSkipUserRow(rows[i])) continue;
      const ul = String(rows[i][0]).toLowerCase().trim();
      if (!ul || map.has(ul)) continue;
      map.set(ul, {
        login:    ul,
        name:     String(rows[i][1]||"").trim(),
        dept:     String(rows[i][2]||"").trim(),
        role:     String(rows[i][3]||"").trim(),
        tgId:     _normTgId(rows[i][5]),
        email:    String(rows[i][7]||""),   // окреме поле email (col 8)
        active:   _isUserActive(rows[i][8]),
        hrAccess: _isHrFlag(rows[i][9]),
        row:      i + 1
      });
    }
  } catch(_) {
    return map;
  }
  _usersCache = map;
  return map;
}

function getUser(login, fresh) {
  if (!login) return null;
  const cl = String(login).toLowerCase().trim();
  return _getUsersMap(fresh).get(cl) || null;
}

function checkRole(login, allowed, fresh) {
  const u = getUser(login, fresh);
  if (!u) throw new Error("Не авторизовано");
  if (!u.active) throw new Error("Акаунт деактивовано");
  if (!allowed.includes(u.role)) throw new Error("Недостатньо прав: " + u.role);
  return u;
}

// Перевірка чи є у ролі права менеджера
function isMgrRole(role) {
  return ROLE_MGR.includes(role);
}

// ─── АВТОРИЗАЦІЯ ─────────────────────────────────
function loginUser(login, password) {
  try {
    if (!login || !password) return { ok: false, err: "Заповніть усі поля" };
    const cl   = String(login).toLowerCase().trim();
    const cp   = String(password).trim();
    const rows = sh("Users").getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      if (String(rows[i][0]).toLowerCase().trim() !== cl) continue;
      if (String(rows[i][4]||"").trim() !== cp) return { ok: false, err: "Невірний пароль" };
      if (!_isUserActive(rows[i][8])) return { ok: false, err: "Акаунт деактивовано. Зверніться до адміністратора" };
      audit(cl, "LOGIN", "", "");
      return {
        ok: true,
        user: {
          login: cl,
          name:  String(rows[i][1]||""),
          dept:  String(rows[i][2]||""),
          role:  String(rows[i][3]||""),
          tg:    !!_normTgId(rows[i][5]),
          hrAccess: _isHrFlag(rows[i][9]),
          notifPrefs: getNotifPrefs(cl)
        }
      };
    }
    return { ok: false, err: "Користувача не знайдено" };
  } catch(e) { return { ok: false, err: "Помилка: " + e.message }; }
}

// ─── ГОЛОВНИЙ ENDPOINT ───────────────────────────
function _isArchivedStatus(status) {
  const s = String(status || "").trim();
  return s === "Виконано" || s === "Скасовано";
}

function _buildTaskObj(r, myLogin, uMap) {
  const execs   = parseExecs(String(r[6] || ""));
  const coExecs = parseCoExecs(r[7]);
  const author  = String(r[8] || "").toLowerCase().trim();
  const dept    = String(r[5] || "").trim();
  const nameOf  = l => {
    if (uMap) return (uMap[l] && uMap[l].name) ? uMap[l].name : l;
    const u = getUser(l);
    return (u && u.name) ? u.name : l;
  };
  const coNames = coExecs.map(nameOf).join(", ");
  return {
    id:          String(r[0]),
    title:       String(r[1] || ""),
    desc:        String(r[2] || ""),
    type:        String(r[3] || "Операційна"),
    status:      String(r[4] || "Нова"),
    dept:        dept,
    executors:   execs,
    execNames:   execs.map(nameOf).join(", "),
    coExec:      coExecs[0] || "",
    coExecs:     coExecs,
    coExecName:  coNames,
    coExecNames: coNames,
    author:      author,
    authorName:  nameOf(author),
    deadline:    _cellIso(r[9], true),
    startedAt:   _cellIso(r[10], false),
    closedAt:    _cellIso(r[11], false),
    meetLink:    String(r[12] || ""),
    priority:    String(r[13] || "Середній"),
    revComment:  String(r[14] || ""),
    waitReason:  String(r[15] || ""),
    isExec:      execs.includes(myLogin) || coExecs.includes(myLogin),
    isAuthor:    author === myLogin
  };
}

function _isTaskVisibleForCaller(r, caller, myLogin) {
  const execs   = parseExecs(String(r[6] || ""));
  const coExecs = parseCoExecs(r[7]);
  const author  = String(r[8] || "").toLowerCase().trim();
  const dept    = String(r[5] || "").trim();
  const isExec  = execs.includes(myLogin) || coExecs.includes(myLogin);
  const isAuth  = author === myLogin;
  const isDept  = dept === String(caller.dept || "").trim();
  if (caller.role === "Адмін")     return true;
  if (caller.role === "Дирекція")  return true;
  if (caller.role === "Керівник")  return isDept || isExec || isAuth;
  return isExec || isAuth;
}

function getAppData(callerLogin) {
  try {
    const t0      = Date.now();
    const myLogin = String(callerLogin||"").toLowerCase().trim();
    const caller  = getUser(myLogin);
    if (!caller) return { ok: false, err: "Не авторизовано" };
    if (!caller.active) return { ok: false, err: "Акаунт деактивовано" };

    const taskRows = sh("Tasks").getDataRange().getValues();
    const userRows = sh("Users").getDataRange().getValues();

    const uMap = {};
    const userList = [];
    for (let i = 1; i < userRows.length; i++) {
      if (_isSkipUserRow(userRows[i])) continue;
      const ul = String(userRows[i][0]).toLowerCase().trim();
      const uName = String(userRows[i][1]||"").trim();
      const uDept = String(userRows[i][2]||"").trim();
      const uRole = String(userRows[i][3]||"").trim();
      const uActive = _isUserActive(userRows[i][8]);
      const uHr = _isHrFlag(userRows[i][9]);
      uMap[ul] = { name: uName, dept: uDept, role: uRole, active: uActive };
      userList.push({ login: ul, name: uName, dept: uDept, role: uRole, active: uActive, hrAccess: uHr });
    }

    const tasks = [];
    for (let i = 1; i < taskRows.length; i++) {
      const r = taskRows[i];
      if (!r[0]) continue;
      if (String(r[0]) === "id" || String(r[1]) === "title") continue;
      if (_isArchivedStatus(r[4])) continue;
      if (!_isTaskVisibleForCaller(r, caller, myLogin)) continue;
      tasks.push(_buildTaskObj(r, myLogin, uMap));
    }

    Logger.log("getAppData: " + tasks.length + " active tasks, " + (Date.now()-t0) + "ms");
    return { ok: true, tasks, users: userList, meTg: Boolean(caller.tgId), meHrAccess: hasHrAccess(caller), notifPrefs: getNotifPrefs(myLogin), archiveDeferred: true };
  } catch(e) {
    Logger.log("getAppData error: " + e.message);
    return { ok: false, err: e.message };
  }
}

function getArchiveTasks(callerLogin) {
  try {
    const t0      = Date.now();
    const myLogin = String(callerLogin||"").toLowerCase().trim();
    const caller  = getUser(myLogin);
    if (!caller) return { ok: false, err: "Не авторизовано" };
    if (!caller.active) return { ok: false, err: "Акаунт деактивовано" };

    const taskRows = sh("Tasks").getDataRange().getValues();
    const tasks = [];
    for (let i = 1; i < taskRows.length; i++) {
      const r = taskRows[i];
      if (!r[0]) continue;
      if (String(r[0]) === "id" || String(r[1]) === "title") continue;
      if (!_isArchivedStatus(r[4])) continue;
      if (!_isTaskVisibleForCaller(r, caller, myLogin)) continue;
      tasks.push(_buildTaskObj(r, myLogin));
    }

    Logger.log("getArchiveTasks: " + tasks.length + " archived tasks, " + (Date.now()-t0) + "ms");
    return { ok: true, tasks };
  } catch(e) {
    Logger.log("getArchiveTasks error: " + e.message);
    return { ok: false, err: e.message };
  }
}

function getRawUsers() {
  try { return sh("Users").getDataRange().getValues(); } catch(_) { return []; }
}

// ─── ЗАДАЧІ ──────────────────────────────────────
function createTask(data, authorLogin) {
  try {
    const caller = checkRole(authorLogin, ROLE_MGR);
    if (!data.title || !String(data.title).trim()) return { ok: false, err: "Введіть назву" };

    let execs = [];
    if (Array.isArray(data.executors) && data.executors.length)
      execs = data.executors.map(l => String(l).toLowerCase().trim()).filter(Boolean);
    else if (data.executor)
      execs = [String(data.executor).toLowerCase().trim()];
    if (!execs.length) return { ok: false, err: "Вкажіть виконавця" };

    let coExecs = [];
    if (Array.isArray(data.coExecs))
      coExecs = parseCoExecs(data.coExecs);
    else if (data.coExec)
      coExecs = parseCoExecs(data.coExec);
    coExecs = coExecs.filter(l => !execs.includes(l));
    for (let k = 0; k < execs.length; k++) {
      const eu = getUser(execs[k]);
      if (eu && !eu.active) return { ok: false, err: "Не можна призначити деактивованого працівника: " + (eu.name || execs[k]) };
    }
    for (let k = 0; k < coExecs.length; k++) {
      const cu = getUser(coExecs[k]);
      if (cu && !cu.active) return { ok: false, err: "Не можна призначити деактивованого працівника: " + (cu.name || coExecs[k]) };
    }
    const coExecVal   = serialCoExecs(coExecs);
    const taskId      = uid();
    const deadlineIso = _cellIso(data.deadline || "", true);
    const deadlineRaw = _cellIso(data.deadline || "", false);
    let meetLink      = "";

    if (String(data.type||"").toLowerCase() === "нарада" && deadlineIso) {
      try {
        const cal    = CalendarApp.getDefaultCalendar();
        const hm     = (deadlineRaw.split(" ")[1] || "10:00");
        const start  = Utilities.parseDate(deadlineIso + " " + hm, TZ, "yyyy-MM-dd HH:mm");
        const end    = new Date(start.getTime() + 3600000);
        const guests = [...new Set([...execs, ...coExecs])].filter(Boolean).map(l => l.includes("@") ? l : l+"@gmail.com").join(",");
        const ev     = cal.createEvent("["+taskId+"] "+data.title, start, end, { description: data.desc||"", guests, sendInvites: true });
        meetLink     = "https://meet.google.com/lookup/" + ev.getId().replace("@google.com","");
      } catch(e) {
        Logger.log("Meet creation failed: " + e.message);
        meetLink = "https://meet.google.com/new";
      }
    }

    const tasksSheet = sh("Tasks");
    tasksSheet.appendRow([
      taskId,
      String(data.title).trim(),
      String(data.desc||"").trim(),
      String(data.type||"Операційна"),
      "Нова",
      String(data.dept||"").trim(),
      JSON.stringify(execs),
      coExecVal,
      authorLogin.toLowerCase().trim(),
      deadlineIso,
      "", // startedAt
      "", // closedAt
      meetLink,
      String(data.priority||"Середній"),
      "", // revComment
      ""  // waitReason
    ]);
    if (deadlineIso) {
      const lr = tasksSheet.getLastRow();
      tasksSheet.getRange(lr, 10).setNumberFormat("@").setValue(deadlineIso);
    }

    audit(authorLogin, "CREATE", taskId, data.title);
    logTaskHistory(taskId, authorLogin, "CREATE", "", "", "", "Створив задачу");

    const callerName = caller ? caller.name : authorLogin;
    const all = [...new Set([...execs, ...coExecs])];
    _notifyMany(all,
      "🎯 Нова задача: " + data.title,
      "Постановник: " + callerName +
      "\nПріоритет: " + (data.priority||"Середній") +
      "\nДедлайн: " + _fmtDateUA(deadlineIso) +
      "\nВідділ: " + (data.dept||"—"),
      "newTask"
    );

    const authorNorm = authorLogin.toLowerCase().trim();
    const execNames  = execs.map(l => { const u = getUser(l); return (u && u.name) ? u.name : l; }).join(", ");
    const coNames    = coExecs.map(l => { const u = getUser(l); return (u && u.name) ? u.name : l; }).join(", ");
    const taskObj = {
      id:          taskId,
      title:       String(data.title).trim(),
      desc:        String(data.desc||"").trim(),
      type:        String(data.type||"Операційна"),
      status:      "Нова",
      dept:        String(data.dept||"").trim(),
      executors:   execs,
      execNames:   execNames,
      coExec:      coExecs[0] || "",
      coExecs:     coExecs,
      coExecName:  coNames,
      coExecNames: coNames,
      author:      authorNorm,
      authorName:  callerName,
      deadline:    deadlineIso,
      startedAt:   "",
      closedAt:    "",
      meetLink:    meetLink,
      priority:    String(data.priority||"Середній"),
      revComment:  "",
      waitReason:  "",
      isExec:      execs.includes(authorNorm) || coExecs.includes(authorNorm),
      isAuthor:    true
    };

    return { ok: true, taskId, task: taskObj };
  } catch(e) { return { ok: false, err: e.message }; }
}

function updateTaskStatus(taskId, newStatus, callerLogin, revComment, waitReason) {
  try {
    const VALID = ["Нова","В роботі","На перевірці","На доопрацювання","Очікує","Виконано","Скасовано"];
    if (!VALID.includes(newStatus)) return { ok: false, err: "Невірний статус" };
    const waitReasonText = String(waitReason || "").trim();
    if (newStatus === "Очікує" && !waitReasonText) {
      return { ok: false, err: "Вкажіть причину очікування" };
    }

    const caller = getUser(callerLogin);
    if (!caller || !caller.active) return { ok: false, err: caller ? "Акаунт деактивовано" : "Не авторизовано" };

    const sheet = sh("Tasks");
    const rows  = sheet.getDataRange().getValues();
    const now   = nowStr();

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(taskId)) continue;

      const execs   = parseExecs(String(rows[i][6]||""));
      const coExecs = parseCoExecs(rows[i][7]);
      const author  = String(rows[i][8]||"").toLowerCase().trim();
      const title   = String(rows[i][1]||"");
      const me      = callerLogin.toLowerCase().trim();
      const isMgr   = isMgrRole(caller.role);
      const isExec  = execs.includes(me) || coExecs.includes(me);
      const isAuth = author === me;

      if (!isMgr && !isExec && !isAuth) return { ok: false, err: "Немає прав" };

      // ВАЖЛИВО: Виконано/Скасовано — тільки автор задачі
      if (["Виконано", "Скасовано"].includes(newStatus) && !isAuth && caller.role !== "Адмін") {
        return { ok: false, err: "Підтверджувати виконання може лише автор задачі" };
      }

      // Оновлення статусу
      const oldStatus = String(rows[i][4] || "").trim();
      const updatedRow = rows[i].slice();
      updatedRow[4] = newStatus;
      sheet.getRange(i+1, 5).setValue(newStatus);
      if (newStatus === "В роботі" && !rows[i][10]) {
        sheet.getRange(i+1, 11).setValue(now);
        updatedRow[10] = now;
      }
      if (["Виконано","Скасовано"].includes(newStatus)) {
        sheet.getRange(i+1, 12).setValue(now);
        updatedRow[11] = now;
      }
      if (newStatus === "На доопрацювання" && revComment) {
        const revVal = "["+now+"] "+caller.name+": "+revComment;
        sheet.getRange(i+1, 15).setValue(revVal);
        updatedRow[14] = revVal;
      }
      if (newStatus === "Очікує") {
        const waitVal = "["+now.substring(0, 16)+"] "+caller.name+": "+waitReasonText;
        sheet.getRange(i+1, 16).setValue(waitVal);
        updatedRow[15] = waitVal;
      } else if (rows[i][15]) {
        sheet.getRange(i+1, 16).setValue("");
        updatedRow[15] = "";
      }

      audit(callerLogin, "STATUS", taskId, "→"+newStatus);
      if (oldStatus !== newStatus) {
        let sum = (oldStatus || "—") + " → " + newStatus;
        if (newStatus === "Очікує" && waitReasonText) {
          sum += " (" + waitReasonText.substring(0, 120) + ")";
        }
        logTaskHistory(taskId, callerLogin, "STATUS", "status", oldStatus, newStatus, sum);
      }

      // Сповіщення
      const SI = {"В роботі":"▶️","На перевірці":"📋","Виконано":"✅","На доопрацювання":"🔄","Очікує":"⏸️","Скасовано":"🚫"};
      const emoji = SI[newStatus] || "•";
      const baseLines = [
        "Задача: " + title,
        "Статус: " + newStatus
      ];
      if (newStatus === "Очікує" && waitReasonText) {
        baseLines.push("Причина очікування: " + waitReasonText);
      }
      baseLines.push("Хто змінив: " + caller.name);
      baseLines.push("Дата: " + now.substring(0,16));
      const baseMsg = baseLines.join("\n");

      // Виконавцям
      const execList = [...new Set([...execs, ...coExecs])].filter(l => l !== me);
      if (execList.length) _notifyMany(execList, emoji + " " + title, baseMsg, "status");

      // Автору
      if (author && author !== me) {
        const authorLines = [
          "Задача яку ви поставили: " + title,
          "Статус: " + newStatus
        ];
        if (newStatus === "Очікує" && waitReasonText) {
          authorLines.push("Причина очікування: " + waitReasonText);
        }
        authorLines.push("Виконавець: " + caller.name);
        authorLines.push("Дата: " + now.substring(0,16));
        _notifyOne(author, emoji + " Оновлення: " + title, authorLines.join("\n"), "status");
      }

      // На доопрацювання — окремий коментар
      if (newStatus === "На доопрацювання" && revComment) {
        _notifyMany([...new Set([...execs, ...coExecs])],
          "🔄 Потрібне доопрацювання: " + title,
          ["Задача: " + title, "Коментар:\n" + revComment, "Від: " + caller.name, "Дата: " + now.substring(0,16)].join("\n"),
          "status"
        );
      }

      // Виконано — подяка
      if (newStatus === "Виконано") {
        _notifyMany([...new Set([...execs, ...coExecs])],
          "✅ Задачу прийнято: " + title,
          ["Задача прийнята: " + title, "Прийняв: " + caller.name, "Дата: " + now.substring(0,16)].join("\n"),
          "status"
        );
      }

      return { ok: true, task: _buildTaskObj(updatedRow, me) };
    }
    return { ok: false, err: "Задачу не знайдено" };
  } catch(e) { return { ok: false, err: e.message }; }
}

function editTask(taskId, data, callerLogin) {
  try {
    const caller = checkRole(callerLogin, ROLE_MGR);
    const sheet  = sh("Tasks");
    const rows   = sheet.getDataRange().getValues();

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(taskId)) continue;
      if (caller.role === "Керівник" && rows[i][5] !== caller.dept)
        return { ok: false, err: "Задача не вашого відділу" };

      let execs = rows[i][6];
      if (Array.isArray(data.executors) && data.executors.length)
        execs = JSON.stringify(data.executors.map(l => String(l).toLowerCase().trim()).filter(Boolean));
      const effectiveExecs = parseExecs(String(execs || ""));
      let coExecVal = rows[i][7];
      if (Array.isArray(data.coExecs)) {
        coExecVal = serialCoExecs(parseCoExecs(data.coExecs).filter(l => !effectiveExecs.includes(l)));
      } else if (data.coExec !== undefined) {
        coExecVal = serialCoExecs(parseCoExecs(data.coExec).filter(l => !effectiveExecs.includes(l)));
      } else if (Array.isArray(data.executors) && data.executors.length) {
        const curCo = parseCoExecs(rows[i][7]);
        if (curCo.some(l => effectiveExecs.includes(l))) {
          coExecVal = serialCoExecs(curCo.filter(l => !effectiveExecs.includes(l)));
        }
      }

      const oldTitle   = String(rows[i][1] || "").trim();
      const newTitle   = data.title ? String(data.title).trim() : oldTitle;
      const oldStatus  = String(rows[i][4] || "").trim();
      const newStatus  = String(data.status || rows[i][4] || "").trim();
      const oldExecs   = parseExecs(String(rows[i][6] || ""));
      const oldCoExecs = parseCoExecs(rows[i][7]);
      const newCoExecs = parseCoExecs(coExecVal);
      if (Array.isArray(data.executors)) {
        for (let k = 0; k < effectiveExecs.length; k++) {
          const eu = getUser(effectiveExecs[k]);
          if (eu && !eu.active) return { ok: false, err: "Не можна призначити деактивованого працівника: " + (eu.name || effectiveExecs[k]) };
        }
      }
      if (Array.isArray(data.coExecs) || data.coExec !== undefined) {
        for (let k = 0; k < newCoExecs.length; k++) {
          const cu = getUser(newCoExecs[k]);
          if (cu && !cu.active) return { ok: false, err: "Не можна призначити деактивованого працівника: " + (cu.name || newCoExecs[k]) };
        }
      }
      const oldDlIso   = _cellIso(rows[i][9], true);
      const newDlIso   = data.deadline !== undefined ? _cellIso(data.deadline, true) : oldDlIso;
      const oldDesc    = String(rows[i][2] || "").trim();
      const newDesc    = data.desc !== undefined ? String(data.desc || "").trim() : oldDesc;
      const oldType    = String(rows[i][3] || "").trim();
      const newType    = data.type ? String(data.type).trim() : oldType;
      const oldDept    = String(rows[i][5] || "").trim();
      const newDept    = data.dept !== undefined ? String(data.dept || "").trim() : oldDept;
      const oldPrio    = String(rows[i][13] || "").trim();
      const newPrio    = String(data.priority || rows[i][13] || "").trim();

      const colTitle = data.title    || rows[i][1];
      const colDesc  = data.desc     !== undefined ? data.desc : rows[i][2];
      const colType  = data.type     || rows[i][3];
      const colStat  = data.status   || rows[i][4];
      const colDept  = data.dept     !== undefined ? String(data.dept||"").trim() : rows[i][5];
      const colPrio  = data.priority || rows[i][13];

      sheet.getRange(i+1, 2, 1, 7).setValues([[colTitle, colDesc, colType, colStat, colDept, execs, coExecVal]]);
      let colWait = rows[i][15];
      if (newStatus !== oldStatus && newStatus !== "Очікує" && rows[i][15]) {
        sheet.getRange(i+1, 16).setValue("");
        colWait = "";
      }
      if (data.deadline !== undefined) {
        sheet.getRange(i+1, 10).setNumberFormat("@").setValue(newDlIso);
      }
      sheet.getRange(i+1, 14).setValue(colPrio);

      const updatedRow = rows[i].slice();
      updatedRow[1]  = colTitle;
      updatedRow[2]  = colDesc;
      updatedRow[3]  = colType;
      updatedRow[4]  = colStat;
      updatedRow[5]  = colDept;
      updatedRow[6]  = execs;
      updatedRow[7]  = coExecVal;
      updatedRow[9]  = data.deadline !== undefined ? newDlIso : rows[i][9];
      updatedRow[13] = colPrio;
      updatedRow[15] = colWait;

      audit(callerLogin, "EDIT", taskId, String(data.title||"").substring(0,80));

      if (newTitle !== oldTitle)
        logTaskHistory(taskId, callerLogin, "EDIT", "title", oldTitle, newTitle, "Назва: " + (oldTitle || "—") + " → " + newTitle);
      if (newDesc !== oldDesc)
        logTaskHistory(taskId, callerLogin, "EDIT", "desc", "", "", "Оновив опис задачі");
      if (newType !== oldType)
        logTaskHistory(taskId, callerLogin, "EDIT", "type", oldType, newType, "Тип: " + (oldType || "—") + " → " + newType);
      if (newStatus !== oldStatus)
        logTaskHistory(taskId, callerLogin, "STATUS", "status", oldStatus, newStatus, (oldStatus || "—") + " → " + newStatus);
      if (newDept !== oldDept)
        logTaskHistory(taskId, callerLogin, "EDIT", "dept", oldDept, newDept, "Відділ: " + (oldDept || "—") + " → " + newDept);
      if (newPrio !== oldPrio)
        logTaskHistory(taskId, callerLogin, "EDIT", "priority", oldPrio, newPrio, "Пріоритет: " + (oldPrio || "—") + " → " + newPrio);
      if (data.deadline !== undefined && newDlIso !== oldDlIso)
        logTaskHistory(taskId, callerLogin, "EDIT", "deadline", oldDlIso, newDlIso, "Дедлайн: " + _fmtDateUA(oldDlIso) + " → " + _fmtDateUA(newDlIso));

      // Сповіщення про зміни при редагуванні задачі
      const me = String(callerLogin || "").toLowerCase().trim();
      const author = String(rows[i][8] || "").toLowerCase().trim();
      const participants = [...new Set([...effectiveExecs, ...newCoExecs, author])].filter(l => l && l !== me);

      if (newStatus !== oldStatus && participants.length) {
        _notifyMany(participants,
          "🔄 Зміна статусу: " + newTitle,
          "Статус: " + (oldStatus || "—") + " → " + newStatus + "\nХто змінив: " + caller.name,
          "status"
        );
      }

      if (data.deadline !== undefined && newDlIso !== oldDlIso && participants.length) {
        _notifyMany(participants,
          "📅 Змінено дедлайн: " + newTitle,
          "Було: " + _fmtDateUA(oldDlIso) + "\nСтало: " + _fmtDateUA(newDlIso) + "\nХто змінив: " + caller.name,
          "deadline"
        );
      }

      const addedExecs   = effectiveExecs.filter(x => !oldExecs.includes(x));
      const removedExecs = oldExecs.filter(x => !effectiveExecs.includes(x));
      const coAdded      = newCoExecs.filter(x => !oldCoExecs.includes(x));
      const coRemoved    = oldCoExecs.filter(x => !newCoExecs.includes(x));
      if (addedExecs.length || removedExecs.length) {
        const exParts = [];
        if (addedExecs.length)   exParts.push("додав " + _resolveUserNames(addedExecs).join(", "));
        if (removedExecs.length) exParts.push("прибрав " + _resolveUserNames(removedExecs).join(", "));
        logTaskHistory(taskId, callerLogin, "EDIT", "executors", _resolveUserNames(oldExecs).join(", "), _resolveUserNames(effectiveExecs).join(", "), "Виконавці: " + exParts.join("; "));
      }
      if (coAdded.length || coRemoved.length) {
        const coParts = [];
        if (coAdded.length)   coParts.push("додав " + _resolveUserNames(coAdded).join(", "));
        if (coRemoved.length) coParts.push("прибрав " + _resolveUserNames(coRemoved).join(", "));
        const oldCoName = oldCoExecs.length ? _resolveUserNames(oldCoExecs).join(", ") : "—";
        const newCoName = newCoExecs.length ? _resolveUserNames(newCoExecs).join(", ") : "—";
        logTaskHistory(taskId, callerLogin, "EDIT", "coExec", oldCoName, newCoName, "Співвиконавці: " + coParts.join("; "));
      }
      const newlyAssigned = [...new Set([...addedExecs, ...coAdded])].filter(l => l && l !== me);
      if (newlyAssigned.length) {
        _notifyMany(newlyAssigned,
          "🎯 Вас призначено до задачі: " + newTitle,
          "Хто призначив: " + caller.name + "\nДедлайн: " + _fmtDateUA(newDlIso) + "\nПріоритет: " + newPrio,
          "executors"
        );
      }
      if ((addedExecs.length || removedExecs.length || coAdded.length || coRemoved.length) && author && author !== me && !newlyAssigned.includes(author)) {
        const execNames = effectiveExecs.map(l => { const u = getUser(l); return u ? u.name : l; }).join(", ");
        const coNames   = newCoExecs.map(l => { const u = getUser(l); return u ? u.name : l; }).join(", ");
        _notifyOne(author,
          "👥 Зміна виконавців: " + newTitle,
          "Хто змінив: " + caller.name + "\nВиконавці: " + execNames + (newCoExecs.length ? "\nСуміжні: " + coNames : ""),
          "executors"
        );
      }

      return { ok: true, task: _buildTaskObj(updatedRow, me) };
    }
    return { ok: false, err: "Не знайдено" };
  } catch(e) { return { ok: false, err: e.message }; }
}

function deleteTask(taskId, callerLogin) {
  try {
    const caller = getUser(callerLogin);
    if (!caller || !caller.active) return { ok: false, err: caller ? "Акаунт деактивовано" : "Не авторизовано" };
    const sheet = sh("Tasks");
    const rows  = sheet.getDataRange().getValues();

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(taskId)) continue;
      const author  = String(rows[i][8]||"").toLowerCase().trim();
      const isAdmin = ["Адмін","Дирекція"].includes(caller.role);
      const isAuthor = author === callerLogin.toLowerCase().trim() && isMgrRole(caller.role);
      if (!isAdmin && !isAuthor) return { ok: false, err: "Немає прав на видалення" };
      sheet.deleteRow(i+1);
      audit(callerLogin, "DELETE", taskId, "");
      return { ok: true };
    }
    return { ok: false, err: "Не знайдено" };
  } catch(e) { return { ok: false, err: e.message }; }
}

// ─── КОМЕНТАРІ ───────────────────────────────────
function addComment(taskId, text, callerLogin) {
  try {
    if (!taskId || !text || !callerLogin) return { ok: false, err: "Невалідні дані" };
    const u = getUser(callerLogin);
    if (!u || !u.active) return { ok: false, err: u ? "Акаунт деактивовано" : "Не авторизовано" };

    getOrCreate("Comments", ["id","taskId","author","authorName","text","createdAt"])
      .appendRow([
        Utilities.getUuid().substring(0,8).toUpperCase(),
        taskId,
        callerLogin.toLowerCase().trim(),
        u.name,
        String(text).substring(0,1000),
        nowStr()
      ]);
    audit(callerLogin, "COMMENT", taskId, String(text).substring(0,60));

    try {
      const rows = sh("Tasks").getDataRange().getValues();
      for (const r of rows) {
        if (String(r[0]) !== String(taskId)) continue;
        const all = [...new Set([
          ...parseExecs(String(r[6]||"")),
          ...parseCoExecs(r[7]),
          String(r[8]||"").toLowerCase().trim()
        ].filter(Boolean))].filter(l => l !== callerLogin.toLowerCase().trim());
        _notifyMany(all, "💬 Коментар до ["+taskId+"]", u.name + ": " + String(text).substring(0,200), "comments");
        break;
      }
    } catch(_) {}
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

function getComments(taskId) {
  try {
    const rows = getOrCreate("Comments", ["id","taskId","author","authorName","text","createdAt"])
      .getDataRange().getValues();
    return rows
      .filter((r, i) => i > 0 && String(r[1]) === String(taskId))
      .map(r => ({ id: r[0], author: r[2], name: r[3], text: r[4], time: _fmtDateTimeUA(r[5]) }));
  } catch(_) { return []; }
}

function _activityTimeMs(val) {
  if (val instanceof Date) return isNaN(val.getTime()) ? 0 : val.getTime();
  const s = String(val || "").trim();
  if (!s) return 0;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
  m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
  const t = new Date(s).getTime();
  return isNaN(t) ? 0 : t;
}

function getTaskActivity(taskId, callerLogin) {
  try {
    if (!taskId) return { ok: false, err: "Не вказано задачу", history: [], comments: [], hasHistory: false };
    const myLogin = String(callerLogin || "").toLowerCase().trim();
    const caller  = getUser(myLogin);
    if (!caller) return { ok: false, err: "Не авторизовано", history: [], comments: [], hasHistory: false };
    if (!caller.active) return { ok: false, err: "Акаунт деактивовано", history: [], comments: [], hasHistory: false };

    const taskRow = _getTaskRow(taskId);
    if (!taskRow) return { ok: false, err: "Задачу не знайдено", history: [], comments: [], hasHistory: false };

    const execs   = parseExecs(String(taskRow[6] || ""));
    const coExecs = parseCoExecs(taskRow[7]);
    const author  = String(taskRow[8] || "").toLowerCase().trim();
    const dept    = String(taskRow[5] || "").trim();
    const isExec  = execs.includes(myLogin) || coExecs.includes(myLogin);
    const isAuth  = author === myLogin;
    const isDept  = dept === String(caller.dept || "").trim();

    let visible = false;
    if (caller.role === "Адмін" || caller.role === "Дирекція") visible = true;
    else if (caller.role === "Керівник") visible = isDept || isExec || isAuth;
    else visible = isExec || isAuth;
    if (!visible) return { ok: false, err: "Немає доступу до цієї задачі", history: [], comments: [], hasHistory: false };

    const hRows = getOrCreate("TaskHistory", ["id","taskId","timestamp","actor","actorName","eventType","field","oldValue","newValue","summary"])
      .getDataRange().getValues();
    const history = [];
    for (let i = 1; i < hRows.length; i++) {
      const r = hRows[i];
      if (String(r[1]) !== String(taskId)) continue;
      history.push({
        id:        String(r[0] || ""),
        kind:      "history",
        time:      _cellIso(r[2], false) || String(r[2] || ""),
        _ts:       _activityTimeMs(r[2]),
        _rowIdx:   i,
        actor:     String(r[3] || ""),
        actorName: String(r[4] || r[3] || ""),
        eventType: String(r[5] || ""),
        field:     String(r[6] || ""),
        oldValue:  String(r[7] || ""),
        newValue:  String(r[8] || ""),
        summary:   String(r[9] || "")
      });
    }

    const cRows = getOrCreate("Comments", ["id","taskId","author","authorName","text","createdAt"])
      .getDataRange().getValues();
    const comments = [];
    for (let i = 1; i < cRows.length; i++) {
      const r = cRows[i];
      if (String(r[1]) !== String(taskId)) continue;
      comments.push({
        id:        String(r[0] || ""),
        kind:      "comment",
        time:      _fmtDateTimeUA(r[5]),
        _ts:       _activityTimeMs(r[5]),
        _rowIdx:   i,
        actor:     String(r[2] || ""),
        actorName: String(r[3] || r[2] || ""),
        text:      String(r[4] || "")
      });
    }

    const byNewest = (a, b) => ((b._ts || 0) - (a._ts || 0)) || (b._rowIdx - a._rowIdx);
    history.sort(byNewest);
    comments.sort(byNewest);
    history.forEach(x => { delete x._ts; delete x._rowIdx; });
    comments.forEach(x => { delete x._ts; delete x._rowIdx; });

    return { ok: true, history, comments, hasHistory: history.length > 0 };
  } catch(e) {
    return { ok: false, err: e.message, history: [], comments: [], hasHistory: false };
  }
}

// ─── ФАЙЛИ ───────────────────────────────────────
// Колонка "kind": "file" — завантажений файл (має Drive-копію), "link" — зовнішнє посилання.
// Старі рядки без kind визначаються за префіксом "🔗" у назві.
const TASK_FILES_HEADERS = ["id","taskId","fileName","fileUrl","uploadedBy","uploadedAt","kind"];
const TASK_FILES_KIND_COL = 7; // 1-базовий номер колонки kind

function _taskFilesSheet() {
  const sheet = getOrCreate("TaskFiles", TASK_FILES_HEADERS.slice());
  // Міграція: додаємо заголовок kind, якщо його ще немає (старі таблиці).
  const lastCol = sheet.getLastColumn ? sheet.getLastColumn() : 0;
  if (lastCol && lastCol < TASK_FILES_KIND_COL) {
    sheet.getRange(1, TASK_FILES_KIND_COL).setValue("kind");
  }
  return sheet;
}

// "link" чи "file" для рядка: явний kind, інакше — legacy-префікс назви.
function _taskFileKind(fileName, kindCell) {
  const k = String(kindCell||"").toLowerCase().trim();
  if (k === "link" || k === "file") return k;
  return String(fileName||"").indexOf("🔗") === 0 ? "link" : "file";
}

function uploadTaskFile(taskId, fileName, base64Data, mimeType, callerLogin) {
  try {
    if (!taskId || !fileName || !base64Data) return { ok: false, err: "Невалідні дані" };
    const u = getUser(callerLogin);
    if (!u || !u.active) return { ok: false, err: u ? "Акаунт деактивовано" : "Не авторизовано" };

    const taskRow  = _getTaskRow(taskId);
    const dept     = taskRow ? String(taskRow[5]||"Загальне") : "Загальне";
    const fname    = "TaskTracker_Files_" + dept.replace(/[\/\\:*?"<>|]/g,"_").substring(0,40);
    // Лок лише на пошук/створення папки: паралельні завантаження одного відділу
    // інакше створять дублікати TaskTracker_Files_<відділ>.
    const folderLock   = LockService.getScriptLock();
    let   folderLocked = false;
    let   folder;
    try {
      try { folderLock.waitLock(30000); folderLocked = true; } catch(_) {
        // Без локу два завантаження можуть не знайти папку і створити дві.
        // Краще попросити повторити, ніж наплодити дублікати.
        return { ok: false, err: "Система зайнята, спробуйте ще раз" };
      }
      const fl = DriveApp.getFoldersByName(fname);
      folder = fl.hasNext() ? fl.next() : DriveApp.createFolder(fname);
    } finally {
      if (folderLocked) { try { folderLock.releaseLock(); } catch(_) {} }
    }
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const bytes = Utilities.base64Decode(base64Data);
    const blob  = Utilities.newBlob(bytes, mimeType||"application/octet-stream", fileName);
    const file  = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    _taskFilesSheet()
      .appendRow([
        Utilities.getUuid().substring(0,8).toUpperCase(),
        taskId, fileName, file.getUrl(),
        callerLogin.toLowerCase().trim(), nowStr(), "file"
      ]);
    audit(callerLogin, "FILE_UPLOAD", taskId, fileName);
    logTaskHistory(taskId, callerLogin, "FILE_ADD", "file", "", fileName, "Додав файл: " + fileName);
    return { ok: true, url: file.getUrl(), name: fileName };
  } catch(e) {
    Logger.log("uploadTaskFile: " + e.message);
    return { ok: false, err: e.message };
  }
}

function addDriveLinkToTask(taskId, linkUrl, linkName, callerLogin) {
  try {
    if (!taskId || !linkUrl) return { ok: false, err: "Вкажіть посилання" };
    const u = getUser(callerLogin);
    if (!u || !u.active) return { ok: false, err: u ? "Акаунт деактивовано" : "Не авторизовано" };
    _taskFilesSheet()
      .appendRow([
        Utilities.getUuid().substring(0,8).toUpperCase(),
        taskId,
        "🔗 " + (linkName || linkUrl.substring(0,50)),
        linkUrl,
        callerLogin.toLowerCase().trim(),
        nowStr(),
        "link"
      ]);
    audit(callerLogin, "LINK_ADD", taskId, linkUrl);
    const linkLabel = linkName ? linkName : linkUrl.substring(0, 50);
    logTaskHistory(taskId, callerLogin, "FILE_ADD", "link", "", linkLabel, "Додав посилання: " + linkLabel);
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

function getTaskFiles(taskId) {
  try {
    const rows = _taskFilesSheet().getDataRange().getValues();
    const files = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0] || String(rows[i][1]) !== String(taskId)) continue;
      const name = String(rows[i][2]||"");
      files.push({
        id:         String(rows[i][0]),
        name:       name,
        url:        String(rows[i][3]||""),
        uploadedBy: String(rows[i][4]||""),
        uploadedAt: _fmtDateTimeUA(rows[i][5]),
        kind:       _taskFileKind(name, rows[i][6])
      });
    }
    return { ok: true, files };
  } catch(e) { return { ok: false, files: [] }; }
}

function deleteTaskFile(fileId, callerLogin) {
  // Блокування: індекси рядків мають лишатися стабільними від читання до deleteRow.
  // Drive-операція всередині — тому тримаємо лок і на ній теж.
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    try { lock.waitLock(30000); locked = true; } catch(_) {
      return { ok: false, err: "Система зайнята, спробуйте ще раз" };
    }
    const sheet = _taskFilesSheet();
    const rows  = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(fileId)) continue;
      const uploader = String(rows[i][4]||"").toLowerCase().trim();
      const caller   = getUser(callerLogin);
      if (!caller) return { ok: false, err: "Не авторизовано" };
      if (uploader !== callerLogin.toLowerCase().trim() && !isMgrRole(caller.role))
        return { ok: false, err: "Немає прав" };
      const fileName = String(rows[i][2]||"");
      // Тип беремо з колонки kind, а не з назви: файл може називатись "🔗 ...".
      if (_taskFileKind(fileName, rows[i][6]) !== "link") {
        const fileUrl = String(rows[i][3]||"");
        const match = fileUrl.match(/(?:\/d\/|[?&]id=)([-\w]+)/);
        if (!match) return { ok: false, err: "Не вдалося визначити файл Google Drive" };
        try {
          DriveApp.getFileById(match[1]).setTrashed(true);
        } catch(driveErr) {
          // Файл уже відсутній у Drive — це не привід лишати "мертвий" рядок.
          // Інші причини (права, тимчасова помилка) — рядок зберігаємо.
          if (!_isDriveFileMissing(driveErr)) return { ok: false, err: driveErr.message };
          audit(callerLogin, "FILE_DRIVE_MISSING", String(rows[i][1]||""), fileName);
        }
      }
      const fTaskId = String(rows[i][1]||"");
      sheet.deleteRow(i+1);
      logTaskHistory(fTaskId, callerLogin, "FILE_DEL", "file", fileName, "", "Видалив файл: " + fileName);
      return { ok: true };
    }
    return { ok: false, err: "Файл не знайдено" };
  } catch(e) { return { ok: false, err: e.message }; }
  finally {
    if (locked) {
      // Запис у таблицю може лишатися в буфері. Якщо відпустити лок раніше,
      // наступний запит прочитає старі позиції рядків — і видалить не той рядок.
      try { SpreadsheetApp.flush(); } catch(_) {}
      try { lock.releaseLock(); } catch(_) {}
    }
  }
}

function _isDriveFileMissing(err) {
  const msg = String((err && (err.message || err)) || "").toLowerCase();
  if (!msg) return false;
  // Google Drive для відсутнього id віддає комбінований текст із словом "permission",
  // тому цей випадок треба розпізнавати РАНІШЕ за загальний блок прав.
  if (/no item with the given id/.test(msg)) return true;
  // Права/тимчасові збої — НЕ "відсутній файл"
  if (/permission|forbidden|access denied|not authorized|unauthorized|rate limit|quota|timeout|timed out|try again|later/.test(msg)) return false;
  return /not found|no longer exists|does not exist|deleted|trashed|could not be found|notfound|404/.test(msg);
}

function _getTaskRow(taskId) {
  try {
    const rows = sh("Tasks").getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) if (String(rows[i][0]) === String(taskId)) return rows[i];
    return null;
  } catch(_) { return null; }
}

function _isValidIsoDate(str) {
  const m = String(str || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1000 && dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// ─── АНАЛІТИКА ───────────────────────────────────
function getAnalytics(callerLogin, deptFilter, period, employeeFilter, dateFromFilter, dateToFilter) {
  try {
    const caller     = checkRole(callerLogin, ROLE_MGR);
    const callerDept = String(caller.dept||"").trim();
    const rows       = sh("Tasks").getDataRange().getValues();
    const userRows   = sh("Users").getDataRange().getValues();
    const now        = new Date();
    const todayKyiv  = Utilities.formatDate(now, TZ, "yyyy-MM-dd");

    const uMap = {}, userDept = {}, employees = [];
    for (let i = 1; i < userRows.length; i++) {
      if (_isSkipUserRow(userRows[i])) continue;
      const login  = String(userRows[i][0]).toLowerCase().trim();
      const name   = String(userRows[i][1]||"").trim();
      const dept   = String(userRows[i][2]||"").trim();
      const active = _isUserActive(userRows[i][8]);
      uMap[login] = name;
      userDept[login] = dept;
      if (caller.role !== "Керівник" || dept === callerDept) {
        employees.push({ login, name, dept, active });
      }
    }

    let fromIso = "";
    const hasDateRange = Boolean(dateFromFilter || dateToFilter);
    let fromDate = "", toDate = "";
    if (hasDateRange) {
      fromDate = String(dateFromFilter||"").trim();
      toDate   = String(dateToFilter||"").trim();
      if ((fromDate && !_isValidIsoDate(fromDate)) || (toDate && !_isValidIsoDate(toDate))) {
        throw new Error("Некоректний діапазон дат");
      }
      if (fromDate && toDate && fromDate > toDate) {
        throw new Error("Дата початку не може бути пізніше дати завершення");
      }
    } else {
      if (period === "week")    fromIso = Utilities.formatDate(new Date(now.getTime() - 7*86400000),  TZ, "yyyy-MM-dd");
      if (period === "month")   fromIso = Utilities.formatDate(new Date(now.getTime() - 30*86400000), TZ, "yyyy-MM-dd");
      if (period === "quarter") fromIso = Utilities.formatDate(new Date(now.getTime() - 90*86400000), TZ, "yyyy-MM-dd");
    }

    const selectedEmployee = String(employeeFilter||"").toLowerCase().trim();
    if (selectedEmployee && (!Object.prototype.hasOwnProperty.call(userDept, selectedEmployee) ||
        (caller.role === "Керівник" && userDept[selectedEmployee] !== callerDept))) {
      throw new Error("Працівника не знайдено або він недоступний");
    }

    let total=0, done=0, inWork=0, overdue=0, revision=0, waiting=0, onTime=0;
    const byExec = {}, byDept = {}, taskList = [];

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r[0]) continue;
      if (String(r[0]) === "id" || String(r[1]) === "title") continue;

      const dept       = String(r[5]||"").trim();
      const status     = String(r[4]||"");
      const dlIso      = _cellIso(r[9], true);
      const startedIso = _cellIso(r[10], false);
      const closedIso  = _cellIso(r[11], false);
      const closedDay  = closedIso ? closedIso.substring(0, 10) : "";
      const execs      = parseExecs(String(r[6]||""));
      const coExecs    = parseCoExecs(r[7]);
      const author     = String(r[8]||"").toLowerCase().trim();

      if (caller.role === "Керівник" && dept !== callerDept) continue;
      if (deptFilter && dept !== deptFilter) continue;
      if (selectedEmployee && !execs.includes(selectedEmployee) && !coExecs.includes(selectedEmployee)) continue;

      const refDay = closedDay || dlIso;
      if (hasDateRange) {
        if (!refDay) continue;
        if (fromDate && refDay < fromDate) continue;
        if (toDate && refDay > toDate) continue;
      } else if (fromIso && refDay && refDay < fromIso) continue;

      const isOv = !!(dlIso && dlIso < todayKyiv && !["Виконано","Скасовано","Очікує"].includes(status));

      total++;
      if (status === "Виконано")         done++;
      if (status === "В роботі")         inWork++;
      if (status === "На доопрацювання") revision++;
      if (status === "Очікує")           waiting++;
      if (isOv)                          overdue++;
      if (status === "Виконано" && dlIso && closedDay && closedDay <= dlIso) onTime++;

      const allTaskExecs = [...new Set([...execs, ...coExecs])];
      if (selectedEmployee) {
        const name = uMap[selectedEmployee] || selectedEmployee;
        byExec[name] = (byExec[name]||0) + 1;
      } else {
        allTaskExecs.forEach(l => {
          const name = uMap[l] || l;
          byExec[name] = (byExec[name]||0) + 1;
        });
      }

      if (!byDept[dept]) byDept[dept] = { total:0, done:0, inWork:0, overdue:0 };
      byDept[dept].total++;
      if (status === "Виконано") byDept[dept].done++;
      if (status === "В роботі") byDept[dept].inWork++;
      if (isOv) byDept[dept].overdue++;

      const coExecNames = coExecs.map(l => uMap[l]||l).join(", ");
      const execNames   = execs.map(l => uMap[l]||l).join(", ");
      taskList.push({
        id:          String(r[0]),
        title:       String(r[1]||""),
        desc:        String(r[2]||""),
        type:        String(r[3]||""),
        status,
        dept,
        priority:    String(r[13]||"Середній"),
        executor:    execNames,
        execNames:   execNames,
        coExec:      coExecNames,
        coExecNames: coExecNames,
        coExecs:     coExecs,
        authorName:  uMap[author] || author,
        deadline:    dlIso      ? _fmtDateUA(dlIso)         : "—",
        startedAt:   startedIso ? _fmtDateUA(startedIso)    : "",
        closedAt:    closedIso  ? _fmtDateTimeUA(closedIso) : "—",
        meetLink:    String(r[12]||""),
        revComment:  String(r[14]||""),
        waitReason:  String(r[15]||""),
        overdue:     isOv
      });
    }

    const kpi = done > 0 ? Math.round((onTime/done)*100) : 0;
    return { ok: true, stats: { total, done, inWork, overdue, revision, waiting, kpi }, byExec, byDept, taskList, employees };
  } catch(e) { return { ok: false, err: e.message }; }
}

// ─── ГРАФІК (WorkloadLog) ────────────────────────
// "На роботі" замість "Вільний" — нормалізуємо при збереженні
function _normalizeWlStatus(status) {
  if (!status) return STATUS_AT_WORK;
  if (status === "Вільний") return STATUS_AT_WORK;
  return status;
}

function setWorkload(login, date, startTime, endTime, status, note, callerLogin) {
  try {
    const cl = callerLogin.toLowerCase().trim();
    const lg = login.toLowerCase().trim();
    if (lg !== cl) checkRole(callerLogin, ROLE_MGR);

    const normStatus = _normalizeWlStatus(status);
    const sheet = getOrCreate("WorkloadLog", ["login","date","startTime","endTime","status","note","updatedAt"]);
    const rows  = sheet.getDataRange().getValues();
    const now   = nowStr();

    for (let i = 1; i < rows.length; i++) {
      const rl = String(rows[i][0]||"").toLowerCase().trim();
      const rd = _cellIso(rows[i][1], true);
      if (rl === lg && rd === date) {
        sheet.getRange(i+1,3,1,5).setValues([[startTime, endTime, normStatus, note||"", now]]);
        return { ok: true };
      }
    }
    sheet.appendRow([lg, date, startTime, endTime, normStatus, note||"", now]);
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

// getWorkloadForDate — доступний ВСІМ (не тільки менеджерам)
function getWorkloadForDate(targetDate, callerLogin) {
  try {
    const caller   = getUser(callerLogin);
    if (!caller) return { ok: false, err: "Не авторизовано" };

    const users    = sh("Users").getDataRange().getValues();
    const wlRows   = sh("WorkloadLog") ? sh("WorkloadLog").getDataRange().getValues() : [];
    const taskRows = sh("Tasks").getDataRange().getValues();

    const activeByUser = {};
    for (let i = 1; i < taskRows.length; i++) {
      if (!taskRows[i][0] || ["Виконано","Скасовано"].includes(taskRows[i][4])) continue;
      parseExecs(String(taskRows[i][6]||"")).forEach(l => {
        activeByUser[l] = (activeByUser[l]||0) + 1;
      });
    }

    const wlMap = {};
    for (let i = 1; i < wlRows.length; i++) {
      if (!wlRows[i][0]) continue;
      const rd = _cellIso(wlRows[i][1], true);
      if (rd !== targetDate) continue;
      const l = String(wlRows[i][0]).toLowerCase().trim();
      wlMap[l] = {
        startTime: String(wlRows[i][2]||"09:00"),
        endTime:   String(wlRows[i][3]||"18:00"),
        status:    _normalizeWlStatus(String(wlRows[i][4]||"")),
        note:      String(wlRows[i][5]||"")
      };
    }

    const result = [];
    for (let i = 1; i < users.length; i++) {
      if (_isSkipUserRow(users[i])) continue;
      if (!_isUserActive(users[i][8])) continue;
      const l = String(users[i][0]).toLowerCase().trim();
      // Керівник бачить тільки свій відділ; всі інші бачать всіх
      if (caller.role === "Керівник" && String(users[i][2]||"").trim() !== caller.dept) continue;
      const wl = wlMap[l] || { startTime:"09:00", endTime:"18:00", status: STATUS_AT_WORK, note:"" };
      result.push({
        login:       l,
        name:        String(users[i][1]||""),
        dept:        String(users[i][2]||""),
        role:        String(users[i][3]||""),
        activeTasks: activeByUser[l]||0,
        startTime:   wl.startTime,
        endTime:     wl.endTime,
        status:      wl.status,
        note:        wl.note
      });
    }

    result.sort((a, b) => {
      const ord = {"Зайнятий":0,"Відрядження":1,"Лікарняний":2,"Відпустка":3,[STATUS_AT_WORK]:4};
      const sa  = ord[a.status] ?? 5;
      const sb  = ord[b.status] ?? 5;
      if (sa !== sb) return sa - sb;
      return b.activeTasks - a.activeTasks;
    });

    return { ok: true, data: result };
  } catch(e) { return { ok: false, err: e.message }; }
}

// getUserDayPlan — доступний ВСІМ
function getUserDayPlan(targetLogin, targetDate, callerLogin) {
  try {
    const caller = getUser(callerLogin);
    if (!caller || !caller.active) return { ok: false, err: caller ? "Акаунт деактивовано" : "Не авторизовано" };

    const login = String(targetLogin).toLowerCase().trim();
    const store = PropertiesService.getScriptProperties();
    const raw   = store.getProperty("ttp_" + login + "_" + targetDate);
    const slots = raw ? JSON.parse(raw) : [];

    const wlRows = sh("WorkloadLog").getDataRange().getValues();
    let wl = { startTime:"09:00", endTime:"18:00", status: STATUS_AT_WORK, note:"" };
    for (let i = 1; i < wlRows.length; i++) {
      if (!wlRows[i][0]) continue;
      const rl = String(wlRows[i][0]).toLowerCase().trim();
      const rd = _cellIso(wlRows[i][1], true);
      if (rl === login && rd === targetDate) {
        wl = {
          startTime: String(wlRows[i][2]||"09:00"),
          endTime:   String(wlRows[i][3]||"18:00"),
          status:    _normalizeWlStatus(String(wlRows[i][4]||"")),
          note:      String(wlRows[i][5]||"")
        };
        break;
      }
    }

    const u = getUser(login);
    return { ok: true, login, name: u ? u.name : login, slots, workload: wl };
  } catch(e) { return { ok: false, err: e.message }; }
}

function saveDayPlan(login, date, slots, callerLogin) {
  try {
    const caller = getUser(callerLogin);
    if (!caller || !caller.active) return { ok: false, err: caller ? "Акаунт деактивовано" : "Не авторизовано" };
    const cl = callerLogin.toLowerCase().trim();
    const lg = login.toLowerCase().trim();
    if (lg !== cl && !isMgrRole(caller.role)) return { ok: false, err: "Немає прав" };
    PropertiesService.getScriptProperties()
      .setProperty("ttp_" + lg + "_" + date, JSON.stringify(slots||[]));
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

// ─── БАЗА ЗНАНЬ ──────────────────────────────────
function getInfoRecords(dept, callerLogin) {
  try {
    const u = getUser(callerLogin);
    if (!u || !u.active) return { ok: false, err: u ? "Акаунт деактивовано" : "Не авторизовано" };
    const rows = getOrCreate("InfoRecords",
      ["id","dept","heading","category","content","author","createdAt","updatedAt"])
      .getDataRange().getValues();
    const result = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      if (dept && rows[i][1] !== dept) continue;
      result.push({
        id:        rows[i][0],
        dept:      rows[i][1],
        heading:   rows[i][2],
        category:  rows[i][3],
        content:   rows[i][4],
        author:    rows[i][5],
        createdAt: _fmtDateUA(rows[i][6])
      });
    }
    return { ok: true, records: result };
  } catch(e) { return { ok: false, records: [] }; }
}

function saveInfoRecord(rec, callerLogin) {
  try {
    checkRole(callerLogin, ROLE_MGR);
    const u   = getUser(callerLogin);
    const s   = getOrCreate("InfoRecords",
      ["id","dept","heading","category","content","author","createdAt","updatedAt"]);
    const now = Utilities.formatDate(new Date(), TZ, "dd.MM.yyyy");

    if (rec.id) {
      const rows = s.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (rows[i][0] !== rec.id) continue;
        s.getRange(i+1,2,1,7).setValues([[
          rec.dept, rec.heading,
          rec.category||"📋 Загальне",
          rec.content,
          u ? u.name : callerLogin,
          rows[i][6], now
        ]]);
        return { ok: true };
      }
    }
    const id = Utilities.getUuid().substring(0,10).toUpperCase();
    s.appendRow([id, rec.dept, rec.heading, rec.category||"📋 Загальне", rec.content,
      u ? u.name : callerLogin, now, ""]);
    return { ok: true, id };
  } catch(e) { return { ok: false, err: e.message }; }
}

function deleteInfoRecord(id, callerLogin) {
  try {
    checkRole(callerLogin, ROLE_MGR);
    const s    = getOrCreate("InfoRecords",
      ["id","dept","heading","category","content","author","createdAt","updatedAt"]);
    const rows = s.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === id) { s.deleteRow(i+1); return { ok: true }; }
    }
    return { ok: false };
  } catch(e) { return { ok: false, err: e.message }; }
}

function uploadInfoFile(infoId, fileName, base64Data, mimeType, callerLogin) {
  try {
    checkRole(callerLogin, ROLE_MGR);
    const bytes  = Utilities.base64Decode(base64Data);
    const blob   = Utilities.newBlob(bytes, mimeType||"application/octet-stream", fileName);
    const fl     = DriveApp.getFoldersByName("TaskTracker_InfoFiles");
    const folder = fl.hasNext() ? fl.next() : DriveApp.createFolder("TaskTracker_InfoFiles");
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const file   = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const fid    = Utilities.getUuid().substring(0,8).toUpperCase();
    getOrCreate("InfoFiles", ["id","infoId","fileName","fileUrl","uploadedBy","uploadedAt"])
      .appendRow([fid, infoId, fileName, file.getUrl(), callerLogin.toLowerCase().trim(), nowStr()]);
    return { ok: true, id: fid, url: file.getUrl(), name: fileName };
  } catch(e) { return { ok: false, err: e.message }; }
}

function getInfoFiles(infoId) {
  try {
    const rows = getOrCreate("InfoFiles",
      ["id","infoId","fileName","fileUrl","uploadedBy","uploadedAt"])
      .getDataRange().getValues();
    const files = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0] || String(rows[i][1]) !== String(infoId)) continue;
      files.push({ id: rows[i][0], name: rows[i][2], url: rows[i][3], uploadedBy: rows[i][4] });
    }
    return { ok: true, files };
  } catch(_) { return { ok: false, files: [] }; }
}

function deleteInfoFile(fileId, callerLogin) {
  try {
    checkRole(callerLogin, ROLE_MGR);
    const s    = getOrCreate("InfoFiles",
      ["id","infoId","fileName","fileUrl","uploadedBy","uploadedAt"]);
    const rows = s.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(fileId)) { s.deleteRow(i+1); return { ok: true }; }
    }
    return { ok: false };
  } catch(e) { return { ok: false, err: e.message }; }
}

// ─── ПЕРСОНАЛ ────────────────────────────────────
function addUser(data, callerLogin) {
  try {
    checkRole(callerLogin, ["Адмін"]);
    const nl = String(data.login||"").toLowerCase().trim();
    if (!nl) return { ok: false, err: "Вкажіть логін" };
    if (getUser(nl)) return { ok: false, err: "Логін вже існує: " + nl };
    const email = String(data.email||"").trim();
    sh("Users").appendRow([nl, data.name, data.dept, data.role, data.password, "", "", email, "", (data && data.hrAccess) ? "TRUE" : ""]);
    _invalidateUsersCache();
    audit(callerLogin, "USER_ADD", nl, data.role);
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

function updateUser(oldLogin, data, callerLogin) {
  const needsHrLock = Boolean(data && (data.hrAccess !== undefined || data.role !== undefined));
  const lock = needsHrLock ? LockService.getScriptLock() : null;
  let locked = false;
  try {
    checkRole(callerLogin, ["Адмін"]);
    if (lock) {
      try { lock.waitLock(30000); locked = true; } catch(_) {
        return { ok: false, err: "Система зайнята, спробуйте ще раз" };
      }
      checkRole(callerLogin, ["Адмін"], true);
    }
    const sheet = sh("Users");
    const rows  = sheet.getDataRange().getValues();
    const ol    = String(oldLogin||"").toLowerCase().trim();
    if (!ol) return { ok: false, err: "Не вказано старий логін" };

    let userRowIdx = -1;
    for (let i = 1; i < rows.length; i++) {
      if (_isSkipUserRow(rows[i])) continue;
      if (String(rows[i][0]).toLowerCase().trim() === ol) {
        userRowIdx = i;
        break;
      }
    }
    if (userRowIdx === -1) return { ok: false, err: "Не знайдено" };

    const nl = (data && data.login !== undefined)
      ? String(data.login || "").toLowerCase().trim()
      : ol;
    if (!nl) return { ok: false, err: "Вкажіть логін" };

    if (nl !== ol) {
      if (/^[=+\-@]/.test(nl) || _isSkipUserRow([nl]) || (nl in Object.prototype))
        return { ok: false, err: "Некоректний логін" };
      for (let j = 1; j < rows.length; j++) {
        if (j === userRowIdx || _isSkipUserRow(rows[j])) continue;
        if (String(rows[j][0]).toLowerCase().trim() === nl) {
          return { ok: false, err: "Логін вже існує: " + nl };
        }
      }
    }

    if (nl !== ol) {
      _renameUserReferences(ol, nl);
    }

    const cur  = rows[userRowIdx];
    const row  = userRowIdx + 1;
    const nm   = (data && data.name) || cur[1];
    const dp   = (data && data.dept !== undefined) ? data.dept : cur[2];
    const rl   = (data && data.role) || cur[3];

    // Спершу незалежні поля; колонки F/G (Telegram-привʼязка) не чіпаємо взагалі
    if (data && data.password) sheet.getRange(row,5).setValue(data.password);
    if (data && data.email !== undefined) sheet.getRange(row,8).setValue(String(data.email||"").trim());
    if (data && data.hrAccess !== undefined) sheet.getRange(row,10).setValue(data.hrAccess ? "TRUE" : "");

    // Останнім — атомарно логін+імʼя+відділ+роль, щоб роль і логін змінились разом
    if (nl !== ol) {
      sheet.getRange(row,1,1,4).setValues([[nl, nm, dp, rl]]);
    } else {
      // Профіль без зміни логіна — колонку A не чіпаємо
      sheet.getRange(row,2,1,3).setValues([[nm, dp, rl]]);
    }
    _invalidateUsersCache();

    if (nl !== ol) {
      audit(callerLogin, "USER_UPDATE", nl, ol + " -> " + nl + (data && data.role ? " (" + data.role + ")" : ""));
    } else {
      audit(callerLogin, "USER_UPDATE", ol, (data && data.role) || "");
    }
    if (locked) {
      try { SpreadsheetApp.flush(); } catch(_) {}
    }
    return { ok: true, renamedFrom: ol, renamedTo: nl };
  } catch(e) { return { ok: false, err: e.message }; }
  finally {
    if (locked) {
      try { lock.releaseLock(); } catch(_) {}
    }
  }
}

function _renameUserReferences(oldLogin, newLogin) {
  const ol = String(oldLogin||"").toLowerCase().trim();
  const nl = String(newLogin||"").toLowerCase().trim();
  if (!ol || !nl || ol === nl) return;

  // Preflight: не мігруємо, якщо у цільового логіна вже є дані на ті самі дати
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties() || {};

  const wPre = sh("WorkloadLog");
  if (wPre) {
    const wPreRows = wPre.getDataRange().getValues();
    const oldWl = {}, newWl = {};
    for (let i = 1; i < wPreRows.length; i++) {
      const l = String(wPreRows[i][0]||"").toLowerCase().trim();
      const d = _cellIso(wPreRows[i][1], true);
      if (!d) continue;
      if (l === ol) oldWl[d] = true;
      else if (l === nl) newWl[d] = true;
    }
    const clashWl = Object.keys(oldWl).find(d => newWl[d]);
    if (clashWl) throw new Error("У логіна «" + nl + "» вже є графік на " + clashWl + " — усуньте конфлікт перед перейменуванням");
  }

  const oldDp = {}, newDp = {};
  Object.keys(allProps).forEach(key => {
    if (key.indexOf("ttp_") !== 0) return;
    const rest = key.substring(4);
    const us = rest.lastIndexOf("_");
    if (us <= 0) return;
    const owner = rest.substring(0, us).toLowerCase().trim();
    if (owner === ol) oldDp[rest.substring(us + 1)] = allProps[key];
    else if (owner === nl) newDp[rest.substring(us + 1)] = allProps[key];
  });
  // Конфлікт — лише якщо в цілі інший план. Однакове значення = залишок перерваного переносу,
  // такий ключ можна безпечно довести до кінця (крок 3 перезапише тим самим і видалить джерело).
  const clashDp = Object.keys(oldDp).find(d => (d in newDp) && newDp[d] !== oldDp[d]);
  if (clashDp) throw new Error("У логіна «" + nl + "» вже є інший план дня на " + clashDp + " — усуньте конфлікт перед перейменуванням");

  // 1. Tasks: executors (col 7), coExec (col 8), author (col 9)
  const tSh = sh("Tasks");
  if (tSh) {
    const tRows = tSh.getDataRange().getValues();
    for (let i = 1; i < tRows.length; i++) {
      if (!tRows[i][0] || String(tRows[i][0]) === "id") continue;
      const execs = parseExecs(String(tRows[i][6]||""));
      if (execs.includes(ol)) {
        const nextExecs = [...new Set(execs.map(l => l === ol ? nl : l))];
        tSh.getRange(i+1, 7).setValue(JSON.stringify(nextExecs));
      }
      const coExecs = parseCoExecs(tRows[i][7]);
      if (coExecs.includes(ol)) {
        const nextCo = [...new Set(coExecs.map(l => l === ol ? nl : l))];
        tSh.getRange(i+1, 8).setValue(serialCoExecs(nextCo));
      }
      if (String(tRows[i][8]||"").toLowerCase().trim() === ol) {
        tSh.getRange(i+1, 9).setValue(nl);
      }
    }
  }

  // 2. WorkloadLog: login (col 1)
  const wSh = sh("WorkloadLog");
  if (wSh) {
    const wRows = wSh.getDataRange().getValues();
    for (let i = 1; i < wRows.length; i++) {
      if (!wRows[i][0]) continue;
      if (String(wRows[i][0]).toLowerCase().trim() === ol) {
        wSh.getRange(i+1, 1).setValue(nl);
      }
    }
  }

  // 3. План дня в PropertiesService: ttp_<owner>_<date>
  Object.keys(allProps).forEach(key => {
    if (key.indexOf("ttp_") !== 0) return;
    const rest = key.substring(4);
    const us = rest.lastIndexOf("_");
    if (us <= 0) return;
    if (rest.substring(0, us).toLowerCase().trim() !== ol) return;
    props.setProperty("ttp_" + nl + "_" + rest.substring(us + 1), allProps[key]);
    props.deleteProperty(key);
  });

  // 4. Comments: author (col 3)
  const cSh = sh("Comments");
  if (cSh) {
    const cRows = cSh.getDataRange().getValues();
    for (let i = 1; i < cRows.length; i++) {
      if (!cRows[i][0]) continue;
      if (String(cRows[i][2]||"").toLowerCase().trim() === ol) {
        cSh.getRange(i+1, 3).setValue(nl);
      }
    }
  }

  // 5. TaskFiles: uploadedBy (col 5)
  const tfSh = sh("TaskFiles");
  if (tfSh) {
    const tfRows = tfSh.getDataRange().getValues();
    for (let i = 1; i < tfRows.length; i++) {
      if (!tfRows[i][0]) continue;
      if (String(tfRows[i][4]||"").toLowerCase().trim() === ol) {
        tfSh.getRange(i+1, 5).setValue(nl);
      }
    }
  }

  // 6. InfoFiles: uploadedBy (col 5)
  const ifSh = sh("InfoFiles");
  if (ifSh) {
    const ifRows = ifSh.getDataRange().getValues();
    for (let i = 1; i < ifRows.length; i++) {
      if (!ifRows[i][0]) continue;
      if (String(ifRows[i][4]||"").toLowerCase().trim() === ol) {
        ifSh.getRange(i+1, 5).setValue(nl);
      }
    }
  }

  // 7. TgCodes: login (col 2)
  const tgSh = sh("TgCodes");
  if (tgSh) {
    const tgRows = tgSh.getDataRange().getValues();
    for (let i = 1; i < tgRows.length; i++) {
      if (!tgRows[i][0]) continue;
      if (String(tgRows[i][1]||"").toLowerCase().trim() === ol) {
        tgSh.getRange(i+1, 2).setValue(nl);
      }
    }
  }

  // 8. Settings: NOTIF_PREFS:<ol> -> NOTIF_PREFS:<nl>
  const sSh = sh("Settings");
  if (sSh) {
    const sRows = sSh.getDataRange().getValues();
    const oldPrefKey = "NOTIF_PREFS:" + ol;
    const newPrefKey = "NOTIF_PREFS:" + nl;
    let newRowIdx = -1;
    const oldRowIdxs = [];
    for (let i = 1; i < sRows.length; i++) {
      const k = String(sRows[i][0] || "").trim();
      if (k === newPrefKey && newRowIdx === -1) newRowIdx = i;
      else if (k === oldPrefKey) oldRowIdxs.push(i);
    }
    if (oldRowIdxs.length) {
      const oldVal = sRows[oldRowIdxs[0]][1];
      if (newRowIdx !== -1) {
        sSh.getRange(newRowIdx + 1, 2).setValue(oldVal);
        for (let j = oldRowIdxs.length - 1; j >= 0; j--) {
          sSh.deleteRow(oldRowIdxs[j] + 1);
        }
      } else {
        sSh.getRange(oldRowIdxs[0] + 1, 1).setValue(newPrefKey);
        for (let j = oldRowIdxs.length - 1; j >= 1; j--) {
          sSh.deleteRow(oldRowIdxs[j] + 1);
        }
      }
      _invalidateCfgCache();
    }
  }
}

function _userHasTasks(login) {
  const cl = String(login || "").toLowerCase().trim();
  const tSh = sh("Tasks");
  if (!tSh) return false;
  const rows = tSh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0] || String(r[0]) === "id") continue;
    const execs   = parseExecs(String(r[6]||""));
    const coExecs = parseCoExecs(r[7]);
    const author  = String(r[8]||"").toLowerCase().trim();
    if (execs.includes(cl) || coExecs.includes(cl) || author === cl) return true;
  }
  return false;
}

function deleteUser(login, callerLogin) {
  try {
    checkRole(callerLogin, ["Адмін"]);
    const cl = String(login||"").toLowerCase().trim();
    if (!cl) return { ok: false, err: "Не вказано логін" };
    if (cl === String(callerLogin||"").toLowerCase().trim()) {
      return { ok: false, err: "Не можна видалити власний акаунт" };
    }
    if (_userHasTasks(cl)) {
      return { ok: false, err: "Неможливо видалити: у працівника є задачі в історії. Використовуйте деактивацію." };
    }
    const sheet = sh("Users");
    const rows  = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).toLowerCase().trim() !== cl) continue;
      sheet.deleteRow(i+1);
      _invalidateUsersCache();
      audit(callerLogin, "USER_DELETE", cl, "");
      return { ok: true };
    }
    return { ok: false, err: "Користувача не знайдено" };
  } catch(e) { return { ok: false, err: e.message }; }
}

function deactivateUser(login, transferTo, callerLogin) {
  try {
    checkRole(callerLogin, ["Адмін"]);
    const cl = String(login||"").toLowerCase().trim();
    const callerCl = String(callerLogin||"").toLowerCase().trim();
    if (!cl) return { ok: false, err: "Не вказано логін" };
    if (cl === callerCl) return { ok: false, err: "Не можна деактивувати власний акаунт" };

    const targetUser = getUser(cl);
    if (!targetUser) return { ok: false, err: "Користувача не знайдено" };
    if (!targetUser.active) return { ok: false, err: "Користувач вже деактивований" };

    const toCl = String(transferTo||"").toLowerCase().trim();
    let newExecUser = null;
    if (toCl) {
      if (toCl === cl) return { ok: false, err: "Не можна передати задачі цьому ж користувачу" };
      newExecUser = getUser(toCl);
      if (!newExecUser || !newExecUser.active) return { ok: false, err: "Новий виконавець не знайдений або деактивований" };
    }

    let transferred = 0;
    const transferredTitles = [];
    if (toCl) {
      const taskSheet = sh("Tasks");
      if (taskSheet) {
        const taskRows = taskSheet.getDataRange().getValues();
        const CLOSED   = ["Виконано", "Скасовано"];
        for (let i = 1; i < taskRows.length; i++) {
          const r = taskRows[i];
          if (!r[0] || String(r[0]) === "id") continue;
          const status = String(r[4]||"").trim();
          if (CLOSED.includes(status)) continue;

          let execs   = parseExecs(String(r[6]||""));
          let coExecs = parseCoExecs(r[7]);
          const inExec   = execs.includes(cl);
          const inCoExec = coExecs.includes(cl);
          if (!inExec && !inCoExec) continue;

          const oldExecs   = execs.slice();
          const oldCoExecs = coExecs.slice();

          if (inExec) {
            execs = execs.filter(x => x !== cl);
            if (!execs.includes(toCl)) execs.push(toCl);
            coExecs = coExecs.filter(x => x !== toCl);
          }
          if (inCoExec) {
            coExecs = coExecs.filter(x => x !== cl);
            if (!execs.includes(toCl) && !coExecs.includes(toCl)) coExecs.push(toCl);
          }

          taskSheet.getRange(i+1, 7).setValue(JSON.stringify(execs));
          taskSheet.getRange(i+1, 8).setValue(serialCoExecs(coExecs));
          if (inExec) {
            logTaskHistory(
              String(r[0]),
              callerLogin,
              "TASK_REASSIGN",
              "executors",
              _resolveUserNames(oldExecs).join(", "),
              _resolveUserNames(execs).join(", "),
              "Передано при деактивації: " + targetUser.name + " → " + newExecUser.name
            );
          }
          if (inCoExec) {
            logTaskHistory(
              String(r[0]),
              callerLogin,
              "TASK_REASSIGN",
              "coExec",
              _resolveUserNames(oldCoExecs).join(", "),
              coExecs.length ? _resolveUserNames(coExecs).join(", ") : "—",
              "Співвиконавця передано при деактивації: " + targetUser.name + " → " + newExecUser.name
            );
          }
          transferred++;
          if (transferredTitles.length < 10) transferredTitles.push("• [" + r[0] + "] " + String(r[1]||""));
        }
      }
    }

    // Статус деактивації записуємо лише після успішного перенесення всіх задач,
    // щоб при частковому збої запису повторний виклик міг продовжити з решти задач.
    sh("Users").getRange(targetUser.row, 9).setValue("деактивований");
    _invalidateUsersCache();

    const detail = toCl ? ("transferTo:" + toCl + ", transferred:" + transferred) : "no_transfer";
    audit(callerLogin, "USER_DEACTIVATE", cl, detail);

    if (toCl && transferred > 0) {
      const more = transferred > 10 ? ("\n...та ще " + (transferred - 10) + " задач") : "";
      _notifyOne(
        toCl,
        "📋 Вам передано задачі (" + transferred + ")",
        "Після деактивації " + targetUser.name + " вам передано незавершені задачі:\n\n" + transferredTitles.join("\n") + more,
        "executors"
      );
    }

    return { ok: true, transferred: transferred };
  } catch(e) { return { ok: false, err: e.message }; }
}

function reactivateUser(login, callerLogin) {
  try {
    checkRole(callerLogin, ["Адмін"]);
    const cl = String(login||"").toLowerCase().trim();
    if (!cl) return { ok: false, err: "Не вказано логін" };
    const u = getUser(cl);
    if (!u) return { ok: false, err: "Користувача не знайдено" };
    sh("Users").getRange(u.row, 9).setValue("");
    _invalidateUsersCache();
    audit(callerLogin, "USER_REACTIVATE", cl, "");
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

// ─── TELEGRAM ────────────────────────────────────
// ВИПРАВЛЕНО: детальне логування, перевірка токену та відповіді

function generateTgCode(callerLogin) {
  try {
    const token = cfg("TG_TOKEN");
    if (!token) {
      audit(callerLogin, "TG_CODE_FAIL", "", "TG_TOKEN не налаштовано в Settings");
      return { ok: false, err: "Telegram не налаштовано. Додайте TG_TOKEN у Settings." };
    }

    const code = Math.random().toString(36).substring(2,8).toUpperCase();
    const s    = getOrCreate("TgCodes", ["code","login","createdAt","expiresAt"]);
    const rows = s.getDataRange().getValues();

    // Видаляємо старі коди цього користувача
    const cl = callerLogin.toLowerCase().trim();
    for (let i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][1]).toLowerCase().trim() === cl)
        s.deleteRow(i+1);
    }
    const expiresAt = Date.now() + 600000;
    s.appendRow([code, cl, nowStr(), expiresAt]);
    audit(callerLogin, "TG_CODE_GEN", "", code);

    // Відправляємо код собі в Telegram якщо вже прив'язаний
    const u = getUser(callerLogin);
    if (u && u.tgId) {
      const msg = "🔑 Ваш новий код прив'язки TaskTracker:\n\n<code>CODE " + code + "</code>\n\n⏱ Дійсний 10 хвилин";
      const result = _tgSendWithLog(token, u.tgId, msg);
      Logger.log("TG code sent to " + callerLogin + ": " + JSON.stringify(result));
    }

    return { ok: true, code };
  } catch(e) {
    Logger.log("generateTgCode error: " + e.message);
    return { ok: false, err: e.message };
  }
}

function getTgBotName() {
  try {
    const token = cfg("TG_TOKEN");
    if (!token) return { ok: false, err: "TG_TOKEN не налаштовано" };
    const response = UrlFetchApp.fetch(
      "https://api.telegram.org/bot" + token + "/getMe",
      { muteHttpExceptions: true }
    );
    const r = JSON.parse(response.getContentText());
    Logger.log("getMe response: " + JSON.stringify(r));
    if (!r.ok) {
      audit("system", "TG_GETME_FAIL", "", JSON.stringify(r));
      return { ok: false, err: r.description || "Невірний токен" };
    }
    const res = {
      ok: true,
      name: r.result.username,
      webhookUrl: "",
      pendingCount: 0,
      lastError: ""
    };
    try {
      const whRes = UrlFetchApp.fetch(
        "https://api.telegram.org/bot" + token + "/getWebhookInfo",
        { muteHttpExceptions: true }
      );
      const wh = JSON.parse(whRes.getContentText());
      if (wh.ok && wh.result) {
        res.webhookUrl   = String(wh.result.url || "");
        res.pendingCount = Number(wh.result.pending_update_count || 0);
        res.lastError    = String(wh.result.last_error_message || "");
      }
    } catch(_) {}
    return res;
  } catch(e) {
    Logger.log("getTgBotName error: " + e.message);
    return { ok: false, err: e.message };
  }
}

function disconnectTg(callerLogin) {
  try {
    const cl = String(callerLogin || "").toLowerCase().trim();
    if (!cl) return { ok: false, err: "Не авторизовано" };
    const uSh = sh("Users");
    if (!uSh) return { ok: false, err: "Лист Users не знайдено" };
    const rows = uSh.getDataRange().getValues();
    let found = false;
    for (let i = 1; i < rows.length; i++) {
      if (_isSkipUserRow(rows[i])) continue;
      if (String(rows[i][0]).toLowerCase().trim() === cl) {
        uSh.getRange(i + 1, 6).setValue("");
        found = true;
        break;
      }
    }
    if (!found) return { ok: false, err: "Користувача не знайдено" };
    _invalidateUsersCache();
    audit(cl, "TG_DISCONNECT", "", "");
    return { ok: true };
  } catch(e) {
    return { ok: false, err: e.message };
  }
}

function doPost(e) {
  try {
    let body = {};
    try { body = JSON.parse(e.postData.contents); } catch(_) {}

    // Telegram update
    if (body.message || body.callback_query || body.update_id) {
      return _handleTelegram(body);
    }

    // API POST call: { fn: "...", p: {...} }
    const fn = body.fn || "";
    const p  = body.p  || {};
    if (!fn) return _err("fn required");
    return _route(fn, p);
  } catch(err) {
    Logger.log("doPost error: " + err.message);
    return ContentService.createTextOutput("ok");
  }
}

function _isDuplicateTgUpdate(updateId) {
  if (updateId === undefined || updateId === null || updateId === "") return false;
  const idStr = String(updateId);
  const key = "tg_upd_" + idStr;
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    if (cache && cache.get(key)) return true;
  } catch(_) { cache = null; }

  try {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty("tg_seen_updates");
    const list = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list) && list.indexOf(idStr) !== -1) {
      try { if (cache) cache.put(key, "1", 21600); } catch(_) {}
      return true;
    }
    const next = (Array.isArray(list) ? list : []).slice(-79);
    next.push(idStr);
    props.setProperty("tg_seen_updates", JSON.stringify(next));
  } catch(_) {}

  try { if (cache) cache.put(key, "1", 21600); } catch(_) {}
  return false;
}

function _handleTelegram(update) {
  try {
    if (update.update_id && _isDuplicateTgUpdate(update.update_id)) {
      return ContentService.createTextOutput("ok");
    }
    if (update.my_chat_member) {
      const mc = update.my_chat_member;
      const mcChat = _normTgId(mc.chat && mc.chat.id);
      const st = mc.new_chat_member ? String(mc.new_chat_member.status || "") : "";
      if (mcChat && (st === "kicked" || st === "left")) {
        _clearBlockedTgId(mcChat, "TG_BLOCKED_USER");
      }
      return ContentService.createTextOutput("ok");
    }
    if (update.callback_query) _tgAnswerCb(update.callback_query.id);
    const msg = update.message || (update.callback_query && update.callback_query.message);
    if (!msg) return ContentService.createTextOutput("ok");
    const chatId = _normTgId(msg.chat && msg.chat.id);
    if (!chatId) return ContentService.createTextOutput("ok");
    const isCb   = !!update.callback_query;
    const text   = isCb ? String(update.callback_query.data || "") : String(msg.text || "").trim();
    const token  = cfg("TG_TOKEN");
    const u      = _tgGetUser(chatId);

    if (!isCb) {
      const mCode = text.match(/^(?:\/start(?:@\w+)?\s+|CODE\s+)([A-Z0-9]{4,12})$/i)
        || (!u ? text.match(/^([A-Z0-9]{6})$/i) : null);
      if (mCode) {
        _tgBind(token, chatId, mCode[1].toUpperCase());
        return ContentService.createTextOutput("ok");
      }
    }

    if (!u) {
      if (/^\/start(?:@\w+)?$/i.test(text))
        _tgSend(token, chatId, "👋 <b>TaskTracker — Рамедас Україна</b>\n\nДля прив'язки:\n1. Відкрийте TaskTracker\n2. Налаштування → «Отримати код прив'язки»\n3. Надішліть сюди код або відкрийте посилання з кнопки");
      else
        _tgSend(token, chatId, "Надішліть /start або CODE XXXXXX для прив'язки.");
      return ContentService.createTextOutput("ok");
    }
    if      (text === "/start" || text === "/menu" || text === "main") _tgMenu(token, chatId, u);
    else if (text === "/tasks" || text === "my_tasks") _tgMyTasks(token, chatId, u);
    else if (text.startsWith("task_"))   _tgTaskDetail(token, chatId, u, text.replace("task_",""));
    else if (text.startsWith("status_")) {
      const parts = text.replace("status_","").split("|");
      const res   = updateTaskStatus(parts[0], parts[1], u.login, "");
      _tgSend(token, chatId, res.ok ? "✅ " + _tgEsc(parts[1]) : "❌ " + _tgEsc(res.err||"Помилка"));
    } else _tgMenu(token, chatId, u);
    return ContentService.createTextOutput("ok");
  } catch(err) {
    Logger.log("_handleTelegram: " + err.message);
    return ContentService.createTextOutput("ok");
  }
}


function _setTgWebhook(url) {
  const token = cfg("TG_TOKEN");
  if (!token) return { ok: false, err: "TG_TOKEN не налаштовано в Settings" };
  const cleanUrl = String(url || "").trim();
  if (!cleanUrl) return { ok: false, err: "Не вказано URL для webhook" };
  try {
    const res = UrlFetchApp.fetch(
      "https://api.telegram.org/bot" + token + "/setWebhook",
      {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify({
          url: cleanUrl,
          allowed_updates: ["message", "callback_query", "my_chat_member"]
        }),
        muteHttpExceptions: true
      }
    );
    const r = JSON.parse(res.getContentText());
    if (r.ok) {
      audit("system", "TG_WEBHOOK_SET", "", cleanUrl);
      return { ok: true, url: cleanUrl };
    }
    audit("system", "TG_WEBHOOK_FAIL", "", r.description || res.getContentText());
    return { ok: false, err: r.description || "Помилка setWebhook" };
  } catch(e) {
    audit("system", "TG_WEBHOOK_FAIL", "", e.message);
    return { ok: false, err: e.message };
  }
}

function registerWebhook() {
  const url = getAppUrl();
  if (!url) { Logger.log("❌ Спочатку зробіть Deploy"); return; }
  const res = _setTgWebhook(url);
  Logger.log("Webhook: " + JSON.stringify(res));
}

function registerWebhookUI(callerLogin, customUrl) {
  try {
    checkRole(callerLogin, ["Адмін"]);
    const gasExecRe = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
    let url = getAppUrl();
    if (!url || !gasExecRe.test(url)) {
      const candidate = String(customUrl || "").trim();
      if (gasExecRe.test(candidate)) url = candidate;
    }
    if (!url) return { ok: false, err: "Спочатку зробіть Deploy Web App (/exec)" };
    return _setTgWebhook(url);
  } catch(e) {
    return { ok: false, err: e.message };
  }
}

// ─── TG ДОПОМІЖНІ ────────────────────────────────
function _tgGetUser(chatId) {
  try {
    const target = _normTgId(chatId);
    if (!target) return null;
    const rows = sh("Users").getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (_isSkipUserRow(rows[i])) continue;
      if (!_isUserActive(rows[i][8])) continue;
      if (_normTgId(rows[i][5]) === target)
        return {
          login: String(rows[i][0]).toLowerCase().trim(),
          name:  String(rows[i][1]||"").trim(),
          role:  String(rows[i][3]||"").trim()
        };
    }
    return null;
  } catch(_) { return null; }
}

function _tgBind(token, chatId, code) {
  try {
    const s    = getOrCreate("TgCodes", ["code","login","createdAt","expiresAt"]);
    const rows = s.getDataRange().getValues();
    const cleanCode = String(code || "").trim().toUpperCase();
    const cleanChat = _normTgId(chatId);

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim().toUpperCase() !== cleanCode) continue;

      const login = String(rows[i][1]).toLowerCase().trim();

      // Перевіряємо термін дії (10 хвилин) без залежності від таймзони таблиці
      let expired = false;
      const expRaw = Number(rows[i][3] || 0);
      if (expRaw > 0) {
        expired = Date.now() > expRaw;
      } else if (rows[i][2]) {
        const cr = rows[i][2];
        let crMs = 0;
        if (cr instanceof Date && !isNaN(cr.getTime())) crMs = cr.getTime();
        else {
          const iso = _cellIso(cr, false);
          if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(iso)) {
            const p = Utilities.parseDate(iso.length === 16 ? iso + ":00" : iso, TZ, "yyyy-MM-dd HH:mm:ss");
            crMs = p.getTime();
          }
        }
        if (crMs > 0) expired = (Date.now() - crMs) > 600000;
      }
      if (expired) {
        s.deleteRow(i+1);
        _tgSend(token, cleanChat, "⏳ Код прострочено. Згенеруйте новий у Налаштуваннях.");
        return;
      }

      // Зберігаємо chatId як текст і прибираємо дублі в інших рядках
      const uSh  = sh("Users");
      const uR   = uSh.getDataRange().getValues();
      let bound  = false;
      for (let j = 1; j < uR.length; j++) {
        if (_isSkipUserRow(uR[j])) continue;
        const rowLogin = String(uR[j][0]).toLowerCase().trim();
        if (rowLogin === login) {
          uSh.getRange(j+1, 6).setNumberFormat("@").setValue(cleanChat);
          bound = true;
        } else if (_normTgId(uR[j][5]) === cleanChat) {
          uSh.getRange(j+1, 6).setValue("");
        }
      }
      if (!bound) {
        _tgSend(token, cleanChat, "❌ Користувача не знайдено.");
        return;
      }

      s.deleteRow(i+1);
      _invalidateUsersCache();
      const u = getUser(login);
      audit(login, "TG_BIND", "", "chatId:" + cleanChat);

      _tgSend(token, cleanChat,
        "✅ <b>Telegram прив'язано!</b>\n\n" +
        "👤 " + _tgEsc(u ? u.name : login) + "\n" +
        "🏢 " + _tgEsc(u ? u.dept : "") + "\n" +
        "🎭 " + _tgEsc(u ? u.role : "") + "\n\n" +
        "Тепер ви будете отримувати сповіщення про задачі.\n\nНадішліть /menu"
      );
      return;
    }
    _tgSend(token, cleanChat, "❌ Невірний код. Перевірте і спробуйте ще раз.");
  } catch(err) {
    Logger.log("_tgBind error: " + err.message);
    _tgSend(token, chatId, "❌ Помилка прив'язки: " + _tgEsc(err.message));
  }
}

function _tgMenu(token, chatId, u) {
  _tgSend(token, chatId,
    "🏠 <b>TaskTracker</b>\n\n👤 " + _tgEsc(u.name) + " · " + _tgEsc(u.role),
    { inline_keyboard: [
      [{ text: "📋 Мої задачі", callback_data: "my_tasks" }],
      [{ text: "ℹ️ Допомога",   callback_data: "/start"   }]
    ]}
  );
}

function _tgMyTasks(token, chatId, u) {
  const rows  = sh("Tasks").getDataRange().getValues();
  const tasks = [];
  for (let i = 1; i < rows.length; i++) {
    if (!rows[i][0] || String(rows[i][0]) === "id" || ["Виконано","Скасовано"].includes(rows[i][4])) continue;
    const execs   = parseExecs(String(rows[i][6]||""));
    const coExecs = parseCoExecs(rows[i][7]);
    if (!execs.includes(u.login) && !coExecs.includes(u.login)) continue;
    tasks.push({
      id:         String(rows[i][0]),
      title:      String(rows[i][1]),
      status:     String(rows[i][4]),
      dl:         _fmtDateUA(rows[i][9]),
      waitReason: String(rows[i][15]||"")
    });
  }
  if (!tasks.length) { _tgSend(token, chatId, "✅ Активних задач немає!"); return; }

  const SI = {"Нова":"🆕","В роботі":"▶","Очікує":"⏸️","На перевірці":"📁","На доопрацювання":"🔴"};
  let text  = "📋 <b>Ваші задачі (" + tasks.length + "):</b>\n\n";
  tasks.slice(0,10).forEach(t => {
    text += (SI[t.status]||"•") + " " + _tgEsc(t.title) + "\n  📅 " + _tgEsc(t.dl) + " · " + _tgEsc(t.id);
    if (t.status === "Очікує" && t.waitReason) text += "\n  ⏸️ " + _tgEsc(t.waitReason);
    text += "\n\n";
  });
  const btns = tasks.slice(0,5).map(t => [{
    text: t.title.substring(0,35),
    callback_data: "task_" + t.id
  }]);
  btns.push([{ text: "🏠 Меню", callback_data: "main" }]);
  _tgSend(token, chatId, text, { inline_keyboard: btns });
}

function _tgTaskDetail(token, chatId, u, taskId) {
  const rows = sh("Tasks").getDataRange().getValues();
  for (const r of rows) {
    if (String(r[0]) !== taskId) continue;
    const status  = String(r[4]);
    const execs   = parseExecs(String(r[6]||""));
    const coExecs = parseCoExecs(r[7]);
    const isExec  = execs.includes(u.login) || coExecs.includes(u.login);
    const SI     = {"Нова":"🆕","В роботі":"▶","Очікує":"⏸️","На перевірці":"📁","На доопрацювання":"🔴","Виконано":"✅","Скасовано":"🚫"};
    let text     = (SI[status]||"•") + " <b>" + _tgEsc(r[1]) + "</b>\n" +
                   "<code>" + _tgEsc(r[0]) + "</code>\n" +
                   "📅 " + _tgEsc(_fmtDateUA(r[9])) + " · " + _tgEsc(r[13]);
    if (r[14]) text += "\n💬 " + _tgEsc(r[14]);
    if (status === "Очікує" && r[15]) text += "\n⏸️ " + _tgEsc(r[15]);
    const btns = [];
    if (isExec) {
      if (status === "Нова")
        btns.push([{ text:"▶ Взяти в роботу", callback_data:"status_"+taskId+"|В роботі" }]);
      if (status === "В роботі")
        btns.push([{ text:"📁 На перевірку", callback_data:"status_"+taskId+"|На перевірці" }]);
      if (status === "На доопрацювання")
        btns.push([{ text:"🔄 Після виправлення", callback_data:"status_"+taskId+"|На перевірці" }]);
      if (status === "Очікує")
        btns.push([{ text:"▶ Продовжити роботу", callback_data:"status_"+taskId+"|В роботі" }]);
    }
    btns.push([{ text:"◀ Назад", callback_data:"my_tasks" }]);
    _tgSend(token, chatId, text, { inline_keyboard: btns });
    return;
  }
  _tgSend(token, chatId, "❌ Задачу не знайдено");
}

// ВИПРАВЛЕНО: _tgSend з детальним логуванням
function _tgSend(token, chatId, text, keyboard) {
  if (!token || !chatId) {
    Logger.log("_tgSend: missing token or chatId");
    return null;
  }
  return _tgSendWithLog(token, chatId, text, keyboard);
}

function _clearBlockedTgId(chatId, reason) {
  const target = _normTgId(chatId);
  if (!target) return;
  try {
    const uSh = sh("Users");
    if (!uSh) return;
    const rows = uSh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (_isSkipUserRow(rows[i])) continue;
      if (!_isUserActive(rows[i][8])) continue;
      if (_normTgId(rows[i][5]) === target) {
        uSh.getRange(i + 1, 6).setValue("");
        _invalidateUsersCache();
        audit(String(rows[i][0]).toLowerCase().trim(), reason || "TG_UNBOUND_403", "", "chatId:" + target);
      }
    }
  } catch(e) {
    Logger.log("_clearBlockedTgId error: " + e.message);
  }
}

function _tgSendWithLog(token, chatId, text, keyboard) {
  const payload = {
    chat_id:                  _normTgId(chatId),
    text:                     String(text).substring(0, 4096),
    parse_mode:               "HTML",
    disable_web_page_preview: true
  };
  if (keyboard) payload.reply_markup = JSON.stringify(keyboard);

  const reqOpts = {
    method:             "post",
    contentType:        "application/json",
    payload:            JSON.stringify(payload),
    muteHttpExceptions: true
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response     = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/sendMessage", reqOpts);
      const responseText = response.getContentText();
      let result = null;
      try { result = JSON.parse(responseText); } catch(_) {}

      if (result && result.ok) return result;

      const errCode = result ? Number(result.error_code || 0) : response.getResponseCode();
      const errDesc = (result && result.description) ? result.description : String(responseText).substring(0, 200);
      Logger.log("TG sendMessage FAILED: " + errCode + " " + errDesc);
      audit("system", "TG_SEND_FAIL", payload.chat_id, (errCode ? errCode + ": " : "") + errDesc);

      if (errCode === 403) {
        _clearBlockedTgId(payload.chat_id, "TG_UNBOUND_403");
      }
      return result || { ok: false, error_code: errCode, description: errDesc };
    } catch(e) {
      Logger.log("_tgSendWithLog error (attempt " + (attempt + 1) + "): " + e.message);
      if (attempt === 0) {
        try { Utilities.sleep(400); } catch(_) {}
        continue;
      }
      audit("system", "TG_SEND_ERROR", payload.chat_id, e.message);
      return null;
    }
  }
  return null;
}

function _tgSendBatchWithLog(token, items) {
  if (!items || !items.length) return;
  if (items.length === 1 || typeof UrlFetchApp.fetchAll !== "function") {
    items.forEach(it => _tgSendWithLog(token, it.chatId, it.text, it.keyboard));
    return;
  }
  const url = "https://api.telegram.org/bot" + token + "/sendMessage";
  const reqs = items.map(it => {
    const payload = {
      chat_id:                  _normTgId(it.chatId),
      text:                     String(it.text).substring(0, 4096),
      parse_mode:               "HTML",
      disable_web_page_preview: true
    };
    if (it.keyboard) payload.reply_markup = JSON.stringify(it.keyboard);
    return {
      url:                url,
      method:             "post",
      contentType:        "application/json",
      payload:            JSON.stringify(payload),
      muteHttpExceptions: true
    };
  });
  let responses;
  try {
    responses = UrlFetchApp.fetchAll(reqs);
  } catch(e) {
    Logger.log("_tgSendBatchWithLog fetchAll error, fallback to sequential: " + e.message);
    items.forEach(it => _tgSendWithLog(token, it.chatId, it.text, it.keyboard));
    return;
  }
  for (let i = 0; i < responses.length; i++) {
    const chatId = _normTgId(items[i].chatId);
    try {
      const response     = responses[i];
      const responseText = response.getContentText();
      let result = null;
      try { result = JSON.parse(responseText); } catch(_) {}
      if (result && result.ok) continue;
      const errCode = result ? Number(result.error_code || 0) : response.getResponseCode();
      const errDesc = (result && result.description) ? result.description : String(responseText).substring(0, 200);
      Logger.log("TG sendMessage FAILED: " + errCode + " " + errDesc);
      audit("system", "TG_SEND_FAIL", chatId, (errCode ? errCode + ": " : "") + errDesc);
      if (errCode === 403) _clearBlockedTgId(chatId, "TG_UNBOUND_403");
    } catch(e) {
      Logger.log("_tgSendBatchWithLog response parse error: " + e.message);
      audit("system", "TG_SEND_ERROR", chatId, e.message);
    }
  }
}

function _tgAnswerCb(id) {
  try {
    UrlFetchApp.fetch(
      "https://api.telegram.org/bot" + cfg("TG_TOKEN") + "/answerCallbackQuery",
      {
        method:      "post",
        contentType: "application/json",
        payload:     JSON.stringify({ callback_query_id: id }),
        muteHttpExceptions: true
      }
    );
  } catch(_) {}
}

// ─── СПОВІЩЕННЯ ──────────────────────────────────
function _notifyOne(login, subject, body, type) {
  if (!login) return;
  const cl = String(login).toLowerCase().trim();
  if (type) {
    const prefs = getNotifPrefs(cl);
    if (prefs[type] === false) return;
  }
  const u = getUser(cl);
  if (!u || !u.active) return;

  // Email — беремо з окремого поля email (col 8) якщо є, інакше з login
  try {
    const emailAddr = _getUserEmail(u);
    if (emailAddr) {
      MailApp.sendEmail({ to: emailAddr, subject, htmlBody: _emailHtml(subject, body, u.name) });
      Logger.log("Email sent to: " + emailAddr + " (" + u.name + ")");
    } else {
      Logger.log("No email for user: " + u.login);
    }
  } catch(e) {
    Logger.log("Email failed to " + login + ": " + e.message);
  }

  // Telegram
  if (u.tgId) {
    const token = cfg("TG_TOKEN");
    if (token) {
      _tgSendWithLog(token, u.tgId, "<b>" + _tgEsc(subject) + "</b>\n\n" + _tgEsc(body));
    }
  }
}

// Отримати email користувача: спочатку поле email (col 8), потім login якщо це @
function _getUserEmail(u) {
  if (!u) return null;
  if (typeof u.email === "string") {
    const dedicated = u.email.trim();
    if (dedicated && dedicated.includes("@")) return dedicated;
    return (u.login && u.login.includes("@")) ? u.login : null;
  }
  const found = getUser(u.login);
  if (found) {
    const dedicated = String(found.email || "").trim();
    if (dedicated && dedicated.includes("@")) return dedicated;
  }
  if (u.login && u.login.includes("@")) return u.login;
  return null;
}

function _notifyMany(logins, subject, body, type) {
  if (!Array.isArray(logins)) logins = [logins];
  let recipients = [...new Set(logins.map(l => String(l || "").toLowerCase().trim()).filter(Boolean))];
  if (type) {
    recipients = recipients.filter(l => getNotifPrefs(l)[type] !== false);
  }
  if (!recipients.length) return;

  const users = [];
  recipients.forEach(l => {
    const u = getUser(l);
    if (u && u.active) users.push(u);
  });
  if (!users.length) return;

  // Telegram: паралельно через UrlFetchApp.fetchAll якщо більше 1 отримувача
  const token = cfg("TG_TOKEN");
  if (token) {
    const tgUsers = users.filter(u => u.tgId);
    const tgText  = "<b>" + _tgEsc(subject) + "</b>\n\n" + _tgEsc(body);
    if (tgUsers.length === 1) {
      _tgSendWithLog(token, tgUsers[0].tgId, tgText);
    } else if (tgUsers.length > 1) {
      _tgSendBatchWithLog(token, tgUsers.map(u => ({ chatId: u.tgId, text: tgText })));
    }
  }

  // Email
  users.forEach(u => {
    try {
      const emailAddr = _getUserEmail(u);
      if (emailAddr) {
        MailApp.sendEmail({ to: emailAddr, subject, htmlBody: _emailHtml(subject, body, u.name) });
        Logger.log("Email sent to: " + emailAddr + " (" + u.name + ")");
      } else {
        Logger.log("No email for user: " + u.login);
      }
    } catch(e) {
      Logger.log("Email failed to " + u.login + ": " + e.message);
    }
  });
}

function _emailHtml(subject, body, recipientName) {
  const url = getAppUrl();
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f1f5f9;font-family:system-ui,sans-serif;">' +
    '<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">' +
    '<table width="500" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 24px rgba(0,0,0,.08);">' +
    '<tr><td style="background:linear-gradient(135deg,#1a237e,#283593);padding:24px 28px;">' +
    '<div style="font-size:18px;font-weight:900;color:#fff;">🎯 TaskTracker</div>' +
    '<div style="font-size:11px;color:rgba(255,255,255,.75);margin-top:2px;letter-spacing:.15em;text-transform:uppercase;">Рамедас Україна</div>' +
    '</td></tr><tr><td style="padding:24px 28px;">' +
    (recipientName ? '<p style="margin:0 0 8px;font-size:12px;color:#94a3b8;">Привіт, <b>' + recipientName + '</b>!</p>' : '') +
    '<h2 style="margin:0 0 12px;font-size:16px;color:#0f172a;font-weight:800;">' + subject + '</h2>' +
    '<div style="font-size:13px;color:#475569;line-height:1.6;white-space:pre-line;background:#f8fafc;border-radius:10px;padding:14px;border-left:3px solid #4f8ef7;">' + body + '</div>' +
    (url ? '<div style="margin-top:20px;"><a href="' + url + '" style="display:inline-block;background:linear-gradient(135deg,#4f8ef7,#7c6ff7);color:#fff;font-weight:700;font-size:13px;padding:11px 24px;border-radius:10px;text-decoration:none;">Відкрити TaskTracker →</a></div>' : '') +
    '</td></tr><tr><td style="background:#f8fafc;padding:12px 28px;font-size:11px;color:#94a3b8;text-align:center;border-top:1px solid #e2e8f0;">Це автоматичне повідомлення · TaskTracker · Рамедас Україна</td></tr>' +
    '</table></td></tr></table></body></html>';
}

// ─── ТРИГЕРИ ─────────────────────────────────────
function morningDigest() {
  try {
    const tasks  = sh("Tasks").getDataRange().getValues();
    const users  = sh("Users").getDataRange().getValues();
    const token  = cfg("TG_TOKEN");
    const byUser = {};

    for (let i = 1; i < tasks.length; i++) {
      if (!tasks[i][0] || String(tasks[i][0]) === "id" || ["Виконано","Скасовано"].includes(tasks[i][4])) continue;
      const execs   = parseExecs(String(tasks[i][6]||""));
      const coExecs = parseCoExecs(tasks[i][7]);
      const recips  = [...new Set([...execs, ...coExecs])];
      recips.forEach(l => {
        if (!byUser[l]) byUser[l] = [];
        byUser[l].push({
          id:         tasks[i][0],
          title:      String(tasks[i][1]),
          status:     String(tasks[i][4]),
          dl:         _fmtDateUA(tasks[i][9]),
          waitReason: String(tasks[i][15]||"")
        });
      });
    }

    for (let i = 1; i < users.length; i++) {
      if (_isSkipUserRow(users[i])) continue;
      if (!_isUserActive(users[i][8])) continue;
      const l     = String(users[i][0]).toLowerCase().trim();
      const tgId  = _normTgId(users[i][5]);
      const items = byUser[l];
      if (!items || !items.length) continue;

      const SI  = {"Нова":"🆕","В роботі":"▶","Очікує":"⏸️","На перевірці":"📁","На доопрацювання":"🔴"};
      let msg   = "☀️ Доброго ранку, " + _tgEsc(users[i][1]) + "!\n\nВаші задачі:\n\n";
      items.forEach(t => {
        msg += (SI[t.status]||"•") + " " + _tgEsc(t.title) + "\n  📅 " + _tgEsc(t.dl);
        if (t.status === "Очікує" && t.waitReason) msg += "\n  ⏸️ " + _tgEsc(t.waitReason);
        msg += "\n\n";
      });

      if (tgId && token) _tgSendWithLog(token, tgId, msg);

      try {
        const email = _getUserEmail({ login: l });
        if (email) {
          MailApp.sendEmail({
            to: email,
            subject: "☀️ Ваші задачі на сьогодні — TaskTracker",
            htmlBody: _emailHtml(
              "Ваші задачі на сьогодні",
              items.map(t => t.title + " | " + t.status + (t.status === "Очікує" && t.waitReason ? " (" + t.waitReason + ")" : "") + " | до " + t.dl).join("\n"),
              users[i][1]
            )
          });
        }
      } catch(_) {}
    }
  } catch(e) { Logger.log("morningDigest: " + e.message); }
}

function deadlineReminders() {
  try {
    const tasks    = sh("Tasks").getDataRange().getValues();
    const todayIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
    const tp       = todayIso.split("-").map(Number);
    const tomorrowIso = Utilities.formatDate(new Date(Date.UTC(tp[0], tp[1] - 1, tp[2] + 1, 12, 0, 0)), "UTC", "yyyy-MM-dd");

    for (let i = 1; i < tasks.length; i++) {
      if (!tasks[i][0] || String(tasks[i][0]) === "id" || ["Виконано","Скасовано","На перевірці"].includes(tasks[i][4])) continue;
      const dlIso = _cellIso(tasks[i][9], true);
      if (!dlIso || dlIso !== tomorrowIso) continue;
      const execs   = parseExecs(String(tasks[i][6]||""));
      const coExecs = parseCoExecs(tasks[i][7]);
      const author  = String(tasks[i][8]||"").toLowerCase().trim();
      const dlStr   = _fmtDateUA(dlIso);
      const all     = [...new Set([...execs, ...coExecs, author].filter(Boolean))];
      const waitNote = (tasks[i][4] === "Очікує" && tasks[i][15]) ? ("\nПричина очікування: " + tasks[i][15]) : "";
      _notifyMany(all,
        "⚠️ Дедлайн завтра: " + tasks[i][1],
        "[" + tasks[i][0] + "] до " + dlStr + "\nСтатус: " + tasks[i][4] + waitNote,
        "reminders"
      );
    }
  } catch(e) { Logger.log("deadlineReminders: " + e.message); }
}

function weeklyBackup() {
  try {
    const file   = DriveApp.getFileById(ss().getId());
    const date   = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
    const fl     = DriveApp.getFoldersByName("TaskTracker_Backups");
    const folder = fl.hasNext() ? fl.next() : DriveApp.createFolder("TaskTracker_Backups");
    folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    const copy   = file.makeCopy("Backup_TaskTracker_" + date, folder);
    copy.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    const cutoff = new Date(new Date().getTime() - 180*86400000);
    const files  = folder.getFiles();
    while (files.hasNext()) {
      const f = files.next();
      if (f.getId() !== copy.getId() && f.getDateCreated() < cutoff) f.setTrashed(true);
    }
    Logger.log("✅ Backup: " + copy.getUrl());
    cleanupOrphanEmployeePhotos();
  } catch(e) { Logger.log("weeklyBackup: " + e.message); }
}

// ─── ОГОЛОШЕННЯ ──────────────────────────────────────────────────
// Доступ: читати — всі; створювати/редагувати/видаляти — тільки Адмін

function getAnnouncements() {
  try {
    const rows = getOrCreate("Announcements",
      ["id","title","body","category","author","createdAt","pinned"])
      .getDataRange().getValues();
    const result = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      result.push({
        id:        String(rows[i][0]),
        title:     String(rows[i][1]||""),
        body:      String(rows[i][2]||""),
        category:  String(rows[i][3]||"Загальне"),
        author:    String(rows[i][4]||""),
        createdAt: _cellIso(rows[i][5], false),
        pinned:    rows[i][6] === true || String(rows[i][6]) === "TRUE"
      });
    }
    // Закріплені спочатку, потім за датою (нові зверху)
    result.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return { ok: true, items: result };
  } catch(e) { return { ok: false, items: [], err: e.message }; }
}

function saveAnnouncement(data, callerLogin) {
  try {
    checkRole(callerLogin, ["Адмін"]); // тільки Адмін
    const u   = getUser(callerLogin);
    const s   = getOrCreate("Announcements",
      ["id","title","body","category","author","createdAt","pinned"]);
    const now = nowStr();

    if (data.id) {
      // Редагування
      const rows = s.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) !== String(data.id)) continue;
        s.getRange(i+1,2,1,6).setValues([[
          String(data.title||"").trim(),
          String(data.body||"").trim(),
          String(data.category||"Загальне"),
          u ? u.name : callerLogin,
          rows[i][5], // зберігаємо оригінальну дату
          data.pinned === true ? true : false
        ]]);
        audit(callerLogin, "ANN_EDIT", data.id, data.title);
        return { ok: true };
      }
    }

    // Створення
    const id = "A-" + Utilities.getUuid().substring(0,8).toUpperCase();
    s.appendRow([
      id,
      String(data.title||"").trim(),
      String(data.body||"").trim(),
      String(data.category||"Загальне"),
      u ? u.name : callerLogin,
      now,
      data.pinned === true ? true : false
    ]);
    audit(callerLogin, "ANN_CREATE", id, data.title);

    // Надсилаємо сповіщення ВСІМ співробітникам
    if (data.notify !== false) {
      _notifyAllUsers(
        "📢 " + String(data.title||""),
        String(data.body||""),
        callerLogin
      );
    }

    return { ok: true, id };
  } catch(e) { return { ok: false, err: e.message }; }
}

function deleteAnnouncement(id, callerLogin) {
  try {
    checkRole(callerLogin, ["Адмін"]);
    const s    = getOrCreate("Announcements",
      ["id","title","body","category","author","createdAt","pinned"]);
    const rows = s.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(id)) {
        s.deleteRow(i+1);
        audit(callerLogin, "ANN_DELETE", id, "");
        return { ok: true };
      }
    }
    return { ok: false, err: "Не знайдено" };
  } catch(e) { return { ok: false, err: e.message }; }
}

// Надіслати оголошення ВСІМ користувачам
function _notifyAllUsers(subject, body, fromLogin) {
  try {
    const users  = sh("Users").getDataRange().getValues();
    const token  = cfg("TG_TOKEN");
    const sender = getUser(fromLogin);
    const senderName = sender ? sender.name : fromLogin;

    for (let i = 1; i < users.length; i++) {
      if (_isSkipUserRow(users[i])) continue;
      if (!_isUserActive(users[i][8])) continue;
      const login = String(users[i][0]).toLowerCase().trim();
      const name  = String(users[i][1]||"");
      const tgId  = _normTgId(users[i][5]);
      // Email зі спеціального поля (col 8) або login якщо є @
      const emailField = String(users[i][7]||"").trim();
      const emailAddr  = (emailField && emailField.includes("@")) ? emailField :
                         (login.includes("@") ? login : null);

      const fullBody = body + "\n\n— " + senderName;

      if (emailAddr) {
        try {
          MailApp.sendEmail({
            to: emailAddr,
            subject,
            htmlBody: _emailHtml(subject, fullBody, name)
          });
          Logger.log("Ann email sent to: " + emailAddr);
        } catch(e) {
          Logger.log("Ann email failed to " + emailAddr + ": " + e.message);
        }
      }

      if (tgId && token) {
        _tgSendWithLog(token, tgId, "<b>" + _tgEsc(subject) + "</b>\n\n" + _tgEsc(fullBody));
      }
    }
  } catch(e) { Logger.log("_notifyAllUsers error: " + e.message); }
}

// ─── СПІВРОБІТНИКИ (довідник) ────────────────────
const EMPLOYEES_HEADERS = ["id","fullName","dept","position","phone","email","birthDate","managerId","city","workSchedule","startDate","topics","photoUrl","createdAt","updatedAt","updatedBy"];
const EMP_PHOTO_FOLDER          = "RamPuls_EmployeePhotos";
const EMP_PHOTO_MIMES           = ["image/jpeg", "image/png", "image/webp"];
const EMP_PHOTO_MAX_BYTES       = 2 * 1024 * 1024; // 2 МБ
const EMP_PHOTO_ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000; // 24 год
const EMP_PHOTO_URL_RX          = /^https:\/\/drive\.google\.com\/thumbnail\?id=([A-Za-z0-9_-]+)(?:&|$)/;

// Екранування тексту від інтерпретації як формули: Google Sheets споживає рівно
// один провідний апостроф як текстовий префікс при читанні getValues(), тому
// префікс "'" перед [=+\-@\t\r'] гарантує точний round-trip будь-якого тексту.
function _empText(val) {
  let s = String(val === null || val === undefined ? "" : val).trim();
  if (/^[=+\-@\t\r']/.test(s)) s = "'" + s;
  return s;
}

// Читання текстової комірки: Sheets уже зняв свій службовий префікс при getValues(),
// тож користувацькі апострофи на початку рядка не чіпаємо.
function _empRead(val) {
  return String(val === null || val === undefined ? "" : val).trim();
}

// Дата картки для запису: порожнє значення лишається порожнім, непорожнє
// має повністю відповідати підтримуваному формату дати (без сміття в кінці)
// і бути валідною календарною датою.
function _empDate(val) {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    if (isNaN(val.getTime())) throw new Error("Некоректна дата: " + String(val));
    return _cellIso(val, true);
  }
  const raw = String(val).trim();
  if (!raw) return "";
  const iso = _cellIso(raw, true);
  if (!iso || !_isValidIsoDate(iso)) throw new Error("Некоректна дата: " + String(val));
  return iso;
}

function _flushCommitted() {
  try {
    SpreadsheetApp.flush();
    return null;
  } catch (e) {
    return {
      ok: false,
      uncertain: true,
      err: "Не вдалося підтвердити збереження змін (" + e.message + "). Перевірте таблицю перед повторною спробою, не дублюйте операцію наосліп."
    };
  }
}

const EMP_CACHE_KEY_PUB = "emp_dir_v1_pub";
const EMP_CACHE_KEY_HR  = "emp_dir_v1_hr";
const EMP_CACHE_GEN_PROP = "emp_dir_cache_gen";
const EMP_CACHE_TTL_SEC = 120;

function _empCacheGen() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty(EMP_CACHE_GEN_PROP) || "0");
  } catch(_) { return "0"; }
}

function _empCacheKey(canSeePrivate, gen) {
  return (canSeePrivate ? EMP_CACHE_KEY_HR : EMP_CACHE_KEY_PUB) + "_" + gen;
}

function _invalidateEmployeesCache() {
  try {
    const props = PropertiesService.getScriptProperties();
    const prevGen = String(props.getProperty(EMP_CACHE_GEN_PROP) || "0");
    const nextGen = String((parseInt(prevGen, 10) || 0) + 1);
    props.setProperty(EMP_CACHE_GEN_PROP, nextGen);
    const cache = CacheService.getScriptCache();
    cache.remove(_empCacheKey(false, prevGen));
    cache.remove(_empCacheKey(true, prevGen));
  } catch(_) {}
}

function _ensureEmployeesSchema(sheet, preloadedRows) {
  if (!sheet) throw new Error("Аркуш «Employees» не знайдено");
  if (!preloadedRows && sheet.getLastRow() === 0) {
    sheet.appendRow(EMPLOYEES_HEADERS.slice());
    return [EMPLOYEES_HEADERS.slice()];
  }
  const vals = preloadedRows || sheet.getDataRange().getValues();
  if (!vals.length) {
    sheet.appendRow(EMPLOYEES_HEADERS.slice());
    return [EMPLOYEES_HEADERS.slice()];
  }
  const row1 = vals[0] || [];
  const allBlank = EMPLOYEES_HEADERS.every((_, i) => String(row1[i] === null || row1[i] === undefined ? "" : row1[i]).trim() === "") &&
    row1.every(v => String(v === null || v === undefined ? "" : v).trim() === "");
  if (allBlank) {
    // Як і в _ensureHeaderCell: перед записом заголовків переконуємось, що у рядку 1 немає формул.
    for (let c = 1; c <= EMPLOYEES_HEADERS.length; c++) {
      const f = sheet.getRange(1, c).getFormula();
      if (f) {
        throw new Error("Клітинка заголовка «Employees» (стовпець " + c +
          ") містить формулу " + f + " — заголовок не встановлено, щоб не перезаписати її");
      }
    }
    sheet.getRange(1, 1, 1, EMPLOYEES_HEADERS.length).setValues([EMPLOYEES_HEADERS.slice()]);
    vals[0] = EMPLOYEES_HEADERS.slice();
    return vals;
  }
  for (let i = 0; i < EMPLOYEES_HEADERS.length; i++) {
    const actual = String(row1[i] === null || row1[i] === undefined ? "" : row1[i]).trim();
    if (actual !== EMPLOYEES_HEADERS[i]) {
      throw new Error("Конфлікт схеми аркуша «Employees» у стовпці " + (i + 1) +
        ": очікувалось «" + EMPLOYEES_HEADERS[i] + "», знайдено «" + actual + "»");
    }
  }
  return vals;
}

function _empUid() {
  return "E-" + Utilities.getUuid().substring(0, 8).toUpperCase();
}

function _empUidUnique(existingIds) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const id = _empUid();
    if (!existingIds || !existingIds.has(id)) {
      if (existingIds) existingIds.add(id);
      return id;
    }
  }
  throw new Error("Не вдалося згенерувати унікальний ID співробітника");
}

// Єдина точка отримання/ініціалізації аркуша Employees:
// якщо аркуш відсутній або порожній — ініціалізує під скрипт-локом (не перехоплює лок,
// якщо викликач уже його тримає), після чого перевіряє порядок заголовків.
function _empSheet(hasLock) {
  let s = sh("Employees");
  if (!s || s.getLastRow() === 0) {
    if (hasLock) {
      s = getOrCreate("Employees", EMPLOYEES_HEADERS.slice());
      _ensureEmployeesSchema(s);
      SpreadsheetApp.flush();
      return s;
    }
    const lock = LockService.getScriptLock();
    let locked = false;
    try {
      lock.waitLock(30000);
      locked = true;
      s = getOrCreate("Employees", EMPLOYEES_HEADERS.slice());
      _ensureEmployeesSchema(s);
      SpreadsheetApp.flush();
      return s;
    } finally {
      if (locked) {
        try { lock.releaseLock(); } catch(_) {}
      }
    }
  }
  _ensureEmployeesSchema(s);
  return s;
}

function _empSheetWithRows(hasLock) {
  let s = sh("Employees");
  if (!s || s.getLastRow() === 0) {
    s = _empSheet(hasLock);
    return { sheet: s, rows: s.getDataRange().getValues() };
  }
  const rows = s.getDataRange().getValues();
  _ensureEmployeesSchema(s, rows);
  return { sheet: s, rows: rows };
}

function getEmployees(callerLogin) {
  try {
    const caller = getUser(callerLogin);
    if (!caller) return { ok: false, err: "Не авторизовано" };
    if (!caller.active) return { ok: false, err: "Акаунт деактивовано" };
    const canSeePrivate = hasHrAccess(caller);

    const genBefore = _empCacheGen();
    const cacheKey = _empCacheKey(canSeePrivate, genBefore);
    try {
      const cachedRaw = CacheService.getScriptCache().get(cacheKey);
      if (cachedRaw) {
        const cachedItems = JSON.parse(cachedRaw);
        if (Array.isArray(cachedItems)) {
          return { ok: true, items: cachedItems, canEdit: canSeePrivate };
        }
      }
    } catch(_) {}

    const rows = _empSheetWithRows(false).rows;
    const raw = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const id = _empRead(r[0]);
      if (!id || id === "id") continue;
      raw.push({
        id:           id,
        fullName:     _empRead(r[1]),
        dept:         _empRead(r[2]),
        position:     _empRead(r[3]),
        phone:        _empRead(r[4]),
        email:        _empRead(r[5]),
        birthDate:    _cellIso(r[6], true),
        managerId:    _empRead(r[7]),
        city:         _empRead(r[8]),
        workSchedule: _empRead(r[9]),
        startDate:    _cellIso(r[10], true),
        topics:       _empRead(r[11]),
        photoUrl:     _empRead(r[12])
      });
    }

    const byId = new Map();
    raw.forEach(e => { byId.set(e.id, e); });

    const subCount = new Map();
    raw.forEach(e => {
      if (e.managerId) subCount.set(e.managerId, (subCount.get(e.managerId) || 0) + 1);
    });

    const items = raw.map(e => {
      const mgr = e.managerId ? byId.get(e.managerId) : null;
      const item = {
        id:                e.id,
        fullName:          e.fullName,
        dept:              e.dept,
        position:          e.position,
        phone:             e.phone,
        email:             e.email,
        managerId:         e.managerId,
        managerName:       mgr ? mgr.fullName : "",
        city:              e.city,
        workSchedule:      e.workSchedule,
        topics:            e.topics,
        photoUrl:          e.photoUrl,
        subordinatesCount: subCount.get(e.id) || 0
      };
      // Серверне приховування приватних дат: без HR-доступу ключів немає взагалі.
      if (canSeePrivate) {
        item.birthDate = e.birthDate;
        item.startDate = e.startDate;
      }
      return item;
    });

    items.sort((a, b) => a.fullName.localeCompare(b.fullName, "uk"));
    try {
      // Публікуємо лише у покоління, з якого читали, і лише якщо мутація ще не просунула лічильник.
      if (_empCacheGen() === genBefore) {
        const json = JSON.stringify(items);
        if (json.length <= 95000) {
          CacheService.getScriptCache().put(cacheKey, json, EMP_CACHE_TTL_SEC);
        }
      }
    } catch(_) {}
    return { ok: true, items, canEdit: canSeePrivate };
  } catch(e) { return { ok: false, err: e.message }; }
}

function saveEmployee(data, callerLogin) {
  // Блокування: індекси рядків мають лишатися стабільними від читання до запису,
  // інакше паралельне видалення зсуне рядки і запис піде не в ту картку.
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const caller = getUser(callerLogin);
    if (!caller) return { ok: false, err: "Не авторизовано" };
    if (!hasHrAccess(caller)) return { ok: false, err: "Недостатньо прав" };

    const d = data || {};
    const empId     = String(d.id || "").trim();
    const fullName  = String(d.fullName || "").trim();
    const dept      = String(d.dept || "").trim();
    const position  = String(d.position || "").trim();
    const phone     = String(d.phone || "").trim();
    const email     = String(d.email || "").trim();
    const managerId = String(d.managerId || "").trim();
    const city      = String(d.city || "").trim();
    const workSchedule = String(d.workSchedule || "").trim();
    const topics    = String(d.topics || "").trim();

    if (!fullName) return { ok: false, err: "Вкажіть ПІБ" };
    if (!dept) return { ok: false, err: "Вкажіть відділ" };
    if (!position) return { ok: false, err: "Вкажіть посаду" };
    if (empId && managerId === empId)
      return { ok: false, err: "Співробітник не може бути функціональним керівником сам собі" };

    // Дати валідуємо до будь-якого запису в аркуш.
    let birthDate, startDate;
    try {
      birthDate = _empDate(d.birthDate);
      startDate = _empDate(d.startDate);
    } catch(e) { return { ok: false, err: e.message }; }

    let photoUrlParam;
    if (d.photoUrl !== undefined) {
      photoUrlParam = String(d.photoUrl === null ? "" : d.photoUrl).trim();
      if (photoUrlParam && !/^https?:\/\//i.test(photoUrlParam)) {
        return { ok: false, err: "Некоректне посилання на фото" };
      }
    }

    try { lock.waitLock(30000); locked = true; } catch(_) {
      return { ok: false, err: "Система зайнята, спробуйте ще раз" };
    }

    // Повторна перевірка прав після взяття лока (захист від TOCTOU при відкликанні HR-доступу).
    const freshCaller = getUser(callerLogin, true);
    if (!freshCaller) return { ok: false, err: "Не авторизовано" };
    if (!hasHrAccess(freshCaller)) return { ok: false, err: "Недостатньо прав" };

    const sheet = _empSheet(true);
    const rows = sheet.getDataRange().getValues();

    const existingIds = new Set();
    for (let i = 0; i < rows.length; i++) {
      const rid = _empRead(rows[i][0]);
      if (rid && rid !== "id") existingIds.add(rid);
    }

    if (managerId && !existingIds.has(managerId))
      return { ok: false, err: "Керівника не знайдено" };

    // Захист від циклів: йдемо ланцюжком керівників від managerId. Якщо
    // доходимо до empId — нова підпорядкованість замкне коло й зламає tree-логіку.
    // На повторі рядка (вже існуючий цикл у даних) зупиняємось, щоб не зациклитись.
    if (empId && managerId) {
      const seen = new Set();
      let curId = managerId;
      while (curId && !seen.has(curId)) {
        if (curId === empId)
          return { ok: false, err: "Неможливо: утворюється цикл підпорядкування" };
        seen.add(curId);
        let nextId = "";
        for (let i = 0; i < rows.length; i++) {
          if (_empRead(rows[i][0]) === curId) { nextId = _empRead(rows[i][7]); break; }
        }
        curId = nextId;
      }
    }

    const now = nowStr();

    if (!empId) {
      const newId = _empUidUnique(existingIds);
      sheet.appendRow([
        newId, _empText(fullName), _empText(dept), _empText(position), _empText(phone),
        _empText(email), birthDate, _empText(managerId), _empText(city), _empText(workSchedule),
        startDate, _empText(topics), _empText(photoUrlParam || ""), now, now, _empText(freshCaller.login)
      ]);
      const flushErr = _flushCommitted();
      if (flushErr) return flushErr;
      audit(freshCaller.login, "EMP_ADD", newId, fullName);
      return { ok: true, id: newId };
    }

    let targetRow = -1;
    for (let i = 0; i < rows.length; i++) {
      const rid = _empRead(rows[i][0]);
      if (rid && rid !== "id" && rid === empId) { targetRow = i + 1; break; }
    }
    if (targetRow === -1) return { ok: false, err: "Співробітника не знайдено" };

    const cur = rows[targetRow - 1];
    const createdAt = (cur[13] === undefined || cur[13] === "") ? now : cur[13];
    const prevPhotoUrl = _empRead(cur[12]);
    const photoUrl = (photoUrlParam === undefined) ? prevPhotoUrl : photoUrlParam;

    // Колонку A (id) не перезаписуємо при редагуванні профілю.
    sheet.getRange(targetRow, 2, 1, 15).setValues([[
      _empText(fullName), _empText(dept), _empText(position), _empText(phone),
      _empText(email), birthDate, _empText(managerId), _empText(city), _empText(workSchedule),
      startDate, _empText(topics), _empText(photoUrl), createdAt, now, _empText(freshCaller.login)
    ]]);
    const flushErr = _flushCommitted();
    if (flushErr) return flushErr;
    if (prevPhotoUrl && prevPhotoUrl !== photoUrl) {
      _trashEmpPhotoByUrl(prevPhotoUrl);
    }
    audit(freshCaller.login, "EMP_UPDATE", empId, fullName);
    return { ok: true, id: empId };
  } catch(e) { return { ok: false, err: e.message }; }
  finally {
    if (locked) {
      _invalidateEmployeesCache();
      try { lock.releaseLock(); } catch(_) {}
    }
  }
}

function deleteEmployee(id, reassignMode, reassignToId, newManager, callerLogin) {
  // Блокування: спершу читаємо абсолютні індекси рядків, потім оновлюємо підлеглих
  // і видаляємо картку. Без лока паралельний запис зсуне рядки.
  const lock = LockService.getScriptLock();
  let locked = false;
  let sheet = null;
  let pendingNewManagerId = "";
  const subBackups = [];
  try {
    const caller = getUser(callerLogin);
    if (!caller) return { ok: false, err: "Не авторизовано" };
    if (!hasHrAccess(caller)) return { ok: false, err: "Недостатньо прав" };

    const empId = String(id || "").trim();
    const mode  = String(reassignMode || "clear").trim();
    if (!empId) return { ok: false, err: "Співробітника не знайдено" };
    if (["clear", "existing", "new"].indexOf(mode) === -1)
      return { ok: false, err: "Некоректний режим перенесення" };

    try { lock.waitLock(30000); locked = true; } catch(_) {
      return { ok: false, err: "Система зайнята, спробуйте ще раз" };
    }

    // Повторна перевірка прав після взяття лока (захист від TOCTOU).
    const freshCaller = getUser(callerLogin, true);
    if (!freshCaller) return { ok: false, err: "Не авторизовано" };
    if (!hasHrAccess(freshCaller)) return { ok: false, err: "Недостатньо прав" };

    sheet = _empSheet(true);
    const rows = sheet.getDataRange().getValues();

    let targetRow = -1;
    let targetName = "";
    let targetPhotoUrl = "";
    const managerOf = new Map();
    for (let i = 0; i < rows.length; i++) {
      const rid = _empRead(rows[i][0]);
      if (!rid || rid === "id") continue;
      managerOf.set(rid, _empRead(rows[i][7]));
      if (rid === empId) {
        targetRow = i + 1;
        targetName = _empRead(rows[i][1]);
        targetPhotoUrl = _empRead(rows[i][12]);
      }
    }
    if (targetRow === -1) return { ok: false, err: "Співробітника не знайдено" };

    const subRows = [];
    const subIdSet = new Set();
    for (let i = 0; i < rows.length; i++) {
      if (i + 1 === targetRow) continue;
      const rid = _empRead(rows[i][0]);
      if (!rid || rid === "id") continue;
      if (_empRead(rows[i][7]) === empId) {
        subRows.push(i + 1);
        subIdSet.add(rid);
      }
    }

    let newManagerId = "";
    let targetManagerForSubs = "";
    let promotedRow = -1;

    if (subRows.length > 0) {
      const now = nowStr();
      if (mode === "existing") {
        const toId = String(reassignToId || "").trim();
        if (!toId) return { ok: false, err: "Вкажіть нового керівника" };
        if (toId === empId) return { ok: false, err: "Не можна призначити керівником самого себе" };
        if (!managerOf.has(toId)) return { ok: false, err: "Керівника не знайдено" };

        // Якщо новий керівник сам був прямим підлеглим empId — підвищуємо його (очищаємо managerId).
        promotedRow = subRows.find(r => _empRead(rows[r - 1][0]) === toId) || -1;

        // Захист від циклів: якщо новий керівник не є прямим підлеглим (або лежить
        // глибше у піддереві одного з перенесених підлеглих), перенесення замкне цикл.
        if (promotedRow === -1) {
          const seen = new Set();
          let curId = managerOf.get(toId) || "";
          while (curId && !seen.has(curId)) {
            if (subIdSet.has(curId)) {
              return { ok: false, err: "Неможливо: обраний керівник підпорядковується одному з перенесених співробітників (утворюється цикл)" };
            }
            seen.add(curId);
            curId = managerOf.get(curId) || "";
          }
        }
        targetManagerForSubs = toId;
      } else if (mode === "new") {
        const nm = newManager || {};
        const nmName = String(nm.fullName || "").trim();
        const nmDept = String(nm.dept || "").trim();
        const nmPos  = String(nm.position || "").trim();
        if (!nmName) return { ok: false, err: "Вкажіть ПІБ нового керівника" };
        if (!nmDept) return { ok: false, err: "Вкажіть відділ нового керівника" };
        if (!nmPos) return { ok: false, err: "Вкажіть посаду нового керівника" };

        let nmBirth;
        try { nmBirth = _empDate(nm.birthDate); } catch(e) { return { ok: false, err: e.message }; }

        const existingIds = new Set(managerOf.keys());
        newManagerId = _empUidUnique(existingIds);
        // Зберігаємо ID до appendRow, щоб відновлення не залежало від getLastRow().
        pendingNewManagerId = newManagerId;
        // Рядок дописуємо в кінець, щоб не змістити індекси наявних рядків.
        sheet.appendRow([
          newManagerId, _empText(nmName), _empText(nmDept), _empText(nmPos), "",
          _empText(nm.email), nmBirth, "", "", "", "", "", "", now, now, _empText(freshCaller.login)
        ]);
        targetManagerForSubs = newManagerId;
      } else {
        targetManagerForSubs = "";
      }

      subRows.forEach(r => {
        const prevRow = rows[r - 1];
        const prevFormula = sheet.getRange(r, 8).getFormula();
        subBackups.push({
          row: r,
          managerVal: prevFormula ? prevFormula : _empText(prevRow[7]),
          updatedAt: prevRow[14],
          updatedBy: prevRow[15]
        });
        const mid = (r === promotedRow) ? "" : targetManagerForSubs;
        sheet.getRange(r, 8).setValue(_empText(mid));
        sheet.getRange(r, 15, 1, 2).setValues([[now, _empText(freshCaller.login)]]);
      });
    }

    sheet.deleteRow(targetRow);
    // Успішно видалено — відкат більше не потрібен.
    pendingNewManagerId = "";
    subBackups.length = 0;

    const flushErr = _flushCommitted();
    if (flushErr) return flushErr;

    if (targetPhotoUrl) _trashEmpPhotoByUrl(targetPhotoUrl);

    audit(freshCaller.login, "EMP_DELETE", empId,
      targetName + " (mode=" + mode + ", subs=" + subRows.length + ")");
    return { ok: true, reassignedCount: subRows.length, newManagerId: newManagerId };
  } catch(e) {
    // Відкат при збої між appendRow / оновленням підлеглих і deleteRow.
    // Замісного керівника видаляємо ЛИШЕ після підтвердження, що всі підлеглі повернуті,
    // і фіксуємо відкат через flush() до звільнення лока.
    let recoveryUncertain = false;
    if (sheet && (subBackups.length > 0 || pendingNewManagerId)) {
      let allSubsRestored = true;
      for (let i = 0; i < subBackups.length; i++) {
        const b = subBackups[i];
        try {
          sheet.getRange(b.row, 8).setValue(b.managerVal);
          sheet.getRange(b.row, 15, 1, 2).setValues([[b.updatedAt, b.updatedBy]]);
        } catch(_) {
          allSubsRestored = false;
          recoveryUncertain = true;
        }
      }
      if (pendingNewManagerId) {
        if (allSubsRestored) {
          try {
            const curRows = sheet.getDataRange().getValues();
            let foundRow = -1;
            for (let i = curRows.length - 1; i >= 0; i--) {
              if (_empRead(curRows[i][0]) === pendingNewManagerId) { foundRow = i + 1; break; }
            }
            if (foundRow > 0) sheet.deleteRow(foundRow);
          } catch(_) {
            recoveryUncertain = true;
          }
        } else {
          // Залишаємо замісного керівника, щоб не створити биті посилання в підлеглих.
          recoveryUncertain = true;
        }
      }
      try {
        SpreadsheetApp.flush();
      } catch(_) {
        recoveryUncertain = true;
      }
    }
    if (recoveryUncertain) {
      return {
        ok: false,
        uncertain: true,
        err: "Помилка видалення (" + e.message + "); стан відкату не підтверджено — перевірте таблицю Employees перед повторною спробою."
      };
    }
    return { ok: false, err: e.message };
  }
  finally {
    if (locked) {
      _invalidateEmployeesCache();
      try { lock.releaseLock(); } catch(_) {}
    }
  }
}

function _trashEmpPhotoByUrl(photoUrl) {
  try {
    const url = String(photoUrl || "").trim();
    if (!url) return false;
    const m = EMP_PHOTO_URL_RX.exec(url);
    if (!m) return false;
    const fileId = m[1];
    const file = DriveApp.getFileById(fileId);
    if (!file) return false;
    const parents = file.getParents();
    let inEmpFolder = false;
    while (parents && parents.hasNext()) {
      const parent = parents.next();
      if (parent && parent.getName() === EMP_PHOTO_FOLDER) {
        inEmpFolder = true;
        break;
      }
    }
    if (!inEmpFolder) return false;
    file.setTrashed(true);
    return true;
  } catch(e) {
    try { Logger.log("_trashEmpPhotoByUrl: " + e.message); } catch(_) {}
    return false;
  }
}

// Періодичне очищення «сирітських» фото (завантажених у форму, але так і не збережених у картку).
// Викликається з weeklyBackup(); чіпає лише файли в EMP_PHOTO_FOLDER, старіші за graceMs,
// ID яких немає в жодному photoUrl аркуша Employees.
function cleanupOrphanEmployeePhotos(graceMs) {
  try {
    const empSheet = sh("Employees");
    if (!empSheet) return { ok: true, trashed: 0 };

    const fl = DriveApp.getFoldersByName(EMP_PHOTO_FOLDER);
    if (!fl || !fl.hasNext()) return { ok: true, trashed: 0 };

    const referencedIds = new Set();
    const rows = empSheet.getDataRange().getValues();
    for (let i = 0; i < rows.length; i++) {
      const rid = _empRead(rows[i][0]);
      if (!rid || rid === "id") continue;
      const m = EMP_PHOTO_URL_RX.exec(_empRead(rows[i][12]));
      if (m) referencedIds.add(m[1]);
    }

    const grace = (typeof graceMs === "number" && graceMs >= 0) ? graceMs : EMP_PHOTO_ORPHAN_GRACE_MS;
    const cutoffMs = Date.now() - grace;
    let trashed = 0;

    while (fl.hasNext()) {
      const folder = fl.next();
      const files = folder.getFiles();
      while (files && files.hasNext()) {
        const f = files.next();
        if (!f) continue;
        if (typeof f.isTrashed === "function" && f.isTrashed()) continue;
        if (referencedIds.has(f.getId())) continue;
        const created = typeof f.getDateCreated === "function" ? f.getDateCreated() : null;
        if (!created || created.getTime() >= cutoffMs) continue;
        f.setTrashed(true);
        trashed++;
      }
    }
    if (trashed > 0) Logger.log("cleanupOrphanEmployeePhotos: trashed=" + trashed);
    return { ok: true, trashed };
  } catch(e) {
    try { Logger.log("cleanupOrphanEmployeePhotos: " + e.message); } catch(_) {}
    return { ok: false, err: e.message };
  }
}

function uploadEmployeePhoto(fileName, base64Data, mimeType, callerLogin) {
  try {
    const caller = getUser(callerLogin);
    if (!caller || !caller.active || !hasHrAccess(caller)) {
      return { ok: false, err: "Недостатньо прав" };
    }

    const mime = String(mimeType || "").toLowerCase().trim();
    if (EMP_PHOTO_MIMES.indexOf(mime) === -1) {
      return { ok: false, err: "Дозволені лише зображення JPEG, PNG або WebP" };
    }

    if (typeof base64Data !== "string" || !base64Data.trim()) {
      return { ok: false, err: "Порожній файл зображення" };
    }
    const b64 = base64Data.trim();
    if (b64.length > Math.ceil(EMP_PHOTO_MAX_BYTES * 4 / 3) + 16) {
      return { ok: false, err: "Файл занадто великий (макс. 2 МБ)" };
    }

    let bytes;
    try {
      bytes = Utilities.base64Decode(b64);
    } catch(_) {
      return { ok: false, err: "Некоректні дані зображення" };
    }
    if (!bytes || bytes.length === 0) {
      return { ok: false, err: "Порожній файл зображення" };
    }
    if (bytes.length > EMP_PHOTO_MAX_BYTES) {
      return { ok: false, err: "Файл занадто великий (макс. 2 МБ)" };
    }

    const rawName = String(fileName || "").trim();
    const cleaned = rawName.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^[._-]+/, "").substring(0, 80);
    const safeName = cleaned || "emp_photo.jpg";

    const folderLock = LockService.getScriptLock();
    let folderLocked = false;
    let folder;
    try {
      try { folderLock.waitLock(30000); folderLocked = true; } catch(_) {
        return { ok: false, err: "Система зайнята, спробуйте ще раз" };
      }
      const fl = DriveApp.getFoldersByName(EMP_PHOTO_FOLDER);
      folder = fl.hasNext() ? fl.next() : DriveApp.createFolder(EMP_PHOTO_FOLDER);
      folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } finally {
      if (folderLocked) { try { folderLock.releaseLock(); } catch(_) {} }
    }

    const blob = Utilities.newBlob(bytes, mime, safeName);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const fileId = file.getId();
    const url = "https://drive.google.com/thumbnail?id=" + fileId + "&sz=w400";

    audit(caller.login, "EMP_PHOTO_UPLOAD", fileId, safeName);
    return { ok: true, url, fileId };
  } catch(e) {
    Logger.log("uploadEmployeePhoto: " + e.message);
    return { ok: false, err: e.message };
  }
}

// Одноразова стартова міграція: активні користувачі Users → картки Employees.
// Ідемпотентна: повторний запуск не створює дублікатів за ПІБ або email.
function seedEmployeesFromUsers() {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    try { lock.waitLock(30000); locked = true; } catch(_) {
      return { ok: false, err: "Система зайнята, спробуйте ще раз" };
    }

    const userRows = sh("Users").getDataRange().getValues();
    const sheet = _empSheet(true);
    const rows = sheet.getDataRange().getValues();

    const existingIds = new Set();
    const names = new Set();
    const emails = new Set();
    for (let i = 0; i < rows.length; i++) {
      const rid = _empRead(rows[i][0]);
      if (!rid || rid === "id") continue;
      existingIds.add(rid);
      const n = _empRead(rows[i][1]).toLowerCase();
      const em = _empRead(rows[i][5]).toLowerCase();
      if (n) names.add(n);
      if (em) emails.add(em);
    }

    let created = 0;
    let skipped = 0;
    for (let i = 1; i < userRows.length; i++) {
      const r = userRows[i];
      if (_isSkipUserRow(r)) continue;
      if (!_isUserActive(r[8])) { skipped++; continue; }

      const name = String(r[1] || "").trim();
      if (!name) { skipped++; continue; }

      const login = String(r[0] || "").toLowerCase().trim();
      const dept  = String(r[2] || "").trim();
      const email = String(r[7] || "").trim() || (login.indexOf("@") !== -1 ? login : "");

      const normName = name.toLowerCase();
      const normEmail = email.toLowerCase();
      if (names.has(normName) || (normEmail && emails.has(normEmail))) { skipped++; continue; }

      const now = nowStr();
      sheet.appendRow([
        _empUidUnique(existingIds), _empText(name), _empText(dept), "", "", _empText(email), "", "",
        "", "", "", "", "", now, now, "seed"
      ]);
      names.add(normName);
      if (normEmail) emails.add(normEmail);
      created++;
    }

    const flushErr = _flushCommitted();
    if (flushErr) return flushErr;

    Logger.log("seedEmployeesFromUsers: created=" + created + ", skipped=" + skipped);
    return { ok: true, created, skipped };
  } catch(e) {
    if (locked) {
      try {
        SpreadsheetApp.flush();
      } catch(flushErr) {
        return {
          ok: false,
          uncertain: true,
          err: "Помилка міграції (" + e.message + "); не вдалося підтвердити flush (" + flushErr.message + ") — перевірте аркуш Employees перед повтором."
        };
      }
    }
    return { ok: false, err: e.message };
  }
  finally {
    if (locked) {
      _invalidateEmployeesCache();
      try { lock.releaseLock(); } catch(_) {}
    }
  }
}

// ─── ІНІЦІАЛІЗАЦІЯ ───────────────────────────────
function initSheets() {
  // Users — додано поле email (col 8), status (col 9) та hrAccess (col 10)
  const usersSheet = getOrCreate("Users", ["login","name","dept","role","password","tgId","note","email","status","hrAccess"]);
  // Наявний 9-колонковий аркуш: дописуємо лише заголовок J, дані не чіпаємо.
  // Помилку/конфлікт не ковтаємо — повідомляємо, щоб оператор міг виправити й повторити.
  let usersHeaderOk = true;
  try {
    _ensureHeaderCell(usersSheet, 10, "hrAccess");
  } catch (e) {
    usersHeaderOk = false;
    Logger.log("❌ Заголовок Users!J «hrAccess» не встановлено: " + e.message +
      " — усуньте причину (захист/формула) та повторіть initSheets()");
  }
  getOrCreate("Tasks",        ["id","title","desc","type","status","dept","executors","coExec","author","deadline","startedAt","closedAt","meetLink","priority","revComment","waitReason"]);
  getOrCreate("Comments",     ["id","taskId","author","authorName","text","createdAt"]);
  getOrCreate("WorkloadLog",  ["login","date","startTime","endTime","status","note","updatedAt"]);
  getOrCreate("InfoRecords",  ["id","dept","heading","category","content","author","createdAt","updatedAt"]);
  getOrCreate("InfoFiles",    ["id","infoId","fileName","fileUrl","uploadedBy","uploadedAt"]);
  getOrCreate("Settings",     ["key","value"]);
  getOrCreate("TgCodes",      ["code","login","createdAt","expiresAt"]);
  getOrCreate("AuditLog",     ["timestamp","actor","action","targetId","detail"]);
  getOrCreate("TaskHistory",  ["id","taskId","timestamp","actor","actorName","eventType","field","oldValue","newValue","summary"]);
  getOrCreate("TaskFiles",    TASK_FILES_HEADERS.slice());
  // Довідник співробітників (Фаза 2) — ініціалізація та перевірка схеми через єдиний локований шлях.
  _empSheet(false);
  // Оголошення
  getOrCreate("Announcements",["id","title","body","category","author","createdAt","pinned"]);
  Logger.log(usersHeaderOk
    ? "✅ Всі листи ініціалізовано (v5)"
    : "⚠️ Листи ініціалізовано (v5), але заголовок Users!J «hrAccess» відсутній — див. повідомлення вище та повторіть initSheets()");
}

function setupTriggers() {
  // Видаляємо старі тригери
  ScriptApp.getProjectTriggers().forEach(t => {
    if (["morningDigest","deadlineReminders","weeklyBackup"].includes(t.getHandlerFunction()))
      ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("morningDigest")
    .timeBased().atHour(9).everyDays(1).inTimezone("Europe/Kyiv").create();
  ScriptApp.newTrigger("deadlineReminders")
    .timeBased().atHour(9).everyDays(1).inTimezone("Europe/Kyiv").create();
  ScriptApp.newTrigger("weeklyBackup")
    .timeBased().atHour(3).onWeekDay(ScriptApp.WeekDay.MONDAY).inTimezone("Europe/Kyiv").create();
  Logger.log("✅ Тригери встановлено");
}

// ─── ТЕСТ TELEGRAM ───────────────────────────────
// Запустіть вручну для перевірки: testTelegram()
function testTelegram() {
  const token = cfg("TG_TOKEN");
  Logger.log("TG_TOKEN: " + (token ? "є (" + token.substring(0,10) + "...)" : "ВІДСУТНІЙ"));

  if (!token) {
    Logger.log("❌ Додайте TG_TOKEN в лист Settings (колонка A = 'TG_TOKEN', B = ваш токен)");
    return;
  }

  // Перевірка бота
  const meResult = JSON.parse(
    UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/getMe", {muteHttpExceptions:true})
      .getContentText()
  );
  Logger.log("getMe: " + JSON.stringify(meResult));

  if (!meResult.ok) {
    Logger.log("❌ Токен невірний: " + (meResult.description || "помилка"));
    return;
  }

  Logger.log("✅ Бот: @" + meResult.result.username + " (" + meResult.result.first_name + ")");

  // Webhook
  const webhookInfo = JSON.parse(
    UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo", {muteHttpExceptions:true})
      .getContentText()
  );
  Logger.log("Webhook: " + JSON.stringify(webhookInfo.result));
}
