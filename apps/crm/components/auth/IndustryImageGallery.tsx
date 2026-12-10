'use client';

import React, { useState } from 'react';
import { Building2, Camera, Zap } from 'lucide-react';

interface IndustryCardItem {
  src: string;
  alt: string;
  label: string;
  fallbackIcon: React.ComponentType<{ className?: string }>;
}

const GALLERY_ITEMS: IndustryCardItem[] = [
  {
    src: '/images/hero-elevator.jpg',
    alt: 'LIFTCRAFT WORKS Passenger Elevator Installation',
    label: 'Elevators',
    fallbackIcon: Building2,
  },
  {
    src: '/images/svc-cctv.jpg',
    alt: 'LIFTCRAFT WORKS CCTV Security Camera Installation',
    label: 'CCTV & Security',
    fallbackIcon: Camera,
  },
  {
    src: '/images/svc-electrical.jpg',
    alt: 'LIFTCRAFT WORKS Electrical Panel & Wiring Installation',
    label: 'Electrical Panels',
    fallbackIcon: Zap,
  },
];

function GalleryTile({ item }: { item: IndustryCardItem }) {
  const [failed, setFailed] = useState(false);
  const FallbackIcon = item.fallbackIcon;

  return (
    <div className="group relative h-32 overflow-hidden rounded-xl border-2 border-white bg-[#102641] shadow-[0_10px_28px_rgba(7,26,50,0.12)] sm:h-36">
      {!failed ? (
        <img
          src={item.src}
          alt={item.alt}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#071A32] to-[#102641] text-white/80">
          <FallbackIcon className="h-7 w-7 text-[#FF8A00]" />
        </div>
      )}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#071A32]/85 via-[#071A32]/35 to-transparent px-3 py-2"
        aria-hidden="true"
      >
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-[#FF8A00]" />
          {item.label}
        </span>
      </div>
    </div>
  );
}

export function IndustryImageGallery() {
  return (
    <div className="relative hidden md:block">
      {/* Subtle orange framing accent inspired by LCW corporate angle */}
      <div
        className="pointer-events-none absolute -bottom-2 -left-2 right-4 top-2 rounded-2xl border-l-4 border-b-4 border-[#FF8A00]/80"
        aria-hidden="true"
      />
      <div className="relative grid grid-cols-3 gap-3 pr-2 pb-1">
        {GALLERY_ITEMS.map((item) => (
          <GalleryTile key={item.label} item={item} />
        ))}
      </div>
    </div>
  );
}
