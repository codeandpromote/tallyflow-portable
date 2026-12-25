
  // ====================================================================
  // 2. Voucher Entry
  // ====================================================================
  function renderVoucherEntry(main) {
    const editing = ui.editingVoucherId ? db.vouchers.find(v => v.id === ui.editingVoucherId) : null;
    const vtype = ui.voucherType;

    // Which company this voucher is booked under. Picking another company
    // here used to switch the whole application behind your back; now it
    // only retargets this one entry.
    if (!ui.voucherTargetCompanyId || !db.companies.some(c => c.id === ui.voucherTargetCompanyId)) {
      ui.voucherTargetCompanyId = editing ? editing.companyId : db.activeCompanyId;
    }
    const comp = db.companies.find(c => c.id === ui.voucherTargetCompanyId) || getActiveCompany();
    const parties = getCompanyParties(comp.id);

    const vdate = editing ? editing.date : TODAY;
    const vno = editing ? editing.vno : nextVoucherNo(comp.id, vtype);

    const compModes = getCompanyPaymentModes(comp.id).map(m => m.name);
    const modesByType = {
      Receipt: compModes,
      Payment: compModes,
      Sales: ['Credit', ...compModes],
      Purchase: ['Credit', ...compModes],
      Contra: ['Bank->Cash', 'Cash->Bank'],
      Journal: ['Dr', 'Cr']
    };
    const modes = modesByType[vtype] || compModes;
    const editingModeKnown = editing && modes.indexOf(editing.mode) >= 0;
    const curMode = editingModeKnown ? editing.mode : modes[0];
    const showParty = vtype !== 'Contra';
    const settles = (vtype === 'Receipt' || vtype === 'Payment');
    const billType = vtype === 'Receipt' ? 'Sales' : 'Purchase';

    main.innerHTML = `
      <div class="panel">
        <div class="voucher-header-strip">
          <div class="panel-title">${editing ? 'Edit Voucher' : 'Accounting Voucher Creation'} — ${escHtml(comp.name)}</div>
          <div class="vtype-pills">
            ${['Contra', 'Payment', 'Receipt', 'Journal', 'Sales', 'Purchase'].map(t => `
              <button type="button" class="vtype-pill ${vtype === t ? 'active' : ''}" data-vt="${t}">${vTypeLabel(t)}</button>
            `).join('')}
          </div>
        </div>
        ${editing ? `
          <div style="padding:8px 14px;background:#fffbeb;border-bottom:1px solid #fde68a;font-size:12.5px;color:#78350f;">
            Editing <code>${escHtml(editing.vno)}</code> dated ${escHtml(prettyDate(editing.date))}.
            Switching the voucher type above now keeps your edit instead of starting a new entry.
          </div>
        ` : ''}
        ${(vtype === 'Sales' && !editing) ? `
          <div style="padding:8px 14px;background:#f8fafc;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span style="font-size:12.5px;color:var(--text-muted);">Enter one Sales bill or switch to <strong>Multi-Sales</strong> to enter multiple bills at once.</span>
            <button type="button" class="btn btn-sm ${ui.multiSalesMode ? 'btn-gold' : 'btn-primary'}" id="toggleMultiSalesBtn">
              ${ui.multiSalesMode ? 'Switch to Single Sales' : '+ Add Multiple Sales'}
            </button>
          </div>
        ` : ''}
        ${(vtype === 'Sales' && !editing && ui.multiSalesMode) ? `
          <div id="multiSalesContainer" class="panel-body"></div>
        ` : `
        <form id="voucherForm" class="panel-body">
          <div class="form-grid">
            <div>
              <label>Under Which Company (Bill Entry)</label>
              <div style="display:flex;gap:6px;">
                <select id="vfCompany" style="flex:1;">
                  ${db.companies.map(c => `<option value="${c.id}" ${c.id === comp.id ? 'selected' : ''}>${escHtml(c.name)}</option>`).join('')}
                </select>
                <button type="button" class="btn btn-sm" id="vfManageCompBtn" title="Add or Manage Companies (F3)">+</button>
              </div>
            </div>
            <div>
              <label>Voucher Number</label>
              <input type="text" id="vfVno" value="${escHtml(vno)}" required>
            </div>
            <div>
              <label>Date</label>
              <input type="date" id="vfDate" value="${escHtml(vdate)}" required>
            </div>
            <div>
              <label>${vtype === 'Contra' ? 'Transfer Direction' : (vtype === 'Journal' ? 'Party Effect' : 'Mode of Payment / Account')}</label>
              <div style="display:flex;gap:6px;">
                <select id="vfMode" style="flex:1;">
                  ${modes.map(m => `<option value="${escHtml(m)}" ${curMode === m ? 'selected' : ''}>${escHtml(m)}</option>`).join('')}
                </select>
                ${(vtype !== 'Contra' && vtype !== 'Journal') ? '<button type="button" class="btn btn-sm" id="vfQuickAddMode" title="Add Payment Mode for this Company">+</button>' : ''}
              </div>
            </div>
            ${showParty ? `
            <div>
              <label>Party / Ledger Account ${vtype === 'Sales' || vtype === 'Purchase' ? '(or Cash Counter)' : ''}</label>
              <div style="display:flex;gap:6px;">
                <select id="vfParty" style="flex:1;">
                  <option value="">-- Cash / General Expense / Counter --</option>
                  ${parties.map(p => `<option value="${p.id}" ${(editing && editing.partyId === p.id) ? 'selected' : ''}>${escHtml(p.name)} (${p.type})</option>`).join('')}
                </select>
                <button type="button" class="btn btn-sm" id="vfQuickAddParty" title="Add New Party">+</button>
              </div>
            </div>
            ` : ''}
            <div>
              <label>Amount Paid / Recd (₹)</label>
              <input type="number" step="0.01" min="0.01" id="vfAmount" placeholder="0.00" value="${editing ? editing.amount : ''}" required>
            </div>
            ${settles ? `
            <div>
              <label>Discount / Deduction (₹)</label>
              <input type="number" step="0.01" min="0" id="vfDiscount" placeholder="0.00" value="${editing && editing.discount ? editing.discount : 0}">
            </div>
            ` : ''}
          </div>

          ${settles ? '<div id="vfMultiPayBox" style="margin-top:12px;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#f8fafc;"></div>' : ''}
          ${settles ? '<div id="vfMultiBillBox" style="display:none;margin-top:12px;border:1px solid var(--border);border-radius:8px;overflow:hidden;background:#f8fafc;"></div>' : ''}
          ${settles ? '<div id="vfBillSummary" style="display:none;margin-top:10px;padding:10px 12px;border-radius:6px;background:#fffbeb;border:1px solid #fde68a;font-size:12.5px;"></div>' : ''}

          <div style="margin-top:12px;">
            <label>Narration / Description</label>
            <input type="text" id="vfNarration" placeholder="e.g. Invoice #104, NEFT ref, freight, petty cash..." value="${editing ? escHtml(editing.narration) : ''}">
          </div>

          <div class="dr-cr-preview" id="vfPreview"></div>

          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary">${editing ? 'Update Voucher' : 'Accept &amp; Save Voucher'}</button>
            ${editing ? '<button type="button" class="btn" id="vfCancelEdit">Cancel Edit</button>' : ''}
          </div>
        </form>
        `}
      </div>
    `;

    // --- Voucher type pills -------------------------------------------
    main.querySelectorAll('[data-vt]').forEach(btn => {
      btn.addEventListener('click', () => {
        ui.voucherType = btn.dataset.vt;
        if (ui.voucherType !== 'Sales') ui.multiSalesMode = false;
        renderVoucherEntry(main);        // an in-progress edit is preserved
      });
    });

    const toggleMsBtn = document.getElementById('toggleMultiSalesBtn');
    if (toggleMsBtn) {
      toggleMsBtn.addEventListener('click', () => {
        ui.multiSalesMode = !ui.multiSalesMode;
        renderVoucherEntry(main);
      });
    }

    if (vtype === 'Sales' && !editing && ui.multiSalesMode) {
      renderMultiSalesTable(document.getElementById('multiSalesContainer'), comp);
      return;
    }

    const vfCompSel = document.getElementById('vfCompany');
    if (vfCompSel) {
      vfCompSel.addEventListener('change', e => {
        ui.voucherTargetCompanyId = e.target.value;
        renderVoucherEntry(main);
      });
    }
    const vfManageCompBtn = document.getElementById('vfManageCompBtn');
    if (vfManageCompBtn) vfManageCompBtn.addEventListener('click', () => openCompanyModal());

    const quickAddModeBtn = document.getElementById('vfQuickAddMode');
    if (quickAddModeBtn) {
      quickAddModeBtn.addEventListener('click', () => openPaymentModesModal(comp.id, () => renderVoucherEntry(main)));
    }

    const quickAddBtn = document.getElementById('vfQuickAddParty');
    if (quickAddBtn) {
      quickAddBtn.addEventListener('click', () => openPartyModal(null, comp.id, () => renderVoucherEntry(main)));
    }

    const cancelEditBtn = document.getElementById('vfCancelEdit');
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener('click', () => {
        ui.editingVoucherId = null;
        ui.voucherTargetCompanyId = null;
        setView('daybook');
      });
    }

    // --- Dr/Cr preview + bill summary ---------------------------------
    function updatePreview() {
      const modeEl = document.getElementById('vfMode');
      const partyEl = document.getElementById('vfParty');
      const amtEl = document.getElementById('vfAmount');
      const amt = Number(amtEl.value) || 0;
      const mode = modeEl ? modeEl.value : '';
      const partyName = partyEl && partyEl.value ? getPartyName(partyEl.value) : 'Cash / General A/c';
      const discEl = document.getElementById('vfDiscount');
      const disc = discEl ? (Number(discEl.value) || 0) : 0;

      const preview = getVoucherPostings({
        type: vtype,
        mode: activeSplits().length ? '' : mode,
        amount: amt,
        discount: disc,
        partyId: partyEl ? partyEl.value : '',
        paymentSplits: activeSplits(),
        companyId: comp.id
      });
      const label = side => side.map(x => escHtml(x.acc) + ' ' + fmtINR(x.amount)).join(' + ');
      const drTotal = preview.dr.reduce((s, x) => s + x.amount, 0);
      const crTotal = preview.cr.reduce((s, x) => s + x.amount, 0);
      const balanced = Math.abs(drTotal - crTotal) < 0.005;

      const billSummaryEl = document.getElementById('vfBillSummary');
      if (settles && billSummaryEl) {
        const checkedAllocs = getSelectedMultiBillAllocations();
        if (checkedAllocs.length > 0) {
          const totalBillPend = checkedAllocs.reduce((s, a) => s + a.billPending, 0);
          const remaining = Math.max(0, totalBillPend - amt - disc);
          const diff = Math.max(0, totalBillPend - amt);
          billSummaryEl.style.display = 'block';
          billSummaryEl.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <div>
                <strong>Selected Bills (${checkedAllocs.length}):</strong> ${fmtINR(totalBillPend)} &nbsp;|&nbsp;
                <strong>${vtype === 'Receipt' ? 'Money Received' : 'Paid'}:</strong> <span class="text-green">${fmtINR(amt)}</span> &nbsp;|&nbsp;
                <strong>Discount:</strong> <span class="text-blue">${fmtINR(disc)}</span> &nbsp;|&nbsp;
                <strong>Amount Pending:</strong> <strong class="${remaining > 0 ? 'text-red' : 'text-green'}">${fmtINR(remaining)}${remaining === 0 ? ' (Settled)' : ''}</strong>
              </div>
              ${(amt > 0 && diff > 0 && disc !== diff) ? `<button type="button" class="btn btn-sm" id="vfFillDiscBtn">Set ${fmtINR(diff)} as Discount</button>` : ''}
            </div>
          `;
          const fillBtn = document.getElementById('vfFillDiscBtn');
          if (fillBtn && discEl) {
            fillBtn.addEventListener('click', () => {
              discEl.value = diff.toFixed(2);
              updatePreview();
            });
          }
        } else {
          billSummaryEl.style.display = 'none';
        }
      }

      document.getElementById('vfPreview').innerHTML = `
        <div><strong>Dr:</strong> ${label(preview.dr)} &nbsp;|&nbsp; <strong>Cr:</strong> ${label(preview.cr)}</div>
        <div class="${balanced ? 'text-teal' : 'text-red'}">
          <strong>${balanced ? 'Balanced' : 'NOT BALANCED'}: ${fmtINR(drTotal)}</strong>
        </div>
      `;
    }

    // --- Split tender (multiple payment modes in one voucher) ---------
    let paymentSplitsState = [];
    if (settles) {
      if (editing && Array.isArray(editing.paymentSplits) && editing.paymentSplits.length > 0) {
        paymentSplitsState = editing.paymentSplits.map(sp => ({ mode: sp.mode, amount: Number(sp.amount) || 0 }));
      }
    }
    function activeSplits() {
      return paymentSplitsState.filter(sp => (Number(sp.amount) || 0) > 0)
        .map(sp => ({ mode: sp.mode, amount: Number(sp.amount) || 0 }));
    }

    function renderMultiPayBox() {
      const box = document.getElementById('vfMultiPayBox');
      if (!box) return;
      const noun = vtype === 'Receipt' ? 'Receiving' : 'Paying';
      if (paymentSplitsState.length === 0) {
        box.innerHTML = `
          <div style="padding:8px 12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span style="font-size:12.5px;color:var(--text-muted);">${noun} via multiple payment modes (e.g. Cash + Bank/UPI) for this party?</span>
            <button type="button" class="btn btn-sm" id="vfAddPaySplitBtn">+ Add Multiple Payments</button>
          </div>
        `;
        document.getElementById('vfAddPaySplitBtn').addEventListener('click', () => {
          const curModeVal = document.getElementById('vfMode') ? document.getElementById('vfMode').value : compModes[0];
          const curAmt = parseFloat(document.getElementById('vfAmount').value) || 0;
          const secondMode = compModes.find(m => m !== curModeVal) || compModes[0];
          paymentSplitsState = [
            { mode: curModeVal, amount: curAmt },
            { mode: secondMode, amount: 0 }
          ];
          renderMultiPayBox();
          updatePreview();
        });
        return;
      }

      box.innerHTML = `
        <div style="padding:8px 12px;background:#e6f2f5;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong style="font-size:12.5px;color:var(--tally-teal);">Multiple Payments Under Same Party</strong>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm btn-primary" id="vfAddAnotherSplitBtn">+ Add Payment</button>
            <button type="button" class="btn btn-sm" id="vfResetSinglePayBtn">Single Mode</button>
          </div>
        </div>
        <div style="padding:10px 12px;display:flex;flex-direction:column;gap:8px;">
          ${paymentSplitsState.map((sp, idx) => `
            <div style="display:grid;grid-template-columns:1fr 150px auto;gap:8px;align-items:center;">
              <select data-sp-mode="${idx}">
                ${compModes.map(m => `<option value="${escHtml(m)}" ${sp.mode === m ? 'selected' : ''}>${escHtml(m)}</option>`).join('')}
              </select>
              <input type="number" step="0.01" min="0" data-sp-amt="${idx}" value="${sp.amount}" placeholder="Amount (₹)">
              ${paymentSplitsState.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" data-sp-del="${idx}">Del</button>` : '<span></span>'}
            </div>
          `).join('')}
        </div>
      `;

      function syncSplitsTotal() {
        const sum = paymentSplitsState.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
        const amtInput = document.getElementById('vfAmount');
        if (amtInput) amtInput.value = sum > 0 ? sum.toFixed(2) : '';
        updatePreview();
      }

      box.querySelectorAll('[data-sp-mode]').forEach(sel => {
        sel.addEventListener('change', () => {
          paymentSplitsState[Number(sel.dataset.spMode)].mode = sel.value;
          updatePreview();
        });
      });
      box.querySelectorAll('[data-sp-amt]').forEach(inp => {
        inp.addEventListener('input', () => {
          paymentSplitsState[Number(inp.dataset.spAmt)].amount = parseFloat(inp.value) || 0;
          syncSplitsTotal();
        });
      });
      box.querySelectorAll('[data-sp-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          paymentSplitsState.splice(Number(btn.dataset.spDel), 1);
          renderMultiPayBox();
          syncSplitsTotal();
        });
      });
      document.getElementById('vfAddAnotherSplitBtn').addEventListener('click', () => {
        paymentSplitsState.push({ mode: compModes[0], amount: 0 });
        renderMultiPayBox();
      });
      document.getElementById('vfResetSinglePayBtn').addEventListener('click', () => {
        paymentSplitsState = [];
        renderMultiPayBox();
        updatePreview();
      });
    }

    // --- Bill-by-bill allocation --------------------------------------
    function getSelectedMultiBillAllocations() {
      const box = document.getElementById('vfMultiBillBox');
      if (!box) return [];
      const res = [];
      box.querySelectorAll('[data-mb-chk]').forEach(chk => {
        if (!chk.checked) return;
        const bid = chk.dataset.mbChk;
        const amtInput = box.querySelector(`[data-mb-amt="${bid}"]`);
        res.push({
          billId: bid,
          billNo: chk.dataset.mbVno || '',
          billPending: parseFloat(chk.dataset.mbPend) || 0,
          amount: amtInput ? (parseFloat(amtInput.value) || 0) : 0
        });
      });
      return res;
    }

    function renderMultiBillBox(preselectBillId, existingAllocs) {
      const box = document.getElementById('vfMultiBillBox');
      const partyEl = document.getElementById('vfParty');
      if (!box || !partyEl) return;
      const pid = partyEl.value;
      if (!pid) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      const existingIds = new Set((existingAllocs || []).map(a => a.billId));
      // Money received settles Sales bills; a payment settles Purchase
      // bills. The old build offered every bill to both.
      const bills = getPartyPendingBills(comp.id, pid, editing ? editing.id : null)
        .filter(b => b.type === billType &&
          (b.pending > 0 || existingIds.has(b.id) || (preselectBillId && b.id === preselectBillId)));

      if (!bills.length) {
        box.style.display = 'block';
        box.innerHTML = `<div style="padding:10px 12px;font-size:12.5px;color:var(--text-muted);">No pending ${billType} bills for this party. Entry will be recorded On Account / Advance.</div>`;
        return;
      }

      box.style.display = 'block';
      box.innerHTML = `
        <div style="padding:8px 12px;background:#e6f2f5;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong style="font-size:12.5px;color:var(--tally-teal);">Select ${billType} Bills Against This ${vtype === 'Receipt' ? 'Money Received' : 'Payment'}</strong>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm" id="mbSelectAllBtn">Select All</button>
            <button type="button" class="btn btn-sm" id="mbClearAllBtn">Clear</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:36px;">Pick</th>
                <th>Bill No.</th>
                <th>Date</th>
                <th class="num">Days Pending</th>
                <th class="num">Bill Amt</th>
                <th class="num">Pending</th>
                <th class="num" style="width:140px;">Allocate (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${bills.map(b => {
                const exAlloc = (existingAllocs || []).find(a => a.billId === b.id);
                const isChecked = !!exAlloc || (preselectBillId && preselectBillId === b.id);
                const allocVal = exAlloc ? exAlloc.amount : (isChecked ? b.pending : 0);
                return `
                  <tr>
                    <td><input type="checkbox" style="width:auto;" data-mb-chk="${b.id}" data-mb-vno="${escHtml(b.vno)}" data-mb-pend="${b.pending}" ${isChecked ? 'checked' : ''}></td>
                    <td><code>${escHtml(b.vno)}</code></td>
                    <td>${escHtml(b.date)}</td>
                    <td class="num ${ageClass(b.daysPending)}">${ageText(b.daysPending)}</td>
                    <td class="num">${fmtINR(b.amount)}</td>
                    <td class="num text-red">${fmtINR(b.pending)}</td>
                    <td class="num"><input type="number" step="0.01" min="0" data-mb-amt="${b.id}" value="${allocVal}" ${isChecked ? '' : 'disabled'} style="text-align:right;padding:4px 6px;"></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      function syncAmountFromBills() {
        const allocs = getSelectedMultiBillAllocations();
        const sum = allocs.reduce((s, a) => s + a.amount, 0);
        const amtInput = document.getElementById('vfAmount');
        if (amtInput && allocs.length > 0 && paymentSplitsState.length === 0) {
          amtInput.value = sum.toFixed(2);
        }
        const narInput = document.getElementById('vfNarration');
        if (narInput && allocs.length > 0 && (!narInput.value.trim() || narInput.value.startsWith('Agst Ref:'))) {
          narInput.value = 'Agst Ref: ' + allocs.map(a => a.billNo).join(', ');
        }
        updatePreview();
      }

      box.querySelectorAll('[data-mb-chk]').forEach(chk => {
        chk.addEventListener('change', () => {
          const bid = chk.dataset.mbChk;
          const inp = box.querySelector(`[data-mb-amt="${bid}"]`);
          if (inp) {
            inp.disabled = !chk.checked;
            if (chk.checked && (!parseFloat(inp.value) || parseFloat(inp.value) === 0)) {
              inp.value = chk.dataset.mbPend;
            }
            if (!chk.checked) inp.value = 0;
          }
          syncAmountFromBills();
        });
      });

      box.querySelectorAll('[data-mb-amt]').forEach(inp => {
        inp.addEventListener('input', syncAmountFromBills);
      });

      document.getElementById('mbSelectAllBtn').addEventListener('click', () => {
        box.querySelectorAll('[data-mb-chk]').forEach(chk => {
          chk.checked = true;
          const inp = box.querySelector(`[data-mb-amt="${chk.dataset.mbChk}"]`);
          if (inp) { inp.disabled = false; inp.value = chk.dataset.mbPend; }
        });
        syncAmountFromBills();
      });

      document.getElementById('mbClearAllBtn').addEventListener('click', () => {
        box.querySelectorAll('[data-mb-chk]').forEach(chk => {
          chk.checked = false;
          const inp = box.querySelector(`[data-mb-amt="${chk.dataset.mbChk}"]`);
          if (inp) { inp.disabled = true; inp.value = 0; }
        });
        updatePreview();
      });
    }

    const partySelEl = document.getElementById('vfParty');
    if (settles) renderMultiPayBox();
    if (partySelEl && settles) {
      const existingAllocs = editing
        ? (editing.billAllocations && editing.billAllocations.length
            ? editing.billAllocations
            : (editing.againstBillId ? [{ billId: editing.againstBillId, billNo: editing.againstBillNo, amount: editing.amount }] : []))
        : [];
      renderMultiBillBox(ui.preselectBillId || '', existingAllocs);
      ui.preselectBillId = null;
      partySelEl.addEventListener('change', () => {
        renderMultiBillBox('', []);
        updatePreview();
      });
    }

    ['vfMode', 'vfParty', 'vfAmount', 'vfDiscount'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', updatePreview);
      if (el) el.addEventListener('change', updatePreview);
    });
    updatePreview();

    // --- Save ----------------------------------------------------------
    document.getElementById('voucherForm').addEventListener('submit', e => {
      e.preventDefault();
      const amount = parseFloat(document.getElementById('vfAmount').value);
      if (!amount || amount <= 0) {
        showToast('Please enter a valid positive amount.');
        return;
      }
      const date = document.getElementById('vfDate').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        showToast('Please choose a valid date.');
        return;
      }
      const mode = document.getElementById('vfMode').value;
      const partyEl = document.getElementById('vfParty');
      const partyId = partyEl ? partyEl.value : '';

      if ((vtype === 'Sales' || vtype === 'Purchase') && mode === 'Credit' && !partyId) {
        showToast('Select a Party for Credit ' + vtype + ' vouchers.');
        return;
      }
      if (vtype === 'Journal' && !partyId) {
        showToast('Select a Party for Journal vouchers.');
        return;
      }

      const splits = activeSplits();
      if (splits.length > 0) {
        const splitSum = splits.reduce((s, sp) => s + sp.amount, 0);
        if (Math.abs(splitSum - amount) > 0.005) {
          showToast('Split payments total ' + fmtINR(splitSum) + ' but the amount is ' + fmtINR(amount) + '.');
          return;
        }
      }

      const multiAllocs = settles
        ? getSelectedMultiBillAllocations().map(a => ({ billId: a.billId, billNo: a.billNo, amount: a.amount }))
        : [];
      const discEl = document.getElementById('vfDiscount');
      const discount = discEl ? (parseFloat(discEl.value) || 0) : 0;

      if (multiAllocs.length > 0) {
        const allocSum = multiAllocs.reduce((s, a) => s + a.amount, 0);
        if (allocSum - (amount + discount) > 0.005) {
          showToast('Allocated ' + fmtINR(allocSum) + ' across bills, which is more than the amount plus discount.');
          return;
        }
      }

      const vnoValue = document.getElementById('vfVno').value.trim() || nextVoucherNo(comp.id, vtype);
      const finish = () => {
        const payload = {
          id: editing ? editing.id : uid('v'),
          companyId: comp.id,
          vno: vnoValue,
          date,
          type: vtype,
          mode: splits.length > 0 ? splits.map(sp => sp.mode).join(' + ') : mode,
          paymentSplits: splits,
          partyId,
          partyNameSnapshot: partyId ? getPartyName(partyId) : '',
          againstBillId: multiAllocs.length === 1 ? multiAllocs[0].billId : '',
          againstBillNo: multiAllocs.map(a => a.billNo).join(', '),
          billAllocations: multiAllocs,
          amount,
          discount,
          narration: document.getElementById('vfNarration').value.trim()
        };

        if (editing) {
          const idx = db.vouchers.findIndex(v => v.id === editing.id);
          if (idx >= 0) db.vouchers[idx] = payload;
          ui.editingVoucherId = null;
          showToast('Voucher updated: ' + payload.vno);
        } else {
          db.vouchers.push(payload);
          showToast('Saved ' + vTypeLabel(vtype) + ' ' + payload.vno + ' (' + fmtINR(amount) + ')');
        }
        // Land the user where the voucher actually went.
        if (db.activeCompanyId !== comp.id) {
          db.activeCompanyId = comp.id;
          ui.selectedPartyId = null;
        }
        ui.voucherTargetCompanyId = null;
        saveDB();
        updateHeader();
        setView('daybook');
      };

      if (voucherNoExists(comp.id, vnoValue, editing ? editing.id : null)) {
        askConfirm('Duplicate Voucher Number',
          'Voucher number "' + vnoValue + '" is already used in ' + comp.name + '. Save it anyway?',
          finish);
        return;
      }
      finish();
    });
  }

  // ====================================================================
  // Multi-Sales grid
  // ====================================================================
  function renderMultiSalesTable(container, defaultComp) {
    if (!container) return;
    function makeBillNo(cid, offset) {
      const base = nextVoucherNo(cid, 'Sales');
      const m = /(\d+)\s*$/.exec(base);
      const n = (m ? parseInt(m[1], 10) : 1) + offset;
      return 'SAL/' + String(n).padStart(3, '0');
    }

    const rows = [
      { companyId: defaultComp.id, date: TODAY, vno: makeBillNo(defaultComp.id, 0), mode: 'Credit', partyId: '', amount: '', narration: '' },
      { companyId: defaultComp.id, date: TODAY, vno: makeBillNo(defaultComp.id, 1), mode: 'Credit', partyId: '', amount: '', narration: '' }
    ];

    function draw() {
      const totalAmt = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      container.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Date</th>
                <th>Bill No.</th>
                <th>Mode</th>
                <th>Party</th>
                <th class="num">Amount (₹)</th>
                <th>Narration</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r, idx) => {
                const rParties = getCompanyParties(r.companyId);
                const rModes = ['Credit', ...getCompanyPaymentModes(r.companyId).map(m => m.name)];
                return `
                  <tr>
                    <td style="min-width:140px;">
                      <select data-ms-comp="${idx}">
                        ${db.companies.map(c => `<option value="${c.id}" ${r.companyId === c.id ? 'selected' : ''}>${escHtml(c.name)}</option>`).join('')}
                      </select>
                    </td>
                    <td><input type="date" data-ms-date="${idx}" value="${escHtml(r.date)}" style="min-width:125px;"></td>
                    <td><input type="text" data-ms-vno="${idx}" value="${escHtml(r.vno)}" style="min-width:90px;"></td>
                    <td>
                      <select data-ms-mode="${idx}" style="min-width:100px;">
                        ${rModes.map(m => `<option value="${escHtml(m)}" ${r.mode === m ? 'selected' : ''}>${escHtml(m)}</option>`).join('')}
                      </select>
                    </td>
                    <td style="min-width:155px;">
                      <select data-ms-party="${idx}">
                        <option value="">-- Cash / Counter --</option>
                        ${rParties.map(p => `<option value="${p.id}" ${r.partyId === p.id ? 'selected' : ''}>${escHtml(p.name)}</option>`).join('')}
                      </select>
                    </td>
                    <td><input type="number" step="0.01" min="0" data-ms-amt="${idx}" value="${r.amount}" placeholder="0.00" style="min-width:105px;text-align:right;"></td>
                    <td><input type="text" data-ms-nar="${idx}" value="${escHtml(r.narration)}" placeholder="Bill details..." style="min-width:130px;"></td>
                    <td>${rows.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" data-ms-del="${idx}">Del</button>` : ''}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" class="btn" id="msAddRowBtn">+ Add Another Sales Row</button>
            <span style="font-size:13px;">Bills: <strong>${rows.length}</strong> • Total: <strong class="text-teal" id="msTotalLbl">${fmtINR(totalAmt)}</strong></span>
          </div>
          <button type="button" class="btn btn-primary" id="msSaveAllBtn">Accept &amp; Save All Sales Bills</button>
        </div>
      `;

      container.querySelectorAll('[data-ms-comp]').forEach(sel => {
        sel.addEventListener('change', () => {
          const i = Number(sel.dataset.msComp);
          rows[i].companyId = sel.value;
          rows[i].partyId = '';
          rows[i].vno = makeBillNo(sel.value, rows.slice(0, i).filter(x => x.companyId === sel.value).length);
          draw();
        });
      });
      container.querySelectorAll('[data-ms-date]').forEach(el => el.addEventListener('change', () => { rows[Number(el.dataset.msDate)].date = el.value; }));
      container.querySelectorAll('[data-ms-vno]').forEach(el => el.addEventListener('input', () => { rows[Number(el.dataset.msVno)].vno = el.value; }));
      container.querySelectorAll('[data-ms-mode]').forEach(el => el.addEventListener('change', () => { rows[Number(el.dataset.msMode)].mode = el.value; }));
      container.querySelectorAll('[data-ms-party]').forEach(el => el.addEventListener('change', () => { rows[Number(el.dataset.msParty)].partyId = el.value; }));
      container.querySelectorAll('[data-ms-nar]').forEach(el => el.addEventListener('input', () => { rows[Number(el.dataset.msNar)].narration = el.value; }));
      container.querySelectorAll('[data-ms-amt]').forEach(el => {
        el.addEventListener('input', () => {
          rows[Number(el.dataset.msAmt)].amount = el.value;
          const sum = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
          const lbl = document.getElementById('msTotalLbl');
          if (lbl) lbl.textContent = fmtINR(sum);
        });
      });
      container.querySelectorAll('[data-ms-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          rows.splice(Number(btn.dataset.msDel), 1);
          draw();
        });
      });

      document.getElementById('msAddRowBtn').addEventListener('click', () => {
        const lastComp = rows.length ? rows[rows.length - 1].companyId : defaultComp.id;
        const sameCompCount = rows.filter(x => x.companyId === lastComp).length;
        rows.push({
          companyId: lastComp,
          date: TODAY,
          vno: makeBillNo(lastComp, sameCompCount),
          mode: 'Credit',
          partyId: '',
          amount: '',
          narration: ''
        });
        draw();
      });

      document.getElementById('msSaveAllBtn').addEventListener('click', () => {
        const validRows = rows.filter(r => (parseFloat(r.amount) || 0) > 0);
        if (!validRows.length) {
          showToast('Enter a positive amount in at least one Sales row.');
          return;
        }
        for (let i = 0; i < validRows.length; i++) {
          if (validRows[i].mode === 'Credit' && !validRows[i].partyId) {
            showToast('Select a Party for Credit Sales bill ' + (validRows[i].vno || ('#' + (i + 1))));
            return;
          }
        }
        let savedSum = 0;
        validRows.forEach(r => {
          const amt = parseFloat(r.amount) || 0;
          savedSum += amt;
          db.vouchers.push({
            id: uid('v'),
            companyId: r.companyId,
            vno: r.vno.trim() || makeBillNo(r.companyId, 0),
            date: r.date || TODAY,
            type: 'Sales',
            mode: r.mode,
            paymentSplits: [],
            partyId: r.partyId,
            partyNameSnapshot: r.partyId ? getPartyName(r.partyId) : '',
            againstBillId: '',
            againstBillNo: '',
            billAllocations: [],
            amount: amt,
            discount: 0,
            narration: r.narration.trim()
          });
        });
        saveDB();
        ui.multiSalesMode = false;
        showToast('Saved ' + validRows.length + ' Sales bills (' + fmtINR(savedSum) + ')');
        setView('daybook');
      });
    }

    draw();
  }
