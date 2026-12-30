export type WebsiteAnalyticsEvent = 'quotation_click' | 'generate_lead' | 'maps_click';

const PRODUCTION_HOSTS = ['liftcraftworks.in', 'www.liftcraftworks.in'];

export function isAnalyticsProduction(hostname: string, preview: boolean): boolean {
  return !preview && PRODUCTION_HOSTS.includes(hostname);
}

// Count an actual link activation, not a page view or a query parameter.
export function getLinkEvent(href: string, pageUrl: string, mapsUrl: string): WebsiteAnalyticsEvent | null {
  try {
    const page = new URL(pageUrl);
    const link = new URL(href, page);
    if (link.origin === page.origin && /^\/quote\/?$/.test(link.pathname)) {
      return 'quotation_click';
    }
    if (link.href === new URL(mapsUrl).href) return 'maps_click';
  } catch {
    // Invalid URLs are not tracking events.
  }
  return null;
}

export function createWebsiteEventTracker(
  canTrack: () => boolean,
  getDataLayer: () => unknown[] | undefined,
) {
  // In-memory only; never include a reference or customer data in the event.
  const reportedEnquiries = new Set<string>();

  function emit(event: WebsiteAnalyticsEvent): boolean {
    try {
      if (!canTrack()) return false;
      const layer = getDataLayer();
      if (!Array.isArray(layer)) return false;
      layer.push({ event });
      return true;
    } catch {
      // Analytics must never interrupt the enquiry or navigation.
      return false;
    }
  }

  function successfulEnquiry(reference: string, honeypot?: string): boolean {
    if (typeof reference !== 'string' || !reference.trim() || honeypot?.trim()) return false;
    if (reportedEnquiries.has(reference)) return false;
    if (!emit('generate_lead')) return false;
    reportedEnquiries.add(reference);
    return true;
  }

  return { emit, successfulEnquiry };
}
