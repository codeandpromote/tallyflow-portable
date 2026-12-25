
  // ====================================================================
  // Global events, shortcuts and boot
  // ====================================================================
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => setView(tab.dataset.view));
  });

  document.querySelectorAll('.fkey-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action;
      if (act.startsWith('voucher:')) setView('voucher', { voucherType: act.split(':')[1] });
      else if (act.startsWith('view:')) setView(act.split(':')[1]);
      else if (act === 'modal:company') openCompanyModal();
      else if (act === 'modal:backup') openBackupModal();
      else if (act === 'modal:whatsapp') openWhatsAppModal('company');
      else if (act === 'refresh') refreshApp();
      else if (act === 'print') window.print();
      else if (act === 'lock') Lock.engage();
    });
  });

  document.getElementById('btnSwitchCompany').addEventListener('click', () => openCompanyModal());
  document.getElementById('btnQuickBackup').addEventListener('click', openBackupModal);
  document.getElementById('btnWhatsApp').addEventListener('click', () => openWhatsAppModal('company'));
  document.getElementById('btnRefreshApp').addEventListener('click', refreshApp);
  document.getElementById('btnLockApp').addEventListener('click', () => Lock.engage());

  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  document.getElementById('confirmOkBtn').addEventListener('click', () => {
    closeModal('confirmModal');
    if (confirmCallback) {
      const fn = confirmCallback;
      confirmCallback = null;
      fn();
    }
  });

  function submitPrompt() {
    const value = document.getElementById('promptInput').value;
    closeModal('promptModal');
    if (promptCallback) {
      const fn = promptCallback;
      promptCallback = null;
      fn(value);
    }
  }
  document.getElementById('promptOkBtn').addEventListener('click', submitPrompt);
  document.getElementById('promptInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); submitPrompt(); }
  });

  // --- Lock screen wiring ---------------------------------------------
  document.getElementById('lockForm').addEventListener('submit', e => {
    e.preventDefault();
    Lock.submit();
  });
  document.getElementById('lockPw1').addEventListener('input', e => {
    if (Lock.mode === 'setup') Lock.strength(e.target.value);
  });
  document.getElementById('lockRestoreBtn').addEventListener('click', () => Lock.restoreAtSetup());

  // --- Keyboard --------------------------------------------------------
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      ['companyModal', 'paymentModesModal', 'partyModal', 'backupModal',
       'whatsappModal', 'passwordModal', 'confirmModal', 'promptModal'].forEach(closeModal);
      return;
    }
    // No shortcuts while the books are locked.
    if (!db || !document.getElementById('lockScreen').hidden) return;

    const views = { d: 'daybook', c: 'cashbook', f: 'cashflow', r: 'rokad', l: 'parties', o: 'outstanding' };

    if (e.key === 'F3') { e.preventDefault(); openCompanyModal(); }
    else if (e.key === 'F4') { e.preventDefault(); setView('voucher', { voucherType: 'Contra' }); }
    else if (e.key === 'F5') { e.preventDefault(); setView('voucher', { voucherType: 'Payment' }); }
    else if (e.key === 'F6') { e.preventDefault(); setView('voucher', { voucherType: 'Receipt' }); }
    else if (e.key === 'F7') { e.preventDefault(); setView('voucher', { voucherType: 'Journal' }); }
    else if (e.key === 'F8') { e.preventDefault(); setView('voucher', { voucherType: 'Sales' }); }
    else if (e.key === 'F9') { e.preventDefault(); setView('voucher', { voucherType: 'Purchase' }); }
    else if (e.key === 'F10') { e.preventDefault(); setView('master'); }
    else if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); Lock.engage(); }
    else if (e.altKey && (e.key === 'e' || e.key === 'E')) { e.preventDefault(); openBackupModal(); }
    else if (e.altKey && (e.key === 'w' || e.key === 'W')) { e.preventDefault(); openWhatsAppModal('company'); }
    else if (e.altKey && views[String(e.key).toLowerCase()]) {
      e.preventDefault();
      setView(views[String(e.key).toLowerCase()]);
    }
  });

  // Any activity postpones the idle lock.
  ['mousedown', 'keydown', 'wheel', 'touchstart'].forEach(evt => {
    document.addEventListener(evt, () => { if (db) Lock.armIdle(); }, { passive: true });
  });

  window.addEventListener('resize', () => {
    if (db && ui.view === 'gateway') drawCashFlowChart(getActiveCompany());
  });

  // Never lose the last edit when the window closes.
  window.addEventListener('beforeunload', () => Saver.flushOnExit());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') Saver.flush();
  });

  // --- Boot -------------------------------------------------------------
  async function boot() {
    Bridge.init();
    document.getElementById('lockVersionNote').textContent = 'TallyFlow Portable v' + APP_BUILD;

    if (!Bridge.hosted) {
      // Opened as a plain page, without TallyFlow.exe. No encrypted store
      // is available here, so run on browser storage and say so plainly.
      document.getElementById('lockStorageNote').textContent = 'Browser storage • not encrypted';
      db = loadLocalFallback();
      Lock.start();
      showToast('Running without TallyFlow.exe — data is stored in this browser only.');
      return;
    }

    // Keep the host alive while this window is open; it exits when the
    // heartbeat stops.
    Bridge.ping();
    setInterval(() => { Bridge.ping().catch(() => {}); }, 5000);

    try {
      const st = await Bridge.status();
      document.getElementById('lockStorageNote').textContent = 'Offline • AES encrypted on this drive';
      document.getElementById('lockVersionNote').textContent = 'TallyFlow Portable v' + (st.version || APP_BUILD);
      Lock.show(st.firstRun ? 'setup' : 'login');
    } catch (e) {
      Lock.show('login');
      Lock.error('Could not reach the TallyFlow service. Close the window and start TallyFlow.exe again.');
    }
  }

  boot();
})();
