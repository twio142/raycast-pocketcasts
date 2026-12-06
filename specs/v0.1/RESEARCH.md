# Research

Findings behind [SPEC.md](SPEC.md). The spec holds decisions; this file holds the evidence, measurements and open questions. Research done on 2026-12-06.

## 1. The Alfred workflow (`../alfred-podcasts`)

A Go binary (~1,900 lines without tests) that Alfred runs once per keystroke. Alfred passes everything through environment variables (`trigger`, `action`, `refresh`, `podcastUuid`, `uuid`, ...) and reads Alfred's JSON item format from stdout.

### Features

| Alfred keyword / trigger | What it does |
| --- | --- |
| `pc` / `podcasts` | Subscribed podcasts, sorted by latest episode date |
| `episodes` | Episodes of one podcast (capped at 30), reached from other lists |
| `pcl` / `latest` | `/user/new_releases` |
| `pcq` / `queue` | Up Next, with a summary row (`N Episodes, h:mm:ss Remaining`) |
| `pcs` / `search` | `/discover/search`, with subscribe / unsubscribe |
| `playing` | Reads `nowplaying-cli` and finds the matching episode |
| `episode_info` | Resolves a share URL (following `pca.st` redirects) and prints the episode as JSON |

Actions: play now / next / last (Up Next), mark as played, archive, subscribe, unsubscribe, plus IINA playlist export and syncing IINA playback back to Pocket Casts.

### How it works

- **Auth:** email and password from workflow variables; token saved to a `.token` file. On `401` it deletes the token and calls itself again, **with no retry limit** (`pocketcasts.go:137`).
- **Caching:** JSON files in Alfred's cache folder with a max age per list (podcast list 24 h, Up Next 30 min, new releases 12 h, podcast episodes 12 h). A stale cache is still returned, and a detached copy of the binary refreshes it in the background, guarded by a lock file (`utils.go:69-129`). This machinery exists because Alfred starts a fresh process per keystroke.
- **Fetching all podcasts:** `pc` fetches every podcast's episodes with up to 50 goroutines, mainly so it can download artwork to local files for Alfred icons (`podcast.go:53`).
- **Per podcast:** `podcast/full` and `mobile/show_notes/full` are fetched in parallel and merged by episode UUID.
- **Show notes:** never converted to Markdown. Inline colours and `<audio>` are stripped with regexes, newlines become `<br/>`, and the HTML is written to a file for Alfred's Quick Look (`podcast.go:136`).
- **Pinyin:** `go-pinyin` adds full pinyin of titles to Alfred's match string (`utils.go:29`).
- **Notifications:** `terminal-notifier`.

### Things not to carry over

- The unlimited `401` retry.
- `dev_notes.md` calls the podcast-list date field `latestEpisodePublished`; the code uses `lastEpisodePublished`, which is correct (see §3.4).
- `AddFeed` (subscribe by feed URL) is implemented but unreachable: it only runs when `Podcast.URL` is set, and nothing sets it.
- Artwork download, lock files, background processes, IINA, `nowplaying-cli`, `episode_info`: dropped by decision.

## 2. Tinycast

Source: [Extensions](https://tinycast.dev/docs/extensions), [What works](https://tinycast.dev/docs/extensions/compatibility), [Installing extensions](https://tinycast.dev/docs/extensions/installing).

### Runtime

- Native SwiftUI/AppKit launcher; runs Raycast extensions from the same `package.json` and built command files, rendered natively.
- **JavaScriptCore, not Node.js.** Node built-ins are reimplemented: `path`, `fs`, `fs/promises`, `os`, `child_process`, `crypto`, `zlib`, `http`, `https`, `stream`, `util`, `events`, `buffer`, `url`, `querystring`, `punycode`, `assert`, `string_decoder`, `timers`. Others load but fail when used.
- `http`/`https` share the `fetch` implementation; HTTP over a Unix socket works.
- **One foreground command at a time.** Its engine stays in memory until you leave the command, then it is discarded; nothing carries over between runs. Warm start is about 7 ms.
- Menu-bar commands use short-lived engines. `no-view` commands with an `interval` can run on a schedule, only if the user turns background refresh on.
- Their test: 32 of 37 extensions and 114 of 147 view commands open and render.

### Supported API surface

- **Components:** `List` and `Grid` (sections, empty views, item details, search bar dropdowns), `Detail` with `Metadata`, `Form` (all field types), `ActionPanel` (sections, submenus), all built-in `Action` variants.
- **APIs:** `Clipboard`, `LocalStorage`, `Cache`, `environment`, `getPreferenceValues`, `showToast`, `showHUD`, `confirmAlert`, `closeMainWindow`, `popToRoot`, `clearSearchBar`, `open`, `trash`, `showInFinder`, `getApplications`, `getDefaultApplication`, `getFrontmostApplication`, `getSelectedText`, `getSelectedFinderItems`, `launchCommand`, `updateCommandMetadata`, `openExtensionPreferences`, `OAuth`, `useNavigation`, `Icon`, `Color`, `Image.Mask`, `Keyboard.Shortcut.Common`, `LaunchType`.
- Bundled `node_modules`, `createRequire`, WebAssembly, `SharedArrayBuffer`, WebSockets.

### npm packages

Tinycast never resolves npm packages itself: `ray build` bundles every dependency into each command's `.js` file. Verified 2026-12-06 with a throwaway extension importing `node-html-markdown` and `pinyin-pro`:

- Output: `package.json`, `assets/`, `test.js` (713 KB) and its source map. No `node_modules` folder.
- The only `require` calls left in the bundle are `@raycast/api` and `react/jsx-runtime`, which the host provides.
- So a package works in Tinycast if its code runs in JavaScriptCore with Tinycast's built-ins. The dependencies chosen here use no Node built-ins at all (§4).

### Known gaps

| Gap | Relevance here |
| --- | --- |
| `AI`, `BrowserExtension`, `WindowManagement` | Not needed |
| `net`, `tls` fail when used | Not needed now that IINA is dropped |
| Writing to a running `child_process.spawn` (stdin is sent once) | Not needed |
| Streaming HTTP (responses arrive all at once) | Fine; we read whole JSON files |
| Aborting `fetch` (request still finishes in the background) | Minor: a search request superseded by newer typing still completes |
| Certificate checks can't be disabled | Not needed |

### Installing and developing

- Four ways to install: search the Raycast Store, build from GitHub (needs Node and a package manager; install scripts are skipped), import from `~/.config/raycast` / `~/.config/raycast-x`, or **choose a local folder** that has a manifest and built command files.
- A folder install **copies** `package.json`, the built commands, `assets/` and bundled `node_modules`. Folder installs are never checked for updates: **"To update one, install it again."**
- No development or watch mode is documented. The dev loop is therefore: build, then reinstall the build folder in Tinycast.
- **`ray build` output** (verified in `../raycast-xlate`, which builds this way on this Mac): without `-o`, `ray build -e dist` writes to `~/.config/raycast/extensions/<name>` (`package.json`, the built command `.js` files, `assets/`). That is the folder to install in Tinycast. `-o <dir>` changes it (`ray build --help`). The Raycast app is not needed.
- `ray build` and `ray lint` require an `author` field in the manifest (xlate's research).
- Uninstalling removes the extension's storage, cache, preferences and support folder.

### Not covered by the docs

- How Tinycast's native Markdown renderer handles images, autolinks (`<https://...>`), tables, long content.
- Whether remote image URLs (and `.webp`) work for list icons and in Markdown. Only `Icon`, `Image.Mask` and `Color` are listed.
- `@raycast/utils` is not mentioned anywhere in the Tinycast docs. It is plain React on top of `Cache`/`LocalStorage` and would probably work as a bundled package, but xlate chose not to depend on it, and this extension doesn't need it: a stale-while-revalidate hook over files is a few dozen lines.
- Whether `List.Item` `keywords` filtering works the same as Raycast's.

### Probe results in Tinycast (2026-12-06)

- The probe command opens, so the bundle (including `react` from the host) runs, and `node-html-markdown` and `pinyin-pro` load in JavaScriptCore.
- Converted show notes render correctly in the detail pane: headings, lists, bold, links, inline image, no raw Markdown or HTML. `<https://...>` autolinks are clickable, so the `[url](url)` rewrite stays off. A 40× long note scrolls smoothly.
- `List` `navigationTitle` is not displayed by Tinycast.
- `List` `onSelectionChange` works when items have an `id`: the callback fires on every move and receives the selected item's id. Without `id` it never fires (the first probe's mistake).
- Remote artwork works as list icons and as Markdown images in the detail pane, in both `.webp` and `.jpg`.
- `List.Item` `keywords` filtering works: typing `chengshi` leaves only 城市漫步与咖啡. Keywords are not displayed (the probe shows them as accessories only for debugging).
- Timings: `pinyin-pro` first call 6 ms (dictionary load), next 3 titles 1 ms; `node-html-markdown` first conversion 20 ms (includes warm-up), a 40× sample 15 ms.

### Learned from `../raycast-xlate` (measured in Tinycast)

- Re-rendering a `List` on every update is fine.
- `child.pid` from `child_process` is always `0` (irrelevant here: no subprocesses).
- xlate didn't test Markdown images, remote icons or `keywords`, so those stay open.

## 3. Pocket Casts API

Unofficial. Endpoints come from the Alfred workflow, which has been using them. Measurements below were taken with `curl` against five public podcasts (31 to 586 episodes).

### 3.1 Authentication requirements (verified)

| Host | Auth | Evidence |
| --- | --- | --- |
| `api.pocketcasts.com` | Bearer token required | `/discover/search` without a token → `401 Unauthorized` |
| `podcast-api.pocketcasts.com` | **None** | `GET` without a token → `302` |

### 3.2 `podcast-api` responses are redirects to static JSON

- `GET podcast-api.pocketcasts.com/podcast/full/<uuid>` → `302` → `podcasts.pocketcasts.com/<uuid>/episodes_full_<timestamp>.json`
- `GET podcast-api.pocketcasts.com/mobile/show_notes/full/<uuid>` → `302` → `shownotes.pocketcasts.com/show_notes/<uuid>/episodes_<timestamp>.json`
- The files are gzip-encoded (`fetch` handles that). The versioned file names suggest they are CDN-cacheable snapshots.
- Total time per request, including the redirect: about 0.6 to 0.8 s.

### 3.3 Payload sizes (uncompressed)

| Episodes | `podcast/full` | `show_notes/full` |
| --- | --- | --- |
| 31 | 16 KB | 95 KB |
| 31 | 18 KB | 139 KB |
| 47 | 22 KB | 103 KB |
| 74 | 54 KB | 247 KB (53 KB gzipped) |
| 88 | 47 KB | 560 KB |
| 586 | 356 KB | 1.9 MB |

- `has_more_episodes` was `false` and `episode_count` matched the array length in every case, including 586 episodes and one going back to 2018. No pagination seen.
- Show notes dominate. A full refresh of ~100 podcasts would be roughly 30 to 50 MB uncompressed, so bulk-fetching show notes is the thing to avoid, not a language problem.
- Plain-text show notes exist but are rare: 2 of 826 sampled episodes had no HTML tags.

### 3.4 Fields observed

`podcast/full` top level: `episode_count`, `episode_frequency`, `estimated_next_episode_at`, `has_more_episodes`, `has_seasons`, `season_count`, `podcast`.

`podcast/full` → `podcast`: `uuid`, `title`, `author`, `description`, **`description_html`**, `url`, `slug`, `category`, `audio`, `explicit`, `fundings`, `guid`, `is_private`, `network_list`, `show_type`, `transcript_eligible`, `episodes`.

`podcast/full` → episode: `uuid`, `title`, `slug`, `url`, `file_type`, `file_size`, `duration`, `published`, `type`, `has_generated_transcript`.

`show_notes/full` → episode: `uuid`, `title`, `url`, `link`, `published`, `modified`, `hash`, `show_notes`, `image` (episode artwork, present for 66 of 74 in one sample), `transcripts`, `pocket_casts_transcripts`.

**Podcast-list date field.** In Pocket Casts' open-source Android protobuf (`sync_api.proto`), `UserPodcastResponse` field 8 is `last_episode_published`, so its JSON name is `lastEpisodePublished`. The Go code is right and `dev_notes.md` is wrong. Note that fields 4 to 12 (title, author, description, url, last episode published, ...) are now `reserved` in the protobuf: the mobile apps no longer get them from this endpoint. The JSON response the web player uses still includes them, but this is a sign they could disappear.

**Verified 2026-12-06** with a live `/user/podcast/list` call (keys of the first podcast): `author`, `autoSkipLast`, `autoStartFrom`, `dateAdded`, `description`, `descriptionHtml`, `episodesSortOrder`, `folderUuid`, `isPrivate`, `lastEpisodeArchived`, `lastEpisodePlayingStatus`, `lastEpisodePublished`, `lastEpisodeUuid`, `settings`, `slug`, `sortPosition`, `title`, `unplayed`, `url`, `uuid`, `webFeed`. So the JSON still carries everything the protobuf dropped, plus `descriptionHtml` (no need to load `podcast/full` for a podcast's HTML description) and `slug`. Fallback if they do: derive title and author from `podcast/full`, and the latest date from the newest episode.

### 3.5 Up Next and archive endpoints

`/up_next/play_now`, `/up_next/play_next`, `/up_next/play_last`, `/up_next/remove`, `/sync/update_episode`, `/sync/update_episodes_archive` are JSON endpoints used by the web player. A GitHub code search of Automattic's iOS and Android clients found no use of the `/up_next/*` paths (the mobile apps sync Up Next through protobuf); the search was cut short by GitHub's rate limit. Their only evidence of working is the Alfred workflow.

**Verified 2026-12-06** with live calls: `/up_next/list` and an `/up_next/remove` of a made-up UUID (no change to the queue), same body for both:

| Endpoint | Keys | `episodes` | `episodeSync` |
| --- | --- | --- | --- |
| `/up_next/list` | `episodeSync`, `episodes`, `serverModified` | 19 | 19 |
| `/up_next/remove` | `episodeSync`, `episodes`, `serverModified` | 19 | **0** |

- Write responses **do** return the full queue in order, but **without play status**: `episodeSync` is empty even with `showPlayStatus: true` in the body. Progress (`playedUpTo`) and `duration` are missing after a write.
- The Alfred workflow overwrites its Up Next cache with this response (`processUpNextResponse`), so it silently loses progress after every add or remove until the next full refresh.
- `/up_next/play_now|next|last` weren't called (they would reorder the queue); they share the request and response handling in both the Go code and the web player, so they are assumed to behave like `remove`.
- `serverModified` is present in both; not needed by the extension.

### 3.6 Artwork

`https://static.pocketcasts.com/discover/images/webp/<size>/<podcastUuid>.webp`

| Size | Result |
| --- | --- |
| 200 | ✅ `image/webp`, ~2 KB |
| 480 | ✅ `image/webp`, ~6 KB |
| 960 | ✅ `image/webp`, ~14 KB |
| 130, 280, 340, 400, 680, 1200 | ❌ 404 |

A JPEG also exists at `/discover/images/960/<uuid>.jpg`, a fallback if `.webp` doesn't render in Tinycast.

Raycast loads remote image URLs for icons and Markdown and caches them itself, so the extension doesn't need to download artwork.

### 3.7 Playing an episode by URL

No documented way exists, and none is needed now that every action is an API call. Recorded for reference:

- `pktc://` scheme (documented for iOS): `open`, `play`, `pause`, `subscribe/<feed>`, profile screens. No episode-level link; staff said they'd "consider improving this in the future".
- Episode share links (`pca.st/...`, `pocketcasts.com/podcast/<slug>/<podcast-uuid>/<episode-slug>/<episode-uuid>`) open an episode page.
- Browsers block audio autoplay without a user gesture, so no URL could reliably start playback in the web player anyway.

## 4. HTML → Markdown

### Candidates

| Library | Version | Dependencies | Node built-ins in library code | Bundle (minified / gzip) |
| --- | --- | --- | --- | --- |
| `node-html-markdown` | 2.0.0 | `node-html-parser` ^6.1.13 (→ `css-select`, `he`) | none | 262 KB / 87 KB |
| `turndown` | 7.2.5 | `@mixmark-io/domino` 2.2.0 (pure-JS DOM) | none (domino's Node imports are only in its tests) | 240 KB / 66 KB |

Both bundle with `esbuild --platform=neutral` without errors, so neither needs Node built-ins and both should load in JavaScriptCore.

### Benchmark (Node 24, real show notes, after stripping `audio`/`video`/`iframe`/`script`/`style` and `style`/`class` attributes)

| Sample | `node-html-markdown` | `turndown` |
| --- | --- | --- |
| 74 notes, 165 KB | 18 ms (0.24 ms/note) | 25 ms (0.34 ms/note) |
| 586 notes, 828 KB | 76 ms (0.13 ms/note) | 136 ms (0.23 ms/note) |

Converting the one selected episode is effectively free with either. JavaScriptCore may be somewhat slower than V8, which doesn't change the conclusion.

### Output differences on the same note

- Bullets: `node-html-markdown` writes `* item`; `turndown` writes `-   item` (configurable).
- Bare URLs as link text: `node-html-markdown` emits an autolink `<https://...>`; `turndown` emits `[https://...](https://...)`. Whether Tinycast renders `<https://...>` as a link is unknown; it is a check in the spec.
- Both decode entities (`&#64;` → `@`) and keep bold inside links.

Choice: `node-html-markdown` (faster, simpler API), `turndown` as the fallback.

## 5. Pinyin

`pinyin-pro` 3.29.5: no dependencies, 448 KB minified / 143 KB gzipped (the dictionary). Output for `你好世界 中文播客`: full `nihaoshijie zhongwenboke`, initials `nhsj zwbk`. First call 4.6 ms in Node, including dictionary load.

The bundle is the largest dependency. If startup cost shows up in Tinycast, generate keywords only for strings containing CJK characters (already the plan) and consider a lighter library.

## 6. Go binary vs TypeScript

Decision: TypeScript only. Reasoning:

- **The work waits on the network.** `fetch` in an event loop handles many requests concurrently, and Tinycast's `fetch` is native, so requests do run in parallel. Rough estimate for ~200 requests at ~0.3 to 0.8 s each: a few seconds with 16 in flight, about a second with 50, the same as Go. Bandwidth and server tolerance set the limit.
- **CPU work is small.** JSON parsing in JavaScriptCore is fast; Markdown conversion runs for one episode at a time (§4); pinyin is milliseconds.
- **A Go binary would cost more than it saves:** its JSON output would be parsed again in TypeScript; it can't use Raycast APIs (toasts, `LocalStorage`), so the token and cache would be split; it would need per-architecture builds, shipping in `assets/`, and possibly signing and quarantine handling; and Tinycast only sends stdin once.
- **Where concurrency still matters:** the two `podcast-api` requests per podcast, archive + remove from Up Next, and loading podcast files for the episodes shown in Latest and Up Next. None needs fetching all podcasts at once, since the podcast list arrives sorted from one request.

## 7. Open questions

Only answerable by running in Tinycast:

1. Markdown rendering: images, `<https://...>` autolinks, lists, headings, blockquotes, long notes.
2. Remote `.webp` images as list icons and in Markdown (fallback: `.jpg` at 960).
3. `node-html-markdown` and `pinyin-pro` loading in JavaScriptCore, and `pinyin-pro`'s startup cost.
4. `keywords` filtering with pinyin.

Deferred:

5. Keyboard shortcuts, including which combinations Raycast or Tinycast reserve.

Resolved:

- `/up_next/*` writes return the full queue but an empty `episodeSync` (§3.5, live call).
- `lastEpisodePublished` is still in `/user/podcast/list` JSON (§3.4, live call).
- `ray build` works without the Raycast app and writes to `~/.config/raycast/extensions/<name>` (§2, from `../raycast-xlate`).
- `useCachedPromise`: not used; the extension has its own cache hook (§2).

## Sources

- [Tinycast: Extensions](https://tinycast.dev/docs/extensions)
- [Tinycast: What works](https://tinycast.dev/docs/extensions/compatibility)
- [Tinycast: Installing extensions](https://tinycast.dev/docs/extensions/installing)
- [Tinycast repository](https://github.com/whatif-dev/raycast-clone-tinycast)
- [Raycast CLI](https://developers.raycast.com/information/developer-tools/cli)
- `../raycast-xlate`: `README.md`, `package.json`, `specs/v0.1/RESEARCH.md`, `specs/v0.2/RESEARCH.md`
- [Pocket Casts Android `sync_api.proto`](https://github.com/Automattic/pocket-casts-android/blob/main/modules/services/protobuf/src/main/proto/sync_api.proto)
- [Pocket Casts iOS `RetrievePodcastsTask.swift`](https://github.com/Automattic/pocket-casts-ios/blob/trunk/Modules/Sources/PocketCastsServer/Private/API%20Tasks/RetrievePodcastsTask.swift)
- [Pocket Casts: Third Party Integration](https://support.pocketcasts.com/knowledge-base/third-party-integration/)
- [Pocket Casts forum: URL Scheme for opening episodes](https://forums.pocketcasts.com/forums/topic/url-scheme-for-opening-episodes/)
- [Pocket Casts iOS URL scheme reference (gist)](https://gist.github.com/extratone/24b37b8cefc9ce29e0b3a9c0557559c1)
- [Pocket Casts' Web Player Is Now Available to All](https://blog.pocketcasts.com/webplayer)
- npm registry metadata for `node-html-markdown`, `node-html-parser`, `turndown`, `@mixmark-io/domino`, `pinyin-pro`
