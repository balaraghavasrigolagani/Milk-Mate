/* ==========================================================================
   MilkMate — Billing, Weekly Lock, Passbook & UPI Engine (js/billing.js)
   PART 6 CLEANUP: CSV export and duplicate donut-chart stats removed.
   PART 7: Weekly Statement & Bill Lock math.
   PART 8: Multi-mode payments, receipt numbers, bank-style passbook, UPI QR.
   ========================================================================== */

(function (global) {
  'use strict';

  var Data = global.MilkMate.Data;

  function roundMoney(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function formatINR(amount) {
    var val = roundMoney(amount);
    var hasDecimals = Math.abs(val % 1) > 0.001;
    return (
      '₹' +
      val.toLocaleString('en-IN', {
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2
      })
    );
  }

  function getCustomerMonthBreakdown(data, customerId, monthKey, optionalDeliveryIndex) {
    var customer = data.customers.find(function (c) { return c.id === customerId; });
    if (!customer) return null;

    var deliveryIndex = optionalDeliveryIndex || Data.buildDeliveryIndex(data.deliveries);
    var today = Data.getTodayISO();
    var dates = Data.getMonthDates(monthKey);
    var days = [];
    var totalLitres = 0;
    var totalAmount = 0;
    var deliveredDays = 0;
    var skippedDays = 0;
    var holidayDays = 0;
    var pendingDays = 0;

    dates.forEach(function (dateISO) {
      var rec = deliveryIndex[Data.deliveryKey(customerId, dateISO)];
      var status, litres, rate, note, updatedBy;
      if (rec) {
        status = rec.status;
        litres = Number(rec.litres);
        rate = Number(rec.rate);
        note = rec.note || '';
        updatedBy = rec.updatedBy || 'system';
      } else if (dateISO >= today) {
        var planned = Data.evaluateCustomerScheduleForDate(data, customer, dateISO);
        status = planned.status === 'holiday' ? 'holiday' : 'scheduled';
        litres = planned.litres;
        rate = planned.rate;
        note = planned.note;
        updatedBy = 'system';
      } else {
        status = 'skipped';
        litres = 0;
        rate = Number(customer.rate);
        note = '';
        updatedBy = 'system';
      }

      var displayStatus = status;
      if (dateISO > today && status === 'pending') displayStatus = 'scheduled';

      var billable = status === 'delivered';
      var amount = billable ? roundMoney(litres * rate) : 0;

      if (status === 'delivered') {
        deliveredDays += 1;
        totalLitres = roundMoney(totalLitres + litres);
        totalAmount = roundMoney(totalAmount + amount);
      } else if (status === 'skipped') {
        skippedDays += 1;
      } else if (status === 'holiday') {
        holidayDays += 1;
      } else if (dateISO <= today && status === 'pending') {
        pendingDays += 1;
      }

      days.push({
        date: dateISO,
        dayNum: Number(dateISO.slice(8, 10)),
        status: displayStatus,
        rawStatus: status,
        litres: litres,
        rate: rate,
        amount: amount,
        billable: billable,
        note: note,
        updatedBy: updatedBy,
        isFuture: dateISO > today,
        isToday: dateISO === today
      });
    });

    return {
      customerId: customerId,
      customer: customer,
      month: monthKey,
      days: days,
      totalLitres: totalLitres,
      totalAmount: totalAmount,
      deliveredDays: deliveredDays,
      skippedDays: skippedDays,
      holidayDays: holidayDays,
      pendingDays: pendingDays
    };
  }

  // ------------------------------------------------------------------------
  // PART 7: Weekly Statement & Lock Summaries
  // ------------------------------------------------------------------------
  function getCustomerWeekSummary(data, customerId, weekMeta, optionalDeliveryIndex) {
    var deliveryIndex = optionalDeliveryIndex || Data.buildDeliveryIndex(data.deliveries);
    var breakdown = getCustomerMonthBreakdown(data, customerId, weekMeta.month, deliveryIndex);
    var days = breakdown.days.filter(function (d) {
      return d.date >= weekMeta.fromDate && d.date <= weekMeta.toDate;
    });

    var deliveredDays = 0;
    var holidayDays = 0;
    var skippedDays = 0;
    var totalLitres = 0;
    var totalAmount = 0;
    days.forEach(function (d) {
      if (d.rawStatus === 'delivered') {
        deliveredDays += 1;
        totalLitres = roundMoney(totalLitres + d.litres);
        totalAmount = roundMoney(totalAmount + d.amount);
      } else if (d.rawStatus === 'holiday') {
        holidayDays += 1;
      } else if (d.rawStatus === 'skipped') {
        skippedDays += 1;
      }
    });

    var changesCount = (data.scheduleRules || []).filter(function (r) {
      return (
        r.customerId === customerId &&
        r.status === 'active' &&
        r.fromDate <= weekMeta.toDate &&
        (!r.toDate || r.toDate >= weekMeta.fromDate)
      );
    }).length;

    var id = Data.weekKey(customerId, weekMeta.month, weekMeta.weekIndex);
    var stored = (data.weeklyStatements || []).find(function (w) { return w.id === id; });

    return {
      id: id,
      weekIndex: weekMeta.weekIndex,
      month: weekMeta.month,
      fromDate: weekMeta.fromDate,
      toDate: weekMeta.toDate,
      days: days,
      deliveredDays: deliveredDays,
      holidayDays: holidayDays,
      skippedDays: skippedDays,
      changesCount: changesCount,
      totalLitres: totalLitres,
      totalAmount: totalAmount,
      status: stored ? stored.status : 'pending',
      locked: Boolean(stored && stored.locked),
      needsReapproval: Boolean(stored && stored.needsReapproval),
      confirmedAt: stored ? stored.confirmedAt : null
    };
  }

  function getCustomerMonthWeeklySummaries(data, customerId, monthKey, optionalDeliveryIndex) {
    var weeks = Data.getWeeksInMonth(monthKey);
    var deliveryIndex = optionalDeliveryIndex || Data.buildDeliveryIndex(data.deliveries);
    return weeks.map(function (w) {
      return getCustomerWeekSummary(data, customerId, w, deliveryIndex);
    });
  }

  function getCustomerMonthWeeklyLockStatus(data, customerId, monthKey, optionalDeliveryIndex) {
    var today = Data.getTodayISO();
    var allWeeks = getCustomerMonthWeeklySummaries(data, customerId, monthKey, optionalDeliveryIndex);
    var relevant = allWeeks.filter(function (w) { return w.fromDate <= today; });
    if (!relevant.length) relevant = allWeeks.slice(0, 1);

    var confirmedCount = relevant.filter(function (w) { return w.status === 'confirmed'; }).length;
    var hasDisputed = relevant.some(function (w) { return w.status === 'disputed'; });
    var needsReapproval = relevant.some(function (w) { return w.needsReapproval; });

    var badgeStatus = hasDisputed
      ? 'Disputed'
      : confirmedCount === relevant.length && relevant.length > 0
      ? 'Confirmed'
      : 'Pending';

    return {
      weeks: allWeeks,
      relevantCount: relevant.length,
      confirmedCount: confirmedCount,
      hasDisputed: hasDisputed,
      needsReapproval: needsReapproval,
      badgeStatus: badgeStatus
    };
  }

  function getUnconfirmedWeeklyCustomers(data, monthKey) {
    var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
    var list = [];
    data.customers.forEach(function (c) {
      if (!c.active) return;
      var lock = getCustomerMonthWeeklyLockStatus(data, c.id, monthKey, deliveryIndex);
      if (lock.badgeStatus !== 'Confirmed') {
        list.push({
          customer: c,
          lock: lock
        });
      }
    });
    return list;
  }

  // ------------------------------------------------------------------------
  // Multi-Month Ledger & Status Chips (Paid / Partial / Due / Overdue)
  // ------------------------------------------------------------------------
  function getCustomerLedger(data, customerId, optionalDeliveryIndex) {
    var today = Data.getTodayISO();
    var currentMonth = Data.getMonthKey(today);
    var deliveryIndex = optionalDeliveryIndex || Data.buildDeliveryIndex(data.deliveries);

    var monthSet = {};
    monthSet[currentMonth] = true;
    monthSet[Data.shiftMonthKey(currentMonth, -1)] = true;
    (data.bills || []).forEach(function (b) {
      if (b && b.customerId === customerId) monthSet[b.month] = true;
    });

    var months = Object.keys(monthSet).sort();

    var custPayments = (data.payments || [])
      .filter(function (p) { return p.customerId === customerId; })
      .sort(function (a, b) {
        return String(b.date || b.paidAt).localeCompare(String(a.date || a.paidAt));
      });

    var totalPaidAllTime = custPayments.reduce(function (sum, p) {
      return roundMoney(sum + Number(p.amount));
    }, 0);

    var remainingCredit = totalPaidAllTime;
    var monthSummaries = {};
    var totalBilledClosed = 0;
    var totalOverdueAmount = 0;
    var maxDaysOverdue = 0;
    var nextDueDate = Data.shiftMonthKey(currentMonth, 1) + '-05';

    months.forEach(function (mKey) {
      var breakdown = getCustomerMonthBreakdown(data, customerId, mKey, deliveryIndex);
      var storedBill = Data.findBill(data, customerId, mKey);
      var isGenerated = Boolean(storedBill);
      var dueDate = storedBill ? storedBill.dueDate : Data.shiftMonthKey(mKey, 1) + '-05';
      var lockInfo = getCustomerMonthWeeklyLockStatus(data, customerId, mKey, deliveryIndex);

      var billedAmount = breakdown.totalAmount;
      var paidAllocated = 0;
      if (isGenerated || mKey === currentMonth) {
        paidAllocated = roundMoney(Math.min(billedAmount, remainingCredit));
        remainingCredit = roundMoney(remainingCredit - paidAllocated);
      }

      var balanceDue = roundMoney(Math.max(0, billedAmount - paidAllocated));
      var daysOverdue = 0;
      var statusLabel = 'Due';

      if (!isGenerated && mKey < currentMonth) {
        statusLabel = 'Paid';
        balanceDue = 0;
      } else if (billedAmount === 0 && balanceDue === 0) {
        statusLabel = 'Paid';
      } else if (balanceDue === 0) {
        statusLabel = 'Paid';
      } else if (isGenerated && today > dueDate) {
        daysOverdue = Data.diffDaysISO(today, dueDate);
        statusLabel = 'Overdue';
        totalOverdueAmount = roundMoney(totalOverdueAmount + balanceDue);
        if (daysOverdue > maxDaysOverdue) maxDaysOverdue = daysOverdue;
      } else {
        statusLabel = paidAllocated > 0 ? 'Partial' : 'Due';
      }

      if (balanceDue > 0 && dueDate < nextDueDate) {
        nextDueDate = dueDate;
      }

      if (isGenerated || mKey < currentMonth) {
        totalBilledClosed = roundMoney(totalBilledClosed + billedAmount);
      }

      var paidPct =
        billedAmount > 0 ? Math.min(100, Math.round((paidAllocated / billedAmount) * 100)) : 100;

      monthSummaries[mKey] = {
        month: mKey,
        isGenerated: isGenerated,
        dueDate: dueDate,
        breakdown: breakdown,
        lockInfo: lockInfo,
        totalLitres: breakdown.totalLitres,
        totalAmount: billedAmount,
        paidAmount: paidAllocated,
        balanceDue: balanceDue,
        paidPct: paidPct,
        daysOverdue: daysOverdue,
        status: statusLabel
      };
    });

    var totalAllMonths = months.reduce(function (sum, mKey) {
      var s = monthSummaries[mKey];
      return s.isGenerated || mKey === currentMonth ? roundMoney(sum + s.totalAmount) : sum;
    }, 0);

    var netBalanceDue = roundMoney(Math.max(0, totalAllMonths - totalPaidAllTime));
    var advanceCredit = roundMoney(remainingCredit);

    return {
      customerId: customerId,
      months: months,
      monthSummaries: monthSummaries,
      payments: custPayments,
      totalBilledAll: totalAllMonths,
      totalPaidAllTime: totalPaidAllTime,
      totalBilledClosed: totalBilledClosed,
      totalOverdueAmount: totalOverdueAmount,
      maxDaysOverdue: maxDaysOverdue,
      netBalanceDue: netBalanceDue,
      advanceCredit: advanceCredit,
      nextDueDate: nextDueDate
    };
  }

  // ------------------------------------------------------------------------
  // PART 8: Bank-Style Passbook (Date | Description | Debit | Credit | Balance)
  // ------------------------------------------------------------------------
  function getCustomerPassbook(data, customerId, optionalDeliveryIndex) {
    var ledger = getCustomerLedger(data, customerId, optionalDeliveryIndex);
    var entries = [];
    var currentMonth = Data.getMonthKey(Data.getTodayISO());

    // 1. Add Debit (Bill) entries for generated bills + current running month
    ledger.months.forEach(function (mKey) {
      var s = ledger.monthSummaries[mKey];
      if (!s || s.totalAmount <= 0) return;
      if (!s.isGenerated && mKey !== currentMonth) return;

      var entryDate =
        mKey === currentMonth
          ? Data.getTodayISO()
          : mKey + '-' + String(Data.getDaysInMonth(mKey));

      entries.push({
        date: entryDate,
        sortKey: entryDate + '_A',
        month: mKey,
        mode: 'Bill',
        description:
          Data.formatMonthLabel(mKey) +
          (mKey === currentMonth ? ' Running Bill' : ' Monthly Bill') +
          ' (' +
          s.totalLitres +
          ' L)',
        debit: s.totalAmount,
        credit: 0,
        receiptNo: '',
        payment: null
      });
    });

    // 2. Add Credit (Payment) entries
    ledger.payments.forEach(function (p) {
      var pDate = p.date || String(p.paidAt).slice(0, 10);
      entries.push({
        date: pDate,
        sortKey: pDate + '_B_' + (p.receiptNo || p.id),
        month: p.month || Data.getMonthKey(pDate),
        mode: p.method,
        description:
          (p.receiptNo ? p.receiptNo + ' • ' : '') +
          p.method +
          (p.referenceNo ? ' (Ref: ' + p.referenceNo + ')' : '') +
          (p.note ? ' — ' + p.note : ''),
        debit: 0,
        credit: Number(p.amount),
        receiptNo: p.receiptNo || '',
        payment: p
      });
    });

    // Sort chronologically ascending to compute exact running balance
    entries.sort(function (a, b) {
      return a.sortKey.localeCompare(b.sortKey);
    });

    var running = 0;
    entries.forEach(function (row) {
      running = roundMoney(running + row.debit - row.credit);
      row.runningBalance = running;
    });

    // Return newest-first for easy reading while keeping exact running balances
    return {
      ledger: ledger,
      rows: entries.slice().reverse()
    };
  }

  function generateBillsForMonth(monthKey) {
    var data = Data.loadData();
    var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
    var dueDate = Data.shiftMonthKey(monthKey, 1) + '-05';
    var count = 0;

    data.customers.forEach(function (cust) {
      var breakdown = getCustomerMonthBreakdown(data, cust.id, monthKey, deliveryIndex);
      if (!cust.active && breakdown.totalAmount === 0) return;

      var existing = Data.findBill(data, cust.id, monthKey);
      if (existing) {
        existing.totalLitres = breakdown.totalLitres;
        existing.totalAmount = breakdown.totalAmount;
        existing.generatedAt = new Date().toISOString();
        existing.dueDate = dueDate;
      } else {
        data.bills.push({
          id: Data.billKey(cust.id, monthKey),
          customerId: cust.id,
          month: monthKey,
          totalLitres: breakdown.totalLitres,
          totalAmount: breakdown.totalAmount,
          generatedAt: new Date().toISOString(),
          dueDate: dueDate,
          status: 'generated'
        });
      }
      count += 1;
    });

    Data.saveData(data);
    return { ok: true, count: count, month: monthKey };
  }

  function recordPayment(params) {
    var data = Data.loadData();
    var amount = roundMoney(params.amount);
    var mode = Data.PAYMENT_MODES.indexOf(params.method) !== -1 ? params.method : 'Cash';
    var refNo = String(params.referenceNo || '').trim();
    var payDate = params.date || Data.getTodayISO();

    if (!params.customerId) return { ok: false, error: 'Select a customer.' };
    if (isNaN(amount) || amount <= 0) return { ok: false, error: 'Amount must be greater than 0.' };
    if (!payDate) return { ok: false, error: 'Select a payment date.' };

    if ((mode === 'UPI' || mode === 'Bank Transfer') && !Data.REGEX.REF_NO.test(refNo)) {
      return {
        ok: false,
        error: 'Reference number is required for ' + mode + ' (8–22 letters/digits).'
      };
    }
    if (refNo && !Data.REGEX.REF_NO.test(refNo)) {
      return { ok: false, error: 'Reference number must be 8–22 alphanumeric characters.' };
    }

    var receiptNo = Data.nextReceiptNumber(data);
    var payment = {
      id: Data.makeId('pay'),
      receiptNo: receiptNo,
      customerId: params.customerId,
      month: params.month || Data.getMonthKey(payDate),
      amount: amount,
      method: mode,
      referenceNo: refNo,
      date: payDate,
      paidAt: new Date().toISOString(),
      note: (params.note || '').trim()
    };

    data.payments.unshift(payment);
    Data.saveData(data);
    return { ok: true, payment: payment };
  }

  function getTodayCollectedByMode(data) {
    var today = Data.getTodayISO();
    var byMode = {};
    Data.PAYMENT_MODES.forEach(function (m) {
      byMode[m] = 0;
    });
    var total = 0;

    (data.payments || []).forEach(function (p) {
      var d = p.date || String(p.paidAt).slice(0, 10);
      if (d === today) {
        var m = byMode[p.method] !== undefined ? p.method : 'Cash';
        byMode[m] = roundMoney(byMode[m] + Number(p.amount));
        total = roundMoney(total + Number(p.amount));
      }
    });

    return { today: today, total: total, byMode: byMode };
  }

  function getMonthlyDashboardStats(data, monthKey) {
    var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
    var totalLitres = 0;
    var totalBilled = 0;
    var totalCollected = 0;
    var totalPending = 0;
    var overdueCustomers = 0;

    data.customers.forEach(function (cust) {
      var ledger = getCustomerLedger(data, cust.id, deliveryIndex);
      var summary = ledger.monthSummaries[monthKey];
      totalLitres = roundMoney(totalLitres + summary.totalLitres);
      totalBilled = roundMoney(totalBilled + summary.totalAmount);
      totalCollected = roundMoney(totalCollected + summary.paidAmount);
      totalPending = roundMoney(totalPending + summary.balanceDue);
      if (ledger.maxDaysOverdue > 0) overdueCustomers += 1;
    });

    return {
      month: monthKey,
      totalLitres: totalLitres,
      totalBilled: totalBilled,
      totalCollected: totalCollected,
      totalPending: totalPending,
      overdueCustomers: overdueCustomers
    };
  }

  function getLast7DaysLitres(data) {
    var today = Data.getTodayISO();
    var days = [];
    var totals = Object.create(null);

    for (var i = 6; i >= 0; i--) {
      var d = Data.addDaysISO(today, -i);
      totals[d] = 0;
      days.push(d);
    }

    (data.deliveries || []).forEach(function (rec) {
      if (totals[rec.date] !== undefined && rec.status === 'delivered') {
        totals[rec.date] = roundMoney(totals[rec.date] + Number(rec.litres));
      }
    });

    return days.map(function (iso) {
      return {
        date: iso,
        label: Data.parseISODate(iso).toLocaleDateString('en-IN', { weekday: 'short' }),
        litres: totals[iso]
      };
    });
  }

  function getNeedsAttention(data) {
    var today = Data.getTodayISO();
    var tomorrow = Data.addDaysISO(today, 1);
    var currentMonth = Data.getMonthKey(today);
    var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);

    var overdueList = [];
    data.customers.forEach(function (c) {
      var l = getCustomerLedger(data, c.id, deliveryIndex);
      if (l.maxDaysOverdue > 0) {
        overdueList.push({
          customer: c,
          ledger: l,
          daysLate: l.maxDaysOverdue,
          amount: l.totalOverdueAmount
        });
      }
    });
    overdueList.sort(function (a, b) { return b.daysLate - a.daysLate; });

    var openDisputes = (data.disputes || []).filter(function (d) { return d.status === 'open'; });

    var tomorrowHolidays = [];
    (data.scheduleRules || []).forEach(function (r) {
      if (r.type !== 'holiday' || r.status !== 'active') return;
      if (r.fromDate === tomorrow || r.toDate === tomorrow) {
        var cust = data.customers.find(function (c) { return c.id === r.customerId; });
        if (cust) {
          tomorrowHolidays.push({
            customer: cust,
            rule: r,
            kind: r.fromDate === tomorrow ? 'Starts tomorrow' : 'Ends tomorrow'
          });
        }
      }
    });

    var unconfirmedWeeks = getUnconfirmedWeeklyCustomers(data, currentMonth);

    return {
      overdueList: overdueList,
      openDisputes: openDisputes,
      tomorrowHolidays: tomorrowHolidays,
      unconfirmedWeeks: unconfirmedWeeks
    };
  }

  // ------------------------------------------------------------------------
  // UPI Deep Link, Generated QR SVG, & WhatsApp Share Links
  // ------------------------------------------------------------------------
  function buildUpiDeepLink(upiId, dairyName, amount, note) {
    var pa = encodeURIComponent(upiId || 'padmadairy@upi');
    var pn = encodeURIComponent(dairyName || 'MilkMate');
    var am = encodeURIComponent(String(roundMoney(amount) || 0));
    var tn = encodeURIComponent(note || 'MilkMate Monthly Milk Bill');
    return 'upi://pay?pa=' + pa + '&pn=' + pn + '&am=' + am + '&cu=INR&tn=' + tn;
  }

  /**
   * Generates a crisp deterministic SVG QR-style matrix for the UPI payment widget.
   */
  function createUpiQrSvg(seedText, sizePx) {
    var NS = 'http://www.w3.org/2000/svg';
    var size = sizePx || 120;
    var cells = 21;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 21 21');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'UPI QR code placeholder');

    var bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', '21');
    bg.setAttribute('height', '21');
    bg.setAttribute('fill', '#FFFFFF');
    svg.appendChild(bg);

    function addFinder(x, y) {
      var outer = document.createElementNS(NS, 'rect');
      outer.setAttribute('x', String(x));
      outer.setAttribute('y', String(y));
      outer.setAttribute('width', '7');
      outer.setAttribute('height', '7');
      outer.setAttribute('fill', '#0F6B3A');
      svg.appendChild(outer);

      var mid = document.createElementNS(NS, 'rect');
      mid.setAttribute('x', String(x + 1));
      mid.setAttribute('y', String(y + 1));
      mid.setAttribute('width', '5');
      mid.setAttribute('height', '5');
      mid.setAttribute('fill', '#FFFFFF');
      svg.appendChild(mid);

      var inner = document.createElementNS(NS, 'rect');
      inner.setAttribute('x', String(x + 2));
      inner.setAttribute('y', String(y + 2));
      inner.setAttribute('width', '3');
      inner.setAttribute('height', '3');
      inner.setAttribute('fill', '#0F6B3A');
      svg.appendChild(inner);
    }

    addFinder(0, 0);
    addFinder(14, 0);
    addFinder(0, 14);

    var hash = 7;
    for (var i = 0; i < seedText.length; i++) {
      hash = (hash * 31 + seedText.charCodeAt(i)) % 999983;
    }

    for (var r = 0; r < cells; r++) {
      for (var c = 0; c < cells; c++) {
        var inFinder =
          (r < 8 && c < 8) || (r < 8 && c > 12) || (r > 12 && c < 8);
        if (inFinder) continue;
        if (((r * 17 + c * 31 + hash) % 3) === 0) {
          var dot = document.createElementNS(NS, 'rect');
          dot.setAttribute('x', String(c));
          dot.setAttribute('y', String(r));
          dot.setAttribute('width', '1');
          dot.setAttribute('height', '1');
          dot.setAttribute('fill', '#1C2620');
          svg.appendChild(dot);
        }
      }
    }
    return svg;
  }

  function buildWhatsAppBillLink(customer, monthSummary, dairyName) {
    var phone = '91' + String(customer.phone).replace(/\D/g, '').slice(-10);
    var lines = [
      'Namaste ' + customer.name + ' ji,',
      'MilkMate bill from ' + (dairyName || 'Padma Fresh Dairy') + ':',
      'Month: ' + Data.formatMonthLabel(monthSummary.month),
      'Total Milk: ' + monthSummary.totalLitres + ' L @ ₹' + customer.rate + '/L',
      'Total Bill: ' + formatINR(monthSummary.totalAmount),
      'Paid: ' + formatINR(monthSummary.paidAmount),
      'Balance Due: ' + formatINR(monthSummary.balanceDue)
    ];
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  function buildWhatsAppReminderLink(customer, ledger, dairyName, monthLabel) {
    var phone = '91' + String(customer.phone).replace(/\D/g, '').slice(-10);
    var amt = ledger.totalOverdueAmount > 0 ? ledger.totalOverdueAmount : ledger.netBalanceDue;
    var lines = [
      'Namaste ' + customer.name + ' ji,',
      'Polite reminder from ' + (dairyName || 'Padma Fresh Dairy') + ' (MilkMate).',
      'Pending amount' + (monthLabel ? ' (' + monthLabel + ')' : '') + ': ' + formatINR(amt) +
        (ledger.maxDaysOverdue > 0 ? ' (' + ledger.maxDaysOverdue + ' days late).' : '.'),
      'Kindly pay via UPI or Cash. Thank you!'
    ];
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  function buildWhatsAppReceiptLink(customer, payment, dairyName) {
    var phone = '91' + String(customer.phone).replace(/\D/g, '').slice(-10);
    var lines = [
      'Namaste ' + customer.name + ' ji,',
      'Payment Receipt from ' + (dairyName || 'Padma Fresh Dairy') + ' (MilkMate):',
      'Receipt No: ' + (payment.receiptNo || payment.id),
      'Date: ' + Data.formatShortDate(payment.date || String(payment.paidAt).slice(0, 10)),
      'Amount Paid: ' + formatINR(payment.amount),
      'Mode: ' + payment.method + (payment.referenceNo ? ' (Ref: ' + payment.referenceNo + ')' : ''),
      'Thank you!'
    ];
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  global.MilkMate = global.MilkMate || {};
  global.MilkMate.Billing = {
    roundMoney: roundMoney,
    formatINR: formatINR,
    getCustomerMonthBreakdown: getCustomerMonthBreakdown,
    getCustomerWeekSummary: getCustomerWeekSummary,
    getCustomerMonthWeeklySummaries: getCustomerMonthWeeklySummaries,
    getCustomerMonthWeeklyLockStatus: getCustomerMonthWeeklyLockStatus,
    getUnconfirmedWeeklyCustomers: getUnconfirmedWeeklyCustomers,
    getCustomerLedger: getCustomerLedger,
    getCustomerPassbook: getCustomerPassbook,
    generateBillsForMonth: generateBillsForMonth,
    recordPayment: recordPayment,
    getTodayCollectedByMode: getTodayCollectedByMode,
    getMonthlyDashboardStats: getMonthlyDashboardStats,
    getLast7DaysLitres: getLast7DaysLitres,
    getNeedsAttention: getNeedsAttention,
    buildUpiDeepLink: buildUpiDeepLink,
    createUpiQrSvg: createUpiQrSvg,
    buildWhatsAppBillLink: buildWhatsAppBillLink,
    buildWhatsAppReminderLink: buildWhatsAppReminderLink,
    buildWhatsAppReceiptLink: buildWhatsAppReceiptLink
  };
})(window);
