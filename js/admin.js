/* ==========================================================================
   MilkMate — Padma Admin Dashboard Logic (js/admin.js)
   PART 2, 3, 4, 5, 6: Collapsible sidebar + mobile More sheet, 5 tappable
   counting stat cards, pure SVG Business Overview chart with Week/Month &
   tooltip, Recent Activity feed, Top Customers bars, Delivery progress ring +
   Milk Can fill, 50-home table, Late Payment Ageing bar, Weekly Lock & Passbook.
   ========================================================================== */

(function (global) {
  'use strict';

  var Data = global.MilkMate.Data;
  var Billing = global.MilkMate.Billing;
  var Auth = global.MilkMate.Auth;

  function makeBadge(cls, text) {
    var span = document.createElement('span');
    span.className = 'badge ' + cls;
    span.textContent = text;
    return span;
  }

  function makeCell(label, contentOrText, cls) {
    var td = document.createElement('td');
    td.setAttribute('data-label', label);
    if (cls) td.className = cls;
    if (contentOrText instanceof Node) {
      td.appendChild(contentOrText);
    } else {
      td.textContent = contentOrText === undefined || contentOrText === null ? '' : String(contentOrText);
    }
    return td;
  }

  function makeEmptyTableRow(colSpan, iconKind, title, sub) {
    var tr = document.createElement('tr');
    var td = document.createElement('td');
    td.colSpan = colSpan;
    td.className = 'empty-cell';
    td.appendChild(Data.createEmptyState(iconKind || 'lying-cow', title, sub));
    tr.appendChild(td);
    return tr;
  }

  function formatDDMMYYYY(iso) {
    var p = String(iso).split('-');
    return p[2] + '-' + p[1] + '-' + p[0];
  }

  function formatRelativeTime(ts) {
    if (!ts) return 'Recently';
    var diffMin = Math.max(1, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
    if (diffMin < 60) return diffMin + 'm ago';
    var hrs = Math.round(diffMin / 60);
    if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
    var days = Math.round(hrs / 24);
    return days + (days === 1 ? ' day ago' : ' days ago');
  }

  function getGreeting(name) {
    var hr = new Date().getHours();
    var period = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    return period + ', ' + name + '!';
  }

  function animateStatValue(el, targetNum, prefix, suffix) {
    if (!el) return;
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || el.dataset.animated === '1') {
      el.textContent = (prefix || '') + targetNum.toLocaleString('en-IN') + (suffix || '');
      return;
    }
    el.dataset.animated = '1';
    var start = 0;
    var duration = 420;
    var startTs = performance.now();
    function frame(now) {
      var progress = Math.min(1, (now - startTs) / duration);
      var eased = 1 - Math.pow(1 - progress, 3);
      var cur = Math.round((start + (targetNum - start) * eased) * 10) / 10;
      if (targetNum >= 10 || Number.isInteger(targetNum)) cur = Math.round(cur);
      el.textContent = (prefix || '') + cur.toLocaleString('en-IN') + (suffix || '');
      if (progress < 1) requestAnimationFrame(frame);
      else el.textContent = (prefix || '') + targetNum.toLocaleString('en-IN') + (suffix || '');
    }
    requestAnimationFrame(frame);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var session = Auth.requireRole('admin');
    if (!session) return;

    Data.applySavedTheme();
    Data.bindThemeToggle('btn-theme-toggle');

    var routeFilter = 'all';
    var routeSearch = '';
    var customerFilter = 'all';
    var customerSearch = '';
    var customerPage = 1;
    var CUSTOMERS_PER_PAGE = 15;
    var showAllCustomers = false;
    var selectedBillingMonth = Data.getMonthKey(Data.getTodayISO());
    var paymentFilterMode = 'all';
    var paymentFilterMonth = 'all';
    var chartMode = 'week';
    var pendingConfirmAction = null;

    function showToast(msg, undoLabel, onUndo) {
      var el = document.getElementById('admin-toast');
      if (!el) return;
      el.textContent = '';
      var span = document.createElement('span');
      span.textContent = msg;
      el.appendChild(span);

      clearTimeout(el._timer);
      if (undoLabel && typeof onUndo === 'function') {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toast-undo-btn';
        btn.textContent = undoLabel;
        btn.addEventListener('click', function () {
          clearTimeout(el._timer);
          el.classList.remove('show');
          onUndo();
        });
        el.appendChild(btn);
      }

      el.classList.add('show');
      el._timer = setTimeout(function () {
        el.classList.remove('show');
      }, undoLabel ? 5000 : 3000);
    }

    // ----------------------------------------------------------------------
    // In-Page Confirmation Modal
    // ----------------------------------------------------------------------
    var confirmBackdrop = document.getElementById('admin-confirm-backdrop');
    function openConfirmModal(title, message, okLabel, onConfirm) {
      document.getElementById('admin-confirm-title').textContent = title;
      document.getElementById('admin-confirm-msg').textContent = message;
      document.getElementById('admin-confirm-ok').textContent = okLabel || 'Confirm';
      pendingConfirmAction = onConfirm;
      confirmBackdrop.classList.add('open');
    }
    function closeConfirmModal() {
      pendingConfirmAction = null;
      confirmBackdrop.classList.remove('open');
    }
    document.getElementById('admin-confirm-close').addEventListener('click', closeConfirmModal);
    document.getElementById('admin-confirm-cancel').addEventListener('click', closeConfirmModal);
    confirmBackdrop.addEventListener('click', function (e) {
      if (e.target === confirmBackdrop) closeConfirmModal();
    });
    document.getElementById('admin-confirm-ok').addEventListener('click', function () {
      if (typeof pendingConfirmAction === 'function') pendingConfirmAction();
      closeConfirmModal();
    });

    // ----------------------------------------------------------------------
    // Navigation, Sidebar Collapse & Mobile More Sheet
    // ----------------------------------------------------------------------
    function switchPanel(panelName) {
      document.querySelectorAll('.admin-nav-btn[data-panel]').forEach(function (btn) {
        btn.setAttribute('aria-selected', btn.getAttribute('data-panel') === panelName ? 'true' : 'false');
      });
      document.querySelectorAll('.admin-panel').forEach(function (panel) {
        panel.classList.toggle('active', panel.id === 'panel-' + panelName);
      });
      renderAll();
    }

    global.MilkMate.AdminUI = { switchPanel: switchPanel };

    document.querySelectorAll('.admin-nav-btn[data-panel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchPanel(btn.getAttribute('data-panel'));
      });
    });

    document.getElementById('btn-collapse-sidebar').addEventListener('click', function () {
      document.getElementById('admin-layout').classList.toggle('sidebar-collapsed');
    });

    var moreModal = document.getElementById('modal-mobile-more');
    document.getElementById('btn-mobile-more').addEventListener('click', function () {
      moreModal.classList.add('open');
    });
    document.querySelectorAll('[data-more-panel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        moreModal.classList.remove('open');
        switchPanel(btn.getAttribute('data-more-panel'));
      });
    });

    // Tappable Stat Cards & Banner Links
    document.querySelectorAll('[data-jump-panel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetPanel = btn.getAttribute('data-jump-panel');
        var custF = btn.getAttribute('data-jump-filter');
        var routeJ = btn.getAttribute('data-route-jump');
        if (custF) {
          customerFilter = custF;
          document.querySelectorAll('[data-cust-filter]').forEach(function (c) {
            c.setAttribute('aria-pressed', c.getAttribute('data-cust-filter') === custF ? 'true' : 'false');
          });
        }
        if (routeJ) {
          routeFilter = routeJ;
          document.querySelectorAll('[data-route-filter]').forEach(function (c) {
            c.setAttribute('aria-pressed', c.getAttribute('data-route-filter') === routeJ ? 'true' : 'false');
          });
        }
        switchPanel(targetPanel);
      });
    });

    document.getElementById('btn-view-all-issues').addEventListener('click', function () { switchPanel('disputes'); });
    document.getElementById('btn-banner-open-route').addEventListener('click', function () { switchPanel('deliveries'); });
    document.getElementById('btn-banner-open-bills').addEventListener('click', function () { switchPanel('billing'); });

    function handleLogout() { Auth.logout(true); }
    document.getElementById('btn-admin-logout').addEventListener('click', handleLogout);
    document.getElementById('btn-admin-logout-mobile').addEventListener('click', handleLogout);

    function handleResetDemo() {
      moreModal.classList.remove('open');
      openConfirmModal(
        'Reset Demo Data?',
        'Reset all MilkMate data back to the 50-household seed with 60 days of history?',
        'Yes, Reset',
        function () {
          Data.resetDemoData();
          customerPage = 1;
          showToast('Demo data reset.');
          renderAll();
        }
      );
    }
    document.getElementById('btn-reset-demo').addEventListener('click', handleResetDemo);
    document.getElementById('btn-reset-demo-mobile').addEventListener('click', handleResetDemo);

    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.getElementById(btn.getAttribute('data-close-modal')).classList.remove('open');
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach(function (backdrop) {
      if (backdrop.id === 'admin-confirm-backdrop') return;
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });

    // Business Overview Week / Month Chart Toggle
    document.getElementById('chart-range-week').addEventListener('click', function () {
      chartMode = 'week';
      this.setAttribute('aria-pressed', 'true');
      document.getElementById('chart-range-month').setAttribute('aria-pressed', 'false');
      renderOverviewChart(Data.loadData());
    });
    document.getElementById('chart-range-month').addEventListener('click', function () {
      chartMode = 'month';
      this.setAttribute('aria-pressed', 'true');
      document.getElementById('chart-range-week').setAttribute('aria-pressed', 'false');
      renderOverviewChart(Data.loadData());
    });

    // ----------------------------------------------------------------------
    // Route Filters & Mark All Delivered (5s Undo)
    // ----------------------------------------------------------------------
    document.getElementById('route-search-input').addEventListener('input', function () {
      routeSearch = this.value.trim().toLowerCase();
      renderTodayDeliveries();
    });

    document.querySelectorAll('[data-route-filter]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        routeFilter = chip.getAttribute('data-route-filter');
        document.querySelectorAll('[data-route-filter]').forEach(function (c) {
          c.setAttribute('aria-pressed', c === chip ? 'true' : 'false');
        });
        renderTodayDeliveries();
      });
    });

    document.getElementById('btn-mark-all-delivered').addEventListener('click', function () {
      var today = Data.getTodayISO();
      var res = Data.markAllPendingDeliveredToday(today);
      if (res.count === 0) {
        showToast('All 50 homes already delivered or paused, well done!');
        return;
      }
      renderAll();
      showToast('Marked ' + res.count + ' homes delivered.', 'Undo', function () {
        Data.undoMarkAllDelivered(today, res.changedCustomerIds);
        renderAll();
        showToast('Reverted Mark All Delivered.');
      });
    });

    // ----------------------------------------------------------------------
    // RULE 1: Customer Form Live + Submit Regex Validation
    // ----------------------------------------------------------------------
    var custFields = {
      name: {
        input: document.getElementById('edit-cust-name'),
        wrap: document.getElementById('wrap-edit-name'),
        err: document.getElementById('err-edit-name'),
        check: function (v) {
          return Data.REGEX.NAME.test(v.trim()) ? '' : 'Start with a letter, 2–40 chars (letters, spaces, . \' -).';
        }
      },
      phone: {
        input: document.getElementById('edit-cust-phone'),
        wrap: document.getElementById('wrap-edit-phone'),
        err: document.getElementById('err-edit-phone'),
        check: function (v) {
          return Data.REGEX.PHONE.test(v.trim()) ? '' : 'Must be 10-digit Indian mobile starting with 6–9.';
        }
      },
      email: {
        input: document.getElementById('edit-cust-email'),
        wrap: document.getElementById('wrap-edit-email'),
        err: document.getElementById('err-edit-email'),
        check: function (v) {
          var t = v.trim();
          if (!t) return '';
          return Data.REGEX.EMAIL.test(t) ? '' : 'Enter a valid email address (or leave blank).';
        }
      },
      address: {
        input: document.getElementById('edit-cust-address'),
        wrap: document.getElementById('wrap-edit-address'),
        err: document.getElementById('err-edit-address'),
        check: function (v) {
          return v.trim().length >= 5 ? '' : 'Enter flat/house address (min 5 characters).';
        }
      },
      qty: {
        input: document.getElementById('edit-cust-qty'),
        wrap: document.getElementById('wrap-edit-qty'),
        err: document.getElementById('err-edit-qty'),
        check: function (v) {
          var n = Number(v);
          return v === '' || isNaN(n) || n < 0.5 || n > 20 || Math.round(n * 2) !== n * 2
            ? 'Enter 0.5 to 20 L in 0.5 L steps.'
            : '';
        }
      },
      rate: {
        input: document.getElementById('edit-cust-rate'),
        wrap: document.getElementById('wrap-edit-rate'),
        err: document.getElementById('err-edit-rate'),
        check: function (v) {
          var n = Number(v);
          return !v || isNaN(n) || n < 10 || n > 250 ? 'Rate must be ₹10–₹250 per litre.' : '';
        }
      },
      route: {
        input: document.getElementById('edit-cust-route'),
        wrap: document.getElementById('wrap-edit-route'),
        err: document.getElementById('err-edit-route'),
        check: function (v) {
          var n = Number(v);
          return !v || isNaN(n) || n < 1 || !Number.isInteger(n) ? 'Enter route order (1 or higher).' : '';
        }
      },
      pin: {
        input: document.getElementById('edit-cust-pin'),
        wrap: document.getElementById('wrap-edit-pin'),
        err: document.getElementById('err-edit-pin'),
        check: function (v) {
          return Data.REGEX.PIN.test(v.trim()) ? '' : 'PIN must be exactly 4 digits.';
        }
      }
    };

    function validateCustomerField(key) {
      var f = custFields[key];
      return Auth.setFieldValidity(f.input, f.wrap, f.err, f.check(f.input.value));
    }

    function validateCustomerForm() {
      var allOk = true;
      Object.keys(custFields).forEach(function (k) {
        if (!validateCustomerField(k)) allOk = false;
      });
      return allOk;
    }

    function resetCustomerValidationUI() {
      Object.keys(custFields).forEach(function (k) {
        var f = custFields[k];
        f.input.classList.remove('is-invalid', 'is-valid');
        f.wrap.classList.remove('is-valid', 'is-invalid');
        f.err.textContent = '';
        f.err.classList.remove('visible');
      });
    }

    Object.keys(custFields).forEach(function (k) {
      custFields[k].input.addEventListener('input', function () { validateCustomerField(k); });
      custFields[k].input.addEventListener('blur', function () { validateCustomerField(k); });
    });

    function openCustomerModal(customer) {
      var data = Data.loadData();
      var nextRoute = data.customers.reduce(function (m, c) { return Math.max(m, Number(c.routeOrder) || 0); }, 0) + 1;
      document.getElementById('modal-customer-title').textContent = customer ? 'Edit Customer' : 'Add New Customer';
      document.getElementById('edit-cust-id').value = customer ? customer.id : '';
      custFields.name.input.value = customer ? customer.name : '';
      custFields.phone.input.value = customer ? customer.phone : '';
      custFields.email.input.value = customer ? customer.email || '' : '';
      custFields.address.input.value = customer ? customer.address : '';
      custFields.qty.input.value = customer ? customer.defaultQty : 1.0;
      custFields.rate.input.value = customer ? customer.rate : 64;
      custFields.route.input.value = customer ? customer.routeOrder : nextRoute;
      custFields.pin.input.value = customer ? customer.pin : '1234';
      resetCustomerValidationUI();
      if (customer) validateCustomerForm();
      document.getElementById('modal-customer').classList.add('open');
      custFields.name.input.focus();
    }

    document.getElementById('btn-add-customer').addEventListener('click', function () { openCustomerModal(null); });

    document.getElementById('form-admin-customer').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validateCustomerForm()) {
        showToast('Please fix the highlighted form errors.');
        return;
      }

      var res = Data.saveCustomer({
        id: document.getElementById('edit-cust-id').value || null,
        name: custFields.name.input.value,
        phone: custFields.phone.input.value,
        email: custFields.email.input.value,
        address: custFields.address.input.value,
        defaultQty: custFields.qty.input.value,
        rate: custFields.rate.input.value,
        routeOrder: custFields.route.input.value,
        pin: custFields.pin.input.value
      });

      if (!res.ok) {
        Auth.setFieldValidity(custFields.phone.input, custFields.phone.wrap, custFields.phone.err, res.error);
        return;
      }

      document.getElementById('modal-customer').classList.remove('open');
      showToast('Saved ' + res.customer.name + '.');
      renderAll();
    });

    document.getElementById('cust-search-input').addEventListener('input', function () {
      customerSearch = this.value.trim().toLowerCase();
      customerPage = 1;
      renderCustomers();
    });

    document.querySelectorAll('[data-cust-filter]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        customerFilter = chip.getAttribute('data-cust-filter');
        customerPage = 1;
        document.querySelectorAll('[data-cust-filter]').forEach(function (c) {
          c.setAttribute('aria-pressed', c === chip ? 'true' : 'false');
        });
        renderCustomers();
      });
    });

    // ----------------------------------------------------------------------
    // Billing & Print Views
    // ----------------------------------------------------------------------
    document.getElementById('admin-bill-month').addEventListener('change', function () {
      selectedBillingMonth = this.value;
      renderBilling();
    });

    document.getElementById('btn-generate-all-bills').addEventListener('click', function () {
      var res = Billing.generateBillsForMonth(selectedBillingMonth);
      showToast('Generated bills for ' + res.count + ' households.');
      renderAll();
    });

    function buildInvoiceElement(data, cust, sum, monthKey, compactScroll) {
      var wrap = document.createElement('div');
      wrap.className = 'print-invoice-block';

      var head = document.createElement('div');
      head.style.cssText = 'border-bottom:2px solid var(--border-strong);padding-bottom:0.65rem;margin-bottom:0.75rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;';
      var headLeft = document.createElement('div');
      var dairyStrong = document.createElement('strong');
      dairyStrong.textContent = data.admin.dairyName;
      headLeft.appendChild(dairyStrong);
      headLeft.appendChild(document.createElement('br'));
      var vendTxt = document.createElement('span');
      vendTxt.textContent = 'Vendor: ' + data.admin.name + ' (' + data.admin.phone + ')';
      headLeft.appendChild(vendTxt);

      var headRight = document.createElement('div');
      var mStrong = document.createElement('strong');
      mStrong.textContent = Data.formatMonthLabel(monthKey);
      headRight.appendChild(mStrong);
      headRight.appendChild(document.createElement('br'));
      var stTxt = document.createElement('span');
      stTxt.textContent =
        'Pay: ' + sum.status + ' • Weeks locked: ' + sum.lockInfo.confirmedCount + '/' + sum.lockInfo.relevantCount;
      headRight.appendChild(stTxt);

      head.appendChild(headLeft);
      head.appendChild(headRight);
      wrap.appendChild(head);

      var custLine = document.createElement('div');
      custLine.style.marginBottom = '0.75rem';
      var custStrong = document.createElement('strong');
      custStrong.textContent = cust.name + ' (' + cust.phone + ')';
      custLine.appendChild(custStrong);
      custLine.appendChild(document.createElement('br'));
      var addrSpan = document.createElement('span');
      addrSpan.className = 'muted';
      addrSpan.textContent = cust.address;
      custLine.appendChild(addrSpan);
      wrap.appendChild(custLine);

      var totalsStrip = document.createElement('div');
      totalsStrip.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.5rem;background:var(--bg-inset);padding:0.65rem;border-radius:10px;margin-bottom:0.85rem;';
      [
        ['Total Milk', sum.totalLitres + ' L'],
        ['Total Bill', Billing.formatINR(sum.totalAmount)],
        ['Balance Due', Billing.formatINR(sum.balanceDue)]
      ].forEach(function (pair) {
        var cell = document.createElement('div');
        var sm = document.createElement('small');
        sm.textContent = pair[0];
        var val = document.createElement('strong');
        val.className = 'mono';
        val.style.display = 'block';
        val.textContent = pair[1];
        cell.appendChild(sm);
        cell.appendChild(val);
        totalsStrip.appendChild(cell);
      });
      wrap.appendChild(totalsStrip);

      var tableWrap = document.createElement('div');
      tableWrap.className = 'table-wrap';
      if (compactScroll) tableWrap.style.cssText = 'max-height:250px;overflow-y:auto;';

      var table = document.createElement('table');
      table.className = compactScroll ? 'ledger-table' : 'print-table';
      var thead = document.createElement('thead');
      var hTr = document.createElement('tr');
      ['Date', 'Status', 'Litres', 'Rate', 'Amount'].forEach(function (h) {
        var th = document.createElement('th');
        th.textContent = h;
        hTr.appendChild(th);
      });
      thead.appendChild(hTr);
      table.appendChild(thead);

      var tbody = document.createElement('tbody');
      var today = Data.getTodayISO();
      var rows = sum.breakdown.days.filter(function (d) { return d.date <= today; });
      if (!rows.length) {
        tbody.appendChild(makeEmptyTableRow(5, 'lying-cow', 'No deliveries yet', ''));
      } else {
        rows.forEach(function (d) {
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('Date', formatDDMMYYYY(d.date), 'mono'));
          tr.appendChild(makeCell('Status', d.status.toUpperCase()));
          tr.appendChild(makeCell('Litres', d.litres + ' L', 'mono'));
          tr.appendChild(makeCell('Rate', '₹' + d.rate, 'mono'));
          tr.appendChild(makeCell('Amount', Billing.formatINR(d.amount), 'mono'));
          tbody.appendChild(tr);
        });
      }
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      wrap.appendChild(tableWrap);
      return wrap;
    }

    function openBillPreviewModal(customerId, monthKey) {
      var data = Data.loadData();
      var cust = data.customers.find(function (c) { return c.id === customerId; });
      if (!cust) return;
      var ledger = Billing.getCustomerLedger(data, customerId);
      var sum = ledger.monthSummaries[monthKey];

      var previewBody = document.getElementById('bill-preview-body');
      previewBody.textContent = '';
      previewBody.appendChild(buildInvoiceElement(data, cust, sum, monthKey, true));

      var printSheet = document.getElementById('print-bill-sheet');
      printSheet.textContent = '';
      var h1 = document.createElement('h1');
      h1.textContent = data.admin.dairyName + ' — Monthly Milk Bill';
      printSheet.appendChild(h1);
      printSheet.appendChild(buildInvoiceElement(data, cust, sum, monthKey, false));

      document.getElementById('btn-share-bill-wa').href = Billing.buildWhatsAppBillLink(cust, sum, data.admin.dairyName);
      document.getElementById('modal-bill-preview').classList.add('open');
    }

    document.getElementById('btn-print-bill-now').addEventListener('click', function () { global.print(); });

    document.getElementById('btn-print-all-bills').addEventListener('click', function () {
      var data = Data.loadData();
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
      var printSheet = document.getElementById('print-bill-sheet');
      printSheet.textContent = '';
      data.customers
        .filter(function (c) { return c.active; })
        .sort(function (a, b) { return a.routeOrder - b.routeOrder; })
        .forEach(function (cust) {
          var ledger = Billing.getCustomerLedger(data, cust.id, deliveryIndex);
          var sum = ledger.monthSummaries[selectedBillingMonth];
          if (sum) printSheet.appendChild(buildInvoiceElement(data, cust, sum, selectedBillingMonth, false));
        });
      global.print();
    });

    // ----------------------------------------------------------------------
    // Payment Modal + Validation + Passbook
    // ----------------------------------------------------------------------
    var payModeSelect = document.getElementById('pay-method');
    var payAmountInput = document.getElementById('pay-amount');
    var payRefInput = document.getElementById('pay-ref');

    function validatePayAmount() {
      var val = Number(payAmountInput.value);
      var msg = !payAmountInput.value || isNaN(val) || val <= 0 ? 'Amount must be greater than 0.' : '';
      return Auth.setFieldValidity(payAmountInput, document.getElementById('wrap-pay-amount'), document.getElementById('err-pay-amount'), msg);
    }

    function validatePayRef() {
      var mode = payModeSelect.value;
      var val = payRefInput.value.trim();
      var required = mode === 'UPI' || mode === 'Bank Transfer';
      var msg = '';
      if (required && !val) msg = 'Reference number is required for ' + mode + '.';
      else if (val && !Data.REGEX.REF_NO.test(val)) msg = 'Reference must be 8–22 letters/digits.';
      return Auth.setFieldValidity(payRefInput, document.getElementById('wrap-pay-ref'), document.getElementById('err-pay-ref'), msg);
    }

    function updatePaymentModeUI() {
      var mode = payModeSelect.value;
      var data = Data.loadData();
      var amt = Number(payAmountInput.value) || 0;
      document.getElementById('pay-upi-qr-box').hidden = mode !== 'UPI';
      document.getElementById('pay-card-sim-box').hidden = mode !== 'Card';
      document.getElementById('label-pay-ref').textContent =
        mode === 'UPI' || mode === 'Bank Transfer'
          ? 'Reference Number * (Required, 8–22 alphanumeric)'
          : 'Reference Number (Optional)';

      if (mode === 'UPI') {
        var qrSlot = document.getElementById('pay-upi-qr-svg');
        qrSlot.textContent = '';
        qrSlot.appendChild(Billing.createUpiQrSvg(data.admin.upiId + '|' + amt, 88));
        document.getElementById('pay-upi-id-txt').textContent = data.admin.upiId + ' • ' + Billing.formatINR(amt);
        document.getElementById('pay-upi-link').href = Billing.buildUpiDeepLink(data.admin.upiId, data.admin.dairyName, amt, 'MilkMate Payment');
      }
      validatePayRef();
    }

    payAmountInput.addEventListener('input', function () {
      validatePayAmount();
      if (payModeSelect.value === 'UPI') updatePaymentModeUI();
    });
    payRefInput.addEventListener('input', validatePayRef);
    payModeSelect.addEventListener('change', updatePaymentModeUI);

    function openPaymentModal(preselectCustId) {
      var data = Data.loadData();
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
      var select = document.getElementById('pay-customer-select');
      select.textContent = '';
      data.customers.slice().sort(function (a, b) { return a.routeOrder - b.routeOrder; }).forEach(function (c) {
        var ledger = Billing.getCustomerLedger(data, c.id, deliveryIndex);
        var opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.name + ' (Due: ' + Billing.formatINR(ledger.netBalanceDue) + ')';
        if (c.id === preselectCustId) opt.selected = true;
        select.appendChild(opt);
      });

      function prefillDue() {
        var ledger = Billing.getCustomerLedger(Data.loadData(), select.value);
        payAmountInput.value = ledger.netBalanceDue > 0 ? ledger.netBalanceDue : 500;
        validatePayAmount();
        updatePaymentModeUI();
      }

      document.getElementById('pay-date').value = Data.getTodayISO();
      payRefInput.value = '';
      document.getElementById('pay-note').value = '';
      document.getElementById('pay-card-last4').value = '';
      document.getElementById('pay-card-auth').value = '';
      select.onchange = prefillDue;
      prefillDue();
      document.getElementById('modal-payment').classList.add('open');
    }

    document.getElementById('btn-open-record-payment').addEventListener('click', function () { openPaymentModal(null); });

    document.getElementById('form-admin-payment').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validatePayAmount() || !validatePayRef()) return;
      var mode = payModeSelect.value;
      var noteVal = document.getElementById('pay-note').value.trim();
      if (mode === 'Card') {
        var last4 = document.getElementById('pay-card-last4').value.trim();
        var authC = document.getElementById('pay-card-auth').value.trim();
        if (last4 || authC) noteVal = (noteVal ? noteVal + ' • ' : '') + 'Card **' + (last4 || 'XXXX') + (authC ? ' (' + authC + ')' : '');
      }

      var res = Billing.recordPayment({
        customerId: document.getElementById('pay-customer-select').value,
        amount: payAmountInput.value,
        method: mode,
        date: document.getElementById('pay-date').value,
        referenceNo: payRefInput.value,
        month: selectedBillingMonth,
        note: noteVal
      });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      document.getElementById('modal-payment').classList.remove('open');
      showToast('Receipt ' + res.payment.receiptNo + ' issued.');
      renderAll();
    });

    function openCustomerPassbookModal(customerId) {
      var data = Data.loadData();
      var cust = data.customers.find(function (c) { return c.id === customerId; });
      if (!cust) return;
      var passbook = Billing.getCustomerPassbook(data, customerId);
      var l = passbook.ledger;

      document.getElementById('modal-passbook-title').textContent = cust.name + ' — Passbook';
      var sumEl = document.getElementById('modal-passbook-summary');
      sumEl.textContent = '';
      [
        ['Total Billed', Billing.formatINR(l.totalBilledAll)],
        ['Paid', Billing.formatINR(l.totalPaidAllTime)],
        ['Balance Due', Billing.formatINR(l.netBalanceDue)],
        ['Next Due', formatDDMMYYYY(l.nextDueDate)]
      ].forEach(function (pair) {
        var card = document.createElement('div');
        card.className = 'card';
        card.style.padding = '0.55rem 0.7rem';
        var lbl = document.createElement('div');
        lbl.className = 'muted';
        lbl.style.fontSize = '0.76rem';
        lbl.textContent = pair[0];
        var val = document.createElement('strong');
        val.className = 'mono';
        val.textContent = pair[1];
        card.appendChild(lbl);
        card.appendChild(val);
        sumEl.appendChild(card);
      });

      var tbody = document.getElementById('modal-passbook-tbody');
      tbody.textContent = '';
      if (!passbook.rows.length) {
        tbody.appendChild(makeEmptyTableRow(5, 'lying-cow', 'No passbook entries yet.', ''));
      } else {
        passbook.rows.forEach(function (r) {
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('Date', formatDDMMYYYY(r.date), 'mono'));
          tr.appendChild(makeCell('Description', r.description));
          tr.appendChild(makeCell('Debit', r.debit > 0 ? 'DR ' + Billing.formatINR(r.debit) : '—', 'mono'));
          tr.appendChild(makeCell('Credit', r.credit > 0 ? 'CR ' + Billing.formatINR(r.credit) : '—', 'mono'));
          var bal = r.runningBalance < 0 ? 'Adv ' + Billing.formatINR(Math.abs(r.runningBalance)) : Billing.formatINR(r.runningBalance);
          tr.appendChild(makeCell('Balance', bal, 'mono'));
          tbody.appendChild(tr);
        });
      }
      document.getElementById('modal-passbook').classList.add('open');
    }

    function printAdminReceipt(data, cust, payment) {
      var sheet = document.getElementById('print-bill-sheet');
      sheet.textContent = '';
      var h1 = document.createElement('h1');
      h1.textContent = data.admin.dairyName + ' — Payment Receipt';
      sheet.appendChild(h1);
      [
        'Receipt No: ' + (payment.receiptNo || payment.id),
        'Date: ' + formatDDMMYYYY(payment.date || String(payment.paidAt).slice(0, 10)),
        'Customer: ' + (cust ? cust.name + ' (' + cust.phone + ')' : payment.customerId),
        'Amount Paid: ' + Billing.formatINR(payment.amount),
        'Mode: ' + payment.method + (payment.referenceNo ? ' (Ref: ' + payment.referenceNo + ')' : ''),
        'Note: ' + (payment.note || 'Received with thanks')
      ].forEach(function (txt) {
        var p = document.createElement('p');
        p.textContent = txt;
        sheet.appendChild(p);
      });
      global.print();
    }

    var filterModeSel = document.getElementById('admin-pay-filter-mode');
    var optAllModes = document.createElement('option');
    optAllModes.value = 'all';
    optAllModes.textContent = 'All Modes';
    filterModeSel.appendChild(optAllModes);
    Data.PAYMENT_MODES.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m;
      o.textContent = m;
      filterModeSel.appendChild(o);
    });
    filterModeSel.addEventListener('change', function () { paymentFilterMode = this.value; renderPayments(); });

    var filterMonthSel = document.getElementById('admin-pay-filter-month');
    var currM = Data.getMonthKey(Data.getTodayISO());
    var optAllMonths = document.createElement('option');
    optAllMonths.value = 'all';
    optAllMonths.textContent = 'All Months';
    filterMonthSel.appendChild(optAllMonths);
    [currM, Data.shiftMonthKey(currM, -1), Data.shiftMonthKey(currM, -2)].forEach(function (m) {
      var o = document.createElement('option');
      o.value = m;
      o.textContent = Data.formatMonthLabel(m);
      filterMonthSel.appendChild(o);
    });
    filterMonthSel.addEventListener('change', function () { paymentFilterMonth = this.value; renderPayments(); });

    // Dispute Modal
    function openDisputeModal(disputeId) {
      var data = Data.loadData();
      var disp = data.disputes.find(function (d) { return d.id === disputeId; });
      if (!disp) return;
      var cust = data.customers.find(function (c) { return c.id === disp.customerId; });
      var rec = Data.findDelivery(data, disp.customerId, disp.date);

      document.getElementById('resolve-dispute-id').value = disp.id;
      var ctxBox = document.getElementById('dispute-context-box');
      ctxBox.textContent = '';

      var wrap = document.createElement('div');
      var title = document.createElement('strong');
      title.textContent = (cust ? cust.name : disp.customerId) + ' • ' + formatDDMMYYYY(disp.date);
      var noteTxt = document.createElement('div');
      noteTxt.textContent = 'Customer note: “' + disp.note + '”';
      var recTxt = document.createElement('div');
      recTxt.className = 'muted';
      recTxt.textContent = 'Current record: ' + (rec ? rec.status + ' (' + rec.litres + 'L @ ₹' + rec.rate + ')' : 'none');

      wrap.appendChild(title);
      wrap.appendChild(noteTxt);
      wrap.appendChild(recTxt);
      ctxBox.appendChild(wrap);

      document.getElementById('resolve-status').value =
        rec && (rec.status === 'skipped' || rec.status === 'holiday') ? rec.status : 'delivered';
      document.getElementById('resolve-litres').value = rec ? rec.litres : cust ? cust.defaultQty : 1;
      document.getElementById('resolve-rate').value = rec ? rec.rate : cust ? cust.rate : 64;
      document.getElementById('resolve-note').value = disp.resolutionNote || '';
      document.getElementById('modal-dispute').classList.add('open');
    }

    document.getElementById('resolve-status').addEventListener('change', function () {
      if (this.value !== 'delivered') document.getElementById('resolve-litres').value = 0;
    });

    document.getElementById('form-resolve-dispute').addEventListener('submit', function (e) {
      e.preventDefault();
      var res = Data.resolveDisputeAndCorrectRecord(
        document.getElementById('resolve-dispute-id').value,
        {
          status: document.getElementById('resolve-status').value,
          litres: document.getElementById('resolve-litres').value,
          rate: document.getElementById('resolve-rate').value,
          resolutionNote: document.getElementById('resolve-note').value
        }
      );
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      document.getElementById('modal-dispute').classList.remove('open');
      showToast('Record corrected & audit trail updated.');
      renderAll();
    });

    // ----------------------------------------------------------------------
    // Pure DOM Render Functions
    // ----------------------------------------------------------------------
    function renderHeaderAndStats(data) {
      var today = Data.getTodayISO();
      var currMonth = Data.getMonthKey(today);
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
      var activeCusts = data.customers.filter(function (c) { return c.active; });

      document.getElementById('admin-greeting-title').textContent = getGreeting('Padma');
      document.getElementById('admin-date-chip').textContent = formatDDMMYYYY(today);

      var todayLitres = 0;
      var todayRev = 0;
      var deliveredHomes = 0;
      var pendingHomes = 0;
      var holidayHomes = 0;

      activeCusts.forEach(function (cust) {
        var rec = deliveryIndex[Data.deliveryKey(cust.id, today)];
        var planned = Data.evaluateCustomerScheduleForDate(data, cust, today);
        var st = rec ? rec.status : planned.status;
        var l = rec ? Number(rec.litres) : Number(planned.litres);
        var r = rec ? Number(rec.rate) : Number(cust.rate);

        if (st === 'holiday') {
          holidayHomes += 1;
        } else if (st === 'delivered') {
          deliveredHomes += 1;
          todayLitres += l;
          todayRev += l * r;
        } else if (st === 'pending') {
          pendingHomes += 1;
          todayLitres += l;
        }
      });

      var totalPendingPay = 0;
      data.customers.forEach(function (c) {
        var l = Billing.getCustomerLedger(data, c.id, deliveryIndex);
        totalPendingPay = Billing.roundMoney(totalPendingPay + l.netBalanceDue);
      });

      var activeHolReqs = data.scheduleRules.filter(function (r) {
        return r.type === 'holiday' && r.status === 'active' && r.toDate >= today;
      }).length;

      animateStatValue(document.getElementById('stat-customers'), data.customers.length, '', '');
      animateStatValue(document.getElementById('stat-today-litres'), Billing.roundMoney(todayLitres), '', ' L');
      animateStatValue(document.getElementById('stat-today-rev'), Math.round(todayRev), '₹', '');
      animateStatValue(document.getElementById('stat-pending-pay'), Math.round(totalPendingPay), '₹', '');
      animateStatValue(document.getElementById('stat-holiday-reqs'), activeHolReqs, '', '');

      document.getElementById('dash-banner-copy').textContent =
        deliveredHomes +
        ' of ' +
        (deliveredHomes + pendingHomes) +
        ' scheduled homes delivered today (' +
        holidayHomes +
        ' paused on holiday).';

      var openDisputes = data.disputes.filter(function (d) { return d.status === 'open'; }).length;
      var pill = document.getElementById('nav-disputes-count');
      pill.hidden = openDisputes === 0;
      pill.textContent = String(openDisputes);
    }

    function renderOverviewChart(data) {
      var NS = 'http://www.w3.org/2000/svg';
      var svg = document.getElementById('overview-svg');
      var tooltip = document.getElementById('overview-tooltip');
      svg.textContent = '';
      tooltip.classList.remove('visible');

      var today = Data.getTodayISO();
      var points = [];

      if (chartMode === 'week') {
        var series = Billing.getLast7DaysLitres(data);
        points = series.map(function (pt) {
          return { label: pt.label, value: Math.round(pt.litres * 64), litres: pt.litres };
        });
      } else {
        for (var w = 3; w >= 0; w--) {
          var endISO = Data.addDaysISO(today, -(w * 7));
          var startISO = Data.addDaysISO(endISO, -6);
          var amt = 0;
          var lit = 0;
          data.deliveries.forEach(function (d) {
            if (d.date >= startISO && d.date <= endISO && d.status === 'delivered') {
              lit += Number(d.litres);
              amt += Number(d.litres) * Number(d.rate);
            }
          });
          points.push({ label: formatDDMMYYYY(startISO).slice(0, 5), value: Math.round(amt), litres: Billing.roundMoney(lit) });
        }
      }

      var W = 560;
      var H = 200;
      var padL = 44;
      var padR = 20;
      var padT = 22;
      var padB = 30;
      var plotW = W - padL - padR;
      var plotH = H - padT - padB;
      var maxV = points.reduce(function (m, p) { return Math.max(m, p.value); }, 500);

      // Gradient Def
      var defs = document.createElementNS(NS, 'defs');
      var grad = document.createElementNS(NS, 'linearGradient');
      grad.setAttribute('id', 'ov-grad');
      grad.setAttribute('x1', '0');
      grad.setAttribute('y1', '0');
      grad.setAttribute('x2', '0');
      grad.setAttribute('y2', '1');
      var s1 = document.createElementNS(NS, 'stop');
      s1.setAttribute('offset', '0%');
      s1.setAttribute('stop-color', 'var(--green-mid)');
      s1.setAttribute('stop-opacity', '0.32');
      var s2 = document.createElementNS(NS, 'stop');
      s2.setAttribute('offset', '100%');
      s2.setAttribute('stop-color', 'var(--green-mid)');
      s2.setAttribute('stop-opacity', '0.02');
      grad.appendChild(s1);
      grad.appendChild(s2);
      defs.appendChild(grad);
      svg.appendChild(defs);

      // Horizontal Grid Lines
      [0, 0.5, 1].forEach(function (ratio) {
        var y = padT + plotH * (1 - ratio);
        var line = document.createElementNS(NS, 'line');
        line.setAttribute('x1', String(padL));
        line.setAttribute('x2', String(W - padR));
        line.setAttribute('y1', String(y));
        line.setAttribute('y2', String(y));
        line.setAttribute('stroke', 'var(--border-ledger)');
        line.setAttribute('stroke-dasharray', '3 3');
        svg.appendChild(line);

        var lbl = document.createElementNS(NS, 'text');
        lbl.setAttribute('x', String(padL - 8));
        lbl.setAttribute('y', String(y + 4));
        lbl.setAttribute('text-anchor', 'end');
        lbl.setAttribute('font-size', '10');
        lbl.setAttribute('fill', 'var(--ink-muted)');
        var v = Math.round(maxV * ratio);
        lbl.textContent = v >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(v);
        svg.appendChild(lbl);
      });

      var coords = points.map(function (pt, i) {
        var x = points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
        var y = padT + plotH * (1 - pt.value / maxV);
        return { x: x, y: y, pt: pt };
      });

      // Smooth Curve Path
      var dStr = '';
      coords.forEach(function (c, i) {
        if (i === 0) dStr = 'M ' + c.x + ' ' + c.y;
        else {
          var prev = coords[i - 1];
          var cx = (prev.x + c.x) / 2;
          dStr += ' C ' + cx + ' ' + prev.y + ', ' + cx + ' ' + c.y + ', ' + c.x + ' ' + c.y;
        }
      });

      var areaStr =
        dStr +
        ' L ' +
        coords[coords.length - 1].x +
        ' ' +
        (padT + plotH) +
        ' L ' +
        coords[0].x +
        ' ' +
        (padT + plotH) +
        ' Z';

      var areaPath = document.createElementNS(NS, 'path');
      areaPath.setAttribute('d', areaStr);
      areaPath.setAttribute('fill', 'url(#ov-grad)');
      svg.appendChild(areaPath);

      var linePath = document.createElementNS(NS, 'path');
      linePath.setAttribute('d', dStr);
      linePath.setAttribute('fill', 'none');
      linePath.setAttribute('stroke', 'var(--green-deep)');
      linePath.setAttribute('stroke-width', '3');
      linePath.setAttribute('stroke-linecap', 'round');
      svg.appendChild(linePath);

      coords.forEach(function (c) {
        var xLbl = document.createElementNS(NS, 'text');
        xLbl.setAttribute('x', String(c.x));
        xLbl.setAttribute('y', String(H - 8));
        xLbl.setAttribute('text-anchor', 'middle');
        xLbl.setAttribute('font-size', '11');
        xLbl.setAttribute('fill', 'var(--ink-muted)');
        xLbl.textContent = c.pt.label;
        svg.appendChild(xLbl);

        var dot = document.createElementNS(NS, 'circle');
        dot.setAttribute('cx', String(c.x));
        dot.setAttribute('cy', String(c.y));
        dot.setAttribute('r', '6');
        dot.setAttribute('fill', 'var(--bg-card)');
        dot.setAttribute('stroke', 'var(--green-deep)');
        dot.setAttribute('stroke-width', '3');
        dot.style.cursor = 'pointer';

        function showTip() {
          tooltip.textContent = c.pt.label + ': ' + Billing.formatINR(c.pt.value) + ' (' + c.pt.litres + ' L)';
          tooltip.style.left = (c.x / W) * 100 + '%';
          tooltip.style.top = (c.y / H) * 100 + '%';
          tooltip.classList.add('visible');
        }
        dot.addEventListener('mouseenter', showTip);
        dot.addEventListener('click', showTip);
        dot.addEventListener('mouseleave', function () { tooltip.classList.remove('visible'); });
        svg.appendChild(dot);
      });
    }

    function renderRecentActivity(data) {
      var feedEl = document.getElementById('dash-recent-activity');
      feedEl.textContent = '';
      var items = [];

      data.payments.slice(0, 2).forEach(function (p) {
        var c = data.customers.find(function (x) { return x.id === p.customerId; });
        items.push({
          icon: 'can',
          title: 'Payment received from ' + (c ? c.name : 'Customer'),
          sub: Billing.formatINR(p.amount) + ' via ' + p.method + ' • ' + formatRelativeTime(p.paidAt)
        });
      });

      data.scheduleRules.slice(-2).reverse().forEach(function (r) {
        var c = data.customers.find(function (x) { return x.id === r.customerId; });
        items.push({
          icon: r.type === 'holiday' ? 'suitcase' : 'bottle',
          title: (r.type === 'holiday' ? 'Holiday: ' : 'Qty change: ') + (c ? c.name : 'Customer'),
          sub: formatDDMMYYYY(r.fromDate) + ' • ' + formatRelativeTime(r.createdAt)
        });
      });

      data.disputes.filter(function (d) { return d.status === 'open'; }).slice(0, 1).forEach(function (d) {
        var c = data.customers.find(function (x) { return x.id === d.customerId; });
        items.push({
          icon: 'cow',
          title: 'Open dispute from ' + (c ? c.name : 'Customer'),
          sub: formatDDMMYYYY(d.date) + ' • ' + formatRelativeTime(d.createdAt)
        });
      });

      if (!items.length) {
        feedEl.appendChild(Data.createEmptyState('lying-cow', 'No recent activity', 'Updates appear as routes run.'));
        return;
      }

      items.slice(0, 4).forEach(function (it) {
        var row = document.createElement('div');
        row.className = 'activity-row';
        var ico = document.createElement('div');
        ico.className = 'activity-icon';
        ico.appendChild(Data.createDairySvg(it.icon, 16, 16));

        var txt = document.createElement('div');
        var t = document.createElement('strong');
        t.style.fontSize = '0.9rem';
        t.textContent = it.title;
        var s = document.createElement('div');
        s.className = 'muted';
        s.style.fontSize = '0.8rem';
        s.textContent = it.sub;
        txt.appendChild(t);
        txt.appendChild(s);

        row.appendChild(ico);
        row.appendChild(txt);
        feedEl.appendChild(row);
      });
    }

    function renderTopCustomers(data) {
      var wrap = document.getElementById('dash-top-customers');
      wrap.textContent = '';
      var currM = Data.getMonthKey(Data.getTodayISO());
      var totals = {};
      data.deliveries.forEach(function (d) {
        if (d.date.slice(0, 7) === currM && d.status === 'delivered') {
          totals[d.customerId] = (totals[d.customerId] || 0) + Number(d.litres);
        }
      });

      var ranked = data.customers
        .map(function (c) { return { name: c.name, litres: Billing.roundMoney(totals[c.id] || 0) }; })
        .sort(function (a, b) { return b.litres - a.litres; })
        .slice(0, 5);

      var maxL = ranked.length ? Math.max(1, ranked[0].litres) : 1;
      ranked.forEach(function (r, idx) {
        var row = document.createElement('div');
        row.className = 'top-bar-row';
        var nm = document.createElement('span');
        nm.style.cssText = 'font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        nm.textContent = idx + 1 + '. ' + r.name;
        var track = document.createElement('div');
        track.className = 'top-bar-track';
        var fill = document.createElement('div');
        fill.className = 'top-bar-fill';
        fill.style.width = Math.round((r.litres / maxL) * 100) + '%';
        track.appendChild(fill);
        var val = document.createElement('strong');
        val.className = 'mono';
        val.textContent = r.litres + ' L';
        row.appendChild(nm);
        row.appendChild(track);
        row.appendChild(val);
        wrap.appendChild(row);
      });
    }

    function renderTodayDeliveries() {
      var data = Data.loadData();
      var today = Data.getTodayISO();
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
      var activeCustomers = data.customers.filter(function (c) { return c.active; }).sort(function (a, b) { return a.routeOrder - b.routeOrder; });

      var totalNeed = 0;
      var deliveredLitres = 0;
      var holidayCount = 0;
      var deliveredHomes = 0;
      var scheduledHomes = 0;

      var rows = activeCustomers.map(function (cust) {
        var rec = deliveryIndex[Data.deliveryKey(cust.id, today)];
        var planned = Data.evaluateCustomerScheduleForDate(data, cust, today);
        var status = rec ? rec.status : planned.status;
        var litres = rec ? Number(rec.litres) : Number(planned.litres);

        if (status === 'holiday') {
          holidayCount += 1;
        } else {
          scheduledHomes += 1;
          if (status === 'delivered') {
            deliveredHomes += 1;
            deliveredLitres += litres;
            totalNeed += litres;
          } else if (status === 'pending') {
            totalNeed += litres;
          }
        }
        return {
          cust: cust,
          status: status,
          litres: status === 'holiday' || status === 'skipped' ? 0 : litres || cust.defaultQty,
          note: (rec && rec.note) || planned.note
        };
      });

      var pct = scheduledHomes > 0 ? Math.round((deliveredHomes / scheduledHomes) * 100) : 100;
      var ring = document.getElementById('today-progress-ring');
      var circ = 163.36;
      ring.setAttribute('stroke-dashoffset', String(circ * (1 - pct / 100)));
      document.getElementById('today-ring-text').textContent = pct + '%';

      var maxCanH = 47;
      var fillH = Math.round((pct / 100) * maxCanH);
      var fillRect = document.getElementById('today-can-fill-rect');
      fillRect.setAttribute('y', String(65 - fillH));
      fillRect.setAttribute('height', String(fillH));

      document.getElementById('today-load-litres').textContent = Billing.roundMoney(totalNeed) + ' L';
      document.getElementById('today-load-breakdown').textContent =
        deliveredHomes + '/' + scheduledHomes + ' stops done (' + Billing.roundMoney(deliveredLitres) + ' L) • ' + holidayCount + ' paused';

      var filtered = rows.filter(function (item) {
        if (routeFilter !== 'all' && item.status !== routeFilter) return false;
        if (routeSearch) {
          var hit =
            item.cust.name.toLowerCase().indexOf(routeSearch) !== -1 ||
            item.cust.address.toLowerCase().indexOf(routeSearch) !== -1;
          if (!hit) return false;
        }
        return true;
      });

      var listEl = document.getElementById('today-route-list');
      listEl.textContent = '';

      if (!filtered.length) {
        listEl.appendChild(Data.createEmptyState('lying-cow', 'No deliveries match this filter.', 'Switch to All or clear the search box.'));
        return;
      }

      filtered.forEach(function (item) {
        var card = document.createElement('div');
        card.className = 'route-card is-' + item.status;

        var numDiv = document.createElement('div');
        numDiv.className = 'route-num';
        numDiv.textContent = '#' + item.cust.routeOrder;

        var infoDiv = document.createElement('div');
        infoDiv.className = 'route-info';
        var nameRow = document.createElement('div');
        nameRow.className = 'route-name';
        var nm = document.createElement('span');
        nm.textContent = item.cust.name;
        nameRow.appendChild(nm);

        if (item.status === 'holiday') nameRow.appendChild(makeBadge('badge-holiday', 'Paused'));
        else if (item.status === 'delivered') nameRow.appendChild(makeBadge('badge-delivered', '✓ Delivered'));
        else if (item.status === 'skipped') nameRow.appendChild(makeBadge('badge-overdue', '✕ Missed'));
        else nameRow.appendChild(makeBadge('badge-pending', '• Pending'));

        var addrDiv = document.createElement('div');
        addrDiv.className = 'route-address';
        var addrParts = [item.cust.address];
        if (item.cust.deliveryNote) addrParts.push('Note: ' + item.cust.deliveryNote);
        if (item.note) addrParts.push(item.note);
        addrDiv.textContent = addrParts.join(' • ');

        infoDiv.appendChild(nameRow);
        infoDiv.appendChild(addrDiv);

        var actionsDiv = document.createElement('div');
        actionsDiv.className = 'route-actions';

        if (item.status === 'holiday') {
          var pauseTxt = document.createElement('span');
          pauseTxt.className = 'muted';
          pauseTxt.textContent = 'Holiday (₹0)';
          actionsDiv.appendChild(pauseTxt);
        } else {
          var qtyTag = document.createElement('span');
          qtyTag.className = 'qty-tag';
          qtyTag.textContent = item.litres + ' L';
          actionsDiv.appendChild(qtyTag);

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          var isDel = item.status === 'delivered';
          delBtn.className = 'btn btn-sm ' + (isDel ? 'btn-primary' : 'btn-secondary');
          delBtn.textContent = isDel ? '✓ Delivered' : 'Delivered';
          delBtn.addEventListener('click', function () {
            Data.setTodayDeliveryStatus(item.cust.id, today, isDel ? 'pending' : 'delivered');
            renderAll();
          });

          var missBtn = document.createElement('button');
          missBtn.type = 'button';
          var isMiss = item.status === 'skipped';
          missBtn.className = 'btn btn-sm ' + (isMiss ? 'btn-danger' : 'btn-secondary');
          missBtn.textContent = isMiss ? 'Missed ✓' : 'Missed';
          missBtn.addEventListener('click', function () {
            Data.setTodayDeliveryStatus(item.cust.id, today, isMiss ? 'pending' : 'skipped');
            renderAll();
          });

          actionsDiv.appendChild(delBtn);
          actionsDiv.appendChild(missBtn);
        }

        card.appendChild(numDiv);
        card.appendChild(infoDiv);
        card.appendChild(actionsDiv);
        listEl.appendChild(card);
      });
    }

    function renderCustomers() {
      var data = Data.loadData();
      var today = Data.getTodayISO();
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);

      var enriched = data.customers
        .slice()
        .sort(function (a, b) { return a.routeOrder - b.routeOrder; })
        .map(function (c) {
          var ledger = Billing.getCustomerLedger(data, c.id, deliveryIndex);
          var rec = deliveryIndex[Data.deliveryKey(c.id, today)];
          var planned = Data.evaluateCustomerScheduleForDate(data, c, today);
          var todayStatus = rec ? rec.status : planned.status;
          return {
            cust: c,
            ledger: ledger,
            isHolidayToday: todayStatus === 'holiday',
            isPendingPay: ledger.netBalanceDue > 0,
            isOverdue: ledger.maxDaysOverdue > 0
          };
        })
        .filter(function (item) {
          if (customerFilter === 'overdue' && !item.isOverdue) return false;
          if (customerFilter === 'pending' && !item.isPendingPay) return false;
          if (customerFilter === 'holiday' && !item.isHolidayToday) return false;
          if (customerSearch) {
            var c = item.cust;
            var hit =
              c.name.toLowerCase().indexOf(customerSearch) !== -1 ||
              c.address.toLowerCase().indexOf(customerSearch) !== -1 ||
              c.phone.indexOf(customerSearch) !== -1;
            if (!hit) return false;
          }
          return true;
        });

      var totalItems = enriched.length;
      var totalPages = Math.max(1, Math.ceil(totalItems / CUSTOMERS_PER_PAGE));
      if (customerPage > totalPages) customerPage = totalPages;

      var pageSlice = showAllCustomers
        ? enriched
        : enriched.slice((customerPage - 1) * CUSTOMERS_PER_PAGE, customerPage * CUSTOMERS_PER_PAGE);

      var tbody = document.getElementById('admin-customers-tbody');
      tbody.textContent = '';

      if (!pageSlice.length) {
        tbody.appendChild(makeEmptyTableRow(7, 'lying-cow', 'No records found!', 'Try adjusting your search or add new data.'));
      } else {
        pageSlice.forEach(function (item) {
          var c = item.cust;
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('Route', '#' + c.routeOrder, 'mono'));

          var custInfo = document.createElement('div');
          var nm = document.createElement('strong');
          nm.textContent = c.name;
          var sub = document.createElement('div');
          sub.className = 'muted';
          sub.textContent = c.address + ' • ' + c.phone;
          custInfo.appendChild(nm);
          custInfo.appendChild(sub);
          tr.appendChild(makeCell('Customer', custInfo));

          tr.appendChild(makeCell('Qty & Rate', c.defaultQty + ' L @ ₹' + c.rate, 'mono'));

          var payCellNode = item.isOverdue
            ? makeBadge('badge-overdue', 'Overdue ' + item.ledger.maxDaysOverdue + 'd')
            : item.ledger.advanceCredit > 0
            ? makeBadge('badge-paid', 'Adv ' + Billing.formatINR(item.ledger.advanceCredit))
            : item.ledger.netBalanceDue === 0
            ? makeBadge('badge-paid', '✓ Paid')
            : makeBadge('badge-pending', Billing.formatINR(item.ledger.netBalanceDue) + ' due');
          tr.appendChild(makeCell('Payment', payCellNode));

          tr.appendChild(makeCell('PIN', c.pin, 'mono'));

          var statusBadge = item.isHolidayToday
            ? makeBadge('badge-holiday', 'Paused')
            : c.active
            ? makeBadge('badge-delivered', 'Active')
            : makeBadge('badge-inactive', 'Inactive');
          tr.appendChild(makeCell('Status', statusBadge));

          var actWrap = document.createElement('div');
          actWrap.style.cssText = 'display:flex;gap:0.4rem;flex-wrap:wrap;justify-content:flex-end;';

          var pbBtn = document.createElement('button');
          pbBtn.type = 'button';
          pbBtn.className = 'btn btn-secondary btn-sm';
          pbBtn.textContent = 'View';
          pbBtn.addEventListener('click', function () { openCustomerPassbookModal(c.id); });

          var editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'btn btn-secondary btn-sm';
          editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', function () { openCustomerModal(c); });

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-danger-outline btn-sm';
          delBtn.textContent = 'Delete';
          delBtn.addEventListener('click', function () {
            openConfirmModal(
              'Delete Customer?',
              'Remove ' + c.name + ' (' + c.phone + ') and their records from MilkMate?',
              'Yes, Delete',
              function () {
                var res = Data.deleteCustomer(c.id);
                if (res.ok) {
                  showToast('Deleted ' + c.name + '.');
                  renderAll();
                }
              }
            );
          });

          actWrap.appendChild(pbBtn);
          actWrap.appendChild(editBtn);
          actWrap.appendChild(delBtn);
          tr.appendChild(makeCell('Actions', actWrap));
          tbody.appendChild(tr);
        });
      }

      var pagEl = document.getElementById('customers-pagination');
      pagEl.textContent = '';
      var info = document.createElement('span');
      info.className = 'muted';
      info.textContent =
        'Showing ' + pageSlice.length + ' of ' + totalItems + ' customers' + (showAllCustomers ? ' (All)' : ' • Page ' + customerPage + '/' + totalPages);
      pagEl.appendChild(info);

      var btns = document.createElement('div');
      btns.style.cssText = 'display:flex;gap:0.4rem;flex-wrap:wrap;';
      if (!showAllCustomers && totalPages > 1) {
        var prevB = document.createElement('button');
        prevB.type = 'button';
        prevB.className = 'btn btn-secondary btn-sm';
        prevB.textContent = '◀ Prev';
        prevB.disabled = customerPage <= 1;
        prevB.addEventListener('click', function () { customerPage -= 1; renderCustomers(); });
        var nextB = document.createElement('button');
        nextB.type = 'button';
        nextB.className = 'btn btn-secondary btn-sm';
        nextB.textContent = 'Next ▶';
        nextB.disabled = customerPage >= totalPages;
        nextB.addEventListener('click', function () { customerPage += 1; renderCustomers(); });
        btns.appendChild(prevB);
        btns.appendChild(nextB);
      }
      if (totalItems > CUSTOMERS_PER_PAGE) {
        var allB = document.createElement('button');
        allB.type = 'button';
        allB.className = 'btn btn-secondary btn-sm';
        allB.textContent = showAllCustomers ? 'Paginate (15)' : 'Show All (' + totalItems + ')';
        allB.addEventListener('click', function () { showAllCustomers = !showAllCustomers; customerPage = 1; renderCustomers(); });
        btns.appendChild(allB);
      }
      pagEl.appendChild(btns);
    }

    function renderRequests() {
      var data = Data.loadData();
      var today = Data.getTodayISO();
      var rules = data.scheduleRules.slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
      var tbody = document.getElementById('admin-requests-tbody');
      tbody.textContent = '';

      if (!rules.length) {
        tbody.appendChild(makeEmptyTableRow(6, 'lying-cow', 'No schedule requests yet.', 'Holidays and quantity changes appear here.'));
        return;
      }

      rules.forEach(function (r) {
        var cust = data.customers.find(function (c) { return c.id === r.customerId; });
        var tr = document.createElement('tr');
        var custStrong = document.createElement('strong');
        custStrong.textContent = cust ? cust.name : r.customerId;
        tr.appendChild(makeCell('Customer', custStrong));

        var typeBadge =
          r.type === 'holiday'
            ? makeBadge('badge-holiday', 'Holiday')
            : r.type === 'extra_milk'
            ? makeBadge('badge-delivered', 'Extra Milk')
            : makeBadge('badge-pending', 'Quantity');
        tr.appendChild(makeCell('Type', typeBadge));

        var dateStr =
          formatDDMMYYYY(r.fromDate) +
          (r.toDate ? (r.toDate === r.fromDate ? '' : ' → ' + formatDDMMYYYY(r.toDate)) : ' onward');
        tr.appendChild(makeCell('Dates', dateStr, 'mono'));

        var detailStr = r.type === 'holiday' ? '0 L (Paused)' : r.type === 'extra_milk' ? '+' + r.litres + ' L extra' : r.litres + ' L / day';
        tr.appendChild(makeCell('Detail', detailStr, 'mono'));
        tr.appendChild(makeCell('Note', r.note || '—'));

        var stBadge =
          r.status === 'cancelled'
            ? makeBadge('badge-neutral', 'Cancelled')
            : r.fromDate > today
            ? makeBadge('badge-upcoming', 'Upcoming')
            : !r.toDate || r.toDate >= today
            ? makeBadge('badge-delivered', 'Active')
            : makeBadge('badge-neutral', 'Completed');
        tr.appendChild(makeCell('Status', stBadge));
        tbody.appendChild(tr);
      });
    }

    function renderBilling() {
      var data = Data.loadData();
      var today = Data.getTodayISO();
      var currMonth = Data.getMonthKey(today);
      var prevMonth = Data.shiftMonthKey(currMonth, -1);
      var prev2Month = Data.shiftMonthKey(currMonth, -2);
      var monthOpts = [currMonth, prevMonth, prev2Month];

      var select = document.getElementById('admin-bill-month');
      if (monthOpts.indexOf(selectedBillingMonth) === -1) selectedBillingMonth = currMonth;

      select.textContent = '';
      monthOpts.forEach(function (m) {
        var opt = document.createElement('option');
        opt.value = m;
        opt.textContent = Data.formatMonthLabel(m);
        if (m === selectedBillingMonth) opt.selected = true;
        select.appendChild(opt);
      });

      var unconfEl = document.getElementById('admin-unconfirmed-weeks');
      unconfEl.textContent = '';
      var unconfirmed = Billing.getUnconfirmedWeeklyCustomers(data, selectedBillingMonth);
      if (!unconfirmed.length) {
        unconfEl.appendChild(Data.createSuccessBanner('All active homes confirmed!', 'Every weekly statement is locked.'));
      } else {
        unconfirmed.slice(0, 6).forEach(function (u) {
          var row = document.createElement('div');
          row.className = 'activity-row';
          row.style.justifyContent = 'space-between';
          var left = document.createElement('div');
          var b = document.createElement('strong');
          b.textContent = u.customer.name;
          var sub = document.createElement('div');
          sub.className = 'muted';
          sub.textContent = 'Confirmed ' + u.lock.confirmedCount + ' / ' + u.lock.relevantCount + ' weeks';
          left.appendChild(b);
          left.appendChild(sub);
          row.appendChild(left);
          row.appendChild(
            u.lock.badgeStatus === 'Disputed'
              ? makeBadge('badge-disputed', '! Disputed')
              : makeBadge('badge-pending', '• Pending')
          );
          unconfEl.appendChild(row);
        });
      }

      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
      var tbody = document.getElementById('admin-bills-tbody');
      tbody.textContent = '';

      data.customers.slice().sort(function (a, b) { return a.routeOrder - b.routeOrder; }).forEach(function (cust) {
        var ledger = Billing.getCustomerLedger(data, cust.id, deliveryIndex);
        var sum = ledger.monthSummaries[selectedBillingMonth];
        var tr = document.createElement('tr');

        var custWrap = document.createElement('div');
        var nm = document.createElement('strong');
        nm.textContent = cust.name;
        var sub = document.createElement('div');
        sub.className = 'muted';
        sub.textContent = (sum.isGenerated ? 'Generated' : 'Live tally') + ' • ₹' + cust.rate + '/L';
        custWrap.appendChild(nm);
        custWrap.appendChild(sub);
        tr.appendChild(makeCell('Customer', custWrap));

        tr.appendChild(makeCell('Litres', sum.totalLitres + ' L', 'mono'));
        var totStrong = document.createElement('strong');
        totStrong.textContent = Billing.formatINR(sum.totalAmount);
        tr.appendChild(makeCell('Total Bill', totStrong, 'mono'));
        tr.appendChild(makeCell('Paid', Billing.formatINR(sum.paidAmount), 'mono'));
        var balStrong = document.createElement('strong');
        balStrong.textContent = Billing.formatINR(sum.balanceDue);
        tr.appendChild(makeCell('Balance', balStrong, 'mono'));

        var lockBadge =
          sum.lockInfo.badgeStatus === 'Confirmed'
            ? makeBadge('badge-confirmed', '✓ Confirmed (' + sum.lockInfo.confirmedCount + '/' + sum.lockInfo.relevantCount + ')')
            : sum.lockInfo.badgeStatus === 'Disputed'
            ? makeBadge('badge-disputed', '! Disputed')
            : sum.lockInfo.needsReapproval
            ? makeBadge('badge-pending', 'Re-approval')
            : makeBadge('badge-pending', '• Pending (' + sum.lockInfo.confirmedCount + '/' + sum.lockInfo.relevantCount + ')');
        tr.appendChild(makeCell('Weekly Lock', lockBadge));

        var payBadge =
          sum.status === 'Paid'
            ? makeBadge('badge-paid', '✓ Paid')
            : sum.status === 'Overdue'
            ? makeBadge('badge-overdue', '! Overdue (' + sum.daysOverdue + 'd)')
            : sum.status === 'Partial'
            ? makeBadge('badge-partial', '• Partial')
            : makeBadge('badge-due', '• Due');
        tr.appendChild(makeCell('Pay Status', payBadge));

        var actionWrap = document.createElement('div');
        actionWrap.style.cssText = 'display:flex;gap:0.4rem;flex-wrap:wrap;justify-content:flex-end;';
        var viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'btn btn-secondary btn-sm';
        viewBtn.textContent = 'View / PDF';
        viewBtn.addEventListener('click', function () { openBillPreviewModal(cust.id, selectedBillingMonth); });
        var waA = document.createElement('a');
        waA.className = 'btn btn-whatsapp btn-sm';
        waA.href = Billing.buildWhatsAppBillLink(cust, sum, data.admin.dairyName);
        waA.target = '_blank';
        waA.rel = 'noopener noreferrer';
        waA.textContent = 'WhatsApp';
        actionWrap.appendChild(viewBtn);
        actionWrap.appendChild(waA);
        tr.appendChild(makeCell('Share / Print', actionWrap));
        tbody.appendChild(tr);
      });
    }

    function renderAgeingBar(daysLate) {
      var bar = document.createElement('div');
      bar.className = 'ageing-bar';
      bar.title = daysLate > 0 ? daysLate + ' days overdue (0-7 | 8-15 | 16+)' : 'No overdue';
      var s1 = document.createElement('div');
      s1.className = 'age-seg' + (daysLate > 0 ? ' active-low' : '');
      var s2 = document.createElement('div');
      s2.className = 'age-seg' + (daysLate >= 8 ? ' active-mid' : '');
      var s3 = document.createElement('div');
      s3.className = 'age-seg' + (daysLate >= 16 ? ' active-high' : '');
      bar.appendChild(s1);
      bar.appendChild(s2);
      bar.appendChild(s3);
      return bar;
    }

    function renderPayments() {
      var data = Data.loadData();
      var deliveryIndex = Data.buildDeliveryIndex(data.deliveries);
      var rows = data.customers.map(function (cust) {
        return { cust: cust, ledger: Billing.getCustomerLedger(data, cust.id, deliveryIndex) };
      });

      var totBilled = 0;
      var totPaid = 0;
      var totBalance = 0;
      rows.forEach(function (r) {
        totBilled = Billing.roundMoney(totBilled + r.ledger.totalBilledAll);
        totPaid = Billing.roundMoney(totPaid + r.ledger.totalPaidAllTime);
        totBalance = Billing.roundMoney(totBalance + r.ledger.netBalanceDue);
      });

      var strip = document.getElementById('admin-pay-summary-strip');
      strip.textContent = '';
      var nextDue = Data.shiftMonthKey(Data.getMonthKey(Data.getTodayISO()), 1) + '-05';
      [
        ['Total Billed', Billing.formatINR(totBilled)],
        ['Total Collected', Billing.formatINR(totPaid)],
        ['Balance Due', Billing.formatINR(totBalance)],
        ['Next Due Date', formatDDMMYYYY(nextDue)]
      ].forEach(function (pair) {
        var card = document.createElement('div');
        card.className = 'card';
        card.style.padding = '0.85rem';
        var l = document.createElement('div');
        l.className = 'stat-lbl';
        l.textContent = pair[0];
        var v = document.createElement('div');
        v.className = 'stat-val num';
        v.style.fontSize = '1.25rem';
        v.textContent = pair[1];
        card.appendChild(l);
        card.appendChild(v);
        strip.appendChild(card);
      });

      var todayByMode = Billing.getTodayCollectedByMode(data);
      document.getElementById('admin-today-collected-total').textContent =
        'Total Today: ' + Billing.formatINR(todayByMode.total);
      var modeWrap = document.getElementById('admin-today-by-mode');
      modeWrap.textContent = '';
      Data.PAYMENT_MODES.forEach(function (m) {
        var amt = todayByMode.byMode[m] || 0;
        modeWrap.appendChild(makeBadge(amt > 0 ? 'badge-paid' : 'badge-neutral', m + ': ' + Billing.formatINR(amt)));
      });

      rows.sort(function (a, b) {
        if (b.ledger.maxDaysOverdue !== a.ledger.maxDaysOverdue) return b.ledger.maxDaysOverdue - a.ledger.maxDaysOverdue;
        return b.ledger.netBalanceDue - a.ledger.netBalanceDue;
      });

      var balBody = document.getElementById('admin-balances-tbody');
      balBody.textContent = '';

      rows.forEach(function (item) {
        var l = item.ledger;
        var tr = document.createElement('tr');

        var cWrap = document.createElement('div');
        var nm = document.createElement('strong');
        nm.textContent = item.cust.name;
        var ph = document.createElement('div');
        ph.className = 'muted';
        ph.textContent = item.cust.phone;
        cWrap.appendChild(nm);
        cWrap.appendChild(ph);
        tr.appendChild(makeCell('Customer', cWrap));

        var statusWrap = document.createElement('div');
        var stBadge =
          l.maxDaysOverdue > 0
            ? makeBadge('badge-overdue', '! Overdue ' + l.maxDaysOverdue + 'd')
            : l.netBalanceDue === 0
            ? makeBadge('badge-paid', '✓ Paid')
            : l.totalPaidAllTime > 0
            ? makeBadge('badge-partial', '• Partial')
            : makeBadge('badge-due', '• Due');
        statusWrap.appendChild(stBadge);
        if (l.maxDaysOverdue > 0) statusWrap.appendChild(renderAgeingBar(l.maxDaysOverdue));
        tr.appendChild(makeCell('Status & Ageing', statusWrap));

        var dueStrong = document.createElement('strong');
        dueStrong.textContent = Billing.formatINR(l.netBalanceDue);
        tr.appendChild(makeCell('Balance Due', dueStrong, 'mono'));

        var advNode = l.advanceCredit > 0 ? makeBadge('badge-sky', Billing.formatINR(l.advanceCredit) + ' prepaid') : '₹0';
        tr.appendChild(makeCell('Advance', advNode, 'mono'));

        var actWrap = document.createElement('div');
        actWrap.style.cssText = 'display:flex;gap:0.35rem;flex-wrap:wrap;justify-content:flex-end;';
        var pbBtn = document.createElement('button');
        pbBtn.type = 'button';
        pbBtn.className = 'btn btn-secondary btn-sm';
        pbBtn.textContent = 'Passbook';
        pbBtn.addEventListener('click', function () { openCustomerPassbookModal(item.cust.id); });

        var recBtn = document.createElement('button');
        recBtn.type = 'button';
        recBtn.className = 'btn btn-primary btn-sm';
        recBtn.textContent = 'Pay';
        recBtn.addEventListener('click', function () { openPaymentModal(item.cust.id); });
        actWrap.appendChild(pbBtn);
        actWrap.appendChild(recBtn);

        if (l.netBalanceDue > 0) {
          var remA = document.createElement('a');
          remA.className = 'btn btn-whatsapp btn-sm';
          remA.href = Billing.buildWhatsAppReminderLink(item.cust, l, data.admin.dairyName, Data.formatMonthLabel(selectedBillingMonth));
          remA.target = '_blank';
          remA.rel = 'noopener noreferrer';
          remA.textContent = 'Remind';
          actWrap.appendChild(remA);
        }
        tr.appendChild(makeCell('Actions', actWrap));
        balBody.appendChild(tr);
      });

      var filteredPayments = (data.payments || []).filter(function (p) {
        if (paymentFilterMode !== 'all' && p.method !== paymentFilterMode) return false;
        var pMonth = p.month || Data.getMonthKey(p.date || String(p.paidAt).slice(0, 10));
        if (paymentFilterMonth !== 'all' && pMonth !== paymentFilterMonth) return false;
        return true;
      });

      var payBody = document.getElementById('admin-payments-tbody');
      payBody.textContent = '';
      if (!filteredPayments.length) {
        payBody.appendChild(makeEmptyTableRow(6, 'lying-cow', 'No payments match filter.', 'Try All Modes or click + Add Payment.'));
      } else {
        filteredPayments.slice(0, 50).forEach(function (p) {
          var cust = data.customers.find(function (c) { return c.id === p.customerId; });
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('Receipt #', p.receiptNo || p.id, 'mono'));
          tr.appendChild(makeCell('Date', formatDDMMYYYY(p.date || String(p.paidAt).slice(0, 10)), 'mono'));
          var nmStrong = document.createElement('strong');
          nmStrong.textContent = cust ? cust.name : p.customerId;
          tr.appendChild(makeCell('Customer', nmStrong));

          var modeWrap = document.createElement('div');
          modeWrap.appendChild(makeBadge('badge-sky', p.method));
          if (p.referenceNo) {
            var refDiv = document.createElement('div');
            refDiv.className = 'muted mono';
            refDiv.textContent = 'Ref: ' + p.referenceNo;
            modeWrap.appendChild(refDiv);
          }
          tr.appendChild(makeCell('Mode & Ref', modeWrap));

          var amtStrong = document.createElement('strong');
          amtStrong.textContent = Billing.formatINR(p.amount);
          tr.appendChild(makeCell('Amount', amtStrong, 'mono'));

          var actWrap = document.createElement('div');
          actWrap.style.cssText = 'display:flex;gap:0.35rem;flex-wrap:wrap;justify-content:flex-end;';
          var prBtn = document.createElement('button');
          prBtn.type = 'button';
          prBtn.className = 'btn btn-secondary btn-sm';
          prBtn.textContent = 'Receipt';
          prBtn.addEventListener('click', function () { printAdminReceipt(data, cust, p); });
          actWrap.appendChild(prBtn);

          if (cust) {
            var waR = document.createElement('a');
            waR.className = 'btn btn-whatsapp btn-sm';
            waR.href = Billing.buildWhatsAppReceiptLink(cust, p, data.admin.dairyName);
            waR.target = '_blank';
            waR.rel = 'noopener noreferrer';
            waR.textContent = 'WA';
            actWrap.appendChild(waR);
          }

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-danger-outline btn-sm';
          delBtn.textContent = 'Delete';
          delBtn.addEventListener('click', function () {
            openConfirmModal(
              'Delete Payment Entry?',
              'Delete ' + (p.receiptNo || 'payment') + ' (' + Billing.formatINR(p.amount) + ')? Logged in change log.',
              'Yes, Delete',
              function () {
                Data.deletePayment(p.id);
                showToast('Payment deleted & logged.');
                renderAll();
              }
            );
          });
          actWrap.appendChild(delBtn);
          tr.appendChild(makeCell('Actions', actWrap));
          payBody.appendChild(tr);
        });
      }
    }

    function renderDisputesAndAudit() {
      var data = Data.loadData();
      var sortedDisputes = data.disputes.slice().sort(function (a, b) {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return String(b.createdAt).localeCompare(String(a.createdAt));
      });

      var dispList = document.getElementById('admin-disputes-list');
      dispList.textContent = '';

      if (!sortedDisputes.length) {
        dispList.appendChild(Data.createEmptyState('lying-cow', 'No customer disputes flagged.', 'All households agree with their tally!'));
      } else {
        sortedDisputes.forEach(function (d) {
          var cust = data.customers.find(function (c) { return c.id === d.customerId; });
          var rec = Data.findDelivery(data, d.customerId, d.date);
          var isOpen = d.status === 'open';
          var card = document.createElement('div');
          card.className = 'card';
          card.style.cssText = 'padding:0.95rem;background:var(--bg-paper);';

          var top = document.createElement('div');
          top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.45rem;';
          var left = document.createElement('div');
          var nm = document.createElement('strong');
          nm.textContent = (cust ? cust.name : d.customerId) + ' • ';
          var dt = document.createElement('span');
          dt.className = 'mono';
          dt.textContent = formatDDMMYYYY(d.date);
          left.appendChild(nm);
          left.appendChild(dt);

          top.appendChild(left);
          top.appendChild(isOpen ? makeBadge('badge-open', '! Open') : makeBadge('badge-resolved', '✓ Resolved'));

          var pNote = document.createElement('p');
          pNote.style.marginBottom = '0.45rem';
          pNote.textContent = '“' + d.note + '”';

          var recLine = document.createElement('div');
          recLine.className = 'muted';
          recLine.style.marginBottom = '0.65rem';
          recLine.textContent = 'Record on file: ' + (rec ? rec.status + ', ' + rec.litres + 'L @ ₹' + rec.rate + '/L' : 'No record');

          card.appendChild(top);
          card.appendChild(pNote);
          card.appendChild(recLine);

          if (d.resolutionNote) {
            var resDiv = document.createElement('div');
            resDiv.className = 'notice notice-info';
            resDiv.style.cssText = 'padding:0.55rem 0.75rem;margin-bottom:0.55rem;';
            resDiv.textContent = 'Resolution: ' + d.resolutionNote;
            card.appendChild(resDiv);
          }

          var actBtn = document.createElement('button');
          actBtn.type = 'button';
          actBtn.className = 'btn ' + (isOpen ? 'btn-primary' : 'btn-secondary') + ' btn-sm';
          actBtn.textContent = isOpen ? 'Review & Correct Record' : 'Edit Correction';
          actBtn.addEventListener('click', function () { openDisputeModal(d.id); });
          card.appendChild(actBtn);
          dispList.appendChild(card);
        });
      }

      var auditBody = document.getElementById('admin-audit-tbody');
      auditBody.textContent = '';
      if (!data.auditLogs.length) {
        auditBody.appendChild(makeEmptyTableRow(5, 'lying-cow', 'No edits logged yet.', ''));
      } else {
        data.auditLogs.slice(0, 50).forEach(function (a) {
          var cust = data.customers.find(function (c) { return c.id === a.customerId; });
          var tr = document.createElement('tr');
          tr.appendChild(makeCell('When', Data.formatTimestamp(a.timestamp)));
          var nm = document.createElement('strong');
          nm.textContent = cust ? cust.name : a.customerId;
          tr.appendChild(makeCell('Customer', nm));
          tr.appendChild(makeCell('Date', formatDDMMYYYY(a.date), 'mono'));
          tr.appendChild(makeCell('Change', a.before.status + ' → ' + a.after.status));
          tr.appendChild(makeCell('Reason', a.reason));
          auditBody.appendChild(tr);
        });
      }
    }

    function renderAll() {
      var data = Data.loadData();
      renderHeaderAndStats(data);
      renderOverviewChart(data);
      renderRecentActivity(data);
      renderTopCustomers(data);
      renderTodayDeliveries();
      renderCustomers();
      renderRequests();
      renderBilling();
      renderPayments();
      renderDisputesAndAudit();
    }

    renderAll();
  });
})(window);
