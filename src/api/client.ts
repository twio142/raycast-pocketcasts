import { getPreferenceValues, LocalStorage } from "@raycast/api";

const API_BASE = "https://api.pocketcasts.com";
const TIMEOUT_MS = 15_000;
const TOKEN_KEY = "token";

/** Missing or rejected credentials. The UI offers "Open Preferences" for these. */
export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

interface Preferences {
  email?: string;
  password?: string;
}

/**
 * `fetch` with a timeout. Tinycast cannot abort a request (it finishes in the background),
 * so the timeout also races the promise instead of relying on the abort alone.
 */
async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Request timed out: ${new URL(url).pathname}`));
    }, TIMEOUT_MS);
  });
  try {
    return await Promise.race([fetch(url, { ...init, signal: controller.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON from ${new URL(res.url || API_BASE).pathname}`);
  }
}

function postJson(url: string, body: unknown, token?: string): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(body) });
}

let loginInFlight: Promise<string> | undefined;

/** Log in with the preference credentials and store the token. Concurrent callers share one request. */
function login(): Promise<string> {
  if (!loginInFlight) {
    loginInFlight = (async () => {
      const { email, password } = getPreferenceValues<Preferences>();
      if (!email?.trim() || !password) throw new AuthError("Pocket Casts email or password is missing");
      const res = await postJson(`${API_BASE}/user/login`, { email: email.trim(), password });
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        throw new AuthError("Pocket Casts login failed: check email and password");
      }
      if (!res.ok) throw new HttpError(res.status, `Login failed with status ${res.status}`);
      const { token } = await parseJson<{ token?: string }>(res);
      if (!token) throw new AuthError("Pocket Casts login returned no token");
      await LocalStorage.setItem(TOKEN_KEY, token);
      return token;
    })().finally(() => {
      loginInFlight = undefined;
    });
  }
  return loginInFlight;
}

async function getToken(): Promise<string> {
  const stored = await LocalStorage.getItem<string>(TOKEN_KEY);
  return stored || login();
}

/**
 * Authenticated POST. `pathOrUrl` is a path on api.pocketcasts.com or a full URL on another
 * Pocket Casts host. On 401 the token is dropped, a fresh login is made, and the request is
 * retried exactly once; a second 401 is an error.
 */
export async function apiPost<T>(pathOrUrl: string, body: unknown): Promise<T> {
  const url = pathOrUrl.startsWith("https://") ? pathOrUrl : `${API_BASE}${pathOrUrl}`;
  let res = await postJson(url, body, await getToken());
  if (res.status === 401) {
    await LocalStorage.removeItem(TOKEN_KEY);
    res = await postJson(url, body, await login());
    if (res.status === 401) throw new HttpError(401, "Unauthorized even after logging in again");
  }
  if (!res.ok) throw new HttpError(res.status, `Request failed with status ${res.status}: ${new URL(url).pathname}`);
  return parseJson<T>(res);
}

/** Unauthenticated GET for podcast-api.pocketcasts.com (302 to static gzip JSON, followed by fetch). */
export async function publicGet<T>(url: string): Promise<T> {
  const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new HttpError(res.status, `Request failed with status ${res.status}: ${new URL(url).pathname}`);
  return parseJson<T>(res);
}
