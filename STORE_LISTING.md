# Store listing

Text to paste into the Chrome Web Store and Microsoft Edge Add-ons forms. The name and summary also come
from `manifest.json`, so keep them in sync with it.

## Name

Twitch Chat for Kick

## Summary (132 characters max)

See Twitch chat inside Kick chat, merged into one feed, with 7TV, BTTV and FFZ emotes. Switch between Kick, Both or Twitch.

## Category

Chrome Web Store: Lifestyle → Social Networking. Edge Add-ons: Social.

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

Shows a streamer's Twitch chat inside Kick's chat on kick.com, so viewers of a streamer who is live on both sites can follow both chats in one place, with the emotes Twitch viewers use (7TV, BetterTTV, FrankerFaceZ). Users can switch between Kick chat, Twitch chat or both, and can optionally sign in with Twitch to send messages to that Twitch chat.

## Permission justifications

Chrome Web Store asks for these in three boxes (1,000 characters each).

**storage**

Saves the user's settings: which chat to show (Kick, Both or Twitch), display options (emotes, badges, timestamps, font size), which chat to send messages to, and any Kick-to-Twitch channel name pairings the user sets. It also keeps a short list of recently opened Kick channels on the device, so the settings page can show and edit their Twitch pairings. If the user chooses to sign in with Twitch, the sign-in token is stored locally so they stay signed in. Nothing stored is sent to the developer.

**identity**

Used only for the optional "Sign in with Twitch" button. chrome.identity.launchWebAuthFlow opens Twitch's own sign-in page so the user can grant one permission (user:write:chat) to send chat messages to the Twitch channel they are watching on Kick. The extension never sees the user's Twitch password. Users who don't sign in can still read Twitch chat; signing in is only needed to send messages.

**Host permissions**

https://kick.com/* - The extension's single purpose is to show a streamer's Twitch chat inside Kick's chat on kick.com, so its content script runs only on Kick pages. It adds the Twitch chat to the page and reads Kick's public channel info and chat.

https://id.twitch.tv/* - Used only if the user signs in with Twitch: to check that the sign-in token is valid and to revoke it when the user signs out.

https://api.twitch.tv/* - Used only if the user signs in with Twitch: to send the messages the user types to the Twitch chat of the channel they're watching.

No other host permissions are requested. Emote lists (7TV, BetterTTV, FrankerFaceZ), Twitch badges and recent chat are loaded from those services' public APIs, as listed in the privacy policy. The extension does not read browsing history or page content outside kick.com.

Remote code: No. All code is included in the package.

## Data use disclosures (Chrome Web Store "Privacy practices" tab)

- Tick **Authentication information**: if the user signs in with Twitch, the token Twitch issues is stored
  in the browser and sent only to Twitch.
- Tick **Personal communications**: messages a signed-in user types in the Twitch box are sent to Twitch
  chat when they press send.
- Leave unticked: personally identifiable information, health, financial and payment, location, web
  history, user activity, website content.
- Tick all three certifications: data is not sold or transferred outside the approved use cases, not used
  for purposes unrelated to the single purpose, and not used for creditworthiness or lending.
