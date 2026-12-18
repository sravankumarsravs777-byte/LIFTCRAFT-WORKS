// URL exists in browsers, Workers and Node; the shared package intentionally has no DOM typings.
const WebUrl = (globalThis as unknown as { URL: new (input: string) => {
  protocol: string; username: string; password: string; href: string; hostname: string; pathname: string;
  searchParams: { get(name: string): string | null };
} }).URL;

/** CMS content can contain only relative public paths or secure web URLs. */
export function safeCmsUrl(value?: string): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const url = value.trim();
  if (!url || /[\\\u0000-\u001f\u007f]/.test(url)) return undefined;
  if (url.startsWith('#')) return url;
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  try {
    const parsed = new WebUrl(url);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href;
  } catch {}
  return undefined;
}

/** Accept common YouTube watch, share, Shorts and embed URLs, never arbitrary iframe hosts. */
export function youtubeVideoId(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new WebUrl(value);
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    const host = url.hostname.toLowerCase();
    let id: string | null | undefined;
    if (host === 'youtu.be') id = url.pathname.split('/')[1];
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'].includes(host)) {
      const parts = url.pathname.split('/');
      id = url.pathname === '/watch' ? url.searchParams.get('v') :
        ['embed', 'shorts', 'live'].includes(parts[1]) ? parts[2] : undefined;
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
  } catch { return undefined; }
}

export function isCmsVideoUrl(value?: string): boolean {
  const url = safeCmsUrl(value);
  return Boolean(url && (youtubeVideoId(url) || /\.(mp4|webm|mov)(?:[?#]|$)/i.test(url) || url.startsWith('/api/')));
}
