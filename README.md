# Twitch Chat for Kick

See Twitch chat inside Kick chat. A browser extension for Microsoft Edge and Google Chrome. Many streamers broadcast on Kick and Twitch at the same time.
On a Kick channel page, this extension merges that streamer's Twitch chat into Kick's chat, with 7TV, BetterTTV and FrankerFaceZ
emotes. A slider at the top of chat switches between **Kick**, **Both**, and **Twitch**.

> Unofficial project. Not affiliated with or endorsed by Kick, Twitch, 7TV, BetterTTV or FrankerFaceZ.

## Install from source

**Microsoft Edge**

1. Download or clone this repository.
2. Open `edge://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder.

**Google Chrome** (and other Chromium browsers such as Brave, Opera and Vivaldi)

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder.

Then open any Kick channel page.

## Features

- Live Kick chat and Twitch chat merged into one list, each message marked with a Kick or Twitch icon
- **Kick / Both / Twitch** slider (arrow keys work too); the choice is saved
- Kick mode shows Kick's own chat by default, so any other Kick chat extensions keep working (you can turn this off in the popup)
- Emotes: Twitch and Kick native emotes, 7TV (both the Twitch-linked and Kick-linked sets), BetterTTV and FrankerFaceZ, including stacked overlay emotes. Hover an emote to instantly see a bigger version, its name and where it comes from (for example "7TV channel emote").
- Click any username for a user card: profile picture, account age, follow date, sub months, roles, and their recent messages in chat
- Twitch and Kick badges, replies, /me messages, sub notices, and moderator deletions and bans (deleted messages are grayed out)
- Fixes Kick chat pausing itself with "X new messages" when chat is fast and you're already at the bottom. Chat only pauses when you scroll up yourself.
- Optional **Sign in with Twitch** to send Twitch messages from Kick. In Twitch mode, Kick's message box becomes a Twitch one. In Both mode, a **Chat in: Kick / Twitch** switch next to Kick's settings cog picks where your messages go.
- Recent messages from both platforms load when you open a channel
- Connection status dots: green means Kick is connected, purple means Twitch is connected, yellow means connecting, red means disconnected
- Settings are in the toolbar popup, and also under a **Twitch Chat for Kick** tab in Kick's own chat settings (the cog under chat)
- Settings: channel name links, emote providers, timestamps, badges, font size

## Channel names

By default `kick.com/NAME` is paired with `twitch.tv/NAME`. If a streamer uses different names, click
**twitch: NAME** in the chat header. You can also use the table in the toolbar popup. It lists the current channel,
your custom links and recently opened channels, and you can edit, reset or add pairings there.

## Chatting on Twitch

Reading Twitch chat needs no account. Signing in is optional, and is only for sending messages to Twitch.

When Twitch is selected (Twitch mode, or **Chat in: Twitch** in Both mode), Kick's message box is swapped
for a Twitch one. If you aren't signed in, it shows a **Sign in with Twitch** button instead. You can also
sign in or out in the settings. Signing in opens Twitch's own approval page, which asks for one permission:
sending chat messages as you. If you're already signed in on twitch.tv, that's one click. Press Enter to
send, and Up to bring back your last message. If Twitch rejects a message (for example followers-only or
slow mode), the reason appears under the box.

### Setting up the Twitch app (once, for whoever publishes the extension)

Twitch only lets registered apps ask for chat permission, so sign-in needs a Twitch application:

1. Go to https://dev.twitch.tv/console/apps and click **Register Your Application**.
2. Name: anything unique without the word "Twitch" (Twitch may reject names that contain it), for example
   "Chat for Kick". Users see this name on the sign-in approval page. Category: **Chat Bot**. Client Type: **Public**.
3. Under **OAuth Redirect URLs**, add `https://faggigdmdfdbmdgjnpldkmhhmhkaedbp.chromiumapp.org/`. That's the
   address for copies loaded unpacked from this repository. The `key` in `manifest.json` keeps that ID fixed.
   After publishing to a store, also add `https://<store extension ID>.chromiumapp.org/` for each store.
   You can find the store ID on the extension's card in the extensions page.
4. Copy the **Client ID** into `TWITCH_CLIENT_ID` at the top of `src/background.js`, then reload the extension.

The Client ID is public and safe to commit, because this sign-in method doesn't use a client secret. Don't
create or commit a client secret. If `TWITCH_CLIENT_ID` is empty, the extension still works, but Twitch
chat is read-only.

## Limitations

- Kick's emote picker and replies only work for Kick messages. The Twitch box takes text and emote names.
- The extension depends on Kick's page structure (`#chatroom-messages`) and on unofficial APIs.
  If Kick changes its layout, the panel falls back to a floating, draggable window.

## Development

The extension is plain JavaScript (Manifest V3) with no build step or dependencies. After you edit files, click
**Reload** on the extension's card in the extensions page, then refresh the Kick tab.

| Path | Contents |
| --- | --- |
| `src/content/util.js` | Settings and helpers |
| `src/content/emotes.js` | 7TV, BetterTTV and FrankerFaceZ emotes; Twitch badges |
| `src/content/twitch.js` | Anonymous Twitch chat client |
| `src/content/kick.js` | Kick live chat client |
| `src/content/usercard.js` | Profile lookups for user cards |
| `src/content/kickscroll.js` | Fix for Kick's native chat pausing itself |
| `src/content/kicksettings.js` | Twitch Chat for Kick tab in Kick's chat settings panel |
| `src/content/composer.js` | Twitch message box and the Kick / Twitch send switch |
| `src/background.js` | Optional Twitch sign-in and sending; holds the Twitch Client ID |
| `src/content/ui.js` | The chat panel |
| `src/content/main.js` | Starts a session for each channel and follows page navigation |
| `popup/` | Settings popup |

To build a zip for store upload, run `pwsh ./package.ps1`. It writes `dist/twitch-chat-for-kick-<version>.zip`.
The same zip works for both the Edge Add-ons store and the Chrome Web Store. The script leaves the manifest's
`key` out of the zip, because the stores assign their own extension IDs.
Store listing text (description, permission explanations, privacy answers) is in [STORE_LISTING.md](STORE_LISTING.md).

## Privacy

The extension collects no data. It talks directly to Kick, Twitch and the emote services and nothing else.
If you sign in with Twitch, the sign-in key stays in your browser and is only sent to Twitch.
See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)
