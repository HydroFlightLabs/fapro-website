(() => {
  'use strict';

  const RELEASE_CONFIG = {
    feedUrl: 'https://downloads.hydroflightlabs.com/updates/appcast.xml',
    fallbackDmgUrl: 'https://downloads.hydroflightlabs.com/6320853b36288206/latest'
  };

  const MIN_PASSWORD_LENGTH = 6;
  const MAX_PASSWORD_LENGTH = 4096;

  let resolvedDmgUrl = RELEASE_CONFIG.fallbackDmgUrl;
  let turnstileToken = '';
  let isSubmitting = false;
  let isRegistered = false;

  let emailTouched = false;
  let passwordTouched = false;
  let confirmTouched = false;
  let confirmBlurred = false;
  let submitAttempted = false;

  const form = document.getElementById('account-registration-form');
  const nameInput = document.getElementById('reg-name');
  const emailInput = document.getElementById('reg-email');
  const orgInput = document.getElementById('reg-org');
  const roleInput = document.getElementById('reg-role');
  const passwordInput = document.getElementById('reg-password');
  const confirmInput = document.getElementById('reg-password-confirm');
  const termsInput = document.getElementById('reg-terms');
  const submitBtn = document.getElementById('create-account-btn');
  const downloadLink = document.getElementById('dmg-download-link');
  const statusEl = document.getElementById('form-status');
  const emailHint = document.getElementById('email-hint');
  const passwordLengthHint = document.getElementById('password-length-hint');
  const passwordMatchHint = document.getElementById('password-match-hint');
  const accountReadyCard = document.getElementById('account-ready-card');
  const accountReadyTitle = document.getElementById('account-ready-title');
  const accountReadyDetail = document.getElementById('account-ready-detail');

  // Matches AccountRegistrationProfile.validEmail & field bounds in AccountProfileStore.swift
  function isValidEmail(value) {
    return value.length > 0 && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function setPasswordVisibility(button, visible) {
    const targetId = button?.getAttribute('data-target');
    const input = targetId ? document.getElementById(targetId) : null;
    if (!button || !input) return;

    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-pressed', visible ? 'true' : 'false');
    const noun = targetId === 'reg-password-confirm' ? 'confirm password' : 'password';
    const label = (visible ? 'Hide ' : 'Show ') + noun;
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);

    const eye = button.querySelector('.icon-eye');
    const eyeOff = button.querySelector('.icon-eye-off');
    if (eye) eye.hidden = visible;
    if (eyeOff) eyeOff.hidden = !visible;
  }

  function resetAllPasswordVisibilityToMasked() {
    document.querySelectorAll('.password-toggle-btn').forEach((btn) => {
      setPasswordVisibility(btn, false);
    });
  }

  function getDisabledReason() {
    if (!nameInput || !emailInput || !orgInput || !roleInput || !passwordInput || !confirmInput || !termsInput) {
      return 'Form fields unavailable.';
    }
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const org = orgInput.value.trim();
    const role = roleInput.value.trim();
    const password = passwordInput.value;
    const confirm = confirmInput.value;

    if (name.length === 0) return 'Enter your full name.';
    if (name.length > 120) return 'Full name must be 120 characters or fewer.';
    if (!isValidEmail(email)) return 'Enter a valid institutional or work email address.';
    if (org.length === 0) return 'Enter your organization or lab.';
    if (org.length > 160) return 'Organization must be 160 characters or fewer.';
    if (role.length === 0) return 'Select your primary role.';
    if (password.length < MIN_PASSWORD_LENGTH) {
      return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      return 'Password exceeds maximum supported length.';
    }
    if (confirm.length === 0) return 'Confirm your password.';
    if (password !== confirm) return 'Passwords do not match.';
    if (!termsInput.checked) return 'Accept the Research-Use-Only License Terms.';
    if (!turnstileToken) return 'Complete the Cloudflare CAPTCHA check.';
    return '';
  }

  function areFieldsValid() {
    if (!nameInput || !emailInput || !orgInput || !roleInput || !passwordInput || !confirmInput || !termsInput) {
      return false;
    }
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const org = orgInput.value.trim();
    const role = roleInput.value.trim();
    const password = passwordInput.value;
    const confirm = confirmInput.value;

    return (
      name.length > 0 && name.length <= 120 &&
      isValidEmail(email) &&
      org.length > 0 && org.length <= 160 &&
      role.length > 0 &&
      password.length >= MIN_PASSWORD_LENGTH &&
      password.length <= MAX_PASSWORD_LENGTH &&
      confirm.length > 0 &&
      password === confirm &&
      termsInput.checked
    );
  }

  function updateFieldFeedback() {
    if (emailInput && emailHint) {
      const email = emailInput.value.trim();
      const showEmailError = (emailTouched || submitAttempted) && !isValidEmail(email);
      emailInput.classList.toggle('is-invalid', showEmailError);
      if (showEmailError) {
        emailHint.textContent = email.length === 0
          ? 'Enter your institutional or work email address.'
          : 'Enter a valid email address (for example, name@institute.org).';
        emailHint.className = 'field-hint error';
      } else {
        emailHint.textContent = 'This email will be your FlowAnalyzer Pro sign-in ID.';
        emailHint.className = 'field-hint';
      }
    }

    if (passwordInput && passwordLengthHint) {
      const pwd = passwordInput.value;
      const pwdTooShort = (passwordTouched || submitAttempted) && pwd.length < MIN_PASSWORD_LENGTH;
      const pwdTooLong = pwd.length > MAX_PASSWORD_LENGTH;
      const pwdOk = pwd.length >= MIN_PASSWORD_LENGTH && !pwdTooLong;

      passwordInput.classList.toggle('is-invalid', pwdTooShort || pwdTooLong);
      passwordInput.classList.toggle('is-valid', pwdOk);

      if (pwdTooShort) {
        passwordLengthHint.textContent = pwd.length === 0
          ? `Enter a password (at least ${MIN_PASSWORD_LENGTH} characters).`
          : `Password must be at least ${MIN_PASSWORD_LENGTH} characters (${pwd.length}/${MIN_PASSWORD_LENGTH}).`;
        passwordLengthHint.className = 'field-hint error';
      } else if (pwdTooLong) {
        passwordLengthHint.textContent = 'Password exceeds maximum supported length.';
        passwordLengthHint.className = 'field-hint error';
      } else if (pwdOk) {
        passwordLengthHint.textContent = `Password length OK (${pwd.length} characters) ✓`;
        passwordLengthHint.className = 'field-hint ok';
      } else {
        passwordLengthHint.textContent = 'Minimum 6 characters · Use this email & password to Sign In inside FlowAnalyzer Pro.';
        passwordLengthHint.className = 'field-hint';
      }
    }

    if (passwordInput && confirmInput && passwordMatchHint) {
      const pwd = passwordInput.value;
      const conf = confirmInput.value;
      const hasTypedConfirm = conf.length > 0;
      const shouldCheckConfirm = hasTypedConfirm || confirmTouched || confirmBlurred || submitAttempted;

      if (!shouldCheckConfirm) {
        confirmInput.classList.remove('is-invalid', 'is-valid');
        passwordMatchHint.textContent = '';
        passwordMatchHint.className = 'field-hint';
      } else if (conf.length === 0) {
        confirmInput.classList.add('is-invalid');
        confirmInput.classList.remove('is-valid');
        passwordMatchHint.textContent = 'Re-enter your password to confirm.';
        passwordMatchHint.className = 'field-hint error';
      } else if (pwd !== conf) {
        confirmInput.classList.add('is-invalid');
        confirmInput.classList.remove('is-valid');
        passwordMatchHint.textContent = 'Passwords do not match.';
        passwordMatchHint.className = 'field-hint error';
      } else if (pwd.length < MIN_PASSWORD_LENGTH) {
        confirmInput.classList.add('is-invalid');
        confirmInput.classList.remove('is-valid');
        passwordMatchHint.textContent = `Passwords match, but must be at least ${MIN_PASSWORD_LENGTH} characters.`;
        passwordMatchHint.className = 'field-hint error';
      } else {
        confirmInput.classList.remove('is-invalid');
        confirmInput.classList.add('is-valid');
        passwordMatchHint.textContent = 'Passwords match ✓';
        passwordMatchHint.className = 'field-hint ok';
      }
    }
  }

  function updateGateState() {
    updateFieldFeedback();
    if (!submitBtn || isRegistered) return;

    const valid = areFieldsValid();
    const ready = valid && turnstileToken.length > 0 && !isSubmitting;
    const reason = getDisabledReason();

    submitBtn.disabled = !ready;
    submitBtn.title = reason || 'Create your FlowAnalyzer Pro account and unlock the DMG installer';

    if (isSubmitting) {
      submitBtn.textContent = 'Creating Account & Activating License…';
    } else if (valid && turnstileToken.length > 0) {
      submitBtn.textContent = 'Create Account & Unlock DMG';
    } else if (!valid && (passwordTouched || confirmTouched) && passwordInput && confirmInput &&
               confirmInput.value.length > 0 && passwordInput.value !== confirmInput.value) {
      submitBtn.textContent = 'Passwords Must Match to Continue';
    } else {
      submitBtn.textContent = 'Complete Form & CAPTCHA to Create Account';
    }
  }

  function setStatus(message, kind = '') {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.className = kind ? `form-status ${kind}` : 'form-status';
  }

  function unlockDownload(url) {
    resolvedDmgUrl = url || resolvedDmgUrl;
    downloadLink.href = resolvedDmgUrl;
    downloadLink.setAttribute('download', '');
    downloadLink.classList.remove('is-disabled');
    downloadLink.setAttribute('aria-disabled', 'false');
    downloadLink.removeAttribute('tabindex');
  }

  async function promptBrowserToSaveCredentials(email, fullName, rawPassword) {
    // 1. Chromium browsers (Chrome, Edge, Brave, Arc): explicit Credential Management API store
    if (window.PasswordCredential && navigator.credentials && typeof navigator.credentials.store === 'function') {
      try {
        const cred = new window.PasswordCredential({
          id: email,
          name: fullName,
          password: rawPassword
        });
        await navigator.credentials.store(cred);
      } catch {
        // Ignore if disabled by private browsing or custom browser policy
      }
    }

    // 2. Safari / Apple Passwords & Firefox SPA heuristics:
    //    Keep username & type="password" input values intact on the submitted <form>,
    //    hide the <form>, and push a History state transition so the browser recognizes
    //    the AJAX registration completed successfully and offers to save the password.
    if (emailInput) emailInput.value = email;
    if (form) form.hidden = true;
    try {
      window.history.pushState({ fapAccountReady: true }, '', '#register');
    } catch {
      // Ignore History API errors in restricted webviews
    }
  }

  // Cloudflare Turnstile global callbacks
  window.onTurnstileSuccess = (token) => {
    turnstileToken = token || '';
    if (!isRegistered) setStatus('');
    updateGateState();
  };

  window.onTurnstileExpired = () => {
    turnstileToken = '';
    updateGateState();
    if (!isRegistered) {
      setStatus('CAPTCHA expired. Please verify again.', 'error');
    }
  };

  window.onTurnstileError = () => {
    turnstileToken = '';
    updateGateState();
    if (!isRegistered) {
      setStatus('CAPTCHA could not load. Check content blockers and refresh.', 'error');
    }
  };

  // Optional live metadata lookup from Sparkle appcast.xml
  async function fetchLatestDmgRelease() {
    try {
      const response = await fetch(RELEASE_CONFIG.feedUrl, { cache: 'no-cache' });
      if (!response.ok) return;
      const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
      if (xml.querySelector('parsererror')) return;

      const ns = 'http://www.andymatuschak.org/xml-namespaces/sparkle';
      const items = Array.from(xml.querySelectorAll('item'));
      if (items.length === 0) return;

      const dmgItem = items.find((candidate) => {
        const enclosure = candidate.querySelector('enclosure');
        if (!enclosure || !enclosure.getAttribute('url')) return false;
        const parsed = new URL(enclosure.getAttribute('url'), RELEASE_CONFIG.feedUrl);
        return parsed.protocol === 'https:' && /\.dmg$/i.test(parsed.pathname);
      });

      const primaryItem = dmgItem || items[0];
      if (dmgItem) {
        const enclosure = dmgItem.querySelector('enclosure');
        const dmgUrl = new URL(enclosure.getAttribute('url'), RELEASE_CONFIG.feedUrl);
        resolvedDmgUrl = dmgUrl.href;
        const size = Number(enclosure.getAttribute('length'));
        if (size > 0) {
          const sizeEl = document.getElementById('hero-filesize');
          if (sizeEl) sizeEl.textContent = `${(size / (1024 * 1024)).toFixed(1)} MB DMG`;
        }
      }

      const version = primaryItem.getElementsByTagNameNS(ns, 'shortVersionString')[0]?.textContent;
      const minimum = primaryItem.getElementsByTagNameNS(ns, 'minimumSystemVersion')[0]?.textContent;

      if (version) {
        const verEl = document.getElementById('hero-version-tag');
        if (verEl) verEl.textContent = version;
      }
      if (minimum) {
        ['minimum-macos', 'install-minimum-macos'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.textContent = minimum;
        });
      }
    } catch {
      // Keep fallback DMG metadata silently if CORS or network blocks appcast fetch
    }
  }

  // Wire Show / Hide password toggle buttons
  document.querySelectorAll('.password-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const currentlyPressed = btn.getAttribute('aria-pressed') === 'true';
      setPasswordVisibility(btn, !currentlyPressed);
    });
  });

  if (form) {
    emailInput?.addEventListener('blur', () => {
      if (emailInput.value.length > 0) emailTouched = true;
      updateGateState();
    });

    passwordInput?.addEventListener('input', () => {
      passwordTouched = true;
      updateGateState();
    });

    passwordInput?.addEventListener('blur', () => {
      if (passwordInput.value.length > 0) passwordTouched = true;
      updateGateState();
    });

    confirmInput?.addEventListener('input', () => {
      confirmTouched = true;
      updateGateState();
    });

    confirmInput?.addEventListener('blur', () => {
      if (confirmInput.value.length > 0 || passwordTouched) {
        confirmTouched = true;
        confirmBlurred = true;
      }
      updateGateState();
    });

    [nameInput, emailInput, orgInput, roleInput, passwordInput, confirmInput, termsInput].forEach((el) => {
      el?.addEventListener('input', updateGateState);
      el?.addEventListener('change', updateGateState);
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (isSubmitting || isRegistered) return;

      submitAttempted = true;
      updateGateState();

      const reason = getDisabledReason();
      if (reason) {
        setStatus(reason, 'error');
        return;
      }

      const endpoint = form.dataset.endpoint;
      if (!endpoint || endpoint.includes('YOUR_GOOGLE_APPS_SCRIPT')) {
        setStatus('Registration endpoint is not configured yet.', 'error');
        return;
      }

      // Ensure password inputs are type="password" at submission time so Safari/Firefox password managers track them
      resetAllPasswordVisibilityToMasked();

      const fullName = nameInput.value.trim();
      const normalizedEmail = emailInput.value.trim().toLowerCase();
      const rawPassword = passwordInput.value;

      isSubmitting = true;
      updateGateState();
      setStatus('Creating your FlowAnalyzer Pro account & activating your 1-year license…');

      const payload = {
        fullName,
        email: normalizedEmail,
        organization: orgInput.value.trim(),
        role: roleInput.value.trim(),
        password: rawPassword,
        acceptedTerms: termsInput.checked,
        turnstileToken
      };

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        });

        const result = await res.json();
        if (!res.ok || !result.ok) {
          throw new Error(result.error || 'Account creation failed. Please check your entries and retry.');
        }

        isSubmitting = false;
        isRegistered = true;

        unlockDownload(result.downloadUrl || resolvedDmgUrl);

        if (accountReadyCard) {
          if (accountReadyTitle) {
            accountReadyTitle.textContent = result.existingAccount
              ? 'Account & 1-Year License Ready ✓'
              : 'Account & 1-Year License Active ✓';
          }
          if (accountReadyDetail) {
            accountReadyDetail.textContent = result.message ||
              `Active for ${normalizedEmail}. Download FlowAnalyzer Pro (.dmg) below, then open the app and choose Sign In.`;
          }
          accountReadyCard.hidden = false;
        }

        setStatus('');
        await promptBrowserToSaveCredentials(normalizedEmail, fullName, rawPassword);
      } catch (err) {
        isSubmitting = false;
        if (window.turnstile) window.turnstile.reset();
        turnstileToken = '';
        updateGateState();
        setStatus(err.message || 'Could not complete account setup. Please try again.', 'error');
      }
    });
  }

  fetchLatestDmgRelease();
})();
