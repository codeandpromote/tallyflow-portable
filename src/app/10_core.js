(function() {
  'use strict';

  const STORAGE_KEY = 'tallyflow_ledger_v2';   // only used in browser-only fallback
  const APP_BUILD = '3.0';

  // ====================================================================
  // Dates
  // --------------------------------------------------------------------
  // The old build hard-coded TODAY and then built dates with
  // toISOString(), which converts to UTC. In India that rolls the date
  // back 5.5 hours, so "next day" appeared to do nothing and today's
  // vouchers never landed on the chart. Everything below works in local
  // time, and TODAY follows the real clock.
  // ====================================================================
  function isoLocal(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function todayISO() { return isoLocal(new Date()); }
  function parseISO(iso) {
    const parts = String(iso || '').split('-');
    if (parts.length !== 3) return null;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return isNaN(d.getTime()) ? null : d;
  }
  function addDays(iso, delta) {
    const d = parseISO(iso) || new Date();
    d.setDate(d.getDate() + delta);
    return isoLocal(d);
  }
  function daysBetween(fromISO, toISO) {
    const a = parseISO(fromISO), b = parseISO(toISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }
  function startOfMonthISO(iso) {
    const d = parseISO(iso) || new Date();
    return isoLocal(new Date(d.getFullYear(), d.getMonth(), 1));
  }
  function prettyDate(iso) {
    const d = parseISO(iso);
    if (!d) return iso || '';
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return String(d.getDate()).padStart(2, '0') + '-' + months[d.getMonth()] + '-' + d.getFullYear();
  }

  let TODAY = todayISO();
  function refreshToday() { TODAY = todayISO(); return TODAY; }

  // ====================================================================
  // Utilities (unchanged behaviour from the original build)
  // ====================================================================
  function fmtINR(num) {
    const n = Number(num) || 0;
    const abs = Math.abs(n);
    const formatted = abs.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    return (n < 0 ? '-₹ ' : '₹ ') + formatted;
  }

  // Plain-text money for WhatsApp, where the rupee glyph can render oddly
  // on some phones.
  function fmtMoneyPlain(num) {
    const n = Number(num) || 0;
    const abs = Math.abs(n);
    return (n < 0 ? '-' : '') + 'Rs ' + abs.toLocaleString('en-IN', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function showToast(msg) {
    const wrap = document.getElementById('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.remove(); }, 2800);
  }

  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }

  let confirmCallback = null;
  function askConfirm(title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    confirmCallback = onConfirm;
    openModal('confirmModal');
  }

  let promptCallback = null;
  function askPrompt(title, message, initial, onOk) {
    document.getElementById('promptTitle').textContent = title;
    document.getElementById('promptMessage').textContent = message;
    const input = document.getElementById('promptInput');
    input.value = initial || '';
    input.type = 'text';
    promptCallback = onOk;
    openModal('promptModal');
    setTimeout(() => input.focus(), 30);
  }
  function askPassword(title, message, onOk) {
    askPrompt(title, message, '', onOk);
    document.getElementById('promptInput').type = 'password';
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      // Fallback for any context where the async clipboard is unavailable.
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e2) { return false; }
    }
  }

  // ====================================================================
  // Host bridge - talks to TallyFlow.exe over loopback.
  // Falls back to browser storage if the page is opened on its own.
  // ====================================================================
  const Bridge = {
    token: null,
    hosted: false,
    version: '',

    init() {
      try {
        this.token = new URLSearchParams(location.search).get('t');
      } catch (e) { this.token = null; }
      this.hosted = !!this.token && location.protocol.indexOf('http') === 0;
      return this.hosted;
    },

    async call(endpoint, body, isRaw) {
      const opts = {
        method: 'POST',
        headers: { 'X-TF-Token': this.token },
        body: isRaw ? body : new URLSearchParams(body || {}).toString()
      };
      opts.headers['Content-Type'] = isRaw
        ? 'application/json'
        : 'application/x-www-form-urlencoded';
      const res = await fetch('/api/' + endpoint, opts);
      let json;
      try { json = await res.json(); } catch (e) { json = { ok: false, error: 'Bad reply from TallyFlow.' }; }
      json.status = res.status;
      return json;
    },

    status()                 { return this.call('status'); },
    setup(password)          { return this.call('setup', { password }); },
    login(password)          { return this.call('login', { password }); },
    lock()                   { return this.call('lock'); },
    changePw(oldPw, newPw)   { return this.call('changepw', { old: oldPw, 'new': newPw }); },
    loadData()               { return this.call('load'); },
    saveData(json)           { return this.call('save', json, true); },
    backup(mode, payload)    { return this.call('backup', { mode, payload }); },
    restore(extra)           { return this.call('restore', extra || {}); },
    info()                   { return this.call('info'); },
    reveal()                 { return this.call('reveal'); },
    ping()                   { return this.call('ping'); }
  };

  // ====================================================================
  // Save pipeline - debounced, with a visible state pill
  // ====================================================================
  const Saver = {
    timer: null,
    pending: false,
    lastError: null,

    mark(state, text) {
      const pill = document.getElementById('savePill');
      if (!pill) return;
      pill.className = 'save-pill ' + state;
      pill.textContent = text;
    },

    schedule() {
      this.pending = true;
      this.mark('saving', 'Saving…');
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), 400);
    },

    async flush() {
      if (!this.pending || !db) return;
      this.pending = false;
      const payload = JSON.stringify(db);

      if (!Bridge.hosted) {
        try {
          localStorage.setItem(STORAGE_KEY, payload);
          this.mark('saved', 'Saved locally');
        } catch (e) {
          this.mark('error', 'Not saved');
        }
        return;
      }
      try {
        const res = await Bridge.saveData(payload);
        if (res.ok) {
          this.mark('saved', 'Saved');
          this.lastError = null;
        } else {
          this.lastError = res.error || 'Save failed';
          this.mark('error', 'Not saved');
          showToast('Could not save: ' + this.lastError);
        }
      } catch (e) {
        this.lastError = String(e);
        this.mark('error', 'Not saved');
      }
    },

    // Last-gasp write while the window is closing.
    flushOnExit() {
      if (!this.pending || !db) return;
      const payload = JSON.stringify(db);
      if (!Bridge.hosted) {
        try { localStorage.setItem(STORAGE_KEY, payload); } catch (e) {}
        return;
      }
      try {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/save?t=' + encodeURIComponent(Bridge.token), blob);
      } catch (e) {}
    }
  };

  // ====================================================================
  // Default seed data
  // ====================================================================
  function defaultPaymentModes() {
    return [
      { id: 'pm_cash', name: 'Cash', group: 'Cash' },
      { id: 'pm_bank', name: 'Bank', group: 'Bank' },
      { id: 'pm_upi', name: 'UPI / GPay', group: 'Bank' },
      { id: 'pm_neft', name: 'NEFT / RTGS', group: 'Bank' }
    ];
  }

  function defaultSettings() {
    return {
      autoLockMinutes: 15,
      businessPhone: '',
      signature: ''
    };
  }

  function createDefaultData() {
    const c1 = 'comp_sarvah';
    const c2 = 'comp_tricon';
    // Sample vouchers are laid out relative to today so the demo always
    // looks alive, instead of being stranded on a fixed 2026 date.
    const d = n => addDays(TODAY, n);
    return {
      schema: 3,
      activeCompanyId: c1,
      settings: defaultSettings(),
      companies: [
        {
          id: c1,
          name: 'Sarvah Polyfab Pvt. Ltd.',
          gstin: '19AABCS1234F1Z5',
          fy: 'FY 2026-27',
          openingCash: 185000,
          openingBank: 640000,
          paymentModes: defaultPaymentModes()
        },
        {
          id: c2,
          name: 'Tricon Polyfabs Pvt. Ltd.',
          gstin: '19AABCT5678G1Z2',
          fy: 'FY 2026-27',
          openingCash: 92000,
          openingBank: 410000,
          paymentModes: defaultPaymentModes()
        }
      ],
      parties: [
        { id: 'p_1', companyId: c1, name: 'Bengal Agro Packaging', type: 'Debtor', phone: '9830011223', openingBalance: 45000 },
        { id: 'p_2', companyId: c1, name: 'Haldia Polymer Distributors', type: 'Creditor', phone: '9831144556', openingBalance: -78000 },
        { id: 'p_3', companyId: c1, name: 'Eastern Cement Sacks Co.', type: 'Debtor', phone: '9433099887', openingBalance: 112000 },
        { id: 'p_4', companyId: c1, name: 'Howrah Transport & Logistics', type: 'Creditor', phone: '9836077441', openingBalance: 0 },
        { id: 'p_5', companyId: c2, name: 'Kalyani Woven Mills', type: 'Debtor', phone: '9874022334', openingBalance: 65000 },
        { id: 'p_6', companyId: c2, name: 'Reliance Granules Depot', type: 'Creditor', phone: '9830566778', openingBalance: -120000 }
      ],
      vouchers: [
        { id: 'v_1',  companyId: c1, vno: 'SAL/001', date: d(-4), type: 'Sales',    mode: 'Credit',     partyId: 'p_1', amount: 84000,  narration: 'PP Woven Sacks 25kg batch #402' },
        { id: 'v_2',  companyId: c1, vno: 'RCP/001', date: d(-3), type: 'Receipt',  mode: 'Bank',       partyId: 'p_3', amount: 75000,  narration: 'NEFT part payment against Nov invoice' },
        { id: 'v_3',  companyId: c1, vno: 'PUR/001', date: d(-3), type: 'Purchase', mode: 'Credit',     partyId: 'p_2', amount: 110000, narration: 'PP Raffia Granules 1000kg' },
        { id: 'v_4',  companyId: c1, vno: 'PMT/001', date: d(-2), type: 'Payment',  mode: 'Cash',       partyId: 'p_4', amount: 14500,  narration: 'Memari factory freight charges' },
        { id: 'v_5',  companyId: c1, vno: 'SAL/002', date: d(-1), type: 'Sales',    mode: 'Cash',       partyId: '',    amount: 22400,  narration: 'Counter cash sale — BOPP laminated bags' },
        { id: 'v_6',  companyId: c1, vno: 'PMT/002', date: d(-1), type: 'Payment',  mode: 'Bank',       partyId: 'p_2', amount: 95000,  narration: 'RTGS settlement to Haldia Polymer' },
        { id: 'v_7',  companyId: c1, vno: 'CNT/001', date: d(0),  type: 'Contra',   mode: 'Bank->Cash', partyId: '',    amount: 25000,  narration: 'Cash withdrawal for daily factory petty cash' },
        { id: 'v_8',  companyId: c1, vno: 'RCP/002', date: d(0),  type: 'Receipt',  mode: 'Cash',       partyId: 'p_1', amount: 40000,  narration: 'Cash received from Bengal Agro' },
        { id: 'v_9',  companyId: c1, vno: 'PMT/003', date: d(0),  type: 'Payment',  mode: 'Cash',       partyId: '',    amount: 3800,   narration: 'Diesel & generator maintenance' },
        { id: 'v_10', companyId: c2, vno: 'SAL/001', date: d(-1), type: 'Sales',    mode: 'Credit',     partyId: 'p_5', amount: 54000,  narration: 'HDPE fabric rolls 1200m' },
        { id: 'v_11', companyId: c2, vno: 'RCP/001', date: d(0),  type: 'Receipt',  mode: 'Bank',       partyId: 'p_5', amount: 50000,  narration: 'IMPS receipt from Kalyani Woven Mills' }
      ]
    };
  }

  function emptyData() {
    return {
      schema: 3,
      activeCompanyId: 'comp_main',
      settings: defaultSettings(),
      companies: [{
        id: 'comp_main',
        name: 'My Company',
        gstin: '',
        fy: 'FY 2026-27',
        openingCash: 0,
        openingBank: 0,
        paymentModes: defaultPaymentModes()
      }],
      parties: [],
      vouchers: []
    };
  }

  // ====================================================================
  // Validation / migration
  // --------------------------------------------------------------------
  // The old build only checked that `companies` and `vouchers` were
  // arrays, so a backup missing `parties` was accepted and then threw
  // later. This normalises every field instead.
  // ====================================================================
  function normaliseData(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!Array.isArray(raw.companies) || raw.companies.length === 0) return null;

    const out = {
      schema: 3,
      activeCompanyId: typeof raw.activeCompanyId === 'string' ? raw.activeCompanyId : '',
      settings: Object.assign(defaultSettings(), raw.settings || {}),
      companies: [],
      parties: [],
      vouchers: []
    };

    raw.companies.forEach(c => {
      if (!c || typeof c !== 'object' || !c.id) return;
      out.companies.push({
        id: String(c.id),
        name: String(c.name || 'Unnamed Company'),
        gstin: String(c.gstin || ''),
        fy: String(c.fy || 'FY 2026-27'),
        openingCash: Number(c.openingCash) || 0,
        openingBank: Number(c.openingBank) || 0,
        paymentModes: (Array.isArray(c.paymentModes) && c.paymentModes.length)
          ? c.paymentModes
              .filter(m => m && m.name)
              .map(m => ({
                id: String(m.id || uid('pm')),
                name: String(m.name),
                group: m.group === 'Cash' ? 'Cash' : 'Bank'
              }))
          : defaultPaymentModes()
      });
    });
    if (!out.companies.length) return null;

    const compIds = new Set(out.companies.map(c => c.id));
    if (!compIds.has(out.activeCompanyId)) out.activeCompanyId = out.companies[0].id;

    (Array.isArray(raw.parties) ? raw.parties : []).forEach(p => {
      if (!p || typeof p !== 'object' || !p.id) return;
      if (!compIds.has(p.companyId)) return;        // drop orphans
      out.parties.push({
        id: String(p.id),
        companyId: String(p.companyId),
        name: String(p.name || 'Unnamed Party'),
        type: (p.type === 'Creditor' || p.type === 'Both') ? p.type : 'Debtor',
        phone: String(p.phone || ''),
        openingBalance: Number(p.openingBalance) || 0
      });
    });

    const partyIds = new Set(out.parties.map(p => p.id));
    const validTypes = ['Receipt', 'Payment', 'Sales', 'Purchase', 'Contra', 'Journal'];

    (Array.isArray(raw.vouchers) ? raw.vouchers : []).forEach(v => {
      if (!v || typeof v !== 'object' || !v.id) return;
      if (!compIds.has(v.companyId)) return;        // drop orphans
      if (validTypes.indexOf(v.type) < 0) return;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(v.date) ? v.date : TODAY;
      out.vouchers.push({
        id: String(v.id),
        companyId: String(v.companyId),
        vno: String(v.vno || ''),
        date,
        type: v.type,
        mode: String(v.mode || ''),
        paymentSplits: Array.isArray(v.paymentSplits)
          ? v.paymentSplits
              .filter(s => s && s.mode)
              .map(s => ({ mode: String(s.mode), amount: Number(s.amount) || 0 }))
          : [],
        partyId: partyIds.has(v.partyId) ? String(v.partyId) : '',
        partyNameSnapshot: String(v.partyNameSnapshot || ''),
        againstBillId: String(v.againstBillId || ''),
        againstBillNo: String(v.againstBillNo || ''),
        billAllocations: Array.isArray(v.billAllocations)
          ? v.billAllocations
              .filter(a => a && a.billId)
              .map(a => ({
                billId: String(a.billId),
                billNo: String(a.billNo || ''),
                amount: Number(a.amount) || 0
              }))
          : [],
        amount: Math.abs(Number(v.amount) || 0),
        discount: Math.abs(Number(v.discount) || 0),
        narration: String(v.narration || '')
      });
    });

    return out;
  }

  // ====================================================================
  // Database handle
  // ====================================================================
  let db = null;

  function saveDB() {
    Saver.schedule();
  }

  function loadLocalFallback() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = normaliseData(JSON.parse(raw));
        if (parsed) return parsed;
      }
    } catch (e) {}
    return createDefaultData();
  }

  function wipeAllData() {
    askConfirm(
      'Delete All Data Completely',
      'This will permanently erase ALL companies, parties, vouchers, and balances. Start completely fresh?',
      () => {
        db = emptyData();
        ui.selectedPartyId = null;
        ui.editingVoucherId = null;
        try { if (!Bridge.hosted) localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        saveDB();
        closeModal('companyModal');
        closeModal('backupModal');
        updateHeader();
        render();
        showToast('All data deleted completely. Starting fresh.');
      }
    );
  }

  // ====================================================================
  // UI state
  // ====================================================================
  const ui = {
    view: 'gateway',
    voucherType: 'Receipt',
    editingVoucherId: null,
    multiSalesMode: false,
    daybookDate: TODAY,
    daybookType: 'ALL',
    daybookSearch: '',
    cashbookAccount: 'ALL',
    cashbookFrom: startOfMonthISO(TODAY),
    cashbookTo: TODAY,
    cashflowFrom: startOfMonthISO(TODAY),
    cashflowTo: TODAY,
    rokadDate: TODAY,
    rokadScope: 'ALL',
    partyScope: 'ACTIVE',
    selectedPartyId: null,
    partySearch: '',
    masterCompFilter: 'ALL',
    masterPartySearch: '',
    preselectBillId: null,
    outstandingScope: 'ACTIVE',
    outstandingKind: 'RECEIVABLE',
    outstandingSearch: '',
    voucherTargetCompanyId: null
  };

  function getActiveCompany() {
    return db.companies.find(c => c.id === db.activeCompanyId) || db.companies[0];
  }
  function getCompanyParties(companyId) {
    return db.parties.filter(p => p.companyId === companyId);
  }
  function getCompanyVouchers(companyId) {
    return db.vouchers
      .filter(v => v.companyId === companyId)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  }
  function getPartyName(partyId, voucher) {
    if (!partyId) return 'Cash / General Account';
    const p = db.parties.find(x => x.id === partyId);
    if (p) return p.name;
    // A deleted party used to show as "Unknown Party"; the voucher now
    // carries the name it was booked against.
    if (voucher && voucher.partyNameSnapshot) return voucher.partyNameSnapshot + ' (deleted)';
    return 'Unknown Party';
  }
  function getCompanyPaymentModes(companyId) {
    const c = db.companies.find(x => x.id === companyId);
    if (!c) return defaultPaymentModes();
    if (!Array.isArray(c.paymentModes) || c.paymentModes.length === 0) {
      c.paymentModes = defaultPaymentModes();
      saveDB();                       // the old build never persisted this
    }
    return c.paymentModes;
  }
  function getPaymentModeGroup(companyId, modeName) {
    if (!modeName || modeName === 'Credit') return null;
    const modes = getCompanyPaymentModes(companyId);
    const found = modes.find(m => m.name === modeName);
    if (found) return found.group;
    return modeName.toLowerCase().includes('cash') ? 'Cash' : 'Bank';
  }

  // ====================================================================
  // Accounting engine
  // ====================================================================

  // Cash and bank movement caused by one voucher.
  function getVoucherCashImpact(v) {
    const amt = Number(v.amount) || 0;
    if (v.type === 'Contra') {
      if (v.mode === 'Cash->Bank') return { cashDelta: -amt, bankDelta: amt };
      if (v.mode === 'Bank->Cash') return { cashDelta: amt, bankDelta: -amt };
      return { cashDelta: 0, bankDelta: 0 };
    }
    if (v.type === 'Journal') return { cashDelta: 0, bankDelta: 0 };

    const inward = (v.type === 'Receipt' || v.type === 'Sales');
    const outward = (v.type === 'Payment' || v.type === 'Purchase');
    if (!inward && !outward) return { cashDelta: 0, bankDelta: 0 };

    // Split tenders apply to money in and money out alike.
    if (Array.isArray(v.paymentSplits) && v.paymentSplits.length > 0) {
      let cDelta = 0, bDelta = 0;
      v.paymentSplits.forEach(sp => {
        const sAmt = Number(sp.amount) || 0;
        const sGrp = getPaymentModeGroup(v.companyId, sp.mode);
        if (sGrp === 'Bank') bDelta += sAmt;
        else if (sGrp === 'Cash') cDelta += sAmt;
      });
      return inward
        ? { cashDelta: cDelta, bankDelta: bDelta }
        : { cashDelta: -cDelta, bankDelta: -bDelta };
    }

    const grp = getPaymentModeGroup(v.companyId, v.mode);
    if (!grp) return { cashDelta: 0, bankDelta: 0 };   // Credit sale/purchase
    const signed = inward ? amt : -amt;
    return grp === 'Bank'
      ? { cashDelta: 0, bankDelta: signed }
      : { cashDelta: signed, bankDelta: 0 };
  }

  // Effect on the party's running balance. Positive = they owe us (Dr).
  function getVoucherPartyDelta(v) {
    if (!v.partyId) return 0;
    const amt = Number(v.amount) || 0;
    if (v.type === 'Sales') return v.mode === 'Credit' ? amt : 0;
    if (v.type === 'Purchase') return v.mode === 'Credit' ? -amt : 0;
    const disc = Number(v.discount) || 0;
    if (v.type === 'Receipt') return -(amt + disc);
    if (v.type === 'Payment') return amt + disc;
    if (v.type === 'Journal') return v.mode === 'Dr' ? amt : -amt;
    return 0;
  }

  // The two sides of the entry, used by the preview strip, the WhatsApp
  // text and the integrity check.
  function getVoucherPostings(v) {
    const amt = Number(v.amount) || 0;
    const disc = Number(v.discount) || 0;
    const party = getPartyName(v.partyId, v) || 'Cash / General A/c';
    const modeAcc = (v.mode || 'Cash') + ' A/c';
    const dr = [], cr = [];

    if (v.type === 'Receipt') {
      if (Array.isArray(v.paymentSplits) && v.paymentSplits.length) {
        v.paymentSplits.forEach(s => dr.push({ acc: s.mode + ' A/c', amount: Number(s.amount) || 0 }));
      } else dr.push({ acc: modeAcc, amount: amt });
      if (disc > 0) dr.push({ acc: 'Discount Allowed A/c', amount: disc });
      cr.push({ acc: party, amount: amt + disc });
    } else if (v.type === 'Payment') {
      dr.push({ acc: party, amount: amt + disc });
      if (Array.isArray(v.paymentSplits) && v.paymentSplits.length) {
        v.paymentSplits.forEach(s => cr.push({ acc: s.mode + ' A/c', amount: Number(s.amount) || 0 }));
      } else cr.push({ acc: modeAcc, amount: amt });
      if (disc > 0) cr.push({ acc: 'Discount Received A/c', amount: disc });
    } else if (v.type === 'Sales') {
      dr.push({ acc: v.mode === 'Credit' ? party : modeAcc, amount: amt });
      cr.push({ acc: 'Sales A/c', amount: amt });
    } else if (v.type === 'Purchase') {
      dr.push({ acc: 'Purchase A/c', amount: amt });
      cr.push({ acc: v.mode === 'Credit' ? party : modeAcc, amount: amt });
    } else if (v.type === 'Contra') {
      dr.push({ acc: v.mode === 'Bank->Cash' ? 'Cash A/c' : 'Bank A/c', amount: amt });
      cr.push({ acc: v.mode === 'Bank->Cash' ? 'Bank A/c' : 'Cash A/c', amount: amt });
    } else { // Journal
      dr.push({ acc: v.mode === 'Dr' ? party : 'Adjustment A/c', amount: amt });
      cr.push({ acc: v.mode === 'Dr' ? 'Adjustment A/c' : party, amount: amt });
    }
    return { dr, cr };
  }

  function computePartyBalance(party) {
    let bal = Number(party.openingBalance) || 0;
    const vouchers = getCompanyVouchers(party.companyId);
    vouchers.forEach(v => {
      if (v.partyId === party.id) bal += getVoucherPartyDelta(v);
    });
    return bal;
  }

  function computeCompanyBalances(company) {
    const vouchers = getCompanyVouchers(company.id);
    let cash = Number(company.openingCash) || 0;
    let bank = Number(company.openingBank) || 0;
    let todayIn = 0;
    let todayOut = 0;
    let totalSales = 0;
    let totalPurchases = 0;
    let totalDiscountGiven = 0;
    let discountGivenCount = 0;
    let totalDiscountReceived = 0;
    let discountReceivedCount = 0;

    vouchers.forEach(v => {
      const imp = getVoucherCashImpact(v);
      cash += imp.cashDelta;
      bank += imp.bankDelta;
      const netCashBank = imp.cashDelta + imp.bankDelta;
      if (v.date === TODAY && v.type !== 'Contra') {
        if (netCashBank > 0) todayIn += netCashBank;
        if (netCashBank < 0) todayOut += Math.abs(netCashBank);
      }
      if (v.type === 'Sales') totalSales += Number(v.amount) || 0;
      if (v.type === 'Purchase') totalPurchases += Number(v.amount) || 0;
      const disc = Number(v.discount) || 0;
      if (disc > 0 && v.type === 'Receipt') { totalDiscountGiven += disc; discountGivenCount += 1; }
      if (disc > 0 && v.type === 'Payment') { totalDiscountReceived += disc; discountReceivedCount += 1; }
    });

    const parties = getCompanyParties(company.id);
    let totalReceivable = 0;
    let totalPayable = 0;
    parties.forEach(p => {
      const bal = computePartyBalance(p);
      if (bal > 0) totalReceivable += bal;
      if (bal < 0) totalPayable += Math.abs(bal);
    });

    return {
      cash,
      bank,
      totalLiquidity: cash + bank,
      todayIn,
      todayOut,
      todayNet: todayIn - todayOut,
      totalSales,
      totalPurchases,
      totalReceivable,
      totalPayable,
      totalDiscountGiven,
      discountCount: discountGivenCount,
      totalDiscountReceived,
      discountReceivedCount
    };
  }

  // Bill-by-bill settlement. A bill is a credit Sales or Purchase voucher;
  // Receipts and Payments settle them, with any discount closing the gap.
  function getPartyPendingBills(companyId, partyId, excludeVoucherId) {
    if (!partyId) return [];
    const vs = getCompanyVouchers(companyId).filter(v => v.partyId === partyId && v.id !== excludeVoucherId);
    const bills = vs.filter(v => (v.type === 'Sales' || v.type === 'Purchase') && v.mode === 'Credit');
    const settledMap = {};
    const billById = {};
    bills.forEach(b => { settledMap[b.id] = 0; billById[b.id] = b; });

    vs.filter(v => v.type === 'Receipt' || v.type === 'Payment').forEach(v => {
      const disc = Number(v.discount) || 0;
      if (Array.isArray(v.billAllocations) && v.billAllocations.length > 0) {
        let remDisc = disc;
        v.billAllocations.forEach(alloc => {
          if (settledMap[alloc.billId] === undefined) return;
          const billAmt = Number(billById[alloc.billId].amount) || 0;
          settledMap[alloc.billId] += Number(alloc.amount) || 0;
          if (remDisc > 0) {
            const room = Math.max(0, billAmt - settledMap[alloc.billId]);
            const dApply = Math.min(remDisc, room);
            settledMap[alloc.billId] += dApply;
            remDisc -= dApply;
          }
        });
      } else if (v.againstBillId && settledMap[v.againstBillId] !== undefined) {
        settledMap[v.againstBillId] += (Number(v.amount) || 0) + disc;
      }
    });

    return bills.map(bill => {
      const amt = Number(bill.amount) || 0;
      // Clamp: an over-allocation must not report a negative pending amount.
      const settled = Math.min(amt, Math.max(0, settledMap[bill.id] || 0));
      const pending = Math.max(0, amt - settled);
      return {
        id: bill.id,
        vno: bill.vno,
        date: bill.date,
        type: bill.type,
        amount: amt,
        settled,
        pending,
        daysPending: Math.max(0, daysBetween(bill.date, TODAY)),
        narration: bill.narration || ''
      };
    });
  }

  // Every outstanding bill for a company, newest first, with the party attached.
  function getCompanyOutstanding(companyId) {
    const out = [];
    getCompanyParties(companyId).forEach(p => {
      getPartyPendingBills(companyId, p.id, null).forEach(b => {
        if (b.pending > 0.004) out.push(Object.assign({}, b, { party: p }));
      });
    });
    out.sort((a, b) => b.daysPending - a.daysPending || b.pending - a.pending);
    return out;
  }

  // The old build numbered from a count, so deleting a voucher made the
  // next one reuse a number. This takes the highest number already used.
  function nextVoucherNo(companyId, type) {
    const prefixMap = {
      Receipt: 'RCP', Payment: 'PMT', Sales: 'SAL',
      Purchase: 'PUR', Contra: 'CNT', Journal: 'JRN'
    };
    const prefix = prefixMap[type] || 'VCH';
    let highest = 0;
    db.vouchers.forEach(v => {
      if (v.companyId !== companyId || v.type !== type) return;
      const m = /(\d+)\s*$/.exec(String(v.vno || ''));
      if (m) highest = Math.max(highest, parseInt(m[1], 10) || 0);
    });
    return prefix + '/' + String(highest + 1).padStart(3, '0');
  }

  function voucherNoExists(companyId, vno, exceptId) {
    const needle = String(vno || '').trim().toLowerCase();
    if (!needle) return false;
    return db.vouchers.some(v =>
      v.companyId === companyId &&
      v.id !== exceptId &&
      String(v.vno || '').trim().toLowerCase() === needle);
  }


  // --------------------------------------------------------------------
  // Rokad (daily cash sheet) computation.
  // Kept out of the view so it can be tested on its own. The identity
  // that must always hold:
  //     closing cash = opening cash + sum of cash movements that day
  //                  = Total Jama - Total Naam
  // --------------------------------------------------------------------
  function shortCompTag(companyId) {
    const c = db.companies.find(x => x.id === companyId);
    if (!c) return '';
    const words = c.name.trim().split(/\s+/);
    if (words.length >= 2) return words.map(w => w[0].toUpperCase()).join('').slice(0, 5);
    return c.name.slice(0, 6).toUpperCase();
  }

  function computeRokadSheet(companyIds, dateStr) {
    const targetIds = new Set(companyIds);
    let openingCash = 0;
    db.companies.forEach(c => { if (targetIds.has(c.id)) openingCash += Number(c.openingCash) || 0; });

    const dayVouchers = [];
    db.vouchers
      .filter(v => targetIds.has(v.companyId))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
      .forEach(v => {
        if (v.date < dateStr) openingCash += getVoucherCashImpact(v).cashDelta;
        else if (v.date === dateStr) dayVouchers.push(v);
      });

    const jamaEntries = [];
    const partyPayments = [];    // cash portion only
    const generalExpenses = [];  // cash portion only
    const bankPayments = [];     // memo: paid from bank, no cash moved
    const bankDepositGroups = {};
    let netCashDelta = 0;

    dayVouchers.forEach(v => {
      const amt = Number(v.amount) || 0;
      const imp = getVoucherCashImpact(v);
      const tag = shortCompTag(v.companyId);
      netCashDelta += imp.cashDelta;
      const cashOut = imp.cashDelta < 0 ? Math.abs(imp.cashDelta) : 0;
      const bankOut = imp.bankDelta < 0 ? Math.abs(imp.bankDelta) : 0;

      if (v.type === 'Receipt' || (v.type === 'Sales' && v.mode !== 'Credit') ||
          (v.type === 'Contra' && v.mode === 'Bank->Cash')) {
        const label = v.type === 'Contra'
          ? 'Bank Withdrawal (Contra)'
          : (v.partyId ? getPartyName(v.partyId, v) : (v.narration || 'Counter Cash Sale'));
        jamaEntries.push({
          amount: amt,
          title: label,
          sub: v.partyId && v.narration ? v.narration : '',
          tag: tag + ' \u2022 ' + v.mode
        });

        if (Array.isArray(v.paymentSplits) && v.paymentSplits.length > 0) {
          v.paymentSplits.forEach(sp => {
            const sAmt = Number(sp.amount) || 0;
            if (sAmt > 0 && getPaymentModeGroup(v.companyId, sp.mode) === 'Bank') {
              const key = v.companyId + '||' + sp.mode;
              if (!bankDepositGroups[key]) bankDepositGroups[key] = { title: sp.mode + ' \u2014 ' + tag, total: 0, items: [], tag };
              bankDepositGroups[key].total += sAmt;
              bankDepositGroups[key].items.push({ label, amount: sAmt });
            }
          });
        } else if (imp.bankDelta > 0) {
          const key = v.companyId + '||' + v.mode;
          if (!bankDepositGroups[key]) bankDepositGroups[key] = { title: v.mode + ' \u2014 ' + tag, total: 0, items: [], tag };
          bankDepositGroups[key].total += imp.bankDelta;
          bankDepositGroups[key].items.push({ label, amount: imp.bankDelta });
        }
      }

      if (v.type === 'Payment' || (v.type === 'Purchase' && v.mode !== 'Credit') ||
          (v.type === 'Contra' && v.mode === 'Cash->Bank')) {
        const title = v.type === 'Contra'
          ? 'Cash Deposited to Bank'
          : (v.partyId ? getPartyName(v.partyId, v) : (v.narration || 'General Expense'));
        if (cashOut > 0) {
          if (v.type === 'Contra' || v.partyId) {
            partyPayments.push({ amount: cashOut, title, sub: v.partyId ? (v.narration || '') : '', tag: tag + ' \u2022 ' + v.mode });
          } else {
            generalExpenses.push({ amount: cashOut, title, tag: tag + ' \u2022 ' + v.mode });
          }
        }
        if (bankOut > 0) {
          bankPayments.push({ amount: bankOut, title, sub: v.narration || '', tag: tag + ' \u2022 ' + v.mode });
        }
      }
    });

    const sum = (list, key) => list.reduce((s, x) => s + (key ? x[key] : x.amount), 0);
    const bankDepList = Object.values(bankDepositGroups);
    const genExpTotal = sum(generalExpenses);
    const partyPayTotal = sum(partyPayments);
    const bankDepTotal = sum(bankDepList, 'total');
    const bankPayTotal = sum(bankPayments);
    const totalJama = openingCash + sum(jamaEntries);
    const totalNaam = genExpTotal + partyPayTotal + bankDepTotal;

    return {
      openingCash, jamaEntries, generalExpenses, partyPayments, bankPayments,
      bankDepList, genExpTotal, partyPayTotal, bankDepTotal, bankPayTotal,
      totalJama, totalNaam,
      closingCash: totalJama - totalNaam,
      netCashDelta,
      shortCompTag
    };
  }

  function vTypeLabel(type) {
    return type === 'Receipt' ? 'Money Received' : type;
  }
  function badgeClass(type) {
    return 'vbadge vb-' + type.toLowerCase();
  }
  function ageClass(days) {
    return days > 30 ? 'text-red' : (days > 15 ? 'text-blue' : '');
  }
  function ageText(days) {
    return days === 0 ? 'Today' : (days + (days === 1 ? ' day' : ' days'));
  }
