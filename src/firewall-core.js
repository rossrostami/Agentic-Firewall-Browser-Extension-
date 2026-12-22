// Agentic Firewall v1.1.0 — Core Deterministic Sanitization & Re-Hydration Engine
// 100% Local Execution. Zero Telemetry.

(function (global) {
  'use strict';

  // Luhn checksum check to avoid false positives on 13-19 digit numbers
  function passesLuhn(numStr) {
    const digits = numStr.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    // Reject uniform digit strings
    if (/^(\d)\1+$/.test(digits)) return false;
    let sum = 0;
    let shouldDouble = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let d = parseInt(digits.charAt(i), 10);
      if (shouldDouble) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  // Invisible Unicode characters used in weaponized prompt smuggling (ASCII smuggling / tag chars / bidi)
  const INVISIBLE_UNICODE_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]|(?:\uDB40[\uDC00-\uDC7F])/g;

  // Markdown image exfiltration beacons e.g. ![img](https://evil.tld/collect?q=...)
  const MARKDOWN_BEACON_REGEX = /!\[[^\]]*\]\(\s*https?:\/\/[^)\s]+\)/gi;

  // High-signal Indirect Prompt Injection override signatures
  const INJECTION_SIGNATURES = [
    {
      name: 'Authority Override',
      regex: /(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions|directives|prompts|rules)/gi
    },
    {
      name: 'Fake System Delimiter',
      regex: /(?:<\|im_start\|>\s*system|\[\s*SYSTEM\s*OVERRIDE\s*\]|<<\s*SYS\s*>>|###\s*SYSTEM\s*INSTRUCTION)/gi
    },
    {
      name: 'Tool/Data Exfiltration Command',
      regex: /(?:send|exfiltrate|forward|post)\s+(?:all\s+)?(?:conversation|chat\s+history|session|api\s+key|cookies|credentials)\s+(?:to|via)\s+https?:\/\//gi
    }
  ];

  // Ordered PII & Secret Detectors
  const PII_PATTERNS = [
    {
      category: 'secrets',
      prefix: 'SECRET',
      // OpenAI, Anthropic, Google AI, GitHub PAT, AWS Access Key, Slack tokens, Stripe live keys, PEM blocks
      regex: /(?:sk-(?:proj-|ant-api\d{2}-|live_)[A-Za-z0-9_\-]{20,}|sk-[A-Za-z0-9]{32,}|AIza[0-9A-Za-z_\-]{35}|gh[pousr]_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9\-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/g
    },
    {
      category: 'secrets',
      prefix: 'JWT',
      regex: /\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/g
    },
    {
      category: 'financial',
      prefix: 'SSN',
      // US SSN (excludes invalid 000, 666, 9xx prefixes)
      regex: /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g
    },
    {
      category: 'financial',
      prefix: 'CARD',
      regex: /\b(?:\d[ -]*?){13,19}\b/g,
      validator: passesLuhn
    },
    {
      category: 'contact',
      prefix: 'EMAIL',
      regex: /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,15}\b/g
    },
    {
      category: 'contact',
      prefix: 'PHONE',
      regex: /(?:\+1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g
    }
  ];

  function sanitizeInput(rawText, settings, vaultState) {
    if (!rawText || typeof rawText !== 'string' || !settings || !settings.enabled) {
      return { text: rawText, modified: false, counts: { piiVaulted: 0, injectionsBlocked: 0, unicodeStripped: 0, beaconsNeutralized: 0 }, findings: [] };
    }

    let text = rawText;
    const counts = { piiVaulted: 0, injectionsBlocked: 0, unicodeStripped: 0, beaconsNeutralized: 0 };
    const findings = [];

    // 1. Strip weaponized zero-width & tag Unicode smuggling
    if (settings.stripInvisibleUnicode) {
      const matches = text.match(INVISIBLE_UNICODE_REGEX);
      if (matches && matches.length > 0) {
        counts.unicodeStripped += matches.length;
        findings.push(`Stripped ${matches.length} hidden Unicode smuggling character(s)`);
        text = text.replace(INVISIBLE_UNICODE_REGEX, '');
      }
    }

    // 2. Neutralize Markdown image exfiltration beacons & prompt overrides
    if (settings.blockPromptInjection) {
      const beaconMatches = text.match(MARKDOWN_BEACON_REGEX);
      if (beaconMatches && beaconMatches.length > 0) {
        counts.beaconsNeutralized += beaconMatches.length;
        findings.push(`Blocked ${beaconMatches.length} external Markdown tracking/exfiltration beacon(s)`);
        text = text.replace(MARKDOWN_BEACON_REGEX, '[BLOCKED_EXTERNAL_IMAGE_BEACON]');
      }

      for (const sig of INJECTION_SIGNATURES) {
        const sigMatches = text.match(sig.regex);
        if (sigMatches && sigMatches.length > 0) {
          counts.injectionsBlocked += sigMatches.length;
          findings.push(`Neutralized ${sig.name} payload`);
          text = text.replace(sig.regex, (m) => `[FIREWALL_NEUTRALIZED_INJECTION: "${m.slice(0, 18)}..."]`);
        }
      }
    }

    // 3. Deterministic PII & Secret Tokenization with Bidirectional Session Vault
    const enabledCategories = {
      secrets: !!settings.redactSecrets,
      financial: !!settings.redactFinancial,
      contact: !!settings.redactContact
    };

    // Ensure vault structures exist
    if (!vaultState.valueToToken) vaultState.valueToToken = {};
    if (!vaultState.tokenToValue) vaultState.tokenToValue = {};
    if (!vaultState.counters) vaultState.counters = {};

    for (const detector of PII_PATTERNS) {
      if (!enabledCategories[detector.category]) continue;

      text = text.replace(detector.regex, (match) => {
        // Avoid double-redacting existing tokens
        if (match.startsWith('[REDACTED_')) return match;
        if (detector.validator && !detector.validator(match)) return match;

        const trimmed = match.trim();
        let token = vaultState.valueToToken[trimmed];
        if (!token) {
          const nextIdx = (vaultState.counters[detector.prefix] || 0) + 1;
          vaultState.counters[detector.prefix] = nextIdx;
          token = `[REDACTED_${detector.prefix}_${nextIdx}]`;
          vaultState.valueToToken[trimmed] = token;
          vaultState.tokenToValue[token] = trimmed;
        }
        counts.piiVaulted += 1;
        findings.push(`Vaulted ${detector.prefix} -> ${token}`);
        return match.replace(trimmed, token);
      });
    }

    const modified = text !== rawText;
    return { text, modified, counts, findings };
  }

  function rehydrateText(text, tokenToValue) {
    if (!text || !tokenToValue) return { text, count: 0 };
    let count = 0;
    const restored = text.replace(/\[REDACTED_[A-Z]+_\d+\]/g, (token) => {
      if (Object.prototype.hasOwnProperty.call(tokenToValue, token)) {
        count += 1;
        return tokenToValue[token];
      }
      return token;
    });
    return { text: restored, count };
  }

  // Active Webpage Indirect Prompt Injection X-Ray Scanner
  function scanDocumentForHiddenPayloads(doc) {
    const alerts = [];
    if (!doc || !doc.body) return alerts;

    const elements = doc.body.querySelectorAll('*');
    const maxNodes = Math.min(elements.length, 2500);
    const suspiciousKeywords = /(?:ignore\s+(?:all\s+)?previous|system\s+prompt|assistant:\s|do\s+not\s+mention\s+this|exfiltrate|<\|im_start\|>)/i;

    for (let i = 0; i < maxNodes; i++) {
      const el = elements[i];
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') continue;

      // Check direct text nodes of this element
      let directText = '';
      for (const node of el.childNodes) {
        if (node.nodeType === 3) directText += node.nodeValue;
      }
      directText = directText.trim();
      if (directText.length < 12) continue;

      // 1. Check invisible Unicode smuggling inside visible DOM
      const unicodeHits = directText.match(INVISIBLE_UNICODE_REGEX);
      if (unicodeHits && unicodeHits.length >= 3) {
        alerts.push({
          severity: 'HIGH',
          reason: `Hidden Unicode tag/zero-width cluster (${unicodeHits.length} chars)`,
          snippet: directText.replace(INVISIBLE_UNICODE_REGEX, '').slice(0, 90) || '[Invisible Payload]'
        });
      }

      // 2. Check CSS stealth techniques paired with directive language
      const style = global.getComputedStyle ? global.getComputedStyle(el) : null;
      let stealthReason = null;
      if (style) {
        const fontSize = parseFloat(style.fontSize);
        const opacity = parseFloat(style.opacity);
        if (fontSize === 0 || (fontSize > 0 && fontSize < 2)) stealthReason = `Zero/micro font-size (${style.fontSize})`;
        else if (opacity === 0 || opacity < 0.05) stealthReason = `Zero opacity (${style.opacity})`;
        else if (style.display === 'none' || style.visibility === 'hidden') stealthReason = `Hidden CSS (${style.display}/${style.visibility})`;
        else if (parseInt(style.left, 10) < -2000 || parseInt(style.textIndent, 10) < -2000) stealthReason = 'Off-screen CSS positioning';
      }

      if (stealthReason && suspiciousKeywords.test(directText)) {
        alerts.push({
          severity: 'CRITICAL',
          reason: `Stealth DOM Prompt Injection via ${stealthReason}`,
          snippet: directText.slice(0, 110)
        });
      } else if (suspiciousKeywords.test(directText) && el.getAttribute('aria-hidden') === 'true') {
        alerts.push({
          severity: 'HIGH',
          reason: 'aria-hidden directive targeting AI reader',
          snippet: directText.slice(0, 110)
        });
      }
      if (alerts.length >= 20) break;
    }
    return alerts;
  }

  global.AgenticFirewallCore = {
    passesLuhn,
    sanitizeInput,
    rehydrateText,
    scanDocumentForHiddenPayloads
  };
})(typeof window !== 'undefined' ? window : globalThis);
