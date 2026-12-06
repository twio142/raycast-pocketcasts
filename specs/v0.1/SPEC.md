# Raycast Pocket Casts: Specification

A Raycast extension for browsing and managing a Pocket Casts account, ported from the Alfred workflow in `../alfred-podcasts`. The primary host is **Tinycast**, so every feature must work there; Raycast compatibility comes for free as long as the extension stays within the API surface below.

Evidence, measurements and open questions behind these decisions are in [RESEARCH.md](RESEARCH.md).

## Goals

- Browse subscribed podcasts, their episodes, the latest releases and the Up Next queue.
- Read episode show notes and podcast descriptions as rendered Markdown, with metadata alongside.
- Manage the account through the Pocket Casts API: queue, archive, mark as played, subscribe, unsubscribe.
- Feel instant: show cached data first, refresh in the background.

## Non-goals

- **Playback of any kind.** No IINA, no mpv socket, no playlist export, no syncing playback position, no opening the web player to play. Every episode action is an API call; opening a podcast's page is the only thing that opens a browser.
- `nowplaying-cli` lookup (the Alfred `playing` trigger).
- The `episode_info` share-URL-to-JSON command.
- Sharing a token or cache with the Alfred workflow. This extension keeps its own storage.
- Publishing to the Raycast Store (not ruled out later, but no store-specific work now).

## Platform rules

Tinycast runs extensions in JavaScriptCore, one foreground command at a time, discarding the engine on exit (RESEARCH §2).

- Pure TypeScript + React with `@raycast/api` only. No `@raycast/utils` (undocumented in Tinycast), no native binaries, no Go.
- Use only APIs Tinycast lists as supported: `List` (with item detail), `Detail` with `Metadata`, `ActionPanel`, `LocalStorage`, `environment`, `getPreferenceValues`, `showToast`, `confirmAlert`, `useNavigation`, `openExtensionPreferences`, `Clipboard`, `fetch`, `fs/promises`, `path`.
- Do not use `AI`, `BrowserExtension`, `WindowManagement`, `net`, `tls`, or streaming responses.
- No in-memory state is expected to survive between runs; persist to disk or `LocalStorage`.
- Every dependency must bundle without Node built-ins (`esbuild --platform=neutral` succeeds).

## Preferences

| Name | Type | Required | Notes |
| --- | --- | --- | --- |
| `email` | `textfield` | yes | Pocket Casts account email |
| `password` | `password` | yes | Pocket Casts account password |

If either is missing or login fails with bad credentials, show a failure toast with an action that calls `openExtensionPreferences`.

## Authentication

- Log in with `POST https://api.pocketcasts.com/user/login` `{"email","password"}` → `{ token }`.
- Store the token in `LocalStorage` under `token`. Never write it to a file or log.
- Every `api.pocketcasts.com` request sends `Authorization: Bearer <token>`.
- On `401`: delete the stored token, log in again, retry the request **once**. A second `401` is an error.
- `podcast-api.pocketcasts.com` requests send **no** token; they are public and redirect to static JSON files (RESEARCH §3.1–3.2).

## Pocket Casts API

All `api.pocketcasts.com` calls are `POST` with a JSON body. Request timeout 15 s. `fetch` follows the `podcast-api` redirects and decompresses gzip.

### Reads

| Purpose | Endpoint | Body | Fields used |
| --- | --- | --- | --- |
| Subscribed podcasts | `/user/podcast/list` | `{"v":1}` | `podcasts[]: uuid, title, author, url, description, descriptionHtml, lastEpisodePublished` |
| Up Next | `/up_next/list` | `{"version":2,"model":"webplayer","showPlayStatus":true}` | `episodes[]: uuid, title, url, podcast, published`; `episodeSync[]: uuid, duration, playedUpTo` |
| Latest releases | `/user/new_releases` | `{}` | `episodes[]: uuid, title, url, podcastTitle, podcastUuid, published, duration, playedUpTo` |
| Search | `/discover/search` | `{"term"}` | `podcasts[]: uuid, title, author, description, url` |
| Podcast + episodes | `GET podcast-api.pocketcasts.com/podcast/full/<podcastUuid>` | | `podcast: uuid, title, author, description_html, url, episodes[]: uuid, title, url, published, duration` |
| Show notes | `GET podcast-api.pocketcasts.com/mobile/show_notes/full/<podcastUuid>` | | `podcast.episodes[]: uuid, show_notes, image` |

The two `podcast-api` requests for one podcast run in parallel and are merged by episode UUID. Both always return every episode; no pagination.

If `/user/podcast/list` stops returning `title`, `author` or `lastEpisodePublished` (RESEARCH §3.4), fill them from that podcast's `podcast/full` file and its newest episode.

### Artwork

`https://static.pocketcasts.com/discover/images/webp/<size>/<podcastUuid>.webp`, sizes **200** for list icons and **960** for detail views. An episode's own `image` from the show-notes response replaces the podcast artwork in that episode's detail.

Artwork is never downloaded or cached by the extension. List icons use `{ source: <url>, fallback: Icon.Microphone }` and Markdown uses `![](<url>)`; the host fetches and caches remote images itself. If `.webp` doesn't render in Tinycast, switch to `https://static.pocketcasts.com/discover/images/960/<podcastUuid>.jpg`.

### Writes

| Action | Endpoint | Body |
| --- | --- | --- |
| Play Now | `/up_next/play_now` | `{"version":2,"episode":{"uuid","podcast","title","url"}}` |
| Play Next | `/up_next/play_next` | same as above |
| Play Last | `/up_next/play_last` | same as above |
| Remove from Up Next | `/up_next/remove` | `{"version":2,"uuids":[...]}` |
| Mark as played | `/sync/update_episode` | `{"uuid","podcast","status":3}` |
| Archive | `/sync/update_episodes_archive` | `{"episodes":[{"uuid","podcast"}],"archive":true}` |
| Subscribe | `/user/podcast/subscribe` | `{"uuid"}` |
| Unsubscribe | `/user/podcast/unsubscribe` | `{"uuid"}` |
| Add feed by URL | `POST https://refresh.pocketcasts.com/author/add_feed_url` | `{"url","poll_uuid","public_option":"no"}`; repeat with the returned `poll_uuid` while `status == "poll"`, done on `"ok"` |

The `/up_next/*` write endpoints return the new queue in `episodes`, but `episodeSync` is empty (RESEARCH §3.5). Update the Up Next cache from the response's order, and carry `playedUpTo` and `duration` over from the previous cache by episode UUID. Episodes new to the queue take `duration` from their podcast file and have no progress until the next `/up_next/list` refresh. Never write the response alone over the cache; that is the Alfred workflow's progress-loss bug.

Compound actions:

- **Play Last** is a no-op (with a toast saying so) if the episode is already in Up Next.
- **Archive** = archive request + remove from Up Next, in parallel.
- **Mark as Played** = mark-as-played request, then Archive.

## Data model

```ts
interface Podcast {
  uuid: string;
  title: string;
  author: string;
  description: string;      // plain text, from the podcast list or search
  descriptionHtml?: string; // from the podcast list (or podcast/full for search results), preferred for the detail view
  link: string;             // podcast website
  lastEpisodePublished?: string; // ISO date
}

interface Episode {
  uuid: string;
  podcastUuid: string;
  podcastTitle: string;
  title: string;
  url: string;         // audio URL
  published: string;   // ISO date
  duration: number;    // seconds, 0 if unknown
  playedUpTo?: number; // seconds, from Up Next / new releases
  showNotes?: string;  // raw HTML or plain text
  image?: string;      // episode artwork
}
```

Artwork URLs are derived from `uuid`, not stored. Fields missing from a given endpoint (duration, show notes, podcast title) are filled from that podcast's episode file when it is loaded.

## Storage and caching

All cached data lives as JSON files under `environment.supportPath`, not in the `Cache` API, because one podcast's show notes can reach ~2 MB (RESEARCH §3.3). Each file stores `{ fetchedAt, data }`.

| File | Contents | Stale after |
| --- | --- | --- |
| `podcasts.json` | subscribed podcast list | 24 h |
| `up-next.json` | Up Next episodes with `playedUpTo` / `duration` | 30 min |
| `new-releases.json` | latest episodes | 12 h |
| `podcasts/<uuid>.json` | podcast metadata + all episodes with show notes | 12 h |
| `search.json` | last search term and results | never (shown for an empty query) |

Behaviour (stale-while-revalidate):

1. On load, render whatever is cached immediately, however old.
2. If there is no cache, or it is stale, fetch in the background with the list showing `isLoading`, then replace the data and rewrite the file.
3. A **Refresh** action forces a fetch regardless of age.
4. A write action updates the affected cache from its response (Up Next) or invalidates it (lists that show the changed episode).
5. On unsubscribe, delete `podcasts/<uuid>.json`.

Implemented as a small custom hook in `lib/hooks.ts` over the files (no `@raycast/utils`).

Episode files load **lazily**. The Podcasts command sorts by `lastEpisodePublished` from the list endpoint and never fetches every podcast up front. Latest and Up Next load only the podcast file of the selected episode (the first item until the selection moves), once the selection has rested on it for 250 ms. Selection comes from `onSelectionChange`, which needs every item to have an `id`.

## Show notes and descriptions

Pipeline, applied on demand to the episode or podcast being shown (not stored):

1. **Plain text** (no HTML tags; rare): escape Markdown characters and turn each newline into a Markdown line break.
2. **Sanitize HTML**: remove `<audio>`, `<video>`, `<iframe>`, `<script>`, `<style>`, and every `style` and `class` attribute.
3. **Convert** with `node-html-markdown`. `turndown` is the fallback if it misbehaves in Tinycast (RESEARCH §4).
4. **Tidy**: collapse three or more blank lines into one, trim, drop empty links and images without a `src`. If Tinycast doesn't render `<https://...>` autolinks, rewrite them as `[url](url)`.

Episode Markdown:

```md
# <episode title>

<show notes>

![](<episode image or podcast artwork>)
```

Podcast Markdown: `# <title>`, then the converted `descriptionHtml` (no artwork: a full-width cover fills the whole panel), or `description` when there is no HTML (search results before their podcast file loads).

## Matching (Chinese titles)

Every list item sets `keywords` so built-in filtering matches pinyin: full toneless pinyin per word (e.g. `zhongwen`) and initials (e.g. `zw`), for the episode title and podcast title. Use `pinyin-pro`, and only call it for strings containing CJK characters.

## Commands

All four are `view` commands. No background (`interval`) or menu-bar commands.

### Podcasts

- Subscribed podcasts, sorted by `lastEpisodePublished`, newest first.
- Item: artwork icon, title, accessory with the relative date of the latest episode.
- Detail pane (on by default, toggleable): podcast Markdown + metadata (author, website link, latest episode date).
- Actions: **Show Episodes** (primary; pushes the Episodes view), **Open Homepage** (the podcast's website, when it has one), **Open in Pocket Casts** (`https://pocketcasts.com/podcast/<slug>/<uuid>`, slug from the API or derived from the title), **Refresh Podcast**, **Refresh All**, **Unsubscribe** (with `confirmAlert`), **Copy Podcast Link**.
- Empty view: "No Podcasts" with a Refresh action.

### Episodes (pushed view, not a command)

- All episodes of one podcast, sorted by `published`, newest first.
- Item: title; accessories for duration, publish date, and an "Up Next" tag when queued.
- Detail pane: episode Markdown + metadata.
- Actions: the shared episode actions, plus **Refresh Podcast**.

### Latest

- Episodes from `/user/new_releases`.
- Item: podcast artwork icon, title, subtitle with the podcast title; accessories as in Episodes.
- Actions: the shared episode actions, plus **Refresh**.

### Up Next

- Episodes in queue order.
- Section title: `<n> episodes · <h:mm> remaining`, where remaining is the sum of `duration - playedUpTo`.
- Item accessories: progress (e.g. `12:30 / 58:00`) when `playedUpTo > 0`, otherwise duration.
- Actions: the shared episode actions except Play Last, plus **Remove from Up Next** and **Refresh**.
- Play Now is hidden on the first item, and Play Next on the first two, since they would do nothing.

### Search

- Search text is sent to `/discover/search`, throttled, only when non-empty. An empty query shows the results stored in `search.json`.
- If the text is an `http(s)://` URL, the first item is **Add Feed**, which runs the add-feed flow and then subscribes.
- Item: artwork, title, subtitle with the author, and a "Subscribed" tag when the podcast is in `podcasts.json`.
- Detail pane: podcast Markdown + metadata.
- Actions: **Show Episodes** (primary), **Open Homepage**, **Open in Pocket Casts**, **Subscribe** or **Unsubscribe** depending on state. Either refreshes the podcast list.

### Shared episode actions

| Action | Notes |
| --- | --- |
| Play Last (Add to Up Next) | Primary action; not shown in Up Next |
| Play Next | |
| Play Now | Moves to the top of Up Next; nothing opens |
| Show Notes | Pushes a full-screen `Detail` with the same Markdown + metadata. ⌘I |
| Open in Pocket Casts | Opens `https://pocketcasts.com/podcast/<podcast-slug>/<podcast-uuid>/<episode-slug>/<episode-uuid>`; slugs from the podcast file, or derived from the titles until it loads. ⌘O |
| Show Podcast | Pushes that podcast's Episodes view; not shown inside it |
| Mark as Played | Archives too |
| Archive | |
| Copy Audio URL | |
| Toggle Detail | Shows or hides the detail pane. ⌘D, in every list |

Keyboard shortcuts are to be decided later, except Toggle Detail (⌘D), Show Notes (⌘I) and Open in Pocket Casts (⌘O, for podcasts and episodes).

Every write action shows an `Animated` toast while running, then `Success` (e.g. "Added to Up Next: <title>") or `Failure` with the error message.

### Episode detail metadata

- Podcast title
- Published date (e.g. `Mon, 2026-12-07`)
- Duration (`h:mm:ss` or `mm:ss`, `--:--` when unknown)
- Progress when `playedUpTo > 0`
- Up Next position when queued
- Audio URL as a `Metadata.Link`

## Error handling

- Network or HTTP errors: failure toast, keep showing cached data.
- No cache and the request fails: empty view with the error message and a Retry action.
- Missing or wrong credentials: failure toast with **Open Preferences**.
- A failed podcast file fetch only affects that podcast; other items keep rendering.

## Project layout

```
package.json            manifest: commands, preferences
src/
  podcasts.tsx          Podcasts command
  latest.tsx            Latest command
  up-next.tsx           Up Next command
  search.tsx            Search command
  components/
    EpisodeList.tsx     Episodes view (pushed)
    EpisodeItem.tsx     List.Item + detail for an episode
    EpisodeActions.tsx  shared episode ActionPanel
    PodcastItem.tsx     List.Item + detail for a podcast
  api/
    client.ts           request, auth, 401 retry, timeout
    endpoints.ts        typed read/write calls
  lib/
    storage.ts          JSON files under supportPath, staleness
    hooks.ts            stale-while-revalidate hooks
    show-notes.ts       sanitize + HTML → Markdown
    format.ts           durations, dates
    keywords.ts         pinyin keywords
    limit.ts            concurrency limiter
```

## Build and install

Same setup as `../raycast-xlate`:

- Manifest `name`: `pocketcasts`. The manifest must have an `author` field, which `ray build` requires.
- Scripts: `"build": "ray build -e dist"`, `"dev": "ray develop"` (the latter only for Raycast).
- `npm run build` writes to `~/.config/raycast/extensions/pocketcasts`.
- Install in Tinycast: Settings → Extensions → Install → choose `~/.config/raycast/extensions/pocketcasts`. Tinycast copies the build, so **reinstall after every build**; there is no watch mode.

## Before building the commands

Done on 2026-12-06 with a temporary probe command (since deleted). Every check passed; results are in RESEARCH §2 "Probe results in Tinycast".

## Possible later

- History command (`/user/history`, same shape as new releases).
- Folders from `/user/podcast/list` as list sections or a dropdown.
- A `no-view` interval command that refreshes caches in the background.
