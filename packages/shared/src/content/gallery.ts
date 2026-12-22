type MediaDivision = 'lifts' | 'cctv' | 'electrical';

export interface GalleryMediaItem {
  id: string;
  division: MediaDivision;
  divisionLabel: string;
  category: string;
  title: string;
  alt: string;
  caption: string;
  src: string;
  isActualProject: boolean;
}

/**
 * Centralized Image Gallery Registry.
 * Illustrative engineering reference visuals (`isActualProject: false`) are kept strictly
 * distinct from actual completed site photographs (`isActualProject: true` in `/public/media/projects/...`).
 */
export const GALLERY_ITEMS: GalleryMediaItem[] = [
  // LIFT SERVICES
  {
    id: 'gal-lift-passenger',
    division: 'lifts',
    divisionLabel: 'Lift Services',
    category: 'Passenger Lift Interiors',
    title: 'Passenger Lift Cabin & Automatic Doors',
    alt: 'Stainless steel passenger elevator interior with center-opening automatic doors',
    caption: 'Illustrative engineering visual: SS finish cabin with microprocessor VVVF leveling.',
    src: '/images/svc-passenger.jpg',
    isActualProject: false,
  },
  {
    id: 'gal-lift-home',
    division: 'lifts',
    divisionLabel: 'Lift Services',
    category: 'Home Elevators',
    title: 'Compact Residential Home Elevator',
    alt: 'Compact residential home lift designed for villas and low-pit shafts',
    caption: 'Illustrative engineering visual: Low-pit residential mobility for duplexes & villas.',
    src: '/images/svc-home.jpg',
    isActualProject: false,
  },
  {
    id: 'gal-lift-hospital',
    division: 'lifts',
    divisionLabel: 'Lift Services',
    category: 'Hospital Lifts',
    title: 'Deep-Cabin Hospital Stretcher Lift',
    alt: 'Wide hospital stretcher elevator cabin in hygienic stainless steel finish',
    caption: 'Illustrative engineering visual: Wide door opening & micro-leveling for healthcare sites.',
    src: '/images/svc-hospital.jpg',
    isActualProject: false,
  },
  {
    id: 'gal-lift-goods',
    division: 'lifts',
    divisionLabel: 'Lift Services',
    category: 'Goods Elevators',
    title: 'Industrial & Warehouse Goods Lift',
    alt: 'Heavy-duty goods freight elevator for warehouse and industrial floors',
    caption: 'Illustrative engineering visual: High-load traction & reinforced goods carriage.',
    src: '/images/svc-goods.jpg',
    isActualProject: false,
  },
  {
    id: 'gal-lift-install',
    division: 'lifts',
    divisionLabel: 'Lift Services',
    category: 'Installation & Maintenance Work',
    title: 'Shaft Erection, Commissioning & AMC',
    alt: 'Elevator shaft alignment, mechanical installation, and preventive maintenance visual',
    caption: 'Illustrative engineering visual: Precision rail alignment, ARD testing, and AMC checks.',
    src: '/images/hero-elevator.jpg',
    isActualProject: false,
  },

  // CCTV SERVICES
  {
    id: 'gal-cctv-dome-ip',
    division: 'cctv',
    divisionLabel: 'CCTV Services',
    category: 'Dome, Bullet & IP Cameras',
    title: 'IP Surveillance, Dome & Bullet Cameras',
    alt: 'Commercial HD IP CCTV surveillance camera installation and monitoring system',
    caption: 'Illustrative engineering visual: Wide dynamic range IP optics for indoor & perimeter zones.',
    src: '/images/svc-cctv.jpg',
    isActualProject: false,
  },
  {
    id: 'gal-cctv-nvr-access',
    division: 'cctv',
    divisionLabel: 'CCTV Services',
    category: 'DVR/NVR, Control Rooms & Access Control',
    title: 'NVR Racks, Control Room & Access Control',
    alt: 'Centralized NVR recording rack, multi-screen surveillance monitor, and access control setup',
    caption: 'Illustrative engineering visual: Structured PoE cabling, NVR storage, and biometric entry.',
    src: '/images/svc-cctv.jpg',
    isActualProject: false,
  },

  // ELECTRICAL SERVICES
  {
    id: 'gal-elec-panels',
    division: 'electrical',
    divisionLabel: 'Electrical Services',
    category: 'Electrical Panels & Distribution Boards',
    title: 'LT Panels, Changeover & Distribution Boards',
    alt: 'Industrial LT electrical distribution panel and changeover switchgear installation',
    caption: 'Illustrative engineering visual: Dedicated 3-phase lift feeders, MCB/MCCB boards & earthing.',
    src: '/images/svc-electrical.jpg',
    isActualProject: false,
  },
  {
    id: 'gal-elec-wiring-maint',
    division: 'electrical',
    divisionLabel: 'Electrical Services',
    category: 'Wiring, Lighting & Maintenance Projects',
    title: 'Structured Wiring, Lighting & Safety Audits',
    alt: 'Commercial electrical wiring conduit installation, lighting setup, and testing equipment',
    caption: 'Illustrative engineering visual: Load balancing, commercial lighting & preventive safety audits.',
    src: '/images/svc-electrical.jpg',
    isActualProject: false,
  },
];
