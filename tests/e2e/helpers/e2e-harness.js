'use strict';

const path = require('path');
const { createSandbox } = require('../../helpers/gas-sandbox');

// HR_Facilities seed (411 facilities) - loaded like a second .gs file in the GAS project.
const HR_FACILITIES_GS = path.join(__dirname, '..', '..', '..', 'HrFacilitiesSeed.gs');

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

const SHEET_HEADERS = {
  Users: ['login', 'name', 'dept', 'role', 'password', 'tgId', 'note', 'email', 'status', 'hrAccess', 'recruiterAccess'],
  Employees: [
    'id', 'fullName', 'dept', 'position', 'phone', 'email', 'birthDate', 'managerId',
    'city', 'workSchedule', 'startDate', 'topics', 'photoUrl', 'createdAt', 'updatedAt', 'updatedBy',
  ],
  Tasks: [
    'id', 'title', 'desc', 'type', 'status', 'dept',
    'executors', 'coExec', 'author', 'deadline',
    'startedAt', 'closedAt', 'meetLink', 'priority',
    'revComment', 'waitReason',
  ],
  Comments: ['id', 'taskId', 'author', 'authorName', 'text', 'createdAt'],
  WorkloadLog: ['login', 'date', 'startTime', 'endTime', 'status', 'note', 'updatedAt'],
  InfoRecords: ['id', 'dept', 'heading', 'category', 'content', 'author', 'createdAt', 'updatedAt'],
  InfoFiles: ['id', 'infoId', 'fileName', 'fileUrl', 'uploadedBy', 'uploadedAt'],
  Settings: ['key', 'value'],
  TgCodes: ['code', 'login', 'createdAt', 'expiresAt'],
  AuditLog: ['timestamp', 'actor', 'action', 'targetId', 'detail'],
  TaskHistory: ['id', 'taskId', 'timestamp', 'actor', 'actorName', 'eventType', 'field', 'oldValue', 'newValue', 'summary'],
  TaskFiles: ['id', 'taskId', 'fileName', 'fileUrl', 'uploadedBy', 'uploadedAt', 'kind'],
  Announcements: ['id', 'title', 'body', 'category', 'author', 'createdAt', 'pinned'],
};

function mapUser(u) {
  const status = u.status !== undefined
    ? u.status
    : (u.active === false ? 'деактивований' : '');
  return [
    u.login,
    u.name || u.login,
    u.dept || 'IT',
    u.role || 'Співробітник',
    u.password !== undefined ? u.password : 'p',
    u.tgId || '',
    u.note || '',
    u.email !== undefined ? u.email : `${u.login}`,
    status,
    u.hrAccess ? 'TRUE' : '',
    u.recruiterAccess ? 'TRUE' : '',
  ];
}

function mapEmployee(e) {
  return [
    e.id,
    e.fullName || '',
    e.dept || '',
    e.position || '',
    e.phone || '',
    e.email || '',
    e.birthDate || '',
    e.managerId || '',
    e.city || '',
    e.workSchedule || '',
    e.startDate || '',
    e.topics || '',
    e.photoUrl || '',
    e.createdAt || '2024-01-01 10:00:00',
    e.updatedAt || '2024-01-01 10:00:00',
    e.updatedBy || 'admin@x',
  ];
}

function serializeExecList(val) {
  if (Array.isArray(val)) return JSON.stringify(val);
  if (typeof val === 'string') return val;
  return '[]';
}

function mapTask(t) {
  return [
    t.id,
    t.title,
    t.desc || '',
    t.type || 'Операційна',
    t.status || 'Нова',
    t.dept || '',
    serializeExecList(t.executors),
    Array.isArray(t.coExec) ? JSON.stringify(t.coExec) : (t.coExec || ''),
    t.author || '',
    t.deadline || '',
    t.startedAt || '',
    t.closedAt || '',
    t.meetLink || '',
    t.priority || 'Середній',
    t.revComment || '',
    t.waitReason || '',
  ];
}

function buildSheets(seed = {}) {
  const sheets = {
    Users: [SHEET_HEADERS.Users, ...(seed.users || []).map(mapUser)],
    Employees: [SHEET_HEADERS.Employees, ...(seed.employees || []).map(mapEmployee)],
    Tasks: [SHEET_HEADERS.Tasks, ...(seed.tasks || []).map(mapTask)],
    Comments: [
      SHEET_HEADERS.Comments,
      ...(seed.comments || []).map(c => [
        c.id, c.taskId, c.author, c.authorName || c.author, c.text, c.createdAt || '',
      ]),
    ],
    WorkloadLog: [
      SHEET_HEADERS.WorkloadLog,
      ...(seed.workload || []).map(w => [
        w.login, w.date, w.startTime || '09:00', w.endTime || '18:00',
        w.status || 'На роботі', w.note || '', w.updatedAt || '',
      ]),
    ],
    InfoRecords: [
      SHEET_HEADERS.InfoRecords,
      ...(seed.infoRecords || []).map(r => [
        r.id, r.dept || '', r.heading, r.category || 'Загальне',
        r.content || '', r.author || '', r.createdAt || '', r.updatedAt || '',
      ]),
    ],
    InfoFiles: [
      SHEET_HEADERS.InfoFiles,
      ...(seed.infoFiles || []).map(f => [
        f.id, f.infoId, f.fileName, f.fileUrl, f.uploadedBy || '', f.uploadedAt || '',
      ]),
    ],
    Settings: [
      SHEET_HEADERS.Settings,
      ...Object.entries(seed.settings || {}).map(([k, v]) => [k, String(v)]),
    ],
    TgCodes: [SHEET_HEADERS.TgCodes],
    AuditLog: [SHEET_HEADERS.AuditLog],
    TaskHistory: [SHEET_HEADERS.TaskHistory],
    TaskFiles: [
      SHEET_HEADERS.TaskFiles,
      ...(seed.taskFiles || []).map(f => [
        f.id, f.taskId, f.fileName, f.fileUrl, f.uploadedBy || '', f.uploadedAt || '', f.kind || 'file',
      ]),
    ],
    Announcements: [
      SHEET_HEADERS.Announcements,
      ...(seed.announcements || []).map(a => [
        a.id, a.title, a.body, a.category || 'Загальне',
        a.author || '', a.createdAt || '', a.pinned ? true : false,
      ]),
    ],
  };
  return sheets;
}

function buildProps(seed = {}) {
  const props = { ...(seed.props || {}) };
  for (const plan of (seed.dayPlans || [])) {
    const login = String(plan.login).toLowerCase().trim();
    props[`ttp_${login}_${plan.date}`] = JSON.stringify(plan.slots || []);
  }
  return props;
}

/**
 * Attaches an isolated backend sandbox to a Playwright page by intercepting
 * API requests to the GAS Web App URL.
 */
async function attachHarness(page, seed = {}) {
  const sandbox = createSandbox({
    tz: seed.tz || 'Europe/Kyiv',
    sheets: buildSheets(seed),
    props: buildProps(seed),
    extraGsPaths: seed.withFacilities ? [HR_FACILITIES_GS] : [],
  });

  const nextFailures = new Map();
  // Artificial response delay in ms, to reproduce the latency of the real Apps Script backend.
  let latencyMs = seed.latencyMs || 0;

  await page.route('https://drive.google.com/thumbnail**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: TINY_PNG,
    });
  });

  // Every API call in order, for tests that check how often the client talks to the server.
  const apiLog = [];
  await page.route('https://script.google.com/**', async (route) => {
    const req = route.request();
    let fn = '';
    let p = {};

    try {
      if (req.method() === 'POST') {
        const body = req.postData() || '{}';
        const parsed = JSON.parse(body);
        fn = parsed.fn || '';
        p = parsed.p || {};
      } else {
        const url = new URL(req.url());
        fn = url.searchParams.get('fn') || '';
        const rawP = url.searchParams.get('p');
        p = rawP ? JSON.parse(rawP) : {};
      }

      apiLog.push({ fn, p });
      if (nextFailures.has(fn)) {
        const errMsg = nextFailures.get(fn);
        nextFailures.delete(fn);
        await route.fulfill({
          status: 200,
          contentType: 'application/json; charset=utf-8',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ ok: false, err: errMsg }),
        });
        return;
      }

      const output = sandbox.api._route(fn, p);
      if (latencyMs) await new Promise((r) => setTimeout(r, latencyMs));
      const jsonText = output && typeof output.getContent === 'function'
        ? output.getContent()
        : JSON.stringify(output);

      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: jsonText,
      });
    } catch (err) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ ok: false, err: err.message }),
      });
    }
  });

  return {
    async open(urlPath = '/') {
      await page.goto(urlPath);
    },
    setLatency(ms) {
      latencyMs = ms || 0;
    },
    failNext(fn, errMessage = 'Simulated API error') {
      nextFailures.set(fn, errMessage);
    },
    apiLog,
    // Direct access to the backend sandbox (sheet rows, mail calls) for assertions.
    sandbox,
  };
}

module.exports = { attachHarness };
