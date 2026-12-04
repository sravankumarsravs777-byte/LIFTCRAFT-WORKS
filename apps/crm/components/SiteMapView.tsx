'use client';

import React, { useEffect, useRef } from 'react';

export interface GpsPoint {
  _id: string;
  eventType: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  capturedAt: string;
  technicianId?: { technicianCode: string; firstName: string; lastName: string };
}

interface SiteMapViewProps {
  siteName: string;
  registeredAddress: string;
  registeredCoordinates?: { lat: number; lng: number };
  gpsEvents: GpsPoint[];
}

export function SiteMapView({
  siteName,
  registeredAddress,
  registeredCoordinates,
  gpsEvents,
}: SiteMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const validGps = gpsEvents.filter(
    (g) => typeof g.latitude === 'number' && typeof g.longitude === 'number',
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const centerLat =
      registeredCoordinates?.lat ?? validGps[0]?.latitude ?? 17.385;
    const centerLng =
      registeredCoordinates?.lng ?? validGps[0]?.longitude ?? 78.4867;

    let mapInstance: import('leaflet').Map | null = null;
    let cancelled = false;

    import('leaflet').then((L) => {
      if (cancelled || !containerRef.current) return;
      mapInstance = L.map(containerRef.current).setView([centerLat, centerLng], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapInstance);

      const bounds: [number, number][] = [];

      if (registeredCoordinates) {
        bounds.push([registeredCoordinates.lat, registeredCoordinates.lng]);
        L.circleMarker([registeredCoordinates.lat, registeredCoordinates.lng], {
          radius: 10,
          color: '#1A2C43',
          fillColor: '#1A2C43',
          fillOpacity: 0.9,
        })
          .bindPopup(
            `<strong>Registered Site:</strong> ${siteName}<br/>${registeredAddress}`,
          )
          .addTo(mapInstance);
      }

      for (const gps of validGps) {
        const lat = gps.latitude!;
        const lng = gps.longitude!;
        bounds.push([lat, lng]);
        const techName = gps.technicianId
          ? `${gps.technicianId.technicianCode} (${gps.technicianId.firstName} ${gps.technicianId.lastName})`
          : 'Technician';
        L.circleMarker([lat, lng], {
          radius: 7,
          color: '#1E95D0',
          fillColor: '#1E95D0',
          fillOpacity: 0.85,
        })
          .bindPopup(
            `<strong>GPS ${gps.eventType}:</strong> ${techName}<br/>Accuracy: ${gps.accuracyMeters ?? '?'}m<br/>${new Date(gps.capturedAt).toLocaleString()}`,
          )
          .addTo(mapInstance);
      }

      if (bounds.length > 1) {
        mapInstance.fitBounds(bounds, { padding: [30, 30] });
      }
    });

    return () => {
      cancelled = true;
      if (mapInstance) {
        mapInstance.remove();
      }
    };
  }, [
    siteName,
    registeredAddress,
    registeredCoordinates,
    validGps.length,
  ]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-lcw-navy">
          <span className="h-3 w-3 rounded-full bg-lcw-navy" />
          Registered Site Address
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-lcw-blue">
          <span className="h-3 w-3 rounded-full bg-lcw-blue" />
          Technician GPS Check-in / Check-out
        </span>
      </div>
      <div
        ref={containerRef}
        className="h-64 w-full rounded-lg border border-slate-200 bg-lcw-bg"
      />
    </div>
  );
}
