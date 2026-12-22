// Agentic Firewall v1.1.0 — Background Service Worker
// Zero external network calls. 100% client-side execution.

const DEFAULT_SETTINGS = {
  enabled: true,
  redactSecrets: true,
  redactFinancial: true,
  redactContact: true,
  stripInvisibleUnicode: true,
  blockPromptInjection: true,
  autoRehydrateResponses: true
};

const DEFAULT_STATS = {
  piiVaulted: 0,
  injectionsBlocked: 0,
  unicodeStripped: 0,
  beaconsNeutralized: 0
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(['af_settings', 'af_stats']);
  if (!existing.af_settings) {
    await chrome.storage.local.set({ af_settings: DEFAULT_SETTINGS });
  }
  if (!existing.af_stats) {
    await chrome.storage.local.set({ af_stats: DEFAULT_STATS });
  }
  // Ensure session storage is accessible to content scripts for ephemeral PII vaulting
  if (chrome.storage.session && chrome.storage.session.setAccessLevel) {
    chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }).catch(() => {});
  }
  updateBadge(existing.af_stats || DEFAULT_STATS, (existing.af_settings || DEFAULT_SETTINGS).enabled);
});

function updateBadge(stats, enabled) {
  if (!enabled) {
    chrome.action.setBadgeText({ text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#64748B' });
    return;
  }
  const total = (stats.piiVaulted || 0) + (stats.injectionsBlocked || 0) + (stats.beaconsNeutralized || 0);
  chrome.action.setBadgeText({ text: total > 0 ? (total > 999 ? '999+' : String(total)) : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#10B981' });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'AF_RECORD_EVENTS') {
    chrome.storage.local.get(['af_stats', 'af_settings'], (data) => {
      const stats = Object.assign({}, DEFAULT_STATS, data.af_stats || {});
      stats.piiVaulted += (msg.counts.piiVaulted || 0);
      stats.injectionsBlocked += (msg.counts.injectionsBlocked || 0);
      stats.unicodeStripped += (msg.counts.unicodeStripped || 0);
      stats.beaconsNeutralized += (msg.counts.beaconsNeutralized || 0);
      chrome.storage.local.set({ af_stats: stats }, () => {
        const enabled = data.af_settings ? data.af_settings.enabled : true;
        updateBadge(stats, enabled);
        sendResponse({ ok: true, stats });
      });
    });
    return true;
  }

  if (msg.type === 'AF_REFRESH_BADGE') {
    chrome.storage.local.get(['af_stats', 'af_settings'], (data) => {
      const stats = Object.assign({}, DEFAULT_STATS, data.af_stats || {});
      const enabled = data.af_settings ? data.af_settings.enabled : true;
      updateBadge(stats, enabled);
      sendResponse({ ok: true });
    });
    return true;
  }
});
