'use client';

import React, { useState } from 'react';
import { safeCmsUrl, youtubeVideoId } from '@lcw/shared';
import { useCookieConsent, openCookieSettings } from '../lib/cookie-consent';

/** No third-party player or video bytes are loaded until the visitor presses Play. */
export function CmsVideo({ src, poster, title, className = 'aspect-video w-full', captions }: {
  src: string; poster?: string; title: string; className?: string; captions?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const { consent } = useCookieConsent();
  const safe = safeCmsUrl(src);
  const id = youtubeVideoId(safe);
  if (!safe) return null;
  if (playing && id && consent?.externalMedia) return (
    <iframe title={title} src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
      className={`${className} bg-lcw-navy`} />
  );
  if (playing && !id) return (
    <video src={safe} controls autoPlay playsInline preload="none" poster={safeCmsUrl(poster)}
      className={`${className} bg-lcw-navy`}>
      {safeCmsUrl(captions) && <track kind="captions" src={safeCmsUrl(captions)} srcLang="en" label="English" />}
    </video>
  );
  return (
    <button type="button" onClick={() => { if (id && !consent?.externalMedia) openCookieSettings(); else setPlaying(true); }} aria-label={id && !consent?.externalMedia ? `Manage external video permission for ${title}` : `Play ${title}`}
      className={`relative flex items-center justify-center overflow-hidden bg-lcw-navy text-white ${className}`}>
      {safeCmsUrl(poster) && <img src={safeCmsUrl(poster)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-65" />}
      <span className="relative rounded-full bg-lcw-navy/80 px-4 py-2 text-sm font-bold">{id && !consent?.externalMedia ? 'Video privacy settings' : 'Play video'}</span>
    </button>
  );
}
