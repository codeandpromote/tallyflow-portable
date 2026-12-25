#!/usr/bin/env node
/*
 * Render smoke test.
 *
 * Runs the WHOLE application script against a stub DOM and draws every
 * screen and every modal, with several different books. A syntax check
 * cannot catch a misspelled function name inside a template string;
 * this does.
 *
 * Run from the project root:   node src/test_render.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.dirname(__dirname);
const HTML = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
let script = HTML.split('<script>')[1].split('</script>')[0];

// Export the internals instead of booting against a real host.
const EXPORTS = [
  'renderGateway', 'renderVoucherEntry', 'renderDayBook', 'renderCashBook',
  'renderCashFlow', 'renderRokadSheet', 'renderParties', 'renderOutstanding',
  'renderMasterControl', 'openCompanyModal', 'openPaymentModesModal',
  'openPartyModal', 'openBackupModal', 'openWhatsAppModal', 'openPasswordModal',
  'buildPartyMessage', 'buildCompanyMessage', 'runIntegrityChecks',
  'createDefaultData', 'emptyData', 'normaliseData', 'setView', 'render',
  'updateHeader', 'drawCashFlowChart', 'getActiveCompany', 'waPhone'
];
const epilogue = `
  globalThis.__APP = { ${EXPORTS.join(', ')},
    setDb(next) { db = next; }, getDb() { return db; },
    setToday(iso) { TODAY = iso; }, getUi() { return ui; },
    setWa(k, v) { waState[k] = v; }
  };
`;
if (!script.includes('\n  boot();')) throw new Error('could not find the boot() call');
script = script.replace('\n  boot();', '\n' + epilogue + '\n');

// --- stub DOM -------------------------------------------------------------
const ctxStub = new Proxy({}, {
  get(t, k) {
    if (k === 'canvas') return { width: 800, height: 240 };
    if (['fillStyle', 'strokeStyle', 'font', 'textAlign', 'lineWidth', 'globalAlpha'].includes(k)) return '';
    return () => {};
  },
  set() { return true; }
});

function makeEl(tag) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    children: [], style: {}, dataset: {}, classList: {
      add() {}, remove() {}, toggle() {}, contains() { return false; }
    },
    value: '', textContent: '', _innerHTML: '', hidden: false, disabled: false,
    checked: false, files: [], selectedOptions: [{ dataset: {} }],
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    appendChild(c) { this.children.push(c); return c; }, removeChild() {}, remove() {},
    setAttribute() {}, getAttribute() { return null; }, focus() {}, select() {}, click() {},
    querySelector() { return makeEl('div'); },
    querySelectorAll() { return []; },
    getContext() { return ctxStub; },
    getBoundingClientRect() { return { width: 820, height: 240, top: 0, left: 0 }; },
    attributes: {}
  };
  el.parentElement = {
    getBoundingClientRect: () => ({ width: 820, height: 240 }),
    appendChild() {}, querySelectorAll: () => []
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._innerHTML; },
    // Assigning innerHTML is where a bad template blows up; record it so
    // the test can assert the screen actually produced markup.
    set(v) { this._innerHTML = String(v); }
  });
  return el;
}

const elements = {};
const sandbox = {
  console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval,
  URLSearchParams, Promise, JSON, Math, Date, Number, String, Object, Array,
  isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  Blob: function () { return {}; },
  FileReader: function () { return { readAsText() {}, onload: null }; },
  TextEncoder: require('util').TextEncoder,
  DataView, Uint8Array, ArrayBuffer, BitConverter: null,
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  navigator: { clipboard: { writeText: async () => {} }, sendBeacon: () => true },
  localStorage: {
    _d: {}, getItem(k) { return this._d[k] ?? null; },
    setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; }
  },
  fetch: async () => ({ status: 200, json: async () => ({ ok: true }) }),
  location: { search: '', protocol: 'file:' },
  document: {
    getElementById(id) {
      if (!elements[id]) elements[id] = makeEl('div');
      return elements[id];
    },
    querySelectorAll() { return []; },
    querySelector() { return makeEl('div'); },
    createElement(tag) { return makeEl(tag); },
    addEventListener() {},
    execCommand() { return true; },
    body: makeEl('body'),
    visibilityState: 'visible'
  },
  window: { addEventListener() {}, devicePixelRatio: 1, print() {}, open() {} }
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const errors = [];
try {
  vm.runInContext(script, sandbox, { filename: 'tallyflow.js' });
} catch (e) {
  console.error('The application script threw while loading:\n' + e.stack);
  process.exit(1);
}
const APP = sandbox.__APP;

// --- harness --------------------------------------------------------------
let passed = 0;
function attempt(label, fn) {
  const before = elements.mainContent ? elements.mainContent.innerHTML.length : 0;
  try {
    fn();
    passed++;
    console.log('  PASS  ' + label);
  } catch (e) {
    errors.push(label + ' -> ' + e.message);
    console.log('  FAIL  ' + label + '  ->  ' + e.message);
  }
}
function section(n) { console.log('\n' + n + '\n' + '-'.repeat(n.length)); }

const main = sandbox.document.getElementById('mainContent');

function drawsSomething(label, fn, mustContain) {
  attempt(label, () => {
    main._innerHTML = '';
    fn();
    if (!main.innerHTML || main.innerHTML.length < 50) {
      throw new Error('the screen produced no markup');
    }
    if (main.innerHTML.includes('undefined undefined')) {
      throw new Error('the markup contains "undefined undefined"');
    }
    if (/\$\{/.test(main.innerHTML)) {
      throw new Error('an unresolved ${...} placeholder reached the markup');
    }
    (mustContain || []).forEach(t => {
      if (!main.innerHTML.includes(t)) throw new Error('expected the screen to mention "' + t + '"');
    });
  });
}

// --- books to render ------------------------------------------------------
const sample = APP.createDefaultData();
const empty = APP.emptyData();

const messy = APP.normaliseData(JSON.parse(JSON.stringify(sample)));
messy.vouchers.push({
  id: 'vx1', companyId: messy.companies[0].id, vno: 'RCP/900', date: '2026-12-25',
  type: 'Receipt', mode: 'Cash + Bank', partyId: messy.parties[0].id,
  paymentSplits: [{ mode: 'Cash', amount: 1000 }, { mode: 'Bank', amount: 2000 }],
  billAllocations: [{ billId: messy.vouchers[0].id, billNo: 'SAL/001', amount: 3000 }],
  againstBillId: '', againstBillNo: 'SAL/001', amount: 3000, discount: 250,
  narration: 'Part payment <with> "quotes" & ampersand'
});
messy.vouchers.push({
  id: 'vx2', companyId: messy.companies[0].id, vno: 'PMT/900', date: '2026-12-25',
  type: 'Payment', mode: 'Bank', partyId: 'GONE_PARTY', paymentSplits: [],
  billAllocations: [], againstBillId: '', againstBillNo: '',
  partyNameSnapshot: 'Deleted Supplier', amount: 5000, discount: 0, narration: 'Bank payment'
});
messy.parties.push({
  id: 'px', companyId: messy.companies[0].id, name: 'O\'Brien & Sons <Ltd>',
  type: 'Both', phone: '98300 11223', openingBalance: -5000
});

const books = [['sample book', sample], ['empty book', empty], ['awkward book', messy]];

for (const [name, data] of books) {
  section('Screens — ' + name);
  APP.setDb(data);
  APP.setToday('2026-12-25');

  drawsSomething('Gateway', () => APP.renderGateway(main), ['Cash-in-Hand', 'Bills Pending']);
  drawsSomething('Day Book', () => APP.renderDayBook(main), ['Day Book']);
  drawsSomething('Cash & Bank Book', () => APP.renderCashBook(main), ['Running Balance']);
  drawsSomething('Cash Flow', () => APP.renderCashFlow(main), ['Cash Flow Statement']);
  drawsSomething('Rokad Sheet', () => APP.renderRokadSheet(main), ['DAILY ROKAD']);
  drawsSomething('Party Ledgers', () => APP.renderParties(main), ['Party Ledgers']);
  drawsSomething('Outstanding', () => APP.renderOutstanding(main), ['Outstanding Bills']);
  drawsSomething('Master Control', () => APP.renderMasterControl(main), ['Books Integrity Check']);

  section('Voucher entry, every type — ' + name);
  ['Receipt', 'Payment', 'Sales', 'Purchase', 'Contra', 'Journal'].forEach(t => {
    APP.getUi().voucherType = t;
    APP.getUi().editingVoucherId = null;
    APP.getUi().voucherTargetCompanyId = null;
    APP.getUi().multiSalesMode = false;
    drawsSomething(t + ' voucher', () => APP.renderVoucherEntry(main));
  });
  attempt('Multi-Sales grid', () => {
    APP.getUi().voucherType = 'Sales';
    APP.getUi().multiSalesMode = true;
    APP.renderVoucherEntry(main);
    APP.getUi().multiSalesMode = false;
  });
  if (data.vouchers.length) {
    attempt('editing an existing voucher', () => {
      const v = data.vouchers[0];
      APP.getUi().editingVoucherId = v.id;
      APP.getUi().voucherType = v.type;
      APP.getUi().voucherTargetCompanyId = v.companyId;
      APP.renderVoucherEntry(main);
      APP.getUi().editingVoucherId = null;
    });
    attempt('switching type mid-edit keeps the edit', () => {
      const v = data.vouchers[0];
      APP.getUi().editingVoucherId = v.id;
      APP.getUi().voucherType = 'Journal';
      APP.renderVoucherEntry(main);
      if (APP.getUi().editingVoucherId !== v.id) throw new Error('the edit was dropped');
      APP.getUi().editingVoucherId = null;
    });
  }

  section('Modals — ' + name);
  attempt('Company modal', () => APP.openCompanyModal());
  attempt('Company modal (editing)', () => APP.openCompanyModal(data.companies[0].id));
  attempt('Payment modes modal', () => APP.openPaymentModesModal(data.companies[0].id, null));
  attempt('Party modal (new)', () => APP.openPartyModal(null, data.companies[0].id, null));
  if (data.parties.length) {
    attempt('Party modal (editing)', () => APP.openPartyModal(data.parties[0], data.parties[0].companyId, null));
  }
  attempt('Backup modal', () => APP.openBackupModal());
  attempt('WhatsApp company summary', () => APP.openWhatsAppModal('company'));
  if (data.parties.length) {
    attempt('WhatsApp party reminder', () => APP.openWhatsAppModal('party', data.parties[0].id));
  }

  section('Integrity check — ' + name);
  attempt('runs and returns rows', () => {
    const rows = APP.runIntegrityChecks();
    if (!Array.isArray(rows) || !rows.length) throw new Error('no checks returned');
    rows.forEach(r => {
      if (!['pass', 'warn', 'fail'].includes(r.level)) throw new Error('bad level ' + r.level);
      if (!r.title) throw new Error('a check has no title');
    });
  });
  attempt('a clean book reports no problems', () => {
    if (name === 'awkward book') return;   // deliberately broken, see below
    const bad = APP.runIntegrityChecks().filter(r => r.level === 'fail');
    if (bad.length) throw new Error('unexpected problems: ' + bad.map(b => b.title).join('; '));
  });
}

// --- WhatsApp message content --------------------------------------------
section('WhatsApp message text');
APP.setDb(APP.createDefaultData());
APP.setToday('2026-12-25');
const db2 = APP.getDb();
const partyWithBill = db2.parties.find(p => p.id === 'p_1');

attempt('party reminder names the party and the total', () => {
  const msg = APP.buildPartyMessage(partyWithBill.id);
  ['Bengal Agro Packaging', 'Payment Reminder', 'Total Outstanding', 'Rs '].forEach(t => {
    if (!msg.includes(t)) throw new Error('missing "' + t + '"');
  });
  if (msg.includes('₹')) throw new Error('the rupee glyph should not appear in WhatsApp text');
  if (msg.includes('undefined')) throw new Error('the message contains "undefined"');
});
attempt('party reminder lists each pending bill', () => {
  const msg = APP.buildPartyMessage(partyWithBill.id);
  if (!/SAL\/\d+/.test(msg)) throw new Error('no bill number in the message');
  if (!/\d+ days? old/.test(msg)) throw new Error('no ageing in the message');
});
attempt('a settled party gets a statement, not a demand', () => {
  const clean = APP.createDefaultData();
  clean.vouchers = [];
  APP.setDb(clean);
  const msg = APP.buildPartyMessage('p_1');
  if (msg.includes('Payment Reminder')) throw new Error('should not demand payment');
  APP.setDb(db2);
});
attempt('company summary splits collect from pay', () => {
  const msg = APP.buildCompanyMessage();
  if (!msg.includes('Pending Payments Summary')) throw new Error('missing heading');
  if (msg.includes('undefined')) throw new Error('the summary contains "undefined"');
});
attempt('balances stay out of the summary unless asked for', () => {
  APP.setWa('includeBalances', false);
  if (APP.buildCompanyMessage().includes('Internal:')) throw new Error('balances leaked by default');
  APP.setWa('includeBalances', true);
  if (!APP.buildCompanyMessage().includes('Internal:')) throw new Error('balances not added when asked');
  APP.setWa('includeBalances', false);
});
attempt('phone numbers normalise for wa.me links', () => {
  const cases = [['9830011223', '919830011223'], ['+91 98300 11223', '919830011223'],
                 ['09830011223', '919830011223'], ['', '']];
  cases.forEach(([inp, want]) => {
    if (APP.waPhone(inp) !== want) throw new Error(inp + ' became ' + APP.waPhone(inp));
  });
});

// --- deliberately broken book should be caught ---------------------------
section('Integrity check catches real problems');
attempt('an unbalanced book is reported', () => {
  const broken = APP.createDefaultData();
  broken.vouchers.push({
    id: 'bad1', companyId: broken.companies[0].id, vno: 'SAL/500', date: '2026-12-25',
    type: 'Sales', mode: 'Credit', partyId: '', paymentSplits: [], billAllocations: [],
    againstBillId: '', againstBillNo: '', amount: 1000, discount: 0, narration: ''
  });
  broken.vouchers.push({
    id: 'bad2', companyId: broken.companies[0].id, vno: 'RCP/500', date: '2026-12-25',
    type: 'Receipt', mode: 'Cash + Bank', partyId: 'p_1',
    paymentSplits: [{ mode: 'Cash', amount: 10 }, { mode: 'Bank', amount: 10 }],
    billAllocations: [], againstBillId: '', againstBillNo: '',
    amount: 5000, discount: 0, narration: ''
  });
  APP.setDb(broken);
  const rows = APP.runIntegrityChecks();
  const titles = rows.filter(r => r.level === 'fail').map(r => r.title).join(' | ');
  if (!titles.includes('credit bill')) throw new Error('did not catch the party-less credit bill');
  if (!titles.includes('split payments')) throw new Error('did not catch the bad split total');
});

console.log('\n' + '='.repeat(60));
if (errors.length) {
  console.log(passed + ' passed, ' + errors.length + ' FAILED');
  errors.forEach(e => console.log('   - ' + e));
  process.exit(1);
}
console.log('All ' + passed + ' render tests passed.');
