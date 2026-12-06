import { useEffect, useState } from "react";
import type { Episode } from "../api/endpoints";

/** How long the selection must rest on an item before its show notes load. */
export const SELECTION_DELAY_MS = 250;

/**
 * Podcast file to load for an episode list: only the selected episode's podcast, or the first
 * item's before anything has been selected (the first item is selected when the list opens).
 */
export function podcastFilesToLoad(episodes: Episode[], selectedId: string | null | undefined): string[] {
  const selected = (selectedId ? episodes.find((e) => e.uuid === selectedId) : undefined) ?? episodes[0];
  return selected?.podcastUuid ? [selected.podcastUuid] : [];
}

/** `value`, but only after it has stopped changing for `delayMs`. */
export function useDebounced<T>(value: T, delayMs: number = SELECTION_DELAY_MS): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return settled;
}
