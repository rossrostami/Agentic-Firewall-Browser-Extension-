# Day-1 Launch Copy Kit (Show HN, Product Hunt & 15s Demo Script)

## 1. Hacker News (`Show HN`)
**Title:** `Show HN: Agentic Firewall – Local-only PII vault + live token re-hydration and prompt-injection shield for web LLMs`

**Body:**
Hey HN — we built Agentic Firewall (`v1.1.0`), an MIT-licensed, zero-server Manifest V3 browser extension that sits locally between your clipboard/keyboard and web AI chats (ChatGPT, Claude, Gemini, Perplexity, Copilot, Grok, DeepSeek).

Why we built it:
1. People constantly paste raw logs, `.env` snippets, SSNs, and client emails into web LLMs.
2. Indirect prompt injection via zero-width Unicode smuggling (`U+200B`, Unicode Tags), `opacity:0` CSS text, and Markdown image exfiltration beacons (`![img](https://...)`) is increasingly showing up in copied web text.

What it does (100% locally in vanilla JS, 0 network requests):
- Tokenizes API keys (`sk-...`, `AIza...`, `ghp_...`, `AKIA...`, JWTs, PEM keys), SSNs, Luhn-verified credit cards, emails, and phone numbers into deterministic placeholders like `[REDACTED_SECRET_1]` on paste/submit.
- Holds the mapping strictly in volatile `chrome.storage.session` memory and automatically re-hydrates `[REDACTED_*]` tokens back to real values locally in your DOM when the LLM replies.
- Strips zero-width/tag Unicode characters, neutralizes prompt-override strings, and includes an on-demand Active Tab DOM scanner (`activeTab` + `scripting`) to spot hidden CSS prompt traps on webpages.

Repo (load unpacked & verify 0 network calls in DevTools in 60s):
https://github.com/rossrostami/Agentic-Firewall-Browser-Extension-

Feedback and regex/DOM-evasion edge cases very welcome!

---

## 2. Product Hunt Launch Fields
* **Tagline (60 chars):** `uBlock Origin for AI: Local PII vault & prompt trap shield`
* **First Maker Comment:** Highlight zero backend servers, Luhn-checked precision, live local response re-hydration, and the built-in offline Interactive Test Lab.

---

## 3. 15-Second Screen-Demo Video Script (Shorts / Reels / X)
* **0:00–0:03 (Hook):** Split screen of pasting a borrower email + SSN + live `sk-proj-` OpenAI key into ChatGPT. Text overlay: *"Stop leaking real keys & client PII to cloud AI."*
* **0:03–0:08 (Action):** Paste fires—toast pops up (`Shielded paste: 3 PII/Secrets vaulted • 1 prompt injection neutralized`). Show clean `[REDACTED_SSN_1]` and `[REDACTED_SECRET_1]` in the prompt box.
* **0:08–0:12 (Payoff):** AI replies using the tokens, and Agentic Firewall instantly re-hydrates the real values locally on screen.
* **0:12–0:15 (CTA):** Show DevTools Network tab (`0 requests`) + GitHub & Chrome Web Store link: *"100% local. Zero servers. Free & open source."*
