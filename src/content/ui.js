// The unified chat panel. Lives in a Shadow DOM so Kick's styles can't leak in (or ours out).
'use strict';

(function () {
  const ICONS = KTC.ICONS;

  const PANEL_CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .root {
    --fs: 14px;
    position: relative; display: flex; flex-direction: column; width: 100%; height: 100%;
    font-family: Inter, "Segoe UI", Roboto, Arial, sans-serif; font-size: var(--fs); line-height: 1.6;
    color: #efeff1; background: transparent; overflow: hidden;
  }
  .root.floating { background: #111214; border: 1px solid #2a2c30; border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.5); }
  .bar {
    flex: none; display: flex; align-items: center; gap: 6px; padding: 6px; min-width: 0;
    border-bottom: 1px solid rgba(255,255,255,.07); background: rgba(17,18,20,.92); user-select: none;
  }
  .floating .bar { cursor: move; }
  .seg {
    position: relative; display: grid; grid-template-columns: auto auto auto; height: 26px;
    border-radius: 999px; background: #24262b; padding: 2px; flex: none;
  }
  .thumb {
    position: absolute; top: 2px; left: 0; width: 0; height: calc(100% - 4px);
    border-radius: 999px; background: linear-gradient(90deg, #53fc18, #9146ff);
  }
  .thumb.ready { transition: transform .22s cubic-bezier(.3,.7,.4,1), width .22s cubic-bezier(.3,.7,.4,1), background .22s; }
  .root[data-mode="kick"] .thumb { background: #53fc18; }
  .root[data-mode="twitch"] .thumb { background: #9146ff; }
  .seg button {
    position: relative; z-index: 1; border: 0; background: none; color: #adadb8; font: inherit; font-size: 12px;
    font-weight: 600; cursor: pointer; border-radius: 999px; display: flex; align-items: center; justify-content: center; gap: 4px;
    padding: 0 9px; white-space: nowrap;
  }
  .seg button svg { width: 12px; height: 12px; }
  .seg button[aria-checked="true"] { color: #0e0e10; }
  .root[data-mode="twitch"] .seg button[aria-checked="true"],
  .root[data-mode="both"] .seg button[aria-checked="true"] { color: #fff; }
  .root[data-mode="twitch"] .seg button[aria-checked="true"] svg path { fill: #fff; }
  .root[data-mode="kick"] .seg button[aria-checked="true"] svg path { fill: #0e0e10; }
  .seg button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
  .dots { display: flex; gap: 5px; align-items: center; margin-left: auto; flex: none; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #555; transition: background .2s; }
  .dot[data-state="connected"].kick { background: #53fc18; }
  .dot[data-state="connected"].twitch { background: #9146ff; }
  .dot[data-state="connecting"] { background: #e6b800; }
  .dot[data-state="disconnected"], .dot[data-state="error"] { background: #e53935; }
  .tbtn {
    border: 0; background: #24262b; color: #adadb8; font: inherit; font-size: 11px; padding: 3px 7px; border-radius: 6px;
    cursor: pointer; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    flex: 0 1 auto; min-width: 0;
  }
  .tbtn.pop { flex: none; }
  .tbtn:hover { background: #33363c; color: #fff; }
  .list { flex: 1; overflow-y: auto; overflow-x: hidden; padding: 4px 0; overscroll-behavior: contain; }
  .list::-webkit-scrollbar { width: 6px; }
  .list::-webkit-scrollbar-thumb { background: #3a3d42; border-radius: 3px; }
  .native .list, .native .more { display: none; }
  .msg { padding: 2px 10px; word-wrap: break-word; overflow-wrap: anywhere; border-left: 2px solid transparent; }
  .msg:hover { background: rgba(255,255,255,.04); }
  .root[data-mode="kick"] .list .msg.twitch, .root[data-mode="twitch"] .list .msg.kick { display: none; }
  .root[data-mode="both"] .msg.kick { border-left-color: rgba(83,252,24,.35); }
  .root[data-mode="both"] .msg.twitch { border-left-color: rgba(145,70,255,.45); }
  .src { display: inline-block; width: 1em; height: 1em; vertical-align: -0.15em; margin-right: 4px; }
  .src svg { width: 100%; height: 100%; display: block; }
  .no-src .src { display: none; }
  .time { color: #7a7d85; font-size: .85em; margin-right: 4px; font-variant-numeric: tabular-nums; }
  .no-time .time { display: none; }
  .badge { height: 1.15em; width: auto; vertical-align: -0.2em; margin-right: 3px; border-radius: 2px; }
  .tbadge {
    display: inline-block; font-size: .7em; font-weight: 700; line-height: 1.5; padding: 0 3px; margin-right: 3px;
    border-radius: 3px; color: #fff; vertical-align: .1em;
  }
  .no-badges .badges { display: none; }
  .name { font-weight: 700; }
  .msg[data-login]:not([data-login=""]) .name { cursor: pointer; }
  .msg[data-login]:not([data-login=""]) .name:hover { text-decoration: underline; }

  /* ---- user card ---- */
  .etip {
    position: absolute; z-index: 6; pointer-events: none; display: none; flex-direction: column; align-items: center;
    gap: 3px; padding: 8px 10px; max-width: 240px; background: #0e0e10; border: 1px solid #2f3237; border-radius: 8px;
    box-shadow: 0 6px 18px rgba(0,0,0,.6); text-align: center; font-size: 12px; line-height: 1.3; color: #efeff1;
  }
  .etip.show { display: flex; }
  .etip .layers { display: grid; margin-bottom: 3px; }
  .etip .layers img { grid-area: 1 / 1; height: 56px; width: auto; justify-self: center; align-self: center; }
  .etip .ename { font-weight: 700; font-size: 13px; overflow-wrap: anywhere; }
  .etip .eprov { color: #adadb8; }
  .etip .eprov b { font-weight: 600; }
  .etip .eprov.p-7tv b { color: #29b6f6; }
  .etip .eprov.p-bttv b { color: #d50014; }
  .etip .eprov.p-ffz b { color: #8fbcff; }
  .etip .eprov.p-twitch b { color: #a970ff; }
  .etip .eprov.p-kick b { color: #53fc18; }
  .etip .ezw { margin-top: 3px; padding-top: 4px; border-top: 1px solid #2f3237; }
  .card {
    position: absolute; left: 8px; right: 8px; max-width: 340px; margin: 0 auto; z-index: 5;
    display: flex; flex-direction: column; max-height: calc(100% - 52px); overflow: hidden;
    background: #1a1b1f; border: 1px solid #2f3237; border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,.6);
    font-size: 13px; line-height: 1.45;
  }
  .card-head { position: relative; display: flex; align-items: center; gap: 10px; padding: 12px 34px 12px 12px; border-bottom: 1px solid #2a2c30; }
  .card.twitch .card-head { background: linear-gradient(135deg, rgba(145,70,255,.35), transparent 75%); }
  .card.kick .card-head { background: linear-gradient(135deg, rgba(83,252,24,.22), transparent 75%); }
  .avatar {
    flex: none; width: 52px; height: 52px; border-radius: 50%; object-fit: cover; background: #2f3237;
    display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 700; color: #fff;
  }
  .card-id { min-width: 0; }
  .card-name { font-size: 16px; font-weight: 700; display: flex; align-items: center; gap: 6px; }
  .card-name .src { margin: 0; }
  .card-login { color: #8c8f97; font-size: 12px; }
  .card-badges { margin-top: 3px; }
  .card-close {
    position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; border: 0; border-radius: 6px;
    background: transparent; color: #adadb8; font-size: 16px; line-height: 1; cursor: pointer;
  }
  .card-close:hover { background: rgba(255,255,255,.1); color: #fff; }
  .card-body { padding: 10px 12px 12px; overflow-y: auto; }
  .card-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
  .card-tags span { background: #2f3237; color: #efeff1; border-radius: 4px; padding: 1px 6px; font-size: 11px; font-weight: 600; }
  .card-tags span.bad { background: #5c1f1f; color: #ffb4b4; }
  .card-bio { color: #c8c9cf; margin: 0 0 8px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .card-rows { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 0 0 10px; }
  .card-rows dt { color: #8c8f97; }
  .card-rows dd { margin: 0; }
  .card-status { color: #8c8f97; font-style: italic; margin-bottom: 10px; }
  .card-link {
    display: inline-block; background: #2f3237; color: #efeff1; text-decoration: none; border-radius: 6px;
    padding: 4px 10px; font-size: 12px; font-weight: 600; margin-bottom: 10px;
  }
  .card-link:hover { background: #3a3d43; }
  .card-recent-title { color: #8c8f97; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 4px; }
  .card-recent .msg { padding: 2px 0; border-left: 0; font-size: 13px; }
  .card-recent .msg .src { display: none; }
  .card-recent .msg .time { display: inline; }
  .action .body { font-style: italic; }
  .emote-wrap { display: inline-grid; vertical-align: middle; margin: -4px 1px; }
  .emote-wrap > img { grid-area: 1 / 1; height: 28px; width: auto; justify-self: center; align-self: center; }
  .link { color: #8ab4ff; text-decoration: none; }
  .link:hover { text-decoration: underline; }
  .mention { font-weight: 700; }
  .reply { font-size: .82em; color: #8c8f97; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .system { background: rgba(145,70,255,.12); padding-top: 4px; padding-bottom: 4px; }
  .system.kick { background: rgba(83,252,24,.08); }
  .system .sys { font-weight: 600; color: #d6c4ff; }
  .system.kick .sys { color: #b6f59a; }
  .notice { color: #9a9da5; font-style: italic; padding: 4px 10px; font-size: .9em; }
  .deleted { opacity: .4; }
  .deleted .body { color: #8c8f97; }
  .deleted img { filter: grayscale(1); }
  .more {
    position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); border: 0; border-radius: 999px;
    background: #2f3237; color: #fff; padding: 5px 12px; font: inherit; font-size: 12px; cursor: pointer;
    box-shadow: 0 4px 12px rgba(0,0,0,.4); display: none;
  }
  .more.show { display: block; }
  `;

  let sheet = null;
  function getSheet() {
    if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(PANEL_CSS); }
    return sheet;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  class ChatPanel {
    constructor({ settings, kickSlug, twitchLogin, onModeChange, onTwitchChannelEdit }) {
      this.settings = settings;
      this.kickSlug = kickSlug;
      this.onModeChange = onModeChange;
      this.onTwitchChannelEdit = onTwitchChannelEdit;
      this.queue = [];
      this.rafPending = false;
      this.stick = true;
      this.target = null;
      this.floating = false;

      this.host = document.createElement('div');
      this.host.id = 'ktc-unified-chat';
      const shadow = this.host.attachShadow({ mode: 'open' });
      shadow.adoptedStyleSheets = [getSheet()];

      this.root = el('div', 'root');
      shadow.appendChild(this.root);
      this._setupEmoteTips(shadow);

      // --- top bar ---
      const bar = el('div', 'bar');
      this.bar = bar;
      const seg = el('div', 'seg');
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', 'Chat source');
      this.thumb = el('div', 'thumb');
      seg.appendChild(this.thumb);
      // Keep the bubble matched to the selected button's real size (fonts load late, panel may start hidden).
      this.segObserver = new ResizeObserver(() => this._placeThumb());
      this.segObserver.observe(seg);
      this.modeButtons = {};
      for (const [mode, label] of [['kick', 'Kick'], ['both', 'Both'], ['twitch', 'Twitch']]) {
        const b = el('button');
        b.setAttribute('role', 'radio');
        b.dataset.mode = mode;
        if (mode !== 'both') b.insertAdjacentHTML('beforeend', ICONS[mode]);
        b.appendChild(document.createTextNode(label));
        b.title = mode === 'both' ? 'Show Kick and Twitch chat together' : `Show only ${label} chat`;
        b.addEventListener('click', () => this.onModeChange(mode));
        seg.appendChild(b);
        this.modeButtons[mode] = b;
      }
      seg.addEventListener('keydown', (e) => {
        const order = ['kick', 'both', 'twitch'];
        const i = order.indexOf(this.mode);
        if (e.key === 'ArrowRight' && i < 2) { this.onModeChange(order[i + 1]); this.modeButtons[order[i + 1]].focus(); }
        if (e.key === 'ArrowLeft' && i > 0) { this.onModeChange(order[i - 1]); this.modeButtons[order[i - 1]].focus(); }
      });
      bar.appendChild(seg);

      const dots = el('div', 'dots');
      this.dots = { kick: el('span', 'dot kick'), twitch: el('span', 'dot twitch') };
      this.dots.kick.title = 'Kick chat: connecting';
      this.dots.twitch.title = 'Twitch chat: connecting';
      dots.append(this.dots.kick, this.dots.twitch);
      bar.appendChild(dots);

      this.twBtn = el('button', 'tbtn');
      this.twBtn.addEventListener('click', () => {
        const v = prompt(`Twitch channel to merge with kick.com/${this.kickSlug}\n(leave empty to use "${this.kickSlug}")`, this.twitchLogin || '');
        if (v !== null) this.onTwitchChannelEdit(v.trim().toLowerCase().replace(/^.*twitch\.tv\//, '').replace(/[^a-z0-9_]/g, ''));
      });
      bar.appendChild(this.twBtn);

      const pop = el('button', 'tbtn pop', '↗');
      pop.title = 'Open Twitch chat in a popup (log in there to send Twitch messages)';
      pop.addEventListener('click', () => {
        window.open(`https://www.twitch.tv/popout/${this.twitchLogin}/chat?popout=`, `ktc-twitch-${this.twitchLogin}`, 'width=400,height=700');
      });
      bar.appendChild(pop);
      this.root.appendChild(bar);

      // --- message list ---
      this.list = el('div', 'list');
      // Only the user can pause auto-scroll. Scroll events caused by messages arriving or
      // emotes loading never count, so chat can't pause itself when it moves fast.
      this.intent = new KTC.ScrollIntent(this.list);
      this.intent.onWheel = (e) => {
        if (e.deltaY < 0 && this.list.scrollTop > 0) { this.stick = false; this.more.classList.add('show'); }
      };
      this.list.addEventListener('scroll', () => {
        if (this.tipFor) this._placeEmoteTip();
        const atBottom = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 30;
        if (this.intent.active()) {
          this.stick = atBottom;
          this.more.classList.toggle('show', !atBottom);
        } else if (this.stick && !atBottom) {
          this._scrollToBottom();
        } else if (!this.stick && atBottom) {
          this.stick = true;
          this.more.classList.remove('show');
        }
      }, { passive: true });
      // Emotes finishing loading can change line height; stay pinned to the bottom.
      this.list.addEventListener('load', () => { if (this.stick) this._scrollToBottom(); }, true);
      this.root.appendChild(this.list);

      this.more = el('button', 'more', 'More messages below ▼');
      this.more.addEventListener('click', () => { this.stick = true; this.more.classList.remove('show'); this._scrollToBottom(); });
      this.root.appendChild(this.more);

      // --- user cards ---
      this.card = null;
      this.list.addEventListener('click', (e) => {
        const name = e.target.closest('.name');
        if (!name) return;
        const row = name.closest('.msg');
        if (row && row.dataset.login) this.openCard(row, e.clientY);
      });
      // Close the card on clicks anywhere else (inside or outside the panel) or on Escape.
      this._onDocDown = (e) => {
        if (!this.card) return;
        const path = e.composedPath();
        if (path.includes(this.card)) return;
        if (path.some((n) => n.classList && n.classList.contains('name'))) return;
        this.closeCard();
      };
      this._onKey = (e) => { if (e.key === 'Escape') this.closeCard(); };
      document.addEventListener('mousedown', this._onDocDown, true);
      document.addEventListener('keydown', this._onKey);

      this.setTwitchLogin(twitchLogin);
      this.applySettings(settings);

      this._ro = new ResizeObserver(() => this._syncPosition());
    }

    // ---------- mounting ----------
    mount(target) {
      this.unmountPosition();
      this.target = target;
      this.floating = false;
      this.root.classList.remove('floating');
      const parent = target.parentElement;
      if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
      Object.assign(this.host.style, { position: 'absolute', zIndex: '', inset: '', width: '', height: '' });
      target.after(this.host);
      this._ro.observe(target);
      this._ro.observe(parent);
      this._syncPosition();
      this._applyNative();
      this._scrollToBottom();
    }

    mountFloating() {
      this.unmountPosition();
      this.floating = true;
      this.root.classList.add('floating');
      Object.assign(this.host.style, {
        position: 'fixed', top: '80px', right: '16px', left: 'auto', width: '360px', height: '70vh',
        zIndex: '2147483000', resize: 'both', overflow: 'hidden',
      });
      document.body.appendChild(this.host);
      this._enableDrag();
      this._scrollToBottom();
    }

    isMountedOn(target) {
      return this.target === target && this.host.isConnected && target.isConnected;
    }

    // Kick draws its "⏸ N new messages" button (and pinned messages) next to its list, in the same
    // box. While our panel covers that box, hide them too, or they float over our own chat.
    _coverKickExtras(cover) {
      if (!document.getElementById('ktc-cover-style')) {
        const st = document.createElement('style');
        st.id = 'ktc-cover-style';
        st.textContent = '.ktc-covered > :not(#ktc-unified-chat) { visibility: hidden !important; }';
        (document.head || document.documentElement).appendChild(st);
      }
      const box = this.target && this.target.parentElement;
      if (this.coveredBox && this.coveredBox !== box) this.coveredBox.classList.remove('ktc-covered');
      this.coveredBox = cover && box ? box : null;
      if (box) box.classList.toggle('ktc-covered', !!cover);
    }

    unmountPosition() {
      this._coverKickExtras(false);
      this._ro.disconnect();
      if (this.target) this.target.style.visibility = '';
      this.target = null;
      this.host.remove();
    }

    destroy() {
      this.intent.destroy();
      this.segObserver.disconnect();
      this.closeCard();
      document.removeEventListener('mousedown', this._onDocDown, true);
      document.removeEventListener('keydown', this._onKey);
      this.unmountPosition();
      this.queue = [];
    }

    // ---------- user card ----------
    openCard(row, clientY) {
      const source = row.classList.contains('kick') ? 'kick' : 'twitch';
      const login = row.dataset.login;
      const key = `${source}:${login}`;
      if (this.card && this.card.dataset.key === key) { this.closeCard(); return; }
      this.closeCard();
      if (source === 'kick' && this._openNativeKickCard(row)) return;
      this._closeNativeKickCard();

      const nameEl = row.querySelector('.name');
      const card = el('div', `card ${source}`);
      card.dataset.key = key;
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-label', `${nameEl.textContent} user info`);

      // Header: avatar placeholder, name, login, badges from the clicked message.
      const head = el('div', 'card-head');
      const avatar = el('div', 'avatar', (nameEl.textContent || '?').trim().charAt(0).toUpperCase());
      const id = el('div', 'card-id');
      const nm = el('div', 'card-name');
      const src = el('span', 'src');
      src.innerHTML = ICONS[source];
      const nmText = el('span', '', nameEl.textContent);
      nmText.style.color = nameEl.style.color;
      nm.append(src, nmText);
      id.appendChild(nm);
      if (login.toLowerCase() !== nameEl.textContent.toLowerCase()) id.appendChild(el('div', 'card-login', login));
      const badges = row.querySelector('.badges');
      if (badges) {
        const b = badges.cloneNode(true);
        b.className = 'card-badges';
        id.appendChild(b);
      }
      const close = el('button', 'card-close', '×');
      close.title = 'Close';
      close.setAttribute('aria-label', 'Close');
      close.addEventListener('click', () => this.closeCard());
      head.append(avatar, id, close);

      const body = el('div', 'card-body');
      const info = el('div');
      info.appendChild(el('div', 'card-status', 'Loading profile…'));
      body.appendChild(info);
      body.appendChild(this._recentMessages(source, row.dataset.uid));

      card.append(head, body);
      this.root.appendChild(card);
      this.card = card;
      this._cardY = clientY;
      this._positionCard();

      const channel = source === 'kick' ? this.kickSlug : this.twitchLogin;
      KTC.loadUserCard(source, login, channel).then((data) => {
        if (this.card !== card) return;
        if (data.avatar) {
          const img = el('img', 'avatar');
          img.src = data.avatar;
          img.alt = '';
          avatar.replaceWith(img);
        }
        info.replaceChildren(this._cardInfo(data));
        this._positionCard();
      }).catch((err) => {
        if (this.card !== card) return;
        KTC.log('user card failed', err.message);
        const fallback = source === 'kick' ? `https://kick.com/${encodeURIComponent(login)}` : `https://www.twitch.tv/${encodeURIComponent(login)}`;
        info.replaceChildren(el('div', 'card-status', "Couldn't load profile info."), this._profileLink(source, fallback));
        this._positionCard();
      });
    }

    // Kick names open Kick's own user card (with its follow, mod and gift actions). Kick's chat
    // keeps running hidden under this panel, so we click the same username there. Kick only keeps
    // recent rows rendered; for older messages this returns false and our own card is used.
    _openNativeKickCard(row) {
      const list = this.target;
      if (!list || !list.isConnected) return false;
      const names = new Set([row.querySelector('.name').textContent.toLowerCase(), row.dataset.login]);
      const buttons = [...list.querySelectorAll('button[title]')].filter((b) => names.has(b.title.toLowerCase()));
      const btn = buttons[buttons.length - 1];
      if (!btn) return false;
      // Kick places its card next to where the clicked name is on screen, which here is the
      // hidden copy, not the name you see. Shift Kick's hidden list so its copy sits exactly where
      // ours is, click, and shift it back. Kick measures during the click, so nothing visibly moves.
      const delta = row.querySelector('.name').getBoundingClientRect().top - btn.getBoundingClientRect().top;
      const prev = list.style.transform;
      list.style.transform = `translateY(${delta}px)`;
      try { btn.click(); } finally { list.style.transform = prev; }
      return true;
    }

    // Only one user card at a time: close Kick's before showing ours.
    _closeNativeKickCard() {
      const card = document.getElementById('user-identity');
      if (!card) return;
      const icon = card.querySelector('button svg[data-ds-icon="Cross"]');
      const btn = (icon && icon.closest('button')) || card.querySelector('button[aria-label="Close"]');
      if (btn) btn.click();
    }

    closeCard() {
      if (this.card) { this.card.remove(); this.card = null; }
    }

    _cardInfo(data) {
      const frag = document.createDocumentFragment();
      if (data.tags.length) {
        const tags = el('div', 'card-tags');
        for (const t of data.tags) tags.appendChild(el('span', t.kind === 'bad' ? 'bad' : '', t.text));
        frag.appendChild(tags);
      }
      if (data.bio) frag.appendChild(el('p', 'card-bio', data.bio));
      const dl = el('dl', 'card-rows');
      for (const r of data.rows) dl.append(el('dt', '', r.label), el('dd', '', r.value));
      frag.appendChild(dl);
      frag.appendChild(this._profileLink(data.source, data.profileUrl));
      return frag;
    }

    _profileLink(source, url) {
      const a = el('a', 'card-link', `View on ${source === 'kick' ? 'Kick' : 'Twitch'} ↗`);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }

    // The user's last messages that are still in the chat list.
    _recentMessages(source, uid) {
      const wrap = el('div', 'card-recent');
      const rows = [...this.list.querySelectorAll(`.msg.${source}[data-uid="${CSS.escape(uid)}"]:not(.system)`)].slice(-15);
      wrap.appendChild(el('div', 'card-recent-title', `Recent messages (${rows.length})`));
      for (const r of rows) {
        const c = r.cloneNode(true);
        for (const n of c.querySelectorAll('.badges, .name, .colon')) n.remove();
        c.removeAttribute('data-login');
        wrap.appendChild(c);
      }
      return wrap;
    }

    _positionCard() {
      const card = this.card;
      if (!card) return;
      const rootRect = this.root.getBoundingClientRect();
      const minTop = this.bar.offsetHeight + 6;
      const h = card.offsetHeight;
      let top = (this._cardY - rootRect.top) + 14;
      top = Math.min(top, rootRect.height - h - 8);
      card.style.top = `${Math.max(minTop, top)}px`;
    }

    _syncPosition() {
      const t = this.target;
      if (!t || !t.isConnected) return;
      const native = this.root.classList.contains('native');
      const box = t.parentElement; // Kick's message-list container (also holds its "More messages" button)
      if (native && box && box.parentElement) {
        // Kick's own chat is showing: give the bar its own row above Kick's list instead of
        // covering the list's top, where Kick puts its pause button and pinned messages.
        if (this.host.nextElementSibling !== box) box.before(this.host);
        Object.assign(this.host.style, { position: 'relative', top: '', left: '', width: '', height: 'auto', flex: 'none' });
        return;
      }
      if (this.host.previousElementSibling !== t) t.after(this.host);
      Object.assign(this.host.style, {
        position: 'absolute',
        flex: '',
        top: `${t.offsetTop}px`,
        left: `${t.offsetLeft}px`,
        width: `${t.offsetWidth}px`,
        height: native ? 'auto' : `${t.offsetHeight}px`,
      });
    }

    _enableDrag() {
      if (this._dragBound) return;
      this._dragBound = true;
      this.bar.addEventListener('mousedown', (e) => {
        if (!this.floating || e.target.closest('button')) return;
        const r = this.host.getBoundingClientRect();
        const dx = e.clientX - r.left, dy = e.clientY - r.top;
        const move = (ev) => {
          this.host.style.left = `${Math.max(0, ev.clientX - dx)}px`;
          this.host.style.top = `${Math.max(0, ev.clientY - dy)}px`;
          this.host.style.right = 'auto';
        };
        const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        e.preventDefault();
      });
    }

    // ---------- emote tooltips (instant, unlike the browser's title tooltip) ----------
    _setupEmoteTips(shadow) {
      this.etip = el('div', 'etip');
      this.etip.setAttribute('role', 'tooltip');
      this.root.appendChild(this.etip);
      shadow.addEventListener('mouseover', (e) => {
        const wrap = e.target.closest && e.target.closest('.emote-wrap');
        if (wrap && wrap !== this.tipFor) this._showEmoteTip(wrap);
        else if (!wrap && this.tipFor) this._hideEmoteTip();
      });
      shadow.addEventListener('mouseout', (e) => {
        if (this.tipFor && !(e.relatedTarget && this.tipFor.contains(e.relatedTarget))) this._hideEmoteTip();
      });
    }

    _showEmoteTip(wrap) {
      const imgs = [...wrap.querySelectorAll(':scope > img')];
      if (!imgs.length) return;
      this.tipFor = wrap;
      const tip = this.etip;
      tip.replaceChildren();
      const layers = el('div', 'layers');
      for (const img of imgs) {
        const big = el('img');
        big.src = img.currentSrc || img.src;
        // Prefer the 2x image so the preview is sharp.
        const two = (img.getAttribute('srcset') || '').split(',').map((x) => x.trim().split(' ')).find((x) => x[1] === '2x');
        if (two) big.src = two[0];
        big.alt = '';
        layers.appendChild(big);
      }
      tip.appendChild(layers);
      imgs.forEach((img, i) => {
        const part = el('div', i ? 'ezw' : '');
        part.appendChild(el('div', 'ename', img.alt));
        part.appendChild(this._providerLine(img.dataset.provider, i > 0));
        tip.appendChild(part);
      });
      tip.classList.add('show');
      this._placeEmoteTip();
    }

    // Keeps the tooltip on its emote while chat scrolls; hides it once the emote leaves view.
    _placeEmoteTip() {
      const wrap = this.tipFor, tip = this.etip;
      const r = wrap.getBoundingClientRect();
      const view = (wrap.closest('.list, .card') || this.root).getBoundingClientRect();
      if (!wrap.isConnected || r.bottom < view.top || r.top > view.bottom) { this._hideEmoteTip(); return; }
      const root = this.root.getBoundingClientRect();
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let top = r.top - root.top - th - 6;
      if (top < 4) top = r.bottom - root.top + 6; // no room above: show below
      const left = Math.max(4, Math.min(r.left - root.left + r.width / 2 - tw / 2, root.width - tw - 4));
      tip.style.top = `${Math.round(top)}px`;
      tip.style.left = `${Math.round(left)}px`;
    }

    _providerLine(provider = '', overlay) {
      const [name, scope] = provider.split(' ');
      const brands = { '7TV': ['7TV', 'p-7tv'], BTTV: ['BetterTTV', 'p-bttv'], FFZ: ['FrankerFaceZ', 'p-ffz'], Twitch: ['Twitch', 'p-twitch'], Kick: ['Kick', 'p-kick'] };
      const [brand, cls] = brands[name] || [provider, ''];
      const kind = scope === 'Global' ? 'global emote' : scope === 'Channel' ? 'channel emote'
        : scope === 'Kick' ? 'Kick channel emote' : 'emote';
      const line = el('div', `eprov ${cls}`);
      line.append(el('b', '', brand), ` ${overlay ? `overlay ${kind}` : kind}`);
      return line;
    }

    _hideEmoteTip() {
      if (!this.tipFor) return;
      this.tipFor = null;
      this.etip.classList.remove('show');
    }

    // ---------- state ----------
    setMode(mode) {
      this.mode = mode;
      this.root.dataset.mode = mode;
      for (const [m, b] of Object.entries(this.modeButtons)) {
        b.setAttribute('aria-checked', String(m === mode));
        b.tabIndex = m === mode ? 0 : -1;
      }
      this._placeThumb();
      this._applyNative();
      if (this.stick) this._scrollToBottom();
    }

    _placeThumb() {
      const b = this.modeButtons[this.mode];
      if (!b || !b.offsetWidth) return;
      this.thumb.style.width = b.offsetWidth + 'px';
      this.thumb.style.transform = `translateX(${b.offsetLeft}px)`;
      // Enable the slide animation only after the first real placement, so it doesn't sweep in on load.
      if (!this.thumb.classList.contains('ready')) requestAnimationFrame(() => this.thumb.classList.add('ready'));
    }

    _applyNative() {
      // Kick-only + "use Kick's native chat": collapse to just the bar and reveal Kick's list.
      const native = this.mode === 'kick' && this.settings.nativeKickInKickMode && !this.floating;
      this.root.classList.toggle('native', native);
      if (this.target) this.target.style.visibility = native ? '' : 'hidden';
      this._coverKickExtras(!native);
      this._syncPosition();
    }

    applySettings(s) {
      this.settings = s;
      this.root.style.setProperty('--fs', `${s.fontSize}px`);
      this.root.classList.toggle('no-time', !s.timestamps);
      this.root.classList.toggle('no-src', !s.sourceIcons);
      this.root.classList.toggle('no-badges', !s.badges);
      if (this.mode) this.setMode(s.mode);
    }

    setTwitchLogin(login) {
      this.twitchLogin = login;
      this.twBtn.textContent = `twitch: ${login}`;
      this.twBtn.title = `Merging Twitch chat from twitch.tv/${login} — click to change`;
    }

    setStatus(source, state) {
      const d = this.dots[source];
      d.dataset.state = state;
      d.title = `${source === 'kick' ? 'Kick' : 'Twitch'} chat: ${state}`;
    }

    // ---------- messages ----------
    enqueue(msg) {
      this.queue.push(msg);
      if (!this.rafPending) {
        this.rafPending = true;
        requestAnimationFrame(() => this._flush());
      }
    }

    _flush() {
      this.rafPending = false;
      if (!this.queue.length) return;
      const frag = document.createDocumentFragment();
      for (const m of this.queue) frag.appendChild(this._render(m));
      this.queue = [];
      this.list.appendChild(frag);
      this._trim();
      if (this.stick) this._scrollToBottom();
      // Once chat is full, trimming moves rows up without a scroll event: keep the tooltip on its emote.
      if (this.tipFor) this._placeEmoteTip();
    }

    // History arrives after some live messages may already be shown; insert in time order.
    addHistory(msgs) {
      if (!msgs.length) return;
      msgs.sort((a, b) => a.ts - b.ts);
      for (const m of msgs) {
        const node = this._render(m);
        let ref = this.list.firstElementChild;
        while (ref && Number(ref.dataset.ts) <= m.ts) ref = ref.nextElementSibling;
        this.list.insertBefore(node, ref);
      }
      this._trim();
      if (this.stick) this._scrollToBottom();
    }

    notice(text) {
      const n = el('div', 'notice', text);
      n.dataset.ts = String(Date.now());
      this.list.appendChild(n);
      if (this.stick) this._scrollToBottom();
    }

    deleteBy({ source, msgId, userId }) {
      const sel = msgId
        ? `.msg.${source}[data-id="${CSS.escape(msgId)}"]`
        : `.msg.${source}[data-uid="${CSS.escape(userId)}"]`;
      for (const n of this.list.querySelectorAll(sel)) n.classList.add('deleted');
    }

    clearSource(source) {
      for (const n of this.list.querySelectorAll(`.msg.${source}`)) n.remove();
      this.notice(`${source === 'kick' ? 'Kick' : 'Twitch'} chat was cleared by a moderator.`);
    }

    _trim() {
      // Hidden-by-mode messages count too, so allow room for both sources.
      const limit = this.settings.maxMessages * 2;
      const count = this.list.childElementCount;
      if (!this.stick) {
        // Paused: removing rows above what you're reading makes the view wobble by a fraction of a
        // pixel on every message. Wait until you're back at the bottom, unless a very long pause
        // piles up too much; then drop a big batch at once (one nudge instead of constant shaking).
        if (count < limit * 6) return;
        // Only drop rows well above the view, never ones you're reading.
        const keepFrom = this.list.getBoundingClientRect().top - 400;
        let n = count - limit * 4;
        while (n-- > 0) {
          const first = this.list.firstElementChild;
          if (!first || first.getBoundingClientRect().bottom > keepFrom) break;
          first.remove();
        }
        return;
      }
      let excess = count - limit;
      while (excess-- > 0 && this.list.firstElementChild) this.list.firstElementChild.remove();
    }

    _scrollToBottom() {
      this.list.scrollTop = this.list.scrollHeight;
      this.more.classList.remove('show');
    }

    _render(m) {
      const row = el('div', `msg ${m.source}`);
      row.dataset.id = m.id || '';
      row.dataset.uid = m.userId || '';
      row.dataset.login = m.login || '';
      row.dataset.ts = String(m.ts);
      if (m.action) row.classList.add('action');

      if (m.system) {
        row.classList.add('system');
        const head = el('div');
        const src = el('span', 'src');
        src.innerHTML = ICONS[m.source];
        head.append(src, el('span', 'sys', m.system));
        row.appendChild(head);
        if (!m.fragments.length) return row;
      }

      if (m.reply) {
        row.appendChild(el('div', 'reply', `↪ Replying to @${m.reply.user}: ${m.reply.text}`));
      }

      const line = m.system ? el('div') : row;
      if (!m.system) {
        const src = el('span', 'src');
        src.title = m.source === 'kick' ? 'Kick' : 'Twitch';
        src.innerHTML = ICONS[m.source];
        line.appendChild(src);
      }
      line.appendChild(el('span', 'time', KTC.formatTime(m.ts)));

      if (m.badges && m.badges.length) {
        const bs = el('span', 'badges');
        for (const b of m.badges) {
          if (b.url) {
            const img = el('img', 'badge');
            img.src = b.url;
            if (b.url2) img.srcset = `${b.url} 1x, ${b.url2} 2x`;
            img.alt = b.title || '';
            img.title = b.title || '';
            img.loading = 'lazy';
            bs.appendChild(img);
          } else {
            const t = el('span', 'tbadge', b.text);
            t.style.background = b.bg;
            t.title = b.title || '';
            bs.appendChild(t);
          }
        }
        line.appendChild(bs);
      }

      const name = el('span', 'name', m.user);
      name.style.color = m.color;
      if (m.login) name.title = 'Click for user info';
      line.appendChild(name);
      line.appendChild(el('span', 'colon', m.action ? ' ' : ': '));

      const body = el('span', 'body');
      if (m.action) body.style.color = m.color;
      let lastWrap = null;
      for (const f of m.fragments) {
        if (f.t === 'emote') {
          const img = el('img');
          img.src = f.url;
          if (f.url2 && f.url2 !== f.url) img.srcset = `${f.url} 1x, ${f.url2} 2x`;
          img.alt = f.name;
          img.dataset.provider = f.provider;
          if (f.zw) img.dataset.zw = '1';
          if (f.zw && lastWrap) { lastWrap.appendChild(img); continue; }
          const wrap = el('span', 'emote-wrap');
          wrap.appendChild(img);
          body.appendChild(wrap);
          lastWrap = wrap;
          continue;
        }
        if (f.t === 'text' && /^\s+$/.test(f.v) && lastWrap) {
          // whitespace between emotes keeps zero-width stacking possible
          body.appendChild(document.createTextNode(f.v));
          continue;
        }
        lastWrap = null;
        if (f.t === 'link') {
          const a = el('a', 'link', f.v);
          a.href = f.v;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          body.appendChild(a);
        } else if (f.t === 'mention') {
          body.appendChild(el('span', 'mention', f.v));
        } else {
          body.appendChild(document.createTextNode(f.v));
        }
      }
      line.appendChild(body);
      if (line !== row) row.appendChild(line);
      return row;
    }
  }

  KTC.ChatPanel = ChatPanel;
})();
