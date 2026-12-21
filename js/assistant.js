/* ==========================================================================
   MilkMate — Rule-Based Assistant Chat Widget (js/assistant.js)
   PART 5: No external API. Keyword & intent matching reading live arrays.
   Includes quick-reply chips and friendly fallback help.
   ========================================================================== */

(function (global) {
  'use strict';

  var Data = global.MilkMate.Data;
  var Billing = global.MilkMate.Billing;
  var Auth = global.MilkMate.Auth;

  function buildAssistantUI() {
    var session = Auth.getSession();
    if (!session) return;

    var isAdmin = session.role === 'admin';

    // Floating Action Button
    var fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'assistant-fab no-print';
    fab.setAttribute('aria-expanded', 'false');
    fab.setAttribute('aria-label', 'Open MilkMate Assistant');
    fab.appendChild(Data.createDairySvg('cow', 22, 18));
    var fabTxt = document.createElement('span');
    fabTxt.textContent = 'Ask MilkMate';
    fab.appendChild(fabTxt);

    // Chat Drawer
    var drawer = document.createElement('aside');
    drawer.className = 'assistant-drawer no-print';
    drawer.setAttribute('aria-label', 'MilkMate Assistant');

    var head = document.createElement('div');
    head.className = 'assistant-head';
    var title = document.createElement('strong');
    title.textContent = isAdmin ? 'Padma’s Route Assistant' : 'MilkMate Booklet Helper';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close';
    closeBtn.style.cssText = 'min-width:44px;min-height:44px;color:var(--ink);';
    closeBtn.setAttribute('aria-label', 'Close assistant');
    closeBtn.textContent = '✕';
    head.appendChild(title);
    head.appendChild(closeBtn);

    var msgBox = document.createElement('div');
    msgBox.className = 'assistant-messages';

    var chipsWrap = document.createElement('div');
    chipsWrap.className = 'assistant-chips';

    var form = document.createElement('form');
    form.className = 'assistant-form';
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'input';
    input.placeholder = isAdmin ? 'Ask about dues, milk today…' : 'Ask about bill, holiday, date…';
    input.setAttribute('aria-label', 'Ask MilkMate a question');
    var sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'btn btn-primary btn-sm';
    sendBtn.textContent = 'Ask';
    form.appendChild(input);
    form.appendChild(sendBtn);

    drawer.appendChild(head);
    drawer.appendChild(msgBox);
    drawer.appendChild(chipsWrap);
    drawer.appendChild(form);

    document.body.appendChild(fab);
    document.body.appendChild(drawer);

    function addMsg(role, text) {
      var div = document.createElement('div');
      div.className = 'chat-msg ' + role;
      div.textContent = text;
      msgBox.appendChild(div);
      msgBox.scrollTop = msgBox.scrollHeight;
    }

    function answerCustomer(qRaw) {
      var q = qRaw.toLowerCase().trim();
      var data = Data.loadData();
      var cust = data.customers.find(function (c) { return c.id === session.userId; });
      if (!cust) return 'Please sign in again to inspect your account.';

      var ledger = Billing.getCustomerLedger(data, cust.id);
      var currMonth = Data.getMonthKey(Data.getTodayISO());
      var currSum = ledger.monthSummaries[currMonth];

      if (q.indexOf('bill') !== -1 || q.indexOf('due') !== -1 || q.indexOf('how much') !== -1 || q.indexOf('so far') !== -1) {
        return (
          Data.formatMonthLabel(currMonth) +
          ' running bill: ' +
          Billing.formatINR(currSum.totalAmount) +
          ' (' +
          currSum.totalLitres +
          ' L across ' +
          currSum.breakdown.deliveredDays +
          ' delivered days).\nNet balance due across all months: ' +
          Billing.formatINR(ledger.netBalanceDue) +
          (ledger.advanceCredit > 0 ? '\nAdvance credit: ' + Billing.formatINR(ledger.advanceCredit) : '')
        );
      }

      if (q.indexOf('pause') !== -1 || q.indexOf('holiday') !== -1 || q.indexOf('stop') !== -1) {
        if (global.MilkMate.CustomerUI) {
          global.MilkMate.CustomerUI.switchTab('holiday');
          var fromEl = document.getElementById('hol-from-date');
          if (fromEl) fromEl.focus();
        }
        return (
          'Opened your Holiday Pause form! Select From Date & To Date (earliest: ' +
          Data.formatShortDate(Data.getCutoffInfo().earliestDate) +
          '). Holiday days are never billed.'
        );
      }

      if (q.indexOf('quantity') !== -1 || q.indexOf('tomorrow') !== -1 || q.indexOf('litres') !== -1 || q.indexOf('change') !== -1) {
        if (global.MilkMate.CustomerUI) {
          global.MilkMate.CustomerUI.switchTab('quantity');
          var qFrom = document.getElementById('qty-from-date');
          if (qFrom) qFrom.focus();
        }
        return (
          'Opened Change Quantity! Your default is ' +
          cust.defaultQty +
          ' L. Pick 0.5 L steps and save before 9:00 PM for tomorrow (' +
          Data.formatShortDate(Data.getCutoffInfo().earliestDate) +
          ').'
        );
      }

      if (q.indexOf('last pay') !== -1 || q.indexOf('paid') !== -1 || q.indexOf('payment') !== -1 || q.indexOf('receipt') !== -1) {
        if (!ledger.payments.length) {
          return 'No payments recorded yet on your account. You can pay via UPI or Cash in Bills & Pay.';
        }
        var last = ledger.payments[0];
        return (
          'Your last payment was ' +
          Billing.formatINR(last.amount) +
          ' via ' +
          last.method +
          ' on ' +
          Data.formatShortDate(last.date || String(last.paidAt).slice(0, 10)) +
          ' (Receipt: ' +
          (last.receiptNo || last.id) +
          ').'
        );
      }

      if (q.indexOf('charged') !== -1 || q.indexOf('why') !== -1 || /\d{4}-\d{2}-\d{2}/.test(q)) {
        var dateMatch = q.match(/\d{4}-\d{2}-\d{2}/);
        var targetDate = dateMatch ? dateMatch[0] : Data.addDaysISO(Data.getTodayISO(), -1);
        var rec = Data.findDelivery(data, cust.id, targetDate);
        if (!rec) {
          return 'No delivery record found for ' + Data.formatShortDate(targetDate) + '. Try YYYY-MM-DD format (e.g. ' + Data.getTodayISO() + ').';
        }
        var amt = rec.status === 'delivered' ? Billing.roundMoney(rec.litres * rec.rate) : 0;
        return (
          Data.formatShortDate(targetDate) +
          ': Status is ' +
          rec.status.toUpperCase() +
          ', ' +
          rec.litres +
          ' L × ₹' +
          rec.rate +
          '/L = ' +
          Billing.formatINR(amt) +
          (rec.note ? '\nNote: ' + rec.note : '') +
          '\nIf something looks wrong, tap Tally Card → ' +
          Data.formatShortDate(targetDate) +
          ' to flag it.'
        );
      }

      return (
        'I can help you with:\n' +
        '• "What is my bill so far?"\n' +
        '• "Pause my milk" (opens Holiday form)\n' +
        '• "Change tomorrow\'s quantity" (opens Quantity form)\n' +
        '• "When did I last pay?"\n' +
        '• "Why was I charged for YYYY-MM-DD?"'
      );
    }

    function answerAdmin(qRaw) {
      var q = qRaw.toLowerCase().trim();
      var data = Data.loadData();
      var today = Data.getTodayISO();
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);

      if (q.indexOf('not paid') !== -1 || q.indexOf('unpaid') !== -1 || q.indexOf('overdue') !== -1) {
        var unpaid = [];
        data.customers.forEach(function (c) {
          var l = Billing.getCustomerLedger(data, c.id, deliveryIndex);
          if (l.netBalanceDue > 0) {
            unpaid.push({ name: c.name, due: l.netBalanceDue, late: l.maxDaysOverdue });
          }
        });
        if (!unpaid.length) return 'Every customer has ₹0 balance due!';
        unpaid.sort(function (a, b) { return b.late - a.late || b.due - a.due; });
        return (
          unpaid.length +
          ' customers have pending dues:\n' +
          unpaid
            .slice(0, 6)
            .map(function (u) {
              return '• ' + u.name + ': ' + Billing.formatINR(u.due) + (u.late > 0 ? ' (' + u.late + 'd overdue)' : '');
            })
            .join('\n')
        );
      }

      if (q.indexOf('how much milk') !== -1 || q.indexOf('today') !== -1 || q.indexOf('load') !== -1) {
        var total = 0;
        var delivered = 0;
        var pendingCnt = 0;
        data.customers.forEach(function (c) {
          if (!c.active) return;
          var rec = deliveryIndex[Data.deliveryKey(c.id, today)];
          var planned = Data.evaluateCustomerScheduleForDate(data, c, today);
          var st = rec ? rec.status : planned.status;
          var l = rec ? Number(rec.litres) : Number(planned.litres);
          if (st === 'delivered') {
            delivered += l;
            total += l;
          } else if (st === 'pending') {
            pendingCnt += 1;
            total += l;
          }
        });
        return (
          'Today’s vehicle load: ' +
          Billing.roundMoney(total) +
          ' L total.\nDelivered so far: ' +
          Billing.roundMoney(delivered) +
          ' L • Remaining pending stops: ' +
          pendingCnt +
          '.'
        );
      }

      if (q.indexOf('holiday') !== -1 || q.indexOf('paused') !== -1) {
        var onHol = [];
        data.customers.forEach(function (c) {
          if (!c.active) return;
          var rec = deliveryIndex[Data.deliveryKey(c.id, today)];
          var planned = Data.evaluateCustomerScheduleForDate(data, c, today);
          if ((rec ? rec.status : planned.status) === 'holiday') {
            onHol.push(c.name);
          }
        });
        return onHol.length
          ? onHol.length + ' homes on holiday today:\n• ' + onHol.join('\n• ')
          : 'No customers are on holiday today.';
      }

      if (q.indexOf('biggest') !== -1 || q.indexOf('dues') !== -1 || q.indexOf('top') !== -1) {
        var dues = data.customers
          .map(function (c) {
            var l = Billing.getCustomerLedger(data, c.id, deliveryIndex);
            return { name: c.name, due: l.netBalanceDue, late: l.maxDaysOverdue };
          })
          .filter(function (x) { return x.due > 0; })
          .sort(function (a, b) { return b.due - a.due; });
        if (!dues.length) return 'No pending dues right now.';
        return (
          'Top 5 dues right now:\n' +
          dues
            .slice(0, 5)
            .map(function (d, i) {
              return i + 1 + '. ' + d.name + ' — ' + Billing.formatINR(d.due) + (d.late > 0 ? ' (' + d.late + 'd late)' : '');
            })
            .join('\n')
        );
      }

      return (
        'I can answer from your live 50-home ledger:\n' +
        '• "Who has not paid?"\n' +
        '• "How much milk today?"\n' +
        '• "Who is on holiday?"\n' +
        '• "Biggest dues"'
      );
    }

    function handleQuery(text) {
      var trimmed = String(text || '').trim();
      if (!trimmed) return;
      addMsg('user', trimmed);
      var reply = isAdmin ? answerAdmin(trimmed) : answerCustomer(trimmed);
      addMsg('bot', reply);
    }

    var customerChips = [
      'What is my bill so far?',
      'Pause my milk',
      "Change tomorrow's quantity",
      'When did I last pay?',
      'Why was I charged for ' + Data.addDaysISO(Data.getTodayISO(), -1) + '?'
    ];

    var adminChips = [
      'Who has not paid?',
      'How much milk today?',
      'Who is on holiday?',
      'Biggest dues'
    ];

    (isAdmin ? adminChips : customerChips).forEach(function (label) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chat-chip';
      chip.textContent = label;
      chip.addEventListener('click', function () {
        handleQuery(label);
      });
      chipsWrap.appendChild(chip);
    });

    addMsg(
      'bot',
      isAdmin
        ? 'Namaste Padma! Tap any question below to check dues, today’s milk load, or holidays.'
        : 'Namaste! Tap a quick chip below or ask about your bill, holidays, or a specific date.'
    );

    function toggleDrawer(openState) {
      var next = typeof openState === 'boolean' ? openState : !drawer.classList.contains('open');
      drawer.classList.toggle('open', next);
      fab.setAttribute('aria-expanded', next ? 'true' : 'false');
      if (next) input.focus();
    }

    fab.addEventListener('click', function () { toggleDrawer(); });
    closeBtn.addEventListener('click', function () { toggleDrawer(false); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var val = input.value;
      input.value = '';
      handleQuery(val);
    });
  }

  document.addEventListener('DOMContentLoaded', buildAssistantUI);
})(window);
