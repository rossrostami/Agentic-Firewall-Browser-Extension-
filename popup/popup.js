document.addEventListener('DOMContentLoaded', () => {
  const els = {
    enabled: document.getElementById('toggle-enabled'),
    secrets: document.getElementById('opt-secrets'),
    financial: document.getElementById('opt-financial'),
    contact: document.getElementById('opt-contact'),
    unicode: document.getElementById('opt-unicode'),
    injection: document.getElementById('opt-injection'),
    rehydrate: document.getElementById('opt-rehydrate'),
    statPii: document.getElementById('stat-pii'),
    statInj: document.getElementById('stat-inj'),
    statUni: document.getElementById('stat-uni'),
    btnScan: document.getElementById('btn-scan-page'),
    scanResult: document.getElementById('scan-result'),
    btnLab: document.getElementById('btn-open-lab'),
    btnPurge: document.getElementById('btn-purge')
  };

  function loadState() {
    chrome.storage.local.get(['af_settings', 'af_stats'], (data) => {
      const s = data.af_settings || {};
      els.enabled.checked = s.enabled !== false;
      els.secrets.checked = s.redactSecrets !== false;
      els.financial.checked = s.redactFinancial !== false;
      els.contact.checked = s.redactContact !== false;
      els.unicode.checked = s.stripInvisibleUnicode !== false;
      els.injection.checked = s.blockPromptInjection !== false;
      els.rehydrate.checked = s.autoRehydrateResponses !== false;

      const st = data.af_stats || {};
      els.statPii.textContent = st.piiVaulted || 0;
      els.statInj.textContent = (st.injectionsBlocked || 0) + (st.beaconsNeutralized || 0);
      els.statUni.textContent = st.unicodeStripped || 0;
    });
  }

  function saveSettings() {
    const af_settings = {
      enabled: els.enabled.checked,
      redactSecrets: els.secrets.checked,
      redactFinancial: els.financial.checked,
      redactContact: els.contact.checked,
      stripInvisibleUnicode: els.unicode.checked,
      blockPromptInjection: els.injection.checked,
      autoRehydrateResponses: els.rehydrate.checked
    };
    chrome.storage.local.set({ af_settings }, () => {
      chrome.runtime.sendMessage({ type: 'AF_REFRESH_BADGE' });
    });
  }

  [els.enabled, els.secrets, els.financial, els.contact, els.unicode, els.injection, els.rehydrate].forEach((input) => {
    input.addEventListener('change', saveSettings);
  });

  // On-demand Active Tab DOM X-Ray using activeTab + scripting permission
  els.btnScan.addEventListener('click', async () => {
    els.scanResult.classList.remove('hidden');
    els.scanResult.textContent = 'Scanning active webpage DOM for hidden prompt traps...';

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('https://chromewebstore.google.com')) {
        els.scanResult.innerHTML = '<span class="scan-warn">Browser system pages cannot be scanned. Open any regular webpage or Test Lab.</span>';
        return;
      }

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['src/firewall-core.js']
      });

      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          return window.AgenticFirewallCore
            ? window.AgenticFirewallCore.scanDocumentForHiddenPayloads(document)
            : [];
        }
      });

      const alerts = (results && results[0] && results[0].result) ? results[0].result : [];
      if (alerts.length === 0) {
        els.scanResult.innerHTML = '<span class="scan-clean">✓ Clean DOM: No hidden CSS prompt injections or zero-width smuggling clusters detected on this page.</span>';
      } else {
        els.scanResult.innerHTML = alerts.map((a) =>
          `<div class="scan-warn" style="margin-bottom:6px;"><strong>[${a.severity}]</strong> ${a.reason}<br/><code style="color:#CBD5E1;">${a.snippet.replace(/</g, '&lt;')}</code></div>`
        ).join('');
      }
    } catch (err) {
      els.scanResult.innerHTML = `<span class="scan-warn">Unable to scan restricted tab (${err.message || 'permission restricted'}).</span>`;
    }
  });

  els.btnLab.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  els.btnPurge.addEventListener('click', async () => {
    if (chrome.storage.session) {
      await chrome.storage.session.remove('af_vault');
    }
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (t.id) {
        chrome.tabs.sendMessage(t.id, { type: 'AF_PURGE_VAULT' }).catch(() => {});
      }
    }
    els.scanResult.classList.remove('hidden');
    els.scanResult.innerHTML = '<span class="scan-clean">✓ Ephemeral PII token map purged across all tabs.</span>';
  });

  loadState();
});
