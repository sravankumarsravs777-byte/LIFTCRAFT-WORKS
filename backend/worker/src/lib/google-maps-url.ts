// Accept only actual Google Maps HTTPS URLs; never invoke links automatically.
export function isGoogleMapsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return host === 'maps.app.goo.gl' || host === 'maps.google.com' ||
      (host === 'goo.gl' && url.pathname.startsWith('/maps/')) ||
      ((host === 'www.google.com' || host === 'google.com' || host === 'www.google.co.in') &&
        (url.pathname === '/maps' || url.pathname.startsWith('/maps/')));
  } catch { return false; }
}
