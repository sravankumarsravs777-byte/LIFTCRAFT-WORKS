import { BusinessDivision, ServiceCategory } from '@lcw/shared';

export interface ServiceDetail {
  slug: string;
  title: string;
  shortTitle: string;
  division: BusinessDivision;
  divisionLabel: string;
  category: ServiceCategory;
  image: string;
  summary: string;
  heroDescription: string;
  highlights: string[];
  applications: string[];
  technicalScope: Array<{ label: string; value: string }>;
}

export const SERVICE_PAGES: ServiceDetail[] = [
  {
    slug: 'passenger-elevators',
    title: 'Passenger Elevators',
    shortTitle: 'Passenger Elevators',
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    category: ServiceCategory.PASSENGER_ELEVATOR,
    image: '/images/svc-passenger.jpg',
    summary:
      'Modern passenger elevator solutions for residential and commercial buildings.',
    heroDescription:
      'Designed for high daily traffic with microprocessor VVVF drives, precision floor leveling, and safety-certified cabin interiors.',
    highlights: [
      'Machine Room-Less (MRL) and Machine Room (MR) traction options',
      'VVVF energy-saving drive for smooth acceleration and deceleration',
      'Automatic Rescue Device (ARD) for safe leveling during power outages',
      'Infrared multi-beam door curtain safety sensors',
    ],
    applications: [
      'Residential apartment towers',
      'Corporate offices & IT parks',
      'Shopping complexes & hotels',
      'Educational institutions',
    ],
    technicalScope: [
      { label: 'Capacity Range', value: '6 to 26 Passengers (408 kg – 1768 kg)' },
      { label: 'Rated Speed', value: '1.0 m/s to 2.5 m/s' },
      { label: 'Door Options', value: 'Center-opening & Telescopic Auto Doors' },
      { label: 'Compliance', value: 'IS 14665 / EN 81 safety architecture' },
    ],
  },
  {
    slug: 'home-elevators',
    title: 'Home Elevators',
    shortTitle: 'Home Elevators',
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    category: ServiceCategory.HOME_ELEVATOR,
    image: '/images/svc-home.jpg',
    summary:
      'Space-efficient elevator solutions designed for residential properties.',
    heroDescription:
      'Space-conscious home lift solutions with low headroom requirements, minimal civil alterations, and whisper-quiet operation.',
    highlights: [
      'Low pit depth and compact shaft footprint for existing or new homes',
      'Single-phase power compatibility options',
      'Customizable cabin finishes in glass, stainless steel, or wood laminates',
      'Battery backup emergency lowering & cabin intercom',
    ],
    applications: [
      'Independent villas & bungalows',
      'Duplex & penthouse residences',
      'Senior-friendly home retrofits',
    ],
    technicalScope: [
      { label: 'Capacity Range', value: '4 to 6 Passengers (272 kg – 408 kg)' },
      { label: 'Floors Served', value: 'G+1 up to G+4' },
      { label: 'Drive System', value: 'Gearless Traction / Hydraulic' },
      { label: 'Power Supply', value: 'Single Phase or Three Phase' },
    ],
  },
  {
    slug: 'hospital-elevators',
    title: 'Hospital Elevators',
    shortTitle: 'Hospital Elevators',
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    category: ServiceCategory.HOSPITAL_ELEVATOR,
    image: '/images/svc-hospital.jpg',
    summary:
      'Elevator solutions designed for healthcare environments.',
    heroDescription:
      'Engineered with deep stretcher cabins, antimicrobial stainless interiors, and dedicated hospital priority controls for critical care.',
    highlights: [
      'Extra-deep cabin dimensions accommodating stretchers, beds, and staff',
      'Micro-leveling accuracy (+/- 3 mm) for safe wheelchair & trolley entry',
      'Hospital Priority / Emergency Attendant override key switch',
      'Seamless SS 304 hairline finish for rapid sanitization',
    ],
    applications: [
      'Multi-specialty hospitals',
      'Diagnostic & surgical centers',
      'Clinics & rehabilitation facilities',
    ],
    technicalScope: [
      { label: 'Capacity Range', value: '15 to 26 Passengers (1020 kg – 1768 kg)' },
      { label: 'Door Width', value: '1000 mm – 1200 mm wide clear opening' },
      { label: 'Backup Integration', value: 'ARD + Hospital DG auto-homing' },
      { label: 'Operation', value: 'Jerk-free closed-loop VVVF control' },
    ],
  },
  {
    slug: 'goods-elevators',
    title: 'Goods Elevators',
    shortTitle: 'Goods Elevators',
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    category: ServiceCategory.GOODS_ELEVATOR,
    image: '/images/svc-goods.jpg',
    summary:
      'Reliable lifting solutions for commercial and industrial applications.',
    heroDescription:
      'Rugged structural frames, reinforced chequered steel floors, and high-torque drives engineered for continuous heavy load handling.',
    highlights: [
      'Heavy-gauge reinforced cabin & guide-rail assemblies',
      'Bi-parting, collapsible, or heavy-duty shutter door configurations',
      'Load weighing sensor with overload audio-visual warning',
      'Forklift-tolerant sill and floor reinforcement options',
    ],
    applications: [
      'Manufacturing plants & workshops',
      'Warehouses & cold storage units',
      'Retail godowns & commercial kitchens',
    ],
    technicalScope: [
      { label: 'Capacity Range', value: '500 kg up to 5000 kg' },
      { label: 'Rated Speed', value: '0.25 m/s to 0.75 m/s' },
      { label: 'Flooring', value: 'Heavy-duty MS Chequered Plate' },
      { label: 'Protection', value: 'Overload cut-off & phase-failure relay' },
    ],
  },
  {
    slug: 'elevator-installation',
    title: 'Elevator Installation',
    shortTitle: 'Elevator Installation',
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    category: ServiceCategory.ELEVATOR_INSTALLATION,
    image: '/images/hero-elevator.jpg',
    summary:
      'Turnkey elevator erection, shaft alignment, wiring, safety testing, and commissioning led by certified field engineers.',
    heroDescription:
      'End-to-end project execution from site survey and shaft readiness inspection to plumb-line rail erection, controller wiring, and load testing.',
    highlights: [
      'Site shaft inspection, structural layout, and GAD verification',
      'Laser-accurate guide-rail alignment and bracket anchoring',
      'Full electrical harnessing, safety gear calibration, and overspeed testing',
      'Structured site progress tracking and handover documentation',
    ],
    applications: [
      'New commercial & residential construction',
      'Factory & warehouse lift projects',
      'Complete shaft-to-commissioning contracts',
    ],
    technicalScope: [
      { label: 'Execution Model', value: 'Turnkey Mechanical + Electrical' },
      { label: 'QA Checks', value: 'Full multi-point safety & load test checklist' },
      { label: 'Tracking', value: 'Site-level GPS & progress reporting via LCW CRM' },
      { label: 'Handover', value: 'Commissioning certificate & maintenance schedule' },
    ],
  },
  {
    slug: 'elevator-maintenance',
    title: 'Elevator Maintenance',
    shortTitle: 'Elevator Maintenance',
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    category: ServiceCategory.ELEVATOR_MAINTENANCE,
    image: '/images/svc-passenger.jpg',
    summary:
      'Preventive Annual Maintenance Contracts (AMC), safety audits, component modernization, and rapid breakdown support.',
    heroDescription:
      'Proactive scheduled servicing backed by digital maintenance checklists, genuine spares inventory, and accountable technician dispatch.',
    highlights: [
      'Comprehensive & non-comprehensive AMC plans',
      'Digital multi-point preventive maintenance checklists per visit',
      'Controller, drive, door operator, and cabin modernization upgrades',
      'Genuine replacement parts dispatched directly from central inventory',
    ],
    applications: [
      'Residential societies & apartment associations',
      'Hospitals, hotels & commercial towers',
      'Industrial freight lift fleets',
    ],
    technicalScope: [
      { label: 'Contract Types', value: 'Comprehensive / Semi-Comprehensive / On-Call' },
      { label: 'Inspection Cadence', value: 'Monthly / Bi-monthly Preventive Visits' },
      { label: 'Reporting', value: 'Before/After photos & signed site reports' },
      { label: 'Coverage', value: 'Multi-brand traction & hydraulic elevators' },
    ],
  },
  {
    slug: 'cctv-security',
    title: 'CCTV & Security Systems',
    shortTitle: 'CCTV & Security',
    division: BusinessDivision.CCTV_SECURITY,
    divisionLabel: 'CCTV & Security Systems',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    summary:
      'Professional surveillance and security system installations.',
    heroDescription:
      'Reliable end-to-end security engineering covering camera placement design, structured PoE cabling, NVR retention sizing, and remote viewing.',
    highlights: [
      'IP & HD night-vision dome, bullet, PTZ, and elevator-cabin cameras',
      'NVR/DVR recording systems with calculated retention capacity',
      'Biometric attendance, RFID door access, and video door phones',
      'Dedicated surge protection & structured CAT6/fiber cabling',
    ],
    applications: [
      'Apartments, gated communities & lift lobbies',
      'Offices, retail stores & hospitals',
      'Warehouses & manufacturing perimeters',
    ],
    technicalScope: [
      { label: 'Camera Resolution', value: '2MP, 4MP, 5MP, 4K IP Surveillance' },
      { label: 'Connectivity', value: 'Managed PoE Switches & Structured Cabling' },
      { label: 'Access Systems', value: 'Biometric, RFID & Intercom Integration' },
      { label: 'Support', value: 'Installation + Ongoing Health & AMC Audits' },
    ],
  },
  {
    slug: 'electrical-services',
    title: 'Electrical Services',
    shortTitle: 'Electrical Services',
    division: BusinessDivision.ELECTRICAL,
    divisionLabel: 'Electrical Services',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    summary:
      'Reliable electrical installation and maintenance solutions.',
    heroDescription:
      'Licensed, code-compliant electrical contracting built to power elevators, security infrastructure, and complete commercial facilities safely.',
    highlights: [
      'Main LT distribution panels, sub-DBs, and AMF/DG changeover panels',
      'Dedicated 3-phase elevator power risers, isolators, and surge arrestors',
      'Panel maintenance, fault troubleshooting, and Electrical AMC contracts',
      'Chemical & copper plate earthing with earth-resistance verification',
      'Load balancing, wiring upgrades, and electrical safety inspections',
    ],
    applications: [
      'Commercial buildings & retail spaces',
      'Apartment common-area & lift power systems',
      'Industrial sheds & medical facilities',
    ],
    technicalScope: [
      { label: 'Voltage Class', value: 'Single-Phase & 3-Phase LT Distribution' },
      { label: 'Protection', value: 'MCCB, RCCB/ELCB & Surge Protection' },
      { label: 'Earthing', value: 'Dedicated Lift & Equipment Earthing Pits' },
      { label: 'Documentation', value: 'Load schedules & testing checklists' },
    ],
  },
];

export interface PortfolioItem {
  id: string;
  title: string;
  division: string;
  location: string;
  scope: string;
  image: string;
  summary: string;
}

export const PORTFOLIO_ITEMS: PortfolioItem[] = [
  {
    id: 'PRJ-SHOWCASE-01',
    title: 'Multi-Tower Passenger & Stretcher Lift Deployment',
    division: 'Lifts & Elevators',
    location: 'Commercial & Residential Complex',
    scope: '4 × 13-Passenger MRL Elevators + ARD',
    image: '/images/svc-passenger.jpg',
    summary:
      'Turnkey supply, precision rail erection, VVVF commissioning, and ongoing preventive AMC with monthly safety audits.',
  },
  {
    id: 'PRJ-SHOWCASE-02',
    title: 'Medical Facility Stretcher Lift & Dedicated Power Feeder',
    division: 'Lifts & Elevators + Electrical',
    location: 'Multi-Specialty Care Center',
    scope: '2 × 20-Passenger Hospital Elevators + LT Changeover Panel',
    image: '/images/svc-hospital.jpg',
    summary:
      'Deep stretcher-ready SS 304 cabins integrated with emergency DG auto-homing and dedicated copper earthing.',
  },
  {
    id: 'PRJ-SHOWCASE-03',
    title: 'Industrial Warehouse Freight Lift & Perimeter CCTV',
    division: 'Lifts & Elevators + CCTV & Security',
    location: 'Logistics & Distribution Facility',
    scope: '2000 kg Goods Elevator + 32-Channel IP NVR Surveillance',
    image: '/images/svc-goods.jpg',
    summary:
      'Heavy-duty freight elevator installation paired with loading-bay HD surveillance and access control.',
  },
  {
    id: 'PRJ-SHOWCASE-04',
    title: 'Villa Low-Pit Home Elevator & Whole-Home Security',
    division: 'Lifts & Elevators + CCTV & Security + Electrical',
    location: 'Private Residence (G+3)',
    scope: '6-Passenger Glass Home Lift + IP Cameras + Distribution Upgrade',
    image: '/images/svc-home.jpg',
    summary:
      'Integrated single-contractor execution across residential lift, PoE security cameras, and surge-protected distribution.',
  },
];

import { LCW_CONTACT } from './contact-config';

export const COMPANY_CONTACT = LCW_CONTACT;
