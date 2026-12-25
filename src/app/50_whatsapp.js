
  // ====================================================================
  // WhatsApp text
  // --------------------------------------------------------------------
  // Builds a plain-text message you can copy and paste into WhatsApp by
  // hand. Rupee amounts are written as "Rs" rather than the glyph, which
  // not every phone renders, and *bold* uses WhatsApp's own markup.
  // ====================================================================

  const waState = { kind: 'company', partyId: null, includeBalances: false, overdueOnly: false };

  function waPhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return '91' + digits;
    if (digits.length === 12 && digits.startsWith('91')) return digits;
    if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
    return digits;
  }

  function waSignOff(comp) {
    const lines = [];
    const sig = (db.settings && db.settings.signature || '').trim();
    const phone = (db.settings && db.settings.businessPhone || '').trim();
    lines.push('');
    lines.push('Thanks,');
    lines.push(sig || comp.name);
    if (phone) lines.push('Ph: ' + phone);
    return lines;
  }

  function buildPartyMessage(partyId) {
    const party = db.parties.find(p => p.id === partyId);
    if (!party) return 'Party not found.';
    const comp = db.companies.find(c => c.id === party.companyId) || getActiveCompany();
    const bills = getPartyPendingBills(party.companyId, party.id, null)
      .filter(b => b.pending > 0.004)
      .sort((a, b) => b.daysPending - a.daysPending);
    const balance = computePartyBalance(party);

    const L = [];
    L.push('*' + comp.name + '*');

    if (!bills.length) {
      L.push('Account Statement — ' + prettyDate(TODAY));
      L.push('');
      L.push('Dear ' + party.name + ',');
      L.push('');
      if (Math.abs(balance) < 0.005) {
        L.push('Your account with us is fully settled. There is nothing outstanding.');
      } else if (balance > 0) {
        L.push('Your account shows an outstanding balance of *' + fmtMoneyPlain(balance) + '* (on account).');
        L.push('No specific bill is pending against it.');
      } else {
        L.push('We are carrying an advance / credit of *' + fmtMoneyPlain(Math.abs(balance)) + '* in your favour.');
      }
      waSignOff(comp).forEach(x => L.push(x));
      return L.join('\n');
    }

    const receivable = bills.filter(b => b.type === 'Sales');
    const payable = bills.filter(b => b.type === 'Purchase');
    const weOwe = payable.length > 0 && receivable.length === 0;

    L.push(weOwe ? 'Payment Advice — ' + prettyDate(TODAY)
                 : 'Payment Reminder — ' + prettyDate(TODAY));
    L.push('');
    L.push('Dear ' + party.name + ',');
    L.push('');
    L.push(weOwe
      ? 'The following bills are pending at our end:'
      : 'As per our records the following ' + (bills.length === 1 ? 'bill is' : bills.length + ' bills are') + ' pending:');
    L.push('');

    let total = 0;
    bills.forEach((b, i) => {
      total += b.pending;
      L.push((i + 1) + '. ' + b.vno + '  |  ' + prettyDate(b.date) + '  |  ' + ageText(b.daysPending) + ' old');
      if (b.settled > 0.004) {
        L.push('    Bill ' + fmtMoneyPlain(b.amount) + '  |  Received ' + fmtMoneyPlain(b.settled) + '  |  Due *' + fmtMoneyPlain(b.pending) + '*');
      } else {
        L.push('    Bill ' + fmtMoneyPlain(b.amount) + '  |  Due *' + fmtMoneyPlain(b.pending) + '*');
      }
    });

    L.push('');
    L.push('*Total Outstanding: ' + fmtMoneyPlain(total) + '*');

    const old = bills.filter(b => b.daysPending > 30);
    if (old.length) {
      L.push('(' + old.length + ' bill' + (old.length === 1 ? '' : 's') + ' over 30 days: ' +
             fmtMoneyPlain(old.reduce((s, b) => s + b.pending, 0)) + ')');
    }

    L.push('');
    L.push(weOwe
      ? 'We will release the payment shortly. Please share your bank details if they have changed.'
      : 'Kindly arrange payment at your earliest convenience. If you have already paid, please ignore this message and share the payment details so we can update our books.');
    waSignOff(comp).forEach(x => L.push(x));
    return L.join('\n');
  }

  function buildCompanyMessage() {
    const comp = getActiveCompany();
    const all = getCompanyOutstanding(comp.id);
    const bills = waState.overdueOnly ? all.filter(b => b.daysPending > 30) : all;
    const receivable = bills.filter(b => b.type === 'Sales');
    const payable = bills.filter(b => b.type === 'Purchase');
    const sum = list => list.reduce((s, b) => s + b.pending, 0);

    const L = [];
    L.push('*' + comp.name + '*');
    L.push('Pending Payments Summary — ' + prettyDate(TODAY));
    if (waState.overdueOnly) L.push('(only bills over 30 days)');
    L.push('');

    if (!bills.length) {
      L.push(waState.overdueOnly
        ? 'No bill is pending beyond 30 days.'
        : 'Nothing is outstanding. All bills are settled.');
    } else {
      const byParty = list => {
        const map = {};
        list.forEach(b => {
          const k = b.party.id;
          if (!map[k]) map[k] = { name: b.party.name, phone: b.party.phone, count: 0, total: 0, oldest: 0 };
          map[k].count += 1;
          map[k].total += b.pending;
          map[k].oldest = Math.max(map[k].oldest, b.daysPending);
        });
        return Object.values(map).sort((a, b) => b.total - a.total);
      };

      if (receivable.length) {
        L.push('*TO COLLECT* — ' + receivable.length + ' bill' + (receivable.length === 1 ? '' : 's') +
               ', ' + fmtMoneyPlain(sum(receivable)));
        byParty(receivable).forEach(p => {
          L.push('  • ' + p.name + ' — ' + p.count + ' bill' + (p.count === 1 ? '' : 's') +
                 ' — ' + fmtMoneyPlain(p.total) + ' (oldest ' + ageText(p.oldest) + ')');
        });
        L.push('');
      }
      if (payable.length) {
        L.push('*TO PAY* — ' + payable.length + ' bill' + (payable.length === 1 ? '' : 's') +
               ', ' + fmtMoneyPlain(sum(payable)));
        byParty(payable).forEach(p => {
          L.push('  • ' + p.name + ' — ' + p.count + ' bill' + (p.count === 1 ? '' : 's') +
                 ' — ' + fmtMoneyPlain(p.total) + ' (oldest ' + ageText(p.oldest) + ')');
        });
        L.push('');
      }

      const over30 = all.filter(b => b.daysPending > 30);
      const over60 = all.filter(b => b.daysPending > 60);
      L.push('Over 30 days: ' + fmtMoneyPlain(sum(over30)) + '  |  Over 60 days: ' + fmtMoneyPlain(sum(over60)));
    }

    if (waState.includeBalances) {
      const bal = computeCompanyBalances(comp);
      L.push('');
      L.push('_Internal:_ Cash ' + fmtMoneyPlain(bal.cash) + '  |  Bank ' + fmtMoneyPlain(bal.bank) +
             '  |  Total ' + fmtMoneyPlain(bal.totalLiquidity));
    }

    waSignOff(comp).forEach(x => L.push(x));
    return L.join('\n');
  }

  function openWhatsAppModal(kind, partyId) {
    waState.kind = kind || 'company';
    waState.partyId = partyId || null;

    const party = waState.kind === 'party' ? db.parties.find(p => p.id === waState.partyId) : null;
    document.getElementById('waModalTitle').textContent = party
      ? 'WhatsApp Message — ' + party.name
      : 'WhatsApp Pending Summary';

    const body = document.getElementById('waModalBody');
    const comp = getActiveCompany();
    const stats = waState.kind === 'party' && party
      ? (() => {
          const bills = getPartyPendingBills(party.companyId, party.id, null).filter(b => b.pending > 0.004);
          return { count: bills.length, total: bills.reduce((s, b) => s + b.pending, 0),
                   over: bills.filter(b => b.daysPending > 30).length };
        })()
      : (() => {
          const bills = getCompanyOutstanding(comp.id);
          return { count: bills.length, total: bills.reduce((s, b) => s + b.pending, 0),
                   over: bills.filter(b => b.daysPending > 30).length };
        })();

    body.innerHTML = `
      <p class="wa-hint">
        Copy this text, open WhatsApp yourself and paste it into the chat. Nothing is sent automatically.
        You can edit the message below before copying.
      </p>
      <div class="wa-stat-row">
        <span>Bills pending: <strong>${stats.count}</strong></span>
        <span>Total due: <strong class="text-red">${fmtINR(stats.total)}</strong></span>
        <span>Over 30 days: <strong class="${stats.over ? 'text-red' : 'text-green'}">${stats.over}</strong></span>
        ${party && party.phone ? `<span>Phone: <strong>${escHtml(party.phone)}</strong></span>` : ''}
      </div>
      ${waState.kind === 'company' ? `
        <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;font-size:12.5px;">
          <label style="display:flex;align-items:center;gap:6px;margin:0;font-weight:600;">
            <input type="checkbox" id="waOverdueOnly" style="width:auto;" ${waState.overdueOnly ? 'checked' : ''}>
            Only bills over 30 days
          </label>
          <label style="display:flex;align-items:center;gap:6px;margin:0;font-weight:600;">
            <input type="checkbox" id="waIncludeBalances" style="width:auto;" ${waState.includeBalances ? 'checked' : ''}>
            Include cash &amp; bank balances (internal only)
          </label>
        </div>
      ` : ''}
      <textarea class="wa-preview" id="waText" spellcheck="false"></textarea>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
        ${waState.kind === 'party' ? '<button class="btn" id="waSwitchSummary">Whole-Company Summary</button>' : ''}
        <button class="btn" id="waRebuild">Reset Text</button>
        ${party && waPhone(party.phone) ? `<button class="btn btn-wa" id="waOpenChat">Open WhatsApp Chat</button>` : ''}
        <button class="btn btn-primary" id="waCopy">Copy Message</button>
      </div>
      ${party && !waPhone(party.phone) ? '<div style="margin-top:8px;font-size:11.5px;color:var(--text-muted);">Add a phone number to this party to get a one-click chat link.</div>' : ''}
    `;

    const area = document.getElementById('waText');
    const rebuild = () => {
      area.value = waState.kind === 'party' ? buildPartyMessage(waState.partyId) : buildCompanyMessage();
    };
    rebuild();

    const overdueBox = document.getElementById('waOverdueOnly');
    if (overdueBox) overdueBox.addEventListener('change', e => { waState.overdueOnly = e.target.checked; rebuild(); });
    const balBox = document.getElementById('waIncludeBalances');
    if (balBox) balBox.addEventListener('change', e => { waState.includeBalances = e.target.checked; rebuild(); });

    document.getElementById('waRebuild').addEventListener('click', rebuild);
    const switchBtn = document.getElementById('waSwitchSummary');
    if (switchBtn) switchBtn.addEventListener('click', () => openWhatsAppModal('company'));

    document.getElementById('waCopy').addEventListener('click', async () => {
      const ok = await copyText(area.value);
      if (ok) {
        showToast('Message copied — paste it into WhatsApp.');
      } else {
        area.select();
        showToast('Press Ctrl+C to copy the selected text.');
      }
    });

    const openChat = document.getElementById('waOpenChat');
    if (openChat && party) {
      openChat.addEventListener('click', async () => {
        await copyText(area.value);
        window.open('https://wa.me/' + waPhone(party.phone), '_blank');
        showToast('Message copied. Paste it into the chat that opens.');
      });
    }

    openModal('whatsappModal');
  }
