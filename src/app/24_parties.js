
  // ====================================================================
  // 6. Party Ledgers
  // ====================================================================
  function renderParties(main) {
    const comp = getActiveCompany();
    const isAllComp = ui.partyScope === 'ALL';
    const baseParties = isAllComp ? db.parties : getCompanyParties(comp.id);
    const parties = baseParties.filter(p => {
      if (!ui.partySearch) return true;
      const cObj = db.companies.find(x => x.id === p.companyId);
      const hay = (p.name + ' ' + (p.phone || '') + ' ' + (cObj ? cObj.name : '')).toLowerCase();
      return hay.includes(ui.partySearch.toLowerCase());
    });

    if (!ui.selectedPartyId && parties.length > 0) ui.selectedPartyId = parties[0].id;
    const activeParty = parties.find(p => p.id === ui.selectedPartyId) || null;
    const activePartyComp = activeParty ? (db.companies.find(x => x.id === activeParty.companyId) || comp) : comp;

    let combinedRec = 0, combinedPay = 0;
    parties.forEach(p => {
      const b = computePartyBalance(p);
      if (b > 0) combinedRec += b;
      else if (b < 0) combinedPay += Math.abs(b);
    });

    let ledgerRows = [];
    let partyClosing = 0;
    if (activeParty) {
      let run = Number(activeParty.openingBalance) || 0;
      const pv = getCompanyVouchers(activeParty.companyId).filter(v => v.partyId === activeParty.id);
      ledgerRows = pv.map(v => {
        const delta = getVoucherPartyDelta(v);
        run += delta;
        return { v, delta, running: run };
      });
      partyClosing = run;
    }

    const pendingByParty = {};
    parties.forEach(p => {
      pendingByParty[p.id] = getPartyPendingBills(p.companyId, p.id, null).filter(b => b.pending > 0.004);
    });

    main.innerHTML = `
      <div class="dash-grid">
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Party Ledgers (${parties.length})</div>
            <div class="toolbar no-print">
              <button class="btn btn-sm ${isAllComp ? 'btn-gold' : ''}" id="partyAllCompBtn" title="One-click toggle to view parties from all companies">${isAllComp ? 'All Companies: ON' : 'All Companies'}</button>
              <input type="text" id="partySearchInput" placeholder="Filter parties..." value="${escHtml(ui.partySearch)}">
              <button class="btn btn-sm btn-primary" id="addPartyBtn">+ Add Party</button>
            </div>
          </div>
          <div class="panel-body" style="padding:8px 14px;background:#f8fafc;border-bottom:1px solid var(--border);display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;">
            <span>Scope: <strong>${isAllComp ? 'All Companies (' + db.companies.length + ')' : escHtml(comp.name)}</strong></span>
            <span>Receivable: <strong class="text-green">${fmtINR(combinedRec)}</strong></span>
            <span>Payable: <strong class="text-red">${fmtINR(combinedPay)}</strong></span>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Party Name</th>
                  <th>Group</th>
                  <th class="num">Closing Bal</th>
                  <th class="no-print" style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${parties.length ? parties.map(p => {
                  const b = computePartyBalance(p);
                  const selected = activeParty && activeParty.id === p.id;
                  const pComp = db.companies.find(x => x.id === p.companyId);
                  const pend = pendingByParty[p.id] || [];
                  return `
                    <tr data-select-party="${p.id}" style="cursor:pointer;${selected ? 'background:var(--tally-teal-light);' : ''}">
                      <td>
                        <strong>${escHtml(p.name)}</strong>
                        ${isAllComp && pComp ? `<span class="rokad-tag" style="margin-left:4px;">${escHtml(pComp.name)}</span>` : ''}
                        ${pend.length ? `<span class="pending-pill">${pend.length} bill${pend.length === 1 ? '' : 's'} due</span>` : ''}
                        <br><span style="font-size:11px;color:var(--text-muted);">${escHtml(p.phone || '')}</span>
                      </td>
                      <td>${escHtml(p.type)}</td>
                      <td class="num ${b >= 0 ? 'text-green' : 'text-red'}">${fmtINR(Math.abs(b))} ${b >= 0 ? 'Dr' : 'Cr'}</td>
                      <td class="no-print" style="white-space:nowrap;text-align:right;">
                        <button class="btn btn-sm" data-edit-party="${p.id}">Edit</button>
                        <button class="btn btn-sm btn-danger" data-del-party="${p.id}">Del</button>
                      </td>
                    </tr>
                  `;
                }).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:18px;">No parties found.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="panel">
          ${activeParty ? `
            <div class="panel-header">
              <div class="panel-title">${escHtml(activeParty.name)} ${isAllComp ? `<span class="rokad-tag">${escHtml(activePartyComp.name)}</span>` : ''}</div>
              <div class="toolbar no-print">
                <button class="btn btn-sm btn-primary" id="partyQuickReceipt">${partyClosing >= 0 ? 'Money Received' : 'Record Payment'}</button>
                <button class="btn btn-sm btn-wa" id="partyWhatsAppBtn">WhatsApp</button>
                <button class="btn btn-sm" id="partyEditBtn">Edit</button>
                <button class="btn btn-sm" id="partyXlsxBtn">.xlsx</button>
                <button class="btn btn-sm" id="partyPdfBtn">.pdf</button>
                <button class="btn btn-sm btn-danger" id="partyDelBtn">Delete</button>
              </div>
            </div>
            <div class="panel-body" style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;">
              <span>Opening: <strong>${fmtINR(Math.abs(activeParty.openingBalance))} ${activeParty.openingBalance >= 0 ? 'Dr' : 'Cr'}</strong></span>
              <span>Net Closing: <strong class="${partyClosing >= 0 ? 'text-green' : 'text-red'}">${fmtINR(Math.abs(partyClosing))} ${partyClosing >= 0 ? 'Dr (Receivable)' : 'Cr (Payable)'}</strong></span>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Vch</th>
                    <th>Type</th>
                    <th class="num">Debit (Dr)</th>
                    <th class="num">Credit (Cr)</th>
                    <th class="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  ${ledgerRows.length ? ledgerRows.map(({ v, delta, running }) => `
                    <tr>
                      <td>${escHtml(v.date)}</td>
                      <td><code>${escHtml(v.vno)}</code></td>
                      <td><span class="${badgeClass(v.type)}">${escHtml(vTypeLabel(v.type))}</span></td>
                      <td class="num">${delta > 0 ? fmtINR(delta) : '—'}</td>
                      <td class="num">${delta < 0 ? fmtINR(Math.abs(delta)) : '—'}</td>
                      <td class="num">${fmtINR(Math.abs(running))} ${running >= 0 ? 'Dr' : 'Cr'}</td>
                    </tr>
                  `).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px;">No transactions recorded for this party yet.</td></tr>'}
                </tbody>
              </table>
            </div>
            ${(() => {
              const pBills = pendingByParty[activeParty.id] || [];
              if (!pBills.length) return '';
              return `
                <div style="border-top:1.5px solid var(--border);padding:10px 14px;background:#fffbeb;">
                  <div style="font-size:12px;font-weight:700;color:#92400e;margin-bottom:6px;">Pending Bills (Bill-by-Bill Outstanding)</div>
                  <div class="table-wrap" style="background:#fff;border:1px solid #fde68a;border-radius:6px;">
                    <table>
                      <thead>
                        <tr>
                          <th>Bill No.</th>
                          <th>Date</th>
                          <th class="num">Days Pending</th>
                          <th class="num">Bill Amt</th>
                          <th class="num">Pending</th>
                          <th class="no-print" style="text-align:right;">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${pBills.map(b => `
                          <tr>
                            <td><code>${escHtml(b.vno)}</code> <span style="font-size:11px;color:var(--text-muted);">(${escHtml(b.type)})</span></td>
                            <td>${escHtml(b.date)}</td>
                            <td class="num ${ageClass(b.daysPending)}">${ageText(b.daysPending)}</td>
                            <td class="num">${fmtINR(b.amount)}</td>
                            <td class="num text-red">${fmtINR(b.pending)}</td>
                            <td class="no-print" style="text-align:right;">
                              <button type="button" class="btn btn-sm btn-primary" data-settle-bill="${b.id}" data-settle-type="${b.type === 'Sales' ? 'Receipt' : 'Payment'}" data-settle-amt="${b.pending}">
                                ${b.type === 'Sales' ? 'Receive' : 'Pay'}
                              </button>
                            </td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `;
            })()}
          ` : '<div class="panel-body">Select or add a party to view their ledger statement.</div>'}
        </div>
      </div>
    `;

    document.getElementById('partyAllCompBtn').addEventListener('click', () => {
      ui.partyScope = ui.partyScope === 'ALL' ? 'ACTIVE' : 'ALL';
      renderParties(main);
    });
    document.getElementById('partySearchInput').addEventListener('input', e => {
      ui.partySearch = e.target.value;
      renderParties(main);
    });
    document.getElementById('addPartyBtn').addEventListener('click', () =>
      openPartyModal(null, comp.id, () => renderParties(main)));

    main.querySelectorAll('[data-select-party]').forEach(row => {
      row.addEventListener('click', () => {
        ui.selectedPartyId = row.dataset.selectParty;
        renderParties(main);
      });
    });
    main.querySelectorAll('[data-edit-party]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const p = db.parties.find(x => x.id === btn.dataset.editParty);
        if (p) openPartyModal(p, p.companyId, () => renderParties(main));
      });
    });
    main.querySelectorAll('[data-del-party]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const p = db.parties.find(x => x.id === btn.dataset.delParty);
        if (p) confirmDeleteParty(p, () => renderParties(main));
      });
    });

    if (activeParty) {
      document.getElementById('partyEditBtn').addEventListener('click', () =>
        openPartyModal(activeParty, activeParty.companyId, () => renderParties(main)));

      document.getElementById('partyWhatsAppBtn').addEventListener('click', () =>
        openWhatsAppModal('party', activeParty.id));

      document.getElementById('partyQuickReceipt').addEventListener('click', () => {
        ui.voucherTargetCompanyId = activeParty.companyId;
        ui.voucherType = partyClosing >= 0 ? 'Receipt' : 'Payment';
        ui.editingVoucherId = null;
        setView('voucher');
        setTimeout(() => {
          const sel = document.getElementById('vfParty');
          if (sel) { sel.value = activeParty.id; sel.dispatchEvent(new Event('change')); }
        }, 10);
      });

      document.getElementById('partyXlsxBtn').addEventListener('click', () => {
        exportXLSX('Ledger_' + activeParty.name.replace(/\W+/g, '_') + '.xlsx',
          'Party Ledger - ' + activeParty.name,
          ['Date', 'Voucher No', 'Type', 'Mode', 'Narration', 'Debit (Dr)', 'Credit (Cr)', 'Balance'],
          ledgerRows.map(({ v, delta, running }) => [
            v.date, v.vno, v.type, v.mode, v.narration,
            delta > 0 ? delta : 0, delta < 0 ? Math.abs(delta) : 0, running
          ])
        );
      });
      document.getElementById('partyPdfBtn').addEventListener('click', () => {
        exportPDF('Ledger_' + activeParty.name.replace(/\W+/g, '_') + '.pdf',
          'Party Ledger - ' + activeParty.name,
          'Company: ' + activePartyComp.name + ' | Closing: ' + fmtINR(Math.abs(partyClosing)) + (partyClosing >= 0 ? ' Dr' : ' Cr'),
          ['Date', 'Vch No', 'Type', 'Mode', 'Narration', 'Debit', 'Credit', 'Balance'],
          ledgerRows.map(({ v, delta, running }) => [
            v.date, v.vno, v.type, v.mode, v.narration,
            delta > 0 ? fmtINR(delta) : '-', delta < 0 ? fmtINR(Math.abs(delta)) : '-',
            fmtINR(Math.abs(running)) + (running >= 0 ? ' Dr' : ' Cr')
          ])
        );
      });

      main.querySelectorAll('[data-settle-bill]').forEach(btn => {
        btn.addEventListener('click', () => settleBill(activeParty, btn.dataset.settleBill, btn.dataset.settleType));
      });

      document.getElementById('partyDelBtn').addEventListener('click', () =>
        confirmDeleteParty(activeParty, () => renderParties(main)));
    }
  }

  // Jump to a pre-filled settlement voucher for one bill.
  function settleBill(party, billId, settleType) {
    ui.voucherTargetCompanyId = party.companyId;
    ui.voucherType = settleType;
    ui.editingVoucherId = null;
    ui.preselectBillId = billId;
    setView('voucher');
    setTimeout(() => {
      const sel = document.getElementById('vfParty');
      if (!sel) return;
      sel.value = party.id;
      // Re-render the allocation table for this party with the bill ticked.
      ui.preselectBillId = billId;
      sel.dispatchEvent(new Event('change'));
      const box = document.getElementById('vfMultiBillBox');
      if (box) {
        const chk = box.querySelector('[data-mb-chk="' + billId + '"]');
        if (chk && !chk.checked) { chk.checked = true; chk.dispatchEvent(new Event('change')); }
      }
    }, 20);
  }

  // Deleting a party used to leave its vouchers showing "Unknown Party".
  function confirmDeleteParty(party, onDone) {
    const used = db.vouchers.filter(v => v.partyId === party.id).length;
    const msg = used > 0
      ? 'Delete ' + party.name + '? ' + used + ' voucher' + (used === 1 ? '' : 's') +
        ' will stay in the Day Book and will show the party name as "' + party.name + ' (deleted)".'
      : 'Delete ' + party.name + '? This party has no vouchers.';
    askConfirm('Delete Party', msg, () => {
      db.vouchers.forEach(v => {
        if (v.partyId === party.id && !v.partyNameSnapshot) v.partyNameSnapshot = party.name;
      });
      db.parties = db.parties.filter(x => x.id !== party.id);
      if (ui.selectedPartyId === party.id) ui.selectedPartyId = null;
      saveDB();
      showToast('Party deleted.');
      if (onDone) onDone();
    });
  }

  // ====================================================================
  // 6B. Outstanding register - every unpaid bill in one place
  // ====================================================================
  function renderOutstanding(main) {
    const comp = getActiveCompany();
    const scopeAll = ui.outstandingScope === 'ALL';
    const companies = scopeAll ? db.companies : [comp];

    let rows = [];
    companies.forEach(c => {
      getCompanyOutstanding(c.id).forEach(b => rows.push(Object.assign({}, b, { company: c })));
    });

    rows = rows.filter(b => {
      if (ui.outstandingKind === 'RECEIVABLE' && b.type !== 'Sales') return false;
      if (ui.outstandingKind === 'PAYABLE' && b.type !== 'Purchase') return false;
      if (ui.outstandingSearch) {
        const hay = (b.party.name + ' ' + b.vno + ' ' + b.narration + ' ' + b.company.name).toLowerCase();
        if (!hay.includes(ui.outstandingSearch.toLowerCase())) return false;
      }
      return true;
    });
    rows.sort((a, b) => b.daysPending - a.daysPending || b.pending - a.pending);

    const total = rows.reduce((s, b) => s + b.pending, 0);
    const buckets = { cur: 0, b15: 0, b30: 0, b60: 0, b90: 0 };
    rows.forEach(b => {
      if (b.daysPending <= 15) buckets.cur += b.pending;
      else if (b.daysPending <= 30) buckets.b15 += b.pending;
      else if (b.daysPending <= 60) buckets.b30 += b.pending;
      else if (b.daysPending <= 90) buckets.b60 += b.pending;
      else buckets.b90 += b.pending;
    });

    main.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Outstanding Bills — ${scopeAll ? 'All Companies' : escHtml(comp.name)}</div>
          <div class="toolbar no-print">
            <select id="osKind">
              <option value="RECEIVABLE" ${ui.outstandingKind === 'RECEIVABLE' ? 'selected' : ''}>Receivable (money to collect)</option>
              <option value="PAYABLE" ${ui.outstandingKind === 'PAYABLE' ? 'selected' : ''}>Payable (money to pay)</option>
              <option value="ALL" ${ui.outstandingKind === 'ALL' ? 'selected' : ''}>Both</option>
            </select>
            <select id="osScope">
              <option value="ACTIVE" ${!scopeAll ? 'selected' : ''}>${escHtml(comp.name)} Only</option>
              <option value="ALL" ${scopeAll ? 'selected' : ''}>All Companies</option>
            </select>
            <input type="text" id="osSearch" placeholder="Search party / bill..." value="${escHtml(ui.outstandingSearch)}">
            <button class="btn btn-sm btn-wa" id="osWhatsAppBtn">WhatsApp Summary</button>
            <button class="btn btn-sm" id="osXlsxBtn">.xlsx</button>
            <button class="btn btn-sm" id="osPdfBtn">.pdf</button>
          </div>
        </div>
        <div class="panel-body" style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid var(--border);display:flex;gap:18px;flex-wrap:wrap;font-size:13px;">
          <span>Bills: <strong>${rows.length}</strong></span>
          <span>Total: <strong class="${ui.outstandingKind === 'PAYABLE' ? 'text-red' : 'text-green'}">${fmtINR(total)}</strong></span>
          <span>0–15d: <strong>${fmtINR(buckets.cur)}</strong></span>
          <span>16–30d: <strong class="text-blue">${fmtINR(buckets.b15)}</strong></span>
          <span>31–60d: <strong class="text-red">${fmtINR(buckets.b30)}</strong></span>
          <span>61–90d: <strong class="text-red">${fmtINR(buckets.b60)}</strong></span>
          <span>90d+: <strong class="text-red">${fmtINR(buckets.b90)}</strong></span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Party</th>
                ${scopeAll ? '<th>Company</th>' : ''}
                <th>Bill No.</th>
                <th>Date</th>
                <th>Kind</th>
                <th class="num">Days</th>
                <th class="num">Bill Amt</th>
                <th class="num">Settled</th>
                <th class="num">Still Due</th>
                <th class="no-print" style="text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length ? rows.map(b => `
                <tr>
                  <td><strong>${escHtml(b.party.name)}</strong>${b.party.phone ? `<br><span style="font-size:11px;color:var(--text-muted);">${escHtml(b.party.phone)}</span>` : ''}</td>
                  ${scopeAll ? `<td><span class="rokad-tag">${escHtml(b.company.name)}</span></td>` : ''}
                  <td><code>${escHtml(b.vno)}</code></td>
                  <td>${escHtml(b.date)}</td>
                  <td><span class="${badgeClass(b.type)}">${escHtml(b.type)}</span></td>
                  <td class="num ${ageClass(b.daysPending)}">${ageText(b.daysPending)}</td>
                  <td class="num">${fmtINR(b.amount)}</td>
                  <td class="num text-green">${fmtINR(b.settled)}</td>
                  <td class="num text-red"><strong>${fmtINR(b.pending)}</strong></td>
                  <td class="no-print" style="text-align:right;white-space:nowrap;">
                    <button class="btn btn-sm btn-primary" data-os-settle="${b.id}" data-os-party="${b.party.id}" data-os-type="${b.type === 'Sales' ? 'Receipt' : 'Payment'}">${b.type === 'Sales' ? 'Receive' : 'Pay'}</button>
                    <button class="btn btn-sm btn-wa" data-os-wa="${b.party.id}">Remind</button>
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:20px;">Nothing outstanding. Everything is settled.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('osKind').addEventListener('change', e => { ui.outstandingKind = e.target.value; renderOutstanding(main); });
    document.getElementById('osScope').addEventListener('change', e => { ui.outstandingScope = e.target.value; renderOutstanding(main); });
    document.getElementById('osSearch').addEventListener('input', e => { ui.outstandingSearch = e.target.value; renderOutstanding(main); });
    document.getElementById('osWhatsAppBtn').addEventListener('click', () => openWhatsAppModal('company'));

    document.getElementById('osXlsxBtn').addEventListener('click', () => {
      exportXLSX('Outstanding_' + (scopeAll ? 'All' : comp.name.replace(/\W+/g, '_')) + '.xlsx',
        'Outstanding Bills',
        ['Party', 'Company', 'Bill No', 'Date', 'Kind', 'Days Pending', 'Bill Amount', 'Settled', 'Still Due', 'Phone'],
        rows.map(b => [b.party.name, b.company.name, b.vno, b.date, b.type, b.daysPending, b.amount, b.settled, b.pending, b.party.phone || ''])
      );
    });
    document.getElementById('osPdfBtn').addEventListener('click', () => {
      exportPDF('Outstanding_' + (scopeAll ? 'All' : comp.name.replace(/\W+/g, '_')) + '.pdf',
        'Outstanding Bills',
        'Bills: ' + rows.length + ' | Total Due: ' + fmtINR(total) + ' | As on ' + TODAY,
        ['Party', 'Bill No', 'Date', 'Kind', 'Days', 'Bill Amt', 'Still Due'],
        rows.map(b => [b.party.name, b.vno, b.date, b.type, String(b.daysPending), fmtINR(b.amount), fmtINR(b.pending)])
      );
    });

    main.querySelectorAll('[data-os-settle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const party = db.parties.find(p => p.id === btn.dataset.osParty);
        if (party) settleBill(party, btn.dataset.osSettle, btn.dataset.osType);
      });
    });
    main.querySelectorAll('[data-os-wa]').forEach(btn => {
      btn.addEventListener('click', () => openWhatsAppModal('party', btn.dataset.osWa));
    });
  }
