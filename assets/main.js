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
  let submitAttempted = false;

  const form = document.getElementById('registration-form');
  const nameInput = document.getElementById('reg-name');
  const emailInput = document.getElementById('reg-email');
  const orgInput = document.getElementById('reg-org');
  const roleInput = document.getElementById('reg-role');
  const passwordInput = document.getElementById('reg-password');
  const confirmInput = document.getElementById('reg-password-confirm');
  const termsInput = document.getElementById('reg-terms');
  const submitBtn = document.getElementById('submit-reg-btn');
  const downloadLink = document.getElementById('dmg-download-link');
  const statusEl = document.getElementById('form-status');
  const emailHint = document.getElementById('email-hint');
  const passwordHint = document.getElementById('password-hint');

  // Matches AccountRegistrationProfile.validEmail & field bounds in AccountProfileStore.swift
  function isValidEmail(value) {
    return value.length > 0 && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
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

    if (passwordInput && confirmInput && passwordHint) {
      const pwd = passwordInput.value;
      const conf = confirmInput.value;
      const pwdTooShort = (passwordTouched || submitAttempted) && pwd.length < MIN_PASSWORD_LENGTH;
      const pwdTooLong = pwd.length > MAX_PASSWORD_LENGTH;
      const mismatch = !pwdTooShort && !pwdTooLong && (confirmTouched || submitAttempted) && pwd !== conf;

      passwordInput.classList.toggle('is-invalid', pwdTooShort || pwdTooLong);
      confirmInput.classList.toggle('is-invalid', mismatch);

      if (pwdTooShort) {
        passwordHint.textContent = pwd.length === 0
          ? `Enter a password (at least ${MIN_PASSWORD_LENGTH} characters).`
          : `Password must be at least ${MIN_PASSWORD_LENGTH} characters (${pwd.length}/${MIN_PASSWORD_LENGTH}).`;
        passwordHint.className = 'field-hint error';
      } else if (pwdTooLong) {
        passwordHint.textContent = 'Password exceeds maximum supported length.';
        passwordHint.className = 'field-hint error';
      } else if (mismatch) {
        passwordHint.textContent = conf.length === 0
          ? 'Re-enter your password to confirm.'
          : 'Passwords do not match.';
        passwordHint.className = 'field-hint error';
      } else if ((passwordTouched || confirmTouched) && pwd.length >= MIN_PASSWORD_LENGTH && pwd === conf) {
        passwordHint.textContent = 'Password ready ✓ — use this email & password to Sign In inside FlowAnalyzer Pro.';
        passwordHint.className = 'field-hint ok';
      } else {
        passwordHint.textContent = 'Minimum 6 characters · Use this email & password to Sign In inside FlowAnalyzer Pro.';
        passwordHint.className = 'field-hint';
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

  if (form) {
    emailInput?.addEventListener('blur', () => {
      if (emailInput.value.length > 0) emailTouched = true;
      updateGateState();
    });

    passwordInput?.addEventListener('input', () => {
      passwordTouched = true;
      updateGateState();
    });

    confirmInput?.addEventListener('input', () => {
      confirmTouched = true;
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

      isSubmitting = true;
      updateGateState();
      setStatus('Creating your FlowAnalyzer Pro account & activating your 1-year license…');

      const normalizedEmail = emailInput.value.trim().toLowerCase();
      const payload = {
        fullName: nameInput.value.trim(),
        email: normalizedEmail,
        organization: orgInput.value.trim(),
        role: roleInput.value.trim(),
        password: passwordInput.value,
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

        // Clear plaintext passwords from the DOM immediately on success
        passwordInput.value = '';
        confirmInput.value = '';
        passwordTouched = false;
        confirmTouched = false;
        submitAttempted = false;
        isSubmitting = false;
        isRegistered = true;

        [nameInput, emailInput, orgInput, roleInput, passwordInput, confirmInput, termsInput].forEach((el) => {
          if (el) el.disabled = true;
        });

        unlockDownload(result.downloadUrl || resolvedDmgUrl);
        submitBtn.disabled = true;
        submitBtn.title = 'Account and 1-year license are active';
        submitBtn.textContent = result.existingAccount
          ? 'Account Ready ✓'
          : 'Account & 1-Year License Active ✓';

        setStatus(
          result.message ||
          `Account & 1-year license active for ${normalizedEmail}! Click "Download FlowAnalyzer Pro (.dmg)" above, then open the app and choose Sign In.`,
          'success'
        );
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
