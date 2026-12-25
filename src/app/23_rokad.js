
  // ====================================================================
  // 5B. Daily Rokad / Khata (T-format)
  // --------------------------------------------------------------------
  // The Rokad is a CASH book: the closing figure must be cash actually in
  // the box. The old build subtracted bank payments from it even though
  // no cash moved, so the sheet drifted away from reality. Now every
  // amount on the Naam side is the cash portion of the entry, bank
  // receipts are moved across as deposits, and bank payments are listed
  // separately as a memo that is deliberately excluded from the total.
  //
  //   Total Jama  = opening cash + every inflow at face value
  //   Total Naam  = cash paid out + bank deposits
  //   Closing     = Jama - Naam   (identical to opening + net cash movement)
  // ====================================================================
  function renderRokadSheet(main) {
    const comp = getActiveCompany();
    const targetCompanies = ui.rokadScope === 'ALL' ? db.companies : [comp];
    const dateStr = ui.rokadDate || TODAY;

    // All the arithmetic lives in computeRokadSheet() so it can be tested
    // on its own; this view only lays the result out.
    const R = computeRokadSheet(targetCompanies.map(c => c.id), dateStr);
    const openingCash       = R.openingCash;
    const jamaEntries       = R.jamaEntries;
    const generalExpenses   = R.generalExpenses;
    const partyPayments     = R.partyPayments;
    const bankPayments      = R.bankPayments;
    const bankDepList       = R.bankDepList;
    const genExpTotal       = R.genExpTotal;
    const bankPayTotal      = R.bankPayTotal;
    const totalJama         = R.totalJama;
    const totalNaamDisplay  = R.totalNaam;
    const closingCash       = R.closingCash;

    main.innerHTML = `
      <div class="panel no-print" style="margin-bottom:12px;">
        <div class="panel-header">
          <div class="panel-title">Daily Rokad / Khata Report (T-Format)</div>
          <div class="toolbar">
            <button class="btn btn-sm" id="rkPrevDay">&lt;</button>
            <input type="date" id="rkDate" value="${escHtml(dateStr)}">
            <button class="btn btn-sm" id="rkNextDay">&gt;</button>
            <button class="btn btn-sm" id="rkToday">Today</button>
            <select id="rkScope">
              <option value="ALL" ${ui.rokadScope === 'ALL' ? 'selected' : ''}>All Companies Combined</option>
              <option value="ACTIVE" ${ui.rokadScope === 'ACTIVE' ? 'selected' : ''}>${escHtml(comp.name)} Only</option>
            </select>
            <button class="btn btn-sm btn-primary" id="rkPrintBtn">Print / Save PDF</button>
            <button class="btn btn-sm" id="rkXlsxBtn">.xlsx</button>
            <button class="btn btn-sm" id="rkPdfBtn">.pdf</button>
          </div>
        </div>
      </div>

      <div class="rokad-sheet">
        <div class="rokad-top">
          <div>
            <strong style="font-size:15px;color:var(--tally-teal);">DAILY ROKAD / CASH FLOW REPORT</strong>
            <div style="font-size:12px;color:var(--text-muted);">Scope: ${ui.rokadScope === 'ALL' ? 'All Companies (' + targetCompanies.map(c => shortCompTag(c.id)).join(', ') + ')' : escHtml(comp.name)} • Date: <strong>${escHtml(prettyDate(dateStr))}</strong></div>
          </div>
          <div style="text-align:right;font-size:12.5px;">
            <div>Total Jama: <strong>${fmtINR(totalJama)}</strong> &minus; Total Naam: <strong>${fmtINR(totalNaamDisplay)}</strong></div>
            <div class="text-teal" style="font-size:14px;font-weight:800;">Closing Cash Balance: ${fmtINR(closingCash)}</div>
          </div>
        </div>

        <div class="rokad-cols">
          <!-- LEFT: JAMA (INFLOWS) -->
          <div class="rokad-col">
            <div class="rokad-col-head text-green">
              <span>Jama (Receipts &amp; Opening)</span>
              <span>Amount (₹)</span>
            </div>

            <div class="rokad-entry" style="background:#fefce8;">
              <div class="rokad-amt">${fmtINR(openingCash)}</div>
              <div><strong>Opening Cash Balance (B/F)</strong></div>
              <span class="rokad-tag">OPENING</span>
            </div>

            ${jamaEntries.length ? jamaEntries.map(e => `
              <div class="rokad-entry">
                <div class="rokad-amt text-green">${fmtINR(e.amount)}</div>
                <div>
                  <strong>${escHtml(e.title)}</strong>
                  ${e.sub ? `<div style="font-size:11.5px;color:var(--text-muted);">${escHtml(e.sub)}</div>` : ''}
                </div>
                <span class="rokad-tag">${escHtml(e.tag)}</span>
              </div>
            `).join('') : '<div style="padding:14px;color:var(--text-muted);font-size:12.5px;">No receipts recorded on this date.</div>'}

            <div class="rokad-col-total text-green">
              <span>Total Jama (Inflow + Opening)</span>
              <span>${fmtINR(totalJama)}</span>
            </div>
          </div>

          <!-- RIGHT: NAAM (PAYMENTS, EXPENSES & BANK DEPOSITS) -->
          <div class="rokad-col">
            <div class="rokad-col-head text-red">
              <span>Naam (Payments, Expenses &amp; Bank)</span>
              <span>Amount (₹)</span>
            </div>

            ${generalExpenses.length ? `
              <div class="rokad-entry">
                <div class="rokad-amt text-red">${fmtINR(genExpTotal)}</div>
                <div>
                  <strong>Expenses / Petty Cash</strong>
                  <div class="rokad-sublist">
                    ${generalExpenses.map(g => `<div class="rokad-subitem"><span>${escHtml(g.title)} (${escHtml(g.tag)})</span><span>${fmtINR(g.amount)}</span></div>`).join('')}
                  </div>
                </div>
                <span class="rokad-tag">EXPENSES</span>
              </div>
            ` : ''}

            ${partyPayments.map(p => `
              <div class="rokad-entry">
                <div class="rokad-amt text-red">${fmtINR(p.amount)}</div>
                <div>
                  <strong>${escHtml(p.title)}</strong>
                  ${p.sub ? `<div style="font-size:11.5px;color:var(--text-muted);">${escHtml(p.sub)}</div>` : ''}
                </div>
                <span class="rokad-tag">${escHtml(p.tag)}</span>
              </div>
            `).join('')}

            ${bankDepList.map(g => `
              <div class="rokad-entry">
                <div class="rokad-amt text-blue">${fmtINR(g.total)}</div>
                <div>
                  <strong>${escHtml(g.title)} (Bank Deposits)</strong>
                  <div class="rokad-sublist">
                    ${g.items.map(it => `<div class="rokad-subitem"><span>${escHtml(it.label)}</span><span>${fmtINR(it.amount)}</span></div>`).join('')}
                  </div>
                </div>
                <span class="rokad-tag">${escHtml(g.tag)}</span>
              </div>
            `).join('')}

            ${(!generalExpenses.length && !partyPayments.length && !bankDepList.length) ? '<div style="padding:14px;color:var(--text-muted);font-size:12.5px;">No cash payments or bank deposits on this date.</div>' : ''}

            <div class="rokad-entry" style="background:#f0fdf4;">
              <div class="rokad-amt text-teal">${fmtINR(closingCash)}</div>
              <div><strong>Closing Cash Balance (C/F)</strong></div>
              <span class="rokad-tag">CLOSING</span>
            </div>

            <div class="rokad-col-total text-red">
              <span>Total Naam + Closing Balance</span>
              <span>${fmtINR(totalNaamDisplay + closingCash)}</span>
            </div>

            ${bankPayments.length ? `
              <div style="margin-top:12px;padding:9px 10px;border:1px dashed var(--border-strong);border-radius:6px;background:#f8fafc;">
                <div style="font-size:11.5px;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:5px;">
                  Paid From Bank — memo only, cash in hand not affected
                </div>
                ${bankPayments.map(p => `
                  <div class="rokad-subitem" style="padding:2px 0;">
                    <span>${escHtml(p.title)} <span style="color:var(--text-muted);">(${escHtml(p.tag)})</span></span>
                    <span class="text-blue" style="font-weight:700;">${fmtINR(p.amount)}</span>
                  </div>
                `).join('')}
                <div class="rokad-subitem" style="border-top:1px solid var(--border);margin-top:5px;padding-top:5px;font-weight:800;">
                  <span>Total Paid From Bank</span><span class="text-blue">${fmtINR(bankPayTotal)}</span>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    document.getElementById('rkPrevDay').addEventListener('click', () => {
      ui.rokadDate = addDays(dateStr, -1);
      renderRokadSheet(main);
    });
    document.getElementById('rkNextDay').addEventListener('click', () => {
      ui.rokadDate = addDays(dateStr, 1);
      renderRokadSheet(main);
    });
    document.getElementById('rkToday').addEventListener('click', () => {
      ui.rokadDate = refreshToday();
      renderRokadSheet(main);
    });
    document.getElementById('rkDate').addEventListener('change', e => { ui.rokadDate = e.target.value; renderRokadSheet(main); });
    document.getElementById('rkScope').addEventListener('change', e => { ui.rokadScope = e.target.value; renderRokadSheet(main); });
    document.getElementById('rkPrintBtn').addEventListener('click', () => window.print());

    function buildRokadExportRows(formatNums) {
      const f = n => formatNums ? fmtINR(n) : n;
      const rows = [['JAMA (IN)', 'Opening Cash Balance (B/F)', 'OPENING', f(openingCash)]];
      jamaEntries.forEach(e => rows.push(['JAMA (IN)', e.title, e.tag, f(e.amount)]));
      rows.push(['JAMA TOTAL', 'Total Jama', '', f(totalJama)]);
      generalExpenses.forEach(g => rows.push(['NAAM (OUT)', g.title, g.tag, f(g.amount)]));
      partyPayments.forEach(p => rows.push(['NAAM (OUT)', p.title, p.tag, f(p.amount)]));
      bankDepList.forEach(g => rows.push(['BANK DEPOSIT', g.title, g.tag, f(g.total)]));
      rows.push(['NAAM TOTAL', 'Total Naam', '', f(totalNaamDisplay)]);
      rows.push(['CLOSING', 'Closing Cash Balance (C/F)', 'CLOSING', f(closingCash)]);
      bankPayments.forEach(p => rows.push(['BANK PAYMENT (memo)', p.title, p.tag, f(p.amount)]));
      return rows;
    }
    document.getElementById('rkXlsxBtn').addEventListener('click', () => {
      exportXLSX('Rokad_Sheet_' + dateStr + '.xlsx',
        'Daily Rokad Sheet - ' + dateStr,
        ['Side', 'Particulars', 'Company / Mode', 'Amount (INR)'],
        buildRokadExportRows(false)
      );
    });
    document.getElementById('rkPdfBtn').addEventListener('click', () => {
      exportPDF('Rokad_Sheet_' + dateStr + '.pdf',
        'Daily Rokad / Cash Flow Sheet',
        'Date: ' + dateStr + ' | Total Jama: ' + fmtINR(totalJama) + ' | Closing Cash: ' + fmtINR(closingCash),
        ['Side', 'Particulars', 'Company / Mode', 'Amount'],
        buildRokadExportRows(true)
      );
    });
  }
