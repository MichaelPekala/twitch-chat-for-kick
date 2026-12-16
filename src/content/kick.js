// Kick chat via Kick's Pusher realtime feed (read-only; sending stays in Kick's own input box).
'use strict';

(function () {
  // Used only if Kick's realtime-config endpoint is unreachable.
  const FALLBACK_PUSHER = { appKey: '34bf7a0ff419a2a775b9', cluster: 'us2' };

  const KICK_EMOTE_RE = /\[emote:(\d+):([^\]]*)\]/g;

  const BADGE_STYLES = {
    broadcaster: { text: 'B', bg: '#e91916', title: 'Broadcaster' },
    moderator: { text: 'M', bg: '#00ad03', title: 'Moderator' },
    vip: { text: 'V', bg: '#e005b9', title: 'VIP' },
    og: { text: 'OG', bg: '#4b4b4b', title: 'OG' },
    verified: { text: '✓', bg: '#1da1f2', title: 'Verified' },
    founder: { text: 'F', bg: '#d4a017', title: 'Founder' },
    staff: { text: 'S', bg: '#53fc18', title: 'Kick Staff' },
    sub_gifter: { text: '🎁', bg: '#3a3a3a', title: 'Sub Gifter' },
    subscriber: { text: 'Sub', bg: '#53fc18', title: 'Subscriber' },
  };

  function parseMaybeJSON(v) {
    if (typeof v !== 'string') return v || {};
    try { return JSON.parse(v); } catch (_) { return {}; }
  }

  class KickChat {
    constructor(slug, { emotes, onMessage, onDelete, onClear, onStatus }) {
      this.slug = slug;
      this.emotes = emotes;
      this.onMessage = onMessage;
      this.onDelete = onDelete;
      this.onClear = onClear;
      this.onStatus = onStatus;
      this.info = null;
      this.ws = null;
      this.closed = false;
      this.retry = 0;
      this.pingTimer = null;
      this.clientId = crypto.randomUUID();
    }

    async init() {
      this.info = await KTC.fetchJSON(`https://kick.com/api/v2/channels/${encodeURIComponent(this.slug)}`, { credentials: 'include' });
      this.subBadges = (this.info.subscriber_badges || [])
        .map((b) => ({ months: b.months, url: b.badge_image && b.badge_image.src }))
        .filter((b) => b.url)
        .sort((a, b) => a.months - b.months);
      return this.info;
    }

    async _pusherConfig() {
      try {
        const res = await fetch(`https://web.kick.com/api/v1/realtime/channels/${this.info.id}/chat/connection`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            client: { id: this.clientId, type: 'web' },
            capabilities: { accepted_providers: [{ provider: 'pusher' }] },
          }),
        });
        const d = await res.json();
        const conn = (d.data && d.data.connections || []).find((c) => c.provider === 'pusher');
        if (conn && conn.credentials && conn.credentials.app_key) {
          return { appKey: conn.credentials.app_key, cluster: conn.credentials.cluster || 'us2' };
        }
      } catch (e) {
        KTC.log('Kick realtime config failed, using fallback', e.message);
      }
      return FALLBACK_PUSHER;
    }

    async connect() {
      if (this.closed) return;
      this.onStatus('connecting');
      const cfg = await this._pusherConfig();
      if (this.closed) return;
      const ws = new WebSocket(`wss://ws-${cfg.cluster}.pusher.com/app/${cfg.appKey}?protocol=7&client=js&version=8.4.0&flash=false`);
      this.ws = ws;
      const chatroom = `chatrooms.${this.info.chatroom.id}.v2`;

      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        const data = parseMaybeJSON(msg.data);
        switch (msg.event) {
          case 'pusher:connection_established':
            ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: chatroom } }));
            ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: `channel.${this.info.id}` } }));
            break;
          case 'pusher_internal:subscription_succeeded':
            if (msg.channel === chatroom) { this.retry = 0; this.onStatus('connected'); }
            break;
          case 'pusher:ping':
            ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
            break;
          case 'pusher:error':
            KTC.log('Kick pusher error', data);
            break;
          default:
            this._handleEvent(msg.event, data);
        }
      };
      ws.onopen = () => {
        clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (ws.readyState === 1) ws.send(JSON.stringify({ event: 'pusher:ping', data: {} }));
        }, 60000);
      };
      ws.onclose = () => {
        clearInterval(this.pingTimer);
        if (this.ws !== ws) return;
        this.onStatus('disconnected');
        if (this.closed) return;
        const delay = Math.min(30000, 1000 * 2 ** this.retry++);
        setTimeout(() => this.connect(), delay);
      };
      ws.onerror = () => ws.close();
    }

    close() {
      this.closed = true;
      clearInterval(this.pingTimer);
      if (this.ws) { try { this.ws.close(); } catch (_) {} }
      this.ws = null;
    }

    async loadHistory() {
      try {
        const d = await KTC.fetchJSON(`https://kick.com/api/v2/channels/${this.info.id}/messages`, { credentials: 'include' });
        return ((d.data && d.data.messages) || []).map((m) => this._toChatMessage(m)).filter(Boolean);
      } catch (e) {
        KTC.log('Kick history unavailable', e.message);
        return [];
      }
    }

    _handleEvent(name, data) {
      const ev = (name || '').replace(/^App\\Events\\/, '');
      switch (ev) {
        case 'ChatMessageEvent': {
          const m = this._toChatMessage(data);
          if (m) { m.ts = Date.now(); this.onMessage(m); }
          break;
        }
        case 'MessageDeletedEvent':
          if (data.message && data.message.id) this.onDelete({ source: 'kick', msgId: data.message.id });
          break;
        case 'UserBannedEvent':
          if (data.user && data.user.id) this.onDelete({ source: 'kick', userId: String(data.user.id) });
          break;
        case 'ChatroomClearEvent':
          this.onClear('kick');
          break;
        case 'SubscriptionEvent':
          if (data.username) {
            this.onMessage(this._system(`${data.username} subscribed${data.months > 1 ? ` for ${data.months} months` : ''}!`));
          }
          break;
        case 'GiftedSubscriptionsEvent': {
          const n = (data.gifted_usernames || []).length;
          if (n) this.onMessage(this._system(`${data.gifter_username || 'Someone'} gifted ${n} sub${n > 1 ? 's' : ''}!`));
          break;
        }
        default:
          break;
      }
    }

    _system(text) {
      return { source: 'kick', id: `kick-sys-${Date.now()}-${Math.random()}`, user: '', badges: [], fragments: [], ts: Date.now(), system: text };
    }

    _badges(identity) {
      const out = [];
      const v2 = (identity && identity.badges_v2) || [];
      if (v2.length) {
        for (const b of [...v2].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))) {
          if (b.image_url) out.push({ url: b.image_url, title: b.metadata && b.metadata.level ? `Level ${b.metadata.level}` : b.name });
        }
        return out;
      }
      for (const b of (identity && identity.badges) || []) {
        if (b.type === 'subscriber' && this.subBadges && this.subBadges.length) {
          const months = b.count || 1;
          let pick = this.subBadges[0];
          for (const s of this.subBadges) if (s.months <= months) pick = s;
          out.push({ url: pick.url, title: `Subscriber (${months} mo)` });
          continue;
        }
        const st = BADGE_STYLES[b.type];
        if (st) out.push({ text: st.text, bg: st.bg, title: b.text || st.title });
      }
      return out;
    }

    _fragments(content) {
      const out = [];
      let last = 0;
      KICK_EMOTE_RE.lastIndex = 0;
      let m;
      while ((m = KICK_EMOTE_RE.exec(content))) {
        if (m.index > last) out.push(...this.emotes.tokenize(content.slice(last, m.index), 'kick'));
        const url = `https://files.kick.com/emotes/${m[1]}/fullsize`;
        out.push({ t: 'emote', name: m[2], url, url2: url, provider: 'Kick' });
        last = m.index + m[0].length;
      }
      if (last < content.length) out.push(...this.emotes.tokenize(content.slice(last), 'kick'));
      return out;
    }

    _toChatMessage(d) {
      if (!d || !d.sender) return null;
      const s = d.sender;
      const identity = s.identity || {};
      const m = {
        source: 'kick',
        id: d.id,
        userId: String(s.id),
        login: s.slug || (s.username || '').toLowerCase(),
        user: s.username,
        color: KTC.readableColor(identity.color, s.username),
        badges: this._badges(identity),
        fragments: this._fragments(d.content || ''),
        ts: Date.parse(d.created_at) || Date.now(),
      };
      const meta = parseMaybeJSON(d.metadata);
      if (d.type === 'reply' && meta.original_sender) {
        m.reply = { user: meta.original_sender.username, text: (meta.original_message && meta.original_message.content || '').replace(KICK_EMOTE_RE, '$2') };
      }
      return m;
    }
  }

  KTC.KickChat = KickChat;
})();
