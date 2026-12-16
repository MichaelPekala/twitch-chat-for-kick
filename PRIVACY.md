# Privacy Policy

Twitch Chat for Kick does not collect, sell or share any personal data. Anything it stores stays in your browser.

## What the extension stores

Your settings are saved with the browser's built-in extension storage (`chrome.storage.sync`): the selected
chat mode, display options, and any Kick-to-Twitch channel name links you add. If you are signed in to
your browser, the browser may sync these settings across your own devices.

It also keeps a list of the last 20 Kick channels you opened (`chrome.storage.local`, on this device only),
so the settings popup can show their Twitch pairings for editing. You can remove entries from the popup.

If you choose **Sign in with Twitch**, the extension also stores, on this device only (`chrome.storage.local`),
the access token Twitch issues, and your Twitch user ID, login and display name. The token only allows
sending chat messages as you. It's used only to send the messages you type, and it's only ever sent to
Twitch. Signing out deletes it and asks Twitch to revoke it. You can also revoke it at any time under
Twitch Settings → Connections.

None of this is ever sent to the extension's developers.

## Network requests

The extension only runs on `kick.com` channel pages. To show chat, it connects directly from your browser to:

| Service | Purpose |
| --- | --- |
| kick.com, web.kick.com, Kick's Pusher servers | Kick channel info, recent messages and live chat |
| irc-ws.chat.twitch.tv | Live Twitch chat (anonymous, read-only connection) |
| id.twitch.tv, api.twitch.tv | Only if you sign in with Twitch: sign-in, and sending the messages you type |
| recent-messages.robotty.de | Recent Twitch chat history |
| 7tv.io, api.betterttv.net, api.frankerfacez.com | Emote lists |
| api.ivr.fi | Twitch chat badge images, and Twitch profile info when you click a username |
| Image CDNs of the services above | Emote and badge images |

These requests contain only the channel name or channel ID being viewed. When you click a username, that
username is also sent, to look up the profile shown in the user card. Reading Twitch chat uses an anonymous guest
connection. Sending to Twitch happens only after you sign in with Twitch, and uses only the token Twitch
gave the extension. The extension never reads your Kick or Twitch cookies or passwords, or your browsing history. These services have their own privacy policies.

## Contact

Please open an issue on the project's GitHub repository.
