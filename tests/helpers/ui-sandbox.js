'use strict';
/**
 * Хелпер для юніт-тестів фронтенду (index.html).
 * Витягує <script>-блоки з index.html і виконує їх у vm-контексті з легкими заглушками DOM/BOM.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DEFAULT_HTML = path.resolve(__dirname, '..', '..', 'index.html');

function makeElement(id, tagName) {
  const attrs = {};
  const classes = new Set();
  const children = [];
  const el = {
    id: id || '',
    tagName: (tagName || 'DIV').toUpperCase(),
    value: '',
    innerHTML: '',
    textContent: '',
    style: {},
    dataset: {},
    children,
    get className() { return Array.from(classes).join(' '); },
    set className(v) {
      classes.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
    },
    classList: {
      add: (...cls) => { cls.forEach(c => classes.add(c)); },
      remove: (...cls) => { cls.forEach(c => classes.delete(c)); },
      toggle: (c, force) => {
        const on = force !== undefined ? !!force : !classes.has(c);
        if (on) classes.add(c); else classes.delete(c);
        return on;
      },
      contains: (c) => classes.has(c)
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    removeAttribute: (k) => { delete attrs[k]; },
    appendChild: (ch) => {
      if (ch && ch.tagName === 'FRAGMENT' && Array.isArray(ch.children)) {
        ch.children.forEach(c => children.push(c));
        ch.children.length = 0;
        return ch;
      }
      children.push(ch);
      return ch;
    },
    remove: () => {},
    contains: () => false,
    addEventListener: () => {},
    focus: () => {},
    click: () => {},
    querySelectorAll: (sel) => {
      if (sel && sel.startsWith('.')) {
        const cls = sel.slice(1);
        return children.filter(c => c.classList && c.classList.contains(cls));
      }
      return [];
    },
    querySelector: (sel) => el.querySelectorAll(sel)[0] || null
  };
  return el;
}

function createUiSandbox(opts) {
  opts = opts || {};
  const htmlPath = opts.htmlPath || DEFAULT_HTML;
  const html = fs.readFileSync(htmlPath, 'utf8');

  // Витягаємо всі <script>...</script> без атрибута src
  const scripts = [];
  const rx = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = rx.exec(html)) !== null) {
    scripts.push(m[1]);
  }

  const elements = {};
  if (opts.elements) {
    Object.keys(opts.elements).forEach(id => {
      elements[id] = Object.assign(makeElement(id), opts.elements[id]);
    });
  }

  const storageMap = Object.assign({}, opts.localStorage || {});
  const localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storageMap, k) ? storageMap[k] : null),
    setItem: (k, v) => { storageMap[k] = String(v); },
    removeItem: (k) => { delete storageMap[k]; },
    clear: () => { Object.keys(storageMap).forEach(k => delete storageMap[k]); }
  };

  const listeners = {};
  const document = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => makeElement('', tag),
    createDocumentFragment: () => makeElement('', 'FRAGMENT'),
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    body: makeElement('body', 'BODY')
  };

  // location.hash and history are kept in sync, so deep-link code (#hrm-cand=..., #task=...) can be tested.
  const baseHref = String(opts.href || 'https://example.github.io/tasktracker/').split('#')[0];
  const location = {
    hostname: 'example.github.io',
    hash: opts.hash || '',
    get href() { return baseHref + this.hash; },
    set href(v) { const i = String(v).indexOf('#'); this.hash = i === -1 ? '' : String(v).slice(i); }
  };
  const historyCalls = [];
  const history = {
    state: null,
    replaceState: (state, _t, url) => { historyCalls.push({ op: 'replace', url }); location.href = url; },
    pushState: (state, _t, url) => { historyCalls.push({ op: 'push', url }); location.href = url; }
  };
  // Captures CSV/file downloads made through Blob + URL.createObjectURL.
  const downloads = [];
  function Blob(parts, o) { this.parts = parts || []; this.type = (o && o.type) || ''; this.text = this.parts.join(''); }
  const URLStub = {
    createObjectURL: (b) => { downloads.push(b); return 'blob:test/' + downloads.length; },
    revokeObjectURL: () => {}
  };

  const windowObj = {
    location,
    history,
    addEventListener: (ev, fn) => { (listeners['win:' + ev] = listeners['win:' + ev] || []).push(fn); },
    localStorage,
    document
  };

  const sandbox = {
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    console,
    navigator: { userAgent: 'node-test' },
    location: windowObj.location,
    history,
    Blob,
    URL: URLStub,
    localStorage,
    document,
    window: windowObj,
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
  };
  windowObj.window = windowObj;

  vm.createContext(sandbox);
  scripts.forEach((code, idx) => {
    vm.runInContext(code, sandbox, { filename: `index.html#script-${idx}` });
  });

  return {
    sandbox,
    api: sandbox,
    elements,
    historyCalls,
    downloads,
    makeElement,
    setElement: (id, el) => { elements[id] = el || makeElement(id); return elements[id]; },
    run: (js) => vm.runInContext(js, sandbox)
  };
}

module.exports = { createUiSandbox, makeElement, DEFAULT_HTML };
