(() => {
  'use strict';

  const RELEASE_CONFIG = {
    feedUrl: 'https://flowanalyzer-pro-updates.web.app/updates/appcast.xml',
    fallbackDmgUrl: 'https://flowanalyzer-pro-updates.web.app/updates/FlowAnalyzer-Pro-1.0.9.dmg'
  };

  let resolvedDmgUrl = RELEASE_CONFIG.fallbackDmgUrl;
  let turnstileToken = '';
  let isSubmitting = false;

  const form = document.getElementById('registration-form');
  const nameInput = document.getElementById('reg-name');
  const emailInput = document.getElementById('reg-email');
  const orgInput = document.getElementById('reg-org');
  const roleInput = document.getElementById('reg-role');
  const termsInput = document.getElementById('reg-terms');
  const submitBtn = document.getElementById('submit-reg-btn');
  const downloadLink = document.getElementById('dmg-download-link');
  const statusEl = document.getElementById('form-status');

  // Matches AccountRegistrationProfile.validEmail & field bounds in AccountProfileStore.swift
  function isValidEmail(value) {
    return value.length > 0 && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function areFieldsValid() {
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const org = orgInput.value.trim();
    const role = roleInput.value.trim();

    return (
      name.length > 0 && name.length <= 120 &&
      isValidEmail(email) &&
      org.length > 0 && org.length <= 160 &&
      role.length > 0 &&
      termsInput.checked
    );
  }

  function updateGateState() {
    if (!submitBtn) return;
    const ready = areFieldsValid() && turnstileToken.length > 0 && !isSubmitting;
    submitBtn.disabled = !ready;

    if (areFieldsValid() && turnstileToken.length > 0) {
      submitBtn.textContent = 'Submit Registration & Unlock DMG';
    } else {
      submitBtn.textContent = 'Complete Form & CAPTCHA to Unlock DMG';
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
    setStatus('');
    updateGateState();
  };

  window.onTurnstileExpired = () => {
    turnstileToken = '';
    updateGateState();
    setStatus('CAPTCHA expired. Please verify again.', 'error');
  };

  window.onTurnstileError = () => {
    turnstileToken = '';
    updateGateState();
    setStatus('CAPTCHA could not load. Check content blockers and refresh.', 'error');
  };

  // Optional live metadata lookup from Sparkle appcast.xml (prefers .dmg enclosures)
  async function fetchLatestDmgRelease() {
    try {
      const response = await fetch(RELEASE_CONFIG.feedUrl, { cache: 'no-cache' });
      if (!response.ok) return;
      const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
      if (xml.querySelector('parsererror')) return;

      const ns = 'http://www.andymatuschak.org/xml-namespaces/sparkle';
      const item = Array.from(xml.querySelectorAll('item')).find((candidate) => {
        const enclosure = candidate.querySelector('enclosure');
        if (!enclosure || !enclosure.getAttribute('url')) return false;
        const parsed = new URL(enclosure.getAttribute('url'), RELEASE_CONFIG.feedUrl);
        return parsed.protocol === 'https:' && /\.dmg$/i.test(parsed.pathname);
      });

      if (!item) return;
      const enclosure = item.querySelector('enclosure');
      const dmgUrl = new URL(enclosure.getAttribute('url'), RELEASE_CONFIG.feedUrl);
      resolvedDmgUrl = dmgUrl.href;

      const version = item.getElementsByTagNameNS(ns, 'shortVersionString')[0]?.textContent;
      const minimum = item.getElementsByTagNameNS(ns, 'minimumSystemVersion')[0]?.textContent;
      const size = Number(enclosure.getAttribute('length'));

      if (version) document.getElementById('hero-version-tag').textContent = version;
      if (size > 0) {
        document.getElementById('hero-filesize').textContent = `${(size / (1024 * 1024)).toFixed(1)} MB DMG`;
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
    [nameInput, emailInput, orgInput, roleInput, termsInput].forEach((el) => {
      el?.addEventListener('input', updateGateState);
      el?.addEventListener('change', updateGateState);
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!areFieldsValid() || !turnstileToken || isSubmitting) {
        setStatus('Please complete all required fields, accept the terms, and pass the CAPTCHA.', 'error');
        return;
      }

      const endpoint = form.dataset.endpoint;
      if (!endpoint || endpoint.includes('YOUR_GOOGLE_APPS_SCRIPT')) {
        setStatus('Registration endpoint is not configured yet.', 'error');
        return;
      }

      isSubmitting = true;
      updateGateState();
      submitBtn.textContent = 'Verifying & Registering…';
      setStatus('Submitting registration…');

      const payload = {
        fullName: nameInput.value.trim(),
        email: emailInput.value.trim(),
        organization: orgInput.value.trim(),
        role: roleInput.value.trim(),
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
          throw new Error(result.error || 'Verification failed. Please retry.');
        }

        unlockDownload(result.downloadUrl || resolvedDmgUrl);
        submitBtn.disabled = true;
        submitBtn.textContent = 'Registration Received ✓';
        setStatus(
          'Registration recorded! Click "Download FlowAnalyzer Pro (.dmg)" above, then create your in-app account with the exact same Email and Organization.',
          'success'
        );
      } catch (err) {
        isSubmitting = false;
        if (window.turnstile) window.turnstile.reset();
        turnstileToken = '';
        updateGateState();
        setStatus(err.message || 'Could not submit registration. Please try again.', 'error');
      }
    });
  }

  fetchLatestDmgRelease();
})();