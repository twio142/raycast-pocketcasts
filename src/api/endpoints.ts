import { apiPost, publicGet } from "./client";

export interface Podcast {
  uuid: string;
  title: string;
  author: string;
  /** Plain text, from the podcast list or search. */
  description: string;
  /** From the podcast list (or podcast/full for search results); preferred for the detail view. */
  descriptionHtml?: string;
  /** Podcast website. */
  link: string;
  /** ISO date. */
  lastEpisodePublished?: string;
  /** URL slug from Pocket Casts, e.g. `the-daily`. */
  slug?: string;
}

export interface Episode {
  uuid: string;
  podcastUuid: string;
  podcastTitle: string;
  title: string;
  /** Audio URL. */
  url: string;
  /** ISO date. */
  published: string;
  /** Seconds, 0 if unknown. */
  duration: number;
  /** Seconds, from Up Next / new releases. */
  playedUpTo?: number;
  /** Raw HTML or plain text. */
  showNotes?: string;
  /** Episode artwork. */
  image?: string;
  /** URL slug from Pocket Casts (podcast file only). */
  slug?: string;
  /** The podcast's URL slug (podcast file only). */
  podcastSlug?: string;
}

/** One podcast's metadata plus all its episodes with show notes (`podcasts/<uuid>.json`). */
export interface PodcastFile {
  podcast: Podcast;
  episodes: Episode[];
}

export interface SearchCache {
  term: string;
  results: Podcast[];
}

/** Minimal episode shape the `/up_next/*` write endpoints take and return. */
export interface UpNextRef {
  uuid: string;
  podcastUuid: string;
  title: string;
  url: string;
  published: string;
}

const PODCAST_API = "https://podcast-api.pocketcasts.com";

export type ArtworkSize = 200 | 960;

export function artworkUrl(podcastUuid: string, size: ArtworkSize): string {
  return `https://static.pocketcasts.com/discover/images/webp/${size}/${podcastUuid}.webp`;
}

/** A URL slug like Pocket Casts' own, for when the API gave none: `The Daily` → `the-daily`. */
function slugify(text: string, fallback: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return encodeURIComponent(slug || fallback);
}

/** The podcast's page on pocketcasts.com: `/podcast/<slug>/<uuid>`. */
export function pocketCastsUrl(p: Pick<Podcast, "uuid" | "title" | "slug">): string {
  return `https://pocketcasts.com/podcast/${p.slug ? encodeURIComponent(p.slug) : slugify(p.title, "podcast")}/${p.uuid}`;
}

/**
 * The episode's page on pocketcasts.com: `/podcast/<podcast-slug>/<podcast-uuid>/<episode-slug>/<episode-uuid>`.
 * Slugs come from the podcast file; until it is loaded they are derived from the titles.
 */
export function episodePocketCastsUrl(e: Episode): string {
  const podcast = pocketCastsUrl({ uuid: e.podcastUuid, title: e.podcastTitle, slug: e.podcastSlug });
  return `${podcast}/${e.slug ? encodeURIComponent(e.slug) : slugify(e.title, "episode")}/${e.uuid}`;
}

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// ---------------------------------------------------------------- reads

interface RawListPodcast {
  uuid: string;
  title?: string;
  author?: string;
  url?: string;
  description?: string;
  descriptionHtml?: string;
  lastEpisodePublished?: string;
  slug?: string;
}

export async function fetchPodcastList(): Promise<Podcast[]> {
  const res = await apiPost<{ podcasts?: RawListPodcast[] }>("/user/podcast/list", { v: 1 });
  return (res.podcasts ?? []).map((p) => ({
    uuid: p.uuid,
    title: str(p.title),
    author: str(p.author),
    description: str(p.description),
    descriptionHtml: p.descriptionHtml || undefined,
    link: str(p.url),
    lastEpisodePublished: p.lastEpisodePublished || undefined,
    slug: p.slug || undefined,
  }));
}

interface RawUpNextEpisode {
  uuid: string;
  title?: string;
  url?: string;
  podcast?: string;
  published?: string;
}

interface RawUpNextResponse {
  episodes?: RawUpNextEpisode[];
  episodeSync?: { uuid: string; duration?: number; playedUpTo?: number }[];
}

function toUpNextRefs(res: RawUpNextResponse): UpNextRef[] {
  return (res.episodes ?? []).map((e) => ({
    uuid: e.uuid,
    podcastUuid: str(e.podcast),
    title: str(e.title),
    url: str(e.url),
    published: str(e.published),
  }));
}

const UP_NEXT_BODY = { version: 2, model: "webplayer", showPlayStatus: true };

/** Full Up Next refresh, with progress from `episodeSync`. Podcast titles are filled in by the views. */
export async function fetchUpNext(): Promise<Episode[]> {
  const res = await apiPost<RawUpNextResponse>("/up_next/list", UP_NEXT_BODY);
  const sync = new Map((res.episodeSync ?? []).map((s) => [s.uuid, s]));
  return toUpNextRefs(res).map((e) => {
    const s = sync.get(e.uuid);
    return { ...e, podcastTitle: "", duration: num(s?.duration), playedUpTo: num(s?.playedUpTo) || undefined };
  });
}

interface RawNewRelease {
  uuid: string;
  title?: string;
  url?: string;
  podcastTitle?: string;
  podcastUuid?: string;
  published?: string;
  duration?: number;
  playedUpTo?: number;
}

export async function fetchNewReleases(): Promise<Episode[]> {
  const res = await apiPost<{ episodes?: RawNewRelease[] }>("/user/new_releases", {});
  return (res.episodes ?? []).map((e) => ({
    uuid: e.uuid,
    podcastUuid: str(e.podcastUuid),
    podcastTitle: str(e.podcastTitle),
    title: str(e.title),
    url: str(e.url),
    published: str(e.published),
    duration: num(e.duration),
    playedUpTo: num(e.playedUpTo) || undefined,
  }));
}

interface RawSearchPodcast {
  uuid: string;
  title?: string;
  author?: string;
  description?: string;
  url?: string;
}

export async function searchPodcasts(term: string): Promise<Podcast[]> {
  const res = await apiPost<{ podcasts?: RawSearchPodcast[] }>("/discover/search", { term });
  return (res.podcasts ?? []).map((p) => ({
    uuid: p.uuid,
    title: str(p.title),
    author: str(p.author),
    description: str(p.description),
    link: str(p.url),
  }));
}

interface RawFullEpisode {
  uuid: string;
  title?: string;
  slug?: string;
  url?: string;
  published?: string;
  duration?: number;
}

interface RawFull {
  podcast?: {
    uuid?: string;
    title?: string;
    author?: string;
    description?: string;
    description_html?: string;
    slug?: string;
    url?: string;
    episodes?: RawFullEpisode[];
  };
}

interface RawShowNotes {
  podcast?: { episodes?: { uuid: string; show_notes?: string; image?: string }[] };
}

/** `podcast/full` and `show_notes/full` in parallel, merged by episode UUID. Public, no token. */
export async function fetchPodcastFile(podcastUuid: string): Promise<PodcastFile> {
  const [full, notes] = await Promise.all([
    publicGet<RawFull>(`${PODCAST_API}/podcast/full/${podcastUuid}`),
    publicGet<RawShowNotes>(`${PODCAST_API}/mobile/show_notes/full/${podcastUuid}`),
  ]);
  const p = full.podcast ?? {};
  const notesById = new Map((notes.podcast?.episodes ?? []).map((e) => [e.uuid, e]));
  const title = str(p.title);
  const episodes: Episode[] = (p.episodes ?? []).map((e) => {
    const n = notesById.get(e.uuid);
    return {
      uuid: e.uuid,
      podcastUuid,
      podcastTitle: title,
      title: str(e.title),
      url: str(e.url),
      published: str(e.published),
      duration: num(e.duration),
      showNotes: n?.show_notes || undefined,
      image: n?.image || undefined,
      slug: e.slug || undefined,
      podcastSlug: p.slug || undefined,
    };
  });
  episodes.sort((a, b) => b.published.localeCompare(a.published));
  return {
    podcast: {
      uuid: podcastUuid,
      title,
      author: str(p.author),
      description: str(p.description),
      descriptionHtml: p.description_html || undefined,
      link: str(p.url),
      lastEpisodePublished: episodes[0]?.published || undefined,
      slug: p.slug || undefined,
    },
    episodes,
  };
}

// ---------------------------------------------------------------- writes

export type UpNextAddMode = "play_now" | "play_next" | "play_last";

/** Returns the new queue order. `episodeSync` is always empty in write responses (RESEARCH §3.5). */
export async function upNextAdd(mode: UpNextAddMode, e: Episode): Promise<UpNextRef[]> {
  const res = await apiPost<RawUpNextResponse>(`/up_next/${mode}`, {
    version: 2,
    episode: { uuid: e.uuid, podcast: e.podcastUuid, title: e.title, url: e.url },
  });
  return toUpNextRefs(res);
}

export async function upNextRemove(uuids: string[]): Promise<UpNextRef[]> {
  const res = await apiPost<RawUpNextResponse>("/up_next/remove", { version: 2, uuids });
  return toUpNextRefs(res);
}

export async function markPlayedRequest(e: Episode): Promise<void> {
  await apiPost("/sync/update_episode", { uuid: e.uuid, podcast: e.podcastUuid, status: 3 });
}

export async function archiveRequest(e: Episode): Promise<void> {
  await apiPost("/sync/update_episodes_archive", {
    episodes: [{ uuid: e.uuid, podcast: e.podcastUuid }],
    archive: true,
  });
}

export async function subscribeRequest(uuid: string): Promise<void> {
  await apiPost("/user/podcast/subscribe", { uuid });
}

export async function unsubscribeRequest(uuid: string): Promise<void> {
  await apiPost("/user/podcast/unsubscribe", { uuid });
}

const ADD_FEED_URL = "https://refresh.pocketcasts.com/author/add_feed_url";
interface AddFeedResponse {
  status?: string;
  poll_uuid?: string;
  result?: { podcast?: { uuid?: string } };
}

const ADD_FEED_MAX_POLLS = 30;
const ADD_FEED_POLL_DELAY_MS = 1_000;

/** Submit a feed URL and poll until Pocket Casts has processed it. Returns the podcast UUID. */
export async function addFeedRequest(feedUrl: string): Promise<string> {
  let pollUuid: string | null = null;
  for (let i = 0; i < ADD_FEED_MAX_POLLS; i++) {
    const body = { url: feedUrl, poll_uuid: pollUuid, public_option: "no" };
    const res: AddFeedResponse = await apiPost<AddFeedResponse>(ADD_FEED_URL, body);
    if (res.status === "ok") {
      const uuid = res.result?.podcast?.uuid;
      if (!uuid) throw new Error("Pocket Casts accepted the feed but returned no podcast");
      return uuid;
    }
    if (res.status !== "poll") throw new Error("Pocket Casts could not add this feed URL");
    pollUuid = res.poll_uuid ?? pollUuid;
    await new Promise((r) => setTimeout(r, ADD_FEED_POLL_DELAY_MS));
  }
  throw new Error("Timed out waiting for Pocket Casts to process the feed");
}
