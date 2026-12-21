/* ==========================================================================
   MilkMate — Interactive Authentication & Regex Validation (js/auth.js)
   PART 1: Sliding pill switch, horizontal cross-fade, milk-ripple + fill-wipe
   transition, 6–10px desktop parallax, shake on error, regex validation.
   ========================================================================== */

(function (global) {
  'use strict';

  var SESSION_KEY = 'milkmate_session_v1';
  var Data = global.MilkMate.Data;

  function getSession() {
    try {
      var raw = global.localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(sessionObj) {
    global.localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
  }

  function logout(redirectToLogin) {
    global.localStorage.removeItem(SESSION_KEY);
    if (redirectToLogin !== false) {
      global.location.href = 'index.html';
    }
  }

  function setFieldValidity(inputEl, wrapEl, errEl, errorMsg) {
    if (!inputEl || !wrapEl || !errEl) return true;
    if (errorMsg) {
      inputEl.classList.add('is-invalid');
      inputEl.classList.remove('is-valid');
      wrapEl.classList.add('is-invalid');
      wrapEl.classList.remove('is-valid');
      errEl.textContent = errorMsg;
      errEl.classList.add('visible');
      return false;
    }
    inputEl.classList.remove('is-invalid');
    inputEl.classList.add('is-valid');
    wrapEl.classList.remove('is-invalid');
    wrapEl.classList.add('is-valid');
    errEl.textContent = '';
    errEl.classList.remove('visible');
    return true;
  }

  function loginCustomer(phoneInput, pinInput) {
    var data = Data.loadData();
    var cleanPhone = String(phoneInput || '').trim();
    var cleanPin = String(pinInput || '').trim();

    if (!Data.REGEX.PHONE.test(cleanPhone)) {
      return { ok: false, error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' };
    }
    if (!Data.REGEX.PIN.test(cleanPin)) {
      return { ok: false, error: 'PIN must be exactly 4 digits.' };
    }

    var customer = data.customers.find(function (c) {
      return c.phone === cleanPhone && c.pin === cleanPin;
    });

    if (!customer) {
      return { ok: false, error: 'Phone number or PIN did not match.' };
    }
    if (!customer.active) {
      return { ok: false, error: 'Your account is currently paused/inactive. Please contact Padma.' };
    }

    var session = {
      role: 'customer',
      userId: customer.id,
      name: customer.name,
      loggedInAt: new Date().toISOString()
    };
    setSession(session);
    return { ok: true, session: session };
  }

  function loginAdmin(usernameInput, passwordInput) {
    var data = Data.loadData();
    var user = String(usernameInput || '').trim().toLowerCase();
    var pass = String(passwordInput || '');

    if (!user || !pass) {
      return { ok: false, error: 'Enter both username and password.' };
    }
    if (
      user !== String(data.admin.username).toLowerCase() ||
      pass !== String(data.admin.password)
    ) {
      return { ok: false, error: 'Invalid admin username or password.' };
    }

    var session = {
      role: 'admin',
      userId: data.admin.id,
      name: data.admin.name,
      loggedInAt: new Date().toISOString()
    };
    setSession(session);
    return { ok: true, session: session };
  }

  function requireRole(expectedRole) {
    var session = getSession();
    if (!session || session.role !== expectedRole) {
      global.location.replace('index.html');
      return null;
    }

    if (expectedRole === 'customer') {
      var data = Data.loadData();
      var cust = data.customers.find(function (c) {
        return c.id === session.userId && c.active;
      });
      if (!cust) {
        logout(true);
        return null;
      }
    }
    return session;
  }

  function spawnSplashRipple(btn, clientX, clientY) {
    if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var rect = btn.getBoundingClientRect();
    var ripple = document.createElement('span');
    ripple.className = 'splash-ripple';
    var size = Math.max(rect.width, rect.height) * 0.5;
    ripple.style.width = size + 'px';
    ripple.style.height = size + 'px';
    ripple.style.left = (clientX ? clientX - rect.left : rect.width / 2) - size / 2 + 'px';
    ripple.style.top = (clientY ? clientY - rect.top : rect.height / 2) - size / 2 + 'px';
    btn.appendChild(ripple);
    setTimeout(function () {
      if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
    }, 550);
  }

  function navigateWithMilkWipe(targetHref) {
    var wipe = document.getElementById('milk-fill-wipe');
    var reduced =
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!wipe || reduced) {
      global.location.href = targetHref;
      return;
    }
    wipe.classList.add('active');
    setTimeout(function () {
      global.location.href = targetHref;
    }, 340);
  }

  // ------------------------------------------------------------------------
  // Interactive Landing Login Page (index.html)
  // ------------------------------------------------------------------------
  function initLandingPage() {
    Data.applySavedTheme();
    Data.bindThemeToggle('btn-theme-toggle');

    var roleSwitch = document.getElementById('role-switch');
    var tabCustomer = document.getElementById('tab-customer');
    var tabAdmin = document.getElementById('tab-admin');
    var formCustomer = document.getElementById('form-customer-login');
    var formAdmin = document.getElementById('form-admin-login');
    var glassCard = document.getElementById('auth-glass-card');
    var headingEl = document.getElementById('auth-card-heading');
    var subEl = document.getElementById('auth-card-sub');
    var errBox = document.getElementById('login-error');
    var errText = document.getElementById('login-error-text');

    if (!tabCustomer || !tabAdmin || !formCustomer || !formAdmin) return;

    Data.loadData();

    var phoneInput = document.getElementById('cust-phone');
    var phoneWrap = document.getElementById('wrap-cust-phone');
    var phoneErr = document.getElementById('err-cust-phone');
    var pinInput = document.getElementById('cust-pin');
    var pinWrap = document.getElementById('wrap-cust-pin');
    var pinErr = document.getElementById('err-cust-pin');

    var adminUser = document.getElementById('admin-username');
    var adminUserWrap = document.getElementById('wrap-admin-username');
    var adminUserErr = document.getElementById('err-admin-username');
    var adminPass = document.getElementById('admin-password');
    var adminPassWrap = document.getElementById('wrap-admin-password');
    var adminPassErr = document.getElementById('err-admin-password');

    function triggerShake() {
      if (!glassCard) return;
      if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      glassCard.classList.remove('is-shaking');
      void glassCard.offsetWidth;
      glassCard.classList.add('is-shaking');
    }

    function showError(msg) {
      errText.textContent = msg;
      errBox.classList.add('visible');
      triggerShake();
    }

    function clearError() {
      errBox.classList.remove('visible');
      errText.textContent = '';
    }

    function validateCustPhone() {
      var msg = Data.REGEX.PHONE.test(phoneInput.value.trim())
        ? ''
        : 'Enter 10 digits starting with 6, 7, 8, or 9.';
      return setFieldValidity(phoneInput, phoneWrap, phoneErr, msg);
    }

    function validateCustPin() {
      var msg = Data.REGEX.PIN.test(pinInput.value.trim()) ? '' : 'PIN must be exactly 4 digits.';
      return setFieldValidity(pinInput, pinWrap, pinErr, msg);
    }

    function validateAdminUsername() {
      var msg = adminUser.value.trim().length >= 2 ? '' : 'Enter admin username.';
      return setFieldValidity(adminUser, adminUserWrap, adminUserErr, msg);
    }

    function validateAdminPassword() {
      var msg = adminPass.value.length >= 4 ? '' : 'Enter password (at least 4 characters).';
      return setFieldValidity(adminPass, adminPassWrap, adminPassErr, msg);
    }

    phoneInput.addEventListener('input', validateCustPhone);
    phoneInput.addEventListener('blur', validateCustPhone);
    pinInput.addEventListener('input', validateCustPin);
    pinInput.addEventListener('blur', validateCustPin);
    adminUser.addEventListener('input', validateAdminUsername);
    adminUser.addEventListener('blur', validateAdminUsername);
    adminPass.addEventListener('input', validateAdminPassword);
    adminPass.addEventListener('blur', validateAdminPassword);

    function selectRole(role) {
      clearError();
      var isCust = role === 'customer';
      if (roleSwitch) roleSwitch.setAttribute('data-active', isCust ? 'customer' : 'admin');
      tabCustomer.setAttribute('aria-selected', isCust ? 'true' : 'false');
      tabAdmin.setAttribute('aria-selected', isCust ? 'false' : 'true');

      formCustomer.classList.remove('slide-in-left', 'slide-in-right');
      formAdmin.classList.remove('slide-in-left', 'slide-in-right');

      formCustomer.hidden = !isCust;
      formAdmin.hidden = isCust;

      if (isCust) {
        formCustomer.classList.add('slide-in-left');
      } else {
        formAdmin.classList.add('slide-in-right');
      }

      if (headingEl) headingEl.textContent = isCust ? 'MilkMate Sign In' : 'Padma’s Dairy Desk';
      if (subEl) subEl.textContent = isCust ? 'Customer milk booklet' : '50-home delivery & ledger';
    }

    tabCustomer.addEventListener('click', function () { selectRole('customer'); });
    tabAdmin.addEventListener('click', function () { selectRole('admin'); });

    document.querySelectorAll('[data-toggle-secret]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-toggle-secret'));
        if (!target) return;
        var show = target.type === 'password';
        target.type = show ? 'text' : 'password';
        btn.setAttribute('aria-label', show ? 'Hide secret' : 'Show secret');
      });
    });

    var custBtn = document.getElementById('btn-cust-submit');
    var adminBtn = document.getElementById('btn-admin-submit');
    if (custBtn) custBtn.addEventListener('click', function (e) { spawnSplashRipple(custBtn, e.clientX, e.clientY); });
    if (adminBtn) adminBtn.addEventListener('click', function (e) { spawnSplashRipple(adminBtn, e.clientX, e.clientY); });

    formCustomer.addEventListener('submit', function (e) {
      e.preventDefault();
      clearError();
      if (!validateCustPhone() || !validateCustPin()) {
        triggerShake();
        return;
      }
      var res = loginCustomer(phoneInput.value, pinInput.value);
      if (!res.ok) {
        showError(res.error);
        return;
      }
      navigateWithMilkWipe('customer.html');
    });

    formAdmin.addEventListener('submit', function (e) {
      e.preventDefault();
      clearError();
      if (!validateAdminUsername() || !validateAdminPassword()) {
        triggerShake();
        return;
      }
      var res = loginAdmin(adminUser.value, adminPass.value);
      if (!res.ok) {
        showError(res.error);
        return;
      }
      navigateWithMilkWipe('admin.html');
    });

    // Cow Mascot Tilt & 6–10px Desktop Parallax (off on touch & reduced motion)
    var reducedMotion =
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var coarsePointer =
      global.matchMedia && global.matchMedia('(pointer: coarse)').matches;
    var bgLayer = document.getElementById('login-bg-layer');

    if (glassCard) {
      glassCard.addEventListener('mouseenter', function () { glassCard.classList.add('cursor-near'); });
      glassCard.addEventListener('mouseleave', function () { glassCard.classList.remove('cursor-near'); });
    }

    if (!reducedMotion && !coarsePointer && bgLayer) {
      global.addEventListener('mousemove', function (e) {
        var xPx = (e.clientX / global.innerWidth - 0.5) * -10;
        var yPx = (e.clientY / global.innerHeight - 0.5) * -8;
        bgLayer.style.setProperty('--bg-px', xPx.toFixed(1) + 'px');
        bgLayer.style.setProperty('--bg-py', yPx.toFixed(1) + 'px');
      });
    }

    var existing = getSession();
    var resumeBanner = document.getElementById('resume-session-banner');
    if (existing && resumeBanner) {
      resumeBanner.hidden = false;
      document.getElementById('resume-session-name').textContent =
        existing.name + ' (' + (existing.role === 'admin' ? 'Admin' : 'Customer') + ')';
      document.getElementById('resume-session-go').href =
        existing.role === 'admin' ? 'admin.html' : 'customer.html';
      document.getElementById('resume-session-logout').addEventListener('click', function () {
        logout(false);
        resumeBanner.hidden = true;
      });
    }

    document.querySelectorAll('.fill-cust-demo').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectRole('customer');
        phoneInput.value = btn.getAttribute('data-phone');
        pinInput.value = btn.getAttribute('data-pin');
        validateCustPhone();
        validateCustPin();
        phoneInput.focus();
      });
    });

    var fillAdminBtn = document.getElementById('fill-demo-admin');
    if (fillAdminBtn) {
      fillAdminBtn.addEventListener('click', function () {
        selectRole('admin');
        adminUser.value = 'padma';
        adminPass.value = 'milk1234';
        validateAdminUsername();
        validateAdminPassword();
        adminUser.focus();
      });
    }
  }

  global.MilkMate = global.MilkMate || {};
  global.MilkMate.Auth = {
    getSession: getSession,
    loginCustomer: loginCustomer,
    loginAdmin: loginAdmin,
    requireRole: requireRole,
    logout: logout,
    setFieldValidity: setFieldValidity,
    initLandingPage: initLandingPage
  };

  document.addEventListener('DOMContentLoaded', initLandingPage);
})(window);
