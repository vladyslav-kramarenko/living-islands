// Read a network-only build marker before creating or joining a room.
export const CLIENT_UPDATE_REQUIRED = 'CLIENT_UPDATE_REQUIRED';
export const PREVIEW_AUTH_REQUIRED = 'PREVIEW_AUTH_REQUIRED';
export const SERVER_UNAVAILABLE = 'SERVER_UNAVAILABLE';
export const RELEASE_PATH = '/__client-version.json';
const validBuild = value => typeof value === 'string' && /^[0-9a-f]{7,40}$/i.test(value);

/** Returns an actionable error code, or null if versions match / no marker is available.
 * Older deployments may return HTML/404. Don't break compatible rooms in that case.
 * The existing WebSocket deadlines still bound real connection failures. */
export async function checkClientRelease(build, { fetcher = globalThis.fetch, timeoutMs = 2500 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(RELEASE_PATH + '?t=' + Date.now(), {
      credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json' }, signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) return PREVIEW_AUTH_REQUIRED;
    if (response.status >= 500) return SERVER_UNAVAILABLE;
    if (!response.ok) return null;
    const marker = await response.json();
    return validBuild(build) && validBuild(marker?.build) && marker.build !== build
      ? CLIENT_UPDATE_REQUIRED : null;
  } catch {
    return null; // offline / timeout / non-JSON legacy response
  } finally {
    clearTimeout(timer);
  }
}

/** Only invoked on the player's explicit Update or Sign in action.
 * Remove the stale service-worker registration, not localStorage/IndexedDB
 * or the player's saved seat. The fresh build may register its new worker. */
export async function reloadClient() {
  let timer;
  try {
    await Promise.race([
      (async () => {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration) await registration.unregister();
      })(),
      new Promise(resolve => { timer = setTimeout(resolve, 1500); }),
    ]);
  } catch {} finally { clearTimeout(timer); }
  const url = new URL(window.location.href);
  url.searchParams.set('__refresh', String(Date.now()));
  window.location.replace(url.href);
}
