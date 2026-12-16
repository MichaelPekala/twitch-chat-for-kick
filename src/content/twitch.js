// Anonymous, read-only Twitch chat over IRC WebSocket.
'use strict';

(function () {
  const IRC_URL = 'wss://irc-ws.chat.twitch.tv:443';

  function unescapeTag(v) {
    return v.replace(/\\(.)/g, (_, c) => ({ s: ' ', ':': ';', '\\': '\\', r: '\r', n: '\n' }[c] ?? c));
  }

  // Parses one raw IRC line into { tags, prefix, command, params }.
  function parseIrc(line) {
    const msg = { tags: {}, prefix: '', command: '', params: [] };
    let i = 0;
    if (line[0] === '@') {
      const end = line.indexOf(' ');
      for (const kv of line.slice(1, end).split(';')) {
        const eq = kv.indexOf('=');
        if (eq === -1) msg.tags[kv] = '';
        else msg.tags[kv.slice(0, eq)] = unescapeTag(kv.slice(eq + 1));
      }
      i = end + 1;
    }
    if (line[i] === ':') {
      const end = line.indexOf(' ', i);
      msg.prefix = line.slice(i + 1, end);
      i = end + 1;
    }
    const rest = line.slice(i);
    const trailingIdx = rest.indexOf(' :');
    const head = trailingIdx === -1 ? rest : rest.slice(0, trailingIdx);
    const parts = head.split(' ').filter(Boolean);
    msg.command = parts.shift() || '';
    msg.params = parts;
    if (trailingIdx !== -1) msg.params.push(rest.slice(trailingIdx + 2));
    return msg;
  }

  // Splits text into fragments using Twitch's native `emotes` tag (code-point ranges).
  function nativeFragments(text, emotesTag) {
    if (!emotesTag) return [{ t: 'text', v: text }];
    const ranges = [];
    for (const group of emotesTag.split('/')) {
      const [id, positions] = group.split(':');
      if (!positions) continue;
      for (const pos of positions.split(',')) {
        const [s, e] = pos.split('-').map(Number);
        ranges.push({ id, s, e });
      }
    }
    ranges.sort((a, b) => a.s - b.s);
    const chars = Array.from(text);
    const out = [];
    let cursor = 0;
    for (const r of ranges) {
      if (r.s < cursor || r.e >= chars.length) continue;
      if (r.s > cursor) out.push({ t: 'text', v: chars.slice(cursor, r.s).join('') });
      const name = chars.slice(r.s, r.e + 1).join('');
      const base = `https://static-cdn.jtvnw.net/emoticons/v2/${r.id}/default/dark`;
      out.push({ t: 'emote', name, url: `${base}/1.0`, url2: `${base}/2.0`, provider: 'Twitch' });
      cursor = r.e + 1;
    }
    if (cursor < chars.length) out.push({ t: 'text', v: chars.slice(cursor).join('') });
    return out;
  }

  class TwitchChat {
    constructor(login, { emotes, badges, onMessage, onDelete, onStatus, onRoomId }) {
      this.login = login.toLowerCase();
      this.emotes = emotes;
      this.badges = badges;
      this.onMessage = onMessage;
      this.onDelete = onDelete;
      this.onStatus = onStatus;
      this.onRoomId = onRoomId;
      this.ws = null;
      this.closed = false;
      this.retry = 0;
    }

    connect() {
      if (this.closed) return;
      this.onStatus('connecting');
      const ws = new WebSocket(IRC_URL);
      this.ws = ws;
      ws.onopen = () => {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('PASS SCHMOOPIIE');
        ws.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`);
        ws.send(`JOIN #${this.login}`);
      };
      ws.onmessage = (ev) => {
        for (const line of ev.data.split('\r\n')) if (line) this._handle(parseIrc(line), false);
      };
      ws.onclose = () => {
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
      if (this.ws) { try { this.ws.close(); } catch (_) {} }
      this.ws = null;
    }

    async loadHistory() {
      try {
        const d = await KTC.fetchJSON(`https://recent-messages.robotty.de/api/v2/recent-messages/${this.login}?limit=60`);
        const out = [];
        for (const line of d.messages || []) {
          const m = this._handle(parseIrc(line), true);
          if (m) out.push(m);
        }
        return out;
      } catch (e) {
        KTC.log('Twitch history unavailable', e.message);
        return [];
      }
    }

    // Returns a chat message object for history lines; dispatches live ones.
    _handle(msg, isHistory) {
      switch (msg.command) {
        case 'PING':
          if (this.ws && this.ws.readyState === 1) this.ws.send(`PONG :${msg.params[0] || 'tmi.twitch.tv'}`);
          return null;
        case '001':
          return null;
        case 'JOIN':
          this.retry = 0;
          this.onStatus('connected');
          return null;
        case 'ROOMSTATE':
          if (msg.tags['room-id']) this.onRoomId(msg.tags['room-id']);
          return null;
        case 'RECONNECT':
          if (this.ws) this.ws.close();
          return null;
        case 'CLEARCHAT':
          if (!isHistory) {
            if (msg.tags['target-user-id']) this.onDelete({ source: 'twitch', userId: msg.tags['target-user-id'] });
          }
          return null;
        case 'CLEARMSG':
          if (!isHistory && msg.tags['target-msg-id']) this.onDelete({ source: 'twitch', msgId: msg.tags['target-msg-id'] });
          return null;
        case 'PRIVMSG':
        case 'USERNOTICE': {
          const m = this._toChatMessage(msg);
          if (!m) return null;
          if (isHistory) return m;
          this.onMessage(m);
          return null;
        }
        default:
          return null;
      }
    }

    _toChatMessage(msg) {
      const tags = msg.tags;
      if (tags['historical'] === '1' && (tags['rm-deleted'] === '1')) return null;
      let text = msg.command === 'PRIVMSG' ? (msg.params[1] || '') : (msg.params[1] || '');
      let action = false;
      const actionMatch = /^\u0001ACTION (.*)\u0001$/.exec(text);
      if (actionMatch) { text = actionMatch[1]; action = true; }

      const login = (msg.prefix.split('!')[0] || tags['login'] || '').toLowerCase();
      const display = tags['display-name'] || login;
      const badges = [];
      if (tags.badges) {
        for (const b of tags.badges.split(',')) {
          const [set, ver] = b.split('/');
          const badge = this.badges.get(set, ver);
          if (badge) badges.push(badge);
        }
      }

      const fragments = [];
      for (const f of nativeFragments(text, tags.emotes)) {
        if (f.t === 'text') fragments.push(...this.emotes.tokenize(f.v, 'twitch'));
        else fragments.push(f);
      }

      const m = {
        source: 'twitch',
        id: tags.id || `tw-${Date.now()}-${Math.random()}`,
        userId: tags['user-id'] || login,
        login,
        user: display,
        color: KTC.readableColor(tags.color, login),
        badges,
        fragments,
        ts: Number(tags['tmi-sent-ts']) || Date.now(),
        action,
      };
      if (tags['reply-parent-display-name']) {
        m.reply = { user: tags['reply-parent-display-name'], text: tags['reply-parent-msg-body'] || '' };
        // Twitch prepends "@user " to reply bodies; drop it since we show the reply line.
        const first = m.fragments[0];
        if (first && first.t === 'mention' && first.v.slice(1).toLowerCase() === m.reply.user.toLowerCase()) {
          m.fragments.shift();
          if (m.fragments[0] && m.fragments[0].t === 'text') m.fragments[0].v = m.fragments[0].v.replace(/^\s+/, '');
        }
      }
      if (msg.command === 'USERNOTICE') {
        m.system = tags['system-msg'] || '';
        if (!text) m.fragments = [];
      }
      return m;
    }
  }

  KTC.TwitchChat = TwitchChat;
})();
