#!/usr/bin/env node
/*
 * Accounting engine tests for TallyFlow Portable.
 *
 * Loads src/app/10_core.js, closes the IIFE with an export epilogue and
 * exercises the engine against a stubbed DOM. Run from the project root:
 *
 *     node src/test_engine.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.dirname(__dirname);
const CORE = path.join(ROOT, 'src', 'app', '10_core.js');

// --- minimal DOM / browser stubs -----------------------------------------
const noop = () => {};
const stubEl = {
  classList: { add: noop, remove: noop, toggle: noop },
  addEventListener: noop, appendChild: noop, remove: noop, removeChild: noop,
  querySelectorAll: () => [], querySelector: () => null, focus: noop, select: noop,
  style: {}, dataset: {}, hidden: false, value: '', textContent: '', innerHTML: '',
  setAttribute: noop, getAttribute: () => null, dispatchEvent: noop, disabled: false
};
const sandbox = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  URLSearchParams,
  Blob: function () {}, FileReader: function () {},
  navigator: { clipboard: { writeText: async () => {} }, sendBeacon: noop },
  localStorage: {
    _d: {},
    getItem(k) { return this._d[k] === undefined ? null : this._d[k]; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; }
  },
  fetch: async () => ({ json: async () => ({ ok: true }), status: 200 }),
  location: { search: '', protocol: 'file:' },
  document: {
    getElementById: () => Object.assign({}, stubEl),
    querySelectorAll: () => [],
    querySelector: () => null,
    createElement: () => Object.assign({}, stubEl),
    addEventListener: noop,
    body: Object.assign({}, stubEl)
  },
  window: { addEventListener: noop, devicePixelRatio: 1 }
};
sandbox.globalThis = sandbox;

const EXPORTS = [
  'isoLocal', 'todayISO', 'parseISO', 'addDays', 'daysBetween', 'startOfMonthISO', 'prettyDate',
  'fmtINR', 'fmtMoneyPlain', 'escHtml',
  'createDefaultData', 'emptyData', 'normaliseData', 'defaultPaymentModes',
  'getVoucherCashImpact', 'getVoucherPartyDelta', 'getVoucherPostings',
  'computePartyBalance', 'computeCompanyBalances', 'getPartyPendingBills',
  'getCompanyOutstanding', 'nextVoucherNo', 'voucherNoExists',
  'getCompanyPaymentModes', 'getPaymentModeGroup', 'getPartyName',
  'getCompanyVouchers', 'getCompanyParties', 'computeRokadSheet',
  'ageText', 'ageClass', 'vTypeLabel'
];

const epilogue = `
  globalThis.__TF = { ${EXPORTS.join(', ')},
    setDb(next) { db = next; },
    getDb() { return db; },
    setToday(iso) { TODAY = iso; },
    getToday() { return TODAY; },
    getUi() { return ui; }
  };
})();
`;

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(CORE, 'utf8') + epilogue, sandbox, { filename: '10_core.js' });
const TF = sandbox.__TF;

// --- tiny test harness ----------------------------------------------------
let passed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failures.push(msg); console.log('  FAIL  ' + msg); }
}
function near(a, b, msg, tol) {
  ok(Math.abs(a - b) < (tol === undefined ? 0.005 : tol),
     msg + '  (got ' + Number(a).toFixed(2) + ', expected ' + Number(b).toFixed(2) + ')');
}
function section(name) { console.log('\n' + name + '\n' + '-'.repeat(name.length)); }

// --- fixtures -------------------------------------------------------------
const C = 'c1';
function book(vouchers, parties, opening) {
  return {
    schema: 3,
    activeCompanyId: C,
    settings: { autoLockMinutes: 15, businessPhone: '', signature: '' },
    companies: [{
      id: C, name: 'Sarvah Polyfab', gstin: '', fy: 'FY 2026-27',
      openingCash: (opening && opening.cash) || 0,
      openingBank: (opening && opening.bank) || 0,
      paymentModes: [
        { id: 'pm_cash', name: 'Cash', group: 'Cash' },
        { id: 'pm_bank', name: 'Bank', group: 'Bank' },
        { id: 'pm_upi', name: 'UPI / GPay', group: 'Bank' },
        { id: 'pm_petty', name: 'Petty Cash', group: 'Cash' }
      ]
    }],
    parties: parties || [],
    vouchers: (vouchers || []).map((v, i) => Object.assign({
      id: 'v' + i, companyId: C, vno: 'X/' + i, date: '2026-12-20',
      mode: 'Cash', partyId: '', paymentSplits: [], billAllocations: [],
      againstBillId: '', againstBillNo: '', amount: 0, discount: 0, narration: ''
    }, v))
  };
}
const P1 = { id: 'p1', companyId: C, name: 'Bengal Agro', type: 'Debtor', phone: '9830011223', openingBalance: 0 };
const P2 = { id: 'p2', companyId: C, name: 'Haldia Polymer', type: 'Creditor', phone: '', openingBalance: 0 };

TF.setToday('2026-12-25');

// =========================================================================
section('Dates (the timezone bug)');
ok(TF.addDays('2026-12-16', 1) === '2026-12-17', 'next day moves forward by one');
ok(TF.addDays('2026-12-16', -1) === '2026-12-15', 'previous day moves back by one');
ok(TF.addDays('2026-12-31', 1) === '2027-01-01', 'crosses into the new year');
ok(TF.addDays('2027-01-01', -1) === '2026-12-31', 'crosses back over the new year');
ok(TF.addDays('2028-02-28', 1) === '2028-02-29', 'handles a leap day');
ok(TF.addDays('2026-02-28', 1) === '2026-03-01', 'handles a non-leap February');
ok(TF.daysBetween('2026-12-01', '2026-12-25') === 24, 'counts days between two dates');
ok(TF.daysBetween('2026-12-25', '2026-12-25') === 0, 'same date is zero days');
ok(TF.startOfMonthISO('2026-12-25') === '2026-12-01', 'start of month');
ok(TF.prettyDate('2026-12-25') === '25-Dec-2026', 'human-readable date');
let roundTrips = true;
for (let i = -400; i <= 400; i++) {
  const iso = TF.addDays('2026-12-25', i);
  if (TF.addDays(iso, -i) !== '2026-12-25') { roundTrips = false; break; }
}
ok(roundTrips, 'stepping forwards then back lands on the same day, 800 times over');

// =========================================================================
section('Cash and bank movement per voucher');
TF.setDb(book([], [P1], { cash: 100000, bank: 500000 }));
const imp = v => TF.getVoucherCashImpact(Object.assign({ companyId: C, amount: 1000, paymentSplits: [] }, v));

near(imp({ type: 'Receipt', mode: 'Cash' }).cashDelta, 1000, 'cash receipt raises cash');
near(imp({ type: 'Receipt', mode: 'Cash' }).bankDelta, 0, 'cash receipt leaves bank alone');
near(imp({ type: 'Receipt', mode: 'Bank' }).bankDelta, 1000, 'bank receipt raises bank');
near(imp({ type: 'Receipt', mode: 'Bank' }).cashDelta, 0, 'bank receipt leaves cash alone');
near(imp({ type: 'Receipt', mode: 'UPI / GPay' }).bankDelta, 1000, 'UPI maps to bank');
near(imp({ type: 'Receipt', mode: 'Petty Cash' }).cashDelta, 1000, 'a custom cash mode maps to cash');
near(imp({ type: 'Payment', mode: 'Cash' }).cashDelta, -1000, 'cash payment lowers cash');
near(imp({ type: 'Payment', mode: 'Bank' }).bankDelta, -1000, 'bank payment lowers bank');
near(imp({ type: 'Payment', mode: 'Bank' }).cashDelta, 0, 'bank payment does NOT touch cash');
near(imp({ type: 'Sales', mode: 'Cash' }).cashDelta, 1000, 'cash sale raises cash');
near(imp({ type: 'Sales', mode: 'Credit' }).cashDelta, 0, 'credit sale moves no money');
near(imp({ type: 'Sales', mode: 'Credit' }).bankDelta, 0, 'credit sale moves no bank');
near(imp({ type: 'Purchase', mode: 'Cash' }).cashDelta, -1000, 'cash purchase lowers cash');
near(imp({ type: 'Purchase', mode: 'Credit' }).cashDelta, 0, 'credit purchase moves no money');
near(imp({ type: 'Contra', mode: 'Bank->Cash' }).cashDelta, 1000, 'withdrawal raises cash');
near(imp({ type: 'Contra', mode: 'Bank->Cash' }).bankDelta, -1000, 'withdrawal lowers bank');
near(imp({ type: 'Contra', mode: 'Cash->Bank' }).cashDelta, -1000, 'deposit lowers cash');
near(imp({ type: 'Contra', mode: 'Cash->Bank' }).bankDelta, 1000, 'deposit raises bank');
const contra = imp({ type: 'Contra', mode: 'Bank->Cash' });
near(contra.cashDelta + contra.bankDelta, 0, 'a contra nets to zero overall');
near(imp({ type: 'Journal', mode: 'Dr' }).cashDelta, 0, 'journal moves no cash');

const split = imp({ type: 'Receipt', mode: 'Cash + Bank', amount: 1000,
  paymentSplits: [{ mode: 'Cash', amount: 400 }, { mode: 'Bank', amount: 600 }] });
near(split.cashDelta, 400, 'split receipt puts the cash part in cash');
near(split.bankDelta, 600, 'split receipt puts the bank part in bank');
const splitPay = imp({ type: 'Payment', mode: 'Cash + Bank', amount: 1000,
  paymentSplits: [{ mode: 'Cash', amount: 250 }, { mode: 'UPI / GPay', amount: 750 }] });
near(splitPay.cashDelta, -250, 'split payment takes the cash part out of cash');
near(splitPay.bankDelta, -750, 'split payment takes the bank part out of bank');

// =========================================================================
section('Double entry');
const types = [
  { type: 'Receipt', mode: 'Cash', amount: 5000, discount: 500, partyId: 'p1' },
  { type: 'Receipt', mode: 'Cash + Bank', amount: 5000, discount: 0, partyId: 'p1',
    paymentSplits: [{ mode: 'Cash', amount: 2000 }, { mode: 'Bank', amount: 3000 }] },
  { type: 'Payment', mode: 'Bank', amount: 7000, discount: 300, partyId: 'p2' },
  { type: 'Sales', mode: 'Credit', amount: 12000, partyId: 'p1' },
  { type: 'Sales', mode: 'Cash', amount: 3000, partyId: '' },
  { type: 'Purchase', mode: 'Credit', amount: 9000, partyId: 'p2' },
  { type: 'Purchase', mode: 'Bank', amount: 4000, partyId: 'p2' },
  { type: 'Contra', mode: 'Bank->Cash', amount: 25000, partyId: '' },
  { type: 'Contra', mode: 'Cash->Bank', amount: 15000, partyId: '' },
  { type: 'Journal', mode: 'Dr', amount: 800, partyId: 'p1' },
  { type: 'Journal', mode: 'Cr', amount: 800, partyId: 'p1' }
];
TF.setDb(book([], [P1, P2], { cash: 0, bank: 0 }));
types.forEach(t => {
  const v = Object.assign({ companyId: C, paymentSplits: [], discount: 0 }, t);
  const p = TF.getVoucherPostings(v);
  const dr = p.dr.reduce((s, x) => s + x.amount, 0);
  const cr = p.cr.reduce((s, x) => s + x.amount, 0);
  near(dr, cr, t.type + ' / ' + t.mode + ' posts equal debit and credit');
});

// =========================================================================
section('Party balances');
TF.setDb(book([
  { type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 84000, vno: 'SAL/001', date: '2026-12-10' },
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 50000, vno: 'RCP/001', date: '2026-12-15' }
], [P1], { cash: 0, bank: 0 }));
near(TF.computePartyBalance(TF.getDb().parties[0]), 34000, 'credit sale less receipt leaves the balance owed');

TF.setDb(book([
  { type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 10000, vno: 'SAL/001', date: '2026-12-10' },
  { type: 'Receipt', mode: 'Cash', partyId: 'p1', amount: 9500, discount: 500, vno: 'RCP/001', date: '2026-12-15' }
], [P1], { cash: 0, bank: 0 }));
near(TF.computePartyBalance(TF.getDb().parties[0]), 0, 'a receipt plus its discount clears the bill exactly');

TF.setDb(book([
  { type: 'Purchase', mode: 'Credit', partyId: 'p2', amount: 20000, vno: 'PUR/001', date: '2026-12-10' },
  { type: 'Payment', mode: 'Bank', partyId: 'p2', amount: 19000, discount: 1000, vno: 'PMT/001', date: '2026-12-14' }
], [P2], { cash: 0, bank: 0 }));
near(TF.computePartyBalance(TF.getDb().parties[0]), 0, 'a payment plus discount received clears a purchase bill');

TF.setDb(book([
  { type: 'Sales', mode: 'Cash', partyId: 'p1', amount: 5000, vno: 'SAL/001' }
], [P1], { cash: 0, bank: 0 }));
near(TF.computePartyBalance(TF.getDb().parties[0]), 0, 'a cash sale does not put anything on the party account');

TF.setDb(book([], [Object.assign({}, P1, { openingBalance: 45000 })], { cash: 0, bank: 0 }));
near(TF.computePartyBalance(TF.getDb().parties[0]), 45000, 'opening balance carries into the closing balance');

// =========================================================================
section('Company balances');
TF.setDb(book([
  { type: 'Receipt', mode: 'Cash', amount: 40000, partyId: 'p1', date: '2026-12-25' },
  { type: 'Receipt', mode: 'Bank', amount: 75000, partyId: 'p1', date: '2026-12-20' },
  { type: 'Payment', mode: 'Cash', amount: 3800, date: '2026-12-25' },
  { type: 'Payment', mode: 'Bank', amount: 95000, partyId: 'p2', date: '2026-12-22' },
  { type: 'Sales', mode: 'Cash', amount: 22400, date: '2026-12-24' },
  { type: 'Sales', mode: 'Credit', amount: 84000, partyId: 'p1', date: '2026-12-10' },
  { type: 'Contra', mode: 'Bank->Cash', amount: 25000, date: '2026-12-25' }
], [P1, P2], { cash: 185000, bank: 640000 }));
const bal = TF.computeCompanyBalances(TF.getDb().companies[0]);
near(bal.cash, 185000 + 40000 - 3800 + 22400 + 25000, 'cash in hand adds up');
near(bal.bank, 640000 + 75000 - 95000 - 25000, 'bank balance adds up');
near(bal.totalLiquidity, bal.cash + bal.bank, 'total liquidity is cash plus bank');
near(bal.todayIn, 40000 + 3800 * 0 + 0 + 40000 * 0, 'today inflow counts only today', 40000);
near(bal.todayNet, bal.todayIn - bal.todayOut, 'today net is inflow less outflow');
ok(bal.todayIn === 40000, 'contra is excluded from today inflow (got ' + bal.todayIn + ')');
ok(bal.todayOut === 3800, 'today outflow counts only today (got ' + bal.todayOut + ')');
near(bal.totalSales, 22400 + 84000, 'total sales covers cash and credit sales');

// =========================================================================
section('Bill-by-bill settlement');
TF.setDb(book([
  { id: 'b1', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 100000, vno: 'SAL/001', date: '2026-12-01' },
  { id: 'b2', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 50000, vno: 'SAL/002', date: '2026-12-10' },
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 30000, vno: 'RCP/001', date: '2026-12-15',
    billAllocations: [{ billId: 'b1', billNo: 'SAL/001', amount: 30000 }] }
], [P1], { cash: 0, bank: 0 }));
let bills = TF.getPartyPendingBills(C, 'p1', null);
near(bills.find(b => b.id === 'b1').pending, 70000, 'part payment leaves the rest of bill 1 pending');
near(bills.find(b => b.id === 'b2').pending, 50000, 'bill 2 is untouched');
ok(bills.find(b => b.id === 'b1').daysPending === 24, 'bill ageing counts from the bill date');

TF.setDb(book([
  { id: 'b1', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 100000, vno: 'SAL/001', date: '2026-12-01' },
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 98000, discount: 2000, vno: 'RCP/001', date: '2026-12-15',
    billAllocations: [{ billId: 'b1', billNo: 'SAL/001', amount: 98000 }] }
], [P1], { cash: 0, bank: 0 }));
near(TF.getPartyPendingBills(C, 'p1', null)[0].pending, 0, 'discount closes the remaining gap on a bill');

TF.setDb(book([
  { id: 'b1', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 60000, vno: 'SAL/001', date: '2026-12-01' },
  { id: 'b2', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 40000, vno: 'SAL/002', date: '2026-12-05' },
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 100000, vno: 'RCP/001', date: '2026-12-20',
    billAllocations: [
      { billId: 'b1', billNo: 'SAL/001', amount: 60000 },
      { billId: 'b2', billNo: 'SAL/002', amount: 40000 }] }
], [P1], { cash: 0, bank: 0 }));
bills = TF.getPartyPendingBills(C, 'p1', null);
ok(bills.every(b => b.pending === 0), 'one receipt can settle several bills at once');

TF.setDb(book([
  { id: 'b1', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 10000, vno: 'SAL/001', date: '2026-12-01' },
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 15000, vno: 'RCP/001', date: '2026-12-20',
    billAllocations: [{ billId: 'b1', billNo: 'SAL/001', amount: 15000 }] }
], [P1], { cash: 0, bank: 0 }));
bills = TF.getPartyPendingBills(C, 'p1', null);
ok(bills[0].pending === 0, 'over-allocation never produces a negative pending figure');
near(bills[0].settled, 10000, 'settled is capped at the bill value');

TF.setDb(book([
  { id: 'b1', type: 'Purchase', mode: 'Credit', partyId: 'p2', amount: 80000, vno: 'PUR/001', date: '2026-12-02' },
  { type: 'Payment', mode: 'Bank', partyId: 'p2', amount: 30000, vno: 'PMT/001', date: '2026-12-18',
    billAllocations: [{ billId: 'b1', billNo: 'PUR/001', amount: 30000 }] }
], [P2], { cash: 0, bank: 0 }));
near(TF.getPartyPendingBills(C, 'p2', null)[0].pending, 50000, 'payments settle purchase bills the same way');

TF.setDb(book([
  { id: 'b1', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 10000, vno: 'SAL/001', date: '2026-12-01' },
  { id: 'r1', type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 10000, vno: 'RCP/001', date: '2026-12-20',
    billAllocations: [{ billId: 'b1', billNo: 'SAL/001', amount: 10000 }] }
], [P1], { cash: 0, bank: 0 }));
near(TF.getPartyPendingBills(C, 'p1', 'r1')[0].pending, 10000,
     'the receipt being edited is excluded, so its own bill shows as open again');

// =========================================================================
section('Outstanding register');
TF.setDb(book([
  { id: 'b1', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 60000, vno: 'SAL/001', date: '2026-10-01' },
  { id: 'b2', type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 40000, vno: 'SAL/002', date: '2026-12-20' },
  { id: 'b3', type: 'Purchase', mode: 'Credit', partyId: 'p2', amount: 25000, vno: 'PUR/001', date: '2026-12-05' },
  { id: 'b4', type: 'Sales', mode: 'Cash', partyId: 'p1', amount: 9000, vno: 'SAL/003', date: '2026-12-21' }
], [P1, P2], { cash: 0, bank: 0 }));
const outs = TF.getCompanyOutstanding(C);
ok(outs.length === 3, 'only credit bills appear as outstanding (got ' + outs.length + ')');
ok(outs[0].vno === 'SAL/001', 'the oldest bill sorts to the top');
near(outs.reduce((s, b) => s + b.pending, 0), 125000, 'total outstanding adds up');
ok(outs.filter(b => b.type === 'Sales').length === 2, 'receivables counted separately');
ok(outs.filter(b => b.type === 'Purchase').length === 1, 'payables counted separately');

// =========================================================================
section('Rokad daily cash sheet');
function rokadCase(label, vouchers, opening) {
  TF.setDb(book(vouchers, [P1, P2], opening));
  const R = TF.computeRokadSheet([C], '2026-12-25');
  near(R.closingCash, R.openingCash + R.netCashDelta,
       label + ': closing equals opening plus the day\'s cash movement');
  near(R.totalJama - R.totalNaam, R.closingCash, label + ': Jama minus Naam equals closing');
  return R;
}

let R = rokadCase('cash only', [
  { type: 'Receipt', mode: 'Cash', partyId: 'p1', amount: 40000, date: '2026-12-25' },
  { type: 'Payment', mode: 'Cash', amount: 3800, date: '2026-12-25', narration: 'Diesel' }
], { cash: 100000, bank: 0 });
near(R.closingCash, 136200, 'cash only: closing cash is right');
near(R.genExpTotal, 3800, 'a cash expense with no party is grouped under expenses');

R = rokadCase('bank receipt', [
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 75000, date: '2026-12-25' }
], { cash: 100000, bank: 0 });
near(R.closingCash, 100000, 'a bank receipt leaves cash in hand unchanged');
near(R.bankDepTotal, 75000, 'the bank receipt is carried across as a deposit');

// This is the case the old build got wrong.
R = rokadCase('bank payment', [
  { type: 'Payment', mode: 'Bank', partyId: 'p2', amount: 95000, date: '2026-12-25' }
], { cash: 100000, bank: 500000 });
near(R.closingCash, 100000, 'a bank payment does NOT reduce cash in hand');
near(R.bankPayTotal, 95000, 'the bank payment is still shown, as a memo');
near(R.totalNaam, 0, 'the bank payment is kept out of the cash column total');

R = rokadCase('mixed day', [
  { type: 'Receipt', mode: 'Cash', partyId: 'p1', amount: 40000, date: '2026-12-25' },
  { type: 'Receipt', mode: 'Bank', partyId: 'p1', amount: 75000, date: '2026-12-25' },
  { type: 'Payment', mode: 'Cash', partyId: 'p2', amount: 12000, date: '2026-12-25' },
  { type: 'Payment', mode: 'Bank', partyId: 'p2', amount: 95000, date: '2026-12-25' },
  { type: 'Sales', mode: 'Cash', amount: 22400, date: '2026-12-25' },
  { type: 'Contra', mode: 'Bank->Cash', amount: 25000, date: '2026-12-25' },
  { type: 'Contra', mode: 'Cash->Bank', amount: 5000, date: '2026-12-25' },
  { type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 99999, date: '2026-12-25' }
], { cash: 100000, bank: 500000 });
near(R.closingCash, 100000 + 40000 - 12000 + 22400 + 25000 - 5000, 'mixed day: closing cash is right');
near(R.bankPayTotal, 95000, 'mixed day: bank payment shown as memo only');

R = rokadCase('split receipt', [
  { type: 'Receipt', mode: 'Cash + Bank', partyId: 'p1', amount: 50000, date: '2026-12-25',
    paymentSplits: [{ mode: 'Cash', amount: 20000 }, { mode: 'Bank', amount: 30000 }] }
], { cash: 100000, bank: 0 });
near(R.closingCash, 120000, 'split receipt: only the cash part stays in the box');
near(R.bankDepTotal, 30000, 'split receipt: the bank part is deposited');

R = rokadCase('carry forward', [
  { type: 'Receipt', mode: 'Cash', partyId: 'p1', amount: 10000, date: '2026-12-20' },
  { type: 'Payment', mode: 'Cash', amount: 4000, date: '2026-12-24' },
  { type: 'Receipt', mode: 'Cash', partyId: 'p1', amount: 7000, date: '2026-12-25' }
], { cash: 50000, bank: 0 });
near(R.openingCash, 56000, 'earlier days are carried forward into the opening figure');
near(R.closingCash, 63000, 'closing follows from the carried-forward opening');

R = rokadCase('empty day', [], { cash: 77000, bank: 0 });
near(R.closingCash, 77000, 'a day with no entries carries the balance straight through');

// =========================================================================
section('Voucher numbering');
TF.setDb(book([
  { type: 'Sales', vno: 'SAL/001', mode: 'Credit', partyId: 'p1', amount: 1 },
  { type: 'Sales', vno: 'SAL/002', mode: 'Credit', partyId: 'p1', amount: 1 },
  { type: 'Sales', vno: 'SAL/003', mode: 'Credit', partyId: 'p1', amount: 1 }
], [P1], { cash: 0, bank: 0 }));
ok(TF.nextVoucherNo(C, 'Sales') === 'SAL/004', 'next number follows the highest used');
TF.getDb().vouchers.splice(1, 1);                      // delete SAL/002
ok(TF.nextVoucherNo(C, 'Sales') === 'SAL/004',
   'deleting a voucher does not make the next one reuse a number');
ok(TF.nextVoucherNo(C, 'Receipt') === 'RCP/001', 'a fresh type starts at 001');
ok(TF.voucherNoExists(C, 'SAL/001', null) === true, 'duplicate numbers are detected');
ok(TF.voucherNoExists(C, 'sal/001', null) === true, 'duplicate detection ignores case');
ok(TF.voucherNoExists(C, 'SAL/999', null) === false, 'an unused number is not a duplicate');

// =========================================================================
section('Backup validation and migration');
ok(TF.normaliseData(null) === null, 'null is rejected');
ok(TF.normaliseData({}) === null, 'an object with no companies is rejected');
ok(TF.normaliseData({ companies: [] }) === null, 'an empty company list is rejected');
let migrated = TF.normaliseData({ companies: [{ id: 'c1', name: 'X' }], vouchers: [] });
ok(migrated !== null && Array.isArray(migrated.parties),
   'a backup with no parties array is repaired rather than accepted and crashed on later');
ok(migrated.companies[0].paymentModes.length === 4, 'missing payment modes are filled in');
ok(migrated.settings && migrated.settings.autoLockMinutes === 15, 'settings get defaults');
migrated = TF.normaliseData({
  companies: [{ id: 'c1', name: 'X' }],
  parties: [{ id: 'p1', companyId: 'GONE', name: 'Orphan' },
            { id: 'p2', companyId: 'c1', name: 'Good' }],
  vouchers: [{ id: 'v1', companyId: 'GONE', type: 'Sales', amount: 5 },
             { id: 'v2', companyId: 'c1', type: 'Nonsense', amount: 5 },
             { id: 'v3', companyId: 'c1', type: 'Sales', amount: -500, date: 'bad-date', partyId: 'p2' }]
});
ok(migrated.parties.length === 1, 'a party pointing at a missing company is dropped');
ok(migrated.vouchers.length === 1, 'vouchers with a missing company or unknown type are dropped');
ok(migrated.vouchers[0].amount === 500, 'a negative amount is normalised to positive');
ok(/^\d{4}-\d{2}-\d{2}$/.test(migrated.vouchers[0].date), 'an invalid date is replaced with a valid one');
ok(TF.normaliseData(JSON.parse(JSON.stringify(TF.createDefaultData()))) !== null,
   'the sample book round-trips through validation');

// =========================================================================
section('Deleted party handling');
TF.setDb(book([
  { type: 'Sales', mode: 'Credit', partyId: 'p1', amount: 1000, vno: 'SAL/001' }
], [], { cash: 0, bank: 0 }));
const orphanV = TF.getDb().vouchers[0];
ok(TF.getPartyName('p1', orphanV) === 'Unknown Party', 'a party with no name snapshot falls back');
orphanV.partyNameSnapshot = 'Bengal Agro';
ok(TF.getPartyName('p1', orphanV) === 'Bengal Agro (deleted)',
   'a deleted party still shows the name the voucher was booked against');
ok(TF.getPartyName('') === 'Cash / General Account', 'no party means the cash account');

// =========================================================================
section('Formatting');
ok(TF.fmtINR(185000).includes('1,85,000.00'), 'money uses the Indian digit grouping');
ok(TF.fmtINR(-500).startsWith('-'), 'negative money keeps its sign');
ok(TF.fmtMoneyPlain(185000) === 'Rs 1,85,000.00', 'WhatsApp money avoids the rupee glyph');
ok(TF.escHtml('<script>&"') === '&lt;script&gt;&amp;&quot;', 'html is escaped');
ok(TF.ageText(0) === 'Today' && TF.ageText(1) === '1 day' && TF.ageText(5) === '5 days', 'ageing reads naturally');
ok(TF.vTypeLabel('Receipt') === 'Money Received', 'Receipt is labelled Money Received');

// =========================================================================
console.log('\n' + '='.repeat(60));
if (failures.length) {
  console.log(passed + ' passed, ' + failures.length + ' FAILED');
  failures.forEach(f => console.log('   - ' + f));
  process.exit(1);
}
console.log('All ' + passed + ' accounting engine tests passed.');
