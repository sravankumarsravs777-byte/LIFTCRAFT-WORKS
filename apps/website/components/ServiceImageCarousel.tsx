'use client';

import React, { useEffect, useRef, useState } from 'react';

interface Props { images: string[]; title: string; className?: string; eager?: boolean; controlsPlacement?: 'top' | 'bottom'; imageSizes?: string }

export function ServiceImageCarousel({ images, title, className = 'aspect-video', eager = false, controlsPlacement = 'bottom', imageSizes }: Props) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hidden, setHidden] = useState(false);
  const touchStart = useRef<number | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const active = index % Math.max(1, images.length);
  const current = images[active];
  const isOriginal = Boolean(current && /^\/images\/services\/[a-z-]+\/[123]\.webp$/.test(current));
  const responsiveSrcSet = isOriginal ? `${current.replace(/\.webp$/, '-640.webp')} 640w, ${current} 1280w` : undefined;
  const change = (delta: number) => setIndex(i => (i + delta + images.length) % images.length);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReducedMotion(media.matches);
    const visibility = () => setHidden(document.hidden);
    motion(); visibility();
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    const observer = new IntersectionObserver(entries => setVisible(entries[0]?.isIntersecting ?? false), { threshold: 0.15 });
    if (container.current) observer.observe(container.current);
    return () => { observer.disconnect(); media.removeEventListener('change', motion); document.removeEventListener('visibilitychange', visibility); };
  }, []);

  useEffect(() => {
    if (images.length < 2 || paused || hover || focused || !visible || reducedMotion || hidden) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % images.length), 4000);
    return () => window.clearInterval(timer);
  }, [images.length, paused, hover, focused, visible, reducedMotion, hidden]);

  return <div ref={container} className={`relative w-full overflow-hidden bg-slate-200 ${className}`}
    role={images.length > 1 ? 'region' : undefined} aria-label={`${title} images`}
    onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onTouchStart={event => { touchStart.current = event.touches[0]?.clientX ?? null; }}
    onTouchEnd={event => { const start = touchStart.current; touchStart.current = null; if (start === null || images.length < 2) return; const delta = (event.changedTouches[0]?.clientX ?? start) - start; if (Math.abs(delta) > 40) change(delta < 0 ? 1 : -1); }}>
    {current && <img key={current} src={current} srcSet={responsiveSrcSet} sizes={imageSizes || (eager ? '(min-width: 1024px) 50vw, 100vw' : '(min-width: 1280px) 390px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw')} width={isOriginal ? 1280 : undefined} height={isOriginal ? 720 : undefined} alt={`${title}${images.length > 1 ? ` - view ${active + 1}` : ''}`} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'low'} decoding="async" className="lcw-slide-image h-full w-full object-cover" />}
    {images.length > 1 && <div className={`absolute inset-x-0 flex items-center justify-between px-2 ${controlsPlacement === 'top' ? 'top-0 bg-gradient-to-b from-black/75 to-transparent pb-5 pt-2' : 'bottom-0 bg-gradient-to-t from-black/75 to-transparent pb-2 pt-6'}`}>
      <div className="flex items-center gap-1" aria-label="Choose image">{images.map((src, i) => <button key={src} type="button" aria-label={`Show image ${i + 1}`} aria-current={active === i ? 'true' : undefined} onClick={() => setIndex(i)} className="grid h-9 w-9 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><span className={`block h-2.5 rounded-full transition-all ${i === active ? 'w-5 bg-white' : 'w-2.5 bg-white/60'}`} /></button>)}</div>
      {!reducedMotion && <button type="button" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Play slideshow' : 'Pause slideshow'} className="grid h-9 w-9 place-items-center rounded-full bg-black/35 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">{paused ? '▶' : 'Ⅱ'}</button>}
    </div>}
  </div>;
}
