export interface BlogTocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface AnalyzedBlogHtml {
  sanitizedHtml: string;
  tocItems: BlogTocItem[];
  wordCount: number;
  charCount: number;
  readingTimeMinutes: number;
}

const ALLOWED_TAGS = new Set([
  'p',
  'h2',
  'h3',
  'h4',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'a',
  'img',
  'video',
  'source',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'hr',
  'br',
  'div',
  'span',
]);

const GLOBAL_SAFE_ATTRS = new Set(['id', 'class', 'data-align', 'data-width', 'data-type']);

const TAG_SAFE_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel', 'title']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  video: new Set(['src', 'poster', 'controls', 'preload', 'width', 'height']),
  source: new Set(['src', 'type']),
  td: new Set(['colspan', 'rowspan']),
  th: new Set(['colspan', 'rowspan']),
};

function sanitizeUrlValue(url: string, allowDataImage = false): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
    return '';
  }
  if (lower.startsWith('data:')) {
    if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|avif);base64,/i.test(lower)) {
      return trimmed;
    }
    return '';
  }
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('/') ||
    lower.startsWith('#')
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeStyleValue(style: string): string {
  const safeParts: string[] = [];
  for (const decl of style.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!val || /url\(|expression\(|javascript:/i.test(val)) continue;
    if (
      (prop === 'text-align' && /^(left|right|center|justify)$/.test(val)) ||
      (prop === 'width' && /^\d+(%|px)$/.test(val)) ||
      (prop === 'max-width' && /^\d+(%|px)$/.test(val))
    ) {
      safeParts.push(`${prop}: ${val}`);
    }
  }
  return safeParts.join('; ');
}

function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 64) || 'section'
  );
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips unsafe scripts/handlers, normalizes accidental body <h1> tags into <h2>,
 * injects deterministic heading IDs, extracts TOC, and computes reading metrics.
 */
export function analyzeAndSanitizeBlogHtml(rawHtml: string): AnalyzedBlogHtml {
  let cleaned = (rawHtml || '')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|svg|math)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|meta|link|base)[^>]*\/?>/gi, '');

  // Never duplicate article H1 inside body: downgrade any <h1> to <h2>
  cleaned = cleaned
    .replace(/<\s*h1(\s[^>]*)?>/gi, '<h2$1>')
    .replace(/<\/\s*h1\s*>/gi, '</h2>');

  // Filter tags & attributes
  cleaned = cleaned.replace(
    /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g,
    (_full, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return '';
      if (slash === '/') return `</${tag}>`;

      const selfClosing = /\/\s*$/.test(rawAttrs) || tag === 'img' || tag === 'hr' || tag === 'br' || tag === 'source';
      const allowedForTag = TAG_SAFE_ATTRS[tag] || new Set<string>();
      const keptAttrs: string[] = [];

      const attrRegex = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g;
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(rawAttrs)) !== null) {
        const attrName = m[1].toLowerCase();
        if (attrName.startsWith('on')) continue;
        const val = m[2] ?? m[3] ?? m[4] ?? '';

        if (attrName === 'style') {
          const safeStyle = sanitizeStyleValue(val);
          if (safeStyle) keptAttrs.push(`style="${safeStyle}"`);
          continue;
        }
        if (attrName === 'controls' && tag === 'video') {
          keptAttrs.push('controls');
          continue;
        }
        if (!GLOBAL_SAFE_ATTRS.has(attrName) && !allowedForTag.has(attrName)) {
          continue;
        }

        if (attrName === 'href') {
          const safeUrl = sanitizeUrlValue(val, false);
          if (safeUrl) keptAttrs.push(`href="${safeUrl.replace(/"/g, '&quot;')}"`);
        } else if (attrName === 'src' || attrName === 'poster') {
          const safeUrl = sanitizeUrlValue(val, tag === 'img');
          if (safeUrl) keptAttrs.push(`${attrName}="${safeUrl.replace(/"/g, '&quot;')}"`);
        } else if (attrName === 'target') {
          if (val === '_blank' || val === '_self') {
            keptAttrs.push(`target="${val}"`);
            if (val === '_blank') keptAttrs.push('rel="noopener noreferrer"');
          }
        } else if (attrName === 'rel') {
          if (tag === 'a') keptAttrs.push('rel="noopener noreferrer"');
        } else if (val !== '') {
          keptAttrs.push(`${attrName}="${val.replace(/"/g, '&quot;')}"`);
        }
      }

      if (tag === 'img' && !keptAttrs.some((a) => a.startsWith('loading='))) {
        keptAttrs.push('loading="lazy"');
      }

      const attrStr = keptAttrs.length > 0 ? ` ${keptAttrs.join(' ')}` : '';
      return selfClosing ? `<${tag}${attrStr} />` : `<${tag}${attrStr}>`;
    },
  );

  // Extract H2 / H3 for Table of Contents & inject unique id anchors
  const tocItems: BlogTocItem[] = [];
  const usedIds = new Set<string>();
  cleaned = cleaned.replace(
    /<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (_m, levelStr: string, attrs: string, innerHtml: string) => {
      const level = Number(levelStr) as 2 | 3;
      const text = stripTags(innerHtml);
      if (!text) return `<h${level}${attrs}>${innerHtml}</h${level}>`;

      const existingIdMatch = attrs.match(/\sid="([^"]+)"/i);
      let id = existingIdMatch ? existingIdMatch[1] : slugifyHeading(text);
      if (usedIds.has(id)) {
        let suffix = 2;
        while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
        id = `${id}-${suffix}`;
      }
      usedIds.add(id);
      tocItems.push({ id, text, level });

      const cleanAttrs = attrs.replace(/\sid="[^"]*"/gi, '');
      return `<h${level} id="${id}"${cleanAttrs}>${innerHtml}</h${level}>`;
    },
  );

  const plainText = stripTags(cleaned);
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
  const charCount = plainText.length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return {
    sanitizedHtml: cleaned.trim(),
    tocItems,
    wordCount,
    charCount,
    readingTimeMinutes,
  };
}

export function extractReferencedMediaIdsFromHtml(html: string): string[] {
  const ids = new Set<string>();
  const regex = /\/public\/media\/([a-f0-9]{24})\/file/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html || '')) !== null) {
    ids.add(m[1]);
  }
  return Array.from(ids);
}
