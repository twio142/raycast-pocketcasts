import type { Episode, UpNextRef } from "../api/endpoints";

/**
 * Build the new Up Next cache from a write response. The response has the queue order but an
 * empty `episodeSync`, so `playedUpTo` and `duration` are carried over from the previous cache by
 * UUID. Episodes new to the queue take what `lookup` knows (the acted-on episode or its podcast
 * file) and have no progress until the next full refresh.
 */
export function mergeUpNext(
  refs: UpNextRef[],
  previous: Episode[] | undefined,
  lookup: (ref: UpNextRef) => Episode | undefined,
): Episode[] {
  const prev = new Map((previous ?? []).map((e) => [e.uuid, e]));
  return refs.map((ref) => {
    const old = prev.get(ref.uuid);
    if (old) {
      return {
        ...old,
        title: ref.title || old.title,
        url: ref.url || old.url,
        published: ref.published || old.published,
        podcastUuid: ref.podcastUuid || old.podcastUuid,
      };
    }
    const known = lookup(ref);
    return {
      uuid: ref.uuid,
      podcastUuid: ref.podcastUuid || known?.podcastUuid || "",
      podcastTitle: known?.podcastTitle ?? "",
      title: ref.title || known?.title || "",
      url: ref.url || known?.url || "",
      published: ref.published || known?.published || "",
      duration: known?.duration ?? 0,
      playedUpTo: undefined,
    };
  });
}
