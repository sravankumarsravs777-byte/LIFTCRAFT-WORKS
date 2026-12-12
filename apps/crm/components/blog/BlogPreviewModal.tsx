'use client';

import React, { useMemo, useState } from 'react';
import { getApiBaseUrl } from '../../modules/api-client';

interface BlogPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  categoryLabel: string;
  excerpt: string;
  contentHtml: string;
  coverImageUrl?: string;
  coverAlt: string;
  coverCaption: string;
  coverCredit: string;
  coverFocalPoint: { x: number; y: number };
  authorName: string;
  authorRoleTitle?: string;
  readingTimeMinutes: number;
  tags: string[];
}

export function BlogPreviewModal({
  open,
  onClose,
  title,
  categoryLabel,
  excerpt,
  contentHtml,
  coverImageUrl,
  coverAlt,
  coverCaption,
  coverCredit,
  coverFocalPoint,
  authorName,
  authorRoleTitle,
  readingTimeMinutes,
  tags,
}: BlogPreviewModalProps) {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');

  const toc = useMemo(() => {
    const found: Array<{ text: string; level: 2 | 3 }> = [];
    const rx = /<h([23])[^>]*>([\s\S]*?)<\/h\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(contentHtml || '')) !== null) {
      const text = m[2].replace(/<[^>]+>/g, '').trim();
      if (text) found.push({ text, level: Number(m[1]) as 2 | 3 });
    }
    return found;
  }, [contentHtml]);

  if (!open) return null;

  const resolvedCover = coverImageUrl
    ? coverImageUrl.startsWith('/api/')
      ? `${apiOrigin}${coverImageUrl}`
      : coverImageUrl
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-lcw-navy/80 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Article Preview"
    >
      {/* Top Preview Bar */}
      <div className="mx-auto mb-3 flex w-full max-w-6xl flex-col gap-2 rounded-xl bg-white px-3 py-3 shadow sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
            Live Website Preview
          </span>
          <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`rounded-md px-3 py-1 font-semibold ${
                viewport === 'desktop' ? 'bg-lcw-navy text-white' : 'text-slate-600'
              }`}
            >
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`rounded-md px-3 py-1 font-semibold ${
                viewport === 'mobile' ? 'bg-lcw-navy text-white' : 'text-slate-600'
              }`}
            >
              Mobile (390px)
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
        >
          Close Preview
        </button>
      </div>

      {/* Preview Container */}
      <div className="flex-1 overflow-y-auto">
        <div
          className={`mx-auto overflow-hidden rounded-2xl border border-slate-200 bg-lcw-bg shadow-2xl transition-all ${
            viewport === 'mobile' ? 'max-w-[390px]' : 'max-w-5xl'
          }`}
        >
          <article>
            <header className="bg-lcw-navy px-4 py-8 text-white sm:px-10 sm:py-10">
              <p className="text-[11px] font-semibold text-slate-300">
                Home / Engineering Blog / {categoryLabel}
              </p>
              <span className="mt-4 inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-300">
                {categoryLabel}
              </span>
              <h1 className="mt-3 text-2xl font-extrabold leading-tight sm:text-3xl">
                {title || 'Untitled Engineering Article'}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-300">
                <span>
                  By <strong className="text-white">{authorName}</strong>
                  {authorRoleTitle ? ` • ${authorRoleTitle}` : ''}
                </span>
                <span>&bull;</span>
                <span>{readingTimeMinutes} min read</span>
              </div>
            </header>

            <div className="space-y-6 p-4 sm:p-10">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                {resolvedCover && (
                  <figure className="mb-6">
                    <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-lcw-navy">
                      <img
                        src={resolvedCover}
                        alt={coverAlt || title}
                        style={{
                          objectPosition: `${coverFocalPoint.x}% ${coverFocalPoint.y}%`,
                        }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    {(coverCaption || coverCredit) && (
                      <figcaption className="mt-2 text-xs text-slate-500">
                        {coverCaption}
                        {coverCaption && coverCredit ? ' — ' : ''}
                        {coverCredit ? `Credit: ${coverCredit}` : ''}
                      </figcaption>
                    )}
                  </figure>
                )}

                {excerpt && (
                  <p className="rounded-xl border-l-4 border-lcw-blue bg-lcw-bg px-4 py-3 text-sm font-medium leading-relaxed text-lcw-navy">
                    {excerpt}
                  </p>
                )}

                {toc.length > 0 && (
                  <nav className="my-6 rounded-xl border border-slate-200 bg-lcw-bg/60 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                      Table of Contents
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-lcw-blue">
                      {toc.map((h, i) => (
                        <li key={i} className={h.level === 3 ? 'pl-4' : ''}>
                          {h.text}
                        </li>
                      ))}
                    </ul>
                  </nav>
                )}

                <div
                  className="mt-6 space-y-4 text-sm leading-7 text-slate-700 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-lcw-navy [&_h3]:mt-4 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-lcw-navy [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-4 [&_blockquote]:border-lcw-blue [&_blockquote]:pl-4 [&_blockquote]:italic [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:bg-lcw-bg [&_th]:p-2 [&_td]:border [&_td]:border-slate-200 [&_td]:p-2"
                  dangerouslySetInnerHTML={{ __html: contentHtml }}
                />

                {tags.length > 0 && (
                  <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-lcw-bg px-3 py-1 text-xs font-semibold text-slate-600"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
