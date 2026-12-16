// Lets you chat on Twitch from kick.com (optional "Sign in with Twitch").
//  - Twitch mode: Kick's message box is swapped for a Twitch one (or a sign-in button).
//  - Both mode: a Kick / Twitch switch next to Kick's settings cog picks where messages go.
//  - Kick mode: Kick's own box, untouched.
// The Twitch token stays in the background worker; this file only asks it to send.
'use strict';

(function () {
  const POLL_MS = 400;
  const MAX_LEN = 500;

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .box {
    font-family: Inter, "Segoe UI", system-ui, sans-serif; font-size: 14px; color: #efeff1;
    display: flex; flex-direction: column; gap: 4px;
  }
  .row {
    display: flex; align-items: flex-end; gap: 6px; min-height: 46px; padding: 6px 6px 6px 10px;
    border-radius: 8px; background: #24262b; border: 1px solid transparent;
  }
  .row:focus-within { border-color: #9146ff; }
  .who { flex: none; width: 18px; height: 34px; display: flex; align-items: center; }
  .who svg { width: 16px; height: 16px; }
  textarea {
    flex: 1; min-width: 0; resize: none; border: 0; outline: 0; background: none; color: inherit;
    font: inherit; line-height: 20px; padding: 7px 0; height: 34px; max-height: 120px; overflow-y: hidden;
    scrollbar-width: thin; scrollbar-color: #4a4d55 transparent;
  }
  textarea::placeholder { color: #8c8f97; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .send {
    flex: none; height: 32px; padding: 0 12px; border: 0; border-radius: 6px; background: #9146ff; color: #fff;
    font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
  }
  .send:hover { background: #a970ff; }
  .send:disabled { opacity: .5; cursor: default; }
  .signin {
    display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 46px;
    border: 0; border-radius: 8px; background: #9146ff; color: #fff; font: inherit; font-weight: 600; cursor: pointer;
  }
  .signin:hover { background: #a970ff; }
  .signin:disabled { opacity: .6; cursor: default; }
  .signin svg { width: 18px; height: 18px; }
  .signin svg path { fill: #fff; }
  .muted {
    min-height: 46px; display: flex; align-items: center; justify-content: center; text-align: center;
    padding: 6px 10px; border-radius: 8px; background: #24262b; color: #adadb8; font-size: 12px;
  }
  .note { font-size: 12px; color: #adadb8; padding: 0 2px; }
  .note.err { color: #ff8a8a; }
  .note:empty { display: none; }
  .count { font-size: 11px; color: #adadb8; align-self: center; flex: none; }
  .count.over { color: #ff8a8a; }

  .switch {
    font-family: Inter, "Segoe UI", system-ui, sans-serif; display: inline-flex; align-items: center; gap: 6px;
    height: 32px; color: #adadb8; font-size: 12px; user-select: none;
  }
  .seg { display: inline-flex; height: 26px; padding: 2px; border-radius: 999px; background: #24262b; }
  .seg button {
    display: inline-flex; align-items: center; gap: 4px; padding: 0 9px; border: 0; border-radius: 999px;
    background: none; color: #adadb8; font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap;
  }
  .seg button svg { width: 12px; height: 12px; }
  .seg button[data-target="kick"][aria-checked="true"] { background: #53fc18; color: #0e0e10; }
  .seg button[data-target="kick"][aria-checked="true"] svg path { fill: #0e0e10; }
  .seg button[data-target="twitch"][aria-checked="true"] { background: #9146ff; color: #fff; }
  .seg button[data-target="twitch"][aria-checked="true"] svg path { fill: #fff; }
  .seg button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
  /* Kick's footer is crowded when signed in (points, cog, Chat button): icons only. */
  .switch.compact .label, .switch.compact .txt { display: none; }
  .switch.compact .seg button { padding: 0 8px; }
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function shadowHost(id) {
    const host = document.createElement('div');
    host.id = id;
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
    // Keep typing out of Kick's page-wide shortcuts (its handlers only see our host element).
    for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());
    return { host, shadow };
  }

  const ask = (msg) => new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (r) => resolve(chrome.runtime.lastError ? { ok: false, error: 'Extension was reloaded. Refresh the page.' } : r));
    } catch (_) {
      resolve({ ok: false, error: 'Extension was reloaded. Refresh the page.' });
    }
  });

  class Composer {
    // getTwitch() -> { login, roomId } for the Twitch channel being merged.
    constructor({ settings, getTwitch }) {
      this.settings = settings;
      this.getTwitch = getTwitch;
      this.mode = settings.mode;
      this.auth = { configured: true, account: null };
      this.history = [];
      this.hidden = []; // [element, property, previous value] we changed on Kick's page

      this._buildBox();
      this._buildSwitch();
      this._onStorage = (changes, area) => { if (area === 'local' && changes.twitchAuth) this.refreshAuth(); };
      chrome.storage.onChanged.addListener(this._onStorage);
      this.refreshAuth();
      this.timer = setInterval(() => this._sync(), POLL_MS);
      this._sync();
    }

    get target() {
      if (this.mode === 'twitch') return 'twitch';
      if (this.mode === 'both') return this.settings.sendTarget === 'twitch' ? 'twitch' : 'kick';
      return 'kick';
    }

    setMode(mode) { this.mode = mode; this._sync(); }

    applySettings(s) { this.settings = s; this.mode = s.mode; this._sync(); }

    async refreshAuth() {
      const r = await ask({ type: 'twitch:status' });
      if (r && 'configured' in r) this.auth = r;
      this._renderBox();
    }

    // ---------- the Twitch message box ----------
    _buildBox() {
      const { host, shadow } = shadowHost('ktc-composer');
      this.boxHost = host;
      this.box = el('div', 'box');
      shadow.appendChild(this.box);
    }

    _renderBox() {
      const { configured, account } = this.auth;
      const keepText = this.input ? this.input.value : '';
      this.box.replaceChildren();
      this.input = null;
      this.note = el('div', 'note');

      if (!configured) {
        this.box.appendChild(el('div', 'muted', "Chatting on Twitch isn't set up in this copy of the extension. Twitch chat is read-only."));
        return;
      }
      if (!account) {
        const b = el('button', 'signin');
        b.insertAdjacentHTML('beforeend', KTC.ICONS.twitch);
        b.appendChild(document.createTextNode('Sign in with Twitch to chat'));
        b.title = 'Optional. Reading Twitch chat works without signing in.';
        b.addEventListener('click', async () => {
          b.disabled = true;
          this._setNote('');
          const r = await ask({ type: 'twitch:login' });
          if (r && 'configured' in r) this.auth = r;
          this._renderBox();
          if (r && r.error) this._setNote(r.error, true);
        });
        this.box.append(b, this.note);
        return;
      }

      const row = el('div', 'row');
      const who = el('span', 'who');
      who.innerHTML = KTC.ICONS.twitch;
      who.title = `Chatting on Twitch as ${account.displayName}`;
      const input = el('textarea');
      input.rows = 1;
      input.maxLength = MAX_LEN + 50;
      input.spellcheck = true;
      input.placeholder = `Chat as ${account.displayName}`;
      input.title = `Chatting on Twitch as ${account.displayName}`;
      input.setAttribute('aria-label', `Message for twitch.tv/${this.getTwitch().login}`);
      input.value = keepText;
      const count = el('span', 'count');
      const send = el('button', 'send', 'Chat');
      send.title = 'Send to Twitch chat (Enter)';

      const update = () => {
        // Grow with the text up to 120px; only then allow scrolling. (scrollHeight is rounded, so at
        // display scaling like 125% a single line can measure a pixel over: never scroll for that.)
        if (!input.value || !input.isConnected || !input.offsetWidth) {
          // Empty, or not on screen yet (nothing to measure): one line.
          input.style.height = '';
          input.style.overflowY = 'hidden';
          input.scrollTop = 0;
          return finish();
        }
        input.style.height = 'auto';
        const full = input.scrollHeight;
        input.style.height = Math.min(full, 120) + 'px';
        input.style.overflowY = full > 122 ? 'auto' : 'hidden';
        if (full <= 122) input.scrollTop = 0;
        finish();
      };
      const finish = () => {
        const n = input.value.length;
        count.textContent = n > MAX_LEN - 50 ? String(MAX_LEN - n) : '';
        count.classList.toggle('over', n > MAX_LEN);
        send.disabled = this.sending || !input.value.trim() || n > MAX_LEN;
      };
      this.historyPos = this.history.length;
      input.addEventListener('input', update);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this._send(); }
        else if (e.key === 'ArrowUp' && !input.value.includes('\n') && input.selectionStart === 0 && this.historyPos > 0) {
          e.preventDefault(); input.value = this.history[--this.historyPos]; update();
        } else if (e.key === 'ArrowDown' && this.historyPos < this.history.length && input.selectionEnd === input.value.length) {
          e.preventDefault(); this.historyPos++; input.value = this.history[this.historyPos] || ''; update();
        } else if (e.key === 'Escape') input.blur();
      });
      send.addEventListener('click', () => this._send());
      row.append(who, input, count, send);
      this.box.append(row, this.note);
      this.input = input;
      this.sendBtn = send;
      this._update = update;
      update();
    }

    _setNote(text, isError) {
      if (!this.note) return;
      clearTimeout(this.noteTimer);
      this.note.textContent = text;
      this.note.classList.toggle('err', !!isError);
      if (text) this.noteTimer = setTimeout(() => { if (this.note) this.note.textContent = ''; }, 7000);
    }

    async _send() {
      const input = this.input;
      if (!input || this.sending) return;
      const message = input.value.replace(/\s*\n\s*/g, ' ').trim();
      if (!message || message.length > MAX_LEN) return;
      const { login, roomId } = this.getTwitch();
      this.sending = true;
      this._update();
      const r = await ask({ type: 'twitch:send', channel: login, roomId, message });
      this.sending = false;
      if (r && r.ok) {
        this.history.push(message);
        if (this.history.length > 50) this.history.shift();
        this.historyPos = this.history.length;
        if (this.input === input) { input.value = ''; this._setNote(''); }
      } else if (r && r.signedOut) {
        await this.refreshAuth();
        this._setNote(r.error, true);
      } else {
        this._setNote((r && r.error) || "Couldn't send to Twitch.", true);
      }
      if (this.input === input) { this._update(); input.focus(); }
    }

    // ---------- the Both-mode Kick / Twitch switch ----------
    _buildSwitch() {
      const { host, shadow } = shadowHost('ktc-send-target');
      this.switchHost = host;
      host.style.flex = 'none';
      host.style.marginRight = '6px';
      const wrap = el('div', 'switch');
      wrap.title = 'Choose which chat your messages go to';
      wrap.appendChild(el('span', 'label', 'Chat in'));
      this.switchWrap = wrap;
      const seg = el('div', 'seg');
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', 'Send messages to');
      this.targetButtons = {};
      for (const [t, label] of [['kick', 'Kick'], ['twitch', 'Twitch']]) {
        const b = el('button');
        b.dataset.target = t;
        b.setAttribute('role', 'radio');
        b.insertAdjacentHTML('beforeend', KTC.ICONS[t]);
        b.appendChild(el('span', 'txt', label));
        b.title = `Send your messages to ${label} chat`;
        b.setAttribute('aria-label', `${label} chat`);
        b.addEventListener('click', () => this._pickTarget(t));
        seg.appendChild(b);
        this.targetButtons[t] = b;
      }
      seg.addEventListener('keydown', (e) => {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          const next = this.target === 'kick' ? 'twitch' : 'kick';
          this._pickTarget(next);
          this.targetButtons[next].focus();
        }
      });
      wrap.appendChild(seg);
      shadow.appendChild(wrap);
    }

    _pickTarget(t) {
      if (this.settings.sendTarget === t) return;
      this.settings = Object.assign({}, this.settings, { sendTarget: t });
      KTC.saveSettings({ sendTarget: t });
      this._sync();
      if (t === 'twitch' && this.input) this.input.focus();
      else if (t === 'kick') {
        const kickInput = document.querySelector('#chat-input-wrapper [contenteditable="true"]');
        if (kickInput) kickInput.focus();
      }
    }

    // ---------- placing things in Kick's footer ----------
    _hide(elm, prop, value) {
      if (!elm || this.hidden.some(([e, p]) => e === elm && p === prop)) return;
      this.hidden.push([elm, prop, elm.style[prop]]);
      elm.style[prop] = value;
    }

    _restoreKick() {
      for (const [elm, prop, prev] of this.hidden) elm.style[prop] = prev;
      this.hidden = [];
    }

    _sync() {
      const footer = document.getElementById('chatroom-footer');
      const wrapper = footer && footer.querySelector('#chat-input-wrapper');
      const cog = footer && (footer.querySelector('button[aria-label="Chat Settings"]') ||
        (footer.querySelector('[data-ds-icon="Settings"]') || {}).closest?.('button'));
      const kickSend = footer && footer.querySelector('#send-message-button');

      // Kick re-rendered or replaced the elements we touched: start over.
      if (this.hidden.some(([e]) => !e.isConnected)) this.hidden = this.hidden.filter(([e]) => e.isConnected);

      const twitch = this.target === 'twitch';
      if (wrapper && twitch) {
        if (this.boxHost.previousElementSibling !== wrapper) wrapper.after(this.boxHost);
        this._hide(wrapper, 'display', 'none');
        // Hidden but still taking its space, so the switch next to it doesn't jump around.
        if (kickSend) this._hide(kickSend, 'visibility', 'hidden');
        // Kick's "Followers only" / "Slow mode" notes describe Kick's chat, not Twitch's.
        for (const note of footer.querySelectorAll('[aria-label^="Chat state"]')) this._hide(note, 'display', 'none');
        if (!this.input && !this.box.childElementCount) this._renderBox();
        else if (this._update && this.input) this._update(); // re-measure now that it's on screen
      } else {
        if (this.boxHost.isConnected) {
          const focused = this.boxHost.shadowRoot.activeElement;
          this.boxHost.remove();
          if (focused && wrapper) { const k = wrapper.querySelector('[contenteditable="true"]'); if (k) k.focus(); }
        }
        this._restoreKick();
      }

      const holder = cog && cog.parentElement; // Kick's right-hand group (cog + Chat button)
      if (holder && holder.parentElement && this.mode === 'both') {
        if (this.switchHost.nextElementSibling !== holder) holder.parentElement.insertBefore(this.switchHost, holder);
        this._fitSwitch(footer, holder);
      } else if (this.switchHost.isConnected) this.switchHost.remove();
      for (const [t, b] of Object.entries(this.targetButtons)) {
        b.setAttribute('aria-checked', String(t === this.target));
        b.tabIndex = t === this.target ? 0 : -1;
      }
    }

    // Use the labelled switch when it fits, otherwise icons only, so Kick's Chat button never spills out.
    _fitSwitch(footer, holder) {
      const wrap = this.switchWrap;
      const row = holder.parentElement;
      // Try the labelled version and keep it only if nothing spills out. This all happens before
      // the browser paints, so there's no flicker.
      wrap.classList.remove('compact');
      const limit = Math.min(footer.getBoundingClientRect().right, row.getBoundingClientRect().right);
      const overflow = Math.max(row.scrollWidth - row.clientWidth, holder.getBoundingClientRect().right - limit);
      if (overflow > 0) wrap.classList.add('compact');
    }

    destroy() {
      clearInterval(this.timer);
      clearTimeout(this.noteTimer);
      chrome.storage.onChanged.removeListener(this._onStorage);
      this.boxHost.remove();
      this.switchHost.remove();
      this._restoreKick();
    }
  }

  KTC.Composer = Composer;
})();
