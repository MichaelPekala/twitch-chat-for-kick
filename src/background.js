// Background service worker: optional "Sign in with Twitch" so you can chat on Twitch from kick.com.
// The Twitch token lives only here and in chrome.storage.local; content scripts never see it.
'use strict';

// Client ID of the Twitch application registered at https://dev.twitch.tv/console/apps.
// It is public (the sign-in uses Twitch's implicit flow, which has no secret). Leave it empty to
// turn Twitch chatting off; reading Twitch chat never needs it. See README, "Chatting on Twitch".
const TWITCH_CLIENT_ID = 'vjstpbc2wfyum41j07yvh51xlazwlc';

const SCOPES = ['user:write:chat'];
const VALIDATE_EVERY_MS = 60 * 60 * 1000; // Twitch asks apps to re-check tokens hourly

const getAuth = () => chrome.storage.local.get({ twitchAuth: null }).then((r) => r.twitchAuth);
const setAuth = (twitchAuth) => chrome.storage.local.set({ twitchAuth });

function publicAccount(auth) {
  return auth ? { login: auth.login, displayName: auth.displayName, userId: auth.userId } : null;
}

async function helix(path, token, init = {}) {
  const res = await fetch(`https://api.twitch.tv/helix/${path}`, {
    ...init,
    headers: {
      'Client-Id': TWITCH_CLIENT_ID,
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  let body = null;
  try { body = await res.json(); } catch (_) { /* empty body */ }
  return { status: res.status, body };
}

async function validate(token) {
  const res = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${token}` } });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`validate ${res.status}`);
  return res.json();
}

// Returns the signed-in account, re-validating the token when it's due. Clears it if Twitch revoked it.
async function status() {
  if (!TWITCH_CLIENT_ID) return { configured: false, account: null };
  const auth = await getAuth();
  if (!auth) return { configured: true, account: null };
  if (Date.now() - (auth.validatedAt || 0) > VALIDATE_EVERY_MS) {
    try {
      const v = await validate(auth.token);
      if (!v) { await setAuth(null); return { configured: true, account: null }; }
      auth.validatedAt = Date.now();
      await setAuth(auth);
    } catch (_) { /* offline: keep the account, sending will tell */ }
  }
  return { configured: true, account: publicAccount(auth) };
}

async function login() {
  if (!TWITCH_CLIENT_ID) return { configured: false, account: null };
  const state = crypto.randomUUID();
  const url = new URL('https://id.twitch.tv/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: TWITCH_CLIENT_ID,
    redirect_uri: chrome.identity.getRedirectURL(),
    response_type: 'token',
    scope: SCOPES.join(' '),
    state,
  });
  let redirect;
  try {
    redirect = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true });
  } catch (e) {
    return { configured: true, account: null, error: 'Sign-in was cancelled.' };
  }
  const params = new URLSearchParams(new URL(redirect).hash.slice(1));
  const query = new URL(redirect).searchParams;
  if (query.get('error')) return { configured: true, account: null, error: query.get('error_description') || query.get('error') };
  const token = params.get('access_token');
  if (!token || params.get('state') !== state) return { configured: true, account: null, error: 'Twitch sign-in failed.' };

  const v = await validate(token);
  if (!v) return { configured: true, account: null, error: 'Twitch rejected the sign-in.' };
  let displayName = v.login;
  try {
    const u = await helix('users', token);
    displayName = (u.body && u.body.data && u.body.data[0] && u.body.data[0].display_name) || v.login;
  } catch (_) { /* fall back to the login name */ }
  const auth = { token, userId: v.user_id, login: v.login, displayName, validatedAt: Date.now() };
  await setAuth(auth);
  return { configured: true, account: publicAccount(auth) };
}

async function logout() {
  const auth = await getAuth();
  await setAuth(null);
  if (auth && TWITCH_CLIENT_ID) {
    // Revoke so the token stops working everywhere, not just here.
    fetch('https://id.twitch.tv/oauth2/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: TWITCH_CLIENT_ID, token: auth.token }),
    }).catch(() => {});
  }
  return { configured: !!TWITCH_CLIENT_ID, account: null };
}

async function send({ channel, roomId, message, replyTo }) {
  const auth = await getAuth();
  if (!TWITCH_CLIENT_ID || !auth) return { ok: false, signedOut: true, error: 'Sign in with Twitch to chat.' };
  const text = String(message || '').trim();
  if (!text) return { ok: false, error: 'Message is empty.' };

  let broadcasterId = roomId;
  if (!broadcasterId) {
    const u = await helix(`users?login=${encodeURIComponent(channel)}`, auth.token);
    broadcasterId = u.body && u.body.data && u.body.data[0] && u.body.data[0].id;
    if (!broadcasterId) return { ok: false, error: `Couldn't find twitch.tv/${channel}.` };
  }

  const body = { broadcaster_id: broadcasterId, sender_id: auth.userId, message: text };
  if (replyTo) body.reply_parent_message_id = replyTo;
  const r = await helix('chat/messages', auth.token, { method: 'POST', body: JSON.stringify(body) });

  if (r.status === 401) {
    await setAuth(null);
    return { ok: false, signedOut: true, error: 'Your Twitch sign-in expired. Sign in again to chat.' };
  }
  if (r.status === 429) return { ok: false, error: "You're sending messages too quickly." };
  if (r.status !== 200) return { ok: false, error: (r.body && r.body.message) || `Twitch returned an error (${r.status}).` };
  const d = r.body && r.body.data && r.body.data[0];
  if (d && !d.is_sent) return { ok: false, error: (d.drop_reason && d.drop_reason.message) || 'Twitch did not send the message.' };
  return { ok: true };
}

const HANDLERS = {
  'twitch:status': status,
  'twitch:login': login,
  'twitch:logout': logout,
  'twitch:send': send,
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handler = msg && HANDLERS[msg.type];
  if (!handler) return false;
  // Only our own pages and our content scripts on kick.com may use the account.
  const from = sender.url || '';
  if (sender.id !== chrome.runtime.id) return false;
  if (!from.startsWith(chrome.runtime.getURL('')) && !/^https:\/\/kick\.com\//.test(from)) return false;
  handler(msg).then(reply, (e) => reply({ ok: false, error: String(e && e.message || e) }));
  return true; // async reply
});
