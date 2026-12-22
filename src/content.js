// Agentic Firewall v1.1.0 — AI Chat Content Shield
(function () {
  'use strict';

  if (window.__agenticFirewallLoaded) return;
  window.__agenticFirewallLoaded = true;

  let settings = {
    enabled: true,
    redactSecrets: true,
    redactFinancial: true,
    redactContact: true,
    stripInvisibleUnicode: true,
    blockPromptInjection: true,
    autoRehydrateResponses: true
  };

  // Ephemeral in-memory vault synced with chrome.storage.session when available
  const vaultState = {
    valueToToken: {},
    tokenToValue: {},
    counters: {}
  };

  function syncSettingsAndVault() {
    chrome.storage.local.get(['af_settings'], (res) => {
      if (res && res.af_settings) {
        settings = Object.assign({}, settings, res.af_settings);
        updatePillState();
      }
    });
    if (chrome.storage.session) {
      chrome.storage.session.get(['af_vault'], (res) => {
        if (res && res.af_vault) {
          Object.assign(vaultState.valueToToken, res.af_vault.valueToToken || {});
          Object.assign(vaultState.tokenToValue, res.af_vault.tokenToValue || {});
          Object.assign(vaultState.counters, res.af_vault.counters || {});
          updatePillState();
        }
      });
    }
  }

  function persistSessionVault() {
    if (chrome.storage.session) {
      chrome.storage.session.set({ af_vault: vaultState }).catch(() => {});
    }
  }

  syncSettingsAndVault();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.af_settings) {
      settings = Object.assign({}, settings, changes.af_settings.newValue || {});
      updatePillState();
    }
    if (area === 'session' && changes.af_vault) {
      const nv = changes.af_vault.newValue || { valueToToken: {}, tokenToValue: {}, counters: {} };
      vaultState.valueToToken = nv.valueToToken || {};
      vaultState.tokenToValue = nv.tokenToValue || {};
      vaultState.counters = nv.counters || {};
      updatePillState();
    }
  });

  // Floating non-intrusive Shield Pill + Toast
  let pillEl = null;
  let toastEl = null;
  let toastTimer = null;

  function ensureUI() {
    if (pillEl || !document.body) return;

    pillEl = document.createElement('div');
    pillEl.id = 'af-shield-pill';
    pillEl.innerHTML = `
      <span class="af-dot"></span>
      <span class="af-label">Firewall ON</span>
      <button type="button" class="af-rehydrate-btn" title="Restore vaulted [REDACTED_*] tokens locally on this page">Re-hydrate (0)</button>
    `;
    document.body.appendChild(pillEl);

    const rehydrateBtn = pillEl.querySelector('.af-rehydrate-btn');
    rehydrateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const restoredCount = rehydratePageTokens();
      showToast(restoredCount > 0
        ? `Restored ${restoredCount} vaulted token(s) locally.`
        : 'No [REDACTED_*] tokens currently visible to restore.');
    });

    pillEl.addEventListener('click', () => {
      settings.enabled = !settings.enabled;
      chrome.storage.local.set({ af_settings: settings });
      chrome.runtime.sendMessage({ type: 'AF_REFRESH_BADGE' });
      updatePillState();
      showToast(settings.enabled ? 'Agentic Firewall protection enabled.' : 'Agentic Firewall paused on AI chats.');
    });

    toastEl = document.createElement('div');
    toastEl.id = 'af-shield-toast';
    document.body.appendChild(toastEl);

    updatePillState();
  }

  function updatePillState() {
    if (!pillEl) return;
    const dot = pillEl.querySelector('.af-dot');
    const label = pillEl.querySelector('.af-label');
    const btn = pillEl.querySelector('.af-rehydrate-btn');
    const tokenCount = Object.keys(vaultState.tokenToValue || {}).length;

    if (settings.enabled) {
      pillEl.classList.remove('af-paused');
      dot.style.background = '#10B981';
      label.textContent = 'Firewall ON';
    } else {
      pillEl.classList.add('af-paused');
      dot.style.background = '#64748B';
      label.textContent = 'Firewall OFF';
    }
    btn.textContent = `Re-hydrate (${tokenCount})`;
    btn.style.display = tokenCount > 0 ? 'inline-block' : 'none';
  }

  function showToast(message) {
    ensureUI();
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('af-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('af-visible');
    }, 3600);
  }

  // Intercept paste events inside AI prompt boxes (textarea & contenteditable)
  function isEditableTarget(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT' && (el.type === 'text' || el.type === 'search')) return true;
    if (el.isContentEditable) return true;
    if (el.closest && el.closest('[contenteditable="true"]')) return true;
    return false;
  }

  function insertSanitizedText(target, cleanText) {
    if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') {
      const start = target.selectionStart || 0;
      const end = target.selectionEnd || 0;
      const val = target.value || '';
      target.value = val.slice(0, start) + cleanText + val.slice(end);
      const caret = start + cleanText.length;
      target.selectionStart = caret;
      target.selectionEnd = caret;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    // ContentEditable (ProseMirror / Quill / Lexical used by Claude, ChatGPT, Gemini)
    const ok = document.execCommand && document.execCommand('insertText', false, cleanText);
    if (!ok) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(cleanText));
        range.collapse(false);
      }
    }
  }

  document.addEventListener('paste', (event) => {
    if (!settings.enabled) return;
    const target = event.target;
    if (!isEditableTarget(target)) return;

    const clipboardData = event.clipboardData;
    if (!clipboardData) return;
    const rawText = clipboardData.getData('text/plain');
    if (!rawText) return;

    const result = window.AgenticFirewallCore.sanitizeInput(rawText, settings, vaultState);
    if (!result.modified) return;

    // Prevent untrusted / unredacted payload from touching the page's JS state
    event.preventDefault();
    event.stopImmediatePropagation();

    persistSessionVault();
    insertSanitizedText(target, result.text);
    updatePillState();

    chrome.runtime.sendMessage({
      type: 'AF_RECORD_EVENTS',
      counts: result.counts
    });

    const summaryParts = [];
    if (result.counts.piiVaulted > 0) summaryParts.push(`${result.counts.piiVaulted} PII/Secret vaulted`);
    if (result.counts.injectionsBlocked > 0) summaryParts.push(`${result.counts.injectionsBlocked} prompt injection neutralized`);
    if (result.counts.unicodeStripped > 0) summaryParts.push(`${result.counts.unicodeStripped} invisible char(s) stripped`);
    if (result.counts.beaconsNeutralized > 0) summaryParts.push(`${result.counts.beaconsNeutralized} beacon blocked`);

    showToast(`Shielded paste: ${summaryParts.join(' • ')}`);
  }, true);

  // Also sanitize typed secrets right before Enter submission in standard textareas/contenteditables
  document.addEventListener('keydown', (event) => {
    if (!settings.enabled) return;
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    const target = event.target;
    if (!isEditableTarget(target)) return;

    if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') {
      const val = target.value;
      if (!val) return;
      const result = window.AgenticFirewallCore.sanitizeInput(val, settings, vaultState);
      if (result.modified) {
        target.value = result.text;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        persistSessionVault();
        updatePillState();
        chrome.runtime.sendMessage({ type: 'AF_RECORD_EVENTS', counts: result.counts });
        showToast(`Vaulted ${result.counts.piiVaulted} item(s) before send.`);
      }
    }
  }, true);

  // Re-hydrate [REDACTED_*] tokens inside non-editable AI response text nodes
  function rehydratePageTokens() {
    const map = vaultState.tokenToValue;
    if (!map || Object.keys(map).length === 0 || !document.body) return 0;

    let totalRestored = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.indexOf('[REDACTED_') === -1) {
          return NodeFilter.FILTER_SKIP;
        }
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_SKIP;
        if (isEditableTarget(parent)) return NodeFilter.FILTER_REJECT;
        if (parent.closest && (parent.closest('#af-shield-pill') || parent.closest('#af-shield-toast'))) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const nodesToUpdate = [];
    let current;
    while ((current = walker.nextNode())) {
      nodesToUpdate.push(current);
    }

    for (const textNode of nodesToUpdate) {
      const res = window.AgenticFirewallCore.rehydrateText(textNode.nodeValue, map);
      if (res.count > 0) {
        textNode.nodeValue = res.text;
        totalRestored += res.count;
      }
    }
    return totalRestored;
  }

  // Optional live response observer for automatic local token re-hydration
  let rehydrateDebounce = null;
  const observer = new MutationObserver(() => {
    if (!settings.enabled || !settings.autoRehydrateResponses) return;
    if (Object.keys(vaultState.tokenToValue || {}).length === 0) return;
    if (rehydrateDebounce) clearTimeout(rehydrateDebounce);
    rehydrateDebounce = setTimeout(() => {
      rehydratePageTokens();
    }, 650);
  });

  function init() {
    ensureUI();
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Listen for popup commands
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'AF_PURGE_VAULT') {
      vaultState.valueToToken = {};
      vaultState.tokenToValue = {};
      vaultState.counters = {};
      persistSessionVault();
      updatePillState();
      showToast('Session PII vault purged from memory.');
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'AF_TRIGGER_REHYDRATE') {
      const count = rehydratePageTokens();
      sendResponse({ ok: true, count });
      return true;
    }
  });
})();
