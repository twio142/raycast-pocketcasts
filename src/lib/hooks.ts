import { useEffect, useReducer, useRef } from "react";
import {
  Episode,
  fetchNewReleases,
  fetchPodcastFile,
  fetchPodcastList,
  fetchUpNext,
  Podcast,
  PodcastFile,
} from "../api/endpoints";
import { createLimiter } from "./limit";
import { CacheKey, deleteCache, isStale, MaxAge, readCache, writeCache } from "./storage";
import { showErrorToast } from "./toast";

/**
 * A tiny stale-while-revalidate store over the JSON cache files. Entries live in memory for the
 * current run (so pushed views and their parents share them) and on disk between runs.
 */
export interface CacheEntry<T> {
  data?: T;
  fetchedAt?: number;
  error?: Error;
  /** A network fetch is running. */
  fetching: boolean;
  /** The disk cache has been read. */
  loaded: boolean;
}

type Fetcher<T> = () => Promise<T>;

const EMPTY: CacheEntry<never> = { fetching: false, loaded: false };
const entries = new Map<string, CacheEntry<unknown>>();
const listeners = new Map<string, Set<() => void>>();
const inflight = new Map<string, Promise<void>>();
const diskReads = new Map<string, Promise<void>>();
const fetchers = new Map<string, Fetcher<unknown>>();

export function getEntry<T>(key: string): CacheEntry<T> {
  return (entries.get(key) as CacheEntry<T> | undefined) ?? EMPTY;
}

function setEntry<T>(key: string, patch: Partial<CacheEntry<T>>) {
  entries.set(key, { ...getEntry<T>(key), ...patch });
  listeners.get(key)?.forEach((fn) => fn());
}

function subscribe(key: string, fn: () => void): () => void {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(fn);
  return () => {
    set.delete(fn);
  };
}

function ensureDiskRead(key: string): Promise<void> {
  if (getEntry(key).loaded) return Promise.resolve();
  let p = diskReads.get(key);
  if (!p) {
    p = readCache(key).then((cached) => {
      // A fetch may have finished first; never overwrite newer data with the file.
      const current = getEntry(key);
      if (current.data === undefined && cached) setEntry(key, { data: cached.data, fetchedAt: cached.fetchedAt });
      setEntry(key, { loaded: true });
    });
    diskReads.set(key, p);
  }
  return p;
}

interface RevalidateOptions {
  /** Don't toast on failure (background prefetches). */
  silent?: boolean;
}

/** Fetch now (deduplicated per key), store in memory and on disk. */
export function revalidate<T>(key: string, fetcher?: Fetcher<T>, opts: RevalidateOptions = {}): Promise<void> {
  const running = inflight.get(key);
  if (running) return running;
  const fn = (fetcher ?? fetchers.get(key)) as Fetcher<T> | undefined;
  if (!fn) return Promise.resolve();
  setEntry(key, { fetching: true });
  const p = fn()
    .then(async (data) => {
      setEntry<T>(key, { data, fetchedAt: Date.now(), error: undefined, fetching: false, loaded: true });
      await writeCache(key, data).catch(() => undefined);
    })
    .catch((error: unknown) => {
      const err = error instanceof Error ? error : new Error(String(error));
      setEntry(key, { error: err, fetching: false });
      if (!opts.silent) void showErrorToast(err, "Couldn't refresh");
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Load the cache file, then fetch if there is no cache or it is stale. */
export async function load<T>(key: string, fetcher: Fetcher<T>, maxAgeMs: number, opts: RevalidateOptions = {}) {
  await ensureDiskRead(key);
  const e = getEntry<T>(key);
  // A silent background load that already failed this run is not retried on every re-render.
  if (opts.silent && e.data === undefined && e.error) return;
  if (e.data === undefined || isStale(e.fetchedAt, maxAgeMs)) await revalidate(key, fetcher, opts);
}

/**
 * Replace a cache entry locally (after a write action). `keepFetchedAt` leaves the age alone, so a
 * partial update doesn't postpone the next full refresh.
 */
export async function mutateCache<T>(
  key: string,
  update: (old: T | undefined) => T,
  opts: { keepFetchedAt?: boolean } = {},
): Promise<void> {
  await ensureDiskRead(key);
  const old = getEntry<T>(key);
  const data = update(old.data);
  const fetchedAt = opts.keepFetchedAt && old.fetchedAt !== undefined ? old.fetchedAt : Date.now();
  setEntry<T>(key, { data, fetchedAt, error: undefined, loaded: true });
  await writeCache(key, data, fetchedAt).catch(() => undefined);
}

/** Mark stale. A view currently showing it refetches right away. */
export async function invalidateCache(key: string): Promise<void> {
  await ensureDiskRead(key);
  const e = getEntry(key);
  if (e.data !== undefined) {
    setEntry(key, { fetchedAt: 0 });
    await writeCache(key, e.data, 0).catch(() => undefined);
  }
  if (listeners.get(key)?.size) void revalidate(key);
}

/** Forget an entry in memory and on disk. */
export async function dropCache(key: string): Promise<void> {
  setEntry(key, { data: undefined, fetchedAt: undefined, error: undefined, loaded: true });
  await deleteCache(key).catch(() => undefined);
}

function useRerenderOn(keys: string[]) {
  const [, force] = useReducer((n: number) => n + 1, 0);
  const joined = keys.join("\n");
  useEffect(() => {
    const unsubs = keys.map((k) => subscribe(k, force));
    return () => unsubs.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined]);
}

export interface CachedResult<T> {
  data?: T;
  error?: Error;
  isLoading: boolean;
  fetchedAt?: number;
  /** Force a fetch regardless of age. */
  revalidate: () => Promise<void>;
}

/** Stale-while-revalidate over one cache file. Pass `undefined` as key to do nothing. */
export function useCachedFile<T>(key: string | undefined, fetcher: Fetcher<T>, maxAgeMs: number): CachedResult<T> {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  useRerenderOn(key ? [key] : []);

  useEffect(() => {
    if (!key) return;
    const fn = () => fetcherRef.current();
    fetchers.set(key, fn);
    void load(key, fn, maxAgeMs);
  }, [key, maxAgeMs]);

  const e = key ? getEntry<T>(key) : EMPTY;
  return {
    data: e.data,
    error: e.error,
    fetchedAt: e.fetchedAt,
    isLoading: !!key && (e.fetching || !e.loaded),
    revalidate: () => (key ? revalidate(key, () => fetcherRef.current()) : Promise.resolve()),
  };
}

// ---------------------------------------------------------------- account lists

fetchers.set(CacheKey.podcasts, fetchPodcastList);
fetchers.set(CacheKey.upNext, fetchUpNext);
fetchers.set(CacheKey.newReleases, fetchNewReleases);

export const usePodcastList = () => useCachedFile<Podcast[]>(CacheKey.podcasts, fetchPodcastList, MaxAge.podcasts);
export const useUpNext = () => useCachedFile<Episode[]>(CacheKey.upNext, fetchUpNext, MaxAge.upNext);
export const useNewReleases = () =>
  useCachedFile<Episode[]>(CacheKey.newReleases, fetchNewReleases, MaxAge.newReleases);

// ---------------------------------------------------------------- podcast files

/** At most 8 podcast loads (each is two requests) in flight. */
const podcastLimit = createLimiter(8);

const podcastFetcher = (uuid: string) => () => podcastLimit(() => fetchPodcastFile(uuid));

export function loadPodcastFile(uuid: string, opts: RevalidateOptions = {}): Promise<void> {
  const key = CacheKey.podcastFile(uuid);
  fetchers.set(key, podcastFetcher(uuid));
  return load(key, podcastFetcher(uuid), MaxAge.podcastFile, opts);
}

export function refreshPodcastFile(uuid: string): Promise<void> {
  return revalidate(CacheKey.podcastFile(uuid), podcastFetcher(uuid));
}

/** The in-memory podcast file, if this run has loaded it. */
export function peekPodcastFile(uuid: string): PodcastFile | undefined {
  return getEntry<PodcastFile>(CacheKey.podcastFile(uuid)).data;
}

export function usePodcastFile(uuid: string | undefined): CachedResult<PodcastFile> {
  return useCachedFile(uuid ? CacheKey.podcastFile(uuid) : undefined, podcastFetcher(uuid ?? ""), MaxAge.podcastFile);
}

const refreshedForMissing = new Set<string>();

/**
 * If the cached podcast file predates `episode` (a new release newer than the file), refetch it
 * once per run so the episode gets its show notes.
 */
export function useEnsureEpisodeInFile(episode: Episode | undefined) {
  const podcastUuid = episode?.podcastUuid ?? "";
  const file = getEntry<PodcastFile>(CacheKey.podcastFile(podcastUuid)).data;
  const missing = !!episode && !!file && !file.episodes.some((e) => e.uuid === episode.uuid);
  useEffect(() => {
    if (!missing || refreshedForMissing.has(podcastUuid)) return;
    refreshedForMissing.add(podcastUuid);
    void revalidate(CacheKey.podcastFile(podcastUuid), podcastFetcher(podcastUuid), { silent: true });
  }, [missing, podcastUuid]);
}

/**
 * Subscribe to several podcast files and load the ones in `toLoad` (silently: a failure only
 * affects that podcast). Returns entries for every UUID in `watch`.
 */
export function usePodcastFiles(watch: string[], toLoad: string[]): Record<string, CacheEntry<PodcastFile>> {
  const uniqueWatch = [...new Set(watch.filter(Boolean))];
  useRerenderOn(uniqueWatch.map(CacheKey.podcastFile));
  const loadKey = [...new Set(toLoad.filter(Boolean))].join(",");
  useEffect(() => {
    if (!loadKey) return;
    for (const uuid of loadKey.split(",")) void loadPodcastFile(uuid, { silent: true });
  }, [loadKey]);
  const out: Record<string, CacheEntry<PodcastFile>> = {};
  for (const uuid of uniqueWatch) out[uuid] = getEntry<PodcastFile>(CacheKey.podcastFile(uuid));
  return out;
}
