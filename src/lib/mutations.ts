import { confirmAlert, showToast, Toast } from "@raycast/api";
import {
  addFeedRequest,
  archiveRequest,
  Episode,
  markPlayedRequest,
  Podcast,
  subscribeRequest,
  unsubscribeRequest,
  upNextAdd,
  UpNextAddMode,
  UpNextRef,
  upNextRemove,
} from "../api/endpoints";
import { dropCache, getEntry, invalidateCache, mutateCache, peekPodcastFile, revalidate } from "./hooks";
import { CacheKey } from "./storage";
import { withToast } from "./toast";
import { mergeUpNext } from "./up-next";

/** Apply an `/up_next/*` write response to the Up Next cache without losing progress. */
async function applyUpNextResponse(refs: UpNextRef[], acted?: Episode): Promise<void> {
  await mutateCache<Episode[]>(
    CacheKey.upNext,
    (previous) =>
      mergeUpNext(refs, previous, (ref) => {
        if (acted && acted.uuid === ref.uuid) return acted;
        return peekPodcastFile(ref.podcastUuid)?.episodes.find((e) => e.uuid === ref.uuid);
      }),
    { keepFetchedAt: true },
  );
}

const ADD_LABELS: Record<UpNextAddMode, { progress: string; done: string }> = {
  play_now: { progress: "Moving to top of Up Next…", done: "Playing now" },
  play_next: { progress: "Adding to Up Next…", done: "Playing next" },
  play_last: { progress: "Adding to Up Next…", done: "Added to Up Next" },
};

export async function addToUpNext(mode: UpNextAddMode, episode: Episode): Promise<void> {
  if (mode === "play_last") {
    const queue = getEntry<Episode[]>(CacheKey.upNext).data;
    if (queue?.some((e) => e.uuid === episode.uuid)) {
      await showToast({ style: Toast.Style.Success, title: "Already in Up Next", message: episode.title });
      return;
    }
  }
  const label = ADD_LABELS[mode];
  await withToast(label.progress, `${label.done}: ${episode.title}`, async () => {
    await applyUpNextResponse(await upNextAdd(mode, episode), episode);
  });
}

export async function removeFromUpNext(episode: Episode): Promise<void> {
  await withToast("Removing from Up Next…", `Removed from Up Next: ${episode.title}`, async () => {
    await applyUpNextResponse(await upNextRemove([episode.uuid]));
  });
}

async function archiveAndDequeue(episode: Episode): Promise<void> {
  const [, refs] = await Promise.all([archiveRequest(episode), upNextRemove([episode.uuid])]);
  await applyUpNextResponse(refs);
  await invalidateCache(CacheKey.newReleases);
}

export async function archiveEpisode(episode: Episode): Promise<void> {
  await withToast("Archiving…", `Archived: ${episode.title}`, () => archiveAndDequeue(episode));
}

export async function markAsPlayed(episode: Episode): Promise<void> {
  await withToast("Marking as played…", `Marked as played: ${episode.title}`, async () => {
    await markPlayedRequest(episode);
    await archiveAndDequeue(episode);
  });
}

export async function subscribe(podcast: Pick<Podcast, "uuid" | "title">): Promise<boolean> {
  const done = await withToast("Subscribing…", `Subscribed: ${podcast.title}`, async () => {
    await subscribeRequest(podcast.uuid);
    return true;
  });
  if (done) void revalidate(CacheKey.podcasts);
  return !!done;
}

export async function unsubscribe(podcast: Pick<Podcast, "uuid" | "title">): Promise<boolean> {
  const confirmed = await confirmAlert({
    title: `Unsubscribe from ${podcast.title}?`,
    primaryAction: { title: "Unsubscribe" },
  });
  if (!confirmed) return false;
  const done = await withToast("Unsubscribing…", `Unsubscribed: ${podcast.title}`, async () => {
    await unsubscribeRequest(podcast.uuid);
    // Drop it from the cached list right away, then refresh from the server.
    await mutateCache<Podcast[]>(CacheKey.podcasts, (old) => (old ?? []).filter((p) => p.uuid !== podcast.uuid), {
      keepFetchedAt: true,
    });
    await dropCache(CacheKey.podcastFile(podcast.uuid));
    return true;
  });
  if (done) void revalidate(CacheKey.podcasts);
  return !!done;
}

/** Add a feed by URL, then subscribe to the resulting podcast. */
export async function addFeedAndSubscribe(feedUrl: string): Promise<void> {
  const done = await withToast(
    "Adding feed…",
    "Feed added and subscribed",
    async () => {
      const uuid = await addFeedRequest(feedUrl);
      await subscribeRequest(uuid);
      return uuid;
    },
  );
  if (done) void revalidate(CacheKey.podcasts);
}
