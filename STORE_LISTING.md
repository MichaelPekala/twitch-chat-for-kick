# Store listing

Text to paste into the Chrome Web Store and Microsoft Edge Add-ons forms. The name and summary also come
from `manifest.json`, so keep them in sync with it.

## Name

Twitch Chat for Kick

## Summary (132 characters max)

See Twitch chat inside Kick chat, merged into one feed, with 7TV, BTTV and FFZ emotes. Switch between Kick, Both or Twitch.

## Category

Chrome Web Store: Social & Communication. Edge Add-ons: Communication.

## Description

Watching a streamer who is live on Kick and Twitch at the same time? Twitch Chat for Kick shows their
Twitch chat right inside Kick's chat, so you can follow both communities in one place.

• Kick and Twitch chat merged into one live feed, each message marked with a Kick or Twitch icon
• A Kick / Both / Twitch slider at the top of chat
• 7TV, BetterTTV (BTTV) and FrankerFaceZ (FFZ) emotes, plus Twitch and Kick emotes, including overlay emotes
• Hover an emote to see what it is and where it comes from
• Click a username for a user card: account age, follow date, sub months and recent messages
• Optional: sign in with Twitch to send Twitch messages from Kick. In Both mode, a switch picks
  whether you're chatting on Kick or Twitch
• Fixes Kick chat pausing itself with "new messages" when chat is fast
• Twitch and Kick badges, replies, sub notices, and moderator deletions (deleted messages are grayed out)
• Recent messages load when you open a channel
• Works automatically when the Kick and Twitch names match. If they differ, set the Twitch name once
  and it's remembered
• Settings in the toolbar button and in Kick's own chat settings

No account is needed to read Twitch chat. The extension collects no data, and it's open source:
https://github.com/MichaelPekala/twitch-chat-for-kick

Unofficial project. Not affiliated with or endorsed by Kick, Twitch, 7TV, BetterTTV or FrankerFaceZ.

## Search terms (Edge Add-ons "Search terms" field)

twitch chat, kick chat, kick, twitch, 7tv, bttv, ffz, emotes, combined chat, multistream

## Privacy policy URL

https://github.com/MichaelPekala/twitch-chat-for-kick/blob/main/PRIVACY.md

## Single purpose

Shows a streamer's Twitch chat inside Kick's chat on kick.com, and optionally lets the user send messages
to that Twitch chat.

## Permission justifications

| Permission | Why it's needed |
| --- | --- |
| `storage` | Saves the user's settings (chat mode, display options, Kick-to-Twitch channel name links) and, if they sign in, their Twitch sign-in. |
| `identity` | Runs the optional "Sign in with Twitch" flow on Twitch's own sign-in page, so the user can send Twitch chat messages. |
| `https://kick.com/*` | The extension only runs on Kick channel pages, where it adds the Twitch chat, and reads Kick's public channel info and chat. |
| `https://id.twitch.tv/*` | Optional Twitch sign-in: checks and revokes the sign-in token. |
| `https://api.twitch.tv/*` | Sends the messages the user types to Twitch chat, only after they sign in. |

Remote code: No. All code is included in the package.

## Data use disclosures (Chrome Web Store "Privacy practices" tab)

- Collected: **Authentication information** only if the user signs in with Twitch. The token is stored
  in the browser and sent only to Twitch to send the user's messages.
- Not collected: personally identifiable information, health, financial, personal communications,
  location, web history, user activity or website content.
- Certify: data is not sold, not used for purposes unrelated to the single purpose, and not used for
  creditworthiness or lending.
