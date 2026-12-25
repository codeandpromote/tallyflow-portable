
  // ====================================================================
  // 3. Day Book
  // ====================================================================
  function renderDayBook(main) {
    const comp = getActiveCompany();
    const all = getCompanyVouchers(comp.id);
    const filtered = all.filter(v => {
      if (ui.daybookDate && v.date !== ui.daybookDate) return false;
      if (ui.daybookType !== 'ALL' && v.type !== ui.daybookType) return false;
      if (ui.daybookSearch) {
        const q = ui.daybookSearch.toLowerCase();
        const hay = (v.vno + ' ' + getPartyName(v.partyId, v) + ' ' + v.narration + ' ' + v.mode).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const billStatusById = {};
    getCompanyParties(comp.id).forEach(p => {
      getPartyPendingBills(comp.id, p.id, null).forEach(b => { billStatusById[b.id] = b; });
    });

    let totalIn = 0, totalOut = 0, totalDueShown = 0;
    filtered.forEach(v => {
      if (billStatusById[v.id]) totalDueShown += billStatusById[v.id].pending;
      if (v.type === 'Contra') return;
      const imp = getVoucherCashImpact(v);
      const net = imp.cashDelta + imp.bankDelta;
      if (net > 0) totalIn += net;
      if (net < 0) totalOut += Math.abs(net);
    });

    main.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Day Book — ${escHtml(comp.name)}</div>
          <div class="toolbar no-print">
            <button class="btn btn-sm" id="dbPrevDay">&lt;</button>
            <input type="date" id="dbDate" value="${escHtml(ui.daybookDate)}" title="Clear date to view all dates">
            <button class="btn btn-sm" id="dbNextDay">&gt;</button>
            <button class="btn btn-sm" id="dbToday">Today</button>
            <button class="btn btn-sm" id="dbAllDates">All Dates</button>
            <select id="dbType">
              <option value="ALL" ${ui.daybookType === 'ALL' ? 'selected' : ''}>All Types</option>
              ${['Receipt', 'Payment', 'Sales', 'Purchase', 'Contra', 'Journal'].map(t => `<option value="${t}" ${ui.daybookType === t ? 'selected' : ''}>${vTypeLabel(t)}</option>`).join('')}
            </select>
            <input type="text" id="dbSearch" placeholder="Search party / vch..." value="${escHtml(ui.daybookSearch)}">
            <button class="btn btn-sm btn-primary" id="dbNewBtn">+ Voucher</button>
            <button class="btn btn-sm" id="dbXlsxBtn">.xlsx</button>
            <button class="btn btn-sm" id="dbPdfBtn">.pdf</button>
          </div>
        </div>
        <div class="panel-body" style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid var(--border);display:flex;gap:18px;flex-wrap:wrap;font-size:13px;">
          <span>Entries: <strong>${filtered.length}</strong></span>
          <span>Cash/Bank In: <strong class="text-green">${fmtINR(totalIn)}</strong></span>
          <span>Cash/Bank Out: <strong class="text-red">${fmtINR(totalOut)}</strong></span>
          <span>Bills Still Due: <strong class="${totalDueShown > 0 ? 'text-red' : 'text-green'}">${fmtINR(totalDueShown)}</strong></span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Vch No.</th>
                <th>Type</th>
                <th>Particulars / Party</th>
                <th>Mode</th>
                <th>Narration</th>
                <th class="num">Bill Days / Still Due</th>
                <th class="num">Amount</th>
                <th class="no-print">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length ? filtered.map(v => {
                const bs = billStatusById[v.id];
                let dueCell = '<span style="color:var(--text-muted);">—</span>';
                if (bs) {
                  if (bs.pending > 0) {
                    dueCell = `<span class="${bs.daysPending > 30 ? 'text-red' : 'text-blue'}">${ageText(bs.daysPending)}</span> • <strong class="text-red">Due: ${fmtINR(bs.pending)}</strong>`;
                  } else {
                    dueCell = `<span class="text-green">${ageText(bs.daysPending)} • Settled</span>`;
                  }
                } else if (v.type === 'Sales' || v.type === 'Purchase') {
                  dueCell = '<span class="text-green">Settled</span>';
                }
                return `
                <tr>
                  <td>${escHtml(v.date)}</td>
                  <td><code>${escHtml(v.vno)}</code></td>
                  <td><span class="${badgeClass(v.type)}">${escHtml(vTypeLabel(v.type))}</span></td>
                  <td><strong>${escHtml(getPartyName(v.partyId, v))}</strong></td>
                  <td>${escHtml(v.mode)}</td>
                  <td>${v.againstBillNo ? `<span class="rokad-tag" style="margin-right:4px;">Agst: ${escHtml(v.againstBillNo)}</span>` : ''}${v.discount > 0 ? `<span class="rokad-tag" style="margin-right:4px;background:#fef3c7;color:#92400e;">Disc: ${fmtINR(v.discount)}</span>` : ''}${escHtml(v.narration)}</td>
                  <td class="num" style="font-weight:500;">${dueCell}</td>
                  <td class="num">${fmtINR(v.amount)}</td>
                  <td class="no-print" style="white-space:nowrap;">
                    <button class="btn btn-sm" data-edit-v="${v.id}">Edit</button>
                    <button class="btn btn-sm btn-danger" data-del-v="${v.id}">Del</button>
                  </td>
                </tr>
                `;
              }).join('') : '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:20px;">No vouchers found for this filter.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Local-date arithmetic: the old build used toISOString() here, which
    // made "next day" do nothing in any timezone ahead of UTC.
    function shiftDay(delta) {
      ui.daybookDate = addDays(ui.daybookDate || TODAY, delta);
      renderDayBook(main);
    }

    document.getElementById('dbPrevDay').addEventListener('click', () => shiftDay(-1));
    document.getElementById('dbNextDay').addEventListener('click', () => shiftDay(1));
    document.getElementById('dbToday').addEventListener('click', () => {
      ui.daybookDate = refreshToday();
      renderDayBook(main);
    });
    document.getElementById('dbAllDates').addEventListener('click', () => {
      ui.daybookDate = '';
      renderDayBook(main);
    });
    document.getElementById('dbDate').addEventListener('change', e => {
      ui.daybookDate = e.target.value;
      renderDayBook(main);
    });
    document.getElementById('dbType').addEventListener('change', e => {
      ui.daybookType = e.target.value;
      renderDayBook(main);
    });
    document.getElementById('dbSearch').addEventListener('input', e => {
      ui.daybookSearch = e.target.value;
      renderDayBook(main);
    });
    document.getElementById('dbNewBtn').addEventListener('click', () => setView('voucher'));
    document.getElementById('dbXlsxBtn').addEventListener('click', () => {
      exportXLSX('DayBook_' + comp.name.replace(/\W+/g, '_') + '.xlsx',
        'Day Book - ' + comp.name,
        ['Date', 'Voucher No', 'Type', 'Party / Account', 'Mode', 'Days Since Bill', 'Payment Still Due', 'Discount', 'Narration', 'Amount (INR)'],
        filtered.map(v => {
          const bs = billStatusById[v.id];
          return [v.date, v.vno, vTypeLabel(v.type), getPartyName(v.partyId, v), v.mode, bs ? bs.daysPending : '', bs ? bs.pending : 0, Number(v.discount) || 0, v.narration, Number(v.amount) || 0];
        })
      );
    });
    document.getElementById('dbPdfBtn').addEventListener('click', () => {
      exportPDF('DayBook_' + comp.name.replace(/\W+/g, '_') + '.pdf',
        'Day Book - ' + comp.name,
        'Date Filter: ' + (ui.daybookDate || 'All Dates') + ' | Entries: ' + filtered.length,
        ['Date', 'Vch No', 'Type', 'Party / Account', 'Mode', 'Days / Due', 'Amount'],
        filtered.map(v => {
          const bs = billStatusById[v.id];
          const dueStr = bs ? (bs.pending > 0 ? bs.daysPending + 'd | ' + fmtINR(bs.pending) : 'Settled') : '-';
          return [v.date, v.vno, vTypeLabel(v.type), getPartyName(v.partyId, v), v.mode, dueStr, fmtINR(v.amount)];
        })
      );
    });

    main.querySelectorAll('[data-edit-v]').forEach(b => {
      b.addEventListener('click', () => {
        const v = db.vouchers.find(x => x.id === b.dataset.editV);
        if (!v) return;
        ui.editingVoucherId = v.id;
        ui.voucherType = v.type;
        ui.voucherTargetCompanyId = v.companyId;
        setView('voucher');
      });
    });
    main.querySelectorAll('[data-del-v]').forEach(b => {
      b.addEventListener('click', () => {
        const id = b.dataset.delV;
        const v = db.vouchers.find(x => x.id === id);
        const used = v ? db.vouchers.filter(x =>
          (x.againstBillId === id) ||
          (Array.isArray(x.billAllocations) && x.billAllocations.some(a => a.billId === id))).length : 0;
        const extra = used > 0
          ? ' ' + used + ' settlement ' + (used === 1 ? 'entry refers' : 'entries refer') +
            ' to this bill and will become On Account.'
          : '';
        askConfirm('Delete Voucher', 'Delete this voucher permanently?' + extra, () => {
          db.vouchers = db.vouchers.filter(x => x.id !== id);
          // Drop allocations that pointed at the deleted bill.
          db.vouchers.forEach(x => {
            if (Array.isArray(x.billAllocations) && x.billAllocations.length) {
              x.billAllocations = x.billAllocations.filter(a => a.billId !== id);
              x.againstBillNo = x.billAllocations.map(a => a.billNo).join(', ');
            }
            if (x.againstBillId === id) x.againstBillId = '';
          });
          saveDB();
          showToast('Voucher deleted.');
          renderDayBook(main);
        });
      });
    });
  }

  // ====================================================================
  // 4. Cash & Bank Book (running balance)
  // ====================================================================
  function renderCashBook(main) {
    const comp = getActiveCompany();
    const vouchers = getCompanyVouchers(comp.id);

    let opening = 0;
    if (ui.cashbookAccount === 'Cash') opening = Number(comp.openingCash) || 0;
    else if (ui.cashbookAccount === 'Bank') opening = Number(comp.openingBank) || 0;
    else opening = (Number(comp.openingCash) || 0) + (Number(comp.openingBank) || 0);

    const rows = [];
    vouchers.forEach(v => {
      const imp = getVoucherCashImpact(v);
      let delta = 0;
      if (ui.cashbookAccount === 'Cash') delta = imp.cashDelta;
      else if (ui.cashbookAccount === 'Bank') delta = imp.bankDelta;
      else delta = imp.cashDelta + imp.bankDelta;

      if (delta === 0) return;
      if (ui.cashbookFrom && v.date < ui.cashbookFrom) {
        opening += delta;
        return;
      }
      if (ui.cashbookTo && v.date > ui.cashbookTo) return;
      rows.push({ v, delta });
    });

    let running = opening;
    let periodIn = 0;
    let periodOut = 0;
    const computedRows = rows.map(r => {
      if (r.delta > 0) periodIn += r.delta;
      else periodOut += Math.abs(r.delta);
      running += r.delta;
      return { ...r, running };
    });

    main.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Cash &amp; Bank Book (Running Balance)</div>
          <div class="toolbar no-print">
            <select id="cbAccount">
              <option value="ALL" ${ui.cashbookAccount === 'ALL' ? 'selected' : ''}>Cash + Bank Combined</option>
              <option value="Cash" ${ui.cashbookAccount === 'Cash' ? 'selected' : ''}>Cash-in-Hand Only</option>
              <option value="Bank" ${ui.cashbookAccount === 'Bank' ? 'selected' : ''}>Bank Only</option>
            </select>
            <input type="date" id="cbFrom" value="${escHtml(ui.cashbookFrom)}">
            <span>to</span>
            <input type="date" id="cbTo" value="${escHtml(ui.cashbookTo)}">
            <button class="btn btn-sm" id="cbXlsxBtn">.xlsx</button>
            <button class="btn btn-sm" id="cbPdfBtn">.pdf</button>
          </div>
        </div>
        <div class="panel-body" style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid var(--border);display:flex;gap:18px;flex-wrap:wrap;font-size:13px;">
          <span>Opening: <strong>${fmtINR(opening)}</strong></span>
          <span>Total Inflow (Dr): <strong class="text-green">${fmtINR(periodIn)}</strong></span>
          <span>Total Outflow (Cr): <strong class="text-red">${fmtINR(periodOut)}</strong></span>
          <span>Closing Balance: <strong class="text-teal">${fmtINR(running)}</strong></span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Vch No.</th>
                <th>Type</th>
                <th>Particulars</th>
                <th>Mode</th>
                <th class="num">Inflow (Dr)</th>
                <th class="num">Outflow (Cr)</th>
                <th class="num">Running Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr style="background:#fefce8;">
                <td>${escHtml(ui.cashbookFrom || 'Start')}</td>
                <td>—</td>
                <td>—</td>
                <td><strong>Opening Balance</strong></td>
                <td>${escHtml(ui.cashbookAccount)}</td>
                <td class="num">—</td>
                <td class="num">—</td>
                <td class="num">${fmtINR(opening)}</td>
              </tr>
              ${computedRows.map(({ v, delta, running: rbal }) => `
                <tr>
                  <td>${escHtml(v.date)}</td>
                  <td><code>${escHtml(v.vno)}</code></td>
                  <td><span class="${badgeClass(v.type)}">${escHtml(vTypeLabel(v.type))}</span></td>
                  <td>${escHtml(getPartyName(v.partyId, v))}${v.narration ? ' <span style="color:var(--text-muted);font-size:12px;">— ' + escHtml(v.narration) + '</span>' : ''}</td>
                  <td>${escHtml(v.mode)}</td>
                  <td class="num text-green">${delta > 0 ? fmtINR(delta) : '—'}</td>
                  <td class="num text-red">${delta < 0 ? fmtINR(Math.abs(delta)) : '—'}</td>
                  <td class="num">${fmtINR(rbal)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('cbAccount').addEventListener('change', e => {
      ui.cashbookAccount = e.target.value;
      renderCashBook(main);
    });
    document.getElementById('cbFrom').addEventListener('change', e => {
      ui.cashbookFrom = e.target.value;
      renderCashBook(main);
    });
    document.getElementById('cbTo').addEventListener('change', e => {
      ui.cashbookTo = e.target.value;
      renderCashBook(main);
    });
    document.getElementById('cbXlsxBtn').addEventListener('click', () => {
      const xrows = [[ui.cashbookFrom || 'Start', '-', 'Opening', 'Opening Balance', ui.cashbookAccount, 0, 0, opening]];
      computedRows.forEach(({ v, delta, running: rbal }) => xrows.push([
        v.date, v.vno, v.type, getPartyName(v.partyId, v), v.mode,
        delta > 0 ? delta : 0, delta < 0 ? Math.abs(delta) : 0, rbal
      ]));
      exportXLSX('CashBook_' + ui.cashbookAccount + '_' + comp.name.replace(/\W+/g, '_') + '.xlsx',
        'Cash & Bank Book - ' + comp.name,
        ['Date', 'Voucher No', 'Type', 'Particulars', 'Mode', 'Inflow (Dr)', 'Outflow (Cr)', 'Running Balance'],
        xrows
      );
    });
    document.getElementById('cbPdfBtn').addEventListener('click', () => {
      const prows = [[ui.cashbookFrom || 'Start', '-', 'Open', 'Opening Balance', ui.cashbookAccount, '-', '-', fmtINR(opening)]];
      computedRows.forEach(({ v, delta, running: rbal }) => prows.push([
        v.date, v.vno, v.type, getPartyName(v.partyId, v), v.mode,
        delta > 0 ? fmtINR(delta) : '-', delta < 0 ? fmtINR(Math.abs(delta)) : '-', fmtINR(rbal)
      ]));
      exportPDF('CashBook_' + ui.cashbookAccount + '_' + comp.name.replace(/\W+/g, '_') + '.pdf',
        'Cash & Bank Book (' + ui.cashbookAccount + ') - ' + comp.name,
        'Period: ' + (ui.cashbookFrom || 'Start') + ' to ' + (ui.cashbookTo || TODAY),
        ['Date', 'Vch No', 'Type', 'Particulars', 'Mode', 'Inflow', 'Outflow', 'Balance'],
        prows
      );
    });
  }

  // ====================================================================
  // 5. Cash Flow Statement
  // ====================================================================
  function renderCashFlow(main) {
    const comp = getActiveCompany();
    const vouchers = getCompanyVouchers(comp.id);

    let openingCashBank = (Number(comp.openingCash) || 0) + (Number(comp.openingBank) || 0);
    let cashSales = 0, partyReceipts = 0, otherIn = 0;
    let cashPurchases = 0, partyPayments = 0, generalExpenses = 0;

    vouchers.forEach(v => {
      const imp = getVoucherCashImpact(v);
      const net = imp.cashDelta + imp.bankDelta;
      if (ui.cashflowFrom && v.date < ui.cashflowFrom) {
        openingCashBank += net;
        return;
      }
      if (ui.cashflowTo && v.date > ui.cashflowTo) return;
      if (v.type === 'Contra') return;

      if (net > 0) {
        if (v.type === 'Sales') cashSales += net;
        else if (v.type === 'Receipt' && v.partyId) partyReceipts += net;
        else otherIn += net;
      } else if (net < 0) {
        const out = Math.abs(net);
        if (v.type === 'Purchase') cashPurchases += out;
        else if (v.type === 'Payment' && v.partyId) partyPayments += out;
        else generalExpenses += out;
      }
    });

    const totalInflow = cashSales + partyReceipts + otherIn;
    const totalOutflow = cashPurchases + partyPayments + generalExpenses;
    const netCashFlow = totalInflow - totalOutflow;
    const closingCashBank = openingCashBank + netCashFlow;

    main.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Cash Flow Statement — ${escHtml(comp.name)}</div>
          <div class="toolbar no-print">
            <input type="date" id="cfFrom" value="${escHtml(ui.cashflowFrom)}">
            <span>to</span>
            <input type="date" id="cfTo" value="${escHtml(ui.cashflowTo)}">
            <button class="btn btn-sm" id="cfXlsxBtn">.xlsx</button>
            <button class="btn btn-sm" id="cfPdfBtn">.pdf</button>
            <button class="btn btn-sm" id="cfPrintBtn">Print</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="kpi-grid">
            <div class="kpi-card">
              <div class="kpi-label">Opening Cash &amp; Bank</div>
              <div class="kpi-value">${fmtINR(openingCashBank)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Total Inflow</div>
              <div class="kpi-value text-green">${fmtINR(totalInflow)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Total Outflow</div>
              <div class="kpi-value text-red">${fmtINR(totalOutflow)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Closing Cash &amp; Bank</div>
              <div class="kpi-value text-teal">${fmtINR(closingCashBank)}</div>
            </div>
          </div>

          <div class="cf-split">
            <div class="panel" style="margin-bottom:0;">
              <div class="panel-header"><div class="panel-title text-green">Cash Inflow (Sources)</div></div>
              <div class="panel-body">
                <div class="cf-row"><span>Cash / Bank Sales</span><strong class="text-green">${fmtINR(cashSales)}</strong></div>
                <div class="cf-row"><span>Receipts from Debtors / Parties</span><strong class="text-green">${fmtINR(partyReceipts)}</strong></div>
                <div class="cf-row"><span>Other Cash Receipts</span><strong class="text-green">${fmtINR(otherIn)}</strong></div>
                <div class="cf-row total"><span>Total Inflow</span><span class="text-green">${fmtINR(totalInflow)}</span></div>
              </div>
            </div>
            <div class="panel" style="margin-bottom:0;">
              <div class="panel-header"><div class="panel-title text-red">Cash Outflow (Applications)</div></div>
              <div class="panel-body">
                <div class="cf-row"><span>Cash / Bank Purchases</span><strong class="text-red">${fmtINR(cashPurchases)}</strong></div>
                <div class="cf-row"><span>Payments to Creditors / Parties</span><strong class="text-red">${fmtINR(partyPayments)}</strong></div>
                <div class="cf-row"><span>Direct &amp; Operating Expenses</span><strong class="text-red">${fmtINR(generalExpenses)}</strong></div>
                <div class="cf-row total"><span>Total Outflow</span><span class="text-red">${fmtINR(totalOutflow)}</span></div>
              </div>
            </div>
          </div>

          <div style="margin-top:14px;padding:12px 14px;background:var(--tally-teal-light);border-radius:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div><strong>Net Cash Flow for Period:</strong> <span class="${netCashFlow >= 0 ? 'text-green' : 'text-red'}" style="font-weight:800;">${netCashFlow >= 0 ? '+' : ''}${fmtINR(netCashFlow)}</span></div>
            <div><strong>Closing Balance (Cash + Bank):</strong> <span class="text-teal" style="font-weight:800;">${fmtINR(closingCashBank)}</span></div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('cfFrom').addEventListener('change', e => { ui.cashflowFrom = e.target.value; renderCashFlow(main); });
    document.getElementById('cfTo').addEventListener('change', e => { ui.cashflowTo = e.target.value; renderCashFlow(main); });
    document.getElementById('cfPrintBtn').addEventListener('click', () => window.print());
    document.getElementById('cfXlsxBtn').addEventListener('click', () => {
      exportXLSX('CashFlow_' + comp.name.replace(/\W+/g, '_') + '.xlsx',
        'Cash Flow Statement - ' + comp.name,
        ['Category', 'Particulars', 'Amount (INR)'],
        [
          ['Opening', 'Opening Cash & Bank', openingCashBank],
          ['Inflow', 'Cash / Bank Sales', cashSales],
          ['Inflow', 'Receipts from Debtors / Parties', partyReceipts],
          ['Inflow', 'Other Cash Receipts', otherIn],
          ['Inflow Total', 'Total Inflow', totalInflow],
          ['Outflow', 'Cash / Bank Purchases', cashPurchases],
          ['Outflow', 'Payments to Creditors / Parties', partyPayments],
          ['Outflow', 'Direct & Operating Expenses', generalExpenses],
          ['Outflow Total', 'Total Outflow', totalOutflow],
          ['Summary', 'Net Cash Flow', netCashFlow],
          ['Closing', 'Closing Cash & Bank', closingCashBank]
        ]
      );
    });
    document.getElementById('cfPdfBtn').addEventListener('click', () => {
      exportPDF('CashFlow_' + comp.name.replace(/\W+/g, '_') + '.pdf',
        'Cash Flow Statement - ' + comp.name,
        'Period: ' + (ui.cashflowFrom || 'Start') + ' to ' + (ui.cashflowTo || TODAY),
        ['Category', 'Particulars', 'Amount'],
        [
          ['Opening', 'Opening Cash & Bank', fmtINR(openingCashBank)],
          ['Inflow', 'Cash / Bank Sales', fmtINR(cashSales)],
          ['Inflow', 'Receipts from Parties', fmtINR(partyReceipts)],
          ['Inflow', 'Other Cash Receipts', fmtINR(otherIn)],
          ['Total Inflow', 'Total Inflow', fmtINR(totalInflow)],
          ['Outflow', 'Cash / Bank Purchases', fmtINR(cashPurchases)],
          ['Outflow', 'Payments to Parties', fmtINR(partyPayments)],
          ['Outflow', 'Operating Expenses', fmtINR(generalExpenses)],
          ['Total Outflow', 'Total Outflow', fmtINR(totalOutflow)],
          ['Net Flow', 'Net Cash Flow', fmtINR(netCashFlow)],
          ['Closing', 'Closing Cash & Bank', fmtINR(closingCashBank)]
        ]
      );
    });
  }
