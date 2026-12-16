// Looks up profile info for the user card shown when a username is clicked.
// Returns a normalized object the panel can render without knowing which platform it came from.
'use strict';

(function () {
  const cache = new Map(); // key -> { at, promise }
  const TTL_MS = 60000;

  const fmtDate = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? null : d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const ago = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const days = Math.floor((Date.now() - d) / 86400000);
    if (days < 1) return 'today';
    if (days < 31) return `${days} day${days === 1 ? '' : 's'} ago`;
    const months = Math.floor(days / 30.44);
    if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
    const years = Math.floor(months / 12);
    return `${years} year${years === 1 ? '' : 's'} ago`;
  };

  const dateLine = (iso) => {
    const f = fmtDate(iso);
    return f ? `${f} (${ago(iso)})` : null;
  };

  const httpsOnly = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);

  async function twitchCard(login, channelLogin) {
    const [users, sub] = await Promise.all([
      KTC.fetchJSON(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`),
      KTC.fetchJSON(`https://api.ivr.fi/v2/twitch/subage/${encodeURIComponent(login)}/${encodeURIComponent(channelLogin)}`).catch(() => null),
    ]);
    const u = Array.isArray(users) ? users[0] : null;
    if (!u) throw new Error('User not found');

    const rows = [];
    rows.push({ label: 'Account created', value: dateLine(u.createdAt) || 'Unknown' });
    if (sub) {
      if (sub.statusHidden) {
        rows.push({ label: 'Following', value: 'Hidden by user' });
        rows.push({ label: 'Subscription', value: 'Hidden by user' });
      } else {
        rows.push({ label: 'Following since', value: sub.followedAt ? dateLine(sub.followedAt) : 'Not following' });
        const months = sub.cumulative && sub.cumulative.months;
        let subText = 'Not subscribed';
        if (sub.meta) {
          const t = Number(sub.meta.tier);
          const tier = t ? ` · Tier ${t >= 1000 ? t / 1000 : t}` : '';
          const gift = sub.meta.type === 'gift' ? ' · Gifted' : '';
          subText = `${months || 1} month${months === 1 ? '' : 's'}${tier}${gift}`;
        } else if (months) {
          subText = `Previously, ${months} month${months === 1 ? '' : 's'} total`;
        }
        rows.push({ label: 'Subscription', value: subText });
        if (sub.streak && sub.streak.months > 1) rows.push({ label: 'Sub streak', value: `${sub.streak.months} months` });
      }
    }
    if (u.followers) rows.push({ label: 'Followers', value: Number(u.followers).toLocaleString() });

    const tags = [];
    if (u.banned) tags.push({ text: 'Banned on Twitch', kind: 'bad' });
    if (u.roles && u.roles.isPartner) tags.push({ text: 'Partner' });
    else if (u.roles && u.roles.isAffiliate) tags.push({ text: 'Affiliate' });
    if (u.roles && u.roles.isStaff) tags.push({ text: 'Twitch Staff' });
    if (u.verifiedBot) tags.push({ text: 'Bot' });

    return {
      source: 'twitch',
      displayName: u.displayName || login,
      login: u.login || login,
      avatar: httpsOnly(u.logo),
      bio: u.bio || '',
      profileUrl: `https://www.twitch.tv/${encodeURIComponent(u.login || login)}`,
      rows,
      tags,
    };
  }

  async function kickCard(slug, channelSlug) {
    const u = await KTC.fetchJSON(
      `https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/users/${encodeURIComponent(slug)}`,
      { credentials: 'include' },
    );
    const rows = [];
    rows.push({ label: 'Account created', value: dateLine(u.created_at) || 'Unknown' });
    rows.push({ label: 'Following since', value: u.following_since ? dateLine(u.following_since) : 'Not following' });
    rows.push({
      label: 'Subscription',
      value: u.subscribed_for ? `${u.subscribed_for} month${u.subscribed_for === 1 ? '' : 's'}` : 'Not subscribed',
    });

    const tags = [];
    if (u.is_channel_owner) tags.push({ text: 'Broadcaster' });
    if (u.is_moderator) tags.push({ text: 'Moderator' });
    if (u.is_staff) tags.push({ text: 'Kick Staff' });
    if (u.banned) tags.push({ text: u.banned.permanent ? 'Banned in this channel' : 'Timed out in this channel', kind: 'bad' });

    return {
      source: 'kick',
      displayName: u.username || slug,
      login: u.slug || slug,
      avatar: httpsOnly(u.profile_pic),
      bio: '',
      profileUrl: `https://kick.com/${encodeURIComponent(u.slug || slug)}`,
      rows,
      tags,
    };
  }

  // source: 'twitch' | 'kick'; login: the user's login/slug; channel: the channel's login/slug on that platform.
  KTC.loadUserCard = function (source, login, channel) {
    const key = `${source}:${channel}:${login}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
    const promise = (source === 'twitch' ? twitchCard(login, channel) : kickCard(login, channel));
    promise.catch(() => cache.delete(key));
    cache.set(key, { at: Date.now(), promise });
    return promise;
  };
})();
