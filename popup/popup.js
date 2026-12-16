'use strict';

const DEFAULTS = {
  mode: 'both', channelMap: {}, seventv: true, bttv: true, ffz: true, badges: true, timestamps: false,
  sourceIcons: true, loadHistory: true, nativeKickInKickMode: true, fontSize: 14, maxMessages: 250,
  sendTarget: 'kick',
};

const clean = (v) => v.trim().toLowerCase().replace(/^.*(kick\.com|twitch\.tv)\//, '').replace(/[^a-z0-9_-]/g, '');
const cleanTwitch = (v) => clean(v).replace(/-/g, '');

let settings = DEFAULTS;
let recent = [];
let currentKick = null; // Kick channel in the active tab, if any

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Saves a pairing; an empty name, or the Kick name itself, means "use the default".
function savePair(kick, twitch) {
  const map = Object.assign({}, settings.channelMap);
  if (!twitch || twitch === kick) delete map[kick];
  else map[kick] = twitch;
  chrome.storage.sync.set({ channelMap: map });
}

function forget(kick) {
  const map = Object.assign({}, settings.channelMap);
  delete map[kick];
  chrome.storage.sync.set({ channelMap: map });
  chrome.storage.local.set({ recentChannels: recent.filter((s) => s !== kick) });
}

function renderLinks() {
  const map = settings.channelMap || {};
  // Only treat the tab as a channel once the extension has confirmed it (it's then in `recent`).
  const cur = currentKick && (recent.includes(currentKick) || map[currentKick]) ? currentKick : null;
  // Current channel first, then custom links, then other recently opened channels.
  const order = [];
  const add = (k) => { if (k && !order.includes(k)) order.push(k); };
  add(cur);
  Object.keys(map).sort().forEach(add);
  recent.forEach(add);

  const tbody = document.querySelector('#links tbody');
  tbody.replaceChildren();
  if (!order.length) {
    const tr = el('tr');
    const td = el('td', 'empty', 'Open a Kick channel to see it here, or add a link below.');
    td.colSpan = 3;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const kick of order) {
    const custom = Object.prototype.hasOwnProperty.call(map, kick);
    const tr = el('tr');

    const kcell = el('td', 'kname', kick);
    kcell.title = `kick.com/${kick}`;
    if (kick === cur) {
      const dot = el('span', 'here');
      dot.title = 'Open in this tab';
      kcell.appendChild(dot);
    }

    const tcell = el('td', 'tcell');
    const input = el('input', custom ? 'custom' : '');
    input.value = custom ? map[kick] : kick;
    input.placeholder = kick;
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `Twitch channel for ${kick}`);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    input.addEventListener('change', () => savePair(kick, cleanTwitch(input.value)));
    tcell.appendChild(input);
    tcell.appendChild(el('span', custom ? 'chip custom' : 'chip', custom ? 'custom' : 'default (same name)'));

    const acts = el('td');
    const box = el('div', 'actions');
    if (custom) {
      const reset = el('button', '', 'Reset');
      reset.title = `Go back to twitch.tv/${kick}`;
      reset.addEventListener('click', () => savePair(kick, ''));
      box.appendChild(reset);
    }
    if (kick !== cur) {
      const x = el('button', '', '✕');
      x.title = 'Remove from this list';
      x.setAttribute('aria-label', `Remove ${kick}`);
      x.addEventListener('click', () => forget(kick));
      box.appendChild(x);
    }
    acts.appendChild(box);

    tr.append(kcell, tcell, acts);
    tbody.appendChild(tr);
  }
}

function render() {
  const s = settings;
  const seg = document.getElementById('mode');
  seg.dataset.mode = s.mode;
  for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.mode === s.mode));

  for (const input of document.querySelectorAll('input[data-key]')) {
    if (input.type === 'checkbox') input.checked = !!s[input.dataset.key];
    else input.value = s[input.dataset.key];
  }
  document.getElementById('fsOut').textContent = `${s.fontSize}px`;
  // Don't rebuild the table under a field the user is typing in.
  const focused = document.activeElement;
  if (!(focused && focused.closest && focused.closest('#links tbody'))) renderLinks();
}

function load() {
  chrome.storage.sync.get(DEFAULTS, (s) => {
    settings = s;
    chrome.storage.local.get({ recentChannels: [] }, (l) => {
      recent = l.recentChannels;
      render();
    });
  });
}

document.getElementById('mode').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (b) chrome.storage.sync.set({ mode: b.dataset.mode });
});

for (const input of document.querySelectorAll('input[data-key]')) {
  input.addEventListener(input.type === 'range' ? 'input' : 'change', () => {
    const key = input.dataset.key;
    const value = input.type === 'checkbox' ? input.checked : Number(input.value);
    chrome.storage.sync.set({ [key]: value });
  });
}

document.getElementById('add').addEventListener('submit', (e) => {
  e.preventDefault();
  const kick = clean(document.getElementById('kickIn').value);
  const twitch = cleanTwitch(document.getElementById('twitchIn').value);
  if (!kick || !twitch) return;
  savePair(kick, twitch);
  if (!recent.includes(kick)) chrome.storage.local.set({ recentChannels: [kick, ...recent].slice(0, 20) });
  document.getElementById('kickIn').value = '';
  document.getElementById('twitchIn').value = '';
});

// ---------- Twitch account (optional sign-in for chatting) ----------
const ask = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, (r) => resolve(chrome.runtime.lastError ? null : r)));

function renderAccount(state, error) {
  const box = document.getElementById('account');
  box.replaceChildren();
  if (!state) { box.appendChild(el('span', 'acct-text', 'Checking…')); return; }
  if (!state.configured) {
    box.appendChild(el('span', 'acct-text', "Not available in this copy of the extension (no Twitch app is set up). Reading Twitch chat still works."));
    return;
  }
  if (state.account) {
    const who = el('span', 'acct-text');
    who.append('Signed in as ', el('b', '', state.account.displayName));
    const out = el('button', '', 'Sign out');
    out.addEventListener('click', async () => { out.disabled = true; renderAccount(await ask({ type: 'twitch:logout' })); });
    box.append(who, out);
  } else {
    const b = el('button', 'twitch-signin', 'Sign in with Twitch');
    b.addEventListener('click', async () => {
      b.disabled = true;
      const r = await ask({ type: 'twitch:login' });
      renderAccount(r, r && r.error);
    });
    box.append(el('span', 'acct-text', 'Not signed in. Twitch chat is read-only.'), b);
  }
  if (error) box.appendChild(el('div', 'acct-err', error));
}

async function loadAccount() { renderAccount(await ask({ type: 'twitch:status' })); }

const params = new URLSearchParams(location.search);
if (params.has('embedded')) document.documentElement.classList.add('embedded');

// Find the Kick channel: passed in when embedded in Kick's page, otherwise from the active tab.
if (params.has('embedded')) {
  currentKick = clean(params.get('channel') || '') || null;
  load();
} else chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const url = tabs && tabs[0] && tabs[0].url;
  if (url) {
    try {
      const u = new URL(url);
      if (u.hostname === 'kick.com') {
        const parts = u.pathname.split('/').filter(Boolean);
        const slug = clean((parts[0] === 'popout' ? parts[1] : parts[0]) || '');
        if (slug) currentKick = slug;
      }
    } catch (_) { /* ignore */ }
  }
  load();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.twitchAuth) loadAccount();
  else load();
});
renderAccount(null);
loadAccount();
