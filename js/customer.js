/* ==========================================================================
   MilkMate — Customer Portal Logic (js/customer.js)
   PART 2, 5, 6: Seasonal greeting, Profile Card + Edit modal, Quantity
   Timeline strip, Visual Holiday Range Picker + Success state, Tally Card
   with suitcase/markers, Bill Letterhead + "How calculated" + PDF, Passbook.
   ========================================================================== */

(function (global) {
  'use strict';

  var Data = global.MilkMate.Data;
  var Billing = global.MilkMate.Billing;
  var Auth = global.MilkMate.Auth;

  function formatDDMMYYYY(iso) {
    if (!iso) return '—';
    var p = String(iso).split('-');
    return p[2] + '-' + p[1] + '-' + p[0];
  }

  function getGreeting(name) {
    var hr = new Date().getHours();
    var period = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    return period + ', ' + name.split(' ')[0] + '!';
  }

  function showToast(msg) {
    var el = document.getElementById('cust-toast');
    if (!el) return;
    el.textContent = '';
    var span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.classList.remove('show'); }, 3000);
  }

  function makeBadge(className, labelText) {
    var span = document.createElement('span');
    span.className = 'badge ' + className;
    span.textContent = labelText;
    return span;
  }

  function makeStatusBadge(status) {
    if (status === 'delivered') return makeBadge('badge-delivered', '✓ Delivered');
    if (status === 'pending') return makeBadge('badge-pending', '• Pending');
    if (status === 'skipped') return makeBadge('badge-overdue', '✕ Skipped');
    if (status === 'holiday') return makeBadge('badge-holiday', 'Paused');
    return makeBadge('badge-neutral', 'Scheduled');
  }

  function makeCell(label, contentOrText, cls) {
    var td = document.createElement('td');
    td.setAttribute('data-label', label);
    if (cls) td.className = cls;
    if (contentOrText instanceof Node) td.appendChild(contentOrText);
    else td.textContent = contentOrText === undefined || contentOrText === null ? '' : String(contentOrText);
    return td;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var session = Auth.requireRole('customer');
    if (!session) return;

    Data.applySavedTheme();
    Data.bindThemeToggle('btn-theme-toggle');

    var customerId = session.userId;
    var calendarMonth = Data.getMonthKey(Data.getTodayISO());
    var selectedBillMonth = Data.getMonthKey(Data.getTodayISO());
    var passbookModeFilter = 'all';
    var selectedQty = 1.5;
    var qtyMode = 'ongoing';
    var pendingConfirmAction = null;
    var activeWeekForProblem = null;
    var holTapStart = null;
    var confettiTriggered = false;

    // Brief Milk-Bottle Skeleton Loader on initial load
    var skel = document.getElementById('cust-loading-skeleton');
    if (skel && !(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      skel.hidden = false;
      setTimeout(function () { skel.hidden = true; }, 240);
    }

    // ----------------------------------------------------------------------
    // In-Page Confirmation Modal
    // ----------------------------------------------------------------------
    var confirmBackdrop = document.getElementById('cust-confirm-backdrop');
    function openConfirmModal(title, message, onConfirm) {
      document.getElementById('cust-confirm-title').textContent = title;
      document.getElementById('cust-confirm-msg').textContent = message;
      pendingConfirmAction = onConfirm;
      confirmBackdrop.classList.add('open');
    }
    function closeConfirmModal() {
      pendingConfirmAction = null;
      confirmBackdrop.classList.remove('open');
    }
    document.getElementById('cust-confirm-close').addEventListener('click', closeConfirmModal);
    document.getElementById('cust-confirm-cancel').addEventListener('click', closeConfirmModal);
    confirmBackdrop.addEventListener('click', function (e) { if (e.target === confirmBackdrop) closeConfirmModal(); });
    document.getElementById('cust-confirm-ok').addEventListener('click', function () {
      if (typeof pendingConfirmAction === 'function') pendingConfirmAction();
      closeConfirmModal();
    });

    document.getElementById('btn-cust-logout').addEventListener('click', function () { Auth.logout(true); });

    function switchTab(tabName) {
      document.querySelectorAll('.cust-nav-btn').forEach(function (btn) {
        btn.setAttribute('aria-selected', btn.getAttribute('data-tab') === tabName ? 'true' : 'false');
      });
      document.querySelectorAll('.tab-panel').forEach(function (panel) {
        panel.classList.toggle('active', panel.id === 'panel-' + tabName);
      });
      renderAll();
    }

    global.MilkMate.CustomerUI = { switchTab: switchTab };

    document.querySelectorAll('.cust-nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });

    document.getElementById('home-btn-change-qty').addEventListener('click', function () { switchTab('quantity'); });
    document.getElementById('home-btn-holiday').addEventListener('click', function () { switchTab('holiday'); });
    document.getElementById('btn-download-bill-pdf').addEventListener('click', function () { global.print(); });

    // ----------------------------------------------------------------------
    // Edit Customer Profile Modal (Live Regex Validation)
    // ----------------------------------------------------------------------
    var profModal = document.getElementById('modal-edit-profile');
    var profFields = {
      name: {
        input: document.getElementById('prof-edit-name'),
        wrap: document.getElementById('wrap-prof-name'),
        err: document.getElementById('err-prof-name'),
        check: function (v) { return Data.REGEX.NAME.test(v.trim()) ? '' : 'Start with a letter, 2–40 chars.'; }
      },
      phone: {
        input: document.getElementById('prof-edit-phone'),
        wrap: document.getElementById('wrap-prof-phone'),
        err: document.getElementById('err-prof-phone'),
        check: function (v) { return Data.REGEX.PHONE.test(v.trim()) ? '' : 'Must be 10 digits starting with 6–9.'; }
      },
      email: {
        input: document.getElementById('prof-edit-email'),
        wrap: document.getElementById('wrap-prof-email'),
        err: document.getElementById('err-prof-email'),
        check: function (v) { var t = v.trim(); return !t || Data.REGEX.EMAIL.test(t) ? '' : 'Enter a valid email address.'; }
      },
      address: {
        input: document.getElementById('prof-edit-address'),
        wrap: document.getElementById('wrap-prof-address'),
        err: document.getElementById('err-prof-address'),
        check: function (v) { return v.trim().length >= 5 ? '' : 'Enter at least 5 characters.'; }
      }
    };

    function validateProfField(k) {
      var f = profFields[k];
      return Auth.setFieldValidity(f.input, f.wrap, f.err, f.check(f.input.value));
    }
    Object.keys(profFields).forEach(function (k) {
      profFields[k].input.addEventListener('input', function () { validateProfField(k); });
    });

    document.getElementById('btn-edit-profile').addEventListener('click', function () {
      var data = Data.loadData();
      var cust = data.customers.find(function (c) { return c.id === customerId; });
      if (!cust) return;
      profFields.name.input.value = cust.name;
      profFields.phone.input.value = cust.phone;
      profFields.email.input.value = cust.email || '';
      profFields.address.input.value = cust.address;
      Object.keys(profFields).forEach(validateProfField);
      profModal.classList.add('open');
    });
    document.getElementById('edit-prof-close').addEventListener('click', function () { profModal.classList.remove('open'); });
    profModal.addEventListener('click', function (e) { if (e.target === profModal) profModal.classList.remove('open'); });

    document.getElementById('form-edit-profile').addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = true;
      Object.keys(profFields).forEach(function (k) { if (!validateProfField(k)) ok = false; });
      if (!ok) return;

      var data = Data.loadData();
      var cust = data.customers.find(function (c) { return c.id === customerId; });
      if (!cust) return;
      var res = Data.saveCustomer({
        id: cust.id,
        name: profFields.name.input.value,
        phone: profFields.phone.input.value,
        email: profFields.email.input.value,
        address: profFields.address.input.value,
        defaultQty: cust.defaultQty,
        rate: cust.rate,
        routeOrder: cust.routeOrder,
        pin: cust.pin
      });
      if (!res.ok) {
        Auth.setFieldValidity(profFields.phone.input, profFields.phone.wrap, profFields.phone.err, res.error);
        return;
      }
      profModal.classList.remove('open');
      showToast('Profile updated.');
      renderAll();
    });

    // ----------------------------------------------------------------------
    // Quick Tomorrow -0.5L / +0.5L & Delivery Note
    // ----------------------------------------------------------------------
    function adjustTomorrowQty(delta) {
      var data = Data.loadData();
      var cust = data.customers.find(function (c) { return c.id === customerId; });
      if (!cust) return;
      var cutoff = Data.getCutoffInfo();
      var targetDate = cutoff.earliestDate;
      var planned = Data.evaluateCustomerScheduleForDate(data, cust, targetDate);
      var currentVal = planned.status === 'holiday' ? cust.defaultQty : planned.litres;
      var nextVal = Math.min(20, Math.max(0.5, Math.round((currentVal + delta) * 2) / 2));

      if (nextVal === currentVal) {
        showToast(delta < 0 ? 'Minimum daily quantity is 0.5 L.' : 'Maximum daily quantity is 20 L.');
        return;
      }
      var res = Data.addQuantityChangeRule(customerId, {
        mode: 'range',
        fromDate: targetDate,
        toDate: targetDate,
        litres: nextVal,
        note: 'Quick adjust (' + (delta > 0 ? '+0.5L' : '-0.5L') + ')'
      });
      if (!res.ok) { showToast(res.error); return; }
      showToast('Tomorrow’s milk is set to ' + nextVal + ' L.');
      renderAll();
    }

    document.getElementById('quick-qty-minus').addEventListener('click', function () { adjustTomorrowQty(-0.5); });
    document.getElementById('quick-qty-plus').addEventListener('click', function () { adjustTomorrowQty(0.5); });

    document.getElementById('form-delivery-note').addEventListener('submit', function (e) {
      e.preventDefault();
      var val = document.getElementById('input-delivery-note').value;
      var res = Data.saveCustomerDeliveryNote(customerId, val);
      if (res.ok) {
        showToast(val.trim() ? 'Delivery note saved for Padma.' : 'Delivery note cleared.');
        renderAll();
      }
    });

    // ----------------------------------------------------------------------
    // Weekly Statement & Bill Lock Modal
    // ----------------------------------------------------------------------
    var weekModal = document.getElementById('week-problem-backdrop');
    function openWeekProblemModal(weekObj) {
      activeWeekForProblem = weekObj;
      var sel = document.getElementById('week-problem-date');
      sel.textContent = '';
      var today = Data.getTodayISO();
      weekObj.days.filter(function (d) { return d.date <= today; }).forEach(function (d) {
        var opt = document.createElement('option');
        opt.value = d.date;
        opt.textContent = formatDDMMYYYY(d.date) + ' (' + d.litres + 'L ' + d.status + ')';
        sel.appendChild(opt);
      });
      if (!sel.options.length) {
        var opt = document.createElement('option');
        opt.value = weekObj.fromDate;
        opt.textContent = formatDDMMYYYY(weekObj.fromDate);
        sel.appendChild(opt);
      }

      var noteInput = document.getElementById('week-problem-note');
      noteInput.value = '';
      noteInput.classList.remove('is-invalid', 'is-valid');
      document.getElementById('err-week-problem-note').classList.remove('visible');
      weekModal.classList.add('open');
      noteInput.focus();
    }

    function validateWeekProblemNote() {
      var noteEl = document.getElementById('week-problem-note');
      var msg = Data.REGEX.NOTE.test(noteEl.value.trim()) ? '' : 'Enter 5–200 characters describing the issue.';
      return Auth.setFieldValidity(noteEl, document.getElementById('wrap-week-problem-note'), document.getElementById('err-week-problem-note'), msg);
    }

    document.getElementById('week-problem-note').addEventListener('input', validateWeekProblemNote);
    document.getElementById('week-problem-close').addEventListener('click', function () { weekModal.classList.remove('open'); });
    weekModal.addEventListener('click', function (e) { if (e.target === weekModal) weekModal.classList.remove('open'); });

    document.getElementById('form-week-problem').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validateWeekProblemNote() || !activeWeekForProblem) return;
      var res = Data.reportWeeklyProblem(
        customerId,
        activeWeekForProblem.month,
        activeWeekForProblem.weekIndex,
        activeWeekForProblem.fromDate,
        activeWeekForProblem.toDate,
        document.getElementById('week-problem-date').value,
        document.getElementById('week-problem-note').value
      );
      if (res.ok) {
        weekModal.classList.remove('open');
        showToast('Weekly problem reported to Padma.');
        renderAll();
      }
    });

    // ----------------------------------------------------------------------
    // Quantity Picker + Extra Milk + Visual Holiday Range Picker
    // ----------------------------------------------------------------------
    var qtyPresets = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
    function renderQtyControls() {
      document.getElementById('qty-display-val').textContent = selectedQty.toFixed(1).replace(/\.0$/, '');
      var pillsWrap = document.getElementById('qty-quick-pills');
      pillsWrap.textContent = '';
      qtyPresets.forEach(function (val) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'qty-pill' + (Math.abs(val - selectedQty) < 0.01 ? ' active' : '');
        btn.textContent = val + ' L';
        btn.addEventListener('click', function () { selectedQty = val; renderQtyControls(); });
        pillsWrap.appendChild(btn);
      });
    }

    document.getElementById('qty-minus').addEventListener('click', function () {
      selectedQty = Math.max(0.5, Math.round((selectedQty - 0.5) * 2) / 2);
      renderQtyControls();
    });
    document.getElementById('qty-plus').addEventListener('click', function () {
      selectedQty = Math.min(20, Math.round((selectedQty + 0.5) * 2) / 2);
      renderQtyControls();
    });

    document.getElementById('qty-mode-ongoing').addEventListener('click', function () {
      qtyMode = 'ongoing';
      this.classList.add('active');
      document.getElementById('qty-mode-range').classList.remove('active');
      document.getElementById('qty-to-wrap').hidden = true;
    });

    document.getElementById('qty-mode-range').addEventListener('click', function () {
      qtyMode = 'range';
      this.classList.add('active');
      document.getElementById('qty-mode-ongoing').classList.remove('active');
      document.getElementById('qty-to-wrap').hidden = false;
      var fromVal = document.getElementById('qty-from-date').value;
      var toInput = document.getElementById('qty-to-date');
      if (!toInput.value || toInput.value < fromVal) toInput.value = Data.addDaysISO(fromVal, 2);
      toInput.min = fromVal;
      validateQtyDates();
    });

    function validateQtyDates() {
      var cutoff = Data.getCutoffInfo();
      var fromEl = document.getElementById('qty-from-date');
      var toEl = document.getElementById('qty-to-date');
      var fromMsg = !fromEl.value ? 'Select a start date.' : fromEl.value < cutoff.earliestDate ? 'Must be on or after ' + formatDDMMYYYY(cutoff.earliestDate) + '.' : '';
      var okF = Auth.setFieldValidity(fromEl, document.getElementById('wrap-qty-from'), document.getElementById('err-qty-from'), fromMsg);
      var okT = true;
      if (qtyMode === 'range') {
        var toMsg = !toEl.value ? 'Select an end date.' : fromEl.value && toEl.value < fromEl.value ? 'To-date must not be before From-date.' : '';
        okT = Auth.setFieldValidity(toEl, document.getElementById('qty-to-wrap'), document.getElementById('err-qty-to'), toMsg);
      }
      return okF && okT;
    }

    document.getElementById('qty-from-date').addEventListener('change', validateQtyDates);
    document.getElementById('qty-to-date').addEventListener('change', validateQtyDates);

    document.getElementById('form-qty-change').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validateQtyDates()) return;
      var fromDate = document.getElementById('qty-from-date').value;
      var toDate = document.getElementById('qty-to-date').value;
      var res = Data.addQuantityChangeRule(customerId, {
        mode: qtyMode,
        fromDate: fromDate,
        toDate: qtyMode === 'range' ? toDate : null,
        litres: selectedQty,
        note: document.getElementById('qty-note').value
      });
      if (!res.ok) { showToast(res.error); return; }
      document.getElementById('qty-note').value = '';
      showToast('Tomorrow’s milk schedule saved (' + selectedQty + ' L).');
      renderAll();
    });

    function validateExtraMilkForm() {
      var cutoff = Data.getCutoffInfo();
      var dateEl = document.getElementById('extra-date');
      var qtyEl = document.getElementById('extra-litres');
      var dateMsg = !dateEl.value ? 'Select a date.' : dateEl.value < cutoff.earliestDate ? 'Earliest date is ' + formatDDMMYYYY(cutoff.earliestDate) + '.' : '';
      var val = Number(qtyEl.value);
      var qtyMsg = isNaN(val) || val < 0.5 || val > 20 || Math.round(val * 2) !== val * 2 ? 'Enter 0.5 to 20 L in 0.5 L steps.' : '';
      return Auth.setFieldValidity(dateEl, document.getElementById('wrap-extra-date'), document.getElementById('err-extra-date'), dateMsg) &&
             Auth.setFieldValidity(qtyEl, document.getElementById('wrap-extra-qty'), document.getElementById('err-extra-qty'), qtyMsg);
    }

    document.getElementById('extra-date').addEventListener('change', validateExtraMilkForm);
    document.getElementById('extra-litres').addEventListener('input', validateExtraMilkForm);

    document.getElementById('form-extra-milk').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validateExtraMilkForm()) return;
      var targetDate = document.getElementById('extra-date').value;
      var extraLitres = Number(document.getElementById('extra-litres').value);
      var res = Data.addExtraMilkRule(customerId, { date: targetDate, extraLitres: extraLitres, note: document.getElementById('extra-note').value });
      if (!res.ok) { showToast(res.error); return; }
      document.getElementById('extra-note').value = '';
      showToast('Added +' + extraLitres + ' L extra milk for ' + formatDDMMYYYY(targetDate));
      renderAll();
    });

    function validateHolidayForm() {
      var cutoff = Data.getCutoffInfo();
      var fromEl = document.getElementById('hol-from-date');
      var toEl = document.getElementById('hol-to-date');
      var fromMsg = !fromEl.value ? 'Select start date.' : fromEl.value < cutoff.earliestDate ? 'Cannot start before ' + formatDDMMYYYY(cutoff.earliestDate) + '.' : '';
      var toMsg = !toEl.value ? 'Select end date.' : fromEl.value && toEl.value < fromEl.value ? 'To-date must not be before From-date.' : '';
      return Auth.setFieldValidity(fromEl, document.getElementById('wrap-hol-from'), document.getElementById('err-hol-from'), fromMsg) &&
             Auth.setFieldValidity(toEl, document.getElementById('wrap-hol-to'), document.getElementById('err-hol-to'), toMsg);
    }

    function updateHolidayPreview(customer) {
      var fromVal = document.getElementById('hol-from-date').value;
      var toVal = document.getElementById('hol-to-date').value;
      var box = document.getElementById('holiday-preview-box');
      box.textContent = '';

      if (!fromVal || !toVal || toVal < fromVal) {
        box.className = 'notice notice-warn';
        box.textContent = 'Select a valid date range (To-date must not be before From-date).';
        return;
      }
      var days = Data.diffDaysISO(toVal, fromVal) + 1;
      var saved = Billing.roundMoney(days * customer.defaultQty * customer.rate);
      box.className = 'notice notice-info';

      var wrap = document.createElement('div');
      var strong = document.createElement('strong');
      strong.textContent = days + (days === 1 ? ' day' : ' days') + ' skipped, you save ' + Billing.formatINR(saved);
      var br = document.createElement('br');
      var sub = document.createElement('span');
      sub.className = 'muted';
      sub.textContent = formatDDMMYYYY(fromVal) + ' to ' + formatDDMMYYYY(toVal) + ' • ₹0 billed';
      wrap.appendChild(strong);
      wrap.appendChild(br);
      wrap.appendChild(sub);
      box.appendChild(wrap);
    }

    function renderHolidayRangePicker(customer) {
      var picker = document.getElementById('hol-range-picker');
      picker.textContent = '';
      var cutoff = Data.getCutoffInfo();
      var fromVal = document.getElementById('hol-from-date').value;
      var toVal = document.getElementById('hol-to-date').value;

      // Render next 14 days as a 2-week tap-start / tap-end calendar strip
      for (var i = 0; i < 14; i++) {
        (function (offset) {
          var dISO = Data.addDaysISO(cutoff.today, offset);
          var disabled = dISO < cutoff.earliestDate;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hol-day-btn';
          btn.disabled = disabled;

          if (!disabled && fromVal && toVal && dISO >= fromVal && dISO <= toVal) {
            btn.classList.add('in-range');
            if (dISO === fromVal || dISO === toVal) btn.classList.add('range-edge');
          }

          var dt = Data.parseISODate(dISO);
          var wk = document.createElement('span');
          wk.style.fontSize = '0.64rem';
          wk.textContent = dt.toLocaleDateString('en-IN', { weekday: 'short' });
          var num = document.createElement('span');
          num.textContent = String(dt.getDate());
          btn.appendChild(wk);
          btn.appendChild(num);

          btn.addEventListener('click', function () {
            if (!holTapStart || dISO < holTapStart) {
              holTapStart = dISO;
              document.getElementById('hol-from-date').value = dISO;
              document.getElementById('hol-to-date').value = dISO;
            } else {
              document.getElementById('hol-from-date').value = holTapStart;
              document.getElementById('hol-to-date').value = dISO;
              holTapStart = null;
            }
            validateHolidayForm();
            updateHolidayPreview(customer);
            renderHolidayRangePicker(customer);
          });
          picker.appendChild(btn);
        })(i);
      }
    }

    document.getElementById('hol-from-date').addEventListener('input', function () {
      validateHolidayForm();
      var cust = Data.loadData().customers.find(function (c) { return c.id === customerId; });
      if (cust) { updateHolidayPreview(cust); renderHolidayRangePicker(cust); }
    });
    document.getElementById('hol-to-date').addEventListener('input', function () {
      validateHolidayForm();
      var cust = Data.loadData().customers.find(function (c) { return c.id === customerId; });
      if (cust) { updateHolidayPreview(cust); renderHolidayRangePicker(cust); }
    });

    document.getElementById('form-holiday').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validateHolidayForm()) return;
      var fromDate = document.getElementById('hol-from-date').value;
      var toDate = document.getElementById('hol-to-date').value;
      var res = Data.addHolidayRule(customerId, { fromDate: fromDate, toDate: toDate, note: document.getElementById('hol-note').value });
      if (!res.ok) { showToast(res.error); return; }
      document.getElementById('hol-note').value = '';

      var slot = document.getElementById('hol-success-slot');
      slot.textContent = '';
      slot.appendChild(
        Data.createSuccessBanner(
          'Operation Successful!',
          'Holiday saved for ' + formatDDMMYYYY(res.rule.fromDate) + ' to ' + formatDDMMYYYY(res.rule.toDate) + '.'
        )
      );
      slot.hidden = false;
      renderAll();
    });

    // ----------------------------------------------------------------------
    // Calendar, Bill Month Selector, Passbook Filter, & Dispute Modal
    // ----------------------------------------------------------------------
    document.getElementById('cal-prev-month').addEventListener('click', function () { calendarMonth = Data.shiftMonthKey(calendarMonth, -1); renderCalendar(); });
    document.getElementById('cal-next-month').addEventListener('click', function () { calendarMonth = Data.shiftMonthKey(calendarMonth, 1); renderCalendar(); });
    document.getElementById('bill-month-select').addEventListener('change', function () { selectedBillMonth = this.value; renderBillsAndPassbook(); });

    var modeSel = document.getElementById('cust-passbook-mode-filter');
    var optAll = document.createElement('option');
    optAll.value = 'all';
    optAll.textContent = 'All Modes';
    modeSel.appendChild(optAll);
    ['Bill'].concat(Data.PAYMENT_MODES).forEach(function (m) {
      var o = document.createElement('option');
      o.value = m;
      o.textContent = m;
      modeSel.appendChild(o);
    });
    modeSel.addEventListener('change', function () { passbookModeFilter = this.value; renderBillsAndPassbook(); });

    var dayModal = document.getElementById('day-modal-backdrop');
    function openDayModal(dateISO) {
      var data = Data.loadData();
      var customer = data.customers.find(function (c) { return c.id === customerId; });
      var breakdown = Billing.getCustomerMonthBreakdown(data, customerId, Data.getMonthKey(dateISO));
      var dayObj = breakdown.days.find(function (d) { return d.date === dateISO; });
      if (!dayObj) return;

      document.getElementById('day-modal-title').textContent = formatDDMMYYYY(dateISO);
      var body = document.getElementById('day-modal-body');
      body.textContent = '';

      var topRow = document.createElement('div');
      topRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.75rem;';
      topRow.appendChild(makeStatusBadge(dayObj.status));

      var mathStrong = document.createElement('strong');
      mathStrong.className = 'mono';
      mathStrong.textContent = dayObj.litres + ' L × ₹' + dayObj.rate + ' = ' + Billing.formatINR(dayObj.amount);
      topRow.appendChild(mathStrong);
      body.appendChild(topRow);

      if (dayObj.note) {
        var noteP = document.createElement('p');
        noteP.className = 'muted';
        noteP.textContent = 'Note: ' + dayObj.note;
        body.appendChild(noteP);
      }

      var disputeForm = document.getElementById('form-dispute');
      document.getElementById('dispute-date-input').value = dateISO;
      var noteInput = document.getElementById('dispute-note-input');
      noteInput.value = '';
      noteInput.classList.remove('is-invalid', 'is-valid');
      document.getElementById('err-dispute-note').classList.remove('visible');
      disputeForm.hidden = dayObj.isFuture;
      dayModal.classList.add('open');
      if (!dayObj.isFuture) noteInput.focus();
    }

    document.getElementById('day-modal-close').addEventListener('click', function () { dayModal.classList.remove('open'); });
    dayModal.addEventListener('click', function (e) { if (e.target === dayModal) dayModal.classList.remove('open'); });

    function validateDisputeNote() {
      var noteEl = document.getElementById('dispute-note-input');
      var msg = Data.REGEX.NOTE.test(noteEl.value.trim()) ? '' : 'Enter 5–200 characters.';
      return Auth.setFieldValidity(noteEl, document.getElementById('wrap-dispute-note'), document.getElementById('err-dispute-note'), msg);
    }
    document.getElementById('dispute-note-input').addEventListener('input', validateDisputeNote);

    document.getElementById('form-dispute').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validateDisputeNote()) return;
      var dateISO = document.getElementById('dispute-date-input').value;
      var res = Data.submitDispute(customerId, dateISO, document.getElementById('dispute-note-input').value);
      if (res.ok) {
        dayModal.classList.remove('open');
        showToast('Flagged ' + formatDDMMYYYY(dateISO) + ' for Padma.');
        renderAll();
      }
    });

    function printCustomerReceipt(data, customer, payment) {
      var sheet = document.getElementById('cust-print-receipt');
      sheet.textContent = '';
      var h1 = document.createElement('h1');
      h1.textContent = data.admin.dairyName + ' — Payment Receipt';
      sheet.appendChild(h1);
      [
        'Receipt No: ' + (payment.receiptNo || payment.id),
        'Date: ' + formatDDMMYYYY(payment.date || String(payment.paidAt).slice(0, 10)),
        'Customer: ' + customer.name + ' (' + customer.phone + ')',
        'Address: ' + customer.address,
        'Amount Paid: ' + Billing.formatINR(payment.amount),
        'Mode: ' + payment.method + (payment.referenceNo ? ' (Ref: ' + payment.referenceNo + ')' : ''),
        'Note: ' + (payment.note || 'Thank you!')
      ].forEach(function (line) {
        var p = document.createElement('p');
        p.textContent = line;
        sheet.appendChild(p);
      });
      global.print();
    }

    function triggerMilkConfetti(containerEl) {
      if (confettiTriggered || !containerEl) return;
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      confettiTriggered = true;
      for (var i = 0; i < 8; i++) {
        var drop = document.createElement('span');
        drop.className = 'milk-drop-particle';
        drop.style.left = 10 + i * 11 + '%';
        drop.style.animationDelay = i * 80 + 'ms';
        containerEl.appendChild(drop);
        setTimeout(function (d) { return function () { if (d.parentNode) d.parentNode.removeChild(d); }; }(drop), 1900);
      }
    }

    // ----------------------------------------------------------------------
    // Pure DOM Render Functions
    // ----------------------------------------------------------------------
    function renderRulesContainer(containerEl, rules, today, emptyTitle) {
      containerEl.textContent = '';
      if (!rules.length) {
        containerEl.appendChild(Data.createEmptyState('lying-cow', emptyTitle || 'No records found!', 'Try adding a schedule or holiday above.'));
        return;
      }

      rules.forEach(function (r) {
        var row = document.createElement('div');
        row.className = 'rule-item';

        var left = document.createElement('div');
        var top = document.createElement('div');
        top.style.cssText = 'display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.2rem;';

        if (r.type === 'holiday') top.appendChild(makeBadge('badge-holiday', 'Paused'));
        else if (r.type === 'extra_milk') top.appendChild(makeBadge('badge-delivered', '+' + r.litres + ' L Extra'));
        else top.appendChild(makeBadge('badge-upcoming', r.litres + ' L / day'));

        var dateStrong = document.createElement('strong');
        dateStrong.textContent =
          r.mode === 'ongoing'
            ? 'From ' + formatDDMMYYYY(r.fromDate) + ' onward'
            : r.fromDate === r.toDate
            ? formatDDMMYYYY(r.fromDate)
            : formatDDMMYYYY(r.fromDate) + ' → ' + formatDDMMYYYY(r.toDate);
        top.appendChild(dateStrong);
        left.appendChild(top);

        if (r.note) {
          var noteDiv = document.createElement('div');
          noteDiv.className = 'muted';
          noteDiv.textContent = r.note;
          left.appendChild(noteDiv);
        }
        row.appendChild(left);

        if (r.fromDate > today || r.type === 'holiday') {
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-danger-outline btn-sm';
          delBtn.textContent = 'Delete';
          delBtn.addEventListener('click', function () {
            openConfirmModal(
              'Delete Schedule Entry?',
              'Remove this ' + (r.type === 'holiday' ? 'holiday' : 'quantity rule') + ' (' + dateStrong.textContent + ')?',
              function () {
                var res = Data.deleteScheduleRule(customerId, r.id);
                if (res.ok) { showToast('Entry deleted.'); renderAll(); }
              }
            );
          });
          row.appendChild(delBtn);
        } else {
          row.appendChild(makeBadge('badge-neutral', 'Active'));
        }
        containerEl.appendChild(row);
      });
    }

    function renderHome(data, customer, ledger) {
      var today = Data.getTodayISO();
      var currentMonth = Data.getMonthKey(today);
      var todayRec = Data.findDelivery(data, customerId, today);
      var planned = Data.evaluateCustomerScheduleForDate(data, customer, today);
      var status = todayRec ? todayRec.status : planned.status;
      var litres = todayRec ? todayRec.litres : planned.litres;
      var rate = todayRec ? todayRec.rate : customer.rate;

      document.getElementById('cust-header-sub').textContent = customer.name + ' • ' + customer.address.split(',')[0];
      document.getElementById('home-greeting').textContent = getGreeting(customer.name);
      document.getElementById('home-today-date').textContent = formatDDMMYYYY(today);

      var card = document.getElementById('today-status-card');
      card.className = 'card card-ledger today-card is-' + status;

      var badgeSlot = document.getElementById('home-today-badge');
      var freshBadge = makeStatusBadge(status);
      freshBadge.id = 'home-today-badge';
      badgeSlot.replaceWith(freshBadge);

      document.getElementById('home-today-qty').textContent = litres + ' L';
      document.getElementById('home-today-rate').textContent = '₹' + rate + ' / L • Default ' + customer.defaultQty + ' L';
      document.getElementById('home-today-note').textContent =
        status === 'holiday'
          ? 'Paused on holiday — today will not be billed.'
          : status === 'delivered'
          ? 'Delivered by Padma. Added to this month’s bill.'
          : status === 'skipped'
          ? 'Missed/Skipped today — ₹0 charged.'
          : 'Scheduled for morning delivery.';

      var cutoff = Data.getCutoffInfo();
      var nextPlanned = Data.evaluateCustomerScheduleForDate(data, customer, cutoff.earliestDate);
      document.getElementById('quick-tomorrow-label').textContent =
        'Tomorrow’s milk is set (' + formatDDMMYYYY(cutoff.earliestDate) + '):';
      document.getElementById('quick-tomorrow-val').textContent =
        nextPlanned.status === 'holiday' ? 'Paused' : nextPlanned.litres + ' L';

      // Part 6: Quantity Change Timeline Strip
      var timelineEl = document.getElementById('home-qty-timeline');
      timelineEl.textContent = '';
      var upcomingQty = data.scheduleRules
        .filter(function (r) {
          return r.customerId === customerId && r.status === 'active' && (r.type === 'qty_change' || r.type === 'extra_milk') && (!r.toDate || r.toDate >= today);
        })
        .sort(function (a, b) { return String(a.fromDate).localeCompare(String(b.fromDate)); });

      if (upcomingQty.length > 0) {
        var r0 = upcomingQty[0];
        timelineEl.hidden = false;
        timelineEl.appendChild(Data.createDairySvg('bottle', 18, 18));
        var tStrong = document.createElement('strong');
        tStrong.textContent =
          r0.type === 'extra_milk'
            ? customer.defaultQty + 'L → ' + (customer.defaultQty + r0.litres) + 'L on ' + formatDDMMYYYY(r0.fromDate) + ' (Extra)'
            : customer.defaultQty + 'L → ' + r0.litres + 'L from ' + formatDDMMYYYY(r0.fromDate);
        timelineEl.appendChild(tStrong);
      } else {
        timelineEl.hidden = true;
      }

      // Customer Profile Card
      document.getElementById('prof-name').textContent = customer.name;
      var metaList = document.getElementById('prof-meta-list');
      metaList.textContent = '';
      [
        ['Phone', customer.phone],
        ['Area', customer.address],
        ['Daily Milk', customer.defaultQty + ' L / day'],
        ['Rate', '₹' + customer.rate + ' / Litre']
      ].forEach(function (pair) {
        var item = document.createElement('div');
        var lbl = document.createElement('div');
        lbl.className = 'muted';
        lbl.style.fontSize = '0.76rem';
        lbl.textContent = pair[0];
        var val = document.createElement('strong');
        val.textContent = pair[1];
        item.appendChild(lbl);
        item.appendChild(val);
        metaList.appendChild(item);
      });

      var noteInput = document.getElementById('input-delivery-note');
      if (document.activeElement !== noteInput) noteInput.value = customer.deliveryNote || '';

      // Weekly Statement Lock Card
      var weeks = Billing.getCustomerMonthWeeklySummaries(data, customerId, currentMonth);
      var currentWeek = weeks.find(function (w) { return today >= w.fromDate && today <= w.toDate; }) || weeks[weeks.length - 1];
      if (currentWeek) {
        document.getElementById('home-week-range').textContent =
          'Week ' + currentWeek.weekIndex + ': ' + formatDDMMYYYY(currentWeek.fromDate) + ' to ' + formatDDMMYYYY(currentWeek.toDate);
        var wBadgeSlot = document.getElementById('home-week-badge');
        var wBadge =
          currentWeek.status === 'confirmed'
            ? makeBadge('badge-confirmed', '✓ Confirmed & Locked')
            : currentWeek.status === 'disputed'
            ? makeBadge('badge-disputed', '! Disputed')
            : currentWeek.needsReapproval
            ? makeBadge('badge-pending', 'Re-approval Needed')
            : makeBadge('badge-pending', '• Pending Confirm');
        wBadge.id = 'home-week-badge';
        wBadgeSlot.replaceWith(wBadge);

        var sumEl = document.getElementById('home-week-summary');
        sumEl.textContent = '';
        var line1 = document.createElement('div');
        line1.textContent =
          'Delivered: ' + currentWeek.deliveredDays + ' days • Holidays: ' + currentWeek.holidayDays + ' • Changes: ' + currentWeek.changesCount;
        var line2 = document.createElement('strong');
        line2.className = 'mono';
        line2.textContent = currentWeek.totalLitres + ' L • Amount so far: ' + Billing.formatINR(currentWeek.totalAmount);
        sumEl.appendChild(line1);
        sumEl.appendChild(line2);

        var btnConfirm = document.getElementById('btn-week-looks-correct');
        var btnReport = document.getElementById('btn-week-report-problem');
        btnConfirm.disabled = currentWeek.status === 'confirmed';
        btnConfirm.textContent = currentWeek.status === 'confirmed' ? '✓ Locked' : '✓ Looks Correct (Lock Week)';
        btnConfirm.onclick = function () {
          Data.confirmWeeklyStatement(customerId, currentWeek.month, currentWeek.weekIndex, currentWeek.fromDate, currentWeek.toDate);
          showToast('Week ' + currentWeek.weekIndex + ' confirmed & locked.');
          renderAll();
        };
        btnReport.onclick = function () { openWeekProblemModal(currentWeek); };
      }

      var currSummary = ledger.monthSummaries[currentMonth];
      document.getElementById('home-milk-fill').style.setProperty('--fill-pct', currSummary.paidPct + '%');
      document.getElementById('home-milk-pct').textContent = currSummary.paidPct + '%';
      document.getElementById('home-running-bill').textContent = Billing.formatINR(currSummary.totalAmount);
      document.getElementById('home-running-litres').textContent = currSummary.totalLitres + ' L across ' + currSummary.breakdown.deliveredDays + ' days';
      if (currSummary.paidPct === 100 && currSummary.totalAmount > 0) {
        triggerMilkConfetti(document.getElementById('home-bill-confetti-card'));
      }

      document.getElementById('home-net-due').textContent = Billing.formatINR(ledger.netBalanceDue);
      var advEl = document.getElementById('home-advance-note');
      if (ledger.advanceCredit > 0) advEl.textContent = 'Advance / Prepaid balance: ' + Billing.formatINR(ledger.advanceCredit);
      else if (ledger.maxDaysOverdue > 0) advEl.textContent = 'Overdue: ' + Billing.formatINR(ledger.totalOverdueAmount) + ' (' + ledger.maxDaysOverdue + 'd late)';
      else if (ledger.netBalanceDue === 0) advEl.textContent = 'All caught up — zero balance due.';
      else advEl.textContent = 'Next due date: ' + formatDDMMYYYY(ledger.nextDueDate);

      var upcoming = data.scheduleRules.filter(function (r) {
        return r.customerId === customerId && r.status === 'active' && (!r.toDate || r.toDate >= today);
      });
      renderRulesContainer(document.getElementById('home-upcoming-list'), upcoming, today, 'No upcoming changes or holidays.');
    }

    function renderQuantityAndHolidayForms(data, customer) {
      var cutoff = Data.getCutoffInfo();
      var today = cutoff.today;
      var bannerText = cutoff.isAfterCutoff
        ? 'Past 9:00 PM cutoff — new changes apply from ' + formatDDMMYYYY(cutoff.earliestDate) + '.'
        : 'Before 9:00 PM cutoff — changes apply from tomorrow (' + formatDDMMYYYY(cutoff.earliestDate) + ').';

      document.getElementById('qty-default-badge').textContent = 'Default: ' + customer.defaultQty + ' L';
      document.getElementById('qty-cutoff-banner').textContent = bannerText;
      document.getElementById('holiday-cutoff-banner').textContent = bannerText;

      var qtyFrom = document.getElementById('qty-from-date');
      qtyFrom.min = cutoff.earliestDate;
      if (!qtyFrom.value || qtyFrom.value < cutoff.earliestDate) qtyFrom.value = cutoff.earliestDate;

      var qtyTo = document.getElementById('qty-to-date');
      qtyTo.min = qtyFrom.value;
      if (!qtyTo.value || qtyTo.value < qtyFrom.value) qtyTo.value = Data.addDaysISO(qtyFrom.value, 2);

      var extraDate = document.getElementById('extra-date');
      extraDate.min = cutoff.earliestDate;
      if (!extraDate.value || extraDate.value < cutoff.earliestDate) extraDate.value = cutoff.earliestDate;

      var holFrom = document.getElementById('hol-from-date');
      var holTo = document.getElementById('hol-to-date');
      holFrom.min = cutoff.earliestDate;
      if (!holFrom.value || holFrom.value < cutoff.earliestDate) holFrom.value = cutoff.earliestDate;
      holTo.min = holFrom.value;
      if (!holTo.value || holTo.value < holFrom.value) holTo.value = Data.addDaysISO(holFrom.value, 2);

      renderQtyControls();
      validateHolidayForm();
      updateHolidayPreview(customer);
      renderHolidayRangePicker(customer);

      var qtyRules = data.scheduleRules.filter(function (r) {
        return r.customerId === customerId && (r.type === 'qty_change' || r.type === 'extra_milk') && r.status === 'active';
      });
      renderRulesContainer(document.getElementById('qty-rules-list'), qtyRules, today, 'No custom quantity or extra milk requests.');

      var holRules = data.scheduleRules.filter(function (r) {
        return r.customerId === customerId && r.type === 'holiday' && r.status === 'active';
      });
      renderRulesContainer(document.getElementById('holiday-rules-list'), holRules, today, 'No holidays scheduled.');
    }

    function renderCalendar() {
      var data = Data.loadData();
      var breakdown = Billing.getCustomerMonthBreakdown(data, customerId, calendarMonth);
      document.getElementById('cal-month-label').textContent = Data.formatMonthLabel(calendarMonth);

      // Quantity-change dates in this month for markers
      var qtyDates = {};
      data.scheduleRules.forEach(function (r) {
        if (r.customerId === customerId && r.status === 'active' && (r.type === 'qty_change' || r.type === 'extra_milk')) {
          qtyDates[r.fromDate] = r.type === 'extra_milk' ? '+' + r.litres + 'L' : r.litres + 'L';
        }
      });

      var firstDayOfWeek = Data.parseISODate(calendarMonth + '-01').getDay();
      var grid = document.getElementById('tally-calendar-grid');
      grid.textContent = '';

      for (var blank = 0; blank < firstDayOfWeek; blank++) {
        var emptyCell = document.createElement('div');
        emptyCell.className = 'tally-cell is-empty';
        emptyCell.setAttribute('aria-hidden', 'true');
        grid.appendChild(emptyCell);
      }

      breakdown.days.forEach(function (d) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tally-cell status-' + d.status + (d.isToday ? ' is-today' : '');
        btn.setAttribute('aria-label', formatDDMMYYYY(d.date) + ', ' + d.status + ', ' + d.litres + ' litres');

        var numSpan = document.createElement('span');
        numSpan.className = 'tally-day-num';
        numSpan.textContent = String(d.dayNum);

        var markSpan = document.createElement('span');
        markSpan.className = 'tally-mark';

        var tagSpan = document.createElement('span');
        tagSpan.className = 'tally-status-tag';

        if (d.status === 'delivered') {
          markSpan.style.color = 'var(--green-deep)';
          markSpan.textContent = d.litres + 'L ✓';
          tagSpan.textContent = qtyDates[d.date] ? 'QTY' : 'DEL';
        } else if (d.status === 'skipped') {
          markSpan.style.color = 'var(--terracotta)';
          markSpan.textContent = '0L ✕';
          tagSpan.textContent = 'SKIP';
        } else if (d.status === 'holiday') {
          markSpan.appendChild(Data.createDairySvg('suitcase', 14, 14));
          tagSpan.textContent = 'HOL';
        } else if (d.status === 'pending') {
          markSpan.textContent = d.litres + 'L •';
          tagSpan.textContent = qtyDates[d.date] ? 'CHG' : 'PEND';
        } else {
          markSpan.className = 'tally-mark muted';
          markSpan.textContent = d.litres + 'L';
          tagSpan.textContent = qtyDates[d.date] ? 'CHG' : 'PLAN';
        }

        btn.appendChild(numSpan);
        btn.appendChild(markSpan);
        btn.appendChild(tagSpan);
        btn.addEventListener('click', function () { openDayModal(d.date); });
        grid.appendChild(btn);
      });
    }

    function renderBillsAndPassbook() {
      var data = Data.loadData();
      var customer = data.customers.find(function (c) { return c.id === customerId; });
      var passbook = Billing.getCustomerPassbook(data, customerId);
      var ledger = passbook.ledger;

      var strip = document.getElementById('passbook-summary-strip');
      strip.textContent = '';
      [
        ['Total Billed', Billing.formatINR(ledger.totalBilledAll)],
        ['Total Paid', Billing.formatINR(ledger.totalPaidAllTime)],
        ['Balance Due', Billing.formatINR(ledger.netBalanceDue)],
        ['Next Due Date', formatDDMMYYYY(ledger.nextDueDate)]
      ].forEach(function (pair) {
        var box = document.createElement('div');
        box.className = 'stat-box';
        var l = document.createElement('div');
        l.className = 'stat-label';
        l.textContent = pair[0];
        var v = document.createElement('div');
        v.className = 'stat-value num';
        v.style.fontSize = '1.25rem';
        v.textContent = pair[1];
        box.appendChild(l);
        box.appendChild(v);
        strip.appendChild(box);
      });

      var select = document.getElementById('bill-month-select');
      var monthOpts = ledger.months.slice().reverse();
      if (monthOpts.indexOf(selectedBillMonth) === -1) selectedBillMonth = monthOpts[0];

      select.textContent = '';
      monthOpts.forEach(function (m) {
        var opt = document.createElement('option');
        opt.value = m;
        opt.textContent = Data.formatMonthLabel(m);
        if (m === selectedBillMonth) opt.selected = true;
        select.appendChild(opt);
      });

      var sum = ledger.monthSummaries[selectedBillMonth];
      var summaryGrid = document.getElementById('bill-summary-grid');
      summaryGrid.textContent = '';

      var box1 = document.createElement('div');
      box1.className = 'stat-box';
      var lbl1 = document.createElement('div');
      lbl1.className = 'stat-label';
      lbl1.textContent = 'Month Bill (' + sum.totalLitres + ' L)';
      var val1 = document.createElement('div');
      val1.className = 'stat-value num';
      val1.textContent = Billing.formatINR(sum.totalAmount);
      var sub1 = document.createElement('div');
      sub1.className = 'muted';
      sub1.textContent =
        sum.breakdown.deliveredDays + ' delivered • ' + sum.breakdown.holidayDays + ' holiday • Confirmed weeks: ' + sum.lockInfo.confirmedCount + '/' + sum.lockInfo.relevantCount;
      box1.appendChild(lbl1);
      box1.appendChild(val1);
      box1.appendChild(sub1);

      var box2 = document.createElement('div');
      box2.className = 'stat-box';
      var lbl2 = document.createElement('div');
      lbl2.className = 'stat-label';
      lbl2.textContent = 'Paid & Balance Due';
      var val2 = document.createElement('div');
      val2.className = 'stat-value num';
      val2.textContent = Billing.formatINR(sum.balanceDue);
      var row2 = document.createElement('div');
      row2.style.cssText = 'display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;';
      if (sum.status === 'Paid') row2.appendChild(makeBadge('badge-paid', '✓ Paid'));
      else if (sum.status === 'Overdue') row2.appendChild(makeBadge('badge-overdue', '! Overdue (' + sum.daysOverdue + 'd)'));
      else if (sum.status === 'Partial') row2.appendChild(makeBadge('badge-partial', '• Partial'));
      else row2.appendChild(makeBadge('badge-due', '• Due'));
      var paidTxt = document.createElement('span');
      paidTxt.className = 'muted';
      paidTxt.textContent = 'Paid: ' + Billing.formatINR(sum.paidAmount);
      row2.appendChild(paidTxt);
      box2.appendChild(lbl2);
      box2.appendChild(val2);
      box2.appendChild(row2);

      summaryGrid.appendChild(box1);
      summaryGrid.appendChild(box2);

      document.getElementById('bill-milk-fill').style.setProperty('--fill-pct', sum.paidPct + '%');
      document.getElementById('bill-milk-pct').textContent = sum.paidPct + '%';
      document.getElementById('bill-pour-title').textContent =
        Billing.formatINR(sum.paidAmount) + ' paid of ' + Billing.formatINR(sum.totalAmount);
      document.getElementById('bill-pour-sub').textContent =
        ledger.advanceCredit > 0
          ? 'Advance / Prepaid credit: ' + Billing.formatINR(ledger.advanceCredit)
          : 'Due date: ' + formatDDMMYYYY(sum.dueDate);

      // Part 6: "How your bill was calculated" expandable list (holidays struck out)
      var calcList = document.getElementById('bill-calc-list');
      calcList.textContent = '';
      var today = Data.getTodayISO();
      var pastAndToday = sum.breakdown.days.filter(function (d) { return d.date <= today; }).slice().reverse();

      pastAndToday.forEach(function (d) {
        var line = document.createElement('div');
        line.style.cssText = 'display:flex;justify-content:space-between;gap:0.5rem;';
        if (d.status === 'holiday' || d.status === 'skipped') {
          line.className = 'calc-strike';
          line.textContent = formatDDMMYYYY(d.date) + ' — ' + (d.status === 'holiday' ? 'Holiday (Paused)' : 'Skipped') + ' → ₹0';
        } else {
          line.textContent = formatDDMMYYYY(d.date) + ' — ' + d.litres + ' L × ₹' + d.rate + '/L = ' + Billing.formatINR(d.amount);
        }
        calcList.appendChild(line);
      });

      // Weekly Lock Cards
      var weeksList = document.getElementById('bill-weeks-list');
      weeksList.textContent = '';
      sum.lockInfo.weeks.forEach(function (w) {
        var row = document.createElement('div');
        row.className = 'rule-item';

        var left = document.createElement('div');
        var top = document.createElement('div');
        top.style.cssText = 'display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;margin-bottom:0.2rem;';
        var wTitle = document.createElement('strong');
        wTitle.textContent = 'Week ' + w.weekIndex + ' (' + formatDDMMYYYY(w.fromDate) + ' – ' + formatDDMMYYYY(w.toDate) + ')';
        top.appendChild(wTitle);

        if (w.status === 'confirmed') top.appendChild(makeBadge('badge-confirmed', '✓ Confirmed & Locked'));
        else if (w.status === 'disputed') top.appendChild(makeBadge('badge-disputed', '! Disputed'));
        else if (w.needsReapproval) top.appendChild(makeBadge('badge-pending', 'Re-approval Needed'));
        else top.appendChild(makeBadge('badge-pending', '• Pending'));

        var sub = document.createElement('div');
        sub.className = 'muted mono';
        sub.textContent = w.deliveredDays + ' days • ' + w.totalLitres + ' L • ' + Billing.formatINR(w.totalAmount);
        left.appendChild(top);
        left.appendChild(sub);
        row.appendChild(left);

        var act = document.createElement('div');
        act.style.cssText = 'display:flex;gap:0.4rem;flex-wrap:wrap;';
        if (w.status !== 'confirmed') {
          var okBtn = document.createElement('button');
          okBtn.type = 'button';
          okBtn.className = 'btn btn-primary btn-sm';
          okBtn.textContent = 'Bill matches';
          okBtn.addEventListener('click', function () {
            Data.confirmWeeklyStatement(customerId, w.month, w.weekIndex, w.fromDate, w.toDate);
            showToast('Week ' + w.weekIndex + ' locked.');
            renderAll();
          });
          act.appendChild(okBtn);
        }
        var probBtn = document.createElement('button');
        probBtn.type = 'button';
        probBtn.className = 'btn btn-secondary btn-sm';
        probBtn.textContent = 'Report a problem';
        probBtn.addEventListener('click', function () { openWeekProblemModal(w); });
        act.appendChild(probBtn);
        row.appendChild(act);
        weeksList.appendChild(row);
      });

      var qrSlot = document.getElementById('cust-upi-qr-slot');
      qrSlot.textContent = '';
      var payAmt = ledger.netBalanceDue > 0 ? ledger.netBalanceDue : sum.totalAmount;
      qrSlot.appendChild(Billing.createUpiQrSvg(data.admin.upiId + '|' + customer.id + '|' + payAmt, 96));
      document.getElementById('cust-upi-info').textContent = 'UPI ID: ' + data.admin.upiId + ' • Amount: ' + Billing.formatINR(payAmt);
      document.getElementById('cust-upi-deeplink').href = Billing.buildUpiDeepLink(data.admin.upiId, data.admin.dairyName, payAmt, 'MilkMate ' + Data.formatMonthLabel(selectedBillMonth));

      var tbody = document.getElementById('bill-breakdown-tbody');
      tbody.textContent = '';
      if (!pastAndToday.length) {
        var emptyTr = document.createElement('tr');
        var emptyTd = document.createElement('td');
        emptyTd.colSpan = 6;
        emptyTd.className = 'empty-cell';
        emptyTd.appendChild(Data.createEmptyState('lying-cow', 'No records yet.', 'Daily deliveries appear here.'));
        emptyTr.appendChild(emptyTd);
        tbody.appendChild(emptyTr);
      } else {
        pastAndToday.forEach(function (d) {
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('Date', formatDDMMYYYY(d.date), 'mono'));
          tr.appendChild(makeCell('Status', makeStatusBadge(d.status)));
          tr.appendChild(makeCell('Litres', d.litres + ' L', 'mono'));
          tr.appendChild(makeCell('Rate', '₹' + d.rate, 'mono'));
          var amtStrong = document.createElement('strong');
          amtStrong.textContent = Billing.formatINR(d.amount);
          tr.appendChild(makeCell('Amount', amtStrong, 'mono'));

          var flagTd = document.createElement('td');
          flagTd.className = 'no-print';
          flagTd.setAttribute('data-label', 'Action');
          var flagBtn = document.createElement('button');
          flagBtn.type = 'button';
          flagBtn.className = 'btn btn-secondary btn-sm';
          flagBtn.textContent = 'Flag issue';
          flagBtn.addEventListener('click', function () { openDayModal(d.date); });
          flagTd.appendChild(flagBtn);
          tr.appendChild(flagTd);
          tbody.appendChild(tr);
        });
      }

      var passBody = document.getElementById('cust-passbook-tbody');
      passBody.textContent = '';
      var passRows = passbook.rows.filter(function (r) { return passbookModeFilter === 'all' || r.mode === passbookModeFilter; });

      if (!passRows.length) {
        var pTr = document.createElement('tr');
        var pTd = document.createElement('td');
        pTd.colSpan = 6;
        pTd.className = 'empty-cell';
        pTd.appendChild(Data.createEmptyState('lying-cow', 'No passbook entries match.', 'Try switching to All Modes.'));
        pTr.appendChild(pTd);
        passBody.appendChild(pTr);
      } else {
        passRows.forEach(function (r) {
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('Date', formatDDMMYYYY(r.date), 'mono'));
          tr.appendChild(makeCell('Description', r.description));
          tr.appendChild(makeCell('Debit', r.debit > 0 ? makeBadge('badge-due', 'DR ' + Billing.formatINR(r.debit)) : '—', 'mono'));
          tr.appendChild(makeCell('Credit', r.credit > 0 ? makeBadge('badge-paid', 'CR ' + Billing.formatINR(r.credit)) : '—', 'mono'));
          var balLabel = r.runningBalance < 0 ? 'Adv ' + Billing.formatINR(Math.abs(r.runningBalance)) : Billing.formatINR(r.runningBalance);
          tr.appendChild(makeCell('Balance', balLabel, 'mono'));

          if (r.payment) {
            var rWrap = document.createElement('div');
            rWrap.style.cssText = 'display:flex;gap:0.35rem;flex-wrap:wrap;justify-content:flex-end;';
            var prBtn = document.createElement('button');
            prBtn.type = 'button';
            prBtn.className = 'btn btn-secondary btn-sm';
            prBtn.textContent = 'Receipt';
            prBtn.addEventListener('click', function () { printCustomerReceipt(data, customer, r.payment); });
            var waBtn = document.createElement('a');
            waBtn.className = 'btn btn-whatsapp btn-sm';
            waBtn.href = Billing.buildWhatsAppReceiptLink(customer, r.payment, data.admin.dairyName);
            waBtn.target = '_blank';
            waBtn.rel = 'noopener noreferrer';
            waBtn.textContent = 'WhatsApp';
            rWrap.appendChild(prBtn);
            rWrap.appendChild(waBtn);
            tr.appendChild(makeCell('Receipt', rWrap));
          } else {
            tr.appendChild(makeCell('Receipt', '—'));
          }
          passBody.appendChild(tr);
        });
      }

      var dispEl = document.getElementById('cust-disputes-list');
      dispEl.textContent = '';
      var custDisputes = data.disputes.filter(function (d) { return d.customerId === customerId; });
      if (!custDisputes.length) {
        dispEl.appendChild(Data.createEmptyState('lying-cow', 'No flagged entries.', 'Tap any day on your tally card if something looks wrong.'));
      } else {
        custDisputes.forEach(function (d) {
          var item = document.createElement('div');
          item.className = 'audit-item';
          var top = document.createElement('div');
          top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:0.5rem;';
          var dtStrong = document.createElement('strong');
          dtStrong.textContent = formatDDMMYYYY(d.date);
          top.appendChild(dtStrong);
          top.appendChild(d.status === 'resolved' ? makeBadge('badge-resolved', '✓ Resolved') : makeBadge('badge-open', '! Open'));
          var noteP = document.createElement('div');
          noteP.textContent = d.note;
          item.appendChild(top);
          item.appendChild(noteP);
          if (d.resolutionNote) {
            var resBox = document.createElement('div');
            resBox.className = 'notice notice-info';
            resBox.style.padding = '0.5rem 0.75rem';
            resBox.textContent = 'Padma: ' + d.resolutionNote;
            item.appendChild(resBox);
          }
          dispEl.appendChild(item);
        });
      }

      var auditEl = document.getElementById('cust-audit-list');
      auditEl.textContent = '';
      var custAudit = data.auditLogs.filter(function (a) { return a.customerId === customerId; });
      if (!custAudit.length) {
        auditEl.appendChild(Data.createEmptyState('lying-cow', 'No edits logged yet.', 'Any correction or lock change appears here.'));
      } else {
        custAudit.slice(0, 20).forEach(function (a) {
          var item = document.createElement('div');
          item.className = 'audit-item';
          var meta = document.createElement('div');
          meta.className = 'audit-meta';
          var mLeft = document.createElement('strong');
          mLeft.textContent = formatDDMMYYYY(a.date) + ' • ' + a.category.replace(/_/g, ' ');
          var mRight = document.createElement('span');
          mRight.textContent = Data.formatTimestamp(a.timestamp);
          meta.appendChild(mLeft);
          meta.appendChild(mRight);
          var reasonDiv = document.createElement('div');
          reasonDiv.textContent = a.reason;
          var actorDiv = document.createElement('div');
          actorDiv.className = 'muted';
          actorDiv.textContent = 'By ' + a.actor;
          item.appendChild(meta);
          item.appendChild(reasonDiv);
          item.appendChild(actorDiv);
          auditEl.appendChild(item);
        });
      }
    }

    function renderAll() {
      var data = Data.loadData();
      var customer = data.customers.find(function (c) { return c.id === customerId; });
      if (!customer) return;

      if (!renderAll._initQtyDone) {
        selectedQty = customer.defaultQty;
        renderAll._initQtyDone = true;
      }

      var ledger = Billing.getCustomerLedger(data, customerId);
      renderHome(data, customer, ledger);
      renderQuantityAndHolidayForms(data, customer);
      renderCalendar();
      renderBillsAndPassbook();
    }

    renderAll();
  });
})(window);
