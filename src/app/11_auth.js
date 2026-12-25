
  // ====================================================================
  // Lock screen / session
  // ====================================================================
  const Lock = {
    mode: 'login',          // 'login' | 'setup'
    idleTimer: null,

    el(id) { return document.getElementById(id); },

    show(mode) {
      this.mode = mode;
      const setup = mode === 'setup';
      this.el('lockScreen').hidden = false;
      this.el('appShell').hidden = true;
      // The script is alive, so swap the starting state for the real form.
      this.el('lockForm').hidden = false;
      this.el('lockStuckNote').hidden = true;
      this.el('lockTitle').textContent = setup ? 'Create Your Master Password' : 'Unlock Your Books';
      this.el('lockSub').textContent = setup
        ? 'This password encrypts every ledger on this drive. Choose it once.'
        : 'Enter the master password for this drive.';
      this.el('lockPw1Label').textContent = setup ? 'New Master Password' : 'Master Password';
      this.el('lockPw1').value = '';
      this.el('lockPw1').setAttribute('autocomplete', setup ? 'new-password' : 'current-password');
      this.el('lockPw2').value = '';
      this.el('lockConfirmWrap').hidden = !setup;
      this.el('lockFirstRunNote').hidden = !setup;
      this.el('lockStrengthWrap').hidden = !setup;
      this.el('lockRestoreBtn').hidden = !setup || !Bridge.hosted;
      this.el('lockSubmitBtn').textContent = setup ? 'Create Password & Start' : 'Unlock';
      this.error('');
      setTimeout(() => this.el('lockPw1').focus(), 60);
    },

    hide() {
      this.el('lockScreen').hidden = true;
      this.el('appShell').hidden = false;
    },

    error(msg) {
      const box = this.el('lockError');
      box.hidden = !msg;
      box.textContent = msg || '';
    },

    strength(pw) {
      let score = 0;
      if (pw.length >= 8) score++;
      if (pw.length >= 12) score++;
      if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
      if (/\d/.test(pw)) score++;
      if (/[^A-Za-z0-9]/.test(pw)) score++;
      const pct = Math.min(100, score * 20);
      const bar = this.el('lockStrengthBar');
      bar.style.width = pct + '%';
      bar.style.background = pct >= 80 ? 'var(--green)' : (pct >= 40 ? 'var(--tally-gold)' : 'var(--red)');
    },

    async submit() {
      const pw = this.el('lockPw1').value;
      if (!pw) { this.error('Please enter a password.'); return; }

      if (!Bridge.hosted) {                       // browser-only fallback
        db = loadLocalFallback();
        this.start();
        return;
      }

      this.el('lockSubmitBtn').disabled = true;
      this.el('lockSubmitBtn').textContent = this.mode === 'setup' ? 'Creating…' : 'Unlocking…';
      try {
        if (this.mode === 'setup') {
          if (pw.length < 4) { this.error('Password must be at least 4 characters.'); return; }
          if (pw !== this.el('lockPw2').value) { this.error('The two passwords do not match.'); return; }
          const res = await Bridge.setup(pw);
          if (!res.ok) { this.error(res.error || 'Could not set the password.'); return; }
          db = createDefaultData();
          saveDB();
          await Saver.flush();
        } else {
          const res = await Bridge.login(pw);
          if (!res.ok) { this.error(res.error || 'Wrong password.'); return; }
          const payload = await Bridge.loadData();
          const parsed = payload.data ? normaliseData(JSON.parse(payload.data)) : null;
          db = parsed || createDefaultData();
          if (!parsed) { saveDB(); }
        }
        this.start();
      } catch (e) {
        this.error('Could not reach TallyFlow: ' + e);
      } finally {
        this.el('lockSubmitBtn').disabled = false;
        this.el('lockSubmitBtn').textContent = this.mode === 'setup' ? 'Create Password & Start' : 'Unlock';
      }
    },

    // Restore straight from the lock screen, for a drive whose data file
    // was lost but whose backup still exists.
    async restoreAtSetup() {
      const pw = this.el('lockPw1').value;
      if (pw.length < 4) { this.error('First choose a password of at least 4 characters, then restore.'); return; }
      if (pw !== this.el('lockPw2').value) { this.error('The two passwords do not match.'); return; }
      const setupRes = await Bridge.setup(pw);
      if (!setupRes.ok) { this.error(setupRes.error || 'Could not set the password.'); return; }

      const res = await Bridge.restore({});
      if (res.cancelled) { db = createDefaultData(); saveDB(); this.start(); return; }
      if (res.needPassword) {
        askPassword('Backup Password', 'This backup was made with a different password. Enter it to open the file.', async (p) => {
          const again = await Bridge.restore({ password: p });
          this.applyRestore(again);
        });
        return;
      }
      this.applyRestore(res);
    },

    applyRestore(res) {
      if (!res.ok) { this.error(res.error || 'Could not read that backup.'); return; }
      let parsed = null;
      try { parsed = normaliseData(JSON.parse(res.data)); } catch (e) {}
      if (!parsed) { this.error('That file is not a valid TallyFlow backup.'); return; }
      db = parsed;
      saveDB();
      this.start();
      showToast('Books restored from backup.');
    },

    start() {
      refreshToday();
      ui.daybookDate = TODAY;
      ui.rokadDate = TODAY;
      ui.cashbookTo = TODAY;
      ui.cashflowTo = TODAY;
      this.hide();
      updateHeader();
      render();
      this.armIdle();
      Saver.mark('saved', Bridge.hosted ? 'Saved' : 'Browser only');
    },

    async engage(silent) {
      await Saver.flush();
      if (Bridge.hosted) { try { await Bridge.lock(); } catch (e) {} }
      db = null;
      if (this.idleTimer) clearTimeout(this.idleTimer);
      document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('open'));
      document.getElementById('mainContent').innerHTML = '';
      this.show(Bridge.hosted ? 'login' : 'setup');
      if (!silent) showToast('Books locked.');
    },

    armIdle() {
      if (!Bridge.hosted) return;
      if (this.idleTimer) clearTimeout(this.idleTimer);
      const mins = db && db.settings ? Number(db.settings.autoLockMinutes) || 0 : 0;
      if (mins <= 0) return;
      this.idleTimer = setTimeout(() => {
        if (db) this.engage(true).then(() => showToast('Locked after ' + mins + ' minutes idle.'));
      }, mins * 60000);
    }
  };

  // ====================================================================
  // Header & navigation
  // ====================================================================
  function updateHeader() {
    if (!db) return;
    const comp = getActiveCompany();
    document.getElementById('activeCompanyName').textContent = comp.name;
    document.getElementById('activeFyLabel').textContent =
      comp.fy + (comp.gstin ? ' • GSTIN: ' + comp.gstin : '') +
      (Bridge.hosted ? ' • Encrypted on this drive' : ' • Browser storage only');
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === ui.view);
    });
  }

  function setView(viewName, extra) {
    ui.view = viewName;
    if (extra && extra.voucherType) {
      ui.voucherType = extra.voucherType;
      ui.editingVoucherId = null;
    }
    updateHeader();
    render();
  }

  function render() {
    if (!db) return;
    const main = document.getElementById('mainContent');
    if (ui.view === 'gateway') renderGateway(main);
    else if (ui.view === 'voucher') renderVoucherEntry(main);
    else if (ui.view === 'daybook') renderDayBook(main);
    else if (ui.view === 'cashbook') renderCashBook(main);
    else if (ui.view === 'cashflow') renderCashFlow(main);
    else if (ui.view === 'rokad') renderRokadSheet(main);
    else if (ui.view === 'parties') renderParties(main);
    else if (ui.view === 'outstanding') renderOutstanding(main);
    else if (ui.view === 'master') renderMasterControl(main);
  }

  function refreshApp() {
    refreshToday();
    updateHeader();
    render();
    showToast('Screen refreshed with latest data.');
  }
