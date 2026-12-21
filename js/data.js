/* ==========================================================================
   MilkMate — Data Layer & LocalStorage Persistence (js/data.js)
   HACKATHON RULE 2: Plain JS arrays of objects (customers, deliveries,
                     payments, disputes, bills, weeklyStatements, scheduleRules,
                     auditLogs).
   HACKATHON RULE 4: Single saveData() / loadData() pair with JSON.stringify /
                     JSON.parse inside try/catch.
   ========================================================================== */

(function (global) {
  'use strict';

  var STORAGE_KEY = 'milkmate_db_v3';
  var THEME_KEY = 'milkmate_theme_v1';
  var CUTOFF_HOUR = 21;

  // Validation Regex Constants (Rule 1 + Part 7 + Part 8)
  var REGEX = {
    PHONE: /^[6-9]\d{9}$/,
    NAME: /^[A-Za-z][A-Za-z .'-]{1,39}$/,
    PIN: /^\d{4}$/,
    EMAIL: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    REF_NO: /^[A-Za-z0-9]{8,22}$/,
    NOTE: /^.{5,200}$/
  };

  var PAYMENT_MODES = [
    'Cash',
    'UPI',
    'Bank Transfer',
    'Card',
    'Wallet',
    'Advance / Prepaid'
  ];

  // ------------------------------------------------------------------------
  // Date Utilities (local calendar YYYY-MM-DD)
  // ------------------------------------------------------------------------
  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toISODate(dateObj) {
    return (
      dateObj.getFullYear() +
      '-' +
      pad2(dateObj.getMonth() + 1) +
      '-' +
      pad2(dateObj.getDate())
    );
  }

  function parseISODate(iso) {
    var parts = String(iso).split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0, 0);
  }

  function getTodayISO() {
    return toISODate(new Date());
  }

  function addDaysISO(iso, deltaDays) {
    var d = parseISODate(iso);
    d.setDate(d.getDate() + deltaDays);
    return toISODate(d);
  }

  function diffDaysISO(laterISO, earlierISO) {
    return Math.round((parseISODate(laterISO) - parseISODate(earlierISO)) / 86400000);
  }

  function getMonthKey(iso) {
    return String(iso).slice(0, 7);
  }

  function shiftMonthKey(monthKey, deltaMonths) {
    var parts = monthKey.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1 + deltaMonths, 1, 12, 0, 0, 0);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function getDaysInMonth(monthKey) {
    var parts = monthKey.split('-');
    return new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
  }

  function getMonthDates(monthKey) {
    var total = getDaysInMonth(monthKey);
    var dates = [];
    for (var day = 1; day <= total; day++) {
      dates.push(monthKey + '-' + pad2(day));
    }
    return dates;
  }

  /**
   * Splits a month into Sunday-aligned weeks clipped cleanly to month boundaries
   * so summing all weeks equals the exact monthly bill.
   */
  function getWeeksInMonth(monthKey) {
    var dates = getMonthDates(monthKey);
    var weeks = [];
    var currentStart = dates[0];

    for (var i = 0; i < dates.length; i++) {
      var d = dates[i];
      var dow = parseISODate(d).getDay(); // 0=Sun, 6=Sat
      if (dow === 6 || i === dates.length - 1) {
        weeks.push({
          weekIndex: weeks.length + 1,
          month: monthKey,
          fromDate: currentStart,
          toDate: d
        });
        if (i + 1 < dates.length) {
          currentStart = dates[i + 1];
        }
      }
    }
    return weeks;
  }

  function formatMonthLabel(monthKey) {
    var parts = monthKey.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1, 12);
    return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  function formatShortDate(iso) {
    if (!iso) return '—';
    return parseISODate(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function formatTimestamp(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  function makeId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function deliveryKey(customerId, dateISO) {
    return customerId + '__' + dateISO;
  }

  function billKey(customerId, monthKey) {
    return customerId + '__' + monthKey;
  }

  function weekKey(customerId, monthKey, weekIndex) {
    return customerId + '__' + monthKey + '__w' + weekIndex;
  }

  function getCutoffInfo(nowDate) {
    var now = nowDate || new Date();
    var today = toISODate(now);
    var hour = now.getHours();
    var isAfterCutoff = hour >= CUTOFF_HOUR;
    return {
      cutoffHour: CUTOFF_HOUR,
      isAfterCutoff: isAfterCutoff,
      today: today,
      earliestDate: addDaysISO(today, isAfterCutoff ? 2 : 1),
      currentHour: hour
    };
  }

  // ------------------------------------------------------------------------
  // Array Helpers
  // ------------------------------------------------------------------------
  function findDelivery(data, customerId, dateISO) {
    var list = data.deliveries || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].customerId === customerId && list[i].date === dateISO) return list[i];
    }
    return null;
  }

  function findBill(data, customerId, monthKey) {
    var list = data.bills || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].customerId === customerId && list[i].month === monthKey) return list[i];
    }
    return null;
  }

  function buildDeliveryIndex(deliveriesArray) {
    var map = Object.create(null);
    for (var i = 0; i < deliveriesArray.length; i++) {
      var rec = deliveriesArray[i];
      map[deliveryKey(rec.customerId, rec.date)] = rec;
    }
    return map;
  }

  function nextReceiptNumber(data) {
    var year = new Date().getFullYear();
    var seq = (data.receiptSeq || (data.payments ? data.payments.length : 0)) + 1;
    data.receiptSeq = seq;
    var padded = String(seq);
    while (padded.length < 4) padded = '0' + padded;
    return 'MM-' + year + '-' + padded;
  }

  // ------------------------------------------------------------------------
  // Seed 50 Customers + 60 Days Deliveries + Multi-Mode Payments + Weekly Locks
  // ------------------------------------------------------------------------
  function createSeedData() {
    var today = getTodayISO();
    var currentMonth = getMonthKey(today);
    var prevMonth = shiftMonthKey(currentMonth, -1);
    var prev2Month = shiftMonthKey(currentMonth, -2);
    var dayOfMonth = Number(today.slice(8, 10));

    var admin = {
      id: 'admin_padma',
      username: 'padma',
      password: 'milk1234',
      name: 'Padma Devi',
      dairyName: 'Padma Fresh Dairy',
      phone: '9848011223',
      upiId: 'padmadairy@upi'
    };

    var seedProfiles = [
      ['Lakshmi Reddy', 'Flat 101, Sri Sai Residency, Yanamalakuduru', 1.5, 64, 'Leave at shoe rack'],
      ['Srinivas Rao', 'H.No 4-12, Gandhi Nagar, Benz Circle', 1.0, 62, ''],
      ['Kavitha Devi', 'Flat 204, Annapurna Residency, Patamata', 2.0, 65, 'Ring bell twice'],
      ['Ramesh Babu', 'Plot 18, Kakatiya Colony, Autonagar', 1.0, 60, ''],
      ['Anitha Kumari', 'Flat 302, Green Park Apts, Moghalrajpuram', 2.0, 66, 'Keep in steel vessel'],
      ['Venkatesh Naidu', 'H.No 8-45, Temple Street, Kanuru', 1.5, 64, 'Leave at gate'],
      ['Padmavathi G', 'Flat 105, Vasavi Nilayam, Poranki', 0.5, 64, ''],
      ['Suresh Verma', 'Plot 7, Ramalayam Road, Tadigadapa', 2.5, 62, 'Morning 6 AM sharp'],
      ['Meena Sharma', 'Flat 401, Tulsi Enclave, Gurunanak Colony', 1.0, 68, ''],
      ['Harish Chandra', 'H.No 12-9, Shanti Nagar, Labbipet', 1.5, 62, ''],
      ['Swapna Goud', 'Flat 202, Lotus Villa, Currency Nagar', 1.0, 64, 'Call on arrival'],
      ['Prakash Rao', 'H.No 2-18, Old Post Office Lane, Governorpet', 1.0, 60, ''],
      ['Bhavani Shankar', 'Flat 103, Lakshmi Towers, Enikepadu', 2.0, 64, ''],
      ['Sujatha Devi', 'H.No 5-22, Subhash Colony, Gunadala', 1.5, 65, 'Leave near porch'],
      ['Nageswara Rao', 'Plot 31, Vidyadharapuram Main Rd', 3.0, 62, ''],
      ['Rajyalakshmi M', 'Flat 305, Emerald Court, Ramavarappadu', 1.0, 64, ''],
      ['Kiran Kumar', 'H.No 9-14, Bank Colony, Prasadampadu', 2.0, 66, ''],
      ['Mallikarjuna Rao', 'Flat 201, Kaveri Heights, Nidamanuru', 1.5, 64, ''],
      ['Satyavati N', 'H.No 14-6, Teachers Colony, Patamata', 0.5, 60, ''],
      ['Vamsi Krishna', 'Flat 404, Aditya Gardens, Penamaluru', 2.5, 64, 'Drop in bag'],
      ['Madhavi Latha', 'Plot 12, Gayatri Nagar, Vijayawada', 1.0, 62, ''],
      ['Subba Rao K', 'H.No 3-78, Kothapeta Main Street', 2.0, 65, ''],
      ['Sailaja Rani', 'Flat 108, Balaji Residency, Chuttugunta', 1.5, 64, ''],
      ['Sridhar Reddy', 'Plot 44, Bharathi Nagar, Ring Road', 3.0, 68, 'Buffalo milk only'],
      ['Usha Kiran', 'Flat 206, Siri Enclave, Yanamalakuduru', 1.0, 64, ''],
      ['Chandra Sekhar', 'H.No 7-19, Arundelpet 4th Line', 1.5, 62, ''],
      ['Vasundhara P', 'Flat 301, Maruthi Towers, Ashok Nagar', 2.0, 64, ''],
      ['Ravindra Babu', 'Plot 25, Revenue Colony, Siddhartha Nagar', 1.0, 60, ''],
      ['Gayathri Devi', 'H.No 6-11, Satyanarayanapuram', 1.5, 64, 'Leave at balcony door'],
      ['Mohan Krishna', 'Flat 502, Surya Residency, Ajit Singh Nagar', 2.0, 65, ''],
      ['Hemalatha V', 'H.No 11-3, Suryaraopet', 0.5, 64, ''],
      ['Gopalakrishna S', 'Plot 9, Madhura Nagar', 2.5, 62, ''],
      ['Lavanya Kumari', 'Flat 104, Narmada Apts, Moghalrajpuram', 1.0, 64, ''],
      ['Janardhan Rao', 'H.No 16-22, Hanumanpet', 2.0, 66, ''],
      ['Aruna Jyothi', 'Flat 207, Nandini Residency, Kanuru', 1.5, 64, ''],
      ['Narasimha Murthy', 'Plot 19, LIC Colony', 1.0, 60, ''],
      ['Bhavani Prasad', 'H.No 1-45, Krishnalanka', 1.5, 64, ''],
      ['Sandhya Rani', 'Flat 303, Gokul Plaza, Poranki', 2.0, 62, 'Ring bell once'],
      ['Tejaswini K', 'Plot 52, SBI Colony, Labbipet', 1.0, 68, ''],
      ['Raghuramulu B', 'H.No 10-8, Kankipadu Road', 2.5, 64, ''],
      ['Annapurna D', 'Flat 102, Swathi Residency, Gunadala', 1.5, 64, ''],
      ['Satyanarayana T', 'Plot 3, Ayodhya Nagar', 1.0, 60, ''],
      ['Sireesha G', 'Flat 209, Meghana Towers, Patamata', 2.0, 65, ''],
      ['Raghavendra Rao', 'H.No 13-17, Christurajupuram', 1.5, 64, ''],
      ['Kalyani Devi', 'Flat 402, Vaishnavi Enclave, Benz Circle', 2.0, 66, ''],
      ['Siva Prasad', 'Plot 28, Kamayyathopu', 1.0, 62, ''],
      ['Nirmala Kumari', 'H.No 15-4, Machavaram Down', 1.5, 64, ''],
      ['Srinivasa Murthy', 'Flat 306, Pavani Prestige, Tadigadapa', 3.0, 70, ''],
      ['Deepika Reddy', 'Plot 14, P&T Colony, Currency Nagar', 1.0, 64, 'Leave at gate'],
      ['Mahesh Babu R', 'Flat 203, Sri Sai Residency, Yanamalakuduru', 1.5, 64, '']
    ];

    var holidayIds = { cust_2: true, cust_18: true, cust_37: true };
    var overdueIds = { cust_3: true, cust_11: true, cust_22: true, cust_34: true, cust_45: true };
    var partialIds = { cust_6: true, cust_14: true, cust_25: true, cust_31: true, cust_40: true, cust_48: true };

    var customers = seedProfiles.map(function (p, idx) {
      var num = idx + 1;
      var id = 'cust_' + num;
      var phoneSuffix = num < 10 ? '0' + num : String(num);
      var slug = p[0].toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
      var payStatus = overdueIds[id] ? 'overdue' : partialIds[id] ? 'partial' : 'paid';

      return {
        id: id,
        name: p[0],
        phone: '98480000' + phoneSuffix,
        email: idx % 3 === 2 ? '' : slug + '@milkmate.in',
        address: p[1],
        pin: idx === 0 ? '1234' : String(1000 + ((num * 1111) % 8999)).slice(0, 4),
        defaultQty: p[2],
        rate: p[3],
        routeOrder: num,
        active: true,
        paymentStatus: payStatus,
        deliveryNote: p[4]
      };
    });
    customers[0].pin = '1234';
    customers[1].pin = '2222';
    customers[2].pin = '3333';
    customers[3].pin = '4444';
    customers[4].pin = '5555';

    var scheduleRules = [
      {
        id: 'rule_seed_1',
        customerId: 'cust_2',
        type: 'holiday',
        mode: 'range',
        fromDate: addDaysISO(today, -1),
        toDate: addDaysISO(today, 3),
        litres: 0,
        createdAt: addDaysISO(today, -3) + 'T18:10:00.000Z',
        createdBy: 'customer',
        note: 'Visiting Vijayawada',
        status: 'active'
      },
      {
        id: 'rule_seed_2',
        customerId: 'cust_18',
        type: 'holiday',
        mode: 'range',
        fromDate: addDaysISO(today, -2),
        toDate: addDaysISO(today, 2),
        litres: 0,
        createdAt: addDaysISO(today, -4) + 'T11:00:00.000Z',
        createdBy: 'customer',
        note: 'Family trip to Tirupati',
        status: 'active'
      },
      {
        id: 'rule_seed_3',
        customerId: 'cust_37',
        type: 'holiday',
        mode: 'range',
        fromDate: addDaysISO(today, -2),
        toDate: addDaysISO(today, 1),
        litres: 0,
        createdAt: addDaysISO(today, -4) + 'T15:20:00.000Z',
        createdBy: 'customer',
        note: 'Out of station',
        status: 'active'
      },
      {
        id: 'rule_seed_4',
        customerId: 'cust_6',
        type: 'holiday',
        mode: 'range',
        fromDate: addDaysISO(today, 1),
        toDate: addDaysISO(today, 4),
        litres: 0,
        createdAt: today + 'T08:15:00.000Z',
        createdBy: 'customer',
        note: 'Wedding in Guntur',
        status: 'active'
      },
      {
        id: 'rule_seed_5',
        customerId: 'cust_1',
        type: 'qty_change',
        mode: 'range',
        fromDate: addDaysISO(today, 2),
        toDate: addDaysISO(today, 4),
        litres: 2.5,
        createdAt: today + 'T07:30:00.000Z',
        createdBy: 'customer',
        note: 'Parents visiting for 3 days',
        status: 'active'
      },
      {
        id: 'rule_seed_6',
        customerId: 'cust_1',
        type: 'extra_milk',
        mode: 'range',
        fromDate: addDaysISO(today, 5),
        toDate: addDaysISO(today, 5),
        litres: 1.0,
        createdAt: today + 'T09:00:00.000Z',
        createdBy: 'customer',
        note: 'Festival puja (+1.0L extra)',
        status: 'active'
      }
    ];

    var deliveries = [];
    var deliveryMap = Object.create(null);

    function upsertSeedDelivery(cust, dateISO, status, litresOverride, note) {
      var k = deliveryKey(cust.id, dateISO);
      var existing = deliveryMap[k];
      var obj = existing || {
        id: k,
        customerId: cust.id,
        date: dateISO,
        litres: cust.defaultQty,
        rate: cust.rate,
        status: status,
        updatedAt: dateISO + 'T06:45:00.000Z',
        updatedBy: status === 'pending' ? 'system' : 'admin',
        note: note || ''
      };
      obj.status = status;
      obj.litres =
        litresOverride !== undefined
          ? litresOverride
          : status === 'delivered' || status === 'pending'
          ? cust.defaultQty
          : 0;
      obj.rate = cust.rate;
      obj.note = note !== undefined ? note : obj.note;
      if (!existing) {
        deliveryMap[k] = obj;
        deliveries.push(obj);
      }
    }

    var startSeedDate = addDaysISO(today, -59);
    var prev2First = prev2Month + '-01';
    if (prev2First < startSeedDate) startSeedDate = prev2First;
    var totalSeedDays = diffDaysISO(today, startSeedDate);

    for (var dOffset = 0; dOffset <= totalSeedDays; dOffset++) {
      var dateISO = addDaysISO(startSeedDate, dOffset);

      for (var cIdx = 0; cIdx < customers.length; cIdx++) {
        var cust = customers[cIdx];
        var matchingHol = scheduleRules.find(function (r) {
          return (
            r.customerId === cust.id &&
            r.type === 'holiday' &&
            r.status === 'active' &&
            dateISO >= r.fromDate &&
            dateISO <= r.toDate
          );
        });
        if (matchingHol) {
          upsertSeedDelivery(cust, dateISO, 'holiday', 0, matchingHol.note);
          continue;
        }

        if (dateISO < today) {
          if ((cIdx + dOffset) % 29 === 0) {
            upsertSeedDelivery(cust, dateISO, 'skipped', 0, 'Not at home');
          } else if (cust.id === 'cust_1' && dOffset === totalSeedDays - 15) {
            upsertSeedDelivery(cust, dateISO, 'holiday', 0, 'Weekend trip');
          } else {
            upsertSeedDelivery(cust, dateISO, 'delivered');
          }
        } else {
          if (cIdx < 20 && !holidayIds[cust.id]) {
            upsertSeedDelivery(cust, dateISO, 'delivered');
          } else {
            upsertSeedDelivery(cust, dateISO, 'pending');
          }
        }
      }
    }

    var openDisputeDate =
      dayOfMonth > 1 ? addDaysISO(today, dayOfMonth > 3 ? -3 : -1) : prevMonth + '-28';
    upsertSeedDelivery(customers[0], openDisputeDate, 'delivered', 2.0, 'Extra packet recorded');

    var resolvedDisputeDate = prevMonth + '-15';
    upsertSeedDelivery(customers[0], resolvedDisputeDate, 'delivered', 1.5, 'Corrected per customer note');

    function sumSeedMonth(custId, mKey) {
      var totalL = 0;
      var totalAmt = 0;
      for (var i = 0; i < deliveries.length; i++) {
        var rec = deliveries[i];
        if (rec.customerId === custId && rec.date.slice(0, 7) === mKey && rec.status === 'delivered') {
          totalL += rec.litres;
          totalAmt += rec.litres * rec.rate;
        }
      }
      return {
        totalLitres: Math.round(totalL * 100) / 100,
        totalAmount: Math.round(totalAmt * 100) / 100
      };
    }

    var bills = [];
    Object.keys(overdueIds).forEach(function (cid) {
      var s2 = sumSeedMonth(cid, prev2Month);
      bills.push({
        id: billKey(cid, prev2Month),
        customerId: cid,
        month: prev2Month,
        totalLitres: s2.totalLitres,
        totalAmount: s2.totalAmount,
        generatedAt: prevMonth + '-01T09:00:00.000Z',
        dueDate: prevMonth + '-05',
        status: 'generated'
      });
    });

    customers.forEach(function (cust) {
      var s = sumSeedMonth(cust.id, prevMonth);
      bills.push({
        id: billKey(cust.id, prevMonth),
        customerId: cust.id,
        month: prevMonth,
        totalLitres: s.totalLitres,
        totalAmount: s.totalAmount,
        generatedAt: currentMonth + '-01T09:00:00.000Z',
        dueDate: currentMonth + '-05',
        status: 'generated'
      });
    });

    // Weekly Statements & Lock (Part 7):
    // Seed prevMonth weeks as confirmed, and week 1 of currentMonth as confirmed for half the customers
    var weeklyStatements = [];
    var currWeeks = getWeeksInMonth(currentMonth);
    var prevWeeks = getWeeksInMonth(prevMonth);

    customers.forEach(function (cust, idx) {
      prevWeeks.forEach(function (w) {
        weeklyStatements.push({
          id: weekKey(cust.id, prevMonth, w.weekIndex),
          customerId: cust.id,
          month: prevMonth,
          weekIndex: w.weekIndex,
          fromDate: w.fromDate,
          toDate: w.toDate,
          status: overdueIds[cust.id] && w.weekIndex === prevWeeks.length ? 'pending' : 'confirmed',
          locked: !(overdueIds[cust.id] && w.weekIndex === prevWeeks.length),
          needsReapproval: false,
          confirmedAt: currentMonth + '-01T08:00:00.000Z'
        });
      });

      if (currWeeks.length > 0 && currWeeks[0].toDate < today && idx % 2 === 0 && idx > 0) {
        weeklyStatements.push({
          id: weekKey(cust.id, currentMonth, 1),
          customerId: cust.id,
          month: currentMonth,
          weekIndex: 1,
          fromDate: currWeeks[0].fromDate,
          toDate: currWeeks[0].toDate,
          status: 'confirmed',
          locked: true,
          needsReapproval: false,
          confirmedAt: addDaysISO(currWeeks[0].toDate, 1) + 'T09:00:00.000Z'
        });
      }
    });

    // Multi-mode Payments with MM-2026-XXXX Receipt Numbers (Part 8)
    var payments = [];
    var seqCounter = 0;
    var year = new Date().getFullYear();

    function makeSeedReceipt() {
      seqCounter += 1;
      var s = String(seqCounter);
      while (s.length < 4) s = '0' + s;
      return 'MM-' + year + '-' + s;
    }

    var modeRotation = ['UPI', 'Cash', 'Bank Transfer', 'Wallet', 'Card'];
    customers.forEach(function (cust, idx) {
      var prevB = bills.find(function (b) { return b.customerId === cust.id && b.month === prevMonth; });
      if (!prevB) return;

      var mode = modeRotation[idx % modeRotation.length];
      var refNo =
        mode === 'UPI'
          ? 'UPI' + year + '88' + (1000 + idx)
          : mode === 'Bank Transfer'
          ? 'NEFT' + year + '77' + (2000 + idx)
          : mode === 'Card'
          ? 'CARD' + (4000 + idx)
          : '';

      if (overdueIds[cust.id]) {
        if (cust.id === 'cust_3') {
          payments.push({
            id: 'pay_seed_' + cust.id,
            receiptNo: makeSeedReceipt(),
            customerId: cust.id,
            month: prev2Month,
            amount: 1000,
            method: 'Cash',
            referenceNo: '',
            paidAt: prevMonth + '-12T10:15:00.000Z',
            date: prevMonth + '-12',
            note: 'Partial cash payment'
          });
        }
      } else if (partialIds[cust.id]) {
        payments.push({
          id: 'pay_seed_' + cust.id,
          receiptNo: makeSeedReceipt(),
          customerId: cust.id,
          month: prevMonth,
          amount: Math.round(prevB.totalAmount * 0.55),
          method: mode,
          referenceNo: refNo,
          paidAt: currentMonth + '-04T18:20:00.000Z',
          date: currentMonth + '-04',
          note: 'Partial payment'
        });
      } else if (cust.id === 'cust_5') {
        payments.push({
          id: 'pay_seed_cust_5',
          receiptNo: makeSeedReceipt(),
          customerId: 'cust_5',
          month: prevMonth,
          amount: prevB.totalAmount + 1800,
          method: 'Advance / Prepaid',
          referenceNo: 'ADV' + year + '9905',
          paidAt: today + 'T09:20:00.000Z',
          date: today,
          note: 'Paid bill + ₹1,800 prepaid advance balance'
        });
      } else {
        // Seed a couple of today's collections so "Collected today by mode" shows real numbers
        var paidDate = idx === 0 || idx === 6 || idx === 9 ? today : currentMonth + '-03';
        payments.push({
          id: 'pay_seed_' + cust.id,
          receiptNo: makeSeedReceipt(),
          customerId: cust.id,
          month: prevMonth,
          amount: prevB.totalAmount,
          method: mode,
          referenceNo: refNo,
          paidAt: paidDate + 'T08:30:00.000Z',
          date: paidDate,
          note: 'Monthly bill settled'
        });
      }
    });

    var disputes = [
      {
        id: 'disp_seed_1',
        customerId: 'cust_1',
        date: openDisputeDate,
        note: 'We only took our regular 1.5L that morning, not 2.0L.',
        status: 'open',
        createdAt: addDaysISO(today, -1) + 'T19:20:00.000Z',
        resolvedAt: null,
        resolutionNote: ''
      },
      {
        id: 'disp_seed_2',
        customerId: 'cust_14',
        date: addDaysISO(today, -2),
        note: 'Marked delivered, but we were away and gate was locked.',
        status: 'open',
        createdAt: addDaysISO(today, -1) + 'T09:10:00.000Z',
        resolvedAt: null,
        resolutionNote: ''
      },
      {
        id: 'disp_seed_3',
        customerId: 'cust_1',
        date: resolvedDisputeDate,
        note: 'Bill showed 2.0L instead of 1.5L.',
        status: 'resolved',
        createdAt: prevMonth + '-16T09:00:00.000Z',
        resolvedAt: prevMonth + '-16T14:30:00.000Z',
        resolutionNote: 'Checked dairy tally book and corrected back to 1.5L.'
      }
    ];

    var auditLogs = [
      {
        id: 'audit_seed_1',
        customerId: 'cust_1',
        date: resolvedDisputeDate,
        category: 'correction',
        actor: 'Padma Devi (Admin)',
        timestamp: prevMonth + '-16T14:30:00.000Z',
        before: { status: 'delivered', litres: 2.0, rate: 64 },
        after: { status: 'delivered', litres: 1.5, rate: 64 },
        reason: 'Dispute resolved: Checked dairy tally book and corrected back to 1.5L.',
        disputeId: 'disp_seed_3'
      }
    ];

    var data = {
      version: 3,
      receiptSeq: seqCounter,
      admin: admin,
      customers: customers,
      scheduleRules: scheduleRules,
      deliveries: deliveries,
      bills: bills,
      weeklyStatements: weeklyStatements,
      payments: payments,
      disputes: disputes,
      auditLogs: auditLogs
    };

    syncAllFutureDeliveries(data, 16);
    return data;
  }

  // ------------------------------------------------------------------------
  // RULE 4: saveData() / loadData() with try/catch
  // ------------------------------------------------------------------------
  function saveData(data) {
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  function loadData() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        var seeded = createSeedData();
        saveData(seeded);
        return seeded;
      }
      var parsed = JSON.parse(raw);
      if (
        !parsed ||
        !Array.isArray(parsed.customers) ||
        !Array.isArray(parsed.deliveries) ||
        !Array.isArray(parsed.payments) ||
        !Array.isArray(parsed.disputes) ||
        !parsed.admin
      ) {
        var fresh = createSeedData();
        saveData(fresh);
        return fresh;
      }
      if (!Array.isArray(parsed.weeklyStatements)) parsed.weeklyStatements = [];
      ensureTodayRecords(parsed);
      return parsed;
    } catch (e) {
      var fallback = createSeedData();
      saveData(fallback);
      return fallback;
    }
  }

  function resetDemoData() {
    var seeded = createSeedData();
    saveData(seeded);
    return seeded;
  }

  // ------------------------------------------------------------------------
  // Schedule Rules Engine
  // ------------------------------------------------------------------------
  function evaluateCustomerScheduleForDate(data, customer, dateISO) {
    var activeRules = (data.scheduleRules || []).filter(function (r) {
      if (r.customerId !== customer.id || r.status !== 'active') return false;
      if (dateISO < r.fromDate) return false;
      if (r.toDate && dateISO > r.toDate) return false;
      return true;
    });

    var holidayRule = activeRules.find(function (r) { return r.type === 'holiday'; });
    if (holidayRule) {
      return {
        status: 'holiday',
        litres: 0,
        rate: Number(customer.rate),
        ruleId: holidayRule.id,
        note: holidayRule.note || 'Holiday'
      };
    }

    var qtyRules = activeRules
      .filter(function (r) { return r.type === 'qty_change'; })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });

    var baseLitres = qtyRules.length > 0 ? Number(qtyRules[0].litres) : Number(customer.defaultQty);
    var noteText = qtyRules.length > 0 && qtyRules[0].note ? qtyRules[0].note : '';

    var extraTotal = 0;
    activeRules
      .filter(function (r) { return r.type === 'extra_milk'; })
      .forEach(function (er) {
        extraTotal += Number(er.litres) || 0;
        if (er.note) noteText = noteText ? noteText + ' • ' + er.note : er.note;
      });

    return {
      status: 'pending',
      litres: Math.round((baseLitres + extraTotal) * 100) / 100,
      rate: Number(customer.rate),
      ruleId: qtyRules.length > 0 ? qtyRules[0].id : null,
      note: noteText
    };
  }

  function syncCustomerFutureDeliveries(data, customerId, horizonDays) {
    var customer = data.customers.find(function (c) { return c.id === customerId; });
    if (!customer) return;

    var today = getTodayISO();
    var daysAhead = horizonDays || 25;
    var index = buildDeliveryIndex(data.deliveries);

    for (var i = 0; i <= daysAhead; i++) {
      var d = addDaysISO(today, i);
      var k = deliveryKey(customerId, d);
      var existing = index[k];
      var planned = evaluateCustomerScheduleForDate(data, customer, d);

      if (!existing) {
        var created = {
          id: k,
          customerId: customerId,
          date: d,
          litres: planned.litres,
          rate: planned.rate,
          status: planned.status,
          updatedAt: new Date().toISOString(),
          updatedBy: 'system',
          note: planned.note
        };
        data.deliveries.push(created);
        index[k] = created;
      } else if (d > today) {
        if (existing.updatedBy !== 'admin' && (existing.status === 'pending' || existing.status === 'holiday')) {
          existing.litres = planned.litres;
          existing.rate = planned.rate;
          existing.status = planned.status;
          existing.note = planned.note;
          existing.updatedAt = new Date().toISOString();
        }
      } else if (d === today && existing.status === 'pending' && existing.updatedBy !== 'admin') {
        existing.rate = planned.rate;
      }
    }
  }

  function syncAllFutureDeliveries(data, horizonDays) {
    data.customers.forEach(function (c) {
      if (c.active) syncCustomerFutureDeliveries(data, c.id, horizonDays || 16);
    });
  }

  function ensureTodayRecords(data) {
    var today = getTodayISO();
    var index = buildDeliveryIndex(data.deliveries);
    var changed = false;
    data.customers.forEach(function (c) {
      if (!c.active) return;
      if (!index[deliveryKey(c.id, today)]) {
        syncCustomerFutureDeliveries(data, c.id, 16);
        changed = true;
      }
    });
    if (changed) saveData(data);
  }

  // ------------------------------------------------------------------------
  // Part 7: Weekly Statement Lock & Re-Approval Helper
  // ------------------------------------------------------------------------
  function handleLockedWeekOnEdit(data, customerId, dateISO, reasonDetail) {
    var unlockedAny = false;
    (data.weeklyStatements || []).forEach(function (ws) {
      if (ws.customerId === customerId && dateISO >= ws.fromDate && dateISO <= ws.toDate && ws.locked) {
        ws.locked = false;
        ws.status = 'pending';
        ws.needsReapproval = true;
        unlockedAny = true;
      }
    });
    if (unlockedAny) {
      data.auditLogs.unshift({
        id: makeId('audit'),
        customerId: customerId,
        date: dateISO,
        category: 'lock_reapproval',
        actor: data.admin.name + ' (Admin)',
        timestamp: new Date().toISOString(),
        before: { status: 'locked', litres: 0, rate: 0 },
        after: { status: 'needs_reapproval', litres: 0, rate: 0 },
        reason: 'Confirmed week edited (' + reasonDetail + ') — customer re-approval requested.',
        disputeId: null
      });
    }
  }

  function confirmWeeklyStatement(customerId, monthKey, weekIndex, fromDate, toDate) {
    var data = loadData();
    var id = weekKey(customerId, monthKey, weekIndex);
    var existing = data.weeklyStatements.find(function (w) { return w.id === id; });
    if (existing) {
      existing.status = 'confirmed';
      existing.locked = true;
      existing.needsReapproval = false;
      existing.confirmedAt = new Date().toISOString();
    } else {
      data.weeklyStatements.push({
        id: id,
        customerId: customerId,
        month: monthKey,
        weekIndex: weekIndex,
        fromDate: fromDate,
        toDate: toDate,
        status: 'confirmed',
        locked: true,
        needsReapproval: false,
        confirmedAt: new Date().toISOString()
      });
    }

    data.auditLogs.unshift({
      id: makeId('audit'),
      customerId: customerId,
      date: toDate,
      category: 'week_locked',
      actor: 'Customer',
      timestamp: new Date().toISOString(),
      before: { status: 'pending', litres: 0, rate: 0 },
      after: { status: 'confirmed & locked', litres: 0, rate: 0 },
      reason: 'Weekly statement (' + formatShortDate(fromDate) + ' – ' + formatShortDate(toDate) + ') confirmed & locked.',
      disputeId: null
    });

    saveData(data);
    return { ok: true };
  }

  function reportWeeklyProblem(customerId, monthKey, weekIndex, fromDate, toDate, dateISO, note) {
    var data = loadData();
    var trimmed = String(note || '').trim();
    if (!REGEX.NOTE.test(trimmed)) {
      return { ok: false, error: 'Problem note must be between 5 and 200 characters.' };
    }

    var id = weekKey(customerId, monthKey, weekIndex);
    var existing = data.weeklyStatements.find(function (w) { return w.id === id; });
    if (existing) {
      existing.status = 'disputed';
      existing.locked = false;
      existing.needsReapproval = false;
    } else {
      data.weeklyStatements.push({
        id: id,
        customerId: customerId,
        month: monthKey,
        weekIndex: weekIndex,
        fromDate: fromDate,
        toDate: toDate,
        status: 'disputed',
        locked: false,
        needsReapproval: false,
        confirmedAt: null
      });
    }

    var dispute = {
      id: makeId('disp'),
      customerId: customerId,
      date: dateISO,
      note: trimmed,
      status: 'open',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      resolutionNote: ''
    };
    data.disputes.unshift(dispute);
    saveData(data);
    return { ok: true, dispute: dispute };
  }

  // ------------------------------------------------------------------------
  // Customer Schedule & Dispute Mutations
  // ------------------------------------------------------------------------
  function addQuantityChangeRule(customerId, params) {
    var data = loadData();
    var cutoff = getCutoffInfo();
    var fromDate = params.fromDate;
    var toDate = params.mode === 'range' ? params.toDate : null;
    var litres = Number(params.litres);

    if (!fromDate || fromDate < cutoff.earliestDate) {
      return {
        ok: false,
        error: 'Changes cannot start before ' + formatShortDate(cutoff.earliestDate) + '.'
      };
    }
    if (params.mode === 'range' && (!toDate || toDate < fromDate)) {
      return { ok: false, error: 'End date must be on or after start date.' };
    }
    if (isNaN(litres) || litres < 0.5 || litres > 20 || Math.round(litres * 2) !== litres * 2) {
      return { ok: false, error: 'Quantity must be 0.5 to 20 L in 0.5 L steps.' };
    }

    var rule = {
      id: makeId('rule'),
      customerId: customerId,
      type: 'qty_change',
      mode: params.mode === 'range' ? 'range' : 'ongoing',
      fromDate: fromDate,
      toDate: toDate,
      litres: litres,
      createdAt: new Date().toISOString(),
      createdBy: params.createdBy || 'customer',
      note: (params.note || '').trim(),
      status: 'active'
    };

    data.scheduleRules.push(rule);
    syncCustomerFutureDeliveries(data, customerId, 32);
    saveData(data);
    return { ok: true, rule: rule };
  }

  function addExtraMilkRule(customerId, params) {
    var data = loadData();
    var cutoff = getCutoffInfo();
    var targetDate = params.date;
    var extraLitres = Number(params.extraLitres);

    if (!targetDate || targetDate < cutoff.earliestDate) {
      return { ok: false, error: 'Extra milk date must be on or after ' + formatShortDate(cutoff.earliestDate) + '.' };
    }
    if (isNaN(extraLitres) || extraLitres < 0.5 || extraLitres > 20 || Math.round(extraLitres * 2) !== extraLitres * 2) {
      return { ok: false, error: 'Extra quantity must be 0.5 to 20 L in 0.5 L steps.' };
    }

    var rule = {
      id: makeId('extra'),
      customerId: customerId,
      type: 'extra_milk',
      mode: 'range',
      fromDate: targetDate,
      toDate: targetDate,
      litres: extraLitres,
      createdAt: new Date().toISOString(),
      createdBy: 'customer',
      note: (params.note || '').trim() || 'Festival / Guests extra milk',
      status: 'active'
    };

    data.scheduleRules.push(rule);
    syncCustomerFutureDeliveries(data, customerId, 32);
    saveData(data);
    return { ok: true, rule: rule };
  }

  function addHolidayRule(customerId, params) {
    var data = loadData();
    var cutoff = getCutoffInfo();
    var fromDate = params.fromDate;
    var toDate = params.toDate;

    if (!fromDate || fromDate < cutoff.earliestDate) {
      return { ok: false, error: 'Holiday cannot start before ' + formatShortDate(cutoff.earliestDate) + '.' };
    }
    if (!toDate || toDate < fromDate) {
      return { ok: false, error: 'To-date must not be before From-date.' };
    }

    var mergedNote = (params.note || '').trim();
    var mergedFrom = fromDate;
    var mergedTo = toDate;
    var mergedAny = false;
    var today = getTodayISO();

    data.scheduleRules.forEach(function (r) {
      if (r.customerId !== customerId || r.type !== 'holiday' || r.status !== 'active') return;
      var overlaps = r.fromDate <= mergedTo && mergedFrom <= r.toDate;
      if (overlaps && r.fromDate > today) {
        if (r.fromDate < mergedFrom) mergedFrom = r.fromDate;
        if (r.toDate > mergedTo) mergedTo = r.toDate;
        if (r.note && !mergedNote) mergedNote = r.note;
        r.status = 'cancelled';
        mergedAny = true;
      }
    });

    var rule = {
      id: makeId('rule'),
      customerId: customerId,
      type: 'holiday',
      mode: 'range',
      fromDate: mergedFrom,
      toDate: mergedTo,
      litres: 0,
      createdAt: new Date().toISOString(),
      createdBy: params.createdBy || 'customer',
      note: mergedNote || 'Holiday pause',
      status: 'active'
    };

    data.scheduleRules.push(rule);
    syncCustomerFutureDeliveries(data, customerId, 32);
    saveData(data);
    return { ok: true, rule: rule, merged: mergedAny };
  }

  function deleteScheduleRule(customerId, ruleId) {
    var data = loadData();
    var idx = data.scheduleRules.findIndex(function (r) {
      return r.id === ruleId && r.customerId === customerId;
    });
    if (idx === -1) return { ok: false, error: 'Schedule entry not found.' };

    data.scheduleRules.splice(idx, 1);
    syncCustomerFutureDeliveries(data, customerId, 32);
    saveData(data);
    return { ok: true };
  }

  function saveCustomerDeliveryNote(customerId, noteText) {
    var data = loadData();
    var cust = data.customers.find(function (c) { return c.id === customerId; });
    if (!cust) return { ok: false, error: 'Customer not found.' };
    cust.deliveryNote = String(noteText || '').trim().slice(0, 120);
    saveData(data);
    return { ok: true, customer: cust };
  }

  function submitDispute(customerId, dateISO, note) {
    var data = loadData();
    var trimmed = (note || '').trim();
    if (!REGEX.NOTE.test(trimmed)) {
      return { ok: false, error: 'Please enter 5–200 characters describing what looks wrong.' };
    }
    var today = getTodayISO();
    if (dateISO > today) {
      return { ok: false, error: 'You can only flag past or today’s delivery records.' };
    }

    var dispute = {
      id: makeId('disp'),
      customerId: customerId,
      date: dateISO,
      note: trimmed,
      status: 'open',
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      resolutionNote: ''
    };
    data.disputes.unshift(dispute);
    saveData(data);
    return { ok: true, dispute: dispute };
  }

  // ------------------------------------------------------------------------
  // Admin Actions (with Weekly Lock Re-Approval & Payment Change Log)
  // ------------------------------------------------------------------------
  function setTodayDeliveryStatus(customerId, dateISO, newStatus) {
    var data = loadData();
    var cust = data.customers.find(function (c) { return c.id === customerId; });
    if (!cust) return { ok: false, error: 'Customer not found.' };

    var rec = findDelivery(data, customerId, dateISO);
    var planned = evaluateCustomerScheduleForDate(data, cust, dateISO);
    var before = rec
      ? { status: rec.status, litres: rec.litres, rate: rec.rate }
      : { status: 'pending', litres: planned.litres, rate: cust.rate };

    var nextLitres =
      newStatus === 'delivered'
        ? rec && rec.litres > 0 ? rec.litres : planned.litres || cust.defaultQty
        : newStatus === 'pending'
        ? planned.litres || cust.defaultQty
        : 0;

    if (!rec) {
      rec = {
        id: deliveryKey(customerId, dateISO),
        customerId: customerId,
        date: dateISO,
        litres: nextLitres,
        rate: cust.rate,
        status: newStatus,
        updatedAt: new Date().toISOString(),
        updatedBy: 'admin',
        note: ''
      };
      data.deliveries.push(rec);
    } else {
      rec.status = newStatus;
      rec.litres = nextLitres;
      rec.updatedAt = new Date().toISOString();
      rec.updatedBy = 'admin';
    }

    handleLockedWeekOnEdit(data, customerId, dateISO, 'Delivery changed to ' + newStatus);

    data.auditLogs.unshift({
      id: makeId('audit'),
      customerId: customerId,
      date: dateISO,
      category: 'delivery',
      actor: data.admin.name + ' (Admin)',
      timestamp: new Date().toISOString(),
      before: before,
      after: { status: rec.status, litres: rec.litres, rate: rec.rate },
      reason: 'Daily route status updated',
      disputeId: null
    });

    saveData(data);
    return { ok: true, record: rec };
  }

  function markAllPendingDeliveredToday(dateISO) {
    var data = loadData();
    var changedIds = [];
    var index = buildDeliveryIndex(data.deliveries);

    data.customers.forEach(function (cust) {
      if (!cust.active) return;
      var k = deliveryKey(cust.id, dateISO);
      var rec = index[k];
      var planned = evaluateCustomerScheduleForDate(data, cust, dateISO);
      var status = rec ? rec.status : planned.status;

      if (status === 'pending') {
        var nextLitres = rec && rec.litres > 0 ? rec.litres : planned.litres || cust.defaultQty;
        if (!rec) {
          rec = {
            id: k,
            customerId: cust.id,
            date: dateISO,
            litres: nextLitres,
            rate: cust.rate,
            status: 'delivered',
            updatedAt: new Date().toISOString(),
            updatedBy: 'admin',
            note: ''
          };
          data.deliveries.push(rec);
          index[k] = rec;
        } else {
          rec.status = 'delivered';
          rec.litres = nextLitres;
          rec.updatedAt = new Date().toISOString();
          rec.updatedBy = 'admin';
        }
        changedIds.push(cust.id);
      }
    });

    if (changedIds.length > 0) saveData(data);
    return { ok: true, count: changedIds.length, changedCustomerIds: changedIds };
  }

  function undoMarkAllDelivered(dateISO, customerIds) {
    if (!customerIds || !customerIds.length) return { ok: false };
    var data = loadData();
    var set = Object.create(null);
    customerIds.forEach(function (id) { set[id] = true; });

    data.deliveries.forEach(function (rec) {
      if (rec.date === dateISO && set[rec.customerId] && rec.status === 'delivered') {
        rec.status = 'pending';
        rec.updatedAt = new Date().toISOString();
      }
    });
    saveData(data);
    return { ok: true };
  }

  function resolveDisputeAndCorrectRecord(disputeId, updates) {
    var data = loadData();
    var dispute = data.disputes.find(function (d) { return d.id === disputeId; });
    if (!dispute) return { ok: false, error: 'Dispute not found.' };
    var cust = data.customers.find(function (c) { return c.id === dispute.customerId; });
    if (!cust) return { ok: false, error: 'Customer not found.' };

    var rec = findDelivery(data, dispute.customerId, dispute.date);
    var before = rec
      ? { status: rec.status, litres: rec.litres, rate: rec.rate }
      : { status: 'pending', litres: 0, rate: cust.rate };

    var nextStatus = updates.status;
    var nextLitres = nextStatus === 'delivered' ? Number(updates.litres) : 0;
    var nextRate = Number(updates.rate);
    var resolutionNote = (updates.resolutionNote || '').trim() || 'Corrected by Padma';

    if (nextStatus === 'delivered' && (isNaN(nextLitres) || nextLitres <= 0)) {
      return { ok: false, error: 'Delivered litres must be greater than 0.' };
    }
    if (isNaN(nextRate) || nextRate <= 0) {
      return { ok: false, error: 'Rate must be greater than 0.' };
    }

    if (!rec) {
      rec = {
        id: deliveryKey(dispute.customerId, dispute.date),
        customerId: dispute.customerId,
        date: dispute.date,
        litres: nextLitres,
        rate: nextRate,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
        updatedBy: 'admin',
        note: resolutionNote
      };
      data.deliveries.push(rec);
    } else {
      rec.status = nextStatus;
      rec.litres = nextLitres;
      rec.rate = nextRate;
      rec.updatedAt = new Date().toISOString();
      rec.updatedBy = 'admin';
      rec.note = resolutionNote;
    }

    dispute.status = 'resolved';
    dispute.resolvedAt = new Date().toISOString();
    dispute.resolutionNote = resolutionNote;

    // Reset disputed/locked week to pending re-approval if edited
    (data.weeklyStatements || []).forEach(function (ws) {
      if (ws.customerId === dispute.customerId && dispute.date >= ws.fromDate && dispute.date <= ws.toDate) {
        if (ws.locked || ws.status === 'disputed') {
          ws.locked = false;
          ws.status = 'pending';
          ws.needsReapproval = true;
        }
      }
    });

    data.auditLogs.unshift({
      id: makeId('audit'),
      customerId: dispute.customerId,
      date: dispute.date,
      category: 'correction',
      actor: data.admin.name + ' (Admin)',
      timestamp: new Date().toISOString(),
      before: before,
      after: { status: rec.status, litres: rec.litres, rate: rec.rate },
      reason: 'Dispute resolved: ' + resolutionNote,
      disputeId: dispute.id
    });

    saveData(data);
    return { ok: true, dispute: dispute, record: rec };
  }

  function saveCustomer(customerInput) {
    var data = loadData();
    var phone = String(customerInput.phone || '').trim();
    var pin = String(customerInput.pin || '').trim();
    var name = String(customerInput.name || '').trim();
    var email = String(customerInput.email || '').trim();
    var address = String(customerInput.address || '').trim();
    var defaultQty = Number(customerInput.defaultQty);
    var rate = Number(customerInput.rate);
    var routeOrder = Number(customerInput.routeOrder);

    if (!REGEX.NAME.test(name)) return { ok: false, error: 'Enter a valid name (2–40 letters).' };
    if (!REGEX.PHONE.test(phone)) return { ok: false, error: 'Phone must be 10 digits starting with 6–9.' };
    if (email && !REGEX.EMAIL.test(email)) return { ok: false, error: 'Enter a valid email address.' };
    if (!REGEX.PIN.test(pin)) return { ok: false, error: 'PIN must be exactly 4 digits.' };
    if (!address) return { ok: false, error: 'Address / Flat is required.' };
    if (isNaN(defaultQty) || defaultQty < 0.5 || defaultQty > 20 || Math.round(defaultQty * 2) !== defaultQty * 2) {
      return { ok: false, error: 'Quantity must be between 0.5L and 20L in 0.5L steps.' };
    }
    if (isNaN(rate) || rate < 10) return { ok: false, error: 'Rate per litre must be at least ₹10.' };
    if (isNaN(routeOrder) || routeOrder < 1) return { ok: false, error: 'Route order must be 1 or higher.' };

    var duplicate = data.customers.find(function (c) {
      return c.phone === phone && c.id !== customerInput.id;
    });
    if (duplicate) {
      return { ok: false, error: 'Another customer already uses this phone number.' };
    }

    var customer;
    if (customerInput.id) {
      customer = data.customers.find(function (c) { return c.id === customerInput.id; });
      if (!customer) return { ok: false, error: 'Customer not found.' };
      customer.name = name;
      customer.phone = phone;
      customer.email = email;
      customer.pin = pin;
      customer.address = address;
      customer.defaultQty = defaultQty;
      customer.rate = rate;
      customer.routeOrder = routeOrder;
      if (typeof customerInput.active === 'boolean') customer.active = customerInput.active;
    } else {
      customer = {
        id: makeId('cust'),
        name: name,
        phone: phone,
        email: email,
        address: address,
        pin: pin,
        defaultQty: defaultQty,
        rate: rate,
        routeOrder: routeOrder,
        active: true,
        paymentStatus: 'paid',
        deliveryNote: ''
      };
      data.customers.push(customer);
    }

    if (customer.active) syncCustomerFutureDeliveries(data, customer.id, 32);
    saveData(data);
    return { ok: true, customer: customer };
  }

  function deleteCustomer(customerId) {
    var data = loadData();
    var idx = data.customers.findIndex(function (c) { return c.id === customerId; });
    if (idx === -1) return { ok: false, error: 'Customer not found.' };

    var removed = data.customers.splice(idx, 1)[0];
    data.scheduleRules = data.scheduleRules.filter(function (r) { return r.customerId !== customerId; });
    data.deliveries = data.deliveries.filter(function (d) { return d.customerId !== customerId; });
    data.bills = data.bills.filter(function (b) { return b.customerId !== customerId; });
    data.weeklyStatements = data.weeklyStatements.filter(function (w) { return w.customerId !== customerId; });
    data.payments = data.payments.filter(function (p) { return p.customerId !== customerId; });
    data.disputes = data.disputes.filter(function (d) { return d.customerId !== customerId; });
    saveData(data);
    return { ok: true, customer: removed };
  }

  function toggleCustomerActive(customerId) {
    var data = loadData();
    var customer = data.customers.find(function (c) { return c.id === customerId; });
    if (!customer) return { ok: false, error: 'Customer not found.' };
    customer.active = !customer.active;
    if (customer.active) syncCustomerFutureDeliveries(data, customer.id, 32);
    saveData(data);
    return { ok: true, customer: customer };
  }

  /**
   * Part 8: Admin deletes a wrongly entered payment AND logs it in auditLogs (never silent).
   */
  function deletePayment(paymentId) {
    var data = loadData();
    var idx = data.payments.findIndex(function (p) { return p.id === paymentId; });
    if (idx === -1) return { ok: false, error: 'Payment not found.' };
    var removed = data.payments.splice(idx, 1)[0];

    data.auditLogs.unshift({
      id: makeId('audit'),
      customerId: removed.customerId,
      date: removed.date || String(removed.paidAt).slice(0, 10),
      category: 'payment_deleted',
      actor: data.admin.name + ' (Admin)',
      timestamp: new Date().toISOString(),
      before: { status: removed.method + ' (' + (removed.receiptNo || 'Payment') + ')', litres: removed.amount, rate: 1 },
      after: { status: 'deleted', litres: 0, rate: 1 },
      reason:
        'Deleted payment entry ' +
        (removed.receiptNo || removed.id) +
        ' of ₹' +
        removed.amount +
        ' (' +
        removed.method +
        ').',
      disputeId: null
    });

    saveData(data);
    return { ok: true, payment: removed };
  }

  // ------------------------------------------------------------------------
  // Theme Helpers (delegates to shared js/theme.js when loaded)
  // ------------------------------------------------------------------------
  function applySavedTheme() {
    if (global.MilkMate && global.MilkMate.Theme) {
      var pref = global.MilkMate.Theme.getPreferredTheme();
      global.MilkMate.Theme.applyTheme(pref, false);
      return pref === 'dark';
    }
    var saved = global.localStorage.getItem(THEME_KEY);
    var dark = saved === 'dark' || (!saved && global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    return dark;
  }

  function bindThemeToggle(btnId) {
    if (global.MilkMate && global.MilkMate.Theme) {
      global.MilkMate.Theme.bindToggle(btnId);
      return;
    }
  }

  // ------------------------------------------------------------------------
  // Consistent 2px Line SVG Factory (No Emoji Icons)
  // ------------------------------------------------------------------------
  function createDairySvg(kind, w, h) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', String(w || 28));
    svg.setAttribute('height', String(h || 28));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    function addPath(d, strokeColor) {
      var p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      if (strokeColor) p.setAttribute('stroke', strokeColor);
      svg.appendChild(p);
    }

    if (kind === 'bottle') {
      addPath('M9 3h6v3l2 3v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l2-3V3Z');
      addPath('M8.5 3h7');
      addPath('M7 14c2-1 4 1 6 0s3-1 4 0');
    } else if (kind === 'can') {
      addPath('M8 3h8l1 3H7l1-3Z');
      addPath('M7 6h10l1 4v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9l1-4Z');
      addPath('M6 10c-1.5 0-2 1-2 2.5S4.5 15 6 15');
    } else if (kind === 'glass') {
      addPath('M6 4h12l-1.5 16a1.5 1.5 0 0 1-1.5 1.3H9A1.5 1.5 0 0 1 7.5 20L6 4Z');
      addPath('M7 11c2-.8 3.5.8 5 0s3.2-.8 5 0');
    } else if (kind === 'cow') {
      svg.setAttribute('viewBox', '0 0 40 28');
      addPath('M6 12c0-3 2-5 6-5h12c3 0 6 2 6 6v5h-3v6h-3v-6H13v6h-3v-6H7l-1-6Z');
      addPath('M30 10l4-2 2 4-3 3');
      addPath('M31 7c0-2 1-3 2-3');
      addPath('M6 12l-3 3');
    } else if (kind === 'lying-cow') {
      // Lying cow on grass (from ref-ui-sheet empty state)
      svg.setAttribute('viewBox', '0 0 96 56');
      addPath('M6 46 Q 48 40, 90 46', 'var(--green-leaf)');
      addPath('M18 42 C18 30, 28 24, 48 24 C60 24, 68 28, 70 36 L74 42 Z');
      addPath('M64 26 L76 20 L82 28 L74 34');
      addPath('M68 20 C68 16, 70 15, 72 15');
      addPath('M26 42 L34 42 M54 42 L62 42');
      addPath('M34 30 C37 28, 42 32, 39 36 C36 39, 32 34, 34 30 Z');
      addPath('M48 28 C52 27, 56 31, 52 35 C49 37, 46 31, 48 28 Z');
    } else if (kind === 'success-leaves') {
      svg.setAttribute('viewBox', '0 0 64 48');
      addPath('M12 36 C12 24, 22 20, 26 32', 'var(--green-leaf)');
      addPath('M52 36 C52 24, 42 20, 38 32', 'var(--green-leaf)');
      var circle = document.createElementNS(NS, 'circle');
      circle.setAttribute('cx', '32');
      circle.setAttribute('cy', '24');
      circle.setAttribute('r', '14');
      circle.setAttribute('fill', 'var(--green-deep)');
      circle.setAttribute('stroke', 'none');
      svg.appendChild(circle);
      addPath('M25 24 L30 29 L39 19', '#FFFFFF');
    } else if (kind === 'suitcase') {
      addPath('M4 8h16v12H4z');
      addPath('M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3');
      addPath('M4 13h16');
    } else if (kind === 'cycle') {
      addPath('M5 17a3 3 0 1 0 0 .01Z');
      addPath('M19 17a3 3 0 1 0 0 .01Z');
      addPath('M8 17l4-7h4l3 7');
      addPath('M12 10L9 7H7');
      addPath('M16 7h2.5');
    } else if (kind === 'leaf') {
      addPath('M17 4C9 4 5 10 5 18c8 0 14-4 14-12 0-.8-.7-2-2-2Z');
      addPath('M5 18c4-4 8-7 12-10');
    }
    return svg;
  }

  function createEmptyState(iconKind, titleText, subText) {
    var box = document.createElement('div');
    box.className = 'empty-state';
    var kind = iconKind === 'cow' ? 'lying-cow' : iconKind || 'lying-cow';
    box.appendChild(createDairySvg(kind, kind === 'lying-cow' ? 88 : 38, kind === 'lying-cow' ? 52 : 38));
    var title = document.createElement('strong');
    title.textContent = titleText;
    box.appendChild(title);
    if (subText) {
      var sub = document.createElement('span');
      sub.className = 'muted';
      sub.textContent = subText;
      box.appendChild(sub);
    }
    return box;
  }

  function createSuccessBanner(titleText, subText) {
    var box = document.createElement('div');
    box.className = 'success-state';
    box.appendChild(createDairySvg('success-leaves', 58, 44));
    var title = document.createElement('strong');
    title.textContent = titleText;
    box.appendChild(title);
    if (subText) {
      var sub = document.createElement('span');
      sub.className = 'muted';
      sub.textContent = subText;
      box.appendChild(sub);
    }
    return box;
  }

  global.MilkMate = global.MilkMate || {};
  global.MilkMate.Data = {
    STORAGE_KEY: STORAGE_KEY,
    CUTOFF_HOUR: CUTOFF_HOUR,
    REGEX: REGEX,
    PAYMENT_MODES: PAYMENT_MODES,
    toISODate: toISODate,
    parseISODate: parseISODate,
    getTodayISO: getTodayISO,
    addDaysISO: addDaysISO,
    diffDaysISO: diffDaysISO,
    getMonthKey: getMonthKey,
    shiftMonthKey: shiftMonthKey,
    getDaysInMonth: getDaysInMonth,
    getMonthDates: getMonthDates,
    getWeeksInMonth: getWeeksInMonth,
    formatMonthLabel: formatMonthLabel,
    formatShortDate: formatShortDate,
    formatTimestamp: formatTimestamp,
    makeId: makeId,
    deliveryKey: deliveryKey,
    billKey: billKey,
    weekKey: weekKey,
    getCutoffInfo: getCutoffInfo,
    findDelivery: findDelivery,
    findBill: findBill,
    buildDeliveryIndex: buildDeliveryIndex,
    nextReceiptNumber: nextReceiptNumber,
    saveData: saveData,
    loadData: loadData,
    saveState: saveData,
    loadState: loadData,
    resetDemoData: resetDemoData,
    evaluateCustomerScheduleForDate: evaluateCustomerScheduleForDate,
    syncCustomerFutureDeliveries: syncCustomerFutureDeliveries,
    confirmWeeklyStatement: confirmWeeklyStatement,
    reportWeeklyProblem: reportWeeklyProblem,
    addQuantityChangeRule: addQuantityChangeRule,
    addExtraMilkRule: addExtraMilkRule,
    addHolidayRule: addHolidayRule,
    deleteScheduleRule: deleteScheduleRule,
    saveCustomerDeliveryNote: saveCustomerDeliveryNote,
    submitDispute: submitDispute,
    setTodayDeliveryStatus: setTodayDeliveryStatus,
    markAllPendingDeliveredToday: markAllPendingDeliveredToday,
    undoMarkAllDelivered: undoMarkAllDelivered,
    resolveDisputeAndCorrectRecord: resolveDisputeAndCorrectRecord,
    saveCustomer: saveCustomer,
    deleteCustomer: deleteCustomer,
    toggleCustomerActive: toggleCustomerActive,
    deletePayment: deletePayment,
    applySavedTheme: applySavedTheme,
    bindThemeToggle: bindThemeToggle,
    createDairySvg: createDairySvg,
    createEmptyState: createEmptyState,
    createSuccessBanner: createSuccessBanner
  };
})(window);
