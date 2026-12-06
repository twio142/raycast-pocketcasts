import { environment } from "@raycast/api";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import path from "path";

/** What every cache file holds. */
export interface Cached<T> {
  fetchedAt: number;
  data: T;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Cache keys map to `<supportPath>/<key>.json`. */
export const CacheKey = {
  podcasts: "podcasts",
  upNext: "up-next",
  newReleases: "new-releases",
  search: "search",
  podcastFile: (uuid: string) => `podcasts/${uuid}`,
} as const;

export const MaxAge = {
  podcasts: 24 * HOUR,
  upNext: 30 * MINUTE,
  newReleases: 12 * HOUR,
  podcastFile: 12 * HOUR,
  never: Number.POSITIVE_INFINITY,
} as const;

function filePath(key: string): string {
  return path.join(environment.supportPath, `${key}.json`);
}

export function isStale(fetchedAt: number | undefined, maxAgeMs: number): boolean {
  if (fetchedAt === undefined) return true;
  return Date.now() - fetchedAt > maxAgeMs;
}

/** Read a cache file. A missing or corrupt file reads as `undefined`. */
export async function readCache<T>(key: string): Promise<Cached<T> | undefined> {
  try {
    const parsed = JSON.parse(await readFile(filePath(key), "utf8")) as Cached<T>;
    if (parsed && typeof parsed.fetchedAt === "number" && "data" in parsed) return parsed;
  } catch {
    // missing or unreadable: no cache
  }
  return undefined;
}

export async function writeCache<T>(key: string, data: T, fetchedAt = Date.now()): Promise<Cached<T>> {
  const file = filePath(key);
  const entry: Cached<T> = { fetchedAt, data };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(entry), "utf8");
  return entry;
}

export async function deleteCache(key: string): Promise<void> {
  await rm(filePath(key), { force: true });
}
