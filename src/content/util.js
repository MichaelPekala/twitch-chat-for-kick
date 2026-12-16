// Shared helpers and settings. Content scripts listed together in the manifest
// share one isolated-world global scope, so everything hangs off `KTC`.
'use strict';

var KTC = globalThis.KTC || (globalThis.KTC = {});

KTC.DEFAULT_SETTINGS = {
  mode: 'both',              // 'kick' | 'both' | 'twitch'
  channelMap: {},            // kickSlug -> twitchLogin (when the names differ)
  seventv: true,
  bttv: true,
  ffz: true,
  badges: true,
  timestamps: false,
  sourceIcons: true,
  loadHistory: true,
  nativeKickInKickMode: true, // in Kick-only mode, show Kick's own chat instead of ours
  sendTarget: 'kick',        // in Both mode, which chat your messages go to: 'kick' | 'twitch'
  fontSize: 14,
  maxMessages: 250,
};

// Brand marks used by the panel and the chat box.
KTC.ICONS = {
  twitch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#9146FF" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>',
  kick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#53FC18" d="M1.5 1h7v6h2.5V4h2.5V1h7v7.5H18V11h-2.5v2H18v2.5h2.5V23h-7v-3H11v-3H8.5v6h-7z"/></svg>',
};

KTC.loadSettings = function () {
  return new Promise((resolve) => {
    chrome.storage.sync.get(KTC.DEFAULT_SETTINGS, (s) => resolve(Object.assign({}, KTC.DEFAULT_SETTINGS, s)));
  });
};

KTC.saveSettings = function (patch) {
  return new Promise((resolve) => chrome.storage.sync.set(patch, resolve));
};

// Remembers recently opened Kick channels (local to this browser) so the popup can list
// their Twitch pairings, including default ones, for editing.
KTC.rememberChannel = function (slug) {
  chrome.storage.local.get({ recentChannels: [] }, ({ recentChannels }) => {
    const list = [slug, ...recentChannels.filter((s) => s !== slug)].slice(0, 20);
    chrome.storage.local.set({ recentChannels: list });
  });
};

KTC.log =(...a) => console.debug('[KT-Chat]', ...a);

KTC.fetchJSON = async function (url, opts = {}) {
  const res = await fetch(url, Object.assign({ headers: { Accept: 'application/json' } }, opts));
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
};

// Path segments on kick.com that are not channel pages.
KTC.RESERVED_PATHS = new Set([
  '', 'browse', 'categories', 'category', 'following', 'search', 'video', 'videos', 'clips',
  'dashboard', 'settings', 'subscriptions', 'messages', 'notifications', 'about', 'help',
  'login', 'signup', 'register', 'transactions', 'wallet', 'terms-of-service', 'privacy-policy',
  'community-guidelines', 'dmca-policy', 'legal', 'kick-partner-program', 'stream', 'auth',
  'oauth', 'drops', 'kicks', 'chatroom', 'emotes', 'api', 'support',
]);

// Returns the Kick channel slug for the current URL, or null.
KTC.channelFromLocation = function (loc = location) {
  const parts = loc.pathname.split('/').filter(Boolean).map((p) => p.toLowerCase());
  if (!parts.length) return null;
  if (parts[0] === 'popout' && parts[1]) return parts[1];
  if (KTC.RESERVED_PATHS.has(parts[0])) return null;
  if (!/^[a-z0-9_-]+$/.test(parts[0])) return null;
  return parts[0];
};

// --- color helpers: keep username colors readable on a dark background ---
KTC.hashColor = function (name) {
  const palette = ['#FF4A4A', '#4A9CFF', '#2ECC71', '#FF8C42', '#B57BFF', '#FFD24A', '#3DD6D0',
    '#FF6FB5', '#9ACD32', '#FF7F50', '#5F9EA0', '#DAA520', '#1E90FF', '#00C78C', '#E066FF'];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return palette[Math.abs(h) % palette.length];
};

KTC.readableColor = function (hex, name) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return KTC.hashColor(name || '');
  let n = parseInt(m[1], 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum < 0.35) {
    const t = 0.35 + (0.35 - lum); // mix toward white
    r = Math.round(r + (255 - r) * t); g = Math.round(g + (255 - g) * t); b = Math.round(b + (255 - b) * t);
  }
  return `rgb(${r},${g},${b})`;
};

// Tracks whether the *user* is scrolling an element (wheel, scrollbar drag, touch, keys),
// so scroll events caused by new messages arriving are never mistaken for "user scrolled up".
KTC.ScrollIntent = class {
  constructor(el) {
    this.el = el;
    this.last = 0;
    this.dragging = false;
    this.touching = false;
    const opts = { passive: true };
    this._wheel = (e) => { this.last = Date.now(); if (this.onWheel) this.onWheel(e); };
    this._down = (e) => {
      // A press on the scrollbar (outside the content box) starts a drag.
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left + el.clientWidth || e.clientY >= r.top + el.clientHeight) this.dragging = true;
    };
    this._up = () => { if (this.dragging) { this.dragging = false; this.last = Date.now(); } };
    this._tstart = () => { this.touching = true; };
    this._tend = () => { this.touching = false; this.last = Date.now(); };
    this._key = (e) => {
      if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' '].includes(e.key)) this.last = Date.now();
    };
    el.addEventListener('wheel', this._wheel, opts);
    el.addEventListener('pointerdown', this._down, opts);
    window.addEventListener('pointerup', this._up, opts);
    el.addEventListener('touchstart', this._tstart, opts);
    el.addEventListener('touchend', this._tend, opts);
    el.addEventListener('touchcancel', this._tend, opts);
    el.addEventListener('keydown', this._key, opts);
  }

  active() {
    return this.dragging || this.touching || Date.now() - this.last < 600;
  }

  destroy() {
    const el = this.el;
    el.removeEventListener('wheel', this._wheel);
    el.removeEventListener('pointerdown', this._down);
    window.removeEventListener('pointerup', this._up);
    el.removeEventListener('touchstart', this._tstart);
    el.removeEventListener('touchend', this._tend);
    el.removeEventListener('touchcancel', this._tend);
    el.removeEventListener('keydown', this._key);
  }
};

KTC.formatTime = function (ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};
