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
  finally { _cooSyncFlush(); }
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
    case "getInfoFiles":       return _ok(getInfoFiles(p.infoId, p.caller));
    case "deleteInfoFile":     return _ok(deleteInfoFile(p.fileId, p.caller));
    case "saveKbSectionAccess": return _ok(saveKbSectionAccess(p.section, p.access, p.caller));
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
    case "getHrmBootstrap":         return _ok(getHrmBootstrap(p.facVer, p.caller));
    case "getHrmRequest":           return _ok(getHrmRequest(p.id, p.caller));
    case "getHrmVacancy":           return _ok(getHrmVacancy(p.id, p.caller));
    case "getHrmCandidate":         return _ok(getHrmCandidate(p.id, p.caller));
    case "getHrmOnboarding":        return _ok(getHrmOnboarding(p.id, p.caller));
    case "searchHrm":               return _ok(searchHrm(p.query, p.caller));
    case "saveHrRequest":           return _ok(saveHrRequest(p.data, p.caller));
    case "reviewHrRequest":         return _ok(reviewHrRequest(p.id, p.action, p.payload||{}, p.caller));
    case "updateHrVacancy":         return _ok(updateHrVacancy(p.id, p.data, p.caller));
    case "saveHrmFunnelTemplate":   return _ok(saveHrmFunnelTemplate(p.type, p.stages === undefined ? null : p.stages, p.caller));
    case "checkCandidateDuplicate": return _ok(checkCandidateDuplicate(p.phone||"", p.email||"", p.caller));
    case "saveHrCandidate":         return _ok(saveHrCandidate(p.data, p.caller));
    case "attachCandidateToVacancy":return _ok(attachCandidateToVacancy(p.candidateId, p.vacancyId, p.caller));
    case "moveCandidateStage":      return _ok(moveCandidateStage(p.appId, p.toStage, p.extraData||{}, p.caller));
    case "saveInterviewFeedback":   return _ok(saveInterviewFeedback(p.appId, p.feedback, p.caller));
    case "addCandidateNote":        return _ok(addCandidateNote(p.candidateId, p.data, p.caller));
    case "deleteCandidateNote":     return _ok(deleteCandidateNote(p.noteId, p.caller));
    case "closeCandidateSelection": return _ok(closeCandidateSelection(p.appId, p.closeReason, p.closeComment||"", p.caller));
    case "uploadHrResume":          return _ok(uploadHrResume(p.candidateId, p.fileName, p.base64, p.mimeType, p.caller));
    case "uploadHrCandidateFile":   return _ok(uploadHrCandidateFile(p.candidateId, p.fileName, p.base64, p.mimeType, p.kind, p.applicationId || "", p.caller));
    case "deleteHrCandidateFile":   return _ok(deleteHrCandidateFile(p.fileId, p.caller));
    case "confirmCandidateStart":   return _ok(confirmCandidateStart(p.id, p.actualDate||"", p.createEmployee === true, p.caller));
    case "cancelPreboarding":       return _ok(cancelPreboarding(p.onboardingId || p.id, p.reason, p.caller));
    case "updateHrOnboarding":      return _ok(updateHrOnboarding(p.id, p.data, p.caller));
    case "saveOnboardingTask":      return _ok(saveOnboardingTask(p.data, p.caller));
    case "toggleOnboardingTask":    return _ok(toggleOnboardingTask(p.taskId, p.done === true, p.caller));
    case "completeOnboarding":      return _ok(completeOnboarding(p.id, p.result||"", p.force === true, p.caller));
    case "saveChecklistTemplate":   return _ok(saveChecklistTemplate(p.data, p.caller));
    case "deleteChecklistTemplate": return _ok(deleteChecklistTemplate(p.id, p.caller));
    case "getHrDashboard":          return _ok(getHrDashboard(p.filters||{}, p.caller));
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

// hrm — сповіщення модуля HRM (заявки, рекрутинг, фідбек, офери, адаптація).
const NOTIF_KEYS = ["newTask", "comments", "status", "deadline", "executors", "reminders", "hrm"];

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
    // Ключі, яких клієнт не надіслав (напр. старий UI без «hrm»), зберігають поточне значення.
    const current = getNotifPrefs(cl);
    const clean = {};
    NOTIF_KEYS.forEach(k => {
      clean[k] = prefs && prefs[k] !== undefined ? Boolean(prefs[k]) : current[k];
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

// Default time of a task deadline given as a date only (Europe/Kyiv, the script TZ)
const DEFAULT_DEADLINE_TIME = "18:00";

// "25.12.2026 18:00"; old tasks without a time show the date only
function _fmtDeadlineUA(dlIso, time) {
  return _fmtDateUA(dlIso) + (dlIso && time ? " " + time : "");
}

// Deadline of a Tasks sheet row as "25.12.2026 18:00"
function _rowDeadlineUA(r) {
  const dlIso = _cellIso(r[9], true);
  return _fmtDeadlineUA(dlIso, dlIso ? _cooCleanTime(r[COO_COL_TIME - 1]) : "");
}

// A deadline with a time is over after that minute; one without a time after its day
function _isDeadlinePast(dlIso, time, nowIso) {
  if (!dlIso) return false;
  const now = nowIso || Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm");
  return time ? (dlIso + " " + time) < now : dlIso < now.substring(0, 10);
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
  _cooSyncNote(action, target, actor);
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

// Прапорець ролі «Рекрутер» з 11-ї колонки Users (K). Формат значення — як у hrAccess.
// Сам прапорець нічого не каже про HR-права: для розмежування в HRM
// використовуйте isHrmAdminOrHr() / isHrmRecruiter().
function hasRecruiterAccess(u) {
  return Boolean(u && u.active && u.recruiterAccess === true);
}

// HRM: повний доступ (усі заявки, вакансії, кандидати, адаптація, шаблони, довідники).
// Адмін або hrAccess; перекриває обмеження рекрутера.
function isHrmAdminOrHr(u) {
  return hasHrAccess(u);
}

// HRM: «чистий» рекрутер — бачить лише призначені йому заявки/вакансії та їхніх кандидатів.
// Якщо в користувача є ще й HR-доступ, він вважається HR (isHrmAdminOrHr), а не рекрутером.
function isHrmRecruiter(u) {
  return hasRecruiterAccess(u) && !isHrmAdminOrHr(u);
}

let _usersCache = null;
function _invalidateUsersCache() { _usersCache = null; }
function _getUsersMap(fresh) {
  if (_usersCache && !fresh) return _usersCache;
  const map = new Map();
  // State of the permanent ID column, collected on the same read: see _userIdsProblem
  const schema = { header: "", loginRows: {}, idRows: {}, missing: 0, loaded: false };
  map.schema = schema;
  try {
    const rows = sh("Users").getDataRange().getValues();
    schema.header = rows.length ? String(rows[0][USERS_COL_ID - 1] === undefined ? "" : rows[0][USERS_COL_ID - 1]).trim() : "";
    for (let i = 1; i < rows.length; i++) {
      if (_isSkipUserRow(rows[i])) continue;
      const ul = String(rows[i][0]).toLowerCase().trim();
      if (!ul) continue;
      const rowId = _cleanUserId(rows[i][USERS_COL_ID - 1]);
      (schema.loginRows[ul] = schema.loginRows[ul] || []).push(i + 1);
      if (rowId) (schema.idRows[rowId] = schema.idRows[rowId] || []).push(i + 1);
      else schema.missing++;
      if (map.has(ul)) continue;
      map.set(ul, {
        login:    ul,
        name:     String(rows[i][1]||"").trim(),
        dept:     String(rows[i][2]||"").trim(),
        role:     String(rows[i][3]||"").trim(),
        tgId:     _normTgId(rows[i][5]),
        email:    String(rows[i][7]||""),   // окреме поле email (col 8)
        active:   _isUserActive(rows[i][8]),
        hrAccess: _isHrFlag(rows[i][9]),
        recruiterAccess: _isHrFlag(rows[i][10]),
        id:       rowId,
        row:      i + 1
      });
    }
    schema.loaded = true;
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

// ─── ПОСТІЙНІ ID КОРИСТУВАЧІВ ────────────────────
// Users!L "id" is an immutable user ID: it does not depend on the login, name,
// role or department. RamPuls itself still links tasks by login; the ID exists
// for integrations (COO Assistant Bot), which must survive a login change.
const USERS_COL_ID          = 12;
const USERS_ID_HEADER       = "id";
const USER_IDS_FAIL_CACHE   = "user_ids_fail_v1";

function _newUserId() { return Utilities.getUuid().toLowerCase(); }

function _cleanUserId(val) {
  return String(val === null || val === undefined ? "" : val).trim().replace(/^'+/, "").toLowerCase();
}

// What keeps the integration from trusting the user IDs, or "" when nothing does.
// fixable: migrateUserIds() can repair it (no header yet, users without an ID).
function _userIdsProblem(map) {
  const s = map && map.schema;
  if (!s || !s.loaded) return { err: "Аркуш Users не прочитано", fixable: false };
  const conflicts = [];
  if (s.header && s.header !== USERS_ID_HEADER) {
    conflicts.push("колонка L аркуша Users має заголовок «" + s.header + "» замість «" + USERS_ID_HEADER + "»");
  }
  Object.keys(s.idRows).forEach(id => {
    if (s.idRows[id].length > 1) conflicts.push("ID " + id + " повторюється в рядках " + s.idRows[id].join(", "));
  });
  Object.keys(s.loginRows).forEach(l => {
    if (s.loginRows[l].length > 1) conflicts.push("логін " + l + " повторюється в рядках " + s.loginRows[l].join(", "));
  });
  if (conflicts.length) return { err: conflicts.join("; "), fixable: false };
  if (!s.header) return { err: "колонка L аркуша Users ще не має заголовка «" + USERS_ID_HEADER + "»", fixable: true };
  if (s.missing) return { err: "користувачів без ID: " + s.missing, fixable: true };
  return null;
}

// Index of the users map by ID. A value of null marks an ID shared by several users.
let _usersByIdCache = null;
function _getUsersById() {
  const map = _getUsersMap();
  if (_usersByIdCache && _usersByIdCache.src === map) return _usersByIdCache.index;
  const index = new Map();
  map.forEach(u => {
    if (u.id) index.set(u.id, index.has(u.id) ? null : u);
  });
  _usersByIdCache = { src: map, index: index };
  return index;
}

// { user } or { code, err }; code is "invalid", "unknown" or "ambiguous".
function _userByIdStrict(id) {
  const key = _cleanUserId(id);
  if (!key) return { code: "invalid", err: "Не вказано ID користувача RamPuls" };
  const index = _getUsersById();
  if (!index.has(key)) return { code: "unknown", err: "Користувача RamPuls з ID " + key + " не знайдено" };
  const u = index.get(key);
  if (!u) return { code: "ambiguous", err: "ID " + key + " мають кілька користувачів RamPuls. Запустіть migrateUserIds() і усуньте дублікати" };
  return { user: u };
}

function _userIdOf(login) {
  const u = getUser(login);
  return u ? u.id : "";
}

// Run from the Apps Script editor once after the code update (and any time later:
// a repeated run keeps every existing ID). Fills only empty IDs, deactivated users
// included, and reports duplicates and conflicts instead of changing them.
function migrateUserIds() {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch(_) {
    const busy = { ok: false, err: "Система зайнята, спробуйте ще раз", total: 0, assigned: 0, kept: 0, skipped: 0, errors: [] };
    Logger.log("migrateUserIds: " + JSON.stringify(busy));
    return busy;
  }
  try {
    const res = _migrateUserIdsLocked();
    Logger.log("migrateUserIds: " + JSON.stringify(res));
    return res;
  } finally {
    try { lock.releaseLock(); } catch(_) {}
  }
}

function _migrateUserIdsLocked() {
  const summary = { ok: true, err: "", total: 0, assigned: 0, kept: 0, skipped: 0, errors: [] };
  const sheet = sh("Users");
  if (!sheet) return Object.assign(summary, { ok: false, err: "Аркуш Users не знайдено" });
  const last = sheet.getLastRow();
  let rows = [];
  try {
    const maxCols = sheet.getMaxColumns();
    if (maxCols < USERS_COL_ID) sheet.insertColumnsAfter(maxCols, USERS_COL_ID - maxCols);
    rows = last < 2 ? [] : sheet.getRange(2, 1, last - 1, USERS_COL_ID).getValues();
    const header = String(sheet.getRange(1, USERS_COL_ID).getValues()[0][0] || "").trim();
    if (!header) {
      // An empty header over filled cells: the column may belong to someone else's data
      const used = [];
      rows.forEach((r, i) => { if (_cleanUserId(r[USERS_COL_ID - 1])) used.push(i + 2); });
      if (used.length) {
        throw new Error("Колонка L аркуша Users без заголовка, але має дані в рядках " +
          used.slice(0, 10).join(", ") + (used.length > 10 ? "..." : "") +
          ". Перевірте, чиї це дані: ID не записано");
      }
    }
    _ensureHeaderCell(sheet, USERS_COL_ID, USERS_ID_HEADER);
  } catch(e) {
    return Object.assign(summary, { ok: false, err: e.message });
  }
  if (!rows.length) return summary;
  const idRows = {}, loginRows = {};
  rows.forEach((r, i) => {
    if (_isSkipUserRow(r)) return;
    const id = _cleanUserId(r[USERS_COL_ID - 1]);
    if (id) (idRows[id] = idRows[id] || []).push(i + 2);
    const l = String(r[0]).toLowerCase().trim();
    (loginRows[l] = loginRows[l] || []).push(i + 2);
  });
  Object.keys(idRows).forEach(id => {
    if (idRows[id].length > 1) summary.errors.push("ID " + id + " повторюється в рядках " + idRows[id].join(", "));
  });
  Object.keys(loginRows).forEach(l => {
    if (loginRows[l].length > 1) summary.errors.push("Логін " + l + " повторюється в рядках " + loginRows[l].join(", "));
  });

  const used = new Set(Object.keys(idRows));
  const fresh = []; // [sheetRow, id]
  rows.forEach((r, i) => {
    if (_isSkipUserRow(r)) {
      if (r.some(v => String(v === null || v === undefined ? "" : v).trim())) summary.skipped++;
      return;
    }
    summary.total++;
    if (_cleanUserId(r[USERS_COL_ID - 1])) { summary.kept++; return; }
    let id = _newUserId();
    while (used.has(id)) id = _newUserId();
    used.add(id);
    fresh.push([i + 2, id]);
  });

  // Only the empty cells are written, in runs of neighbouring rows: other IDs stay untouched.
  let k = 0;
  while (k < fresh.length) {
    let end = k;
    while (end + 1 < fresh.length && fresh[end + 1][0] === fresh[end][0] + 1) end++;
    const block = fresh.slice(k, end + 1);
    try {
      sheet.getRange(block[0][0], USERS_COL_ID, block.length, 1)
        .setNumberFormat("@")
        .setValues(block.map(x => [x[1]]));
      summary.assigned += block.length;
    } catch(e) {
      summary.errors.push("Рядки " + block[0][0] + "-" + block[block.length - 1][0] + ": " + e.message);
    }
    k = end + 1;
  }
  if (fresh.length) {
    SpreadsheetApp.flush();
    _invalidateUsersCache();
  }
  try { CacheService.getScriptCache().remove(USER_IDS_FAIL_CACHE); } catch(_) {}
  summary.ok = summary.errors.length === 0;
  if (!summary.ok) summary.err = "Є конфлікти, див. errors";
  return summary;
}

// Idempotent schema check for the integration. After the migration it costs nothing:
// it only looks at the users that are already read. Returns ok when every user has an ID.
// Idempotent schema check for the integration: header of column L, an ID for every
// user, no repeated ID or login. After the migration it costs nothing more than the
// users read it shares. Fixable gaps are migrated once per 5 minutes at most.
function _ensureUserIds() {
  let problem = _userIdsProblem(_getUsersMap());
  if (!problem) return { ok: true };
  const advice = ". Виправте аркуш Users і запустіть migrateUserIds() у редакторі Apps Script";
  if (!problem.fixable) return { ok: false, err: "Схема ID користувачів RamPuls: " + problem.err + advice };
  let cache = null;
  try { cache = CacheService.getScriptCache(); } catch(_) {}
  const failed = cache ? cache.get(USER_IDS_FAIL_CACHE) : null;
  if (failed) return { ok: false, err: "Схема ID користувачів RamPuls: " + failed + advice };
  const res = migrateUserIds();
  _invalidateUsersCache();
  problem = _userIdsProblem(_getUsersMap());
  if (!problem) return { ok: true, migrated: res };
  const reason = res.err && !res.ok ? res.err + "; " + problem.err : problem.err;
  if (cache) { try { cache.put(USER_IDS_FAIL_CACHE, String(reason).slice(0, 500), 300); } catch(_) {} }
  return { ok: false, err: "Схема ID користувачів RamPuls: " + reason + advice, migrated: res };
}

// True when column L is the ID column, so a new row may get its ID there.
function _userIdColumnReady(sheet) {
  try {
    return sheet.getMaxColumns() >= USERS_COL_ID &&
      String(sheet.getRange(1, USERS_COL_ID).getValues()[0][0] || "").trim() === USERS_ID_HEADER;
  } catch(_) {
    return false;
  }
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
          recruiterAccess: _isHrFlag(rows[i][10]),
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
    deadlineTime: _cellIso(r[9], true) ? _cooCleanTime(r[COO_COL_TIME - 1]) : "",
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
      const uRec = _isHrFlag(userRows[i][10]);
      uMap[ul] = { name: uName, dept: uDept, role: uRole, active: uActive };
      userList.push({ login: ul, name: uName, dept: uDept, role: uRole, active: uActive, hrAccess: uHr, recruiterAccess: uRec });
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
    return { ok: true, tasks, users: userList, meTg: Boolean(caller.tgId), meHrAccess: hasHrAccess(caller), meRecruiterAccess: hasRecruiterAccess(caller), meHasOnboarding: _hrmHasOnboarding(myLogin), meHasSelection: _hrmHasSelection(myLogin), notifPrefs: getNotifPrefs(myLogin), archiveDeferred: true };
  } catch(e) {
    Logger.log("getAppData error: " + e.message);
    return { ok: false, err: e.message };
  }
}

// Lightweight check for the HRM menu: does the user take part in an active onboarding
// (manager / mentor / newcomer) or have an open onboarding task? Never creates HRM sheets.
function _hrmHasOnboarding(login) {
  try {
    const me = String(login || "").toLowerCase().trim();
    if (!me) return false;
    const os = sh("HR_Onboarding"), ts = sh("HR_OnboardingTasks");
    if (!os || !ts) return false;
    const oh = HRM_SHEETS.HR_Onboarding, th = HRM_SHEETS.HR_OnboardingTasks;
    const oSt = oh.indexOf("status"), oId = oh.indexOf("id");
    const oWho = ["managerLogin", "mentorLogin", "employeeLogin"].map(h => oh.indexOf(h));
    const oEmp = oh.indexOf("employeeLogin");
    const oVals = os.getDataRange().getValues();
    const active = {};
    for (let i = 1; i < oVals.length; i++) {
      const r = oVals[i], st = String(r[oSt]);
      if (!r[oId] || st === "Скасовано") continue;
      if (HRM_ACTIVE_ONB.indexOf(st) !== -1) {
        active[String(r[oId])] = true;
        if (oWho.some(j => String(r[j] || "").toLowerCase().trim() === me)) return true;
      } else if (st === "Завершено" && String(r[oEmp] || "").toLowerCase().trim() === me) {
        return true;
      }
    }
    const tOnb = th.indexOf("onboardingId"), tWho = th.indexOf("assigneeLogin"), tSt = th.indexOf("status");
    const tVals = ts.getDataRange().getValues();
    for (let i = 1; i < tVals.length; i++) {
      const r = tVals[i];
      if (String(r[tWho] || "").toLowerCase().trim() === me && String(r[tSt]) !== "Скасовано" && active[String(r[tOnb])]) return true;
    }
    return false;
  } catch(_) { return false; }
}

// Lightweight check for the HRM menu: is the user a customer or interviewer of an active
// vacancy, or an interviewer of a candidate still in selection? Never creates HRM sheets.
function _hrmHasSelection(login) {
  try {
    const me = String(login || "").toLowerCase().trim();
    if (!me) return false;
    const vs = sh("HR_Vacancies"), as = sh("HR_CandidateVacancies");
    if (!vs || !as) return false;
    const vh = HRM_SHEETS.HR_Vacancies, ah = HRM_SHEETS.HR_CandidateVacancies;
    const vId = vh.indexOf("id"), vSt = vh.indexOf("status"), vCust = vh.indexOf("customerLogin"), vInt = vh.indexOf("interviewers");
    const vVals = vs.getDataRange().getValues();
    const active = {};
    for (let i = 1; i < vVals.length; i++) {
      const r = vVals[i];
      if (!r[vId] || ["Відкрита", "На паузі"].indexOf(String(r[vSt])) === -1) continue;
      active[String(r[vId])] = true;
      if (_hrmLogin(r[vCust]) === me || _hrmLogins(r[vInt]).indexOf(me) !== -1) return true;
    }
    const aVac = ah.indexOf("vacancyId"), aSel = ah.indexOf("selectionStatus"), aInt = ah.indexOf("interviewers");
    const aVals = as.getDataRange().getValues();
    for (let i = 1; i < aVals.length; i++) {
      const r = aVals[i];
      if (String(r[aSel]) !== "В роботі" || !active[String(r[aVac])]) continue;
      if (_hrmLogins(r[aInt]).indexOf(me) !== -1) return true;
    }
    return false;
  } catch(_) { return false; }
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
function createTask(data, authorLogin, coo) {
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
    const isMeeting   = String(data.type||"").toLowerCase() === "нарада";
    // An explicit time wins over a time inside the date; a meeting keeps its 10:00 default
    const givenTime   = _cooCleanTime(coo && coo.deadlineTime !== undefined ? coo.deadlineTime : data.deadlineTime)
      || _cooCleanTime(deadlineRaw.split(" ")[1]);
    const deadlineTime = deadlineIso ? (givenTime || (isMeeting ? "10:00" : DEFAULT_DEADLINE_TIME)) : "";
    let meetLink      = "";

    if (isMeeting && deadlineIso) {
      try {
        const cal    = CalendarApp.getDefaultCalendar();
        const hm     = deadlineTime;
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
    if (coo || deadlineTime) _cooEnsureTaskColumns(tasksSheet);
    // Leading apostrophe keeps "15:00" and the request ID as plain text
    const timeCell = deadlineTime ? "'" + deadlineTime : "";
    const cooCells = coo ? [timeCell, "'" + coo.requestId] : (deadlineTime ? [timeCell] : []);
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
      "", // waitReason
      ...cooCells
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
      "\nДедлайн: " + _fmtDeadlineUA(deadlineIso, deadlineTime) +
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
      deadlineTime: deadlineTime,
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
      // The time goes away with the deadline; a new date without a time gets the default.
      // An old task without a time keeps the end-of-day meaning while its date stays.
      const oldTime    = oldDlIso ? _cooCleanTime(rows[i][COO_COL_TIME - 1]) : "";
      let newTime      = data.deadlineTime !== undefined ? _cooCleanTime(data.deadlineTime) : oldTime;
      if (!newDlIso) newTime = "";
      else if (!newTime && newDlIso !== oldDlIso) newTime = DEFAULT_DEADLINE_TIME;
      const dlChanged  = newDlIso !== oldDlIso || newTime !== oldTime;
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
      if (newTime !== oldTime || (!newTime && rows[i][COO_COL_TIME - 1])) {
        _cooEnsureTaskColumns(sheet);
        sheet.getRange(i+1, COO_COL_TIME).setNumberFormat("@").setValue(newTime);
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
      updatedRow[COO_COL_TIME - 1] = newTime;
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
      const oldDlText = _fmtDeadlineUA(oldDlIso, oldTime);
      const newDlText = _fmtDeadlineUA(newDlIso, newTime);
      if (newDlIso !== oldDlIso)
        logTaskHistory(taskId, callerLogin, "EDIT", "deadline", oldDlIso, newDlIso, "Дедлайн: " + oldDlText + " → " + newDlText);
      else if (newTime !== oldTime)
        logTaskHistory(taskId, callerLogin, "EDIT", "deadlineTime", oldTime, newTime,
          "Час дедлайну: " + (oldTime || "—") + " → " + (newTime || "—"));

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

      if (dlChanged && participants.length) {
        _notifyMany(participants,
          "📅 Змінено дедлайн: " + newTitle,
          "Було: " + oldDlText + "\nСтало: " + newDlText + "\nХто змінив: " + caller.name,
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
          "Хто призначив: " + caller.name + "\nДедлайн: " + _fmtDeadlineUA(newDlIso, newTime) + "\nПріоритет: " + newPrio,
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
    const nowKyiv    = Utilities.formatDate(now, TZ, "yyyy-MM-dd HH:mm");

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
      const dlTime     = dlIso ? _cooCleanTime(r[COO_COL_TIME - 1]) : "";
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

      const isOv = _isDeadlinePast(dlIso, dlTime, nowKyiv) && !["Виконано","Скасовано","Очікує"].includes(status);

      total++;
      if (status === "Виконано")         done++;
      if (status === "В роботі")         inWork++;
      if (status === "На доопрацювання") revision++;
      if (status === "Очікує")           waiting++;
      if (isOv)                          overdue++;
      if (status === "Виконано" && dlIso && closedDay &&
          (dlTime ? closedIso <= dlIso + " " + dlTime : closedDay <= dlIso)) onTime++;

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
        deadline:    dlIso      ? _fmtDeadlineUA(dlIso, dlTime) : "—",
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
// Колонки 9–13 (status, tags, ownerLogin, visibilityRoles, editRoles) додано для HRM.
// Старі записи без цих полів вважаються опублікованими, видимими всім і редагованими ROLE_MGR.
const INFO_HEADERS = ["id","dept","heading","category","content","author","createdAt","updatedAt",
  "status","tags","ownerLogin","visibilityRoles","editRoles"];

// Токени доступу користувача: роль + HR / Рекрутер за прапорцями.
function _kbTokens(u) {
  const t = [u.role];
  if (hasHrAccess(u)) t.push("HR");
  if (hasRecruiterAccess(u)) t.push("Рекрутер");
  return t;
}

// Valid access tokens for KB settings (roles + HR flags). Mirrors KB_ROLE_TOKENS in index.html.
const KB_ACCESS_TOKENS = ["Адмін", "Дирекція", "Керівник", "Співробітник", "HR", "Рекрутер"];
const KB_SECTION_ACCESS_KEY = "KB_SECTION_ACCESS";

// HR section name for a category ("" for regular dept categories). Leading emoji/punctuation is ignored.
function _kbSectionName(category) {
  const c = String(category || "").replace(/^[^\p{L}]+/u, "").trim();
  return HRM_KB_SECTIONS.indexOf(c) !== -1 ? c : "";
}

function _kbIsHrSection(category) {
  return !!_kbSectionName(category);
}

function _kbCleanTokens(v) {
  const out = [];
  _kbList(v).forEach(x => { if (KB_ACCESS_TOKENS.indexOf(x) !== -1 && out.indexOf(x) === -1) out.push(x); });
  return out;
}

// Section-level access: { [section]: { viewRoles, editRoles } } from Settings[KB_SECTION_ACCESS].
// Empty lists mean defaults: view = everyone, edit/create = HR (admin always).
function _kbSectionAccess() {
  const res = {};
  HRM_KB_SECTIONS.forEach(s => { res[s] = { viewRoles: [], editRoles: [] }; });
  const raw = _hrmJson(cfg(KB_SECTION_ACCESS_KEY), null);
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    HRM_KB_SECTIONS.forEach(s => {
      const v = raw[s];
      if (!v || typeof v !== "object") return;
      res[s] = { viewRoles: _kbCleanTokens(v.viewRoles), editRoles: _kbCleanTokens(v.editRoles) };
    });
  }
  return res;
}

function _kbSecOf(rec, acc) {
  const name = _kbSectionName(rec && rec.category);
  if (!name) return null;
  return (acc || _kbSectionAccess())[name] || { viewRoles: [], editRoles: [] };
}

function _kbCanManageSections(u) {
  return !!u && (u.role === "Адмін" || hasHrAccess(u));
}

function _kbSectionList(u, acc) {
  const tokens = _kbTokens(u);
  return HRM_KB_SECTIONS.map(name => {
    const a = acc[name];
    return {
      name,
      viewRoles: a.viewRoles.slice(),
      editRoles: a.editRoles.slice(),
      canCreate: _kbCanCreate(name, u, acc),
      canView: u.role === "Адмін" || !a.viewRoles.length || a.viewRoles.some(r => tokens.indexOf(r) !== -1)
    };
  });
}

// Section access is managed by admin and HR. Lists are validated against KB_ACCESS_TOKENS.
function saveKbSectionAccess(section, access, callerLogin) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const u = _kbActiveUser(callerLogin);
    if (!_kbCanManageSections(u)) throw new Error("Недостатньо прав: " + u.role);
    const name = _kbSectionName(section);
    if (!name) throw new Error("Невідомий розділ");
    const a = access || {};
    try { lock.waitLock(10000); locked = true; } catch(_) { throw new Error("Система зайнята, спробуйте ще раз"); }
    const all = _kbSectionAccess();
    const before = all[name];
    const next = {
      viewRoles: a.viewRoles !== undefined ? _kbCleanTokens(a.viewRoles) : before.viewRoles,
      editRoles: a.editRoles !== undefined ? _kbCleanTokens(a.editRoles) : before.editRoles
    };
    all[name] = next;
    const stored = {};
    Object.keys(all).forEach(k => { if (all[k].viewRoles.length || all[k].editRoles.length) stored[k] = all[k]; });
    const sheet = getOrCreate("Settings", ["key", "value"]);
    const rows = sheet.getDataRange().getValues();
    let row = -1;
    for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).trim() === KB_SECTION_ACCESS_KEY) { row = i + 1; break; }
    if (row > 0) sheet.getRange(row, 2).setValue(JSON.stringify(stored));
    else sheet.appendRow([KB_SECTION_ACCESS_KEY, JSON.stringify(stored)]);
    _invalidateCfgCache();
    _hrmAudit(u.login, "KbSection", name, "access", "viewRoles/editRoles",
      JSON.stringify(before), JSON.stringify(next), "");
    return { ok: true, section: name, viewRoles: next.viewRoles, editRoles: next.editRoles };
  } catch(e) {
    return { ok: false, err: e.message };
  } finally {
    if (locked) { try { lock.releaseLock(); } catch(_) {} }
  }
}

function _kbList(v) {
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean);
  const parsed = _hrmJson(v, null);
  if (Array.isArray(parsed)) return parsed.map(x => String(x).trim()).filter(Boolean);
  return String(v || "").split(/[,;]+/).map(x => x.trim()).filter(Boolean);
}

// Access order: admin and owner always edit; then the article's own lists; then the section's lists
// (HR sections only); then defaults. acc = _kbSectionAccess(), passed in by loops to read Settings once.
function _kbCanEdit(rec, u, acc) {
  if (u.role === "Адмін") return true;
  if (rec.ownerLogin && rec.ownerLogin === u.login) return true;
  const tokens = _kbTokens(u);
  if (rec.editRoles.length) return rec.editRoles.some(r => tokens.indexOf(r) !== -1);
  const sec = _kbSecOf(rec, acc);
  if (sec) {
    if (sec.editRoles.length) return sec.editRoles.some(r => tokens.indexOf(r) !== -1);
    // HR sections default to HR only: a manager of any dept must not see or edit HR drafts.
    return hasHrAccess(u);
  }
  return ROLE_MGR.indexOf(u.role) !== -1;
}

// Who may create a new article in this category (admin: any; HR sections: section editRoles or HR;
// others: managers).
function _kbCanCreate(category, u, acc) {
  if (u.role === "Адмін") return true;
  const sec = _kbSecOf({ category }, acc);
  if (!sec) return ROLE_MGR.indexOf(u.role) !== -1;
  if (sec.editRoles.length) return sec.editRoles.some(r => _kbTokens(u).indexOf(r) !== -1);
  return hasHrAccess(u);
}

function _kbCanView(rec, u, acc) {
  if (_kbCanEdit(rec, u, acc)) return true;
  if (rec.status !== "Опубліковано") return false;
  let roles = rec.visibilityRoles;
  if (!roles.length) {
    const sec = _kbSecOf(rec, acc);
    roles = sec ? sec.viewRoles : [];
  }
  if (!roles.length) return true;
  const tokens = _kbTokens(u);
  return roles.some(r => tokens.indexOf(r) !== -1);
}

function _kbRow(r) {
  const status = String(r[8] || "").trim();
  return {
    id: r[0], dept: r[1], heading: r[2], category: r[3], content: r[4], author: r[5], createdAt: r[6], updatedAt: r[7],
    status: HRM_KB_STATUSES.indexOf(status) !== -1 ? status : "Опубліковано",
    tags: _kbList(r[9]),
    ownerLogin: String(r[10] || "").toLowerCase().trim(),
    visibilityRoles: _kbList(r[11]),
    editRoles: _kbList(r[12])
  };
}

function _kbSheet(forWrite) {
  const s = getOrCreate("InfoRecords", INFO_HEADERS.slice());
  if (forWrite) {
    for (let c = 9; c <= INFO_HEADERS.length; c++) _ensureHeaderCell(s, c, INFO_HEADERS[c - 1]);
  }
  return s;
}

function getInfoRecords(dept, callerLogin) {
  try {
    const u = getUser(callerLogin);
    if (!u || !u.active) return { ok: false, err: u ? "Акаунт деактивовано" : "Не авторизовано" };
    const rows = _kbSheet(false).getDataRange().getValues();
    const acc = _kbSectionAccess();
    const result = [];
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      if (dept && rows[i][1] !== dept) continue;
      const rec = _kbRow(rows[i]);
      if (!_kbCanView(rec, u, acc)) continue;
      result.push({
        id:        rec.id,
        dept:      rec.dept,
        heading:   rec.heading,
        category:  rec.category,
        content:   rec.content,
        author:    rec.author,
        createdAt: _fmtDateUA(rec.createdAt),
        updatedAt: _fmtDateUA(rec.updatedAt || rec.createdAt),
        status:    rec.status,
        tags:      rec.tags,
        ownerLogin: rec.ownerLogin,
        visibilityRoles: rec.visibilityRoles,
        editRoles: rec.editRoles,
        isHrSection: _kbIsHrSection(rec.category),
        canEdit:   _kbCanEdit(rec, u, acc)
      });
    }
    return { ok: true, records: result, sections: _kbSectionList(u, acc), canManageSections: _kbCanManageSections(u) };
  } catch(e) { return { ok: false, records: [] }; }
}

function saveInfoRecord(rec, callerLogin) {
  try {
    const u = getUser(callerLogin);
    if (!u) throw new Error("Не авторизовано");
    if (!u.active) throw new Error("Акаунт деактивовано");
    const r = rec || {};
    const category = r.category || "📋 Загальне";
    const acc = _kbSectionAccess();
    const canCreate = _kbCanCreate(category, u, acc);
    const s   = _kbSheet(true);
    const now = Utilities.formatDate(new Date(), TZ, "dd.MM.yyyy");
    const status = r.status === undefined ? undefined : String(r.status || "").trim();
    if (status !== undefined && HRM_KB_STATUSES.indexOf(status) === -1) throw new Error("Невідомий статус статті");
    const roleList = v => _kbList(v).map(x => _hrmCell(x, 50)).slice(0, 20);

    if (r.id) {
      const rows = s.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (rows[i][0] !== r.id) continue;
        const cur = _kbRow(rows[i]);
        if (!_kbCanEdit(cur, u, acc)) throw new Error("Недостатньо прав: " + u.role);
        if (!_kbCanEdit(Object.assign({}, cur, { category }), u, acc)) throw new Error("Недостатньо прав для цього розділу");
        // Moving to another category needs create rights there (owner rights do not carry over).
        if (String(category) !== String(cur.category) && !canCreate) throw new Error("Недостатньо прав для цього розділу");
        const isOwnerOrAdmin = u.role === "Адмін" || cur.ownerLogin === u.login || (!cur.ownerLogin && ROLE_MGR.indexOf(u.role) !== -1);
        s.getRange(i+1,2,1,12).setValues([[
          r.dept, r.heading,
          category,
          r.content,
          u ? u.name : callerLogin,
          rows[i][6], now,
          status !== undefined ? status : (cur.status),
          r.tags !== undefined ? _hrmCell(_kbList(r.tags).join(", "), 500) : cur.tags.join(", "),
          cur.ownerLogin || u.login,
          (r.visibilityRoles !== undefined && isOwnerOrAdmin) ? JSON.stringify(roleList(r.visibilityRoles)) : (cur.visibilityRoles.length ? JSON.stringify(cur.visibilityRoles) : ""),
          (r.editRoles !== undefined && isOwnerOrAdmin) ? JSON.stringify(roleList(r.editRoles)) : (cur.editRoles.length ? JSON.stringify(cur.editRoles) : "")
        ]]);
        return { ok: true };
      }
    }
    if (!canCreate) throw new Error("Недостатньо прав: " + u.role);
    const id = Utilities.getUuid().substring(0,10).toUpperCase();
    s.appendRow([id, r.dept, r.heading, category, r.content,
      u ? u.name : callerLogin, now, "",
      status || "Опубліковано",
      _hrmCell(_kbList(r.tags || []).join(", "), 500),
      u.login,
      r.visibilityRoles !== undefined && _kbList(r.visibilityRoles).length ? JSON.stringify(roleList(r.visibilityRoles)) : "",
      r.editRoles !== undefined && _kbList(r.editRoles).length ? JSON.stringify(roleList(r.editRoles)) : ""]);
    return { ok: true, id };
  } catch(e) { return { ok: false, err: e.message }; }
}

function deleteInfoRecord(id, callerLogin) {
  try {
    const u = getUser(callerLogin);
    if (!u) throw new Error("Не авторизовано");
    if (!u.active) throw new Error("Акаунт деактивовано");
    const s    = _kbSheet(false);
    const rows = s.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] !== id) continue;
      if (!_kbCanEdit(_kbRow(rows[i]), u)) throw new Error("Недостатньо прав: " + u.role);
      s.deleteRow(i+1);
      return { ok: true };
    }
    return { ok: false };
  } catch(e) { return { ok: false, err: e.message }; }
}

// Files follow the access of their KB record: view to read, edit to upload/delete.
function _kbRecordById(infoId) {
  const rows = _kbSheet(false).getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) if (rows[i][0] && String(rows[i][0]) === String(infoId)) return _kbRow(rows[i]);
  return null;
}

function _kbActiveUser(callerLogin) {
  const u = getUser(callerLogin);
  if (!u) throw new Error("Не авторизовано");
  if (!u.active) throw new Error("Акаунт деактивовано");
  return u;
}

function uploadInfoFile(infoId, fileName, base64Data, mimeType, callerLogin) {
  try {
    const u = _kbActiveUser(callerLogin);
    const rec = _kbRecordById(infoId);
    if (!rec || !_kbCanEdit(rec, u)) throw new Error("Недостатньо прав: " + u.role);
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

function getInfoFiles(infoId, callerLogin) {
  try {
    const u = _kbActiveUser(callerLogin);
    const rec = _kbRecordById(infoId);
    if (!rec || !_kbCanView(rec, u)) return { ok: false, files: [], err: HRM_NOT_FOUND };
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
    const u = _kbActiveUser(callerLogin);
    const s    = getOrCreate("InfoFiles",
      ["id","infoId","fileName","fileUrl","uploadedBy","uploadedAt"]);
    const rows = s.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(fileId)) continue;
      const rec = _kbRecordById(rows[i][1]);
      // Orphan files (record already deleted) stay manageable by managers only.
      if (rec ? !_kbCanEdit(rec, u) : ROLE_MGR.indexOf(u.role) === -1) throw new Error("Недостатньо прав: " + u.role);
      s.deleteRow(i+1);
      return { ok: true };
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
    const sheet = sh("Users");
    if (!_userIdColumnReady(sheet)) {
      const res = migrateUserIds();
      if (!_userIdColumnReady(sheet)) {
        return { ok: false, err: "Колонка L аркуша Users не готова для ID: " + (res.err || "невідома причина") +
          ". Користувача не додано" };
      }
    }
    // Column L: the permanent user ID, given once and kept through every later edit
    sheet.appendRow([nl, data.name, data.dept, data.role, data.password, "", "", email, "",
      (data && data.hrAccess) ? "TRUE" : "",
      (data && data.recruiterAccess) ? "TRUE" : "",
      _newUserId()]);
    _invalidateUsersCache();
    audit(callerLogin, "USER_ADD", nl, data.role);
    _auditAccessChange(callerLogin, nl, { role: "", hr: false, rec: false },
      { role: data.role, hr: Boolean(data && data.hrAccess), rec: Boolean(data && data.recruiterAccess) });
    return { ok: true };
  } catch(e) { return { ok: false, err: e.message }; }
}

function updateUser(oldLogin, data, callerLogin) {
  const needsHrLock = Boolean(data && (data.hrAccess !== undefined || data.recruiterAccess !== undefined || data.role !== undefined));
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
    if (data && data.recruiterAccess !== undefined) sheet.getRange(row,11).setValue(data.recruiterAccess ? "TRUE" : "");

    // Останнім — атомарно логін+імʼя+відділ+роль, щоб роль і логін змінились разом
    if (nl !== ol) {
      sheet.getRange(row,1,1,4).setValues([[nl, nm, dp, rl]]);
    } else {
      // Профіль без зміни логіна — колонку A не чіпаємо
      sheet.getRange(row,2,1,3).setValues([[nm, dp, rl]]);
    }
    _invalidateUsersCache();

    _auditAccessChange(callerLogin, nl,
      { role: String(cur[3] || ""), hr: _isHrFlag(cur[9]), rec: _isHrFlag(cur[10]) },
      { role: String(rl || ""),
        hr: (data && data.hrAccess !== undefined) ? Boolean(data.hrAccess) : _isHrFlag(cur[9]),
        rec: (data && data.recruiterAccess !== undefined) ? Boolean(data.recruiterAccess) : _isHrFlag(cur[10]) });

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

// Spec requirement: every change of access rights (role, HR access, recruiter access)
// is recorded in HR_AuditLog. Only writes when the HRM sheets already exist.
function _auditAccessChange(actor, login, before, after) {
  if (!sh("HR_AuditLog")) return;
  const flag = b => b ? "TRUE" : "";
  if (String(before.role || "") !== String(after.role || ""))
    _hrmAudit(actor, "user", login, "access", "role", before.role || "", after.role || "", "");
  if (before.hr !== after.hr)
    _hrmAudit(actor, "user", login, "access", "hrAccess", flag(before.hr), flag(after.hr), "");
  if (before.rec !== after.rec)
    _hrmAudit(actor, "user", login, "access", "recruiterAccess", flag(before.rec), flag(after.rec), "");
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

  // 9. HRM (HR_*) та власник статей бази знань
  _hrmRenameUserRefs(ol, nl);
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
      if (sh("HR_AuditLog")) _hrmAudit(callerLogin, "user", cl, "access", "account", String(rows[i][3] || ""), "deleted", "");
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
    if (sh("HR_AuditLog")) _hrmAudit(callerLogin, "user", cl, "access", "status", "active", "inactive", "");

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
    if (sh("HR_AuditLog")) _hrmAudit(callerLogin, "user", cl, "access", "status", "inactive", "active", "");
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

    // COO Assistant Bot: key-protected route, reachable through POST only
    if (body.fn === "coo") return _handleCoo(body);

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
  } finally {
    _cooSyncFlush();
  }
}

// ─── ІНТЕГРАЦІЯ З COO ASSISTANT BOT ──────────────
// POST { fn:"coo", key, action, caller, p:{...} }. The key lives in the Script
// Property COO_INTEGRATION_KEY; without it the whole route is switched off.
const COO_KEY_PROP     = "COO_INTEGRATION_KEY";
const COO_LOGINS_PROP  = "COO_CONNECTED_LOGINS";
const COO_COL_TIME     = 17; // Tasks: "deadlineTime" (HH:mm)
const COO_COL_REQUEST  = 18; // Tasks: "requestId" (idempotent creation)
const COO_TASK_NOTIFS  = ["newTask", "comments", "status", "deadline", "executors", "reminders"];
const COO_COMMENT_DAYS = 3;
let _cooLoginsCache = null;

function _cooFail(code, err, extra) {
  return Object.assign({ ok: false, code: code, err: String(err) }, extra || {});
}

// Digests are compared instead of raw strings, so timing says nothing about the key
function _cooKeyValid(given) {
  const expected = String(PropertiesService.getScriptProperties().getProperty(COO_KEY_PROP) || "");
  if (expected.length < 24 || typeof given !== "string" || !given) return false;
  const digest = v => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, v, Utilities.Charset.UTF_8);
  const a = digest(expected), b = digest(given);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function _cooHandlesTelegram(login, type) {
  if (!COO_TASK_NOTIFS.includes(type)) return false;
  try {
    if (!_cooLoginsCache) {
      const props = PropertiesService.getScriptProperties();
      const list = props.getProperty(COO_KEY_PROP) ? JSON.parse(props.getProperty(COO_LOGINS_PROP) || "[]") : [];
      _cooLoginsCache = new Set(list);
    }
    return _cooLoginsCache.has(String(login || "").toLowerCase().trim());
  } catch(_) { return false; }
}

function _cooEnsureTaskColumns(sheet) {
  const missing = COO_COL_REQUEST - sheet.getMaxColumns();
  if (missing > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), missing);
  _ensureHeaderCell(sheet, COO_COL_TIME, "deadlineTime");
  _ensureHeaderCell(sheet, COO_COL_REQUEST, "requestId");
}

function _cooCleanTime(val) {
  const m = String(val || "").trim().replace(/^'+/, "").match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return m ? m[0] : "";
}

function _cooRequestId(r) { return String(r[COO_COL_REQUEST - 1] || "").replace(/^'+/, ""); }

function _cooTaskObj(r, myLogin, uMap) {
  const t = _buildTaskObj(r, myLogin, uMap);
  t.deadlineTime = t.deadline ? _cooCleanTime(r[COO_COL_TIME - 1]) : "";
  t.requestId    = _cooRequestId(r);
  // Permanent IDs next to the logins, in the same order; "" for a login without a user
  t.authorId      = _userIdOf(t.author);
  t.executorIds   = t.executors.map(_userIdOf);
  t.coExecutorIds = t.coExecs.map(_userIdOf);
  return t;
}

function _cooUserObj(u) {
  return { id: u.id, login: u.login, name: u.name, dept: u.dept, role: u.role, active: u.active };
}

// The caller by permanent ID (callerId) or, for older clients, by login (caller).
// The ID wins: the login it had when the client saved it may have changed since.
function _cooResolveCaller(body) {
  if (body.callerId !== undefined && body.callerId !== null && body.callerId !== "") {
    const found = _userByIdStrict(body.callerId);
    if (found.err) return { err: found.err };
    if (!found.user.active) return { err: "Користувача RamPuls деактивовано: " + (found.user.name || found.user.login) };
    return { user: found.user, login: found.user.login };
  }
  const login = String(body.caller || "").toLowerCase().trim();
  const u = getUser(login);
  if (!u || !u.active) return { err: "Користувача RamPuls не знайдено або деактивовано: " + login };
  return { user: u, login: login };
}

// executorIds / coExecutorIds -> current logins. The IDs replace the login lists
// when given. Returns an error text, or "" after rewriting data in place.
function _cooIdsToLogins(data, src) {
  const pairs = [["executorIds", "executors"], ["coExecutorIds", "coExecs"]];
  for (const pair of pairs) {
    const ids = src[pair[0]];
    if (ids === undefined) continue;
    if (!Array.isArray(ids)) return "Поле " + pair[0] + " має бути списком";
    const logins = [];
    for (const id of ids) {
      const found = _userByIdStrict(id);
      if (found.err) return found.err;
      if (!logins.includes(found.user.login)) logins.push(found.user.login);
    }
    data[pair[1]] = logins;
  }
  return "";
}

// History and comments of a task with the permanent IDs of their authors
function _cooActivityWithIds(res) {
  if (!res || !res.ok) return res;
  (res.history || []).forEach(h => { h.actorId = _userIdOf(h.actor); });
  (res.comments || []).forEach(c => { c.actorId = _userIdOf(c.actor); c.authorId = c.actorId; });
  return res;
}

function _cooTaskRows() {
  return sh("Tasks").getDataRange().getValues()
    .filter((r, i) => i > 0 && r[0] && String(r[0]) !== "id" && String(r[1]) !== "title");
}

function _handleCoo(body) {
  try {
    if (!_cooKeyValid(body.key)) return _ok(_cooFail("auth", "Невірний ключ інтеграції"));
    // The cheap poll: Script Properties only, no sheet is opened
    if (body.action === "getVersion") return _ok(Object.assign({ ok: true }, _cooSyncState()));
    const p = body.p || {};
    // Missing user IDs are filled here, so the integration works even before
    // anybody has run migrateUserIds() by hand
    const ids = _ensureUserIds();
    if (!ids.ok) return _ok(_cooFail("schema", ids.err));
    const who = _cooResolveCaller(body);
    if (who.err) return _ok(_cooFail("caller", who.err));
    const caller = who.user, login = who.login;

    switch (body.action) {
      case "getUsers":    return _ok({ ok: true, idsReady: ids.ok, users: [..._getUsersMap().values()].map(_cooUserObj) });
      case "getTasks":    return _ok(_cooGetTasks(p, caller, login));
      case "getTask":     return _ok(_cooGetTask(p.taskId, caller, login));
      case "getChanges":  return _ok(_cooGetChanges(p, caller, login));
      case "getActivity": return _ok(_cooActivityWithIds(getTaskActivity(p.taskId, login)));
      case "createTask":
      case "editTask":
      case "updateStatus":
      case "addComment":
      case "setConnected":
        return _ok(_cooWrite(body.action, p, caller, login));
      default:            return _ok(_cooFail("action", "Дія не дозволена"));
    }
  } catch(err) {
    Logger.log("COO route: " + err.message);
    return _ok(_cooFail("error", err.message));
  }
}

function _cooGetTasks(p, caller, login) {
  // Read before the rows: a change made during the read is fetched again later
  const sync = _cooSyncState();
  const uMap = {};
  const users = [];
  _getUsersMap().forEach(u => {
    uMap[u.login] = { name: u.name };
    users.push(_cooUserObj(u));
  });
  const visible = new Set();
  const tasks = [];
  _cooTaskRows().forEach(r => {
    if (!_isTaskVisibleForCaller(r, caller, login)) return;
    visible.add(String(r[0]));
    if (p.archive !== true && _isArchivedStatus(r[4])) return;
    tasks.push(_cooTaskObj(r, login, uMap));
  });
  // Recent comments let the assistant forward comments written on the site
  const comments = [];
  const cSheet = sh("Comments");
  if (cSheet) {
    const since = Date.now() - COO_COMMENT_DAYS * 86400000;
    const rows = cSheet.getDataRange().getValues();
    for (let i = rows.length - 1; i > 0 && comments.length < 200; i--) {
      const r = rows[i];
      if (_activityTimeMs(r[5]) < since) break;
      if (!visible.has(String(r[1]))) continue;
      const author = String(r[2]).toLowerCase().trim();
      comments.push({ id: String(r[0]), taskId: String(r[1]), author: author, authorId: _userIdOf(author),
        authorName: String(r[3] || r[2]), text: String(r[4] || ""), createdAt: _cellIso(r[5], false) });
    }
  }
  return { ok: true, tasks: tasks, users: users, comments: comments.reverse(),
    version: sync.version, epoch: sync.epoch };
}

function _cooGetTask(taskId, caller, login) {
  const r = _getTaskRow(taskId);
  if (!r) return _cooFail("not_found", "Задачу не знайдено");
  if (!_isTaskVisibleForCaller(r, caller, login)) return _cooFail("forbidden", "Немає доступу до цієї задачі");
  return { ok: true, task: _cooTaskObj(r, login) };
}

function _cooAssigneesError(data) {
  for (const l of [...parseCoExecs(data.executors), ...parseCoExecs(data.coExecs)]) {
    const u = getUser(l);
    if (!u) return "Користувача RamPuls не знайдено: " + l;
    if (!u.active) return "Не можна призначити деактивованого працівника: " + (u.name || l);
  }
  return "";
}

// Names of the fields that no longer match what the assistant has seen
function _cooConflicts(task, expected) {
  const norm = v => JSON.stringify(Array.isArray(v) ? v.map(String).sort() : String(v === undefined || v === null ? "" : v).trim());
  return Object.keys(expected || {}).filter(k => norm(task[k]) !== norm(expected[k]));
}

function _cooWrite(action, p, caller, login) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return _cooFail("busy", "TaskTracker зайнятий, спробуйте ще раз");
  try {
    if (action === "setConnected") {
      if (caller.role !== "Адмін" && caller.role !== "Дирекція") return _cooFail("forbidden", "Немає прав");
      // userIds from the current clients, logins from the older ones
      const wanted = Array.isArray(p.userIds)
        ? p.userIds.map(id => { const f = _userByIdStrict(id); return f.user ? f.user.login : ""; })
        : (p.logins || []);
      const list = parseCoExecs(wanted).filter(l => { const u = getUser(l); return u && u.active; });
      PropertiesService.getScriptProperties().setProperty(COO_LOGINS_PROP, JSON.stringify(list));
      return { ok: true, count: list.length };
    }
    if (action === "createTask") return _cooCreate(p, login);

    const row = _getTaskRow(p.taskId);
    if (!row) return _cooFail("not_found", "Задачу не знайдено");
    if (!_isTaskVisibleForCaller(row, caller, login)) return _cooFail("forbidden", "Немає доступу до цієї задачі");
    const current = _cooTaskObj(row, login);
    // A repeat after a lost answer: the first attempt was applied, nothing is done twice
    const rqKey = _cooRequestKey(action, p);
    const cache = rqKey ? CacheService.getScriptCache() : null;
    if (cache && cache.get(rqKey)) return { ok: true, duplicate: true, task: current };
    const conflicts = _cooConflicts(current, p.expected);
    if (conflicts.length) {
      return _cooFail("conflict", "Задачу щойно змінили в RamPuls, перевірте актуальний стан", { fields: conflicts, task: current });
    }

    let res;
    if (action === "addComment") {
      res = addComment(p.taskId, p.text, login);
    } else if (action === "updateStatus") {
      res = updateTaskStatus(p.taskId, p.status, login, p.revComment || "", p.waitReason || "");
    } else {
      res = _cooEdit(p, current, login);
    }
    if (!res.ok) return _cooFail("rejected", res.err);
    SpreadsheetApp.flush();
    if (cache) cache.put(rqKey, "1", COO_REQUEST_TTL);
    return { ok: true, task: _cooTaskObj(_getTaskRow(p.taskId), login) };
  } finally {
    lock.releaseLock();
  }
}

function _cooRequestKey(action, p) {
  const id = String(p.requestId || "").trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(id) ? "coo_rq_" + action + "_" + id : "";
}

function _cooCreate(p, login) {
  const requestId = String(p.requestId || "").trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) return _cooFail("invalid", "Потрібен requestId");
  const same = _cooTaskRows().find(r => _cooRequestId(r) === requestId);
  if (same) return { ok: true, duplicate: true, task: _cooTaskObj(same, login) };

  const src = p.data || {};
  const data = {};
  ["title","desc","type","dept","executors","coExecs","deadline","priority"].forEach(k => { if (src[k] !== undefined) data[k] = src[k]; });
  // A meeting type would create a second calendar event: the assistant keeps its own calendar
  if (String(data.type || "").toLowerCase() === "нарада") data.type = "Операційна";
  const bad = _cooIdsToLogins(data, src) || _cooAssigneesError(data);
  if (bad) return _cooFail("invalid", bad);
  if (!data.dept) {
    const first = getUser(parseCoExecs(data.executors)[0]);
    data.dept = first ? first.dept : "";
  }
  const res = createTask(data, login, { requestId: requestId, deadlineTime: _cooCleanTime(src.deadlineTime) });
  if (!res.ok) return _cooFail("rejected", res.err);
  SpreadsheetApp.flush();
  return { ok: true, task: _cooTaskObj(_getTaskRow(res.taskId), login) };
}

function _cooEdit(p, current, login) {
  const src = p.data || {};
  const data = {};
  // No "status" here: editTask would skip the author-only rule for closing a task
  ["title","desc","dept","executors","coExecs","deadline","deadlineTime","priority"].forEach(k => { if (src[k] !== undefined) data[k] = src[k]; });
  const bad = _cooIdsToLogins(data, src) || _cooAssigneesError(data);
  if (bad) return { ok: false, err: bad };
  // editTask stores the time, writes its history and the sync note (through audit)
  return editTask(p.taskId, data, login);
}

// ─── ЖУРНАЛ ЗМІН ДЛЯ COO ─────────────────────────
// An ordered log of what changed, so COO reads only the changes after its cursor.
// audit() notes task, comment and user changes from every path (web, COO API,
// Telegram, background functions); doGet/doPost write the notes once the request
// is done, after every lock of the request is released, so no lock is nested.
// An entry says only WHICH record changed: getChanges returns its current state,
// so a repeat or an entry seen twice changes nothing. A change whose request died
// before the flush, or a manual edit of the sheet, is not in the log: COO finds
// those with its periodic full read. Off while COO_INTEGRATION_KEY is not set.
const COO_SYNC_SHEET      = "CooSync";
const COO_SYNC_HEADERS    = ["seq", "time", "kind", "entityId", "op", "actor"];
const COO_SYNC_SEQ_PROP   = "COO_SYNC_SEQ";
const COO_SYNC_MIN_PROP   = "COO_SYNC_MIN";
const COO_SYNC_EPOCH_PROP = "COO_SYNC_EPOCH";
const COO_SYNC_TRIM_AT    = 6000; // log rows that start a trim
const COO_SYNC_KEEP       = 5000; // log rows left after it
const COO_SYNC_PAGE       = 200;
const COO_SYNC_PAGE_MAX   = 500;
const COO_REQUEST_TTL     = 21600; // 6 h, the CacheService maximum
const COO_SYNC_AUDIT = {
  CREATE: ["task", "upsert"], STATUS: ["task", "upsert"], EDIT: ["task", "upsert"],
  DELETE: ["task", "delete"], COMMENT: ["comment", "upsert"],
  USER_ADD: ["user", "upsert"], USER_UPDATE: ["user", "upsert"], USER_DELETE: ["user", "delete"],
  USER_DEACTIVATE: ["user", "upsert"], USER_REACTIVATE: ["user", "upsert"]
};
let _cooSyncPending = [];

function _cooSyncNote(action, target, actor) {
  const what = COO_SYNC_AUDIT[action];
  if (!what || !target) return;
  _cooSyncPending.push([what[0], String(target), what[1], String(actor || "").toLowerCase().trim()]);
}

// Never throws: the user's change is already saved; a lost note is found by the full read
function _cooSyncFlush() {
  if (!_cooSyncPending.length) return;
  const seen = {};
  const notes = _cooSyncPending.filter(n => {
    const k = n[0] + "|" + n[1] + "|" + n[2];
    return seen[k] ? false : (seen[k] = true);
  });
  _cooSyncPending = [];
  let lock = null;
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty(COO_KEY_PROP)) return;
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) { lock = null; Logger.log("COO sync: log is busy, notes dropped"); return; }
    // The changes themselves are stored before their log rows can be seen
    SpreadsheetApp.flush();
    let sheet = sh(COO_SYNC_SHEET);
    if (!sheet) {
      sheet = getOrCreate(COO_SYNC_SHEET, COO_SYNC_HEADERS);
      // A new log: older cursors mean nothing, clients start from a full read
      props.setProperty(COO_SYNC_EPOCH_PROP, Utilities.getUuid());
      props.setProperty(COO_SYNC_MIN_PROP, String(Number(props.getProperty(COO_SYNC_SEQ_PROP) || 0) + 1));
    }
    const last = sheet.getLastRow();
    const lastSeq = last > 1 ? Number(sheet.getRange(last, 1).getValue()) || 0 : 0;
    let seq = Math.max(Number(props.getProperty(COO_SYNC_SEQ_PROP) || 0), lastSeq);
    const now = new Date(); // a real instant, compared with comment times below
    const rows = notes.map(n => [++seq, now, n[0], _litHistoryText(n[1], 200), n[2], _litHistoryText(n[3], 200)]);
    sheet.getRange(last + 1, 1, rows.length, COO_SYNC_HEADERS.length).setValues(rows);
    SpreadsheetApp.flush();
    props.setProperty(COO_SYNC_SEQ_PROP, String(seq));
    if (!props.getProperty(COO_SYNC_EPOCH_PROP)) props.setProperty(COO_SYNC_EPOCH_PROP, Utilities.getUuid());
    const total = last + rows.length;
    if (total - 1 > COO_SYNC_TRIM_AT) {
      const drop = total - 1 - COO_SYNC_KEEP;
      // MIN first: a reader between the two steps is sent to a full read, never past a gap
      props.setProperty(COO_SYNC_MIN_PROP, String(Number(sheet.getRange(drop + 2, 1).getValue()) || seq));
      sheet.deleteRows(2, drop);
    }
  } catch(err) {
    Logger.log("COO sync log: " + err.message);
  } finally {
    if (lock) { try { lock.releaseLock(); } catch(_) {} }
  }
}

function _cooSyncState() {
  const props = PropertiesService.getScriptProperties();
  let epoch = props.getProperty(COO_SYNC_EPOCH_PROP) || "";
  if (!epoch) {
    epoch = Utilities.getUuid();
    props.setProperty(COO_SYNC_EPOCH_PROP, epoch);
  }
  return {
    version: Number(props.getProperty(COO_SYNC_SEQ_PROP) || 0),
    minSeq:  Number(props.getProperty(COO_SYNC_MIN_PROP) || 1),
    epoch:   epoch
  };
}

// Changes after the cursor p.since of the log p.epoch, at most p.limit entries.
// Returns the current state of each changed task the caller sees; reset:true
// when the cursor cannot be continued (another log, trimmed or unknown entries).
function _cooGetChanges(p, caller, login) {
  const st = _cooSyncState();
  const since = Number(p.since);
  const head = { ok: true, version: st.version, epoch: st.epoch };
  const reset = Object.assign({ reset: true }, head);
  if (String(p.epoch || "") !== st.epoch || !isFinite(since) || since < 0 || since > st.version) return reset;
  if (since < st.minSeq - 1) return reset;
  const empty = Object.assign({ next: since, more: false, tasks: [], deleted: [], hidden: [], comments: [], usersChanged: false }, head);
  if (since === st.version) return empty;

  const sheet = sh(COO_SYNC_SHEET);
  if (!sheet) return reset;
  const entries = sheet.getDataRange().getValues().slice(1)
    .filter(r => Number(r[0]) > since)
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  if (!entries.length) return empty;
  if (Number(entries[0][0]) !== since + 1) return reset; // the entries after the cursor are gone
  const limit = Math.min(Math.max(Number(p.limit) || COO_SYNC_PAGE, 1), COO_SYNC_PAGE_MAX);
  const page = entries.slice(0, limit);

  const taskIds = {}, commentTasks = {};
  let usersChanged = false, oldest = Infinity;
  page.forEach(r => {
    const kind = String(r[2]), id = String(r[3]).replace(/^'+/, "");
    if (kind === "user") usersChanged = true;
    else if (kind === "task") taskIds[id] = true;
    else if (kind === "comment") {
      taskIds[id] = true;
      commentTasks[id] = true;
      oldest = Math.min(oldest, _activityTimeMs(r[1]) || 0);
    }
  });

  const res = Object.assign({}, empty, {
    next: Number(page[page.length - 1][0]), more: entries.length > limit, usersChanged: usersChanged
  });
  const users = [];
  const uMap = {};
  _getUsersMap().forEach(u => { uMap[u.login] = { name: u.name }; users.push(_cooUserObj(u)); });
  if (usersChanged) res.users = users;

  const wanted = Object.keys(taskIds);
  const visible = {};
  if (wanted.length) {
    const found = {};
    _cooTaskRows().forEach(r => {
      const id = String(r[0]);
      if (!taskIds[id]) return;
      found[id] = true;
      if (!_isTaskVisibleForCaller(r, caller, login)) { res.hidden.push(id); return; }
      visible[id] = true;
      res.tasks.push(_cooTaskObj(r, login, uMap));
    });
    res.deleted = wanted.filter(id => !found[id]);
  }

  const cSheet = Object.keys(commentTasks).length ? sh("Comments") : null;
  if (cSheet) {
    // Comment entries carry the task ID; the comments are the rows written since the oldest entry
    const from = (isFinite(oldest) && oldest > 0 ? oldest : Date.now()) - 600000;
    const rows = cSheet.getDataRange().getValues();
    for (let i = rows.length - 1; i > 0; i--) {
      const r = rows[i];
      if (_activityTimeMs(r[5]) < from) break;
      const taskId = String(r[1]);
      if (!commentTasks[taskId] || !visible[taskId]) continue;
      const author = String(r[2]).toLowerCase().trim();
      res.comments.push({ id: String(r[0]), taskId: taskId, author: author, authorId: _userIdOf(author),
        authorName: String(r[3] || r[2]), text: String(r[4] || ""), createdAt: _cellIso(r[5], false) });
    }
    res.comments.reverse();
  }
  return res;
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
      dl:         _rowDeadlineUA(rows[i]),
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
                   "📅 " + _tgEsc(_rowDeadlineUA(r)) + " · " + _tgEsc(r[13]);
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

  // Telegram (task messages to COO users come from the COO assistant instead)
  if (u.tgId && !_cooHandlesTelegram(cl, type)) {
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
    const tgUsers = users.filter(u => u.tgId && !_cooHandlesTelegram(u.login, type));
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
          dl:         _rowDeadlineUA(tasks[i]),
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

      if (tgId && token && !_cooHandlesTelegram(l, "reminders")) _tgSendWithLog(token, tgId, msg);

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
      const dlStr   = _fmtDeadlineUA(dlIso, _cooCleanTime(tasks[i][COO_COL_TIME - 1]));
      const all     = [...new Set([...execs, ...coExecs, author].filter(Boolean))];
      const waitNote = (tasks[i][4] === "Очікує" && tasks[i][15]) ? ("\nПричина очікування: " + tasks[i][15]) : "";
      _notifyMany(all,
        "⚠️ Дедлайн завтра: " + tasks[i][1],
        "[" + tasks[i][0] + "] до " + dlStr + "\nСтатус: " + tasks[i][4] + waitNote,
        "reminders"
      );
    }
  } catch(e) { Logger.log("deadlineReminders: " + e.message); }
  hrmOnboardingReminders();
  hrmFeedbackReminders();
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
      if (e.managerId && e.managerId.indexOf("text:") !== 0) {
        subCount.set(e.managerId, (subCount.get(e.managerId) || 0) + 1);
      }
    });

    const items = raw.map(e => {
      const isFreeMgr = e.managerId && e.managerId.indexOf("text:") === 0;
      const mgr = (!isFreeMgr && e.managerId) ? byId.get(e.managerId) : null;
      const item = {
        id:                e.id,
        fullName:          e.fullName,
        dept:              e.dept,
        position:          e.position,
        phone:             e.phone,
        email:             e.email,
        managerId:         isFreeMgr ? "" : e.managerId,
        managerName:       isFreeMgr ? e.managerId.slice(5) : (mgr ? mgr.fullName : ""),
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
    const managerName = String(d.managerName || "").trim().substring(0, 200);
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

    const storedManager = managerId ? managerId : (managerName ? "text:" + managerName : "");
    const now = nowStr();

    if (!empId) {
      const newId = _empUidUnique(existingIds);
      sheet.appendRow([
        newId, _empText(fullName), _empText(dept), _empText(position), _empText(phone),
        _empText(email), birthDate, _empText(storedManager), _empText(city), _empText(workSchedule),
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
      _empText(email), birthDate, _empText(storedManager), _empText(city), _empText(workSchedule),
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

// ─── HRM: ФУНДАМЕНТ (Фаза 0) ─────────────────────
// Аркуші HRM ініціалізуються ліниво — лише з HRM-функцій через _ensureHrmSheets(),
// НЕ з getAppData(), щоб не сповільнювати вхід у таск-трекер.
//
// Формат значень у клітинках:
//   • дати — рядки "yyyy-MM-dd", мітки часу — "yyyy-MM-dd HH:mm:ss" (nowStr());
//   • логіни — у нижньому регістрі;
//   • списки/структури — JSON-рядки (interviewers, stages, items, kbLinks);
//   • булеві прапорці — "TRUE" / "" (читати через _isHrFlag).

function _hrmDeepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.getOwnPropertyNames(o).forEach(k => _hrmDeepFreeze(o[k]));
    Object.freeze(o);
  }
  return o;
}

function _hrmClone(o) { return JSON.parse(JSON.stringify(o)); }

const HRM_SHEETS = _hrmDeepFreeze({
  // Заявки на підбір (експертна / масова). number: "HR-Е-001" / "HR-М-001".
  HR_Requests: [
    "id","number","type","status",
    "authorLogin","dept","customerLogin","contact",
    "position","slots","facilityId","facilityName","city","address","workFormat","schedule",
    "reason","priority","salaryRange","duties","requirements","conditions","selectionInfo",
    "desiredStartDate","comment","returnComment",
    "recruiterLogin","vacancyId","reviewedBy","reviewedAt",
    "createdAt","updatedAt"
  ],
  // Вакансії: відкриваються HR із погодженої заявки.
  HR_Vacancies: [
    "id","requestId","requestNumber","type","title","dept",
    "facilityId","facilityName","city","workFormat",
    "slotsTotal","slotsFilled","status","priority","salaryRange","desiredStartDate",
    "customerLogin","recruiterLogin","interviewers","funnelType","stages","kbLinks",
    "openedAt","closedAt","createdBy","createdAt","updatedAt"
  ],
  // Профіль кандидата (один на людину). *Norm — для пошуку дублів.
  HR_Candidates: [
    "id","fullName","phone","phoneNorm","email","emailNorm",
    "source","resumeUrl","resumeFileId","profileUrl",
    "recruiterLogin","comment","createdBy","createdAt","updatedAt"
  ],
  // Interaction log of a candidate (calls, messages, meetings, notes). Private, like comment:
  // only "full" access (HR, recruiter of the candidate/vacancy). applicationId is optional.
  HR_CandidateNotes: [
    "id","candidateId","applicationId","type","text","authorLogin","createdAt","updatedAt"
  ],
  // Extra documents of a candidate besides the resume (medical book, diplomas, portfolio) and offer files.
  // Private like notes: only "full" access to the candidate (and to the application when applicationId is set).
  HR_CandidateFiles: [
    "id","candidateId","kind","fileName","fileUrl","driveFileId","mimeType","uploadedBy","uploadedAt","applicationId"
  ],
  // Зв'язка M:N кандидат ↔ вакансія: етап і результат окремо для кожної вакансії.
  HR_CandidateVacancies: [
    "id","candidateId","vacancyId","stage","prevStage","stageChangedAt","stageChangedBy",
    "selectionStatus","closeReason","closeComment",
    "salaryExpectation","screeningResult",
    "interviewAt","interviewers","managerScore","managerFeedback",
    "testTask","testDeadline","testResult",
    "offerSentAt","offerStatus","offerTerms",
    "plannedStartDate","actualStartDate",
    "nextAction","nextActionDue","onboardingId",
    "createdBy","createdAt","updatedAt"
  ],
  // Картка адаптації (одна на candidateVacancyId — ідемпотентність тригера «Офер прийнято»).
  HR_Onboarding: [
    "id","candidateVacancyId","candidateId","vacancyId",
    "fullName","position","dept","location",
    "managerLogin","mentorLogin","employeeLogin","templateId",
    "status","plannedStartDate","actualStartDate","checkpointDate",
    "completedAt","result","cancelReason",
    "createdBy","createdAt","updatedAt"
  ],
  // Завдання чекліста адаптації.
  HR_OnboardingTasks: [
    "id","onboardingId","block","sortOrder","title","description",
    "assigneeRole","assigneeLogin","deadline","status","required",
    "kbRecordId","comment","templateItemId",
    "completedAt","completedBy","createdAt","updatedAt"
  ],
  // Шаблони чеклістів: position порожня = загальний шаблон. blocks/items — JSON.
  HR_ChecklistTemplates: [
    "id","name","position","isDefault","active","blocks","items",
    "createdBy","createdAt","updatedAt"
  ],
  // Довідник закладів (seed із facilities.json + ручне додавання). Контакти людей НЕ зберігаємо.
  HR_Facilities: [
    "id","name","region","city","address","aliases","source","active",
    "createdBy","createdAt","updatedAt"
  ],
  // Журнал дій HRM: етапи кандидатів, статуси вакансій, дати виходу, результат адаптації, доступи.
  HR_AuditLog: [
    "id","timestamp","actor","entityType","entityId","action","field","oldValue","newValue","detail"
  ]
});

// Типи заявок/вакансій. Префікси номерів — кириличні «Е»/«М», як у концепті (HR-Е-024, HR-М-017).
const HRM_REQUEST_TYPES = _hrmDeepFreeze({
  expert: { key: "expert", name: "Експертна", prefix: "HR-Е-" },
  mass:   { key: "mass",   name: "Масова",    prefix: "HR-М-" }
});

const HRM_REQUEST_STATUSES = _hrmDeepFreeze(["Чернетка", "Нова", "На перевірці", "На уточненні", "Вакансію відкрито", "Відхилена", "Скасована"]);
const HRM_VACANCY_STATUSES = _hrmDeepFreeze(["Чернетка", "На погодженні", "Відкрита", "На паузі", "Закрита наймом", "Скасована"]);
const HRM_SELECTION_STATUSES = _hrmDeepFreeze(["В роботі", "Найнято", "Відбір завершено"]);
const HRM_CLOSE_REASONS = _hrmDeepFreeze(["Відмова компанії", "Кандидат відмовився", "Не вийшов на зв'язок", "Не вийшов на роботу"]);
const HRM_ONBOARDING_STATUSES = _hrmDeepFreeze(["Очікує виходу", "На адаптації", "Завершено", "Скасовано"]);
const HRM_TASK_STATUSES = _hrmDeepFreeze(["Заплановано", "Готово", "Скасовано"]);
const HRM_ASSIGNEE_ROLES = _hrmDeepFreeze(["HR", "Керівник", "Наставник", "Системний адміністратор", "Новачок"]);

// Стартові шаблони воронок. key — стабільний ідентифікатор етапу (зберігається в даних),
// name — підпис (HR може перейменовувати/додавати етапи на рівні вакансії).
//   optional            — етап можна пропустити (Тестове);
//   triggersOnboarding  — перехід + планова дата виходу створює/оновлює картку адаптації;
//   hired               — підтверджений вихід, зараховує місце у вакансії.
const HRM_FUNNEL_TEMPLATES = _hrmDeepFreeze({
  expert: {
    key: "expert", name: "Експертна",
    stages: [
      { key: "new",            name: "Новий" },
      { key: "screening",      name: "Скринінг" },
      { key: "interview",      name: "Співбесіда" },
      { key: "test",           name: "Тестове", optional: true },
      { key: "offer",          name: "Офер" },
      { key: "offer_accepted", name: "Офер прийнято", triggersOnboarding: true },
      { key: "hired",          name: "Вийшов на роботу", hired: true }
    ]
  },
  mass: {
    key: "mass", name: "Масова",
    stages: [
      { key: "new",          name: "Новий" },
      { key: "contact",      name: "Контакт" },
      { key: "interview",    name: "Співбесіда" },
      { key: "start_agreed", name: "Вихід погоджено", triggersOnboarding: true },
      { key: "hired",        name: "Вийшов", hired: true }
    ]
  }
});

// Блоки адаптації. offsetDays — дедлайн за замовчуванням відносно дати виходу.
const HRM_ONBOARDING_BLOCKS = _hrmDeepFreeze([
  { key: "before",     name: "До виходу",           offsetDays: -1 },
  { key: "day1",       name: "Перший день",         offsetDays: 0 },
  { key: "week1",      name: "Перший тиждень",      offsetDays: 6 },
  { key: "month1",     name: "Перший місяць",       offsetDays: 29 },
  { key: "completion", name: "Завершення адаптації", offsetDays: 30 }
]);

const HRM_DEFAULT_CHECKLIST_ID = "CLT-DEFAULT";

// Загальний стартовий шаблон чекліста (зміст посадових шаблонів наповнює HR).
const HRM_DEFAULT_CHECKLIST = _hrmDeepFreeze({
  id: HRM_DEFAULT_CHECKLIST_ID,
  name: "Загальний шаблон адаптації",
  position: "",
  items: [
    { id: "i01", block: "before",     title: "Підготувати робоче місце",                  assigneeRole: "Керівник",                offsetDays: -1, required: true },
    { id: "i02", block: "before",     title: "Створити облікові записи та доступи",       assigneeRole: "Системний адміністратор", offsetDays: -1, required: true },
    { id: "i03", block: "day1",       title: "Провести вступну зустріч",                  assigneeRole: "HR",                      offsetDays: 0,  required: true },
    { id: "i04", block: "day1",       title: "Познайомити з командою",                    assigneeRole: "Керівник",                offsetDays: 0,  required: true },
    { id: "i05", block: "week1",      title: "Пройти посадові інструкції",                assigneeRole: "Новачок",                 offsetDays: 4,  required: true },
    { id: "i06", block: "week1",      title: "Поставити завдання на перший місяць",       assigneeRole: "Керівник",                offsetDays: 4,  required: true },
    { id: "i07", block: "week1",      title: "Ознайомити з робочими процесами",           assigneeRole: "Наставник",               offsetDays: 6,  required: false },
    { id: "i08", block: "month1",     title: "Провести контрольну зустріч",               assigneeRole: "Керівник",                offsetDays: 29, required: true },
    { id: "i09", block: "completion", title: "Провести зустріч за підсумками адаптації",  assigneeRole: "HR",                      offsetDays: 30, required: true }
  ]
});

// HR-configured funnel templates (ТЗ п.42) are kept in ScriptProperties as stage lists;
// a missing or broken override falls back to the built-in template.
const HRM_FUNNEL_TPL_PROP = "hrmFunnelTpl_";
let _hrmFunnelOverrides = null;

function _hrmFunnelOverride(type) {
  if (!_hrmFunnelOverrides) _hrmFunnelOverrides = {};
  if (!(type in _hrmFunnelOverrides)) {
    let stages = null;
    try {
      const raw = PropertiesService.getScriptProperties().getProperty(HRM_FUNNEL_TPL_PROP + type);
      if (raw) stages = _hrmValidateStages(raw, type);
    } catch (e) { stages = null; }
    _hrmFunnelOverrides[type] = stages;
  }
  return _hrmFunnelOverrides[type];
}

// Built-in stages of a funnel type (the system keys every vacancy funnel must keep).
function _hrmBuiltinStages(type) {
  const t = HRM_FUNNEL_TEMPLATES[String(type || "")] || HRM_FUNNEL_TEMPLATES.expert;
  return _hrmClone(t.stages);
}

// Копія шаблону воронки (для запису у вакансію / редагування). null — невідомий тип.
function _hrmFunnelTemplate(type) {
  const t = HRM_FUNNEL_TEMPLATES[String(type || "")];
  if (!t) return null;
  const out = _hrmClone(t);
  const custom = _hrmFunnelOverride(t.key);
  if (custom) { out.stages = _hrmClone(custom); out.custom = true; }
  return out;
}

function _hrmUid(prefix) {
  return String(prefix || "HR") + "-" + Utilities.getUuid().substring(0, 8).toUpperCase();
}

// Текст у клітинку HRM-аркуша: обрізка + захист від формул (=, +, -, @).
function _hrmCell(val, maxLen) {
  return _litHistoryText(val, maxLen || 2000);
}

// Нормалізація назви для пошуку дублів (закладів тощо).
function _hrmNormName(s) {
  return String(s === null || s === undefined ? "" : s)
    .toLowerCase()
    .replace(/[’`ʼ‘]/g, "'")
    .replace(/[«»"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Перевіряє/дописує заголовки HRM-аркуша. Повертає true, якщо заголовок писали з нуля
// (аркуш щойно створено або рядок 1 був порожній) — тоді можна сідити стартові дані.
// Нові колонки в кінці дописуються (міграція); непорожній чужий заголовок або формула — помилка.
function _hrmEnsureSchema(sheet, name, headers) {
  if (!sheet) throw new Error("Аркуш «" + name + "» не знайдено");
  const row1 = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  const isBlank = v => String(v === null || v === undefined ? "" : v).trim() === "";
  const wasEmpty = sheet.getLastRow() === 0 || row1.every(isBlank);
  const out = row1.slice();
  let changed = false;
  for (let i = 0; i < headers.length; i++) {
    const actual = String(row1[i] === null || row1[i] === undefined ? "" : row1[i]).trim();
    if (actual === headers[i]) continue;
    if (actual) {
      throw new Error("Конфлікт схеми аркуша «" + name + "» у стовпці " + (i + 1) +
        ": очікувалось «" + headers[i] + "», знайдено «" + actual + "»");
    }
    const f = sheet.getRange(1, i + 1).getFormula();
    if (f) {
      throw new Error("Клітинка заголовка «" + name + "» (стовпець " + (i + 1) +
        ") містить формулу " + f + " — заголовок не встановлено, щоб не перезаписати її");
    }
    out[i] = headers[i];
    changed = true;
  }
  if (changed) sheet.getRange(1, 1, 1, headers.length).setValues([out]);
  return wasEmpty;
}

const HRM_SCHEMA_CACHE_KEY = "hrm_schema_v2";

// Лінива ініціалізація 9 HRM-аркушів. Повертає { HR_Requests: sheet, ... }.
// Швидкий шлях: усі аркуші існують і схема перевірялась недавно (кеш 6 год).
// Інакше — під скрипт-локом створює відсутні аркуші, перевіряє/дописує заголовки
// і сідить стартові дані в щойно створені аркуші (шаблон чекліста, заклади).
// hasLock = true — викликач уже тримає скрипт-лок.
function _ensureHrmSheets(hasLock) {
  const names = Object.keys(HRM_SHEETS);
  const collect = () => {
    const out = {};
    for (const n of names) {
      const s = sh(n);
      if (!s) return null;
      out[n] = s;
    }
    return out;
  };

  let cache = null;
  try { cache = CacheService.getScriptCache(); } catch(_) {}
  if (cache && cache.get(HRM_SCHEMA_CACHE_KEY)) {
    const fast = collect();
    if (fast) return fast;
  }

  const lock = hasLock ? null : LockService.getScriptLock();
  let locked = false;
  try {
    if (lock) {
      try { lock.waitLock(30000); locked = true; } catch(_) {
        throw new Error("Система зайнята, спробуйте ще раз");
      }
    }
    const result = {};
    const fresh = {};
    for (const n of names) {
      const s = sh(n) || ss().insertSheet(n);
      fresh[n] = _hrmEnsureSchema(s, n, HRM_SHEETS[n]);
      result[n] = s;
    }
    if (fresh.HR_ChecklistTemplates) _hrmSeedDefaultChecklist(result.HR_ChecklistTemplates);
    if (fresh.HR_Facilities && typeof HR_FACILITIES_SEED !== "undefined") {
      _hrmSeedFacilitiesInto(result.HR_Facilities, HR_FACILITIES_SEED, "seed");
    }
    SpreadsheetApp.flush();
    if (cache) { try { cache.put(HRM_SCHEMA_CACHE_KEY, "1", 21600); } catch(_) {} }
    return result;
  } finally {
    if (locked) { try { lock.releaseLock(); } catch(_) {} }
  }
}

function _hrmSeedDefaultChecklist(sheet) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === HRM_DEFAULT_CHECKLIST_ID) return false;
  }
  const t = HRM_DEFAULT_CHECKLIST;
  const now = nowStr();
  sheet.appendRow([
    t.id, t.name, t.position, "TRUE", "TRUE",
    JSON.stringify(HRM_ONBOARDING_BLOCKS), JSON.stringify(t.items),
    "system", now, now
  ]);
  return true;
}

// Нормалізує запис закладу: компактний масив [id, name, region, address, aliases]
// (формат HrFacilitiesSeed.gs) або обʼєкт у форматі facilities.json.
function _hrmFacilityFromSeed(item) {
  if (Array.isArray(item)) {
    return {
      id: String(item[0] || "").trim(),
      name: String(item[1] || "").trim(),
      region: String(item[2] || "").trim(),
      address: String(item[3] || "").trim(),
      aliases: String(item[4] || "").trim()
    };
  }
  if (item && typeof item === "object") {
    const al = Array.isArray(item.short_aliases) ? item.short_aliases : (item.aliases || "");
    return {
      id: String(item.id || "").trim(),
      name: String(item.canonical_name || item.name || "").trim(),
      region: String(item.region || "").trim(),
      address: String(item.address || "").trim(),
      aliases: Array.isArray(al) ? al.map(s => String(s).trim()).filter(Boolean).join("; ") : String(al).trim()
    };
  }
  return null;
}

// Дописує в HR_Facilities записи, яких ще немає (за id або назва+регіон). Без локу — викликач тримає.
function _hrmSeedFacilitiesInto(sheet, list, createdBy) {
  const H = HRM_SHEETS.HR_Facilities;
  const rows = sheet.getDataRange().getValues();
  const ids = new Set();
  const keys = new Set();
  for (let i = 1; i < rows.length; i++) {
    const id = String(rows[i][0] || "").trim();
    if (id) ids.add(id);
    keys.add(_hrmNormName(rows[i][1]) + "|" + _hrmNormName(rows[i][2]));
  }
  const now = nowStr();
  const add = [];
  let skipped = 0;
  (list || []).forEach(raw => {
    const f = _hrmFacilityFromSeed(raw);
    if (!f || !f.name) { skipped++; return; }
    const key = _hrmNormName(f.name) + "|" + _hrmNormName(f.region);
    if ((f.id && ids.has(f.id)) || keys.has(key)) { skipped++; return; }
    const id = f.id || _hrmUid("FAC");
    ids.add(id);
    keys.add(key);
    add.push([
      _hrmCell(id, 50), _hrmCell(f.name, 300), _hrmCell(f.region, 200), "",
      _hrmCell(f.address, 300), _hrmCell(f.aliases, 500),
      "facilities.json", "TRUE", createdBy || "seed", now, now
    ]);
  });
  if (add.length) {
    const start = Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(start, 1, add.length, H.length).setValues(add);
  }
  return { created: add.length, skipped };
}

// Ручний / повторний сід довідника закладів. Ідемпотентний: наявні записи пропускає.
// Запускати з редактора Apps Script: seedHrFacilities() — бере HR_FACILITIES_SEED
// з файлу HrFacilitiesSeed.gs (генерується tools/build-hr-facilities-seed.js).
// Навмисно НЕ підключено до doGet/doPost-роутера.
function seedHrFacilities(list) {
  const src = Array.isArray(list) ? list
    : (typeof HR_FACILITIES_SEED !== "undefined" ? HR_FACILITIES_SEED : null);
  if (!src) return { ok: false, err: "Немає даних: додайте файл HrFacilitiesSeed.gs у проєкт Apps Script" };
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    try { lock.waitLock(30000); locked = true; } catch(_) {
      return { ok: false, err: "Система зайнята, спробуйте ще раз" };
    }
    const sheets = _ensureHrmSheets(true);
    const res = _hrmSeedFacilitiesInto(sheets.HR_Facilities, src, "seed");
    SpreadsheetApp.flush();
    Logger.log("seedHrFacilities: created=" + res.created + ", skipped=" + res.skipped);
    return { ok: true, created: res.created, skipped: res.skipped };
  } catch(e) {
    return { ok: false, err: e.message };
  } finally {
    if (locked) { try { lock.releaseLock(); } catch(_) {} }
  }
}

// Запис у HR_AuditLog. Не кидає помилок — аудит не має ламати бізнес-операцію.
function _hrmAudit(actor, entityType, entityId, action, field, oldValue, newValue, detail) {
  try {
    const s = sh("HR_AuditLog") || _ensureHrmSheets().HR_AuditLog;
    s.appendRow([
      _hrmUid("HAL"), nowStr(),
      _hrmCell(String(actor || "").toLowerCase().trim(), 200),
      _hrmCell(entityType, 50), _hrmCell(entityId, 100), _hrmCell(action, 100),
      _hrmCell(field, 100), _hrmCell(oldValue, 500), _hrmCell(newValue, 500), _hrmCell(detail, 1000)
    ]);
  } catch(_) {}
}

// ─── HRM: API (Фаза 1) ───────────────────────────
// Усі HRM-методи працюють з аркушами HR_* через табличний шар нижче.
// Права перевіряються лише на сервері: _hrmScope() рахує, що саме бачить викликач,
// а _hrmMask*() вирізає закриті поля (контакти, резюме, гроші, внутрішні коментарі).

const HRM_KB_SECTIONS = _hrmDeepFreeze(["Рекрутинг", "Адаптація", "HR-процеси", "Робота в HRM"]);
const HRM_KB_STATUSES = _hrmDeepFreeze(["Чернетка", "Опубліковано", "Архів"]);
const HRM_DATE_FIELDS = _hrmDeepFreeze(["desiredStartDate", "plannedStartDate", "actualStartDate", "checkpointDate",
  "deadline", "testDeadline", "nextActionDue", "closedAt"]);
const HRM_NUM_FIELDS = _hrmDeepFreeze(["slots", "slotsTotal", "slotsFilled", "sortOrder"]);
const HRM_FLAG_FIELDS = _hrmDeepFreeze(["required", "isDefault", "active"]);
const HRM_JSON_FIELDS = _hrmDeepFreeze(["interviewers", "stages", "kbLinks", "blocks", "items"]);
const HRM_LONG_FIELDS = _hrmDeepFreeze(["duties", "requirements", "conditions", "selectionInfo", "comment",
  "description", "managerFeedback", "screeningResult", "testTask", "testResult", "offerTerms", "closeComment", "result", "text"]);
const HRM_CANDIDATE_PRIVATE = _hrmDeepFreeze(["phone", "phoneNorm", "email", "emailNorm", "resumeUrl", "resumeFileId",
  "profileUrl", "comment"]);
const HRM_APP_PRIVATE = _hrmDeepFreeze(["salaryExpectation", "offerTerms", "screeningResult", "closeComment"]);
const HRM_ACTIVE_ONB = _hrmDeepFreeze(["Очікує виходу", "На адаптації"]);
const HRM_NOT_FOUND = "Не знайдено або немає доступу";

// ── Табличний шар ──
function _hrmIn(h, v) {
  if (HRM_FLAG_FIELDS.indexOf(h) !== -1) return _isHrFlag(v);
  if (HRM_NUM_FIELDS.indexOf(h) !== -1) {
    const n = Number(v);
    return (v === "" || v === null || v === undefined || isNaN(n)) ? 0 : n;
  }
  if (v instanceof Date) return _cellIso(v, HRM_DATE_FIELDS.indexOf(h) !== -1);
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Захисний апостроф (див. _litHistoryText) у Sheets невидимий; прибираємо його, якщо він потрапив у значення.
  if (/^'[=+\-@\t\r]/.test(s)) s = s.substring(1);
  if (HRM_DATE_FIELDS.indexOf(h) !== -1) return _cellIso(s, true) || s;
  return s;
}

function _hrmOut(h, v) {
  if (HRM_NUM_FIELDS.indexOf(h) !== -1) return Number(v) || 0;
  if (HRM_FLAG_FIELDS.indexOf(h) !== -1) return v === true || _isHrFlag(v) ? "TRUE" : "";
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return _hrmCell(JSON.stringify(v), 45000);
  const max = HRM_JSON_FIELDS.indexOf(h) !== -1 ? 45000 : (HRM_LONG_FIELDS.indexOf(h) !== -1 ? 5000 : 500);
  return _hrmCell(v, max);
}

function _hrmTable(name, sheets) {
  const sheet = (sheets && sheets[name]) || sh(name);
  const headers = HRM_SHEETS[name];
  const rows = [];
  if (sheet) {
    const vals = sheet.getDataRange().getValues();
    for (let i = 1; i < vals.length; i++) {
      if (!vals[i][0]) continue;
      const o = { _row: i + 1 };
      headers.forEach((h, j) => { o[h] = _hrmIn(h, vals[i][j]); });
      rows.push(o);
    }
  }
  return { name, sheet, headers, rows };
}

function _hrmWrite(T, obj, patch) {
  if (patch) Object.keys(patch).forEach(k => { obj[k] = patch[k]; });
  const vals = T.headers.map(h => _hrmOut(h, obj[h]));
  T.sheet.getRange(obj._row, 1, 1, T.headers.length).setValues([vals]);
  // Перечитуємо через _hrmIn, щоб кеш у пам'яті збігався з тим, що повернув би аркуш.
  T.headers.forEach((h, j) => { obj[h] = _hrmIn(h, vals[j]); });
  return obj;
}

function _hrmInsert(T, obj) {
  const vals = T.headers.map(h => _hrmOut(h, obj[h]));
  T.sheet.appendRow(vals);
  const o = { _row: T.sheet.getLastRow() };
  T.headers.forEach((h, j) => { o[h] = _hrmIn(h, vals[j]); });
  T.rows.push(o);
  return o;
}

function _hrmPublic(o) {
  const out = {};
  Object.keys(o).forEach(k => { if (k !== "_row") out[k] = o[k]; });
  HRM_JSON_FIELDS.forEach(k => { if (k in out) out[k] = _hrmJson(out[k], k === "stages" || k === "items" || k === "blocks" ? null : []); });
  return out;
}

function _hrmJson(v, fallback) {
  if (Array.isArray(v) || (v && typeof v === "object")) return v;
  const s = String(v === null || v === undefined ? "" : v).trim();
  if (!s) return fallback;
  try { return JSON.parse(s); } catch(_) { return fallback; }
}

function _hrmLogins(v) {
  let arr = _hrmJson(v, null);
  if (!Array.isArray(arr)) arr = String(v || "").split(/[,;\s]+/);
  return [...new Set(arr.map(l => String(l || "").toLowerCase().trim()).filter(Boolean))];
}

function _hrmLogin(v) { return String(v || "").toLowerCase().trim(); }

// ── Дати ──
function _hrmToday() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"); }

function _hrmDate(v, label) {
  if (v === null || v === undefined || v === "") return "";
  const iso = _cellIso(v, true);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]) return iso;
  }
  throw new Error("Некоректна дата" + (label ? " «" + label + "»" : "") + ": " + v);
}

function _hrmAddDays(iso, n) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  return Utilities.formatDate(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + (Number(n) || 0), 12)), "UTC", "yyyy-MM-dd");
}

// ── Нормалізація пошуку та контактів ──
// Кириличні двійники латиниці → латиниця, щоб HR-E-024 знаходив HR-Е-024 (і навпаки), а 24 — 024.
const HRM_CONFUSABLES = { "А":"A","В":"B","Е":"E","К":"K","М":"M","Н":"H","О":"O","Р":"P","С":"C","Т":"T","Х":"X","І":"I","У":"Y" };
function _hrmCanon(s) {
  let out = String(s === null || s === undefined ? "" : s).toUpperCase().trim()
    .replace(/[АВЕКМНОРСТХІУ]/g, ch => HRM_CONFUSABLES[ch] || ch)
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ");
  out = out.replace(/\bHP(?=[-\s]?[EM][-\s]?\d)/g, "HR");
  out = out.replace(/\bHR[-\s]?([EM])[-\s]?(\d+)/g, (_, t, d) => "HR-" + t + "-" + String(Number(d)).padStart(3, "0"));
  return out;
}

function _hrmMatches(q, values) {
  const n = _hrmCanon(q);
  if (!n) return true;
  return values.some(v => _hrmCanon(v).indexOf(n) !== -1);
}

function _hrmNormPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length === 10 && d.charAt(0) === "0") d = "38" + d;
  else if (d.length === 9) d = "380" + d;
  else if (d.length === 11 && d.indexOf("80") === 0) d = "3" + d;
  return d;
}

function _hrmNormEmail(v) {
  const s = String(v || "").toLowerCase().trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
}

function _hrmUrl(v, label) {
  const s = String(v || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) throw new Error("Некоректне посилання" + (label ? " «" + label + "»" : ""));
  return s;
}

// ── Користувачі ──
// Built from the shared Users map so the sheet is read only once per execution.
function _hrmUsers() {
  const out = [];
  _getUsersMap().forEach(u => {
    if (!u.active) return;
    out.push({
      login: u.login,
      name: u.name,
      dept: u.dept,
      role: u.role,
      hrAccess: u.role === "Адмін" || u.hrAccess,
      recruiterAccess: u.recruiterAccess
    });
  });
  return out;
}

function _hrmHrLogins(ctx) {
  const all = ctx.users();
  const hr = all.filter(u => u.role !== "Адмін" && u.hrAccess).map(u => u.login);
  return hr.length ? hr : all.filter(u => u.role === "Адмін").map(u => u.login);
}

function _hrmRequireUser(ctx, login, what, needRecruiter) {
  const l = _hrmLogin(login);
  if (!l) return "";
  const u = ctx.users().find(x => x.login === l);
  if (!u) throw new Error((what || "Користувача") + " «" + l + "» не знайдено або деактивовано");
  if (needRecruiter && !u.recruiterAccess && !u.hrAccess)
    throw new Error("Користувач «" + l + "» не має ролі рекрутера");
  return l;
}

// ── Контекст і транзакції ──
function _hrmCtx(callerLogin, sheets) {
  const u = getUser(callerLogin);
  if (!u) return { err: "Не авторизовано" };
  if (!u.active) return { err: "Акаунт деактивовано" };
  const cache = {};
  let usersCache = null;
  const ctx = {
    u,
    me: u.login,
    isHr: isHrmAdminOrHr(u),
    isRec: hasRecruiterAccess(u),
    isDir: u.role === "Дирекція",
    isMgr: ROLE_MGR.indexOf(u.role) !== -1,
    outbox: [],
    t(name) { if (!cache[name]) cache[name] = _hrmTable(name, sheets); return cache[name]; },
    users() { if (!usersCache) usersCache = _hrmUsers(); return usersCache; },
    notify(logins, subject, body) {
      const list = (Array.isArray(logins) ? logins : [logins]).map(_hrmLogin).filter(l => l && l !== u.login);
      if (list.length) ctx.outbox.push({ logins: list, subject, body });
    }
  };
  return ctx;
}

function _hrmFlushOutbox(outbox) {
  (outbox || []).forEach(m => {
    try { _notifyMany(m.logins, m.subject, m.body, "hrm"); } catch(e) { Logger.log("HRM notify: " + e.message); }
  });
}

// Читання без лока (аркуші створюються ліниво під локом усередині _ensureHrmSheets).
function _hrmRead(callerLogin, fn) {
  try {
    const sheets = _ensureHrmSheets();
    const ctx = _hrmCtx(callerLogin, sheets);
    if (ctx.err) return { ok: false, err: ctx.err };
    return fn(ctx);
  } catch(e) { return { ok: false, err: e.message }; }
}

// Запис під скрипт-локом; права перевіряються вже після взяття лока (TOCTOU).
// Сповіщення відправляються після звільнення лока.
function _hrmTx(callerLogin, fn) {
  const lock = LockService.getScriptLock();
  let locked = false;
  let ctx = null;
  let res;
  try {
    try { lock.waitLock(30000); locked = true; } catch(_) {
      return { ok: false, err: "Система зайнята, спробуйте ще раз" };
    }
    const sheets = _ensureHrmSheets(true);
    ctx = _hrmCtx(callerLogin, sheets);
    if (ctx.err) return { ok: false, err: ctx.err };
    res = fn(ctx);
    SpreadsheetApp.flush();
  } catch(e) {
    return { ok: false, err: e.message };
  } finally {
    if (locked) { try { lock.releaseLock(); } catch(_) {} }
  }
  if (ctx && res && res.ok !== false) _hrmFlushOutbox(ctx.outbox);
  return res;
}

// ── RBAC: що бачить викликач ──
// Рівні: "full" — HR / рекрутер вакансії (бачить контакти, резюме, гроші);
// "mgr" — керівник / інтервʼюер (кандидати з маскуванням); для онбордингу ще "self" (сам новачок)
// і "tasks" (лише власні задачі).
function _hrmScope(ctx) {
  if (ctx._scope) return ctx._scope;
  const me = ctx.me, u = ctx.u;
  const reqs = ctx.t("HR_Requests").rows;
  const vacs = ctx.t("HR_Vacancies").rows;
  const apps = ctx.t("HR_CandidateVacancies").rows;
  const cands = ctx.t("HR_Candidates").rows;
  const onbs = ctx.t("HR_Onboarding").rows;
  const tasks = ctx.t("HR_OnboardingTasks").rows;

  const reqById = {};
  reqs.forEach(r => { reqById[r.id] = r; });
  const vacById = {};
  vacs.forEach(v => { vacById[v.id] = v; });

  const vac = {};
  vacs.forEach(v => {
    const r = reqById[v.requestId];
    if (ctx.isHr || (ctx.isRec && _hrmLogin(v.recruiterLogin) === me)) { vac[v.id] = "full"; return; }
    if (ctx.isDir) { vac[v.id] = "mgr"; return; }
    const mgrScope = ctx.isMgr && (v.dept === u.dept || _hrmLogin(v.customerLogin) === me ||
      (r && _hrmLogin(r.authorLogin) === me));
    if (mgrScope || _hrmLogins(v.interviewers).indexOf(me) !== -1) vac[v.id] = "mgr";
  });

  const req = {};
  reqs.forEach(r => {
    const author = _hrmLogin(r.authorLogin) === me;
    if (r.status === "Чернетка") { if (author) req[r.id] = true; return; }
    if (ctx.isHr || ctx.isDir || author) { req[r.id] = true; return; }
    const linkedVac = r.vacancyId ? vacById[r.vacancyId] : null;
    const activeRec = linkedVac ? _hrmLogin(linkedVac.recruiterLogin) : _hrmLogin(r.recruiterLogin);
    if (ctx.isRec && activeRec === me) { req[r.id] = true; return; }
    if (ctx.isMgr && (r.dept === u.dept || _hrmLogin(r.customerLogin) === me)) { req[r.id] = true; return; }
  });

  // Candidates are visible below "full" only to those they were handed over to for evaluation
  // (ТЗ: "кандидати, передані йому на оцінку"): the vacancy customer and vacancy interviewers see
  // candidates that reached the interview stage, an interviewer of a single candidate sees that
  // candidate, the directorate sees all (masked). Seeing the vacancy card (same dept / request
  // author) does not grant access to its candidates.
  // vacCand: "all" | "handed" | "own" | "none" - which candidates of the vacancy the caller sees.
  const vacCand = {}, handoverIdx = {};
  vacs.forEach(v => {
    const lv = vac[v.id];
    if (lv === "full" || ctx.isDir) vacCand[v.id] = "all";
    else if (_hrmLogin(v.customerLogin) === me || _hrmLogins(v.interviewers).indexOf(me) !== -1) {
      vacCand[v.id] = "handed";
      handoverIdx[v.id] = _hrmHandoverIdx(_hrmVacStages(v));
    } else vacCand[v.id] = "none";
  });
  const vacStagesCache = {};
  const stageIdxOf = a => {
    const v = vacById[a.vacancyId];
    if (!v) return -1;
    const stages = vacStagesCache[v.id] || (vacStagesCache[v.id] = _hrmVacStages(v));
    const f = _hrmStage(stages, a.stage);
    return f ? f.idx : -1;
  };
  const app = {};
  apps.forEach(a => {
    const lv = vac[a.vacancyId], vc = vacCand[a.vacancyId];
    if (lv === "full") app[a.id] = "full";
    else if (vc === "all" || _hrmLogins(a.interviewers).indexOf(me) !== -1 ||
      (vc === "handed" && stageIdxOf(a) >= handoverIdx[a.vacancyId])) app[a.id] = "mgr";
  });
  apps.forEach(a => { if (app[a.id] && vacCand[a.vacancyId] === "none") vacCand[a.vacancyId] = "own"; });
  // Інтервʼюер окремого кандидата бачить картку вакансії (обмежено), але лише свої застосунки в ній.
  apps.forEach(a => { if (app[a.id] && !vac[a.vacancyId]) vac[a.vacancyId] = "mgr"; });

  const cand = {};
  cands.forEach(c => {
    if (ctx.isHr || (ctx.isRec && (_hrmLogin(c.createdBy) === me || _hrmLogin(c.recruiterLogin) === me))) cand[c.id] = "full";
  });
  apps.forEach(a => {
    const lv = app[a.id];
    if (!lv) return;
    if (lv === "full") cand[a.candidateId] = "full";
    else if (!cand[a.candidateId]) cand[a.candidateId] = "mgr";
  });

  const onb = {};
  onbs.forEach(o => {
    const v = vacById[o.vacancyId];
    if (ctx.isHr || (ctx.isRec && v && _hrmLogin(v.recruiterLogin) === me)) onb[o.id] = "full";
    else if (ctx.isDir || _hrmLogin(o.managerLogin) === me) onb[o.id] = "mgr";
    else if (_hrmLogin(o.mentorLogin) === me) onb[o.id] = "mentor";
    else if (_hrmLogin(o.employeeLogin) === me) onb[o.id] = "self";
  });

  const task = {};
  tasks.forEach(tk => {
    const lv = onb[tk.onboardingId];
    if (lv === "full" || lv === "mgr") task[tk.id] = true;
    else if (lv === "mentor") {
      if (_hrmLogin(tk.assigneeLogin) === me || tk.assigneeRole === "Наставник") task[tk.id] = true;
    } else if (lv === "self") {
      if (_hrmLogin(tk.assigneeLogin) === me || tk.assigneeRole === "Новачок") task[tk.id] = true;
    } else if (_hrmLogin(tk.assigneeLogin) === me) {
      task[tk.id] = true;
      onb[tk.onboardingId] = "tasks";
    }
  });

  ctx._scope = { req, vac, vacCand, app, cand, onb, task, reqById, vacById };
  return ctx._scope;
}

function _hrmMaskCandidate(c, level) {
  const out = _hrmPublic(c);
  if (level !== "full") {
    HRM_CANDIDATE_PRIVATE.forEach(k => { delete out[k]; });
    out.masked = true;
  }
  return out;
}

function _hrmMaskApp(a, level) {
  const out = _hrmPublic(a);
  if (level !== "full") {
    HRM_APP_PRIVATE.forEach(k => { delete out[k]; });
    out.masked = true;
  }
  out.accessLevel = level;
  return out;
}

function _hrmOnbView(o, level) {
  const out = _hrmPublic(o);
  out.accessLevel = level;
  if (level === "tasks") {
    // Виконавцю задачі — лише шапка картки.
    return { id: out.id, fullName: out.fullName, position: out.position, dept: out.dept, location: out.location,
      status: out.status, plannedStartDate: out.plannedStartDate, actualStartDate: out.actualStartDate, accessLevel: level };
  }
  if (level !== "full") delete out.cancelReason;
  if (level === "self" || level === "mentor") delete out.result;
  return out;
}

function _hrmVacView(v, level, candAccess, ctx, sc) {
  const out = _hrmPublic(v);
  out.stages = _hrmVacStages(v);
  out.accessLevel = level;
  out.candidatesAccess = level === "full" ? "all" : (candAccess || "none");
  const r = sc && sc.reqById && v.requestId ? sc.reqById[v.requestId] : null;
  if (r) {
    ["reason", "duties", "requirements", "conditions"].forEach(k => {
      if (out[k] === undefined && r[k]) out[k] = String(r[k]);
    });
  }
  const canSalary = level === "full" || !ctx || ctx.isDir || ctx.isMgr ||
    _hrmLogin(v.customerLogin) === ctx.me || (r && _hrmLogin(r.authorLogin) === ctx.me);
  if (!canSalary) {
    delete out.salaryRange;
    out.salaryMasked = true;
  }
  return out;
}

function _hrmFunnelStages(type) {
  const tpl = _hrmFunnelTemplate(type) || _hrmFunnelTemplate("expert");
  return tpl.stages;
}

// Етапи вакансії: власні (stages JSON) або шаблон воронки за типом.
function _hrmVacStages(v) {
  const custom = _hrmJson(v.stages, null);
  if (Array.isArray(custom) && custom.length) return custom;
  // Legacy rows without stored stages keep the built-in funnel: a later template edit must not
  // move candidates of an existing vacancy.
  return _hrmBuiltinStages(v.funnelType || v.type);
}

// First stage where a candidate is handed over to the customer for evaluation: the interview stage
// of the template (or a custom stage named "Співбесіда..."), otherwise the third stage.
function _hrmHandoverIdx(stages) {
  for (let i = 0; i < stages.length; i++) {
    if (String(stages[i].key) === "interview" || /^співбесід/i.test(String(stages[i].name || "").trim())) return i;
  }
  return Math.min(2, Math.max(stages.length - 1, 0));
}

function _hrmStage(stages, keyOrName) {
  const s = String(keyOrName || "").trim().toLowerCase();
  if (!s) return null;
  for (let i = 0; i < stages.length; i++) {
    if (String(stages[i].key).toLowerCase() === s || String(stages[i].name).toLowerCase() === s) return { idx: i, st: stages[i] };
  }
  return null;
}

// ── Довідники ──
function _hrmConstants() {
  return {
    requestTypes: _hrmClone(HRM_REQUEST_TYPES),
    requestStatuses: _hrmClone(HRM_REQUEST_STATUSES),
    vacancyStatuses: _hrmClone(HRM_VACANCY_STATUSES),
    selectionStatuses: _hrmClone(HRM_SELECTION_STATUSES),
    closeReasons: _hrmClone(HRM_CLOSE_REASONS),
    onboardingStatuses: _hrmClone(HRM_ONBOARDING_STATUSES),
    taskStatuses: _hrmClone(HRM_TASK_STATUSES),
    assigneeRoles: _hrmClone(HRM_ASSIGNEE_ROLES),
    funnels: { expert: _hrmFunnelTemplate("expert"), mass: _hrmFunnelTemplate("mass") },
    onboardingBlocks: _hrmClone(HRM_ONBOARDING_BLOCKS),
    kbSections: _hrmClone(HRM_KB_SECTIONS),
    kbStatuses: _hrmClone(HRM_KB_STATUSES),
    noteTypes: _hrmClone(HRM_NOTE_TYPES),
    fileKinds: _hrmClone(HRM_FILE_KINDS)
  };
}

const HRM_FACILITIES_CACHE_KEY = "HRM_FACILITIES_V2";
// One CacheService value is capped at 100KB (bytes; Cyrillic is 2 bytes a char), so the list is split.
const HRM_FACILITIES_CHUNK = 40000;
const HRM_FACILITIES_TTL = 1800;

function _hrmHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + "-" + str.length.toString(36);
}

// Returns { json, ver }: the client keeps its own copy and sends ver back to skip the list.
function _hrmFacilitiesCached(ctx) {
  let cache = null;
  try {
    cache = CacheService.getScriptCache();
    const meta = cache.get(HRM_FACILITIES_CACHE_KEY);
    if (meta) {
      const m = JSON.parse(meta);
      const keys = [];
      for (let i = 0; i < m.n; i++) keys.push(HRM_FACILITIES_CACHE_KEY + "_" + i);
      const parts = keys.length ? cache.getAll(keys) : {};
      if (keys.every(k => typeof parts[k] === "string")) return { json: keys.map(k => parts[k]).join(""), ver: m.ver };
    }
  } catch(_) {}
  const list = ctx.t("HR_Facilities").rows.filter(f => f.active !== false)
    .map(f => ({ id: f.id, name: f.name, region: f.region, city: f.city, address: f.address, aliases: f.aliases }));
  const json = JSON.stringify(list);
  const ver = _hrmHash(json);
  try {
    if (cache) {
      const put = {};
      let n = 0;
      for (let i = 0; i < json.length; i += HRM_FACILITIES_CHUNK) put[HRM_FACILITIES_CACHE_KEY + "_" + (n++)] = json.slice(i, i + HRM_FACILITIES_CHUNK);
      put[HRM_FACILITIES_CACHE_KEY] = JSON.stringify({ n, ver });
      cache.putAll(put, HRM_FACILITIES_TTL);
    }
  } catch(_) {}
  return { json, ver };
}

function _hrmTemplatesList(ctx) {
  return ctx.t("HR_ChecklistTemplates").rows
    .filter(tp => ctx.isHr || tp.active !== false)
    .map(tp => _hrmPublic(tp));
}

// ── Bootstrap ──
// facilitiesVer: the version the client already holds; a match returns facilities: null.
function getHrmBootstrap(facilitiesVer, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const T = n => ctx.t(n).rows;
    const fac = _hrmFacilitiesCached(ctx);
    return {
      ok: true,
      me: { login: ctx.me, name: ctx.u.name, dept: ctx.u.dept, role: ctx.u.role,
        isHr: ctx.isHr, isRecruiter: ctx.isRec, isManager: ctx.isMgr },
      constants: _hrmConstants(),
      requests: T("HR_Requests").filter(r => sc.req[r.id]).map(_hrmPublic),
      vacancies: T("HR_Vacancies").filter(v => sc.vac[v.id]).map(v => _hrmVacView(v, sc.vac[v.id], sc.vacCand[v.id], ctx, sc)),
      applications: T("HR_CandidateVacancies").filter(a => sc.app[a.id]).map(a => _hrmMaskApp(a, sc.app[a.id])),
      candidates: T("HR_Candidates").filter(c => sc.cand[c.id]).map(c => _hrmMaskCandidate(c, sc.cand[c.id])),
      onboarding: T("HR_Onboarding").filter(o => sc.onb[o.id]).map(o => _hrmOnbView(o, sc.onb[o.id])),
      onboardingTasks: T("HR_OnboardingTasks").filter(tk => sc.task[tk.id]).map(_hrmPublic),
      checklistTemplates: _hrmTemplatesList(ctx),
      facilities: facilitiesVer && String(facilitiesVer) === fac.ver ? null : JSON.parse(fac.json),
      facilitiesVer: fac.ver,
      users: ctx.users().map(x => ({ login: x.login, name: x.name, dept: x.dept, role: x.role,
        hrAccess: x.hrAccess, recruiterAccess: x.recruiterAccess }))
    };
  });
}

// ── Прямі запити за ID (та сама відповідь для «немає» і «немає доступу») ──
function getHrmRequest(id, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const r = ctx.t("HR_Requests").rows.find(x => x.id === String(id || ""));
    if (!r || !sc.req[r.id]) return { ok: false, err: HRM_NOT_FOUND };
    return { ok: true, request: _hrmPublic(r) };
  });
}

function getHrmVacancy(id, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const v = ctx.t("HR_Vacancies").rows.find(x => x.id === String(id || ""));
    if (!v || !sc.vac[v.id]) return { ok: false, err: HRM_NOT_FOUND };
    const lv = sc.vac[v.id];
    const apps = ctx.t("HR_CandidateVacancies").rows.filter(a => a.vacancyId === v.id && sc.app[a.id]);
    const candIds = new Set(apps.map(a => a.candidateId));
    const history = ctx.t("HR_AuditLog").rows
      .filter(h => (h.entityType === "vacancy" && h.entityId === v.id) ||
        (v.requestId && sc.req[v.requestId] && h.entityType === "request" && h.entityId === v.requestId))
      .filter(h => lv === "full" || h.action === "status" || h.action === "create" || h.action === "slot")
      .map(h => _hrmPublic(h));
    return {
      ok: true,
      vacancy: _hrmVacView(v, lv, sc.vacCand[v.id], ctx, sc),
      request: sc.req[v.requestId] && sc.reqById[v.requestId] ? _hrmPublic(sc.reqById[v.requestId]) : null,
      applications: apps.map(a => _hrmMaskApp(a, sc.app[a.id])),
      candidates: ctx.t("HR_Candidates").rows.filter(c => candIds.has(c.id) && sc.cand[c.id])
        .map(c => _hrmMaskCandidate(c, sc.cand[c.id])),
      history
    };
  });
}

function getHrmCandidate(id, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const c = ctx.t("HR_Candidates").rows.find(x => x.id === String(id || ""));
    if (!c || !sc.cand[c.id]) return { ok: false, err: HRM_NOT_FOUND };
    const apps = ctx.t("HR_CandidateVacancies").rows.filter(a => a.candidateId === c.id && sc.app[a.id]);
    const appIds = new Set(apps.filter(a => sc.app[a.id] === "full").map(a => a.id));
    const history = ctx.t("HR_AuditLog").rows
      .filter(h => (h.entityType === "candidate" && h.entityId === c.id && sc.cand[c.id] === "full") ||
        (h.entityType === "application" && appIds.has(h.entityId)))
      .map(h => _hrmPublic(h));
    return {
      ok: true,
      candidate: _hrmMaskCandidate(c, sc.cand[c.id]),
      applications: apps.map(a => _hrmMaskApp(a, sc.app[a.id])),
      vacancies: ctx.t("HR_Vacancies").rows.filter(v => sc.vac[v.id] && apps.some(a => a.vacancyId === v.id))
        .map(v => _hrmVacView(v, sc.vac[v.id], sc.vacCand[v.id], ctx, sc)),
      history,
      // Notes are private: a non-full caller gets an empty list, not a masked one.
      notes: _hrmCandidateNotes(ctx, sc, c).map(_hrmPublic),
      // Documents are private as well: empty list without "full" access.
      files: _hrmCandidateFiles(ctx, sc, c).map(_hrmPublic)
    };
  });
}

function getHrmOnboarding(id, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const o = ctx.t("HR_Onboarding").rows.find(x => x.id === String(id || ""));
    if (!o || !sc.onb[o.id]) return { ok: false, err: HRM_NOT_FOUND };
    return {
      ok: true,
      onboarding: _hrmOnbView(o, sc.onb[o.id]),
      tasks: ctx.t("HR_OnboardingTasks").rows.filter(tk => tk.onboardingId === o.id && sc.task[tk.id])
        .sort((a, b) => a.sortOrder - b.sortOrder).map(_hrmPublic)
    };
  });
}

// Пошук по всьому HRM у межах прав. Контакти шукаються лише там, де викликач їх бачить.
function searchHrm(query, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const q = String(query || "").trim();
    if (!q) return { ok: true, requests: [], vacancies: [], candidates: [], onboarding: [] };
    const sc = _hrmScope(ctx);
    const qPhone = _hrmNormPhone(q);
    return {
      ok: true,
      requests: ctx.t("HR_Requests").rows.filter(r => sc.req[r.id] &&
        _hrmMatches(q, [r.number, r.position, r.dept, r.facilityName, r.city])).map(_hrmPublic),
      vacancies: ctx.t("HR_Vacancies").rows.filter(v => sc.vac[v.id] &&
        _hrmMatches(q, [v.requestNumber, v.title, v.dept, v.facilityName, v.city])).map(v => _hrmVacView(v, sc.vac[v.id], sc.vacCand[v.id], ctx, sc)),
      candidates: ctx.t("HR_Candidates").rows.filter(c => {
        const lv = sc.cand[c.id];
        if (!lv) return false;
        if (_hrmMatches(q, [c.fullName])) return true;
        if (lv !== "full") return false;
        if (qPhone.length >= 5 && String(c.phoneNorm).indexOf(qPhone) !== -1) return true;
        if (_hrmMatches(q, [c.email])) return true;
        return _hrmCandidateNotes(ctx, sc, c).some(n => _hrmMatches(q, [n.text]));
      }).map(c => _hrmMaskCandidate(c, sc.cand[c.id])),
      onboarding: ctx.t("HR_Onboarding").rows.filter(o => sc.onb[o.id] &&
        _hrmMatches(q, [o.fullName, o.position, o.dept, o.location])).map(o => _hrmOnbView(o, sc.onb[o.id]))
    };
  });
}

// ── Заявки ──
const HRM_REQUEST_FIELDS = _hrmDeepFreeze(["dept", "customerLogin", "contact", "position", "slots", "facilityId",
  "facilityName", "city", "address", "workFormat", "schedule", "reason", "priority", "salaryRange", "duties",
  "requirements", "conditions", "selectionInfo", "desiredStartDate", "comment"]);

function _hrmNextNumber(T, type) {
  const prefix = HRM_REQUEST_TYPES[type].prefix;
  const canonPrefix = _hrmCanon(prefix);
  let max = 0;
  T.rows.forEach(r => {
    const c = _hrmCanon(r.number);
    if (c.indexOf(canonPrefix) !== 0) return;
    const n = parseInt(c.substring(canonPrefix.length), 10);
    if (!isNaN(n) && n > max) max = n;
  });
  return prefix + String(max + 1).padStart(3, "0");
}

const HRM_FACILITY_NON_CITIES = _hrmDeepFreeze(["Інші заклади", "Відділ сервісного обслуговуванн", "Мануфактура Друзів", "Лікарні"]);

function _hrmFacilityCity(f) {
  if (!f) return "";
  if (String(f.city || "").trim()) return String(f.city).trim();
  const reg = String(f.region || "").trim();
  return (!reg || HRM_FACILITY_NON_CITIES.indexOf(reg) !== -1) ? "" : reg;
}

function _hrmApplyFacility(ctx, obj) {
  if (!obj.facilityId) return;
  const f = ctx.t("HR_Facilities").rows.find(x => x.id === obj.facilityId);
  if (!f) throw new Error("Заклад не знайдено");
  if (!obj.facilityName) obj.facilityName = f.name;
  if (!obj.city) obj.city = _hrmFacilityCity(f);
  if (!obj.address) obj.address = f.address;
}

function saveHrRequest(data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const d = data || {};
    const T = ctx.t("HR_Requests");
    const now = nowStr();
    const draft = d.draft === true || d.status === "Чернетка";
    const patch = {};
    HRM_REQUEST_FIELDS.forEach(k => { if (d[k] !== undefined) patch[k] = typeof d[k] === "string" ? d[k].trim() : d[k]; });
    if (patch.desiredStartDate !== undefined) patch.desiredStartDate = _hrmDate(patch.desiredStartDate, "Бажана дата виходу");
    if (patch.customerLogin !== undefined) patch.customerLogin = _hrmRequireUser(ctx, patch.customerLogin, "Замовника");
    if (patch.slots !== undefined) {
      const n = Number(patch.slots);
      if (!Number.isInteger(n) || n < 1 || n > 500) throw new Error("Кількість позицій має бути цілим числом від 1");
      patch.slots = n;
    }

    let r = d.id ? T.rows.find(x => x.id === String(d.id)) : null;
    if (d.id && !r) return { ok: false, err: HRM_NOT_FOUND };

    if (!r) {
      // Spec: a hiring request is created by a manager (directorate/admin included), HR or a recruiter.
      if (!ctx.isMgr && !ctx.isHr && !ctx.isRec) return { ok: false, err: "Створювати заявки на підбір можуть лише керівники та HR" };
      const type = String(d.type || "").trim();
      if (!HRM_REQUEST_TYPES[type]) return { ok: false, err: "Оберіть тип заявки: експертна або масова" };
      const obj = Object.assign({
        id: _hrmUid("HRQ"), number: _hrmNextNumber(T, type), type,
        status: draft ? "Чернетка" : "Нова", authorLogin: ctx.me,
        dept: ctx.u.dept, customerLogin: ctx.me, slots: 1, priority: "Середній",
        createdAt: now, updatedAt: now
      }, patch);
      _hrmApplyFacility(ctx, obj);
      if (!draft) _hrmValidateRequest(obj);
      r = _hrmInsert(T, obj);
      _hrmAudit(ctx.me, "request", r.id, "create", "status", "", r.status, r.number);
      if (r.status === "Нова") _hrmNotifyNewRequest(ctx, r);
      return { ok: true, id: r.id, number: r.number, status: r.status };
    }

    const isAuthor = _hrmLogin(r.authorLogin) === ctx.me;
    const authorEditable = ["Чернетка", "Нова", "На уточненні"].indexOf(r.status) !== -1;
    const hrEditable = ["Чернетка", "Вакансію відкрито", "Відхилена", "Скасована"].indexOf(r.status) === -1;
    if (!((isAuthor && authorEditable) || (ctx.isHr && hrEditable)))
      return { ok: false, err: r.status === "Чернетка" ? HRM_NOT_FOUND : "Заявку в статусі «" + r.status + "» редагувати не можна" };
    if (d.type !== undefined && d.type !== r.type) return { ok: false, err: "Тип заявки змінити не можна" };

    const prevStatus = r.status;
    if (d.cancel === true) {
      patch.status = "Скасована";
    } else if (isAuthor && (r.status === "Чернетка" || r.status === "На уточненні") && !draft) {
      patch.status = "Нова";
    }
    const next = Object.assign({}, r, patch);
    if (patch.facilityId !== undefined && patch.facilityId !== r.facilityId) {
      if (d.facilityName === undefined) next.facilityName = "";
      if (d.city === undefined) next.city = "";
      if (d.address === undefined) next.address = "";
    }
    _hrmApplyFacility(ctx, next);
    if (next.status !== "Чернетка" && next.status !== "Скасована") _hrmValidateRequest(next);
    next.updatedAt = now;
    _hrmWrite(T, r, next);
    if (prevStatus !== r.status) {
      _hrmAudit(ctx.me, "request", r.id, "status", "status", prevStatus, r.status, "");
      if (r.status === "Нова") _hrmNotifyNewRequest(ctx, r);
    } else {
      _hrmAudit(ctx.me, "request", r.id, "update", "", "", "", "");
    }
    return { ok: true, id: r.id, number: r.number, status: r.status };
  });
}

function _hrmValidateRequest(r) {
  if (!String(r.position || "").trim()) throw new Error("Вкажіть посаду");
  if (!String(r.dept || "").trim()) throw new Error("Вкажіть відділ");
  if (!(Number(r.slots) >= 1)) throw new Error("Вкажіть кількість позицій");
}

function _hrmNotifyNewRequest(ctx, r) {
  ctx.notify(_hrmHrLogins(ctx), "Нова заявка на підбір " + r.number,
    r.position + " · " + r.dept + (r.facilityName ? " · " + r.facilityName : "") + "\nПозицій: " + r.slots);
}

// action: "take" (взяти в роботу), "return" (на уточнення), "approve" (відкрити вакансію), "reject".
function reviewHrRequest(id, action, payload, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr) return { ok: false, err: "Недостатньо прав" };
    const p = payload || {};
    const T = ctx.t("HR_Requests");
    const r = T.rows.find(x => x.id === String(id || ""));
    if (!r || r.status === "Чернетка") return { ok: false, err: HRM_NOT_FOUND };
    if (["Нова", "На перевірці", "На уточненні"].indexOf(r.status) === -1)
      return { ok: false, err: "Заявка вже опрацьована (статус «" + r.status + "»)" };
    const now = nowStr();
    const prev = r.status;
    const act = String(action || "");

    if (act === "take") {
      _hrmWrite(T, r, { status: "На перевірці", reviewedBy: ctx.me, reviewedAt: now, updatedAt: now });
    } else if (act === "return") {
      const comment = String(p.returnComment || "").trim();
      if (!comment) return { ok: false, err: "Вкажіть, що потрібно уточнити" };
      _hrmWrite(T, r, { status: "На уточненні", returnComment: comment, reviewedBy: ctx.me, reviewedAt: now, updatedAt: now });
      ctx.notify(r.authorLogin, "Заявку " + r.number + " повернуто на уточнення", comment);
    } else if (act === "reject") {
      const comment = String(p.returnComment || p.comment || "").trim();
      if (!comment) return { ok: false, err: "Вкажіть причину відхилення" };
      _hrmWrite(T, r, { status: "Відхилена", returnComment: comment, reviewedBy: ctx.me, reviewedAt: now, updatedAt: now });
      ctx.notify(r.authorLogin, "Заявку " + r.number + " відхилено", comment);
    } else if (act === "approve") {
      if (r.vacancyId) return { ok: false, err: "Для заявки вже відкрито вакансію" };
      const recruiter = _hrmRequireUser(ctx, p.recruiterLogin, "Рекрутера", true);
      if (!recruiter) return { ok: false, err: "Призначте рекрутера" };
      const interviewers = _hrmLogins(p.interviewers || []).map(l => _hrmRequireUser(ctx, l, "Інтервʼюера"));
      const V = ctx.t("HR_Vacancies");
      const v = _hrmInsert(V, {
        id: _hrmUid("VAC"), requestId: r.id, requestNumber: r.number, type: r.type,
        title: String(p.title || r.position).trim(), dept: r.dept, facilityId: r.facilityId,
        facilityName: r.facilityName, city: r.city, workFormat: r.workFormat,
        slotsTotal: Number(r.slots) || 1, slotsFilled: 0, status: "Відкрита", priority: r.priority,
        salaryRange: r.salaryRange, desiredStartDate: r.desiredStartDate,
        customerLogin: r.customerLogin || r.authorLogin, recruiterLogin: recruiter,
        interviewers: interviewers, funnelType: r.type, stages: _hrmFunnelStages(r.type), kbLinks: [],
        openedAt: now, closedAt: "", createdBy: ctx.me, createdAt: now, updatedAt: now
      });
      _hrmWrite(T, r, { status: "Вакансію відкрито", recruiterLogin: recruiter, vacancyId: v.id,
        reviewedBy: ctx.me, reviewedAt: now, updatedAt: now });
      _hrmAudit(ctx.me, "vacancy", v.id, "create", "status", "", "Відкрита", r.number);
      ctx.notify(recruiter, "Вам призначено вакансію " + r.number, v.title + " · " + v.dept + "\nПозицій: " + v.slotsTotal);
      ctx.notify(r.authorLogin, "Заявку " + r.number + " погоджено", "Відкрито вакансію «" + v.title + "».");
      _hrmAudit(ctx.me, "request", r.id, "status", "status", prev, r.status, v.id);
      return { ok: true, id: r.id, status: r.status, vacancyId: v.id };
    } else {
      return { ok: false, err: "Невідома дія" };
    }
    _hrmAudit(ctx.me, "request", r.id, "status", "status", prev, r.status, String(p.returnComment || ""));
    return { ok: true, id: r.id, status: r.status };
  });
}

// ── Вакансії ──
function updateHrVacancy(id, data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const d = data || {};
    const V = ctx.t("HR_Vacancies");
    const v = V.rows.find(x => x.id === String(id || ""));
    const lv = v ? _hrmScope(ctx).vac[v.id] : null;
    if (!v || !lv) return { ok: false, err: HRM_NOT_FOUND };
    if (lv !== "full") return { ok: false, err: "Недостатньо прав" };
    const patch = {};
    const now = nowStr();

    if (d.status !== undefined && d.status !== v.status) {
      // "Закрита наймом" is never set by hand: the vacancy closes itself when the last slot
      // is filled (confirmCandidateStart) or when HR lowers slotsTotal to the filled count.
      if (d.status === "Закрита наймом")
        return { ok: false, err: "Вакансія закривається наймом автоматично, коли заповнено всі місця. Щоб закрити раніше, зменште кількість місць до вже заповнених" };
      const allowed = { "Відкрита": ["На паузі", "Скасована"], "На паузі": ["Відкрита", "Скасована"],
        "Чернетка": ["Відкрита", "Скасована"], "На погодженні": ["Відкрита", "Скасована"] };
      if (!(allowed[v.status] || []).includes(d.status))
        return { ok: false, err: "Перехід «" + v.status + "» → «" + d.status + "» недоступний" };
      if (d.status === "Скасована" && !ctx.isHr) return { ok: false, err: "Скасувати вакансію може лише HR" };
      patch.status = d.status;
      if (d.status === "Закрита наймом" || d.status === "Скасована") patch.closedAt = _hrmToday();
      if (d.status === "Відкрита") patch.closedAt = "";
    }
    if (d.recruiterLogin !== undefined) {
      if (!ctx.isHr) return { ok: false, err: "Змінити рекрутера може лише HR" };
      const rec = _hrmRequireUser(ctx, d.recruiterLogin, "Рекрутера", true);
      if (!rec) return { ok: false, err: "Призначте рекрутера" };
      if (rec !== _hrmLogin(v.recruiterLogin)) {
        patch.recruiterLogin = rec;
        ctx.notify(rec, "Вам призначено вакансію " + v.requestNumber, v.title + " · " + v.dept);
      }
    }
    if (d.interviewers !== undefined) patch.interviewers = _hrmLogins(d.interviewers).map(l => _hrmRequireUser(ctx, l, "Інтервʼюера"));
    if (d.stages !== undefined) patch.stages = _hrmValidateStages(d.stages, v.funnelType || v.type);
    if (d.kbLinks !== undefined) {
      const links = Array.isArray(d.kbLinks) ? d.kbLinks : _hrmJson(d.kbLinks, null);
      if (!Array.isArray(links)) return { ok: false, err: "Некоректний список матеріалів" };
      patch.kbLinks = links.slice(0, 50).map(x => (x && typeof x === "object")
        ? { title: String(x.title || "").substring(0, 200), recordId: String(x.recordId || "").substring(0, 50), url: x.url ? _hrmUrl(x.url, "матеріал") : "" }
        : { title: "", recordId: String(x || "").substring(0, 50), url: "" });
    }
    ["title", "priority", "salaryRange", "workFormat", "city"].forEach(k => {
      if (d[k] !== undefined && ctx.isHr) patch[k] = String(d[k] || "").trim();
    });
    if (d.desiredStartDate !== undefined && ctx.isHr) patch.desiredStartDate = _hrmDate(d.desiredStartDate, "Бажана дата виходу");
    if (d.slotsTotal !== undefined) {
      if (!ctx.isHr) return { ok: false, err: "Змінити кількість позицій може лише HR" };
      const n = Number(d.slotsTotal);
      if (!Number.isInteger(n) || n < 1 || n < v.slotsFilled) return { ok: false, err: "Кількість позицій не може бути меншою за вже закриті" };
      const waiting = ctx.t("HR_Onboarding").rows.filter(o => o.vacancyId === v.id && o.status === "Очікує виходу").length;
      if (n < (Number(v.slotsFilled) || 0) + waiting)
        return { ok: false, err: "Є кандидати, які очікують виходу (" + waiting + "). Спершу підтвердіть їхній вихід або скасуйте пребординг" };
      patch.slotsTotal = n;
      // All remaining slots are filled -> the vacancy is closed by hire on the date of the last actual start.
      const st = patch.status || v.status;
      if (n === (Number(v.slotsFilled) || 0) && (st === "Відкрита" || st === "На паузі")) {
        const last = ctx.t("HR_Onboarding").rows
          .filter(o => o.vacancyId === v.id && o.actualStartDate && o.status !== "Скасовано")
          .map(o => o.actualStartDate).sort().pop();
        patch.status = "Закрита наймом";
        patch.closedAt = last || _hrmToday();
      }
    }
    let reqUpdated = false;
    if (ctx.isHr && v.requestId) {
      const R = ctx.t("HR_Requests");
      const rRow = R.rows.find(x => x.id === v.requestId);
      if (rRow) {
        const rPatch = {};
        ["reason", "duties", "requirements", "conditions"].forEach(k => {
          if (d[k] !== undefined && String(d[k] || "").trim() !== String(rRow[k] || "")) rPatch[k] = String(d[k] || "").trim();
        });
        if (patch.city !== undefined && patch.city !== String(rRow.city || "")) rPatch.city = patch.city;
        if (patch.recruiterLogin !== undefined && patch.recruiterLogin !== _hrmLogin(rRow.recruiterLogin)) rPatch.recruiterLogin = patch.recruiterLogin;
        if (Object.keys(rPatch).length) {
          rPatch.updatedAt = now;
          _hrmWrite(R, rRow, rPatch);
          reqUpdated = true;
        }
      }
    }
    if (!Object.keys(patch).length && !reqUpdated) return { ok: true, id: v.id, status: v.status };
    const prevStatus = v.status;
    if (Object.keys(patch).length) {
      patch.updatedAt = now;
      _hrmWrite(V, v, patch);
    }
    _hrmAudit(ctx.me, "vacancy", v.id, prevStatus !== v.status ? "status" : "update",
      prevStatus !== v.status ? "status" : Object.keys(patch).filter(k => k !== "updatedAt").concat(reqUpdated ? ["brief"] : []).join(","),
      prevStatus !== v.status ? prevStatus : "", prevStatus !== v.status ? v.status : "", "");
    return { ok: true, id: v.id, status: v.status };
  });
}

// Власні етапи: можна перейменовувати, робити необовʼязковими та додавати проміжні;
// ключові етапи шаблону (старт, тригер онбордингу, вихід) лишаються обовʼязково.
function _hrmValidateStages(raw, type) {
  const list = Array.isArray(raw) ? raw : _hrmJson(raw, null);
  if (!Array.isArray(list) || !list.length) throw new Error("Некоректний список етапів");
  const tpl = _hrmBuiltinStages(type);
  const seen = {};
  const out = list.slice(0, 20).map(s => {
    const key = String(s && s.key || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    const name = String(s && s.name || "").trim().substring(0, 60);
    if (!key || !name || seen[key]) throw new Error("Некоректний або повторний етап: " + (name || key));
    seen[key] = true;
    const base = tpl.find(x => x.key === key) || {};
    const st = { key, name };
    if (s.optional === true || (s.optional === undefined && base.optional)) st.optional = true;
    if (base.triggersOnboarding) st.triggersOnboarding = true;
    if (base.hired) st.hired = true;
    return st;
  });
  tpl.filter(s => s.key === "new" || s.triggersOnboarding || s.hired).forEach(s => {
    if (!seen[s.key]) throw new Error("Етап «" + s.name + "» обовʼязковий");
  });
  if (out[0].key !== "new" || !out[out.length - 1].hired) throw new Error("Воронка має починатися етапом «Новий» і закінчуватися виходом");
  return out;
}

// HR edits the funnel template of a type; new vacancies copy it, existing vacancies keep their stages.
// stages: list of { key, name, optional } or null to restore the built-in template.
function saveHrmFunnelTemplate(type, stages, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr) return { ok: false, err: "Шаблони воронок налаштовує HR" };
    const t = String(type || "");
    if (!HRM_FUNNEL_TEMPLATES[t]) return { ok: false, err: "Невідомий тип воронки" };
    const props = PropertiesService.getScriptProperties();
    const before = _hrmFunnelTemplate(t).stages;
    let next = null;
    if (stages === null || stages === undefined || stages === "") props.deleteProperty(HRM_FUNNEL_TPL_PROP + t);
    else {
      next = _hrmValidateStages(stages, t);
      props.setProperty(HRM_FUNNEL_TPL_PROP + t, JSON.stringify(next));
    }
    if (_hrmFunnelOverrides) delete _hrmFunnelOverrides[t];
    const tpl = _hrmFunnelTemplate(t);
    _hrmAudit(ctx.me, "funnelTemplate", t, next ? "update" : "reset", "stages",
      JSON.stringify(before), JSON.stringify(tpl.stages), "");
    return { ok: true, template: tpl };
  });
}

// ── Кандидати ──
function _hrmFindDuplicates(ctx, phoneNorm, emailNorm, exceptId) {
  return ctx.t("HR_Candidates").rows.filter(c => c.id !== exceptId &&
    ((phoneNorm && c.phoneNorm === phoneNorm) || (emailNorm && c.emailNorm === emailNorm)));
}

// Підказка про дубль. Деталі — лише якщо викликач і так бачить кандидата повністю.
function checkCandidateDuplicate(phone, email, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    if (!ctx.isHr && !ctx.isRec) return { ok: false, err: "Недостатньо прав" };
    const pn = _hrmNormPhone(phone), en = _hrmNormEmail(email);
    if (!pn && !en) return { ok: true, duplicate: false, matches: [] };
    const sc = _hrmScope(ctx);
    const found = _hrmFindDuplicates(ctx, pn, en, "");
    const matches = found.filter(c => sc.cand[c.id] === "full").map(c => ({
      id: c.id, fullName: c.fullName, phone: c.phone, email: c.email,
      matchedBy: (pn && c.phoneNorm === pn) ? "phone" : "email",
      applications: ctx.t("HR_CandidateVacancies").rows.filter(a => a.candidateId === c.id && sc.app[a.id])
        .map(a => ({ id: a.id, vacancyId: a.vacancyId, stage: a.stage, selectionStatus: a.selectionStatus }))
    }));
    return { ok: true, duplicate: found.length > 0, matches, hiddenMatches: found.length - matches.length };
  });
}

function saveHrCandidate(data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr && !ctx.isRec) return { ok: false, err: "Недостатньо прав" };
    const d = data || {};
    const C = ctx.t("HR_Candidates");
    const now = nowStr();
    let c = d.id ? C.rows.find(x => x.id === String(d.id)) : null;
    if (d.id && (!c || _hrmScope(ctx).cand[c.id] !== "full")) return { ok: false, err: HRM_NOT_FOUND };

    const patch = {};
    if (d.fullName !== undefined) patch.fullName = String(d.fullName || "").trim().replace(/\s+/g, " ");
    if (d.phone !== undefined) {
      patch.phone = String(d.phone || "").trim();
      patch.phoneNorm = _hrmNormPhone(patch.phone);
      if (patch.phone && patch.phoneNorm.length < 10) return { ok: false, err: "Некоректний номер телефону" };
    }
    if (d.email !== undefined) {
      patch.email = String(d.email || "").trim();
      patch.emailNorm = _hrmNormEmail(patch.email);
      if (patch.email && !patch.emailNorm) return { ok: false, err: "Некоректний email" };
    }
    if (d.source !== undefined) patch.source = String(d.source || "").trim();
    if (d.comment !== undefined) patch.comment = String(d.comment || "");
    if (d.profileUrl !== undefined) patch.profileUrl = _hrmUrl(d.profileUrl, "профіль");
    if (d.resumeUrl !== undefined) patch.resumeUrl = _hrmUrl(d.resumeUrl, "резюме");
    if (d.recruiterLogin !== undefined) {
      if (!ctx.isHr) return { ok: false, err: "Змінити рекрутера може лише HR" };
      patch.recruiterLogin = _hrmRequireUser(ctx, d.recruiterLogin, "Рекрутера", true);
    }

    const next = Object.assign({}, c || {}, patch);
    if (!next.fullName) return { ok: false, err: "Вкажіть ПІБ кандидата" };
    if (!next.phoneNorm && !next.emailNorm) return { ok: false, err: "Вкажіть телефон або email" };
    const dups = _hrmFindDuplicates(ctx, patch.phoneNorm, patch.emailNorm, c ? c.id : "");
    if (dups.length && d.allowDuplicate !== true) {
      const sc = _hrmScope(ctx);
      return { ok: false, duplicate: true, err: "Схоже, такий кандидат уже є в базі",
        matches: dups.filter(x => sc.cand[x.id] === "full").map(x => ({ id: x.id, fullName: x.fullName })),
        hiddenMatches: dups.filter(x => sc.cand[x.id] !== "full").length };
    }

    if (!c) {
      c = _hrmInsert(C, Object.assign({ id: _hrmUid("CND"), recruiterLogin: ctx.isRec ? ctx.me : "",
        createdBy: ctx.me, createdAt: now }, next, { updatedAt: now }));
      _hrmAudit(ctx.me, "candidate", c.id, "create", "", "", "", c.fullName);
    } else {
      next.updatedAt = now;
      _hrmWrite(C, c, next);
      _hrmAudit(ctx.me, "candidate", c.id, "update", Object.keys(patch).join(","), "", "", "");
    }
    if (d.vacancyId) {
      const res = _hrmAttach(ctx, c, String(d.vacancyId));
      if (res.ok === false) return res;
      return { ok: true, id: c.id, applicationId: res.id };
    }
    return { ok: true, id: c.id };
  });
}

function _hrmAttach(ctx, c, vacancyId) {
  const sc = _hrmScope(ctx);
  const v = ctx.t("HR_Vacancies").rows.find(x => x.id === vacancyId);
  if (!v || sc.vac[v.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
  if (v.status !== "Відкрита") return { ok: false, err: "Вакансія не відкрита (статус «" + v.status + "»)" };
  const A = ctx.t("HR_CandidateVacancies");
  const existing = A.rows.find(a => a.candidateId === c.id && a.vacancyId === v.id && a.selectionStatus === "В роботі");
  if (existing) return { ok: true, id: existing.id, existing: true };
  const now = nowStr();
  const stages = _hrmVacStages(v);
  const a = _hrmInsert(A, {
    id: _hrmUid("APP"), candidateId: c.id, vacancyId: v.id, stage: stages[0].key, prevStage: "",
    stageChangedAt: now, stageChangedBy: ctx.me, selectionStatus: "В роботі", interviewers: [],
    createdBy: ctx.me, createdAt: now, updatedAt: now
  });
  ctx._scope = null;
  _hrmAudit(ctx.me, "application", a.id, "create", "stage", "", a.stage, c.id + " → " + v.id);
  return { ok: true, id: a.id };
}

function attachCandidateToVacancy(candidateId, vacancyId, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr && !ctx.isRec) return { ok: false, err: "Недостатньо прав" };
    const c = ctx.t("HR_Candidates").rows.find(x => x.id === String(candidateId || ""));
    if (!c || _hrmScope(ctx).cand[c.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
    return _hrmAttach(ctx, c, String(vacancyId || ""));
  });
}

// Застосунок (кандидат у вакансії) з перевіркою рівня доступу.
function _hrmApp(ctx, appId, needFull) {
  const a = ctx.t("HR_CandidateVacancies").rows.find(x => x.id === String(appId || ""));
  const sc = _hrmScope(ctx);
  const lv = a ? sc.app[a.id] : null;
  if (!a || !lv) throw new Error(HRM_NOT_FOUND);
  if (needFull && lv !== "full") throw new Error("Недостатньо прав");
  const v = sc.vacById[a.vacancyId];
  const c = ctx.t("HR_Candidates").rows.find(x => x.id === a.candidateId);
  if (!v || !c) throw new Error(HRM_NOT_FOUND);
  return { a, v, c, level: lv };
}

const HRM_APP_EXTRA = _hrmDeepFreeze(["salaryExpectation", "screeningResult", "interviewAt", "testTask", "testDeadline",
  "testResult", "offerSentAt", "offerStatus", "offerTerms", "plannedStartDate", "nextAction", "nextActionDue"]);

function _hrmAppPatch(ctx, extra) {
  const e = extra || {};
  const patch = {};
  HRM_APP_EXTRA.forEach(k => {
    if (e[k] === undefined) return;
    if (k === "plannedStartDate" || k === "testDeadline" || k === "nextActionDue") patch[k] = _hrmDate(e[k], k);
    else if (k === "interviewAt") patch[k] = e[k] ? (_cellIso(e[k], false) || (() => { throw new Error("Некоректна дата співбесіди"); })()) : "";
    else patch[k] = String(e[k] === null ? "" : e[k]).trim();
  });
  if (e.interviewers !== undefined) patch.interviewers = _hrmLogins(e.interviewers).map(l => _hrmRequireUser(ctx, l, "Інтервʼюера"));
  return patch;
}

function moveCandidateStage(appId, toStage, extraData, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const { a, v, c } = _hrmApp(ctx, appId, true);
    if (a.selectionStatus !== "В роботі") return { ok: false, err: "Відбір по кандидату вже завершено" };
    if (["Відкрита", "На паузі"].indexOf(v.status) === -1) return { ok: false, err: "Вакансія не активна (статус «" + v.status + "»)" };
    const stages = _hrmVacStages(v);
    const cur = _hrmStage(stages, a.stage) || { idx: 0, st: stages[0] };
    const to = _hrmStage(stages, toStage);
    if (!to) return { ok: false, err: "Невідомий етап: " + toStage };
    if (to.st.hired) return { ok: false, err: "Вихід на роботу підтверджується окремо (confirmCandidateStart)" };
    for (let i = cur.idx + 1; i < to.idx; i++) {
      if (!stages[i].optional) return { ok: false, err: "Не можна пропустити етап «" + stages[i].name + "»" };
    }
    const extra = extraData || {};
    const patch = _hrmAppPatch(ctx, extra);
    const A = ctx.t("HR_CandidateVacancies");
    const now = nowStr();
    const fromKey = a.stage;
    if (to.st.key !== fromKey) Object.assign(patch, { prevStage: fromKey, stage: to.st.key, stageChangedAt: now, stageChangedBy: ctx.me });
    if (to.st.triggersOnboarding) {
      const planned = patch.plannedStartDate !== undefined ? patch.plannedStartDate : a.plannedStartDate;
      if (!planned) return { ok: false, err: "Вкажіть плановану дату виходу" };
      if (patch.offerStatus === undefined && v.type === "expert") patch.offerStatus = "Прийнято";
    }
    const prevInterviewers = _hrmLogins(a.interviewers);
    patch.updatedAt = now;
    _hrmWrite(A, a, patch);
    if (to.st.key !== fromKey) _hrmAudit(ctx.me, "application", a.id, "stage", "stage", fromKey, to.st.key, String(extra.comment || ""));

    // Запит фідбеку новим інтервʼюерам
    const newInterviewers = _hrmLogins(a.interviewers).filter(l => prevInterviewers.indexOf(l) === -1);
    if (newInterviewers.length) {
      ctx.notify(newInterviewers, "Потрібен ваш фідбек: " + c.fullName,
        v.title + " (" + v.requestNumber + ")" + (a.interviewAt ? "\nСпівбесіда: " + a.interviewAt : ""));
    }
    let onboardingId = a.onboardingId || "";
    let onboardingCancelled = false;
    if (to.st.triggersOnboarding) {
      const onb = _hrmUpsertOnboarding(ctx, a, v, c, extra);
      onboardingId = onb.id;
    } else if (onboardingId) {
      // Moved back before the onboarding trigger (e.g. the offer is renegotiated):
      // the pre-boarding card is cancelled so its tasks and reminders stop.
      const trig = stages.findIndex(s => s.triggersOnboarding);
      const onb = ctx.t("HR_Onboarding").rows.find(o => o.id === onboardingId);
      if (trig !== -1 && to.idx < trig && onb && onb.status === "Очікує виходу") {
        _hrmCancelOnboarding(ctx, onb, "Кандидата повернуто на етап «" + to.st.name + "»", false);
        _hrmWrite(A, a, { onboardingId: "" });
        ctx._scope = null;
        onboardingId = "";
        onboardingCancelled = true;
      }
    }
    // The updated row lets the client patch its state without reloading the bootstrap.
    return { ok: true, id: a.id, stage: a.stage, prevStage: a.prevStage, onboardingId, onboardingCancelled,
      application: _hrmMaskApp(a, "full") };
  });
}

function saveInterviewFeedback(appId, feedback, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const { a, v, c, level } = _hrmApp(ctx, appId, false);
    const canFb = level === "full" || _hrmLogin(v.customerLogin) === ctx.me ||
      _hrmLogins(v.interviewers).indexOf(ctx.me) !== -1 || _hrmLogins(a.interviewers).indexOf(ctx.me) !== -1;
    if (!canFb) return { ok: false, err: "Недостатньо прав" };
    const f = feedback || {};
    const patch = {};
    if (f.managerScore !== undefined && f.managerScore !== "") {
      const n = Number(f.managerScore);
      if (!Number.isInteger(n) || n < 1 || n > 5) return { ok: false, err: "Оцінка має бути від 1 до 5" };
      patch.managerScore = String(n);
    }
    if (f.managerFeedback !== undefined) patch.managerFeedback = String(f.managerFeedback || "").trim();
    if (level === "full") {
      ["testResult", "screeningResult", "interviewAt"].forEach(k => { if (f[k] !== undefined) Object.assign(patch, _hrmAppPatch(ctx, { [k]: f[k] })); });
    }
    if (!Object.keys(patch).length) return { ok: false, err: "Немає даних для збереження" };
    patch.updatedAt = nowStr();
    _hrmWrite(ctx.t("HR_CandidateVacancies"), a, patch);
    _hrmAudit(ctx.me, "application", a.id, "feedback", "managerScore", "", patch.managerScore || "", "");
    if (level !== "full" && v.recruiterLogin) {
      ctx.notify(v.recruiterLogin, "Новий фідбек по кандидату " + c.fullName,
        v.title + (patch.managerScore ? "\nОцінка: " + patch.managerScore + "/5" : ""));
    }
    return { ok: true, id: a.id };
  });
}

// ── Candidate interaction log (HR_CandidateNotes) ──
const HRM_NOTE_TYPES = _hrmDeepFreeze(["Дзвінок", "Повідомлення", "Зустріч", "Нотатка"]);
const HRM_NOTE_MAX_LEN = 5000;
const HRM_NOTE_AUTHOR_DELETE_MS = 24 * 60 * 60 * 1000;

// Notes are private candidate data: visible only with "full" access to the candidate.
// A note bound to an application additionally needs "full" access to that application,
// unless the caller owns the profile (HR, the candidate's recruiter or creator).
function _hrmNoteVisible(ctx, sc, c, n) {
  if (!c || sc.cand[c.id] !== "full") return false;
  if (!n.applicationId || sc.app[n.applicationId] === "full") return true;
  return ctx.isHr || (ctx.isRec && (_hrmLogin(c.createdBy) === ctx.me || _hrmLogin(c.recruiterLogin) === ctx.me));
}

function _hrmCandidateNotes(ctx, sc, c) {
  if (!c || sc.cand[c.id] !== "full") return [];
  return ctx.t("HR_CandidateNotes").rows
    .filter(n => n.candidateId === c.id && _hrmNoteVisible(ctx, sc, c, n))
    .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
}

// "yyyy-MM-dd HH:mm[:ss]" (Kyiv wall time, as written by nowStr) -> epoch ms; NaN if unparseable.
function _hrmTsMs(v) {
  if (v instanceof Date) return v.getTime();
  const m = String(v || "").match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})(?::(\d{2}))?/);
  if (!m) return NaN;
  try { return Utilities.parseDate(m[1] + " " + m[2] + ":" + (m[3] || "00"), TZ, "yyyy-MM-dd HH:mm:ss").getTime(); }
  catch(_) { return NaN; }
}

function addCandidateNote(candidateId, data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const c = ctx.t("HR_Candidates").rows.find(x => x.id === String(candidateId || ""));
    if (!c || sc.cand[c.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
    const d = data || {};
    const type = String(d.type || "Нотатка").trim();
    if (HRM_NOTE_TYPES.indexOf(type) === -1) return { ok: false, err: "Невідомий тип взаємодії: " + type };
    const text = String(d.text || "").trim();
    if (!text) return { ok: false, err: "Введіть текст нотатки" };
    if (text.length > HRM_NOTE_MAX_LEN) return { ok: false, err: "Текст задовгий (максимум " + HRM_NOTE_MAX_LEN + " символів)" };
    let applicationId = "";
    if (d.applicationId) {
      const a = ctx.t("HR_CandidateVacancies").rows.find(x => x.id === String(d.applicationId) && x.candidateId === c.id);
      if (!a || sc.app[a.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
      applicationId = a.id;
    }
    const now = nowStr();
    const n = _hrmInsert(ctx.t("HR_CandidateNotes"), {
      id: _hrmUid("CNT"), candidateId: c.id, applicationId, type, text,
      authorLogin: ctx.me, createdAt: now, updatedAt: now
    });
    _hrmAudit(ctx.me, "candidateNote", n.id, "create", "type", "", type, c.id + (applicationId ? " → " + applicationId : ""));
    return { ok: true, id: n.id, note: _hrmPublic(n) };
  });
}

// HR may delete any visible note; the author only within 24 hours of creation.
function deleteCandidateNote(noteId, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const N = ctx.t("HR_CandidateNotes");
    const n = N.rows.find(x => x.id === String(noteId || ""));
    const c = n ? ctx.t("HR_Candidates").rows.find(x => x.id === n.candidateId) : null;
    if (!n || !_hrmNoteVisible(ctx, sc, c, n)) return { ok: false, err: HRM_NOT_FOUND };
    if (!ctx.isHr) {
      if (_hrmLogin(n.authorLogin) !== ctx.me) return { ok: false, err: "Видалити нотатку може лише її автор або HR" };
      const ms = _hrmTsMs(n.createdAt);
      if (isNaN(ms) || Date.now() - ms > HRM_NOTE_AUTHOR_DELETE_MS)
        return { ok: false, err: "Автор може видалити нотатку лише протягом 24 годин після створення" };
    }
    N.sheet.deleteRow(n._row);
    N.rows = N.rows.filter(x => x !== n);
    N.rows.forEach(x => { if (x._row > n._row) x._row--; });
    _hrmAudit(ctx.me, "candidateNote", n.id, "delete", "type", n.type, "", c.id + ": " + n.text);
    return { ok: true, id: n.id };
  });
}

function closeCandidateSelection(appId, closeReason, closeComment, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const { a } = _hrmApp(ctx, appId, true);
    if (a.selectionStatus !== "В роботі") return { ok: false, err: "Відбір по кандидату вже завершено" };
    if (HRM_CLOSE_REASONS.indexOf(closeReason) === -1) return { ok: false, err: "Оберіть причину закриття" };
    const onb = a.onboardingId ? ctx.t("HR_Onboarding").rows.find(o => o.id === a.onboardingId) : null;
    if (onb && onb.status === "На адаптації") return { ok: false, err: "Кандидат уже вийшов на роботу" };
    const now = nowStr();
    _hrmWrite(ctx.t("HR_CandidateVacancies"), a, { selectionStatus: "Відбір завершено", closeReason,
      closeComment: String(closeComment || "").trim(), updatedAt: now });
    _hrmAudit(ctx.me, "application", a.id, "close", "selectionStatus", "В роботі", "Відбір завершено", closeReason);
    if (onb && onb.status === "Очікує виходу") _hrmCancelOnboarding(ctx, onb, closeReason + (closeComment ? ": " + closeComment : ""), false);
    return { ok: true, id: a.id };
  });
}

const HRM_RESUME_MIME = _hrmDeepFreeze(["application/pdf", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/rtf", "text/rtf",
  "application/vnd.oasis.opendocument.text", "image/jpeg", "image/png", "text/plain"]);

function uploadHrResume(candidateId, fileName, base64Data, mimeType, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr && !ctx.isRec) return { ok: false, err: "Недостатньо прав" };
    const C = ctx.t("HR_Candidates");
    const c = C.rows.find(x => x.id === String(candidateId || ""));
    if (!c || _hrmScope(ctx).cand[c.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
    const mime = String(mimeType || "application/octet-stream").toLowerCase();
    if (HRM_RESUME_MIME.indexOf(mime) === -1) return { ok: false, err: "Непідтримуваний тип файлу резюме" };
    const b64 = String(base64Data || "");
    if (!b64) return { ok: false, err: "Порожній файл" };
    if (b64.length > 14 * 1024 * 1024) return { ok: false, err: "Файл завеликий (максимум 10 МБ)" };
    const name = _hrmFileName(fileName, "resume");
    const blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, c.id + "_" + name);
    const file = _hrmFilesFolder().createFile(blob);
    // Як і файли задач: доступ за посиланням; саме посилання бачать лише HR і рекрутер (маскування).
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const prevId = c.resumeFileId;
    _hrmWrite(C, c, { resumeUrl: file.getUrl(), resumeFileId: file.getId(), updatedAt: nowStr() });
    if (prevId && prevId !== c.resumeFileId) { try { DriveApp.getFileById(prevId).setTrashed(true); } catch(_) {} }
    _hrmAudit(ctx.me, "candidate", c.id, "resume", "resumeFileId", prevId, c.resumeFileId, name);
    return { ok: true, id: c.id, resumeUrl: c.resumeUrl };
  });
}

function _hrmFileName(fileName, fallback) {
  return String(fileName || fallback).replace(/[\\/:*?"<>|]+/g, "_").substring(0, 150);
}

function _hrmFilesFolder() {
  const fl = DriveApp.getFoldersByName("RamPuls_HRM_Resumes");
  return fl.hasNext() ? fl.next() : DriveApp.createFolder("RamPuls_HRM_Resumes");
}

// ── Candidate documents (HR_CandidateFiles) ──
const HRM_FILE_KINDS = _hrmDeepFreeze(["Медкнижка", "Диплом / сертифікат", "Портфоліо", "Інше"]);
const HRM_OFFER_FILE_KIND = "Офер";
const HRM_FILE_MAX_PER_CANDIDATE = 30;

function _hrmFileVisible(ctx, sc, c, f) {
  if (!c || sc.cand[c.id] !== "full") return false;
  return !f.applicationId || sc.app[f.applicationId] === "full";
}

function _hrmCandidateFiles(ctx, sc, c) {
  if (!c || sc.cand[c.id] !== "full") return [];
  return ctx.t("HR_CandidateFiles").rows
    .filter(f => f.candidateId === c.id && _hrmFileVisible(ctx, sc, c, f))
    .sort((x, y) => String(y.uploadedAt).localeCompare(String(x.uploadedAt)));
}

// One file per call: the client sends several files one after another (each up to 10 MB).
// When applicationId is provided, the file is attached to that application's offer (kind = "Офер").
function uploadHrCandidateFile(candidateId, fileName, base64Data, mimeType, kind, applicationId, callerLogin) {
  if (callerLogin === undefined) { callerLogin = applicationId; applicationId = ""; }
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr && !ctx.isRec) return { ok: false, err: "Недостатньо прав" };
    const sc = _hrmScope(ctx);
    const c = ctx.t("HR_Candidates").rows.find(x => x.id === String(candidateId || ""));
    if (!c || sc.cand[c.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
    let appId = String(applicationId || "").trim();
    if (appId) {
      const a = ctx.t("HR_CandidateVacancies").rows.find(x => x.id === appId && x.candidateId === c.id);
      if (!a || sc.app[a.id] !== "full") return { ok: false, err: HRM_NOT_FOUND };
      appId = a.id;
    }
    const k = String(kind || (appId ? HRM_OFFER_FILE_KIND : "Інше")).trim();
    if (appId) {
      if (k !== HRM_OFFER_FILE_KIND) return { ok: false, err: "Невідомий тип документа: " + k };
    } else if (HRM_FILE_KINDS.indexOf(k) === -1) {
      return { ok: false, err: "Невідомий тип документа: " + k };
    }
    const mime = String(mimeType || "application/octet-stream").toLowerCase();
    if (HRM_RESUME_MIME.indexOf(mime) === -1) return { ok: false, err: "Непідтримуваний тип файлу" };
    const b64 = String(base64Data || "");
    if (!b64) return { ok: false, err: "Порожній файл" };
    if (b64.length > 14 * 1024 * 1024) return { ok: false, err: "Файл завеликий (максимум 10 МБ)" };
    const F = ctx.t("HR_CandidateFiles");
    if (F.rows.filter(f => f.candidateId === c.id).length >= HRM_FILE_MAX_PER_CANDIDATE)
      return { ok: false, err: "У кандидата вже " + HRM_FILE_MAX_PER_CANDIDATE + " документів. Видаліть зайві" };
    const name = _hrmFileName(fileName, "document");
    const file = _hrmFilesFolder().createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, c.id + "_" + name));
    // Same as the resume: link access, but the link itself is shown only with "full" access.
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const f = _hrmInsert(F, {
      id: _hrmUid("CFL"), candidateId: c.id, kind: k, fileName: name, fileUrl: file.getUrl(),
      driveFileId: file.getId(), mimeType: mime, uploadedBy: ctx.me, uploadedAt: nowStr(),
      applicationId: appId
    });
    _hrmAudit(ctx.me, appId ? "application" : "candidate", appId || c.id, "file", "kind", "", k, name);
    return { ok: true, id: f.id, file: _hrmPublic(f) };
  });
}

// HR may delete any document of a candidate they see; others only the files they uploaded.
function deleteHrCandidateFile(fileId, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const sc = _hrmScope(ctx);
    const F = ctx.t("HR_CandidateFiles");
    const f = F.rows.find(x => x.id === String(fileId || ""));
    const c = f ? ctx.t("HR_Candidates").rows.find(x => x.id === f.candidateId) : null;
    if (!f || !c || !_hrmFileVisible(ctx, sc, c, f)) return { ok: false, err: HRM_NOT_FOUND };
    if (!ctx.isHr && _hrmLogin(f.uploadedBy) !== ctx.me)
      return { ok: false, err: "Видалити документ може лише той, хто його завантажив, або HR" };
    F.sheet.deleteRow(f._row);
    F.rows = F.rows.filter(x => x !== f);
    F.rows.forEach(x => { if (x._row > f._row) x._row--; });
    if (f.driveFileId) { try { DriveApp.getFileById(f.driveFileId).setTrashed(true); } catch(_) {} }
    _hrmAudit(ctx.me, f.applicationId ? "application" : "candidate", f.applicationId || c.id, "fileDelete", "kind", f.kind, "", f.fileName);
    return { ok: true, id: f.id };
  });
}

// ── Онбординг ──
function _hrmTemplateRow(ctx, id) {
  return ctx.t("HR_ChecklistTemplates").rows.find(tp => tp.id === id) || null;
}

// Шаблон: явно обраний → за назвою посади → позначений за замовчуванням → CLT-DEFAULT → вбудований.
function _hrmPickTemplate(ctx, templateId, position) {
  const rows = ctx.t("HR_ChecklistTemplates").rows.filter(tp => tp.active !== false);
  let tp = null;
  if (templateId) {
    tp = rows.find(x => x.id === templateId);
    if (!tp) throw new Error("Шаблон чекліста не знайдено або неактивний");
  }
  const pos = _hrmNormName(position);
  if (!tp && pos) tp = rows.find(x => x.position && _hrmNormName(x.position) === pos);
  if (!tp) tp = rows.find(x => x.isDefault && x.id !== HRM_DEFAULT_CHECKLIST_ID) || rows.find(x => x.id === HRM_DEFAULT_CHECKLIST_ID);
  if (!tp) return { id: HRM_DEFAULT_CHECKLIST_ID, items: _hrmClone(HRM_DEFAULT_CHECKLIST.items) };
  const items = _hrmJson(tp.items, []);
  return { id: tp.id, items: Array.isArray(items) ? items : [] };
}

function _hrmTemplateItems(ctx, templateId) {
  const tp = _hrmTemplateRow(ctx, templateId);
  if (tp) { const it = _hrmJson(tp.items, []); return Array.isArray(it) ? it : []; }
  return templateId === HRM_DEFAULT_CHECKLIST_ID ? _hrmClone(HRM_DEFAULT_CHECKLIST.items) : [];
}

function _hrmAssigneeFor(role, onb, vac, ctx) {
  switch (role) {
    case "Керівник": return onb.managerLogin || "";
    case "Наставник": return onb.mentorLogin || "";
    case "Новачок": return onb.employeeLogin || "";
    case "Системний адміністратор": return _hrmLogin(cfg("HRM_SYSADMIN_LOGIN"));
    case "HR": return ctx.isHr ? ctx.me : _hrmLogin(vac && vac.recruiterLogin);
    default: return "";
  }
}

// Ідемпотентно створює/оновлює ОДНУ картку онбордингу на кандидата у вакансії.
// Повторне збереження або зміна дати не дублює задачі: зсуваються дедлайни відкритих шаблонних задач.
function _hrmUpsertOnboarding(ctx, a, v, c, extra) {
  const O = ctx.t("HR_Onboarding");
  const K = ctx.t("HR_OnboardingTasks");
  const e = extra || {};
  const now = nowStr();
  const planned = a.plannedStartDate;
  let onb = O.rows.find(o => o.candidateVacancyId === a.id && o.status !== "Скасовано");
  const people = {};
  if (e.managerLogin !== undefined) people.managerLogin = _hrmRequireUser(ctx, e.managerLogin, "Керівника");
  if (e.mentorLogin !== undefined) people.mentorLogin = _hrmRequireUser(ctx, e.mentorLogin, "Наставника");
  if (e.employeeLogin !== undefined) people.employeeLogin = _hrmRequireUser(ctx, e.employeeLogin, "Новачка");

  if (onb) {
    if (onb.status !== "Очікує виходу") return onb;
    const before = { managerLogin: onb.managerLogin, mentorLogin: onb.mentorLogin, employeeLogin: onb.employeeLogin };
    const oldPlanned = onb.plannedStartDate;
    _hrmWrite(O, onb, Object.assign({ plannedStartDate: planned, checkpointDate: _hrmAddDays(planned, 29), updatedAt: now }, people));
    _hrmRescheduleTasks(ctx, onb, oldPlanned, planned, before, v);
    if (a.onboardingId !== onb.id) _hrmWrite(ctx.t("HR_CandidateVacancies"), a, { onboardingId: onb.id });
    _hrmAudit(ctx.me, "onboarding", onb.id, "update", "plannedStartDate", "", planned, "");
    return onb;
  }

  const tpl = _hrmPickTemplate(ctx, e.templateId, v.title);
  onb = _hrmInsert(O, Object.assign({
    id: _hrmUid("ONB"), candidateVacancyId: a.id, candidateId: c.id, vacancyId: v.id,
    fullName: c.fullName, position: v.title, dept: v.dept, location: v.facilityName || v.city,
    managerLogin: _hrmLogin(v.customerLogin), mentorLogin: "", employeeLogin: "",
    templateId: tpl.id, status: "Очікує виходу", plannedStartDate: planned, actualStartDate: "",
    checkpointDate: _hrmAddDays(planned, 29), completedAt: "", result: "", cancelReason: "",
    createdBy: ctx.me, createdAt: now, updatedAt: now
  }, people));
  tpl.items.forEach((it, i) => {
    _hrmInsert(K, {
      id: _hrmUid("OBT"), onboardingId: onb.id, block: it.block, sortOrder: i + 1,
      title: it.title, description: it.description || "", assigneeRole: it.assigneeRole,
      assigneeLogin: _hrmAssigneeFor(it.assigneeRole, onb, v, ctx),
      deadline: _hrmAddDays(planned, it.offsetDays), status: "Заплановано", required: it.required !== false,
      kbRecordId: it.kbRecordId || "", comment: "", templateItemId: it.id, completedAt: "", completedBy: "",
      createdAt: now, updatedAt: now
    });
  });
  _hrmWrite(ctx.t("HR_CandidateVacancies"), a, { onboardingId: onb.id });
  ctx._scope = null;
  _hrmAudit(ctx.me, "onboarding", onb.id, "create", "status", "", onb.status, a.id);
  const title = (v.type === "mass" ? "Вихід погоджено: " : "Офер прийнято: ") + c.fullName;
  const body = v.title + " · " + v.dept + "\nПланова дата виходу: " + _fmtDateUA(planned);
  ctx.notify([...new Set([onb.managerLogin, onb.mentorLogin, v.recruiterLogin].concat(_hrmHrLogins(ctx)).map(_hrmLogin).filter(Boolean))], title, body);
  return onb;
}

// Days between two yyyy-MM-dd dates (b - a); null when either date is invalid.
function _hrmDaysBetween(a, b) {
  const p = x => { const m = String(x || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
  const d = (p(b) - p(a)) / 86400000;
  return isFinite(d) ? Math.round(d) : null;
}

// Moves open task deadlines by the same number of days as the base date moved
// (oldBase -> newBase), so deadlines edited by hand keep their offset instead of
// being reset to the template. Also fills role-based assignees when the person changed.
// Without a valid oldBase, template tasks fall back to template offsets from newBase.
function _hrmRescheduleTasks(ctx, onb, oldBase, newBase, before, v) {
  const K = ctx.t("HR_OnboardingTasks");
  const delta = _hrmDaysBetween(oldBase, newBase);
  let byItem = null;
  if (delta === null) {
    byItem = {};
    _hrmTemplateItems(ctx, onb.templateId).forEach(it => { byItem[it.id] = it; });
  }
  const roleField = { "Керівник": "managerLogin", "Наставник": "mentorLogin", "Новачок": "employeeLogin" };
  K.rows.filter(tk => tk.onboardingId === onb.id && tk.status === "Заплановано").forEach(tk => {
    const patch = {};
    let dl = "";
    if (delta !== null) {
      if (delta && tk.deadline) dl = _hrmAddDays(tk.deadline, delta);
    } else {
      const it = byItem[tk.templateItemId];
      if (it) dl = _hrmAddDays(newBase, it.offsetDays);
    }
    if (dl && dl !== tk.deadline) patch.deadline = dl;
    const f = roleField[tk.assigneeRole];
    if (f && before && onb[f] !== before[f] && (!tk.assigneeLogin || tk.assigneeLogin === before[f])) patch.assigneeLogin = onb[f];
    if (Object.keys(patch).length) { patch.updatedAt = nowStr(); _hrmWrite(K, tk, patch); }
  });
}

function _hrmResolveOnboarding(ctx, idOrApp) {
  const id = String(idOrApp || "");
  const O = ctx.t("HR_Onboarding");
  return O.rows.find(o => o.id === id) ||
    O.rows.filter(o => o.candidateVacancyId === id).sort((x, y) => (x.status === "Скасовано") - (y.status === "Скасовано"))[0] || null;
}

function _hrmOnbAccess(ctx, onb, needFull) {
  const lv = onb ? _hrmScope(ctx).onb[onb.id] : null;
  if (!onb || !lv) throw new Error(HRM_NOT_FOUND);
  if (needFull === "full" && lv !== "full") throw new Error("Недостатньо прав");
  if (needFull === "manage" && lv !== "full" && !(lv === "mgr" && _hrmLogin(onb.managerLogin) === ctx.me))
    throw new Error("Недостатньо прав");
  return lv;
}

function confirmCandidateStart(appIdOrOnboardingId, actualDate, createEmployeeFlag, callerLogin) {
  const res = _hrmTx(callerLogin, ctx => {
    const onb = _hrmResolveOnboarding(ctx, appIdOrOnboardingId);
    if (!onb) {
      const app = ctx.t("HR_CandidateVacancies").rows.find(a => a.id === String(appIdOrOnboardingId || ""));
      if (app && _hrmScope(ctx).app[app.id]) return { ok: false, err: "Спершу переведіть кандидата на етап «Офер прийнято» / «Вихід погоджено»" };
      return { ok: false, err: HRM_NOT_FOUND };
    }
    _hrmOnbAccess(ctx, onb, "full");
    // ТЗ: "HR підтверджує фактичну дату виходу" - the recruiter only manages the planned date.
    if (!ctx.isHr) return { ok: false, err: "Фактичний вихід на роботу підтверджує HR" };
    if (onb.status !== "Очікує виходу") return { ok: false, err: "Картка онбордингу в статусі «" + onb.status + "»" };
    const date = actualDate ? _hrmDate(actualDate, "Фактична дата виходу") : _hrmToday();
    const A = ctx.t("HR_CandidateVacancies"), V = ctx.t("HR_Vacancies"), O = ctx.t("HR_Onboarding");
    const a = A.rows.find(x => x.id === onb.candidateVacancyId);
    const v = V.rows.find(x => x.id === onb.vacancyId);
    if (!a || !v) return { ok: false, err: HRM_NOT_FOUND };
    const now = nowStr();

    const oldPlanned = onb.plannedStartDate;
    _hrmWrite(O, onb, { status: "На адаптації", actualStartDate: date, checkpointDate: _hrmAddDays(date, 29), updatedAt: now });
    _hrmRescheduleTasks(ctx, onb, oldPlanned, date, null, v);
    const stages = _hrmVacStages(v);
    const hired = stages.find(s => s.hired) || stages[stages.length - 1];
    const prevStage = a.stage;
    _hrmWrite(A, a, { prevStage, stage: hired.key, stageChangedAt: now, stageChangedBy: ctx.me,
      selectionStatus: "Найнято", actualStartDate: date, updatedAt: now });
    _hrmAudit(ctx.me, "application", a.id, "stage", "stage", prevStage, hired.key, "start " + date);

    const filled = (Number(v.slotsFilled) || 0) + 1;
    const total = Number(v.slotsTotal) || 1;
    const vPatch = { slotsFilled: filled, updatedAt: now };
    if (filled >= total && v.status !== "Закрита наймом") { vPatch.status = "Закрита наймом"; vPatch.closedAt = date; }
    const prevVacStatus = v.status;
    _hrmWrite(V, v, vPatch);
    _hrmAudit(ctx.me, "vacancy", v.id, "slot", "slotsFilled", String(filled - 1), String(filled), onb.id);
    if (prevVacStatus !== v.status) _hrmAudit(ctx.me, "vacancy", v.id, "status", "status", prevVacStatus, v.status, "");
    _hrmAudit(ctx.me, "onboarding", onb.id, "status", "status", "Очікує виходу", "На адаптації", date);

    ctx.notify([onb.managerLogin, onb.mentorLogin], "Новий співробітник вийшов: " + onb.fullName,
      onb.position + " · " + onb.dept + "\nДата виходу: " + _fmtDateUA(date));

    const out = { ok: true, onboardingId: onb.id, applicationId: a.id, vacancyId: v.id,
      slotsFilled: v.slotsFilled, slotsTotal: v.slotsTotal, vacancyStatus: v.status };
    if (createEmployeeFlag === true) {
      if (!ctx.isHr) out.employeeErr = "Картку співробітника може створити лише HR";
      else {
        const c = ctx.t("HR_Candidates").rows.find(x => x.id === onb.candidateId) || {};
        out._employee = { fullName: onb.fullName, dept: onb.dept, position: onb.position, phone: c.phone || "",
          email: c.email || "", city: onb.location || v.city || "", startDate: date };
      }
    }
    return out;
  });
  // Картку співробітника створюємо після звільнення лока (saveEmployee бере власний лок).
  if (res && res.ok && res._employee) {
    const emp = saveEmployee(res._employee, callerLogin);
    if (emp && emp.ok) res.employeeId = emp.id; else res.employeeErr = (emp && emp.err) || "Не вдалося створити картку";
  }
  if (res) delete res._employee;
  return res;
}

function _hrmCancelOnboarding(ctx, onb, reason, touchApp) {
  const now = nowStr();
  const K = ctx.t("HR_OnboardingTasks");
  _hrmWrite(ctx.t("HR_Onboarding"), onb, { status: "Скасовано", cancelReason: reason, updatedAt: now });
  K.rows.filter(tk => tk.onboardingId === onb.id && tk.status === "Заплановано")
    .forEach(tk => _hrmWrite(K, tk, { status: "Скасовано", comment: (tk.comment ? tk.comment + "\n" : "") + "Скасовано: " + reason, updatedAt: now }));
  if (touchApp) {
    const a = ctx.t("HR_CandidateVacancies").rows.find(x => x.id === onb.candidateVacancyId);
    if (a && a.selectionStatus === "В роботі") {
      _hrmWrite(ctx.t("HR_CandidateVacancies"), a, { selectionStatus: "Відбір завершено",
        closeReason: "Не вийшов на роботу", closeComment: reason, updatedAt: now });
      _hrmAudit(ctx.me, "application", a.id, "close", "selectionStatus", "В роботі", "Відбір завершено", "Не вийшов на роботу");
    }
  }
  _hrmAudit(ctx.me, "onboarding", onb.id, "status", "status", "Очікує виходу", "Скасовано", reason);
  ctx.notify([onb.managerLogin, onb.mentorLogin], "Вихід скасовано: " + onb.fullName, reason);
}

// Кандидат не вийшов: картка «Скасовано», передстартові задачі закриваються, слот вакансії лишається відкритим.
function cancelPreboarding(onboardingId, reason, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const onb = ctx.t("HR_Onboarding").rows.find(o => o.id === String(onboardingId || ""));
    _hrmOnbAccess(ctx, onb, "full");
    if (onb.status !== "Очікує виходу") return { ok: false, err: "Скасувати можна лише картку «Очікує виходу»" };
    const why = String(reason || "").trim();
    if (!why) return { ok: false, err: "Вкажіть причину" };
    _hrmCancelOnboarding(ctx, onb, why, true);
    return { ok: true, id: onb.id, status: onb.status };
  });
}

function updateHrOnboarding(id, data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const O = ctx.t("HR_Onboarding");
    const onb = O.rows.find(o => o.id === String(id || ""));
    _hrmOnbAccess(ctx, onb, "manage");
    if (HRM_ACTIVE_ONB.indexOf(onb.status) === -1) return { ok: false, err: "Онбординг уже закрито" };
    const d = data || {};
    const patch = {};
    const before = { managerLogin: onb.managerLogin, mentorLogin: onb.mentorLogin, employeeLogin: onb.employeeLogin };
    if (d.mentorLogin !== undefined) patch.mentorLogin = _hrmRequireUser(ctx, d.mentorLogin, "Наставника");
    if (d.employeeLogin !== undefined) {
      if (!ctx.isHr) return { ok: false, err: "Привʼязати акаунт новачка може лише HR" };
      patch.employeeLogin = _hrmRequireUser(ctx, d.employeeLogin, "Новачка");
    }
    if (d.checkpointDate !== undefined) patch.checkpointDate = _hrmDate(d.checkpointDate, "Дата контрольної зустрічі");
    if (!Object.keys(patch).length) return { ok: true, id: onb.id };
    const prevMentor = _hrmLogin(onb.mentorLogin), prevEmp = _hrmLogin(onb.employeeLogin);
    patch.updatedAt = nowStr();
    _hrmWrite(O, onb, patch);
    const baseDate = onb.actualStartDate || onb.plannedStartDate;
    if (baseDate && (patch.mentorLogin !== undefined || patch.employeeLogin !== undefined)) {
      _hrmRescheduleTasks(ctx, onb, baseDate, baseDate, before, ctx.t("HR_Vacancies").rows.find(x => x.id === onb.vacancyId));
    }
    _hrmAudit(ctx.me, "onboarding", onb.id, "update", Object.keys(patch).filter(k => k !== "updatedAt").join(","), "", "", "");
    if (patch.mentorLogin && patch.mentorLogin !== prevMentor) ctx.notify(patch.mentorLogin, "Вас призначено наставником: " + onb.fullName, onb.position + " · " + onb.dept);
    if (patch.employeeLogin && patch.employeeLogin !== prevEmp) ctx.notify(patch.employeeLogin, "Відкрито картку адаптації", onb.position + " · " + onb.dept);
    return { ok: true, id: onb.id };
  });
}

function saveOnboardingTask(data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const d = data || {};
    const K = ctx.t("HR_OnboardingTasks");
    let tk = d.id ? K.rows.find(x => x.id === String(d.id)) : null;
    if (d.id && !tk) return { ok: false, err: HRM_NOT_FOUND };
    const onb = ctx.t("HR_Onboarding").rows.find(o => o.id === String(tk ? tk.onboardingId : d.onboardingId || ""));
    _hrmOnbAccess(ctx, onb, "manage");
    if (HRM_ACTIVE_ONB.indexOf(onb.status) === -1) return { ok: false, err: "Онбординг уже закрито" };
    const patch = {};
    if (d.title !== undefined) patch.title = String(d.title || "").trim();
    if (d.description !== undefined) patch.description = String(d.description || "");
    if (d.comment !== undefined) patch.comment = String(d.comment || "");
    if (d.block !== undefined) {
      if (!HRM_ONBOARDING_BLOCKS.some(b => b.key === d.block)) return { ok: false, err: "Невідомий блок" };
      patch.block = d.block;
    }
    if (d.assigneeRole !== undefined) {
      if (d.assigneeRole && HRM_ASSIGNEE_ROLES.indexOf(d.assigneeRole) === -1) return { ok: false, err: "Невідома роль виконавця" };
      patch.assigneeRole = d.assigneeRole || "";
    }
    if (d.assigneeLogin !== undefined) patch.assigneeLogin = _hrmRequireUser(ctx, d.assigneeLogin, "Виконавця");
    if (d.deadline !== undefined) patch.deadline = _hrmDate(d.deadline, "Дедлайн");
    if (d.required !== undefined) patch.required = d.required === true;
    if (d.kbRecordId !== undefined) patch.kbRecordId = String(d.kbRecordId || "").trim();
    if (d.sortOrder !== undefined) patch.sortOrder = Number(d.sortOrder) || 0;
    const now = nowStr();
    if (!tk) {
      if (!patch.title) return { ok: false, err: "Вкажіть назву задачі" };
      const maxSort = K.rows.filter(x => x.onboardingId === onb.id).reduce((m, x) => Math.max(m, x.sortOrder), 0);
      tk = _hrmInsert(K, Object.assign({ id: _hrmUid("OBT"), onboardingId: onb.id, block: "week1", sortOrder: maxSort + 1,
        assigneeRole: "", status: "Заплановано", required: false, templateItemId: "", createdAt: now }, patch, { updatedAt: now }));
      _hrmAudit(ctx.me, "onboardingTask", tk.id, "create", "", "", "", onb.id);
      if (tk.assigneeLogin) ctx.notify(tk.assigneeLogin, "Нова задача адаптації: " + tk.title,
        onb.fullName + " · " + onb.position + (tk.deadline ? "\nДедлайн: " + _fmtDateUA(tk.deadline) : ""));
    } else {
      if (patch.title === "") return { ok: false, err: "Вкажіть назву задачі" };
      const prevAssignee = tk.assigneeLogin;
      patch.updatedAt = now;
      _hrmWrite(K, tk, patch);
      _hrmAudit(ctx.me, "onboardingTask", tk.id, "update", Object.keys(patch).join(","), "", "", "");
      if (tk.assigneeLogin && tk.assigneeLogin !== prevAssignee) ctx.notify(tk.assigneeLogin,
        "Вам призначено задачу адаптації: " + tk.title, onb.fullName + " · " + onb.position);
    }
    return { ok: true, id: tk.id };
  });
}

function toggleOnboardingTask(taskId, done, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const K = ctx.t("HR_OnboardingTasks");
    const tk = K.rows.find(x => x.id === String(taskId || ""));
    const sc = _hrmScope(ctx);
    if (!tk || !sc.task[tk.id]) return { ok: false, err: HRM_NOT_FOUND };
    const onb = ctx.t("HR_Onboarding").rows.find(o => o.id === tk.onboardingId);
    const lv = sc.onb[tk.onboardingId];
    const canToggle = lv === "full" || (onb && _hrmLogin(onb.managerLogin) === ctx.me) ||
      _hrmLogin(tk.assigneeLogin) === ctx.me ||
      (lv === "mentor" && !tk.assigneeLogin && tk.assigneeRole === "Наставник") ||
      (lv === "self" && !tk.assigneeLogin && tk.assigneeRole === "Новачок");
    if (!canToggle) return { ok: false, err: "Недостатньо прав" };
    if (!onb || HRM_ACTIVE_ONB.indexOf(onb.status) === -1) return { ok: false, err: "Онбординг уже закрито" };
    if (tk.status === "Скасовано") return { ok: false, err: "Задачу скасовано" };
    const now = nowStr();
    const prev = tk.status;
    if (done === true || done === "true") _hrmWrite(K, tk, { status: "Готово", completedAt: now, completedBy: ctx.me, updatedAt: now });
    else _hrmWrite(K, tk, { status: "Заплановано", completedAt: "", completedBy: "", updatedAt: now });
    if (prev !== tk.status) _hrmAudit(ctx.me, "onboardingTask", tk.id, "status", "status", prev, tk.status, "");
    return { ok: true, id: tk.id, status: tk.status, task: _hrmPublic(tk) };
  });
}

function completeOnboarding(id, result, force, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    const onb = ctx.t("HR_Onboarding").rows.find(o => o.id === String(id || ""));
    _hrmOnbAccess(ctx, onb, "manage");
    if (onb.status !== "На адаптації") return { ok: false, err: "Завершити можна лише картку «На адаптації»" };
    const open = ctx.t("HR_OnboardingTasks").rows.filter(tk => tk.onboardingId === onb.id && tk.required && tk.status === "Заплановано");
    if (open.length && force !== true) {
      return { ok: false, warning: true, err: "Є незакриті обовʼязкові задачі",
        openTasks: open.map(tk => ({ id: tk.id, title: tk.title, block: tk.block, deadline: tk.deadline, assigneeLogin: tk.assigneeLogin })) };
    }
    const now = nowStr();
    _hrmWrite(ctx.t("HR_Onboarding"), onb, { status: "Завершено", completedAt: now, result: String(result || "").trim(), updatedAt: now });
    _hrmAudit(ctx.me, "onboarding", onb.id, "status", "status", "На адаптації", "Завершено",
      (open.length ? "force, open required: " + open.length + "; " : "") + String(result || ""));
    return { ok: true, id: onb.id, status: onb.status, forcedOpenTasks: open.length };
  });
}

// ── Шаблони чеклістів ──
function saveChecklistTemplate(data, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr) return { ok: false, err: "Недостатньо прав" };
    const d = data || {};
    const T = ctx.t("HR_ChecklistTemplates");
    let tp = d.id ? T.rows.find(x => x.id === String(d.id)) : null;
    if (d.id && !tp) return { ok: false, err: HRM_NOT_FOUND };
    const name = d.name !== undefined ? String(d.name || "").trim() : (tp ? tp.name : "");
    if (!name) return { ok: false, err: "Вкажіть назву шаблону" };
    const patch = { name, updatedAt: nowStr() };
    if (d.position !== undefined) patch.position = String(d.position || "").trim();
    if (d.active !== undefined) {
      if (d.active !== true && tp && tp.id === HRM_DEFAULT_CHECKLIST_ID) return { ok: false, err: "Базовий шаблон не можна вимкнути" };
      patch.active = d.active === true;
    }
    if (d.isDefault !== undefined) patch.isDefault = d.isDefault === true;
    if (d.items !== undefined) {
      const raw = Array.isArray(d.items) ? d.items : _hrmJson(d.items, null);
      if (!Array.isArray(raw) || !raw.length) return { ok: false, err: "Додайте хоча б один пункт" };
      const ids = {};
      patch.items = raw.slice(0, 100).map((it, i) => {
        const title = String(it && it.title || "").trim();
        if (!title) throw new Error("Пункт " + (i + 1) + ": вкажіть назву");
        const block = HRM_ONBOARDING_BLOCKS.find(b => b.key === it.block);
        if (!block) throw new Error("Пункт «" + title + "»: невідомий блок");
        if (HRM_ASSIGNEE_ROLES.indexOf(it.assigneeRole) === -1) throw new Error("Пункт «" + title + "»: невідома роль виконавця");
        let itemId = String(it.id || "").trim().replace(/[^A-Za-z0-9_-]/g, "").substring(0, 20);
        if (!itemId || ids[itemId]) itemId = "i" + _hrmUid("X").substring(2, 8).toLowerCase();
        ids[itemId] = true;
        const off = it.offsetDays === undefined || it.offsetDays === "" ? block.offsetDays : Number(it.offsetDays);
        if (!Number.isInteger(off) || off < -60 || off > 365) throw new Error("Пункт «" + title + "»: некоректний зсув днів");
        return { id: itemId, block: block.key, title: title.substring(0, 300), description: String(it.description || "").substring(0, 2000),
          assigneeRole: it.assigneeRole, offsetDays: off, required: it.required !== false, kbRecordId: String(it.kbRecordId || "").substring(0, 50) };
      });
    } else if (!tp) return { ok: false, err: "Додайте хоча б один пункт" };
    if (patch.isDefault) {
      T.rows.filter(x => x.isDefault && (!tp || x.id !== tp.id)).forEach(x => _hrmWrite(T, x, { isDefault: false }));
    }
    if (!tp) {
      tp = _hrmInsert(T, Object.assign({ id: _hrmUid("CLT"), position: "", isDefault: false, active: true,
        blocks: HRM_ONBOARDING_BLOCKS, createdBy: ctx.me, createdAt: patch.updatedAt }, patch));
      _hrmAudit(ctx.me, "checklistTemplate", tp.id, "create", "", "", "", name);
    } else {
      _hrmWrite(T, tp, patch);
      _hrmAudit(ctx.me, "checklistTemplate", tp.id, "update", "", "", "", name);
    }
    return { ok: true, id: tp.id };
  });
}

// Видалення: задачі вже створених онбордингів зберігаються (вони копії пунктів).
function deleteChecklistTemplate(id, callerLogin) {
  return _hrmTx(callerLogin, ctx => {
    if (!ctx.isHr) return { ok: false, err: "Недостатньо прав" };
    if (String(id) === HRM_DEFAULT_CHECKLIST_ID) return { ok: false, err: "Базовий шаблон видалити не можна" };
    const T = ctx.t("HR_ChecklistTemplates");
    const tp = T.rows.find(x => x.id === String(id || ""));
    if (!tp) return { ok: false, err: HRM_NOT_FOUND };
    const used = ctx.t("HR_Onboarding").rows.some(o => o.templateId === tp.id && HRM_ACTIVE_ONB.indexOf(o.status) !== -1);
    if (used) {
      _hrmWrite(T, tp, { active: false, isDefault: false, updatedAt: nowStr() });
      _hrmAudit(ctx.me, "checklistTemplate", tp.id, "deactivate", "", "", "", tp.name);
      return { ok: true, id: tp.id, deactivated: true };
    }
    T.sheet.deleteRow(tp._row);
    _hrmAudit(ctx.me, "checklistTemplate", tp.id, "delete", "", "", "", tp.name);
    return { ok: true, id: tp.id, deleted: true };
  });
}

// ── Дашборд ──
// filters: { month: "yyyy-MM", dept, location, recruiter, manager }. Місяць впливає лише на періодні KPI
// (закрито наймом, виходи). Кожен KPI = довжина свого drill-down списку.
function getHrDashboard(filters, callerLogin) {
  return _hrmRead(callerLogin, ctx => {
    const f = filters || {};
    const month = /^\d{4}-\d{2}$/.test(String(f.month || "")) ? String(f.month) : _hrmToday().substring(0, 7);
    const today = _hrmToday();
    const sc = _hrmScope(ctx);
    const loc = _hrmCanon(f.location || "");
    const recF = _hrmLogin(f.recruiter), mgrF = _hrmLogin(f.manager), deptF = String(f.dept || "").trim();
    const inMonth = d => String(d || "").substring(0, 7) === month;

    const vacOk = v => (!deptF || v.dept === deptF) &&
      (!loc || _hrmCanon(v.city).indexOf(loc) !== -1 || _hrmCanon(v.facilityName).indexOf(loc) !== -1) &&
      (!recF || _hrmLogin(v.recruiterLogin) === recF) && (!mgrF || _hrmLogin(v.customerLogin) === mgrF);
    const onbOk = o => {
      const v = sc.vacById[o.vacancyId];
      return (!deptF || o.dept === deptF) && (!loc || _hrmCanon(o.location).indexOf(loc) !== -1 || (v && _hrmCanon(v.city).indexOf(loc) !== -1)) &&
        (!recF || (v && _hrmLogin(v.recruiterLogin) === recF)) && (!mgrF || _hrmLogin(o.managerLogin) === mgrF);
    };

    const vacs = ctx.t("HR_Vacancies").rows.filter(v => sc.vac[v.id] && vacOk(v));
    const onbs = ctx.t("HR_Onboarding").rows.filter(o => sc.onb[o.id] && ["full", "mgr"].indexOf(sc.onb[o.id]) !== -1 && onbOk(o));
    const onbById = {};
    onbs.forEach(o => { onbById[o.id] = o; });
    const vacItem = v => ({ id: v.id, requestId: sc.req[v.requestId] ? v.requestId : "", requestNumber: v.requestNumber, title: v.title, dept: v.dept, city: v.city,
      facilityName: v.facilityName, status: v.status, slotsTotal: v.slotsTotal, slotsFilled: v.slotsFilled,
      recruiterLogin: v.recruiterLogin, customerLogin: v.customerLogin, openedAt: v.openedAt, closedAt: v.closedAt });
    const onbItem = o => ({ id: o.id, candidateId: o.candidateId, vacancyId: o.vacancyId, candidateVacancyId: o.candidateVacancyId, fullName: o.fullName, position: o.position, dept: o.dept, location: o.location,
      status: o.status, plannedStartDate: o.plannedStartDate, actualStartDate: o.actualStartDate, managerLogin: o.managerLogin });

    const lists = {
      openVacancies: vacs.filter(v => v.status === "Відкрита").map(vacItem),
      closedByHire: vacs.filter(v => v.status === "Закрита наймом" && inMonth(v.closedAt)).map(vacItem),
      onAdaptation: onbs.filter(o => o.status === "На адаптації").map(onbItem),
      awaitingStart: onbs.filter(o => o.status === "Очікує виходу").map(onbItem),
      startsInMonth: onbs.filter(o => (o.status === "На адаптації" || o.status === "Завершено") && inMonth(o.actualStartDate)).map(onbItem),
      overdueTasks: ctx.t("HR_OnboardingTasks").rows.filter(tk => {
        const o = onbById[tk.onboardingId];
        return o && sc.task[tk.id] && HRM_ACTIVE_ONB.indexOf(o.status) !== -1 &&
          tk.status === "Заплановано" && tk.deadline && tk.deadline < today;
      }).map(tk => ({ id: tk.id, onboardingId: tk.onboardingId, fullName: onbById[tk.onboardingId].fullName,
        title: tk.title, block: tk.block, deadline: tk.deadline, assigneeLogin: tk.assigneeLogin, required: tk.required }))
    };
    const kpi = {};
    Object.keys(lists).forEach(k => { kpi[k] = lists[k].length; });
    return { ok: true, month, today, filters: { dept: deptF, location: f.location || "", recruiter: recF, manager: mgrF }, kpi, lists };
  });
}

// ── Нагадування по задачах адаптації (викликається з deadlineReminders) ──
// Дедлайн завтра → виконавцю; прострочено (вчора) → виконавцю й керівнику (один раз, без щоденного спаму).
function hrmOnboardingReminders() {
  try {
    if (!sh("HR_OnboardingTasks") || !sh("HR_Onboarding")) return;
    const today = _hrmToday();
    const tomorrow = _hrmAddDays(today, 1), yesterday = _hrmAddDays(today, -1);
    const onbs = {};
    _hrmTable("HR_Onboarding").rows.forEach(o => { onbs[o.id] = o; });
    _hrmTable("HR_OnboardingTasks").rows.forEach(tk => {
      const o = onbs[tk.onboardingId];
      if (!o || HRM_ACTIVE_ONB.indexOf(o.status) === -1 || tk.status !== "Заплановано" || !tk.deadline) return;
      if (tk.deadline === tomorrow && tk.assigneeLogin) {
        _notifyMany([tk.assigneeLogin], "Адаптація: дедлайн завтра — " + tk.title, o.fullName + " · " + o.position, "hrm");
      } else if (tk.deadline === yesterday) {
        _notifyMany([tk.assigneeLogin, o.managerLogin], "Адаптація: прострочено — " + tk.title,
          o.fullName + " · " + o.position + "\nДедлайн був " + _fmtDateUA(tk.deadline), "hrm");
      }
    });
  } catch(e) { Logger.log("hrmOnboardingReminders: " + e.message); }
}

// ── Feedback reminders after interviews (called from deadlineReminders, once a day) ──
// Interview was yesterday and no score/feedback yet -> remind the interviewers.
// Still nothing 3 days after the interview -> remind them again and tell the recruiter.
function hrmFeedbackReminders() {
  try {
    if (!sh("HR_CandidateVacancies") || !sh("HR_Vacancies")) return;
    const today = _hrmToday();
    const day1 = _hrmAddDays(today, -1), day3 = _hrmAddDays(today, -3);
    const vacs = {};
    _hrmTable("HR_Vacancies").rows.forEach(v => { vacs[v.id] = v; });
    const cands = sh("HR_Candidates") ? _hrmTable("HR_Candidates").rows : [];
    const names = {};
    cands.forEach(c => { names[c.id] = c.fullName; });
    _hrmTable("HR_CandidateVacancies").rows.forEach(a => {
      const v = vacs[a.vacancyId];
      if (!v || ["Відкрита", "На паузі"].indexOf(v.status) === -1 || a.selectionStatus !== "В роботі") return;
      if (String(a.managerScore || "").trim() || String(a.managerFeedback || "").trim()) return;
      const day = _cellIso(a.interviewAt, true);
      if (!day || (day !== day1 && day !== day3)) return;
      let who = _hrmLogins(a.interviewers);
      if (!who.length) who = _hrmLogins(v.interviewers);
      if (!who.length && v.customerLogin) who = [_hrmLogin(v.customerLogin)];
      if (!who.length) return;
      const name = names[a.candidateId] || "кандидат";
      const body = v.title + " (" + v.requestNumber + ")\nСпівбесіда: " + _fmtDateUA(day);
      _notifyMany(who, "Очікуємо ваш фідбек: " + name, body, "hrm");
      if (day === day3 && v.recruiterLogin) {
        const rec = _hrmLogin(v.recruiterLogin);
        if (who.indexOf(rec) === -1) _notifyMany([rec], "Фідбек не надано 3 дні: " + name, body, "hrm");
      }
    });
  } catch(e) { Logger.log("hrmFeedbackReminders: " + e.message); }
}

// ── Перейменування логіна в HR_* (викликається з _renameUserReferences) ──
const HRM_LOGIN_COLUMNS = _hrmDeepFreeze({
  HR_Requests: { plain: ["authorLogin", "customerLogin", "recruiterLogin", "reviewedBy"] },
  HR_Vacancies: { plain: ["customerLogin", "recruiterLogin", "createdBy"], list: ["interviewers"] },
  HR_Candidates: { plain: ["recruiterLogin", "createdBy"] },
  HR_CandidateNotes: { plain: ["authorLogin"] },
  HR_CandidateFiles: { plain: ["uploadedBy"] },
  HR_CandidateVacancies: { plain: ["stageChangedBy", "createdBy"], list: ["interviewers"] },
  HR_Onboarding: { plain: ["managerLogin", "mentorLogin", "employeeLogin", "createdBy"] },
  HR_OnboardingTasks: { plain: ["assigneeLogin", "completedBy"] },
  HR_ChecklistTemplates: { plain: ["createdBy"] },
  HR_Facilities: { plain: ["createdBy"] },
  HR_AuditLog: { plain: ["actor"] }
});

function _hrmRenameUserRefs(ol, nl) {
  Object.keys(HRM_LOGIN_COLUMNS).forEach(name => {
    const s = sh(name);
    if (!s) return;
    const rows = s.getDataRange().getValues();
    if (!rows.length) return;
    const hdr = rows[0].map(h => String(h || "").trim());
    const spec = HRM_LOGIN_COLUMNS[name];
    const plain = (spec.plain || []).map(h => hdr.indexOf(h)).filter(i => i !== -1);
    const list = (spec.list || []).map(h => hdr.indexOf(h)).filter(i => i !== -1);
    for (let i = 1; i < rows.length; i++) {
      if (!rows[i][0]) continue;
      plain.forEach(c => {
        if (String(rows[i][c] || "").toLowerCase().trim() === ol) s.getRange(i + 1, c + 1).setValue(nl);
      });
      list.forEach(c => {
        const arr = _hrmLogins(rows[i][c]);
        if (arr.indexOf(ol) !== -1) s.getRange(i + 1, c + 1).setValue(JSON.stringify([...new Set(arr.map(l => l === ol ? nl : l))]));
      });
    }
  });
  const kb = sh("InfoRecords");
  if (kb) {
    const rows = kb.getDataRange().getValues();
    const c = rows.length ? rows[0].map(h => String(h || "").trim()).indexOf("ownerLogin") : -1;
    if (c !== -1) {
      for (let i = 1; i < rows.length; i++) {
        if (rows[i][0] && String(rows[i][c] || "").toLowerCase().trim() === ol) kb.getRange(i + 1, c + 1).setValue(nl);
      }
    }
  }
}

// ─── ІНІЦІАЛІЗАЦІЯ ───────────────────────────────
function initSheets() {
  // Users — додано поле email (col 8), status (col 9), hrAccess (col 10) та recruiterAccess (col 11)
  const usersSheet = getOrCreate("Users", ["login","name","dept","role","password","tgId","note","email","status","hrAccess","recruiterAccess",USERS_ID_HEADER]);
  // Наявний аркуш: дописуємо лише заголовки J/K, дані не чіпаємо.
  // Помилку/конфлікт не ковтаємо — повідомляємо, щоб оператор міг виправити й повторити.
  let usersHeaderOk = true;
  // Після першої невдачі зупиняємось: K без J лишив би «дірку» в заголовках.
  [[10, "hrAccess", "J"], [11, "recruiterAccess", "K"]].forEach(([col, header, letter]) => {
    if (!usersHeaderOk) return;
    try {
      _ensureHeaderCell(usersSheet, col, header);
    } catch (e) {
      usersHeaderOk = false;
      Logger.log("❌ Заголовок Users!" + letter + " «" + header + "» не встановлено: " + e.message +
        " — усуньте причину (захист/формула) та повторіть initSheets()");
    }
  });
  // Users!L "id": the permanent user IDs; existing IDs are kept, empty ones are filled
  if (usersHeaderOk) {
    const ids = migrateUserIds();
    if (!ids.ok) {
      usersHeaderOk = false;
      Logger.log("❌ ID користувачів (Users!L «id»): " + ids.err + " " + JSON.stringify(ids.errors) +
        " — усуньте причину та повторіть migrateUserIds()");
    }
  }
  getOrCreate("Tasks",        ["id","title","desc","type","status","dept","executors","coExec","author","deadline","startedAt","closedAt","meetLink","priority","revComment","waitReason"]);
  getOrCreate("Comments",     ["id","taskId","author","authorName","text","createdAt"]);
  getOrCreate("WorkloadLog",  ["login","date","startTime","endTime","status","note","updatedAt"]);
  getOrCreate("InfoRecords",  INFO_HEADERS.slice());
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
    : "⚠️ Листи ініціалізовано (v5), але заголовки Users!J «hrAccess», Users!K «recruiterAccess» або ID у Users!L потребують уваги — див. повідомлення вище та повторіть initSheets()");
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
