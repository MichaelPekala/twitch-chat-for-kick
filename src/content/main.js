// Wires Kick chat + Twitch chat + emotes into the panel, and follows Kick's SPA navigation.
'use strict';

(function () {
  const CHAT_SELECTOR = '#chatroom-messages';
  const FLOATING_AFTER_MS = 12000;

  class ChannelSession {
    constructor(slug, settings) {
      this.slug = slug;
      this.settings = settings;
      this.destroyed = false;
      this.timers = [];
    }

    twitchLoginFor(settings = this.settings) {
      return (settings.channelMap && settings.channelMap[this.slug]) || this.slug;
    }

    async start() {
      this.emotes = new KTC.EmoteStore(this.settings);
      const globals = this.emotes.loadGlobals();

      this.kick = new KTC.KickChat(this.slug, {
        emotes: this.emotes,
        onMessage: (m) => this.panel && this.panel.enqueue(m),
        onDelete: (d) => this.panel && this.panel.deleteBy(d),
        onClear: (src) => this.panel && this.panel.clearSource(src),
        onStatus: (s) => this.panel && this.panel.setStatus('kick', s),
      });
      try {
        await this.kick.init();
      } catch (e) {
        KTC.log(`"${this.slug}" is not a Kick channel (or Kick API unavailable):`, e.message);
        return;
      }
      if (this.destroyed) return;
      KTC.rememberChannel(this.slug);

      this.panel = new KTC.ChatPanel({
        settings: this.settings,
        kickSlug: this.slug,
        twitchLogin: this.twitchLoginFor(),
        onModeChange: (mode) => {
          this.settings.mode = mode;
          this.panel.setMode(mode);
          if (this.composer) this.composer.setMode(mode);
          KTC.saveSettings({ mode });
        },
        onTwitchChannelEdit: (login) => {
          const map = Object.assign({}, this.settings.channelMap);
          if (!login || login === this.slug) delete map[this.slug];
          else map[this.slug] = login;
          KTC.saveSettings({ channelMap: map }); // storage listener restarts Twitch
        },
      });
      this.panel.setMode(this.settings.mode);
      this.settingsTab = new KTC.KickSettingsTab(() => this.slug);
      this.composer = new KTC.Composer({
        settings: this.settings,
        getTwitch: () => ({ login: this.twitchLogin, roomId: this.twitchRoomId }),
      });
      this.panel.setStatus('kick', 'connecting');
      this.panel.setStatus('twitch', 'connecting');
      this._startMountWatcher();

      this.emotes.loadKick7tv(this.kick.info.user_id);
      this.kick.connect();
      this._startTwitch(this.twitchLoginFor());

      if (this.settings.loadHistory) {
        // Give emotes a moment so history renders with them.
        await Promise.race([Promise.all([globals, this._twitchEmotesReady]), new Promise((r) => setTimeout(r, 4000))]);
        if (this.destroyed) return;
        const [k, t] = await Promise.all([this.kick.loadHistory(), this.twitch ? this.twitch.loadHistory() : []]);
        if (!this.destroyed) this.panel.addHistory([...k, ...t]);
      }
    }

    _startTwitch(login) {
      this.twitchLogin = login;
      this.twitchRoomId = null;
      let resolveReady;
      this._twitchEmotesReady = new Promise((r) => { resolveReady = r; });
      const badges = new KTC.TwitchBadges();
      badges.load(login);
      let gotRoom = false;
      const twitch = new KTC.TwitchChat(login, {
        emotes: this.emotes,
        badges,
        onMessage: (m) => this.panel.enqueue(m),
        onDelete: (d) => this.panel.deleteBy(d),
        onStatus: (s) => { if (this.twitch === twitch) this.panel.setStatus('twitch', s); },
        onRoomId: (id) => {
          gotRoom = true;
          if (this.twitch === twitch) this.twitchRoomId = id;
          this.emotes.loadTwitchChannel(id, login).then(resolveReady, resolveReady);
        },
      });
      this.twitch = twitch;
      twitch.connect();
      this.timers.push(setTimeout(() => {
        if (!gotRoom && this.twitch === twitch && !this.destroyed) {
          resolveReady();
          this.panel.notice(`Couldn't find twitch.tv/${login}. If this streamer uses a different Twitch name, click "twitch: ${login}" above to set it.`);
        }
      }, 8000));
    }

    restartTwitch(login) {
      if (this.twitch) this.twitch.close();
      this.emotes._twitchLoaded = false;
      this.emotes._raw.twitch = null;
      this.emotes.channel.clear();
      this.panel.setTwitchLogin(login);
      this.panel.clearSource('twitch');
      this.panel.notice(`Now merging Twitch chat from twitch.tv/${login}`);
      this._startTwitch(login);
    }

    applySettings(next) {
      const prevLogin = this.twitchLoginFor();
      this.settings = next;
      if (!this.panel) return;
      this.emotes.settings = next;
      this.emotes.rebuild();
      this.panel.applySettings(next);
      this.composer.applySettings(next);
      const login = this.twitchLoginFor(next);
      if (login !== prevLogin) this.restartTwitch(login);
    }

    _startMountWatcher() {
      const startedAt = Date.now();
      this.scrollFix = new KTC.KickScrollFix();
      const check = () => {
        if (this.destroyed) return;
        const target = document.querySelector(CHAT_SELECTOR);
        if (target) {
          this.everMounted = true;
          this.scrollFix.attach(target);
          if (!this.panel.isMountedOn(target)) this.panel.mount(target);
        } else if (!this.everMounted && !this.panel.floating && Date.now() - startedAt > FLOATING_AFTER_MS) {
          // Kick changed its layout (or chat is collapsed): fall back to a floating window.
          this.panel.mountFloating();
        } else if (this.panel.target && !this.panel.target.isConnected) {
          this.panel.unmountPosition();
        }
      };
      check();
      this.timers.push(setInterval(check, 1000));
    }

    destroy() {
      this.destroyed = true;
      for (const t of this.timers) { clearTimeout(t); clearInterval(t); }
      if (this.kick) this.kick.close();
      if (this.twitch) this.twitch.close();
      if (this.panel) this.panel.destroy();
      if (this.scrollFix) this.scrollFix.destroy();
      if (this.settingsTab) this.settingsTab.destroy();
      if (this.composer) this.composer.destroy();
    }
  }

  // ---------- bootstrapping & navigation ----------
  let session = null;
  let settings = null;

  async function sync() {
    const slug = KTC.channelFromLocation();
    if (session && session.slug === slug) return;
    if (session) { session.destroy(); session = null; }
    if (!slug) return;
    session = new ChannelSession(slug, Object.assign({}, settings));
    session.start();
  }

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'sync') return;
    settings = await KTC.loadSettings();
    if (session) session.applySettings(Object.assign({}, settings));
  });

  KTC.loadSettings().then((s) => {
    settings = s;
    sync();
    let lastHref = location.href;
    setInterval(() => {
      if (location.href !== lastHref) { lastHref = location.href; sync(); }
    }, 750);
  });
})();
