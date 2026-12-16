// Adds a "Kick | Twitch Chat for Kick" tab strip to Kick's chat settings panel (the cog under chat).
// The "Twitch Chat for Kick" tab shows this extension's settings page (the same page as the toolbar popup)
// in place of Kick's settings list.
'use strict';

(function () {
  const PANEL_ID = 'chat-settings-panel';

  const TAB_CSS = `
  :host { all: initial; display: block; }
  .tabs { display: flex; gap: 2px; padding: 2px; margin: 4px 0 8px; border-radius: 8px; background: #24262b;
    font-family: Inter, "Segoe UI", Roboto, Arial, sans-serif; }
  /* Full-width strip; each tab is its word plus an equal share of the spare room, so the space
     on either side of "Kick" matches the space on either side of the other label. */
  button { flex: 1 1 auto; border: 0; border-radius: 6px; padding: 6px 14px; background: none; color: #adadb8;
    font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  button:hover { color: #fff; }
  button[aria-selected="true"] { background: #3a3d43; color: #fff; }
  button:focus-visible { outline: 2px solid #53fc18; outline-offset: 1px; }
  `;

  let sheet = null;

  class KickSettingsTab {
    constructor(getChannel) {
      this.getChannel = getChannel;
      this.timer = setInterval(() => this._check(), 400);
    }

    destroy() {
      clearInterval(this.timer);
      const st = this.state;
      if (st) { st.host.remove(); st.frame.remove(); if (st.content.isConnected) st.content.style.display = ''; }
      this.state = null;
    }

    _check() {
      const panel = document.getElementById(PANEL_ID);
      if (!panel) return;
      const st = this.state;
      if (st && st.panel === panel && st.host.isConnected && st.content.isConnected) return;
      // Kick's panel: [title bar] then a scrolling area with the settings list.
      const content = panel.querySelector('.overflow-y-auto');
      if (!content || !content.parentElement) return;
      // First time, or Kick re-rendered the panel: (re)build, keeping the selected tab.
      if (st) { st.host.remove(); st.frame.remove(); if (st.content.isConnected) st.content.style.display = ''; }
      this._inject(panel, content, st ? st.ours : false);
    }

    _inject(panel, content, startOurs) {
      const host = document.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(TAB_CSS); }
      shadow.adoptedStyleSheets = [sheet];
      const tabs = document.createElement('div');
      tabs.className = 'tabs';
      tabs.setAttribute('role', 'tablist');
      const mk = (label) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.textContent = label;
        tabs.appendChild(b);
        return b;
      };
      const kickTab = mk('Kick');
      kickTab.title = "Kick's chat settings";
      const ourTab = mk('Twitch Chat for Kick');
      ourTab.title = 'Settings for the Twitch Chat for Kick extension';
      shadow.appendChild(tabs);

      const frame = document.createElement('iframe');
      frame.title = 'Twitch Chat for Kick settings';
      Object.assign(frame.style, {
        display: 'none', width: '100%', height: '380px', maxHeight: '60vh', border: '0',
        borderRadius: '8px', colorScheme: 'dark', background: '#111214',
      });

      const show = (ours) => {
        this.state.ours = ours;
        kickTab.setAttribute('aria-selected', String(!ours));
        ourTab.setAttribute('aria-selected', String(ours));
        content.style.display = ours ? 'none' : '';
        frame.style.display = ours ? 'block' : 'none';
        if (ours && !frame.src) {
          const ch = this.getChannel() || '';
          frame.src = chrome.runtime.getURL(`popup/popup.html?embedded=1&channel=${encodeURIComponent(ch)}`);
        }
      };
      kickTab.addEventListener('click', () => show(false));
      ourTab.addEventListener('click', () => show(true));

      this.state = { panel, content, host, frame, ours: startOurs };
      content.before(host);
      content.after(frame);
      show(startOurs);
    }
  }

  KTC.KickSettingsTab = KickSettingsTab;
})();
