
  // ====================================================================
  // 7. Master Control
  // ====================================================================
  function renderMasterControl(main) {
    const compFilter = ui.masterCompFilter || 'ALL';
    const searchQ = (ui.masterPartySearch || '').toLowerCase();
    const filteredParties = db.parties.filter(p => {
      if (compFilter !== 'ALL' && p.companyId !== compFilter) return false;
      if (searchQ) {
        const cObj = db.companies.find(x => x.id === p.companyId);
        const hay = (p.name + ' ' + (p.phone || '') + ' ' + (cObj ? cObj.name : '')).toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    const checks = runIntegrityChecks();
    const failures = checks.filter(c => c.level === 'fail').length;
    const warnings = checks.filter(c => c.level === 'warn').length;

    main.innerHTML = `
      <div class="panel master-panel">
        <div class="panel-header">
          <div class="panel-title">Master Control — All Companies (${db.companies.length})</div>
          <div class="toolbar no-print">
            <button class="btn btn-sm btn-gold" id="mcAddCompBtn">+ Add / Manage Company</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company Name</th>
                <th>FY</th>
                <th>GSTIN</th>
                <th class="num">Opening Cash</th>
                <th class="num">Opening Bank</th>
                <th>Payment Modes</th>
                <th class="no-print" style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${db.companies.map(c => {
                const isAct = c.id === db.activeCompanyId;
                return `
                  <tr style="${isAct ? 'background:#fffbeb;' : ''}">
                    <td><strong>${escHtml(c.name)}</strong> ${isAct ? '<span class="rokad-tag" style="background:#fef3c7;color:#92400e;">ACTIVE</span>' : ''}</td>
                    <td>${escHtml(c.fy)}</td>
                    <td><code>${escHtml(c.gstin || '—')}</code></td>
                    <td class="num">${fmtINR(c.openingCash)}</td>
                    <td class="num">${fmtINR(c.openingBank)}</td>
                    <td>${getCompanyPaymentModes(c.id).length} modes</td>
                    <td class="no-print" style="white-space:nowrap;text-align:right;">
                      <button class="btn btn-sm" data-mc-modes="${c.id}">Modes</button>
                      <button class="btn btn-sm btn-gold" data-mc-edit-comp="${c.id}">Edit</button>
                      ${!isAct ? `<button class="btn btn-sm" data-mc-pick="${c.id}">Select</button>` : ''}
                      ${db.companies.length > 1 ? `<button class="btn btn-sm btn-danger" data-mc-del-comp="${c.id}">Del</button>` : ''}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel master-panel">
        <div class="panel-header">
          <div class="panel-title">Master Control — All Parties (${filteredParties.length})</div>
          <div class="toolbar no-print">
            <select id="mcCompFilter">
              <option value="ALL" ${compFilter === 'ALL' ? 'selected' : ''}>All Companies</option>
              ${db.companies.map(c => `<option value="${c.id}" ${compFilter === c.id ? 'selected' : ''}>${escHtml(c.name)}</option>`).join('')}
            </select>
            <input type="text" id="mcPartySearch" placeholder="Search parties..." value="${escHtml(ui.masterPartySearch || '')}">
            <button class="btn btn-sm btn-gold" id="mcAddPartyBtn">+ Add Party</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Party Name</th>
                <th>Company</th>
                <th>Group (Buy / Sell)</th>
                <th>Phone</th>
                <th class="num">Opening Bal</th>
                <th class="num">Closing Bal</th>
                <th class="no-print" style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filteredParties.length ? filteredParties.map(p => {
                const cObj = db.companies.find(x => x.id === p.companyId);
                const bal = computePartyBalance(p);
                return `
                  <tr>
                    <td><strong>${escHtml(p.name)}</strong></td>
                    <td><span class="rokad-tag">${escHtml(cObj ? cObj.name : '')}</span></td>
                    <td>${escHtml(p.type)}</td>
                    <td>${escHtml(p.phone || '—')}</td>
                    <td class="num">${fmtINR(Math.abs(p.openingBalance))} ${p.openingBalance >= 0 ? 'Dr' : 'Cr'}</td>
                    <td class="num ${bal >= 0 ? 'text-green' : 'text-red'}">${fmtINR(Math.abs(bal))} ${bal >= 0 ? 'Dr' : 'Cr'}</td>
                    <td class="no-print" style="white-space:nowrap;text-align:right;">
                      <button class="btn btn-sm btn-gold" data-mc-edit-party="${p.id}">Edit</button>
                      <button class="btn btn-sm btn-danger" data-mc-del-party="${p.id}">Del</button>
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">No parties found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel master-panel">
        <div class="panel-header">
          <div class="panel-title">Books Integrity Check</div>
          <div class="toolbar no-print">
            <span style="font-size:12.5px;">
              ${failures ? `<strong class="text-red">${failures} problem${failures === 1 ? '' : 's'}</strong>` : '<strong class="text-green">No problems</strong>'}
              ${warnings ? ` • <strong style="color:#b45309;">${warnings} to review</strong>` : ''}
            </span>
            <button class="btn btn-sm" id="mcRecheckBtn">Re-check</button>
          </div>
        </div>
        <div class="panel-body">
          ${checks.map(c => `
            <div class="check-row">
              <span class="check-mark check-${c.level === 'fail' ? 'fail' : (c.level === 'warn' ? 'warn' : 'pass')}">
                ${c.level === 'fail' ? 'PROBLEM' : (c.level === 'warn' ? 'REVIEW' : 'OK')}
              </span>
              <div>
                <strong>${escHtml(c.title)}</strong>
                ${c.detail ? `<div class="check-detail">${escHtml(c.detail)}</div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="panel master-panel">
        <div class="panel-header">
          <div class="panel-title">Security &amp; Storage</div>
        </div>
        <div class="panel-body">
          <div class="form-grid">
            <div>
              <label>Auto-Lock After Idle (minutes, 0 = never)</label>
              <input type="number" min="0" max="240" step="1" id="mcAutoLock" value="${Number(db.settings.autoLockMinutes) || 0}">
            </div>
            <div>
              <label>Your Business Phone (shown in WhatsApp messages)</label>
              <input type="text" id="mcBizPhone" placeholder="e.g. 98300 11223" value="${escHtml(db.settings.businessPhone || '')}">
            </div>
          </div>
          <div style="margin-top:10px;">
            <label>Message Sign-off (appears at the end of WhatsApp messages)</label>
            <input type="text" id="mcSignature" placeholder="e.g. Accounts Dept, Sarvah Polyfab" value="${escHtml(db.settings.signature || '')}">
          </div>
          <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn btn-primary btn-sm" id="mcSaveSettings">Save Settings</button>
            <button class="btn btn-sm" id="mcChangePwBtn">Change Master Password</button>
            <button class="btn btn-sm" id="mcLockNowBtn">Lock Now</button>
            <button class="btn btn-sm" id="mcOpenFolderBtn">Open Data Folder</button>
          </div>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
            <div class="storage-line" id="mcStorageInfo">Reading storage details…</div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('mcAddCompBtn').addEventListener('click', () => openCompanyModal());
    main.querySelectorAll('[data-mc-edit-comp]').forEach(btn =>
      btn.addEventListener('click', () => openCompanyModal(btn.dataset.mcEditComp)));
    main.querySelectorAll('[data-mc-modes]').forEach(btn =>
      btn.addEventListener('click', () => openPaymentModesModal(btn.dataset.mcModes, () => renderMasterControl(main))));
    main.querySelectorAll('[data-mc-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        db.activeCompanyId = btn.dataset.mcPick;
        ui.selectedPartyId = null;
        saveDB();
        updateHeader();
        renderMasterControl(main);
        showToast('Switched to ' + getActiveCompany().name);
      });
    });
    main.querySelectorAll('[data-mc-del-comp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const c = db.companies.find(x => x.id === btn.dataset.mcDelComp);
        if (c) confirmDeleteCompany(c, () => renderMasterControl(main));
      });
    });

    document.getElementById('mcCompFilter').addEventListener('change', e => {
      ui.masterCompFilter = e.target.value;
      renderMasterControl(main);
    });
    document.getElementById('mcPartySearch').addEventListener('input', e => {
      ui.masterPartySearch = e.target.value;
      renderMasterControl(main);
    });
    // A party added here belongs to the company you are filtered to, not
    // to whichever company happens to be active.
    document.getElementById('mcAddPartyBtn').addEventListener('click', () =>
      openPartyModal(null, compFilter === 'ALL' ? db.activeCompanyId : compFilter,
        () => renderMasterControl(main)));

    main.querySelectorAll('[data-mc-edit-party]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = db.parties.find(x => x.id === btn.dataset.mcEditParty);
        if (p) openPartyModal(p, p.companyId, () => renderMasterControl(main));
      });
    });
    main.querySelectorAll('[data-mc-del-party]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = db.parties.find(x => x.id === btn.dataset.mcDelParty);
        if (p) confirmDeleteParty(p, () => renderMasterControl(main));
      });
    });

    document.getElementById('mcRecheckBtn').addEventListener('click', () => renderMasterControl(main));
    document.getElementById('mcSaveSettings').addEventListener('click', () => {
      db.settings.autoLockMinutes = Math.max(0, Math.min(240, parseInt(document.getElementById('mcAutoLock').value, 10) || 0));
      db.settings.businessPhone = document.getElementById('mcBizPhone').value.trim();
      db.settings.signature = document.getElementById('mcSignature').value.trim();
      saveDB();
      Lock.armIdle();
      showToast('Settings saved.');
    });
    document.getElementById('mcChangePwBtn').addEventListener('click', openPasswordModal);
    document.getElementById('mcLockNowBtn').addEventListener('click', () => Lock.engage());
    document.getElementById('mcOpenFolderBtn').addEventListener('click', async () => {
      if (!Bridge.hosted) { showToast('Available only when running TallyFlow.exe.'); return; }
      await Bridge.reveal();
    });

    showStorageInfo();
  }

  async function showStorageInfo() {
    const el = document.getElementById('mcStorageInfo');
    if (!el) return;
    if (!Bridge.hosted) {
      el.textContent = 'Running inside a browser without TallyFlow.exe — data is kept in this browser only and is NOT encrypted.';
      return;
    }
    try {
      const info = await Bridge.info();
      el.innerHTML =
        'Encrypted book: ' + escHtml(info.dataFile) + ' (' + Math.max(1, Math.round((info.dataSize || 0) / 1024)) + ' KB)<br>' +
        'Restore points: ' + escHtml(info.backupDir) + ' — ' +
        (info.dailyBackups || 0) + ' daily, ' + (info.autoBackups || 0) + ' recent<br>' +
        'TallyFlow Portable v' + escHtml(info.version || APP_BUILD);
    } catch (e) {
      el.textContent = 'Could not read storage details.';
    }
  }

  function confirmDeleteCompany(c, onDone) {
    if (db.companies.length <= 1) {
      showToast('At least one company must remain.');
      return;
    }
    const vCount = db.vouchers.filter(v => v.companyId === c.id).length;
    const pCount = db.parties.filter(p => p.companyId === c.id).length;
    askConfirm('Delete Company',
      'Delete "' + c.name + '"? This removes ' + pCount + ' part' + (pCount === 1 ? 'y' : 'ies') +
      ' and ' + vCount + ' voucher' + (vCount === 1 ? '' : 's') + ' permanently.',
      () => {
        db.companies = db.companies.filter(x => x.id !== c.id);
        db.parties = db.parties.filter(p => p.companyId !== c.id);
        db.vouchers = db.vouchers.filter(v => v.companyId !== c.id);
        if (db.activeCompanyId === c.id) db.activeCompanyId = db.companies[0].id;
        ui.selectedPartyId = null;
        saveDB();
        updateHeader();
        showToast('Deleted company: ' + c.name);
        if (onDone) onDone();
      });
  }

  // ====================================================================
  // Books integrity
  // ====================================================================
  function runIntegrityChecks() {
    const out = [];
    const add = (level, title, detail) => out.push({ level, title, detail: detail || '' });

    // 1. Every voucher must post equal debits and credits.
    const unbalanced = [];
    db.vouchers.forEach(v => {
      const p = getVoucherPostings(v);
      const dr = p.dr.reduce((s, x) => s + x.amount, 0);
      const cr = p.cr.reduce((s, x) => s + x.amount, 0);
      if (Math.abs(dr - cr) > 0.005) unbalanced.push(v.vno || v.id);
    });
    unbalanced.length
      ? add('fail', 'Double entry is out of balance on ' + unbalanced.length + ' voucher(s)', unbalanced.slice(0, 8).join(', '))
      : add('pass', 'Every voucher posts equal debit and credit', db.vouchers.length + ' vouchers checked');

    // 2. Split tenders must add up to the voucher amount.
    const badSplits = db.vouchers.filter(v => {
      if (!Array.isArray(v.paymentSplits) || !v.paymentSplits.length) return false;
      const sum = v.paymentSplits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
      return Math.abs(sum - (Number(v.amount) || 0)) > 0.005;
    });
    badSplits.length
      ? add('fail', badSplits.length + ' voucher(s) have split payments that do not add up to the amount',
          badSplits.slice(0, 8).map(v => v.vno).join(', '))
      : add('pass', 'Split payments add up to their voucher amount');

    // 3. Cash and bank balances recomputed from scratch.
    db.companies.forEach(c => {
      const bal = computeCompanyBalances(c);
      let cash = Number(c.openingCash) || 0, bank = Number(c.openingBank) || 0;
      getCompanyVouchers(c.id).forEach(v => {
        const imp = getVoucherCashImpact(v);
        cash += imp.cashDelta; bank += imp.bankDelta;
      });
      const okCash = Math.abs(cash - bal.cash) < 0.005;
      const okBank = Math.abs(bank - bal.bank) < 0.005;
      (okCash && okBank)
        ? add('pass', c.name + ': opening plus movements equals the closing balance',
            'Cash ' + fmtINR(bal.cash) + ' • Bank ' + fmtINR(bal.bank))
        : add('fail', c.name + ': closing balance does not reconcile', 'Recomputed cash ' + fmtINR(cash) + ', bank ' + fmtINR(bank));
    });

    // 4. Negative cash in hand on any date is physically impossible.
    db.companies.forEach(c => {
      let cash = Number(c.openingCash) || 0;
      let worstDate = null, worst = 0;
      getCompanyVouchers(c.id).forEach(v => {
        cash += getVoucherCashImpact(v).cashDelta;
        if (cash < worst - 0.005) { worst = cash; worstDate = v.date; }
      });
      if (worstDate) add('warn', c.name + ': cash in hand goes negative', 'Lowest ' + fmtINR(worst) + ' on ' + worstDate + '. Check for a missing receipt or a cash payment that was really made from the bank.');
    });

    // 5. Over-allocation against a bill.
    const over = [];
    db.companies.forEach(c => {
      getCompanyParties(c.id).forEach(p => {
        getPartyPendingBills(c.id, p.id, null).forEach(b => {
          if (b.settled - b.amount > 0.005) over.push(b.vno);
        });
      });
    });
    over.length
      ? add('warn', over.length + ' bill(s) have more settled against them than the bill value', over.slice(0, 8).join(', '))
      : add('pass', 'No bill is over-settled');

    // 6. Duplicate voucher numbers inside one company.
    const dupes = [];
    db.companies.forEach(c => {
      const seen = {};
      db.vouchers.filter(v => v.companyId === c.id).forEach(v => {
        const key = String(v.vno || '').trim().toLowerCase();
        if (!key) return;
        seen[key] = (seen[key] || 0) + 1;
      });
      Object.keys(seen).forEach(k => { if (seen[k] > 1) dupes.push(k.toUpperCase() + ' ×' + seen[k]); });
    });
    dupes.length
      ? add('warn', dupes.length + ' duplicate voucher number(s)', dupes.slice(0, 8).join(', '))
      : add('pass', 'Voucher numbers are unique within each company');

    // 7. Credit bills must name a party, or they can never be settled.
    const noParty = db.vouchers.filter(v =>
      (v.type === 'Sales' || v.type === 'Purchase') && v.mode === 'Credit' && !v.partyId);
    noParty.length
      ? add('fail', noParty.length + ' credit bill(s) have no party', noParty.slice(0, 8).map(v => v.vno).join(', '))
      : add('pass', 'Every credit bill names a party');

    // 8. References to companies or parties that no longer exist.
    const compIds = new Set(db.companies.map(c => c.id));
    const partyIds = new Set(db.parties.map(p => p.id));
    const orphanV = db.vouchers.filter(v => !compIds.has(v.companyId)).length;
    const orphanP = db.parties.filter(p => !compIds.has(p.companyId)).length;
    const lostParty = db.vouchers.filter(v => v.partyId && !partyIds.has(v.partyId)).length;
    (orphanV || orphanP)
      ? add('fail', 'Found records pointing at a company that no longer exists', orphanV + ' voucher(s), ' + orphanP + ' part(ies)')
      : add('pass', 'Every voucher and party belongs to a real company');
    if (lostParty) {
      add('warn', lostParty + ' voucher(s) refer to a deleted party', 'They still show the name they were booked against.');
    }

    // 9. Amounts that cannot be right.
    const badAmt = db.vouchers.filter(v => !(Number(v.amount) > 0)).length;
    badAmt
      ? add('fail', badAmt + ' voucher(s) have a zero or invalid amount')
      : add('pass', 'Every voucher has a positive amount');

    return out;
  }
