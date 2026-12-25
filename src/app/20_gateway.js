
  // ====================================================================
  // 1. Gateway
  // ====================================================================
  function renderGateway(main) {
    const comp = getActiveCompany();
    const bal = computeCompanyBalances(comp);
    const recent = getCompanyVouchers(comp.id).slice().reverse().slice(0, 7);
    const outstanding = getCompanyOutstanding(comp.id);
    const overdue = outstanding.filter(b => b.daysPending > 30);
    const receivableBills = outstanding.filter(b => b.type === 'Sales');
    const payableBills = outstanding.filter(b => b.type === 'Purchase');

    main.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Cash-in-Hand</div>
          <div class="kpi-value text-teal">${fmtINR(bal.cash)}</div>
          <div class="kpi-sub">Opening: ${fmtINR(comp.openingCash)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Bank Balance</div>
          <div class="kpi-value text-blue">${fmtINR(bal.bank)}</div>
          <div class="kpi-sub">Total Liquid: ${fmtINR(bal.totalLiquidity)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Today's Cash Flow (${escHtml(prettyDate(TODAY))})</div>
          <div class="kpi-value ${bal.todayNet >= 0 ? 'text-green' : 'text-red'}">${bal.todayNet >= 0 ? '+' : ''}${fmtINR(bal.todayNet)}</div>
          <div class="kpi-sub">In: ${fmtINR(bal.todayIn)} • Out: ${fmtINR(bal.todayOut)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Party Outstanding</div>
          <div class="kpi-value text-green">${fmtINR(bal.totalReceivable)}</div>
          <div class="kpi-sub">Payables: <span class="text-red">${fmtINR(bal.totalPayable)}</span></div>
        </div>
        <div class="kpi-card" id="gwPendingCard" style="cursor:pointer;" title="Open the Outstanding register">
          <div class="kpi-label">Bills Pending</div>
          <div class="kpi-value ${outstanding.length ? 'text-red' : 'text-green'}">${outstanding.length}</div>
          <div class="kpi-sub">${receivableBills.length} to collect • ${payableBills.length} to pay${overdue.length ? ' • <span class="text-red">' + overdue.length + ' over 30 days</span>' : ''}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Discount Given (Till Date)</div>
          <div class="kpi-value text-blue">${fmtINR(bal.totalDiscountGiven)}</div>
          <div class="kpi-sub">Across ${bal.discountCount} Money Received ${bal.discountCount === 1 ? 'entry' : 'entries'}${bal.totalDiscountReceived > 0 ? ' • Received: ' + fmtINR(bal.totalDiscountReceived) : ''}</div>
        </div>
      </div>

      <div class="dash-grid">
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">7-Day Cash &amp; Bank Flow</div>
            <div class="toolbar">
              <button class="btn btn-sm btn-primary" id="gwNewVoucherBtn">+ New Voucher</button>
              <button class="btn btn-sm" id="gwOpenCashflowBtn">Full Cash Flow</button>
            </div>
          </div>
          <div class="panel-body">
            <div class="chart-box">
              <canvas id="cashflowCanvas"></canvas>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Quick Voucher Entry</div>
          </div>
          <div class="panel-body" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="btn btn-primary" data-qv="Receipt">F6 • Money Received</button>
            <button class="btn btn-danger" data-qv="Payment">F5 • Payment (Out)</button>
            <button class="btn" data-qv="Sales">F8 • Sales</button>
            <button class="btn" data-qv="Purchase">F9 • Purchase</button>
            <button class="btn" data-qv="Contra">F4 • Contra (Cash/Bank)</button>
            <button class="btn" data-qv="Journal">F7 • Journal</button>
          </div>
          <div class="panel-header" style="border-top:1px solid var(--border);">
            <div class="panel-title">Quick Reports</div>
          </div>
          <div class="panel-body" style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="gwDaybookBtn">Today's Day Book</button>
            <button class="btn btn-sm" id="gwCashbookBtn">Running Cash Book</button>
            <button class="btn btn-sm" id="gwPartiesBtn">Party Ledgers (${getCompanyParties(comp.id).length})</button>
            <button class="btn btn-sm" id="gwOutstandingBtn">Outstanding (${outstanding.length})</button>
            <button class="btn btn-sm btn-wa" id="gwWhatsAppBtn">Copy WhatsApp Summary</button>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Recent Vouchers — ${escHtml(comp.name)}</div>
          <button class="btn btn-sm" id="gwAllVouchersBtn">View All in Day Book</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Vch No.</th>
                <th>Type</th>
                <th>Party / Account</th>
                <th>Mode</th>
                <th>Narration</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${recent.length ? recent.map(v => `
                <tr>
                  <td>${escHtml(v.date)}</td>
                  <td><code>${escHtml(v.vno)}</code></td>
                  <td><span class="${badgeClass(v.type)}">${escHtml(vTypeLabel(v.type))}</span></td>
                  <td>${escHtml(getPartyName(v.partyId, v))}</td>
                  <td>${escHtml(v.mode)}</td>
                  <td>${v.againstBillNo ? `<span class="rokad-tag" style="margin-right:4px;">Agst: ${escHtml(v.againstBillNo)}</span>` : ''}${v.discount > 0 ? `<span class="rokad-tag" style="margin-right:4px;background:#fef3c7;color:#92400e;">Disc: ${fmtINR(v.discount)}</span>` : ''}${escHtml(v.narration)}</td>
                  <td class="num">${fmtINR(v.amount)}</td>
                </tr>
              `).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">No vouchers yet. Click "+ New Voucher" to record your first entry.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('gwNewVoucherBtn').addEventListener('click', () => setView('voucher'));
    document.getElementById('gwOpenCashflowBtn').addEventListener('click', () => setView('cashflow'));
    document.getElementById('gwDaybookBtn').addEventListener('click', () => setView('daybook'));
    document.getElementById('gwCashbookBtn').addEventListener('click', () => setView('cashbook'));
    document.getElementById('gwPartiesBtn').addEventListener('click', () => setView('parties'));
    document.getElementById('gwOutstandingBtn').addEventListener('click', () => setView('outstanding'));
    document.getElementById('gwPendingCard').addEventListener('click', () => setView('outstanding'));
    document.getElementById('gwWhatsAppBtn').addEventListener('click', () => openWhatsAppModal('company'));
    document.getElementById('gwAllVouchersBtn').addEventListener('click', () => setView('daybook'));
    main.querySelectorAll('[data-qv]').forEach(b => {
      b.addEventListener('click', () => setView('voucher', { voucherType: b.dataset.qv }));
    });

    drawCashFlowChart(comp);
  }

  function drawCashFlowChart(comp) {
    const canvas = document.getElementById('cashflowCanvas');
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(280, rect.width);
    const h = 240;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Local-time days. The old build used toISOString() here, which in
    // India shifted every bucket back a day and hid today's entries.
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const iso = addDays(TODAY, -i);
      days.push({ iso, label: iso.slice(5), inflow: 0, outflow: 0 });
    }
    const vouchers = getCompanyVouchers(comp.id);
    vouchers.forEach(v => {
      if (v.type === 'Contra') return;
      const imp = getVoucherCashImpact(v);
      const net = imp.cashDelta + imp.bankDelta;
      const slot = days.find(d => d.iso === v.date);
      if (slot) {
        if (net > 0) slot.inflow += net;
        if (net < 0) slot.outflow += Math.abs(net);
      }
    });

    const maxVal = Math.max(10000, ...days.map(d => Math.max(d.inflow, d.outflow)));
    const padL = 56, padR = 14, padT = 24, padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '11px Inter, sans-serif';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      const val = Math.round(maxVal * (1 - i / 4));
      const lbl = val >= 1000 ? '₹' + Math.round(val / 1000) + 'k' : '₹' + val;
      ctx.textAlign = 'right';
      ctx.fillText(lbl, padL - 6, y + 4);
    }

    const groupW = plotW / days.length;
    const barW = Math.min(22, Math.max(8, groupW * 0.3));
    days.forEach((d, idx) => {
      const cx = padL + groupW * idx + groupW / 2;
      const inH = (d.inflow / maxVal) * plotH;
      const outH = (d.outflow / maxVal) * plotH;

      ctx.fillStyle = '#059669';
      ctx.fillRect(cx - barW - 2, padT + plotH - inH, barW, inH);

      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx + 2, padT + plotH - outH, barW, outH);

      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.fillText(d.label, cx, h - 10);
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = '#059669';
    ctx.fillRect(padL, 6, 10, 10);
    ctx.fillStyle = '#334155';
    ctx.fillText('Inflow', padL + 14, 15);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(padL + 66, 6, 10, 10);
    ctx.fillStyle = '#334155';
    ctx.fillText('Outflow', padL + 80, 15);
  }
