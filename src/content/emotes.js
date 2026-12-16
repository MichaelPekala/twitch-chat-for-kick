// Third-party emotes (7TV, BTTV, FFZ) and Twitch chat badges.
'use strict';

(function () {
  const BTTV_ZERO_WIDTH = new Set(['SoSnowy', 'IceCold', 'SantaHat', 'TopHat', 'ReinDeer', 'CandyCane', 'cvMask', 'cvHazmat']);

  const https = (u) => (u && u.startsWith('//') ? 'https:' + u : u);

  // ---- provider parsers: each returns an array of emote objects ----
  function from7tvSet(emotes, tag) {
    return (emotes || []).filter((e) => e && e.data && e.data.host).map((e) => {
      const host = https(e.data.host.url);
      return {
        name: e.name,
        url: `${host}/1x.webp`,
        url2: `${host}/2x.webp`,
        provider: tag,
        zw: ((e.flags || 0) & 1) === 1 || ((e.data.flags || 0) & 256) === 256,
      };
    });
  }

  function fromBttv(list, tag) {
    return (list || []).map((e) => ({
      name: e.code,
      url: `https://cdn.betterttv.net/emote/${e.id}/1x.webp`,
      url2: `https://cdn.betterttv.net/emote/${e.id}/2x.webp`,
      provider: tag,
      zw: BTTV_ZERO_WIDTH.has(e.code),
    }));
  }

  function fromFfzSets(sets, setIds, tag) {
    const out = [];
    for (const id of setIds) {
      const set = sets && sets[id];
      if (!set) continue;
      for (const e of set.emoticons || []) {
        const urls = e.animated || e.urls || {};
        out.push({
          name: e.name,
          url: https(urls['1']),
          url2: https(urls['2'] || urls['1']),
          provider: tag,
          zw: !!e.modifier,
        });
      }
    }
    return out;
  }

  const safe = (p) => p.catch((err) => { KTC.log('emote load failed', err.message); return []; });

  // Globals are shared by every channel; load them once per page.
  let globalsPromise = null;
  function loadGlobals() {
    if (globalsPromise) return globalsPromise;
    globalsPromise = Promise.all([
      safe(KTC.fetchJSON('https://7tv.io/v3/emote-sets/global').then((d) => from7tvSet(d.emotes, '7TV Global'))),
      safe(KTC.fetchJSON('https://api.betterttv.net/3/cached/emotes/global').then((d) => fromBttv(d, 'BTTV Global'))),
      safe(KTC.fetchJSON('https://api.frankerfacez.com/v1/set/global').then((d) => fromFfzSets(d.sets, d.default_sets || [], 'FFZ Global'))),
    ]).then(([stv, bttv, ffz]) => ({ seventv: stv, bttv, ffz }));
    return globalsPromise;
  }

  class EmoteStore {
    constructor(settings) {
      this.settings = settings;
      this.global = new Map();
      this.channel = new Map();      // emotes from the Twitch channel (7TV/BTTV/FFZ)
      this.kickChannel = new Map();  // 7TV emote set linked to the Kick account
      this._raw = { globals: null, twitch: null, kick: null };
      this._twitchLoaded = false;
    }

    _enabled(provider) {
      const s = this.settings;
      if (provider.startsWith('7TV')) return s.seventv;
      if (provider.startsWith('BTTV')) return s.bttv;
      if (provider.startsWith('FFZ')) return s.ffz;
      return true;
    }

    // Lower priority first; later entries overwrite earlier ones.
    _fill(map, groups) {
      map.clear();
      for (const list of groups) {
        for (const e of list || []) if (e.name && e.url && this._enabled(e.provider)) map.set(e.name, e);
      }
    }

    rebuild() {
      const g = this._raw.globals, t = this._raw.twitch, k = this._raw.kick;
      if (g) this._fill(this.global, [g.ffz, g.bttv, g.seventv]);
      if (t) this._fill(this.channel, [t.ffz, t.bttv, t.seventv]);
      if (k) this._fill(this.kickChannel, [k]);
    }

    async loadGlobals() {
      this._raw.globals = await loadGlobals();
      this.rebuild();
    }

    async loadTwitchChannel(twitchId, login) {
      if (this._twitchLoaded || !twitchId) return;
      this._twitchLoaded = true;
      const [seventv, bttv, ffz] = await Promise.all([
        safe(KTC.fetchJSON(`https://7tv.io/v3/users/twitch/${twitchId}`).then((d) => from7tvSet(d.emote_set && d.emote_set.emotes, '7TV Channel'))),
        safe(KTC.fetchJSON(`https://api.betterttv.net/3/cached/users/twitch/${twitchId}`).then((d) =>
          fromBttv([...(d.channelEmotes || []), ...(d.sharedEmotes || [])], 'BTTV Channel'))),
        safe(KTC.fetchJSON(`https://api.frankerfacez.com/v1/room/id/${twitchId}`).then((d) =>
          fromFfzSets(d.sets, Object.keys(d.sets || {}), 'FFZ Channel'))),
      ]);
      this._raw.twitch = { seventv, bttv, ffz };
      this.rebuild();
      KTC.log(`Twitch channel emotes (${login}): 7TV ${seventv.length}, BTTV ${bttv.length}, FFZ ${ffz.length}`);
    }

    async loadKick7tv(kickUserId) {
      if (!kickUserId) return;
      this._raw.kick = await safe(KTC.fetchJSON(`https://7tv.io/v3/users/kick/${kickUserId}`)
        .then((d) => from7tvSet(d.emote_set && d.emote_set.emotes, '7TV Kick')));
      this.rebuild();
      KTC.log(`Kick 7TV emotes: ${this._raw.kick.length}`);
    }

    lookup(name, source) {
      if (source === 'kick') return this.kickChannel.get(name) || this.channel.get(name) || this.global.get(name);
      return this.channel.get(name) || this.kickChannel.get(name) || this.global.get(name);
    }

    // Turns a plain-text string into fragments: text, emote, link.
    tokenize(text, source) {
      const out = [];
      const parts = text.split(/(\s+)/);
      let buf = '';
      const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
      for (const p of parts) {
        if (!p) continue;
        if (/^\s+$/.test(p)) { buf += p; continue; }
        const emote = this.lookup(p, source);
        if (emote) { flush(); out.push({ t: 'emote', name: p, url: emote.url, url2: emote.url2, provider: emote.provider, zw: emote.zw }); continue; }
        if (/^https?:\/\/[^\s]+$/i.test(p)) { flush(); out.push({ t: 'link', v: p }); continue; }
        if (/^@\w+/.test(p)) { flush(); out.push({ t: 'mention', v: p }); continue; }
        buf += p;
      }
      flush();
      return out;
    }
  }

  // ---- Twitch badges (via the public api.ivr.fi mirror of Helix badges) ----
  function badgeMap(list) {
    const m = new Map();
    for (const set of list || []) {
      for (const v of set.versions || []) {
        m.set(`${set.set_id}/${v.id}`, { url: v.image_url_1x, url2: v.image_url_2x, title: v.title || set.set_id });
      }
    }
    return m;
  }

  let globalBadgesPromise = null;
  class TwitchBadges {
    constructor() { this.global = new Map(); this.channel = new Map(); }
    async load(login) {
      if (!globalBadgesPromise) {
        globalBadgesPromise = KTC.fetchJSON('https://api.ivr.fi/v2/twitch/badges/global').then(badgeMap).catch(() => new Map());
      }
      const [g, c] = await Promise.all([
        globalBadgesPromise,
        KTC.fetchJSON(`https://api.ivr.fi/v2/twitch/badges/channel?login=${encodeURIComponent(login)}`).then(badgeMap).catch(() => new Map()),
      ]);
      this.global = g; this.channel = c;
    }
    get(set, version) {
      const key = `${set}/${version}`;
      return this.channel.get(key) || this.global.get(key) || null;
    }
  }

  KTC.EmoteStore = EmoteStore;
  KTC.TwitchBadges = TwitchBadges;
})();
