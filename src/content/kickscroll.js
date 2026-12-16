// Fixes Kick's native chat pausing itself ("X new messages") while you're at the bottom.
//
// Kick auto-scrolls on every new message. In fast chat, more messages arrive during that scroll.
// If the mouse is over chat, Kick's scroll handler then reads "not at the bottom" and treats it as
// the user scrolling up, so it pauses. We see each scroll event first (window, capture phase).
// If the user isn't scrolling and hadn't scrolled away, we snap back to the bottom before Kick
// reads the position. Real user scrolling (wheel, scrollbar, touch, keys) is never touched.
'use strict';

(function () {
  const NEAR_BOTTOM_PX = 10; // Kick's own threshold

  class KickScrollFix {
    constructor() {
      this.el = null;
      this.intent = null;
      this.userAway = false;
      this._onScroll = (e) => {
        const el = this.el;
        if (!el || e.target !== el) return;
        const atBottom = el.scrollTop + el.offsetHeight >= el.scrollHeight - NEAR_BOTTOM_PX;
        if (this.intent.active()) {
          this.userAway = !atBottom;
        } else if (!this.userAway && !atBottom) {
          el.scrollTop = el.scrollHeight;
        } else if (this.userAway && atBottom) {
          this.userAway = false; // e.g. the user clicked Kick's "new messages" button
        }
      };
      window.addEventListener('scroll', this._onScroll, true);
    }

    attach(el) {
      if (this.el === el) return;
      this.detach();
      this.el = el;
      this.userAway = false;
      this.intent = new KTC.ScrollIntent(el);
      this.intent.onWheel = (e) => { if (e.deltaY < 0 && el.scrollTop > 0) this.userAway = true; };
    }

    detach() {
      if (this.intent) this.intent.destroy();
      this.intent = null;
      this.el = null;
    }

    destroy() {
      this.detach();
      window.removeEventListener('scroll', this._onScroll, true);
    }
  }

  KTC.KickScrollFix = KickScrollFix;
})();
