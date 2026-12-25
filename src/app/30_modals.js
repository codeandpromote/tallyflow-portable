
  // ====================================================================
  // Modals
  // ====================================================================
  function openCompanyModal(editingCompId) {
    const editComp = editingCompId && typeof editingCompId === 'string'
      ? db.companies.find(c => c.id === editingCompId)
      : null;
    const body = document.getElementById('companyModalBody');
    body.innerHTML = `
      <div style="margin-bottom:14px;">
        <label>Select or Edit Company</label>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${db.companies.map(c => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid ${c.id === db.activeCompanyId ? 'var(--tally-teal)' : 'var(--border)'};border-radius:6px;background:${c.id === db.activeCompanyId ? 'var(--tally-teal-light)' : '#fff'};">
              <div style="min-width:0;flex:1;">
                <strong>${escHtml(c.name)}</strong>
                <div style="font-size:11.5px;color:var(--text-muted);">${escHtml(c.fy)}${c.gstin ? ' • ' + escHtml(c.gstin) : ''} • Cash: ${fmtINR(c.openingCash)} • Bank: ${fmtINR(c.openingBank)}</div>
              </div>
              <div style="display:flex;gap:5px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">
                <button type="button" class="btn btn-sm" data-modes-comp="${c.id}" title="Manage Modes of Payment">Modes (${getCompanyPaymentModes(c.id).length})</button>
                <button type="button" class="btn btn-sm" data-edit-comp="${c.id}">Edit</button>
                ${db.companies.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" data-del-comp="${c.id}">Del</button>` : ''}
                <button type="button" class="btn btn-sm ${c.id === db.activeCompanyId ? 'btn-primary' : ''}" data-pick-comp="${c.id}">
                  ${c.id === db.activeCompanyId ? 'Active' : 'Select'}
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <hr style="border:none;border-top:1px solid var(--border);margin:14px 0;">
      <form id="newCompanyForm">
        <div style="font-weight:700;margin-bottom:8px;color:var(--tally-teal);">${editComp ? 'Edit Company: ' + escHtml(editComp.name) : 'Create New Company'}</div>
        <div class="form-grid">
          <div>
            <label>Company Name</label>
            <input type="text" id="ncName" placeholder="e.g. Agarwal Logistics" value="${editComp ? escHtml(editComp.name) : ''}" required>
          </div>
          <div>
            <label>Financial Year</label>
            <input type="text" id="ncFy" value="${editComp ? escHtml(editComp.fy) : 'FY 2026-27'}">
          </div>
          <div>
            <label>Opening Cash (₹)</label>
            <input type="number" step="0.01" id="ncCash" value="${editComp ? editComp.openingCash : 0}">
          </div>
          <div>
            <label>Opening Bank (₹)</label>
            <input type="number" step="0.01" id="ncBank" value="${editComp ? editComp.openingBank : 0}">
          </div>
        </div>
        <div style="margin-top:10px;">
          <label>GSTIN (Optional)</label>
          <input type="text" id="ncGst" placeholder="19XXXXX0000X1Z5" value="${editComp ? escHtml(editComp.gstin || '') : ''}">
        </div>
        <div style="margin-top:12px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-danger btn-sm" id="deleteAllDataBtn">Delete All Data</button>
            <button type="button" class="btn btn-sm" id="resetSampleBtn">Reset Sample Data</button>
          </div>
          <div style="display:flex;gap:8px;">
            ${editComp ? '<button type="button" class="btn" id="cancelEditCompBtn">Cancel Edit</button>' : ''}
            <button type="submit" class="btn btn-primary">${editComp ? 'Save Company Changes' : '+ Create &amp; Switch'}</button>
          </div>
        </div>
      </form>
    `;

    body.querySelectorAll('[data-pick-comp]').forEach(btn => {
      btn.addEventListener('click', () => {
        db.activeCompanyId = btn.dataset.pickComp;
        ui.selectedPartyId = null;
        saveDB();
        closeModal('companyModal');
        updateHeader();
        render();
        showToast('Switched to ' + getActiveCompany().name);
      });
    });

    body.querySelectorAll('[data-modes-comp]').forEach(btn =>
      btn.addEventListener('click', () => openPaymentModesModal(btn.dataset.modesComp, () => openCompanyModal(editingCompId))));
    body.querySelectorAll('[data-edit-comp]').forEach(btn =>
      btn.addEventListener('click', () => openCompanyModal(btn.dataset.editComp)));
    body.querySelectorAll('[data-del-comp]').forEach(btn => {
      btn.addEventListener('click', () => {
        const c = db.companies.find(x => x.id === btn.dataset.delComp);
        if (c) confirmDeleteCompany(c, () => { render(); openCompanyModal(); });
      });
    });

    const cancelEditCompBtn = document.getElementById('cancelEditCompBtn');
    if (cancelEditCompBtn) cancelEditCompBtn.addEventListener('click', () => openCompanyModal());

    document.getElementById('newCompanyForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('ncName').value.trim();
      if (!name) return;
      if (editComp) {
        editComp.name = name;
        editComp.gstin = document.getElementById('ncGst').value.trim();
        editComp.fy = document.getElementById('ncFy').value.trim() || 'FY 2026-27';
        editComp.openingCash = parseFloat(document.getElementById('ncCash').value) || 0;
        editComp.openingBank = parseFloat(document.getElementById('ncBank').value) || 0;
        saveDB();
        updateHeader();
        render();
        openCompanyModal();
        showToast('Updated company: ' + name);
      } else {
        const newComp = {
          id: uid('comp'),
          name,
          gstin: document.getElementById('ncGst').value.trim(),
          fy: document.getElementById('ncFy').value.trim() || 'FY 2026-27',
          openingCash: parseFloat(document.getElementById('ncCash').value) || 0,
          openingBank: parseFloat(document.getElementById('ncBank').value) || 0,
          paymentModes: defaultPaymentModes()
        };
        db.companies.push(newComp);
        db.activeCompanyId = newComp.id;
        ui.selectedPartyId = null;
        saveDB();
        closeModal('companyModal');
        updateHeader();
        render();
        showToast('Created company: ' + name);
      }
    });

    document.getElementById('deleteAllDataBtn').addEventListener('click', wipeAllData);
    document.getElementById('resetSampleBtn').addEventListener('click', () => {
      askConfirm('Reset All Data', 'Restore default sample companies and vouchers? Your current books will be replaced.', () => {
        db = createDefaultData();
        ui.selectedPartyId = null;
        saveDB();
        closeModal('companyModal');
        updateHeader();
        render();
        showToast('Restored default data.');
      });
    });

    openModal('companyModal');
  }

  function openPaymentModesModal(companyId, onDone) {
    const comp = db.companies.find(c => c.id === companyId) || getActiveCompany();
    const modes = getCompanyPaymentModes(comp.id);
    document.getElementById('pmModalTitle').textContent = 'Modes of Payment — ' + comp.name;
    const body = document.getElementById('pmModalBody');
    body.innerHTML = `
      <div style="margin-bottom:12px;">
        <label>Configured Payment Modes for ${escHtml(comp.name)}</label>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${modes.map(m => {
            const used = db.vouchers.filter(v => v.companyId === comp.id &&
              (v.mode === m.name || (v.paymentSplits || []).some(s => s.mode === m.name))).length;
            return `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border:1px solid var(--border);border-radius:6px;background:#fff;">
              <div>
                <strong>${escHtml(m.name)}</strong>
                <span class="vbadge ${m.group === 'Cash' ? 'vb-receipt' : 'vb-sales'}" style="margin-left:6px;">${escHtml(m.group)} A/c</span>
                ${used ? `<span style="font-size:11px;color:var(--text-muted);margin-left:6px;">used by ${used} voucher${used === 1 ? '' : 's'}</span>` : ''}
              </div>
              ${modes.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" data-del-pm="${m.id}" data-pm-used="${used}" data-pm-name="${escHtml(m.name)}">Del</button>` : ''}
            </div>
          `; }).join('')}
        </div>
      </div>
      <hr style="border:none;border-top:1px solid var(--border);margin:12px 0;">
      <form id="addPmForm">
        <div style="font-weight:700;margin-bottom:8px;color:var(--tally-teal);">Add New Mode of Payment</div>
        <div class="form-grid">
          <div>
            <label>Mode Name</label>
            <input type="text" id="pmName" placeholder="e.g. HDFC Current, UPI, Petty Cash" required>
          </div>
          <div>
            <label>Maps To Account</label>
            <select id="pmGroup">
              <option value="Bank">Bank Balance (UPI / NEFT / Cheque / Card)</option>
              <option value="Cash">Cash-in-Hand (Cash / Petty Cash)</option>
            </select>
          </div>
        </div>
        <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn" id="pmCloseBtn">Done</button>
          <button type="submit" class="btn btn-primary">+ Add Mode</button>
        </div>
      </form>
    `;

    body.querySelectorAll('[data-del-pm]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (modes.length <= 1) return;
        const used = Number(btn.dataset.pmUsed) || 0;
        const remove = () => {
          comp.paymentModes = modes.filter(x => x.id !== btn.dataset.delPm);
          saveDB();
          openPaymentModesModal(comp.id, onDone);
          if (onDone) onDone();
          showToast('Payment mode removed.');
        };
        if (used > 0) {
          askConfirm('Remove Payment Mode',
            '"' + btn.dataset.pmName + '" is used by ' + used + ' voucher' + (used === 1 ? '' : 's') +
            '. Those vouchers keep the name and will be treated as ' +
            (btn.dataset.pmName.toLowerCase().includes('cash') ? 'Cash' : 'Bank') + '. Remove it anyway?',
            remove);
        } else remove();
      });
    });

    document.getElementById('pmCloseBtn').addEventListener('click', () => closeModal('paymentModesModal'));

    document.getElementById('addPmForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('pmName').value.trim();
      if (!name) return;
      if (name === 'Credit') { showToast('"Credit" is reserved for credit bills.'); return; }
      if (modes.some(m => m.name.toLowerCase() === name.toLowerCase())) {
        showToast('This payment mode already exists for ' + comp.name);
        return;
      }
      comp.paymentModes.push({ id: uid('pm'), name, group: document.getElementById('pmGroup').value });
      saveDB();
      showToast('Added payment mode: ' + name);
      openPaymentModesModal(comp.id, onDone);
      if (onDone) onDone();
    });

    openModal('paymentModesModal');
  }

  function openPartyModal(existing, companyId, onDone) {
    const isEdit = !!(existing && existing.id);
    const targetCompanyId = isEdit ? existing.companyId : (companyId || db.activeCompanyId);
    document.getElementById('partyModalTitle').textContent = isEdit
      ? 'Edit Party: ' + existing.name
      : 'Add Party (Buyer / Seller)';
    const body = document.getElementById('partyModalBody');
    const curType = isEdit ? existing.type : 'Debtor';
    body.innerHTML = `
      <form id="partyForm">
        <div class="form-grid">
          <div>
            <label>Party / Ledger Name</label>
            <input type="text" id="npName" placeholder="e.g. Metro Traders" value="${isEdit ? escHtml(existing.name) : ''}" required>
          </div>
          <div>
            <label>Belongs To Company</label>
            <select id="npCompany" ${isEdit ? 'disabled title="A party cannot be moved once it has a ledger."' : ''}>
              ${db.companies.map(c => `<option value="${c.id}" ${c.id === targetCompanyId ? 'selected' : ''}>${escHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label>Party Type (Buy / Sell)</label>
            <select id="npType">
              <option value="Debtor" ${curType === 'Debtor' ? 'selected' : ''}>Sundry Debtor (Customer — Sell To)</option>
              <option value="Creditor" ${curType === 'Creditor' ? 'selected' : ''}>Sundry Creditor (Supplier — Buy From)</option>
              <option value="Both" ${curType === 'Both' ? 'selected' : ''}>Both (Buy From &amp; Sell To)</option>
            </select>
          </div>
          <div>
            <label>Phone (Optional)</label>
            <input type="text" id="npPhone" placeholder="98300... (used for WhatsApp reminders)" value="${isEdit ? escHtml(existing.phone || '') : ''}">
          </div>
          <div>
            <label>Opening Balance (₹, +Dr / -Cr)</label>
            <input type="number" step="0.01" id="npOpen" value="${isEdit ? (existing.openingBalance || 0) : 0}">
          </div>
        </div>
        <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn" data-close="partyModal">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Party Changes' : 'Save Party'}</button>
        </div>
      </form>
    `;
    body.querySelector('[data-close="partyModal"]').addEventListener('click', () => closeModal('partyModal'));
    document.getElementById('partyForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = document.getElementById('npName').value.trim();
      if (!name) return;
      const chosenCompany = document.getElementById('npCompany').value || targetCompanyId;
      if (isEdit) {
        existing.name = name;
        existing.type = document.getElementById('npType').value;
        existing.phone = document.getElementById('npPhone').value.trim();
        existing.openingBalance = parseFloat(document.getElementById('npOpen').value) || 0;
        ui.selectedPartyId = existing.id;
        saveDB();
        closeModal('partyModal');
        showToast('Updated party: ' + name);
        if (onDone) onDone(existing);
      } else {
        const p = {
          id: uid('p'),
          companyId: chosenCompany,
          name,
          type: document.getElementById('npType').value,
          phone: document.getElementById('npPhone').value.trim(),
          openingBalance: parseFloat(document.getElementById('npOpen').value) || 0
        };
        db.parties.push(p);
        ui.selectedPartyId = p.id;
        saveDB();
        closeModal('partyModal');
        showToast('Added party: ' + name);
        if (onDone) onDone(p);
      }
    });
    openModal('partyModal');
  }

  // --------------------------------------------------------------------
  // Backup / Restore
  // --------------------------------------------------------------------
  function openBackupModal() {
    const comp = getActiveCompany();
    const body = document.getElementById('backupModalBody');
    body.innerHTML = `
      <p style="margin-top:0;color:var(--text-muted);font-size:13px;">
        ${Bridge.hosted
          ? 'Your books live encrypted on this drive. Keep a copy somewhere else as well — a backup can be written to any folder on this PC, a second pendrive or a network drive, and restored on any machine.'
          : 'Running without TallyFlow.exe, so data is kept in this browser only. Download a JSON backup to keep it safe.'}
      </p>

      <div style="font-weight:700;color:var(--tally-teal);margin-bottom:8px;">Back Up Everything</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        ${Bridge.hosted ? `
          <button class="btn btn-primary" id="bkSaveEncrypted">Save Encrypted Backup (.tfbak)</button>
          <button class="btn" id="bkSavePlain">Save Readable Backup (.json)</button>
        ` : ''}
        <button class="btn" id="bkDownloadJson">Download Full JSON Backup</button>
      </div>
      <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:14px;">
        The .tfbak file is encrypted with your master password. The .json file is plain text that anyone can read — keep it somewhere safe.
      </div>

      <div style="border-top:1px solid var(--border);padding-top:12px;">
        <div style="font-weight:700;color:var(--tally-teal);margin-bottom:8px;">Restore Everything</div>
        ${Bridge.hosted ? `
          <button class="btn btn-gold" id="bkRestoreFile">Choose a Backup File to Restore…</button>
          <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;">Accepts .tfbak and .json. This replaces all current books.</div>
          <div style="margin-top:10px;">
            <label>Or pick a JSON file from this browser</label>
            <input type="file" id="bkImportFile" accept=".json">
          </div>
        ` : `
          <label>Restore from JSON Backup File</label>
          <input type="file" id="bkImportFile" accept=".json">
        `}
      </div>

      <div style="border-top:1px solid var(--border);padding-top:12px;margin-top:14px;">
        <div style="font-weight:700;color:var(--tally-teal);margin-bottom:8px;">Export Reports</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="bkExportCompanyXlsx">${escHtml(comp.name)} Vouchers (.xlsx)</button>
          <button class="btn btn-sm" id="bkExportCompanyPdf">${escHtml(comp.name)} Vouchers (.pdf)</button>
          <button class="btn btn-sm" id="bkExportOutstandingXlsx">Outstanding Bills (.xlsx)</button>
        </div>
      </div>

      <div class="danger-zone">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <span style="font-size:12px;color:#991b1b;">Erase all companies, parties and vouchers on this drive:</span>
          <button type="button" class="btn btn-danger btn-sm" id="bkDeleteAllBtn">Delete All Data Completely</button>
        </div>
      </div>
    `;

    document.getElementById('bkDeleteAllBtn').addEventListener('click', wipeAllData);

    document.getElementById('bkDownloadJson').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      triggerDownload(blob, 'TallyFlow_Backup_' + TODAY + '.json');
      showToast('JSON backup downloaded.');
    });

    const saveEnc = document.getElementById('bkSaveEncrypted');
    if (saveEnc) {
      saveEnc.addEventListener('click', async () => {
        await Saver.flush();
        const res = await Bridge.backup('encrypted', JSON.stringify(db));
        if (res.cancelled) return;
        res.ok ? showToast('Encrypted backup saved to ' + res.path)
               : showToast('Backup failed: ' + (res.error || 'unknown error'));
      });
    }
    const savePlain = document.getElementById('bkSavePlain');
    if (savePlain) {
      savePlain.addEventListener('click', () => {
        askConfirm('Save Readable Backup',
          'A .json backup is NOT encrypted — anyone who opens the file can read every ledger. Continue?',
          async () => {
            await Saver.flush();
            const res = await Bridge.backup('plain', JSON.stringify(db));
            if (res.cancelled) return;
            res.ok ? showToast('Readable backup saved to ' + res.path)
                   : showToast('Backup failed: ' + (res.error || 'unknown error'));
          });
      });
    }

    const restoreBtn = document.getElementById('bkRestoreFile');
    if (restoreBtn) {
      restoreBtn.addEventListener('click', async () => {
        const res = await Bridge.restore({});
        if (res.cancelled) return;
        if (res.needPassword) {
          askPassword('Backup Password',
            'This backup was made on another drive with a different master password. Enter that password to open it.',
            async (pw) => applyRestorePayload(await Bridge.restore({ path: res.path, password: pw })));
          return;
        }
        applyRestorePayload(res);
      });
    }

    const importInput = document.getElementById('bkImportFile');
    if (importInput) {
      importInput.addEventListener('change', e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => applyRestorePayload({ ok: true, data: reader.result });
        reader.readAsText(file);
      });
    }

    document.getElementById('bkExportCompanyXlsx').addEventListener('click', () => {
      const vs = getCompanyVouchers(comp.id);
      exportXLSX(comp.name.replace(/\W+/g, '_') + '_Vouchers.xlsx',
        comp.name + ' - All Vouchers',
        ['Date', 'Voucher No', 'Type', 'Party / Account', 'Mode', 'Against Bill', 'Discount', 'Narration', 'Amount (INR)'],
        vs.map(v => [v.date, v.vno, v.type, getPartyName(v.partyId, v), v.mode, v.againstBillNo || '', Number(v.discount) || 0, v.narration, Number(v.amount) || 0])
      );
    });
    document.getElementById('bkExportCompanyPdf').addEventListener('click', () => {
      const vs = getCompanyVouchers(comp.id);
      exportPDF(comp.name.replace(/\W+/g, '_') + '_Vouchers.pdf',
        comp.name + ' - Voucher Register',
        'Total Vouchers: ' + vs.length + ' | Generated: ' + TODAY,
        ['Date', 'Vch No', 'Type', 'Party / Account', 'Mode', 'Narration', 'Amount'],
        vs.map(v => [v.date, v.vno, v.type, getPartyName(v.partyId, v), v.mode, v.narration, fmtINR(v.amount)])
      );
    });
    document.getElementById('bkExportOutstandingXlsx').addEventListener('click', () => {
      const rows = getCompanyOutstanding(comp.id);
      exportXLSX('Outstanding_' + comp.name.replace(/\W+/g, '_') + '.xlsx',
        'Outstanding Bills - ' + comp.name,
        ['Party', 'Phone', 'Bill No', 'Date', 'Kind', 'Days Pending', 'Bill Amount', 'Settled', 'Still Due'],
        rows.map(b => [b.party.name, b.party.phone || '', b.vno, b.date, b.type, b.daysPending, b.amount, b.settled, b.pending])
      );
    });

    openModal('backupModal');
  }

  function applyRestorePayload(res) {
    if (!res || !res.ok) {
      showToast(res && res.error ? res.error : 'Could not read that backup.');
      return;
    }
    let parsed = null;
    try { parsed = normaliseData(JSON.parse(res.data)); } catch (e) {}
    if (!parsed) { showToast('That file is not a valid TallyFlow backup.'); return; }

    const summary = parsed.companies.length + ' compan' + (parsed.companies.length === 1 ? 'y' : 'ies') + ', ' +
                    parsed.parties.length + ' part' + (parsed.parties.length === 1 ? 'y' : 'ies') + ', ' +
                    parsed.vouchers.length + ' voucher' + (parsed.vouchers.length === 1 ? '' : 's');
    askConfirm('Restore Backup',
      'This backup holds ' + summary + '. Restoring REPLACES everything currently on this drive. Continue?',
      () => {
        db = parsed;
        ui.selectedPartyId = null;
        ui.editingVoucherId = null;
        saveDB();
        closeModal('backupModal');
        updateHeader();
        render();
        showToast('Backup restored: ' + summary);
      });
  }

  // --------------------------------------------------------------------
  // Change master password
  // --------------------------------------------------------------------
  function openPasswordModal() {
    if (!Bridge.hosted) { showToast('Available only when running TallyFlow.exe.'); return; }
    const body = document.getElementById('passwordModalBody');
    body.innerHTML = `
      <form id="pwForm">
        <div class="lock-note" style="margin-top:0;">
          Changing the password re-encrypts your books on this drive.
          Backups already saved keep their old password — note it down before you change this.
        </div>
        <label style="margin-top:12px;">Current Password</label>
        <input type="password" id="pwOld" autocomplete="current-password" required>
        <label style="margin-top:10px;">New Password</label>
        <input type="password" id="pwNew" autocomplete="new-password" required>
        <label style="margin-top:10px;">Confirm New Password</label>
        <input type="password" id="pwNew2" autocomplete="new-password" required>
        <div class="lock-error" id="pwError" hidden></div>
        <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn" data-close="passwordModal">Cancel</button>
          <button type="submit" class="btn btn-primary" id="pwSubmit">Change Password</button>
        </div>
      </form>
    `;
    body.querySelector('[data-close="passwordModal"]').addEventListener('click', () => closeModal('passwordModal'));
    const err = msg => {
      const box = document.getElementById('pwError');
      box.hidden = !msg;
      box.textContent = msg || '';
    };
    document.getElementById('pwForm').addEventListener('submit', async e => {
      e.preventDefault();
      const oldPw = document.getElementById('pwOld').value;
      const newPw = document.getElementById('pwNew').value;
      if (newPw.length < 4) { err('New password must be at least 4 characters.'); return; }
      if (newPw !== document.getElementById('pwNew2').value) { err('The new passwords do not match.'); return; }
      const btn = document.getElementById('pwSubmit');
      btn.disabled = true;
      try {
        await Saver.flush();
        const res = await Bridge.changePw(oldPw, newPw);
        if (!res.ok) { err(res.error || 'Could not change the password.'); return; }
        closeModal('passwordModal');
        showToast('Master password changed.');
      } finally {
        btn.disabled = false;
      }
    });
    openModal('passwordModal');
  }
