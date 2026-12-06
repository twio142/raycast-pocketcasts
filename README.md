# Raycast Pocket Casts

A Raycast / Tinycast extension for browsing and managing a Pocket Casts account: subscribed podcasts, their episodes, latest releases, the Up Next queue and search, with show notes rendered as Markdown.

## Setup

1. `npm install`
2. `npm run build` writes the built extension to `~/.config/raycast/extensions/pocketcasts`.
3. In Tinycast: Settings → Extensions → **Install from Raycast**, which imports the extensions built into `~/.config/raycast`. Tinycast copies the build when installing, so **reinstall after every build**; rebuilding alone changes nothing in Tinycast. In Raycast, run `npm run dev` instead.
4. Set your Pocket Casts email and password in the extension preferences.

## Commands

- **Podcasts**: subscribed podcasts, newest episode first; Show Episodes pushes the podcast's episode list.
- **Latest Episodes**: new releases from your subscriptions.
- **Up Next**: the queue with progress and remaining time.
- **Search Podcasts**: search Pocket Casts, subscribe or unsubscribe, or paste a feed URL to add it.

Episode actions (Play Last / Next / Now, Mark as Played, Archive, ...) are Pocket Casts API calls; nothing plays locally. Cached data lives in the extension's support folder and is refreshed in the background.
