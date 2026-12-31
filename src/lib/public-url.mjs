const origin = 'https://omarchyarchive.com';

/**
 * Redirect only production page reads. Keep Worker previews, local development
 * and non-read requests independent of the production host.
 * @param {URL} url
 * @param {string} method
 */
export function archiveRedirect(url, method) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (url.hostname !== 'omarchyarchive.com' && url.hostname !== 'www.omarchyarchive.com') return null;
  if (url.origin === origin) return null;
  const path = ['/feed', '/feed/'].includes(url.pathname) ? '/feed.xml' : url.pathname;
  return origin + path + url.search;
}
