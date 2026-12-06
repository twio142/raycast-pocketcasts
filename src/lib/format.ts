const pad = (n: number) => String(n).padStart(2, "0");

/** `h:mm:ss` or `mm:ss`; `--:--` when unknown. */
export function formatDuration(seconds: number | undefined): string {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** `h:mm`, for the Up Next remaining total. */
export function formatHoursMinutes(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  return `${Math.floor(total / 60)}:${pad(total % 60)}`;
}

/** `12:30 / 58:00` */
export function formatProgress(playedUpTo: number, duration: number): string {
  return `${formatDuration(playedUpTo)} / ${formatDuration(duration)}`;
}

/** Seconds left to play; never negative. */
export function remainingSeconds(e: { duration: number; playedUpTo?: number }): number {
  return Math.max(0, (e.duration || 0) - (e.playedUpTo || 0));
}

function parseDate(iso: string | undefined): Date | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** `Mon, 2026-12-07` in local time; empty when unknown. */
export function formatDate(iso: string | undefined): string {
  const d = parseDate(iso);
  if (!d) return "";
  return `${WEEKDAYS[d.getDay()]}, ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Short relative date for accessories: `today`, `yesterday`, `3d ago`, `2w ago`, `5mo ago`, `2y ago`. */
export function formatRelativeDate(iso: string | undefined, now = new Date()): string {
  const d = parseDate(iso);
  if (!d) return "";
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}
