import { BusinessDivision, ServiceCategory } from '@lcw/shared';
import { LCW_CONTACT } from './contact-config';
import { MediaDivision } from './testimonials-data';

export interface ServiceFaq {
  question: string;
  answer: string;
}

export interface ProblemSolution {
  problem: string;
  solution: string;
}

export interface ProcessStage {
  step: string;
  title: string;
  detail: string;
}

export interface ServiceDetail {
  slug: string;
  title: string;
  shortTitle: string;
  division: BusinessDivision;
  divisionGroup: MediaDivision;
  divisionLabel: string;
  category: ServiceCategory;
  image: string;
  imageAlt: string;
  seoTitle: string;
  metaDescription: string;
  keywords: string[];
  summary: string;
  heroDescription: string;
  overview: string;
  problemsAndSolutions: ProblemSolution[];
  highlights: string[];
  applications: string[];
  workProcess: ProcessStage[];
  technicalScope: Array<{ label: string; value: string }>;
  faqs: ServiceFaq[];
  relatedSlugs: string[];
}

type ServiceSeed = Omit<
  ServiceDetail,
  'workProcess' | 'division' | 'divisionLabel'
> & {
  workProcess?: ProcessStage[];
};

const DIVISION_META: Record<
  MediaDivision,
  {
    division: BusinessDivision;
    divisionLabel: string;
    defaultProcess: ProcessStage[];
  }
> = {
  lifts: {
    division: BusinessDivision.LIFTS_ELEVATORS,
    divisionLabel: 'Lifts & Elevators',
    defaultProcess: [
      { step: '01', title: 'Consultation & Requirement Study', detail: 'Assess floor count, daily passenger or cargo traffic, and cabin size goals.' },
      { step: '02', title: 'Site & Shaft Inspection', detail: 'Measure pit depth, headroom, shaft plumbness, and 3-phase power readiness.' },
      { step: '03', title: 'GAD & Engineering Plan', detail: 'Prepare technical layout, drive sizing, door selection, and safety hardware plan.' },
      { step: '04', title: 'Mechanical & Electrical Erection', detail: 'Align guide rails, install traction unit, VVVF controller, and landing doors.' },
      { step: '05', title: 'Load Testing & ARD Verification', detail: 'Test overspeed governor, door interlocks, ARD battery rescue, and ride leveling.' },
      { step: '06', title: 'Handover & AMC Coverage', detail: 'Deliver operating documentation and schedule preventive maintenance visits.' },
    ],
  },
  cctv: {
    division: BusinessDivision.CCTV_SECURITY,
    divisionLabel: 'CCTV & Security Systems',
    defaultProcess: [
      { step: '01', title: 'Security Requirement Audit', detail: 'Identify entry gates, blind spots, lift lobbies, and perimeter monitoring goals.' },
      { step: '02', title: 'Day/Night Line-of-Sight Survey', detail: 'Verify mounting heights, lighting contrast, PoE cable routes, and rack location.' },
      { step: '03', title: 'Camera & Retention Design', detail: 'Select lens focal lengths, IP/HD resolution, and NVR/DVR storage capacity.' },
      { step: '04', title: 'Structured Conduit & Mounting', detail: 'Install armored/CAT6 cabling, weatherproof housings, and PoE switching.' },
      { step: '05', title: 'NVR Configuration & Remote App Setup', detail: 'Configure motion zones, recording retention, and authorized mobile viewing.' },
      { step: '06', title: 'User Handover & AMC Support', detail: 'Train site staff on playback exports and provide ongoing maintenance support.' },
    ],
  },
  electrical: {
    division: BusinessDivision.ELECTRICAL,
    divisionLabel: 'Electrical Services',
    defaultProcess: [
      { step: '01', title: 'Load & Requirement Review', detail: 'Calculate connected load, lift feeder demand, and backup power priorities.' },
      { step: '02', title: 'Site Electrical Inspection', detail: 'Inspect existing DBs, cable sizing, earthing resistance, and fault risks.' },
      { step: '03', title: 'Single-Line & Panel Planning', detail: 'Design breaker coordination, phase balancing, surge protection, and earthing layout.' },
      { step: '04', title: 'Installation & Termination', detail: 'Execute conduit wiring, LT panel dressing, gland termination, and labeling.' },
      { step: '05', title: 'Megger, Earth & Load Testing', detail: 'Verify insulation resistance, earth continuity, ELCB/RCCB trip, and voltage stability.' },
      { step: '06', title: 'Documentation & Preventive Care', detail: 'Deliver circuit schedules and schedule periodic thermal & safety audits.' },
    ],
  },
};

function defineService(seed: ServiceSeed): ServiceDetail {
  const meta = DIVISION_META[seed.divisionGroup];
  return {
    ...seed,
    division: meta.division,
    divisionLabel: meta.divisionLabel,
    workProcess: seed.workProcess || meta.defaultProcess,
  };
}

const LIFT_SERVICES: ServiceDetail[] = [
  defineService({
    slug: 'passenger-elevators',
    title: 'Passenger Elevators',
    shortTitle: 'Passenger Elevators',
    divisionGroup: 'lifts',
    category: ServiceCategory.PASSENGER_ELEVATOR,
    image: '/images/svc-passenger.jpg',
    imageAlt: 'Passenger elevator with stainless steel cabin and automatic doors in Hyderabad',
    seoTitle: 'Passenger Elevators & Lift Installation in Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Engineered MRL and MR passenger elevator installation in Hyderabad & Telangana with VVVF drives, ARD rescue systems, and AMC support by LIFTCRAFT WORKS.',
    keywords: ['passenger lift installation', 'Elevator installation company in Hyderabad', 'passenger elevators Telangana'],
    summary: 'Modern VVVF passenger elevator solutions for residential towers and commercial complexes.',
    heroDescription:
      'Designed for reliable daily traffic across apartments, offices, and commercial buildings in Hyderabad and Telangana with VVVF energy-saving drives and ARD safety.',
    overview:
      'LIFTCRAFT WORKS designs and installs Machine Room-Less (MRL) and Machine Room (MR) passenger elevators tailored to building height, shaft dimensions, and daily occupancy.',
    problemsAndSolutions: [
      { problem: 'Jerky starts, loud motor noise, and uneven floor stops.', solution: 'Closed-loop microprocessor VVVF drives deliver smooth acceleration and +/- 3 mm floor leveling.' },
      { problem: 'Passengers trapped during sudden power cuts or phase loss.', solution: 'Integrated Automatic Rescue Device (ARD) safely travels to the nearest floor and opens doors.' },
      { problem: 'Unreliable third-party service after handover.', solution: 'Direct OEM-grade erection paired with structured LIFTCRAFT WORKS AMC schedules.' },
    ],
    highlights: [
      'MRL gearless and MR geared/gearless traction options',
      'VVVF closed-loop drive for quiet operation and lower power draw',
      'Automatic Rescue Device (ARD) and full-height infrared door curtain',
      'Custom SS 304 hairline, mirror, or glass cabin aesthetics',
    ],
    applications: ['Residential apartment towers', 'Corporate offices & IT parks', 'Commercial & retail complexes', 'Educational campuses'],
    technicalScope: [
      { label: 'Capacity Range', value: '6 to 26 Passengers (408 kg – 1768 kg)' },
      { label: 'Rated Speed', value: '1.0 m/s to 2.5 m/s' },
      { label: 'Door Options', value: 'Center-Opening & Telescopic Auto Doors' },
      { label: 'Safety Standard', value: 'IS 14665 / EN 81 safety architecture' },
    ],
    faqs: [
      { question: 'Should I choose MRL or Machine Room for my apartment?', answer: 'MRL saves rooftop machine-room civil height and suits most residential and mid-rise buildings, while MR suits high-traffic shafts.' },
      { question: 'Does LIFTCRAFT WORKS also handle lift electrical power supply?', answer: 'Yes. Our Electrical division installs dedicated 3-phase lift feeders, isolator switches, and dedicated copper earthing pits.' },
      { question: 'Do you provide AMC after installation in Hyderabad?', answer: 'Yes, every installation transitions smoothly into preventive monthly AMC plans with documented inspection logs.' },
    ],
    relatedSlugs: ['elevator-installation', 'elevator-amc-services', 'electrical-panel-installation'],
  }),
  defineService({
    slug: 'home-elevators',
    title: 'Home Elevators',
    shortTitle: 'Home Elevators',
    divisionGroup: 'lifts',
    category: ServiceCategory.HOME_ELEVATOR,
    image: '/images/svc-home.jpg',
    imageAlt: 'Compact residential home elevator installed in a duplex residence in Hyderabad',
    seoTitle: 'Home Elevators in Hyderabad | Compact Villa Lifts | LIFTCRAFT WORKS',
    metaDescription:
      'Space-saving home elevators in Hyderabad for villas, duplexes, and senior-friendly residences. Low-pit designs, single-phase options, and safety backup by LCW.',
    keywords: ['Home elevators in Hyderabad', 'residential lift installation', 'villa elevator Telangana'],
    summary: 'Compact low-pit and low-headroom elevators engineered for private homes and duplex villas.',
    heroDescription:
      'Bring effortless vertical mobility to independent houses, villas, and duplex residences in Hyderabad with whisper-quiet home lifts requiring minimal civil changes.',
    overview:
      'Our residential elevator systems integrate cleanly into new constructions as well as existing home retrofits with compact structural shafts and single-phase power options.',
    problemsAndSolutions: [
      { problem: 'Existing homes lack deep lift pits or tall rooftop machine rooms.', solution: 'Low-pit and compact MRL gearless or hydraulic drive packages minimize civil modification.' },
      { problem: 'High 3-phase power load not available in smaller residences.', solution: 'Single-phase home lift options with battery-backed emergency lowering.' },
      { problem: 'Concerns over elderly or children using the lift safely.', solution: 'Full infrared door sensors, soft start/stop, emergency alarm, and cabin intercom.' },
    ],
    highlights: [
      'Low pit depth and compact shaft footprint for home retrofits',
      'Single-phase or three-phase power compatibility',
      'Glass, SS 304, or wood-laminate custom cabin finishes',
      'Battery-powered emergency lowering & intercom safety',
    ],
    applications: ['Independent villas & bungalows', 'Duplex & triplex residences', 'Senior-friendly home upgrades'],
    technicalScope: [
      { label: 'Capacity Range', value: '4 to 6 Passengers (272 kg – 408 kg)' },
      { label: 'Travel Height', value: 'G+1 up to G+4 floors' },
      { label: 'Drive System', value: 'Gearless Traction / Hydraulic' },
      { label: 'Power Supply', value: 'Single Phase or Three Phase' },
    ],
    faqs: [
      { question: 'Can a home elevator be added to an already-built house?', answer: 'Yes. After a site inspection, we can build a compact self-supporting structural shaft in an indoor atrium or exterior setback.' },
      { question: 'What happens if power goes off while someone is inside?', answer: 'Built-in battery backup lowers the cabin safely to the nearest landing and opens the door.' },
      { question: 'Can we also add home CCTV and backup electrical wiring together?', answer: 'Yes, our CCTV and Electrical teams coordinate everything in a single site visit.' },
    ],
    relatedSlugs: ['passenger-elevators', 'residential-cctv-solutions', 'residential-electrical-services'],
  }),
  defineService({
    slug: 'hospital-elevators',
    title: 'Hospital Elevators',
    shortTitle: 'Hospital Elevators',
    divisionGroup: 'lifts',
    category: ServiceCategory.HOSPITAL_ELEVATOR,
    image: '/images/svc-hospital.jpg',
    imageAlt: 'Wide stretcher hospital elevator cabin in stainless steel finish',
    seoTitle: 'Hospital Elevator Solutions & Stretcher Lifts | LIFTCRAFT WORKS',
    metaDescription:
      'Deep-cabin stretcher hospital elevator solutions in Hyderabad & Telangana with precision floor leveling, SS 304 hygienic interiors, and emergency priority control.',
    keywords: ['Hospital elevator solutions', 'stretcher lift Hyderabad', 'clinic elevator installation'],
    summary: 'Deep stretcher-ready hospital elevators with smooth leveling and hygienic SS 304 interiors.',
    heroDescription:
      'Purpose-built healthcare elevators accommodating stretchers, ICU beds, medical equipment, and attending staff with jerk-free leveling across Hyderabad & Telangana clinics and hospitals.',
    overview:
      'Healthcare environments demand zero-trip thresholds, wide door openings, rapid sanitization surfaces, and emergency attendant controls.',
    problemsAndSolutions: [
      { problem: 'Narrow doors and uneven stops jolt stretchers and wheelchairs.', solution: '1000–1200 mm clear openings with closed-loop +/- 3 mm micro-leveling.' },
      { problem: 'Emergency patients wait behind routine visitor traffic.', solution: 'Hospital Priority / Attendant key switch recalls the cabin immediately.' },
      { problem: 'Power transition delays between utility and hospital DG.', solution: 'ARD + automatic DG homing logic plus dedicated power changeover coordination.' },
    ],
    highlights: [
      'Deep stretcher-compliant cabin dimensions',
      'Hygienic seamless SS 304 hairline interior finishes',
      'Emergency Attendant / Code Blue priority bypass control',
      'Micro-leveling precision for trolley and wheelchair safety',
    ],
    applications: ['Multi-specialty hospitals', 'Nursing homes & clinics', 'Diagnostic & surgical centers'],
    technicalScope: [
      { label: 'Capacity Range', value: '15 to 26 Passengers (1020 kg – 1768 kg)' },
      { label: 'Clear Door Width', value: '1000 mm – 1200 mm' },
      { label: 'Backup Integration', value: 'ARD + Hospital DG Auto-Homing' },
      { label: 'Cabin Finish', value: 'SS 304 Hygienic Hairline' },
    ],
    faqs: [
      { question: 'What shaft size is needed for a hospital stretcher lift?', answer: 'Requirements depend on bed size and 15/20/26 passenger capacity; we share exact GAD shaft drawings during consultation.' },
      { question: 'Do you support priority AMC for hospitals?', answer: 'Yes, our AMC plans include structured preventive checks and emergency breakdown response.' },
    ],
    relatedSlugs: ['elevator-amc-services', 'power-distribution-solutions', 'commercial-cctv-solutions'],
  }),
  defineService({
    slug: 'goods-elevators',
    title: 'Goods Elevators',
    shortTitle: 'Goods Elevators',
    divisionGroup: 'lifts',
    category: ServiceCategory.GOODS_ELEVATOR,
    image: '/images/svc-goods.jpg',
    imageAlt: 'Heavy-duty industrial goods freight elevator for warehouse operations',
    seoTitle: 'Goods & Freight Elevators in Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Heavy-duty industrial and commercial goods elevators in Hyderabad & Telangana for warehouses, factories, and retail stock handling by LIFTCRAFT WORKS.',
    keywords: ['goods elevator Hyderabad', 'freight lift Telangana', 'industrial cargo elevator'],
    summary: 'Heavy-duty freight elevators built for pallets, trolleys, warehouses, and industrial loading.',
    heroDescription:
      'Engineered to move heavy raw materials, pallets, and commercial stock reliably between floors across Hyderabad warehouses, workshops, and retail buildings.',
    overview:
      'Reinforced MS/SS cargo cabins, anti-slip checkered flooring, heavy-duty guide rails, and high-torque drives built for demanding load cycles.',
    problemsAndSolutions: [
      { problem: 'Pallet jacks and forklifts damage lightweight passenger doors.', solution: 'Heavy-duty collapsible or industrial bi-parting doors with reinforced sills.' },
      { problem: 'Overloading risks motor burnout or cable strain.', solution: 'Calibrated overload weight sensors with audible indicator and safety interlock.' },
    ],
    highlights: [
      'Load capacities from 500 kg up to 5000 kg',
      'Anti-slip checkered plate cabin floor & bumper guards',
      'Interlocked industrial collapsible or motorized shutters',
      'Overload protection & phase-failure relay safeguarding',
    ],
    applications: ['Warehouses & logistics hubs', 'Manufacturing plants', 'Supermarkets & commercial kitchens'],
    technicalScope: [
      { label: 'Load Capacity', value: '500 kg to 5000 kg' },
      { label: 'Rated Speed', value: '0.25 m/s to 0.75 m/s' },
      { label: 'Door Style', value: 'Heavy-Duty Collapsible / Bi-Parting' },
      { label: 'Safety Gear', value: 'Overload Cut-off & Slack Rope Switch' },
    ],
    faqs: [
      { question: 'Can goods elevators be configured for forklift loading?', answer: 'Yes, sill reinforcement and heavy guide brackets are engineered according to pallet/trolley axle loads.' },
      { question: 'Can LCW supply 3-phase industrial panels for the goods lift?', answer: 'Yes, our Electrical division handles LT panels, cabling, and earthing together.' },
    ],
    relatedSlugs: ['industrial-electrical-services', 'commercial-cctv-solutions', 'elevator-installation'],
  }),
  defineService({
    slug: 'elevator-installation',
    title: 'Elevator Installation',
    shortTitle: 'Elevator Installation',
    divisionGroup: 'lifts',
    category: ServiceCategory.ELEVATOR_INSTALLATION,
    image: '/images/hero-elevator.jpg',
    imageAlt: 'Turnkey elevator shaft erection and installation engineering by LIFTCRAFT WORKS',
    seoTitle: 'Elevator Installation Company in Hyderabad | Turnkey Lift Erection | LCW',
    metaDescription:
      'Trusted elevator installation company in Hyderabad & Telangana. Turnkey shaft inspection, GAD planning, rail erection, VVVF commissioning, and testing.',
    keywords: ['Elevator installation company in Hyderabad', 'lift erection Telangana', 'turnkey elevator installation'],
    summary: 'End-to-end shaft inspection, mechanical erection, wiring, and safety-tested commissioning.',
    heroDescription:
      'Turnkey new elevator installation across Hyderabad and Telangana executed by KYC-verified erectors, electrical engineers, and commissioning specialists.',
    overview:
      'Every installation is planned against General Arrangement Drawings (GAD), plumbness checks, integrated 3-phase power feeders, and structured final load tests.',
    problemsAndSolutions: [
      { problem: 'Builders face clashes between civil shaft work, electrical contractors, and lift vendors.', solution: 'LCW coordinates civil specs, electrical risers, and lift erection under one schedule.' },
      { problem: 'Rushed installations cause vibration and premature rail wear.', solution: 'Laser/plumb rail alignment and multi-stage commissioning sign-offs.' },
    ],
    highlights: [
      'Pre-installation shaft & pit audit with GAD coordination',
      'Precision guide-rail erection & counter-weight balancing',
      'Integrated 3-phase main feeder & earthing coordination',
      'Full ARD, overspeed governor, and safety interlock testing',
    ],
    applications: ['New residential apartments', 'Commercial office developments', 'Hospitals & institutional projects'],
    technicalScope: [
      { label: 'Configurations', value: 'Passenger, Home, Hospital & Goods Lifts' },
      { label: 'Shaft Inspection', value: 'Plumb, Pit, Headroom & Sill Check' },
      { label: 'Drive Systems', value: 'MRL Gearless, MR Geared & Hydraulic' },
      { label: 'Documentation', value: 'Commissioning & Handover Checklist' },
    ],
    faqs: [
      { question: 'When should we invite LCW for shaft inspection?', answer: 'Ideally before finishing shaft plastering and machine-room/power conduit layout so tolerances stay accurate.' },
    ],
    relatedSlugs: ['passenger-elevators', 'electrical-panel-installation', 'elevator-safety-inspection'],
  }),
  defineService({
    slug: 'elevator-maintenance',
    title: 'Elevator Maintenance',
    shortTitle: 'Elevator Maintenance',
    divisionGroup: 'lifts',
    category: ServiceCategory.ELEVATOR_MAINTENANCE,
    image: '/images/svc-passenger.jpg',
    imageAlt: 'Preventive elevator maintenance and technician safety check in Telangana',
    seoTitle: 'Elevator Maintenance Services in Telangana & Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Reliable elevator maintenance services in Telangana & Hyderabad. Scheduled lubrication, door sensor checks, ARD battery tests, and CRM-tracked service reports.',
    keywords: ['Elevator maintenance services in Telangana', 'lift maintenance services Hyderabad', 'elevator servicing'],
    summary: 'Structured preventive and corrective elevator maintenance backed by tracked service reports.',
    heroDescription:
      'Keep passenger, home, hospital, and goods elevators safe and smooth with systematic preventive servicing and transparent digital reports across Telangana.',
    overview:
      'Routine maintenance prevents costly drive failures and door lock breakdowns by catching component wear early through disciplined inspection checklists.',
    problemsAndSolutions: [
      { problem: 'Frequent door faults, noisy rollers, and unannounced service skips.', solution: 'GPS-checked technician visits with signed digital service reports after each inspection.' },
      { problem: 'Dead ARD batteries discovered only during a real power outage.', solution: 'Dedicated battery load & changeover verification during every scheduled visit.' },
    ],
    highlights: [
      'Guide rail cleaning, shoe lubrication & wire rope inspection',
      'Door operator belt, skate & sensor alignment checks',
      'Brake gap, ARD battery & overload switch verification',
      'Digital service report generation for building committees',
    ],
    applications: ['Residential housing societies', 'Commercial & IT buildings', 'Hospitals & hotels'],
    technicalScope: [
      { label: 'Visit Tracking', value: 'GPS Check-in & Digital Service Report' },
      { label: 'Scope', value: 'Mechanical, Door, Drive & Safety Checks' },
      { label: 'Spares Support', value: 'Tracked spare request & dispatch flow' },
    ],
    faqs: [
      { question: 'Can LCW maintain an elevator originally installed by another brand?', answer: 'Yes, after a baseline elevator safety inspection, we service most standard VVVF/traction passenger and goods lifts.' },
    ],
    relatedSlugs: ['elevator-amc-services', 'elevator-repair-services', 'elevator-safety-inspection'],
  }),
  defineService({
    slug: 'elevator-amc-services',
    title: 'Elevator AMC Services',
    shortTitle: 'Elevator AMC Services',
    divisionGroup: 'lifts',
    category: ServiceCategory.ELEVATOR_MAINTENANCE,
    image: '/images/svc-passenger.jpg',
    imageAlt: 'Annual maintenance contract AMC lift servicing for apartments and commercial towers',
    seoTitle: 'Elevator AMC Services in Hyderabad & Telangana | LIFTCRAFT WORKS',
    metaDescription:
      'Structured Annual Maintenance Contracts (AMC) for passenger, home, hospital & goods elevators in Hyderabad & Telangana. Preventive visits, safety audits & breakdown support.',
    keywords: ['Elevator AMC services', 'Elevator AMC services Telangana', 'lift AMC Hyderabad'],
    summary: 'Comprehensive and non-comprehensive Annual Maintenance Contracts for continuous uptime.',
    heroDescription:
      'Protect resident and visitor safety with predictable Annual Maintenance Contracts (AMC) featuring scheduled inspections, genuine spares tracking, and priority breakdown attendance.',
    overview:
      'Our AMC management tracks visit calendars, renewal reminders, spare consumption, and site reports digitally so apartment associations and facility teams always stay informed.',
    problemsAndSolutions: [
      { problem: 'Unexpected repair bills and unclear AMC coverage terms.', solution: 'Clear written AMC agreements defining comprehensive vs non-comprehensive spares coverage.' },
      { problem: 'Missed monthly visits by unverified mechanics.', solution: 'CRM-scheduled visits assigned to KYC-verified LCW technicians.' },
    ],
    highlights: [
      'Scheduled preventive visits tailored to building traffic',
      'Comprehensive & non-comprehensive AMC tiers',
      'Digital AMC agreements, renewal alerts & visit reports',
      'Priority breakdown support for active AMC buildings',
    ],
    applications: ['Apartment associations (RWAs)', 'Corporate facilities', 'Hospitals & malls'],
    technicalScope: [
      { label: 'Frequencies', value: 'Monthly / Bi-Monthly / Custom Scheduled' },
      { label: 'Contract Types', value: 'Comprehensive & Non-Comprehensive' },
      { label: 'Audit Trail', value: 'Signed AMC Contract + Service Reports' },
    ],
    faqs: [
      { question: 'What is the difference between Comprehensive and Non-Comprehensive AMC?', answer: 'Non-Comprehensive covers scheduled labor & preventive checks (spares billed on approval), while Comprehensive includes covered replacement wear parts as specified in the agreement.' },
    ],
    relatedSlugs: ['elevator-maintenance', 'elevator-safety-inspection', 'amc-services'],
  }),
  defineService({
    slug: 'elevator-modernization',
    title: 'Elevator Modernization',
    shortTitle: 'Elevator Modernization',
    divisionGroup: 'lifts',
    category: ServiceCategory.ELEVATOR_MAINTENANCE,
    image: '/images/svc-home.jpg',
    imageAlt: 'Upgraded modern elevator cabin, controller, and automatic doors',
    seoTitle: 'Elevator Modernization & Lift Upgrade Services | LIFTCRAFT WORKS',
    metaDescription:
      'Modernize aging elevators in Hyderabad with VVVF controllers, automatic doors, ARD rescue units, and SS 304 cabin interiors without full shaft reconstruction.',
    keywords: ['elevator modernization Hyderabad', 'lift upgrade Telangana', 'old lift controller upgrade'],
    summary: 'Upgrade aging relays, motors, doors, and cabin interiors without replacing good guide rails.',
    heroDescription:
      'Extend the safe operating life of older building elevators in Hyderabad by upgrading obsolete relay panels to modern microprocessor VVVF controllers, ARD, and fresh cabins.',
    overview:
      'Complete modernization replaces unreliable legacy electrical and door components while preserving structurally sound rails and counterweights to minimize downtime.',
    problemsAndSolutions: [
      { problem: 'Frequent breakdowns and obsolete spare parts on 15+ year old lifts.', solution: 'Microprocessor VVVF controller & closed-loop drive retrofit.' },
      { problem: 'Manual swing doors causing safety hazards or stuck landings.', solution: 'Automatic door operator + infrared light curtain upgrade.' },
    ],
    highlights: [
      'VVVF energy-efficient controller & drive retrofit',
      'ARD emergency rescue & overload device addition',
      'SS 304 cabin panelling, LED lighting & COP/LOP display upgrade',
      'Phased shutdown planning to reduce tenant inconvenience',
    ],
    applications: ['Older apartment complexes', 'Legacy commercial buildings', 'Renovated hotels & clinics'],
    technicalScope: [
      { label: 'Upgrade Scope', value: 'Partial (Controller/Cabin) or Full Modernization' },
      { label: 'Energy Impact', value: 'VVVF smooth variable-frequency drive' },
      { label: 'Safety Add-ons', value: 'ARD, Door Curtain & Intercom' },
    ],
    faqs: [
      { question: 'How long does elevator modernization take?', answer: 'Controller-only upgrades take a few days, while full door + cabin modernization typically takes 1–3 weeks depending on floors.' },
    ],
    relatedSlugs: ['elevator-safety-inspection', 'elevator-amc-services', 'passenger-elevators'],
  }),
  defineService({
    slug: 'elevator-repair-services',
    title: 'Elevator Repair Services',
    shortTitle: 'Elevator Repair Services',
    divisionGroup: 'lifts',
    category: ServiceCategory.ELEVATOR_MAINTENANCE,
    image: '/images/hero-elevator.jpg',
    imageAlt: 'Elevator fault diagnosis, VVVF repair, and door restoration work',
    seoTitle: 'Elevator Repair & Breakdown Restoration Services | LIFTCRAFT WORKS',
    metaDescription:
      'Fast, accurate elevator repair services in Hyderabad & Telangana for VVVF drive faults, door motor failures, ARD battery issues, and wire rope replacements.',
    keywords: ['elevator repair Hyderabad', 'lift breakdown service Telangana', 'lift door repair'],
    summary: 'Root-cause diagnostics and component repairs for stopped or malfunctioning elevators.',
    heroDescription:
      'Diagnose and resolve intermittent trips, door lock errors, drive faults, and ARD failures cleanly across Hyderabad & Telangana.',
    overview:
      'Instead of temporary bypasses that compromise safety, LCW technicians trace root electrical and mechanical faults and restore OEM safety circuits.',
    problemsAndSolutions: [
      { problem: 'Safety switches bypassed just to keep the lift moving.', solution: 'Strict restoration of genuine door interlocks, limit switches, and safety circuits.' },
      { problem: 'Recurring door jam faults on busy floors.', solution: 'Track cleaning, hanger roller replacement, and door drive calibration.' },
    ],
    highlights: [
      'VVVF inverter & PCB fault diagnostics',
      'Door operator, belt, roller & lock contact repairs',
      'Wire rope, traction sheave & brake shoe replacement',
      'No unsafe bypassing of safety circuits',
    ],
    applications: ['Stopped residential lifts', 'Commercial building fault restoration', 'Hospital & warehouse cargo lift repair'],
    technicalScope: [
      { label: 'Diagnostics', value: 'Drive, Safety Chain, Brake & Door Checks' },
      { label: 'Verification', value: 'Post-repair test run & digital report' },
    ],
    faqs: [
      { question: 'Do you repair lifts if we do not yet have an AMC with LCW?', answer: 'Yes. We conduct an inspection, submit a transparent repair estimate, and execute upon approval.' },
    ],
    relatedSlugs: ['elevator-safety-inspection', 'elevator-maintenance', 'elevator-amc-services'],
  }),
  defineService({
    slug: 'elevator-safety-inspection',
    title: 'Elevator Safety Inspection',
    shortTitle: 'Elevator Safety Inspection',
    divisionGroup: 'lifts',
    category: ServiceCategory.ELEVATOR_MAINTENANCE,
    image: '/images/svc-hospital.jpg',
    imageAlt: 'Comprehensive elevator mechanical, ARD, and electrical safety audit',
    seoTitle: 'Elevator Safety Inspection & Technical Audit | LIFTCRAFT WORKS',
    metaDescription:
      'Detailed elevator safety inspection in Hyderabad & Telangana checking brakes, overspeed governors, ARD rescue, door interlocks, earthing, and wire ropes.',
    keywords: ['elevator safety inspection Hyderabad', 'lift safety audit Telangana', 'ARD safety check'],
    summary: 'Comprehensive mechanical, electrical, and safety-circuit audit with corrective action report.',
    heroDescription:
      'Independent technical inspection for new handovers, RWA vendor transitions, and aging lifts in Hyderabad to verify braking, ARD, ropes, and electrical safety.',
    overview:
      'Receive a structured checklist evaluating safety-critical systems before renewing an AMC or taking over a building from a builder.',
    problemsAndSolutions: [
      { problem: 'RWAs unsure whether an existing elevator is genuinely safe.', solution: 'Point-by-point inspection of governor, pit switches, door locks, and earthing.' },
    ],
    highlights: [
      'Overspeed governor, safety gear & buffer inspection',
      'Hoist rope wear, sheave groove & brake lining check',
      'ARD emergency rescue load & battery verification',
      'Dedicated 3-phase supply, ELCB & earth pit measurement',
    ],
    applications: ['Builder-to-RWA society handovers', 'Pre-AMC baseline audits', 'Annual safety compliance reviews'],
    technicalScope: [
      { label: 'Deliverable', value: 'Detailed Mechanical & Electrical Audit Report' },
      { label: 'Coverage', value: 'Pit, Shaft, Cabin, Top-of-Car & Machine Room' },
    ],
    faqs: [
      { question: 'Why perform a safety inspection before signing an AMC?', answer: 'It uncovers pre-existing wear, bypassed safety locks, or electrical earth faults so maintenance budgets stay accurate.' },
    ],
    relatedSlugs: ['elevator-amc-services', 'electrical-safety-inspection', 'elevator-modernization'],
  }),
];

const CCTV_SERVICES: ServiceDetail[] = [
  defineService({
    slug: 'cctv-security',
    title: 'CCTV & Security Systems',
    shortTitle: 'CCTV & Security',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Commercial and residential CCTV surveillance and security control setup',
    seoTitle: 'CCTV Installation in Hyderabad & Security Systems | LIFTCRAFT WORKS',
    metaDescription:
      'Professional CCTV installation in Hyderabad & Telangana: IP cameras, HD CCTV, DVR/NVR racks, biometric attendance, and access control by LIFTCRAFT WORKS.',
    keywords: ['CCTV installation in Hyderabad', 'CCTV camera installation Telangana', 'Commercial security systems'],
    summary: 'Complete electronic surveillance, NVR recording, access control, and cabin CCTV solutions.',
    heroDescription:
      'Integrated CCTV surveillance, biometric attendance, and access control engineered for apartments, offices, warehouses, and lift cabins across Hyderabad & Telangana.',
    overview:
      'LCW designs reliable surveillance architectures using shielded CAT6/coaxial cabling, clean rack termination, and properly sized NVR/DVR storage.',
    problemsAndSolutions: [
      { problem: 'Blind spots, blurred night footage, and messy hanging wires.', solution: 'Conduit-protected PoE/coaxial cabling and WDR/IR optics positioned after a line-of-sight audit.' },
      { problem: 'Lift cabin traveling cables snapping CCTV feeds.', solution: 'Specialized flexible elevator traveling-cable camera links for continuous cabin recording.' },
    ],
    highlights: [
      'IP, HD, Dome, Bullet & Wireless camera deployments',
      'DVR / NVR storage racks & UPS power backup',
      'Biometric attendance & RFID access control',
      'Remote mobile & desktop control-room monitoring',
    ],
    applications: ['Apartments & gated villas', 'Offices, retail & hospitals', 'Warehouses & elevator cabins'],
    technicalScope: [
      { label: 'Camera Options', value: '2MP – 8MP IP & HD Analog' },
      { label: 'Storage', value: 'Surveillance-grade NVR / DVR RAID/HDD' },
      { label: 'Power Protection', value: 'PoE Switch + UPS Backup' },
    ],
    faqs: [
      { question: 'Can you integrate elevator cabin CCTV with building NVR?', answer: 'Yes, we link cabin cameras cleanly to the ground/security-room NVR.' },
    ],
    relatedSlugs: ['cctv-camera-installation', 'ip-camera-systems', 'access-control-systems'],
  }),
  defineService({
    slug: 'cctv-camera-installation',
    title: 'CCTV Camera Installation',
    shortTitle: 'CCTV Camera Installation',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Technicians installing CCTV dome and bullet cameras in Hyderabad',
    seoTitle: 'CCTV Camera Installation in Hyderabad & Telangana | LIFTCRAFT WORKS',
    metaDescription:
      'End-to-end CCTV camera installation in Hyderabad & Telangana with neat PVC/metal conduit cabling, NVR setup, night vision, and mobile viewing.',
    keywords: ['CCTV installation in Hyderabad', 'CCTV camera installation Telangana', 'security camera setup'],
    summary: 'Clean site-surveyed CCTV camera installation with weatherproof cabling and mobile setup.',
    heroDescription:
      'Precision mounting, concealed conduit cabling, NVR configuration, and mobile app access across Hyderabad homes, apartments, shops, and offices.',
    overview:
      'We handle every step from camera angle planning and PVC/GI conduit laying to HDD retention configuration and staff handover.',
    problemsAndSolutions: [
      { problem: 'Rain damage and connector corrosion on outdoor cameras.', solution: 'IP66/IP67 weatherproof housings with sealed PVC junction boxes.' },
    ],
    highlights: [
      'Blind-spot site survey before camera placement',
      'Neat concealed conduit & weatherproof outdoor glands',
      'Mobile app & security desk monitor configuration',
    ],
    applications: ['Independent houses & flats', 'Showrooms & offices', 'Parking lots & gates'],
    technicalScope: [
      { label: 'Protection Rating', value: 'Indoor Dome / IP66-IP67 Outdoor Bullet' },
      { label: 'Cabling', value: 'CAT6 Pure Copper / 3+1 Coaxial in Conduit' },
    ],
    faqs: [
      { question: 'How many days of recording can be stored?', answer: 'Retention (7, 15, 30, or 60+ days) is sized based on camera count, resolution, and hard disk capacity.' },
    ],
    relatedSlugs: ['ip-camera-systems', 'dvr-nvr-systems', 'commercial-cctv-solutions'],
  }),
  defineService({
    slug: 'ip-camera-systems',
    title: 'IP Camera Systems',
    shortTitle: 'IP Camera Systems',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'High-definition PoE IP network camera system for commercial buildings',
    seoTitle: 'IP Camera Systems & PoE Surveillance | Hyderabad | LCW',
    metaDescription:
      'High-resolution PoE IP camera systems in Hyderabad for crisp plate/face detail, scalable VLAN networking, and smart motion alerts by LIFTCRAFT WORKS.',
    keywords: ['IP camera systems Hyderabad', 'PoE CCTV Telangana', 'network security cameras'],
    summary: 'Scalable PoE network cameras delivering sharp digital detail and flexible expansion.',
    heroDescription:
      'Digital PoE IP camera networks engineered for superior image clarity, single-cable power/data, and scalable multi-floor building coverage.',
    overview:
      'IP cameras capture high-definition H.265+ streams with Wide Dynamic Range (WDR) for harsh entry sunlight and long-distance network transmission.',
    problemsAndSolutions: [
      { problem: 'Silhouetted faces at brightly lit building entrances.', solution: 'True WDR IP cameras balance bright outdoors with shaded lobbies.' },
    ],
    highlights: [
      'Single-cable PoE power & gigabit data uplinks',
      'H.265+ compression saving NVR hard-drive space',
      'Smart intrusion line-crossing & motion alerts',
    ],
    applications: ['Corporate offices & tech parks', 'Multi-tower apartment lobbies', 'Hospital corridors & pharmacies'],
    technicalScope: [
      { label: 'Resolution', value: '2MP / 4MP / 5MP / 8MP Network IP' },
      { label: 'Transport', value: 'PoE Switches + CAT6 / Fiber Uplinks' },
    ],
    faqs: [
      { question: 'Why pick IP over traditional analog HD?', answer: 'IP offers cleaner scalability across floors, sharper zoom detail, and single-cable PoE power management.' },
    ],
    relatedSlugs: ['dvr-nvr-systems', 'video-surveillance-solutions', 'commercial-cctv-solutions'],
  }),
  defineService({
    slug: 'hd-cctv-cameras',
    title: 'HD CCTV Cameras',
    shortTitle: 'HD CCTV Cameras',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Cost-effective HD coaxial CCTV camera setup for retail and homes',
    seoTitle: 'HD CCTV Cameras & Analog HD Upgrades | Hyderabad | LCW',
    metaDescription:
      'Reliable HD analog (TVI/CVI/AHD) CCTV camera installation and coaxial DVR upgrades for shops, clinics, and homes in Hyderabad & Telangana.',
    keywords: ['HD CCTV cameras Hyderabad', 'coaxial CCTV upgrade', '1080p CCTV setup'],
    summary: 'Cost-effective HD CCTV solutions upgrading existing coaxial wiring to sharp 1080p/5MP video.',
    heroDescription:
      'Upgrade older blurry analog systems or install budget-friendly 2MP–5MP HD cameras across shops, clinics, and residences without re-wiring usable coaxial runs.',
    overview:
      'HD CCTV delivers dependable zero-latency monitoring over 3+1 coaxial cable paired with hybrid XVR/DVR recorders.',
    problemsAndSolutions: [
      { problem: 'Existing coaxial cables in good condition but old analog cameras are blurry.', solution: 'Drop-in HD camera + hybrid DVR upgrade reusing intact cabling.' },
    ],
    highlights: [
      '2MP Full HD to 5MP clarity over 3+1 coaxial cable',
      'Color night vision & IR options for low-light storefronts',
      'Cost-efficient multi-camera bundles with SMPS power box',
    ],
    applications: ['Retail stores & pharmacies', 'Clinics & small offices', 'Independent houses'],
    technicalScope: [
      { label: 'Standards', value: 'HD-TVI / HD-CVI / AHD' },
      { label: 'Power', value: 'Regulated Multi-Channel SMPS + UPS' },
    ],
    faqs: [
      { question: 'Can HD cameras be viewed on a smartphone?', answer: 'Yes, all hybrid DVRs support secure mobile app live view and recorded playback.' },
    ],
    relatedSlugs: ['dvr-nvr-systems', 'residential-cctv-solutions', 'cctv-camera-installation'],
  }),
  defineService({
    slug: 'dvr-nvr-systems',
    title: 'DVR & NVR Systems',
    shortTitle: 'DVR & NVR Systems',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Structured NVR and DVR recording rack with surveillance hard drives',
    seoTitle: 'DVR & NVR Video Recording Systems | Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Professional DVR & NVR installation, lockable wall racks, surveillance-grade storage sizing, and UPS backup in Hyderabad & Telangana by LCW.',
    keywords: ['DVR NVR systems Hyderabad', 'CCTV recorder setup', 'surveillance storage Telangana'],
    summary: 'Centralized DVR/NVR recording racks with surveillance HDDs and UPS protection.',
    heroDescription:
      'Engineered recording infrastructure with lockable equipment racks, 24/7-rated surveillance hard drives, and clean patch termination in Hyderabad & Telangana.',
    overview:
      'A camera system is only as reliable as its recorder. We protect NVRs/DVRs inside ventilated lockable cabinets backed by surge protection and UPS power.',
    problemsAndSolutions: [
      { problem: 'Missing footage caused by desktop hard-drive failures or power cuts.', solution: 'Dedicated surveillance-rated HDDs plus dedicated UPS runtime sizing.' },
    ],
    highlights: [
      '4, 8, 16, 32 & 64-channel DVR/NVR configurations',
      'Surveillance-rated 24/7 HDDs & multi-bay storage',
      'Lockable metal wall racks with clean patch management',
    ],
    applications: ['Apartment security cabins', 'Office server rooms', 'Warehouse control desks'],
    technicalScope: [
      { label: 'Channels', value: '4CH to 64CH+ Recorders' },
      { label: 'Compression', value: 'H.265 / H.265+ Efficient Storage' },
    ],
    faqs: [
      { question: 'What happens if someone unplugs the recorder?', answer: 'We mount recorders inside key-locked metal wall racks with concealed power wiring and UPS backup.' },
    ],
    relatedSlugs: ['ip-camera-systems', 'video-surveillance-solutions', 'electrical-panel-installation'],
  }),
  defineService({
    slug: 'wireless-cctv-cameras',
    title: 'Wireless CCTV Cameras',
    shortTitle: 'Wireless CCTV Cameras',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Wi-Fi and point-to-point wireless CCTV camera installation',
    seoTitle: 'Wireless CCTV Cameras & Wi-Fi Security Setup | Hyderabad | LCW',
    metaDescription:
      'Clean wireless Wi-Fi CCTV cameras and outdoor point-to-point wireless links for finished interiors and wide yards in Hyderabad & Telangana.',
    keywords: ['wireless CCTV cameras Hyderabad', 'Wi-Fi camera installation', 'no-wire CCTV'],
    summary: 'Wi-Fi and point-to-point wireless links where trenching or visible cabling is impractical.',
    heroDescription:
      'Deploy tidy Wi-Fi indoor cameras or outdoor point-to-point wireless bridges for finished interiors, temporary sites, and distant security gates.',
    overview:
      'When wall drilling must stay minimal or two buildings are separated by driveways, wireless IP links connect cameras reliably back to the main NVR.',
    problemsAndSolutions: [
      { problem: 'Finished marble/wooden interiors cannot be chased for long cables.', solution: 'Compact Wi-Fi cameras with clean local power points & NVR/SD recording.' },
    ],
    highlights: [
      'Two-way audio & pan-tilt Wi-Fi indoor options',
      'Outdoor point-to-point wireless bridges across yards/gates',
      'Signal-strength verification prior to mounting',
    ],
    applications: ['Finished home interiors', 'Boutiques & reception counters', 'Detached gatehouses & yards'],
    technicalScope: [
      { label: 'Connectivity', value: 'Dual-Band Wi-Fi / 5 GHz PtP Bridge' },
      { label: 'Storage', value: 'MicroSD + Optional Central NVR' },
    ],
    faqs: [
      { question: 'Are wireless cameras completely wire-free?', answer: 'Data travels wirelessly over Wi-Fi, though continuous-duty cameras still require a nearby power adapter or solar/battery kit.' },
    ],
    relatedSlugs: ['residential-cctv-solutions', 'cctv-camera-installation', 'ip-camera-systems'],
  }),
  defineService({
    slug: 'commercial-cctv-solutions',
    title: 'Commercial CCTV Solutions',
    shortTitle: 'Commercial CCTV Solutions',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Multi-zone commercial CCTV security control room and perimeter cameras',
    seoTitle: 'Commercial Security Systems & CCTV in Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Scalable commercial security systems and multi-zone CCTV in Hyderabad & Telangana for offices, warehouses, hospitals, and showrooms by LIFTCRAFT WORKS.',
    keywords: ['Commercial security systems', 'commercial CCTV Hyderabad', 'office warehouse surveillance'],
    summary: 'Multi-zone commercial surveillance, ANPR/gate coverage, and control-room displays.',
    heroDescription:
      'Protect offices, warehouses, retail showrooms, and commercial towers in Hyderabad with engineered multi-zone IP CCTV, control-room walls, and access logs.',
    overview:
      'Commercial deployments cover loading docks, billing counters, basement parking, stairwells, and elevator lobbies under unified centralized recording.',
    problemsAndSolutions: [
      { problem: 'Multi-floor offices struggle with fragmented standalone recorders.', solution: 'Centralized gigabit PoE NVR architecture with role-based viewing permissions.' },
    ],
    highlights: [
      'Entry/exit gate, parking, lobby & elevator cabin coverage',
      'Control-room multi-screen HDMI/VMS monitoring',
      'Annual CCTV health & HDD maintenance checks',
    ],
    applications: ['Corporate offices & showrooms', 'Warehouses & logistics yards', 'Hospitals & hotels'],
    technicalScope: [
      { label: 'Architecture', value: 'Multi-Switch PoE + Central NVR/VMS' },
      { label: 'Support', value: 'AMC & Periodic Cleaning/Focus Audits' },
    ],
    faqs: [
      { question: 'Can LCW combine commercial CCTV with building electrical & elevator work?', answer: 'Yes—single-contractor coordination keeps risers, racks, and UPS circuits neat.' },
    ],
    relatedSlugs: ['access-control-systems', 'video-surveillance-solutions', 'commercial-electrical-services'],
  }),
  defineService({
    slug: 'residential-cctv-solutions',
    title: 'Residential CCTV Solutions',
    shortTitle: 'Residential CCTV Solutions',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Residential apartment and villa CCTV perimeter surveillance setup',
    seoTitle: 'Residential CCTV Solutions for Apartments & Villas | Hyderabad | LCW',
    metaDescription:
      'Trusted residential CCTV solutions in Hyderabad for apartment associations, gated villas, stilt parking, gates, and lift cabins by LIFTCRAFT WORKS.',
    keywords: ['residential CCTV Hyderabad', 'apartment CCTV installation', 'villa security cameras'],
    summary: 'Apartment lobby, stilt parking, perimeter gate, and villa CCTV installations.',
    heroDescription:
      'Safeguard families, parking bays, entry gates, and lift lobbies across Hyderabad apartments and independent villas with dependable night-vision CCTV.',
    overview:
      'Designed cleanly for RWAs and homeowners with shared guard-room viewing plus authorized mobile playback.',
    problemsAndSolutions: [
      { problem: 'Dark stilt parking areas hide vehicle scratches or unauthorized entry.', solution: 'Smart dual-light night-vision cameras covering parking lanes & gates.' },
    ],
    highlights: [
      'Gate, stilt parking, terrace & lift cabin coverage',
      'Watchman cabin monitor + association smartphone access',
      'Neat weatherproof external cabling along compound walls',
    ],
    applications: ['Residential apartment societies', 'Gated community villas', 'Independent homes'],
    technicalScope: [
      { label: 'Night Vision', value: 'Smart IR & Full-Color Low-Light Optics' },
      { label: 'Cabin Link', value: 'Elevator Traveling-Cable Ready' },
    ],
    faqs: [
      { question: 'Can you cover basement parking and lift cabins on one recorder?', answer: 'Yes, we route both perimeter/parking cameras and lift cabin feeds into one central NVR.' },
    ],
    relatedSlugs: ['home-elevators', 'cctv-camera-installation', 'access-control-systems'],
  }),
  defineService({
    slug: 'access-control-systems',
    title: 'Access Control Systems',
    shortTitle: 'Access Control Systems',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'RFID card and electromagnetic door lock access control system',
    seoTitle: 'Access Control Systems & Door Security | Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Electronic RFID, PIN, and biometric door access control systems in Hyderabad for offices, server rooms, clinics, and apartment lobbies by LIFTCRAFT WORKS.',
    keywords: ['access control systems Hyderabad', 'RFID door lock office', 'magnetic lock installation'],
    summary: 'RFID, PIN, and biometric door controllers with fail-safe electromagnetic locks.',
    heroDescription:
      'Control entry to offices, server rooms, hospital restricted zones, and apartment lobbies across Hyderabad using RFID cards, PIN keypads, and EM locks.',
    overview:
      'Integrated with fire-alarm fail-safe release and emergency exit push-buttons for safe compliant access management.',
    problemsAndSolutions: [
      { problem: 'Lost physical keys force expensive lock cylinder replacements.', solution: 'Revoke lost RFID cards instantly in software without changing hardware.' },
    ],
    highlights: [
      'Single-door standalone & multi-door networked controllers',
      '600 lbs / 1200 lbs electromagnetic & drop-bolt locks',
      'Emergency break-glass & exit push-button safety',
    ],
    applications: ['Corporate offices & server rooms', 'Hospital pharmacies & ICUs', 'Apartment main doors'],
    technicalScope: [
      { label: 'Auth Modes', value: 'RFID Card / PIN / Biometric' },
      { label: 'Safety Release', value: 'Fail-Safe EM Lock + Break-Glass' },
    ],
    faqs: [
      { question: 'Do doors unlock safely during emergencies?', answer: 'Yes, fail-safe electromagnetic locks release cleanly upon power cut or emergency break-glass activation.' },
    ],
    relatedSlugs: ['biometric-attendance-systems', 'commercial-cctv-solutions', 'commercial-electrical-services'],
  }),
  defineService({
    slug: 'biometric-attendance-systems',
    title: 'Biometric Attendance Systems',
    shortTitle: 'Biometric Attendance Systems',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Fingerprint and face recognition biometric attendance terminal',
    seoTitle: 'Biometric Attendance Systems Installation | Hyderabad | LCW',
    metaDescription:
      'Fingerprint and facial recognition biometric attendance systems in Hyderabad for offices, factories, clinics, and institutions by LIFTCRAFT WORKS.',
    keywords: ['biometric attendance systems Hyderabad', 'face attendance machine', 'office attendance setup'],
    summary: 'Fingerprint, facial recognition, and RFID attendance terminals with clean network setup.',
    heroDescription:
      'Eliminate manual registers and buddy punching with fast fingerprint and touchless face recognition attendance terminals wired cleanly into your office network.',
    overview:
      'Installed cleanly near receptions or staff entrances with LAN/Wi-Fi connectivity and optional door-lock relay integration.',
    problemsAndSolutions: [
      { problem: 'Greasy or worn fingers slow down warehouse shift check-ins.', solution: 'Dual face-recognition + RFID terminals enable touchless rapid check-in.' },
    ],
    highlights: [
      'Fingerprint, touchless face & RFID verification',
      'Ethernet/Wi-Fi data export & backup battery support',
      'Optional integrated door-access strike control',
    ],
    applications: ['Offices & co-working spaces', 'Factories & workshops', 'Clinics & coaching institutes'],
    technicalScope: [
      { label: 'Modes', value: 'Face Recognition / Fingerprint / RFID' },
      { label: 'Connectivity', value: 'TCP/IP LAN / Wi-Fi / USB Export' },
    ],
    faqs: [
      { question: 'Can one terminal control both attendance and door unlocking?', answer: 'Yes, access-capable biometric terminals log attendance while triggering an EM door lock.' },
    ],
    relatedSlugs: ['access-control-systems', 'commercial-cctv-solutions', 'commercial-electrical-services'],
  }),
  defineService({
    slug: 'video-surveillance-solutions',
    title: 'Video Surveillance Solutions',
    shortTitle: 'Video Surveillance Solutions',
    divisionGroup: 'cctv',
    category: ServiceCategory.CCTV_SECURITY,
    image: '/images/svc-cctv.jpg',
    imageAlt: 'Centralized multi-camera video surveillance monitoring architecture',
    seoTitle: 'Video Surveillance Solutions & Control Rooms | Hyderabad | LCW',
    metaDescription:
      'End-to-end video surveillance engineering in Hyderabad & Telangana: multi-site camera design, centralized VMS/NVR racks, and preventive maintenance.',
    keywords: ['video surveillance solutions Hyderabad', 'CCTV control room setup', 'enterprise surveillance Telangana'],
    summary: 'Site-engineered surveillance architecture from perimeter optics to control-room monitoring.',
    heroDescription:
      'Holistic video surveillance planning and execution combining IP optics, structured fiber/PoE backbones, and reliable control-room monitoring across Telangana.',
    overview:
      'Ideal for multi-building campuses, gated societies, and warehouses needing unified monitoring without blind zones.',
    problemsAndSolutions: [
      { problem: 'Ad-hoc camera additions overload existing switches and storage.', solution: 'Bandwidth & PoE budget engineering so every stream records smoothly.' },
    ],
    highlights: [
      'PoE bandwidth & HDD retention engineering',
      'Multi-monitor VMS/NVR control-room wall setup',
      'UPS power coordination & surge protection',
    ],
    applications: ['Gated communities', 'Logistics & manufacturing yards', 'Schools, hospitals & commercial hubs'],
    technicalScope: [
      { label: 'Design', value: 'Coverage Mapping + Bandwidth & Storage Sizing' },
      { label: 'Integration', value: 'CCTV + Access Control + Lift Cabins' },
    ],
    faqs: [
      { question: 'Do you support expanding an existing multi-building surveillance setup?', answer: 'Yes, we audit existing switches, fiber runs, and NVR capacity before expanding seamlessly.' },
    ],
    relatedSlugs: ['ip-camera-systems', 'dvr-nvr-systems', 'commercial-cctv-solutions'],
  }),
];

const ELECTRICAL_SERVICES: ServiceDetail[] = [
  defineService({
    slug: 'electrical-services',
    title: 'Electrical Services',
    shortTitle: 'Electrical Services',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Commercial and residential electrical distribution panels and infrastructure',
    seoTitle: 'Electrical Contractors in Hyderabad & Telangana | LIFTCRAFT WORKS',
    metaDescription:
      'Reliable electrical contractors in Hyderabad & Telangana for LT panels, residential & commercial wiring, 3-phase lift feeders, earthing, and safety inspections.',
    keywords: ['Electrical contractors in Hyderabad', 'electrical services Telangana', 'LT panel installation'],
    summary: 'Turnkey building electrical infrastructure, LT panels, 3-phase feeders, earthing, and maintenance.',
    heroDescription:
      'Code-conscious electrical engineering, panel installation, structured wiring, earthing, and safety audits across residential, commercial, and industrial properties in Hyderabad.',
    overview:
      'As an integrated engineering company, LCW aligns building electrical infrastructure directly with elevator power feeders, CCTV UPS lines, and facility distribution.',
    problemsAndSolutions: [
      { problem: 'Voltage drops and loose terminations cause frequent MCCB trips.', solution: 'Balanced 3-phase distribution, crimped lugs, and proper cable sizing.' },
    ],
    highlights: [
      'Residential, commercial & industrial electrical contracting',
      'LT panels, changeover switches & dedicated lift power feeders',
      'Chemical/copper earthing & lightning protection',
      'Preventive maintenance & insulation/earth safety testing',
    ],
    applications: ['Apartments & villas', 'Offices, hospitals & showrooms', 'Industrial workshops & lift shafts'],
    technicalScope: [
      { label: 'Supply Systems', value: 'Single Phase & 3-Phase 415V LT' },
      { label: 'Protection', value: 'MCB, MCCB, RCCB/ELCB & Surge Protection' },
    ],
    faqs: [
      { question: 'Why choose LCW for elevator-room electrical and main DB work together?', answer: 'Single-team ownership prevents delays during elevator commissioning and keeps phase balancing clean.' },
    ],
    relatedSlugs: ['electrical-panel-installation', 'power-distribution-solutions', 'electrical-safety-inspection'],
  }),
  defineService({
    slug: 'residential-electrical-services',
    title: 'Residential Electrical Services',
    shortTitle: 'Residential Electrical Services',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Residential distribution board, concealed wiring, and inverter changeover setup',
    seoTitle: 'Residential Electrical Services in Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Safe residential electrical services in Hyderabad for apartments, duplexes, and villas: DB dressing, RCCB protection, inverter changeover, lighting & earthing.',
    keywords: ['Residential electrical services', 'home electrical contractors Hyderabad', 'villa wiring Telangana'],
    summary: 'Safe home wiring, distribution boards, RCCB shock protection, inverter backup, and earthing.',
    heroDescription:
      'Protect your family and home appliances in Hyderabad with neatly balanced distribution boards, RCCB shock protection, inverter/DG wiring, and dedicated lift/EV feeders.',
    overview:
      'From new house wiring to renovating old fuse boards with safe MCB/RCCB enclosures, we prioritize fire-retardant cabling and clear circuit labeling.',
    problemsAndSolutions: [
      { problem: 'Overloaded AC/geyser lines overheating old sockets and wires.', solution: 'Dedicated heavy-duty circuits with correctly rated MCBs and 30mA RCCB protection.' },
    ],
    highlights: [
      'FRLS copper wiring & neatly dressed MCB/RCCB DBs',
      'Inverter, UPS & automatic changeover wiring',
      'Home elevator, EV charger & AC dedicated lines',
    ],
    applications: ['Independent houses & villas', 'Apartment renovations', 'Common-area residential blocks'],
    technicalScope: [
      { label: 'Shock Safety', value: '30mA RCCB / ELCB Leakage Protection' },
      { label: 'Wiring', value: 'FRLS Insulated Copper Conductors' },
    ],
    faqs: [
      { question: 'Can you add a dedicated supply line for a new home elevator or EV charger?', answer: 'Yes, we inspect main meter capacity and install dedicated isolator & earthing protection.' },
    ],
    relatedSlugs: ['home-elevators', 'electrical-wiring', 'electrical-safety-inspection'],
  }),
  defineService({
    slug: 'commercial-electrical-services',
    title: 'Commercial Electrical Services',
    shortTitle: 'Commercial Electrical Services',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Commercial office electrical panel, lighting, and power distribution installation',
    seoTitle: 'Commercial Electrical Contractors in Hyderabad | LIFTCRAFT WORKS',
    metaDescription:
      'Commercial electrical services in Hyderabad & Telangana for offices, clinics, showrooms, and apartments: 3-phase DBs, DG changeover, lighting & maintenance.',
    keywords: ['commercial electrical contractors Hyderabad', 'office electrical work Telangana', 'commercial LT setup'],
    summary: '3-phase office power, UPS distribution, showroom lighting, and DG changeover systems.',
    heroDescription:
      'Reliable commercial electrical fit-outs and LT distribution engineered for offices, retail showrooms, clinics, and commercial towers in Hyderabad.',
    overview:
      'Clean cable tray routing, balanced 3-phase workstation circuits, emergency UPS circuits, and documented breaker schedules keep business downtime minimal.',
    problemsAndSolutions: [
      { problem: 'Phase imbalance and unexpected breaker trips during peak office hours.', solution: 'Load redistribution across R-Y-B phases with labeled sub-distribution boards.' },
    ],
    highlights: [
      'Floor-wise 3-phase sub-distribution boards',
      'UPS & DG automatic/manual changeover panels',
      'Showroom, office & facade LED lighting setups',
    ],
    applications: ['Corporate offices & IT spaces', 'Hospitals & diagnostic centers', 'Showrooms & hospitality venues'],
    technicalScope: [
      { label: 'Distribution', value: '3-Phase Balanced Sub-DBs & Cable Trays' },
      { label: 'Backup', value: 'UPS + DG Changeover Integration' },
    ],
    faqs: [
      { question: 'Do you provide full circuit diagrams after commercial fit-out?', answer: 'Yes, every DB receives clear circuit tagging and updated distribution schedules.' },
    ],
    relatedSlugs: ['electrical-panel-installation', 'lighting-installation', 'commercial-cctv-solutions'],
  }),
  defineService({
    slug: 'industrial-electrical-services',
    title: 'Industrial Electrical Services',
    shortTitle: 'Industrial Electrical Services',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Heavy-duty industrial LT electrical panel and armored cabling setup',
    seoTitle: 'Industrial Electrical Maintenance & Contracting | Telangana | LCW',
    metaDescription:
      'Industrial electrical maintenance, armored power cabling, LT switchgear, earthing pits, and load balancing in Hyderabad & Telangana by LIFTCRAFT WORKS.',
    keywords: ['Industrial electrical maintenance', 'industrial electrical contractors Telangana', 'LT switchgear Hyderabad'],
    summary: 'Armored cabling, LT switchgear, motor feeders, earthing pits, and preventive audits.',
    heroDescription:
      'Heavy-duty electrical installation and preventive maintenance for factories, warehouses, workshops, and goods-lift plants across Telangana.',
    overview:
      'Built around mechanical protection, perforated/ladder cable trays, dual equipment earthing, and scheduled thermographic/torque inspections.',
    problemsAndSolutions: [
      { problem: 'Loose panel busbar joints causing overheating and production halts.', solution: 'Preventive lug crimping, torque checks, and contact inspection schedules.' },
    ],
    highlights: [
      'Armored LT cable laying, glanding & termination',
      'Machine, compressor & goods-lift 3-phase feeders',
      'Dedicated chemical/plate earthing & lightning arresters',
    ],
    applications: ['Warehouses & logistics parks', 'Manufacturing & fabrication units', 'Industrial cold storages'],
    technicalScope: [
      { label: 'Cabling', value: 'Armored XLPE/PVC on Perforated Trays' },
      { label: 'Earthing', value: 'Dedicated Copper/GI Earth Grid' },
    ],
    faqs: [
      { question: 'Can LCW pair industrial freight lifts with 3-phase electrical installation?', answer: 'Yes, both teams execute under one coordinated schedule.' },
    ],
    relatedSlugs: ['goods-elevators', 'power-distribution-solutions', 'electrical-maintenance'],
  }),
  defineService({
    slug: 'electrical-wiring',
    title: 'Electrical Wiring',
    shortTitle: 'Electrical Wiring',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Structured FRLS conduit electrical wiring and point termination',
    seoTitle: 'Electrical Wiring Contractors in Hyderabad | Concealed & Conduit | LCW',
    metaDescription:
      'Safe concealed and surface conduit electrical wiring in Hyderabad using FRLS copper cables, color-coded circuits, and proper earthing by LIFTCRAFT WORKS.',
    keywords: ['electrical wiring Hyderabad', 'building rewiring Telangana', 'FRLS conduit wiring'],
    summary: 'Color-coded FRLS copper wiring, concealed/surface conduits, and full rewiring upgrades.',
    heroDescription:
      'Neat, color-coded concealed and GI/PVC surface conduit wiring designed for long-term fire safety across new builds and building rewiring projects in Hyderabad.',
    overview:
      'Correct conductor sizing, zero bare joints inside conduits, and separated high-power vs low-voltage CCTV/data conduits prevent interference and overheating.',
    problemsAndSolutions: [
      { problem: 'Aged brittle wiring causing shock risk and tripping.', solution: 'Complete FRLS rewiring with separate earth continuity conductor per circuit.' },
    ],
    highlights: [
      'FRLS flame-retardant copper conductors',
      'Color-coded phase, neutral & earth wiring',
      'Separation of power conduits from CCTV/LAN runs',
    ],
    applications: ['New residential & commercial construction', 'Old building rewiring', 'Office floor renovations'],
    technicalScope: [
      { label: 'Conductors', value: '1.5 to 16+ sq.mm FRLS Copper' },
      { label: 'Conduits', value: 'Heavy-Gauge PVC / GI Conduit' },
    ],
    faqs: [
      { question: 'Why keep CCTV data cables separate from AC power wiring?', answer: 'Separating power and low-voltage runs prevents electromagnetic video interference and protects equipment safety.' },
    ],
    relatedSlugs: ['residential-electrical-services', 'commercial-electrical-services', 'lighting-installation'],
  }),
  defineService({
    slug: 'electrical-panel-installation',
    title: 'Electrical Panel Installation',
    shortTitle: 'Electrical Panel Installation',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'LT distribution panel, MCCB switchgear, and elevator feeder board',
    seoTitle: 'Electrical Panel Installation | LT & Changeover Panels | Hyderabad | LCW',
    metaDescription:
      'Professional LT distribution panel, MCCB feeder, AMF/changeover, and elevator power panel installation in Hyderabad & Telangana by LIFTCRAFT WORKS.',
    keywords: ['electrical panel installation Hyderabad', 'LT panel setup', 'changeover panel contractor'],
    summary: 'LT main boards, elevator feeder panels, DG changeover boards, and clean ferrule dressing.',
    heroDescription:
      'Precision installation, busbar termination, ferruled control wiring, and load testing for LT distribution panels and changeover boards across Hyderabad & Telangana.',
    overview:
      'Every panel installation includes proper cable glanding, neutral/earth bus isolation, clear circuit ferruling, and pre-energization Megger verification.',
    problemsAndSolutions: [
      { problem: 'Untagged panel wiring makes emergency fault isolation slow.', solution: 'Every outgoing circuit receives numbered ferrules and laminated door directories.' },
    ],
    highlights: [
      'Main LT panels & floor sub-distribution boards',
      'Dedicated 3-phase elevator isolator & ARD feeder panels',
      'Manual & automatic DG changeover panels',
    ],
    applications: ['Apartment meter rooms', 'Commercial office floors', 'Hospitals & industrial bays'],
    technicalScope: [
      { label: 'Switchgear', value: 'MCCB, MCB, RCCB, Contactors & Meters' },
      { label: 'Testing', value: 'Megger Insulation & Phase Sequence Check' },
    ],
    faqs: [
      { question: 'Do you install dedicated electrical panels for lift machine rooms?', answer: 'Yes, we supply and wire lift main isolators, phase preventers, and dedicated earth links.' },
    ],
    relatedSlugs: ['power-distribution-solutions', 'elevator-installation', 'electrical-safety-inspection'],
  }),
  defineService({
    slug: 'lighting-installation',
    title: 'Lighting Installation',
    shortTitle: 'Lighting Installation',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Commercial LED panel lighting, high-bay warehouse lights, and lobby fixtures',
    seoTitle: 'Commercial & Residential Lighting Installation | Hyderabad | LCW',
    metaDescription:
      'Energy-efficient LED, office panel, warehouse high-bay, stairwell, and outdoor perimeter lighting installation in Hyderabad & Telangana by LIFTCRAFT WORKS.',
    keywords: ['lighting installation Hyderabad', 'commercial LED lighting', 'warehouse high bay lighting'],
    summary: 'Office LED panels, warehouse high-bays, lobby lighting, and automated exterior timers.',
    heroDescription:
      'Brighten workspaces, lobbies, parking basements, and industrial bays across Hyderabad with balanced LED lighting circuits and timer/motion automation.',
    overview:
      'Proper lighting improves workplace productivity and ensures CCTV cameras capture crisp footage in parking areas and building perimeters.',
    problemsAndSolutions: [
      { problem: 'High electricity bills and dark corners in parking basements.', solution: 'High-efficiency LED batten/high-bay layouts with zone switching and timers.' },
    ],
    highlights: [
      'Commercial troffers, false-ceiling & track lighting',
      'Industrial high-bay & warehouse aisle lighting',
      'Compound, stilt parking & stairwell emergency lights',
    ],
    applications: ['Offices & retail showrooms', 'Apartment lobbies & parking', 'Warehouses & factories'],
    technicalScope: [
      { label: 'Controls', value: 'Zone Switches, Timers & Motion Sensors' },
      { label: 'Fixture Types', value: 'LED Panels, High-Bays & Weatherproof Floodlights' },
    ],
    faqs: [
      { question: 'Does better parking/perimeter lighting improve CCTV quality?', answer: 'Yes—balanced LED floodlights dramatically improve color clarity and reduce motion blur at night.' },
    ],
    relatedSlugs: ['commercial-electrical-services', 'residential-cctv-solutions', 'electrical-wiring'],
  }),
  defineService({
    slug: 'electrical-maintenance',
    title: 'Electrical Maintenance',
    shortTitle: 'Electrical Maintenance',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Scheduled preventive electrical panel and switchgear maintenance',
    seoTitle: 'Electrical Maintenance Services in Hyderabad & Telangana | LCW',
    metaDescription:
      'Scheduled preventive and breakdown electrical maintenance in Hyderabad & Telangana for apartments, offices, clinics, and factories by LIFTCRAFT WORKS.',
    keywords: ['electrical maintenance Hyderabad', 'Industrial electrical maintenance', 'panel servicing Telangana'],
    summary: 'Scheduled panel tightening, load balancing, breaker checks, and earth pit upkeep.',
    heroDescription:
      'Prevent overheating terminals, unexpected power trips, and equipment damage through structured periodic electrical maintenance across Hyderabad & Telangana.',
    overview:
      'Technicians inspect main LT boards, tighten busbar/MCCB lugs, test RCCB trip thresholds, and top up chemical/salt-charcoal earth pits.',
    problemsAndSolutions: [
      { problem: 'Oxidized cable lugs quietly overheat until a breaker melts.', solution: 'Scheduled preventive torque & temperature inspections catch hot spots early.' },
    ],
    highlights: [
      'DB & LT panel terminal tightening and dust cleaning',
      'R-Y-B phase current measurement & load rebalancing',
      'Earth pit resistance checks & breaker testing',
    ],
    applications: ['Commercial buildings & IT offices', 'Residential societies', 'Industrial facilities & hospitals'],
    technicalScope: [
      { label: 'Schedule', value: 'Quarterly / Half-Yearly / Custom Maintenance' },
      { label: 'Checks', value: 'Torque, Clamp-Meter Load & Earth Continuity' },
    ],
    faqs: [
      { question: 'Can electrical maintenance be combined with our elevator AMC?', answer: 'Yes, combining lift and LT power room inspections keeps building infrastructure coordinated.' },
    ],
    relatedSlugs: ['electrical-troubleshooting', 'electrical-safety-inspection', 'industrial-electrical-services'],
  }),
  defineService({
    slug: 'electrical-troubleshooting',
    title: 'Electrical Troubleshooting',
    shortTitle: 'Electrical Troubleshooting',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Multimeter and clamp-meter electrical fault diagnosis and restoration',
    seoTitle: 'Electrical Troubleshooting & Fault Diagnosis | Hyderabad | LCW',
    metaDescription:
      'Accurate electrical troubleshooting in Hyderabad for tripping RCCBs, neutral faults, phase imbalances, burnt lugs, and dead lift/CCTV power lines.',
    keywords: ['electrical troubleshooting Hyderabad', 'RCCB tripping repair', 'phase fault diagnosis'],
    summary: 'Systematic root-cause fault finding for nuisance tripping, phase drops, and short circuits.',
    heroDescription:
      'Pinpoint hidden earth leakage, loose neutral faults, overloaded phases, and breaker failures across homes, offices, and industrial bays without guesswork.',
    overview:
      'Using insulation testers, clamp meters, and earth loop checks, LCW isolates faults cleanly instead of simply upgrading fuse sizes dangerously.',
    problemsAndSolutions: [
      { problem: 'RCCB keeps tripping unpredictably across circuits.', solution: 'Circuit-by-circuit insulation Megger testing isolates the exact leaking branch or appliance.' },
    ],
    highlights: [
      'Earth leakage & nuisance RCCB trip isolation',
      'Neutral voltage rise & phase imbalance correction',
      'Burnt breaker, contactor & cable-joint restoration',
    ],
    applications: ['Commercial & office fault recovery', 'Residential safety trips', 'Elevator & CCTV power line restoration'],
    technicalScope: [
      { label: 'Instruments', value: 'Clamp Meter, Insulation Tester & Phase Checker' },
      { label: 'Policy', value: 'Fix root cause — never bypass protection' },
    ],
    faqs: [
      { question: 'Why is bypassing a tripping RCCB/ELCB dangerous?', answer: 'An RCCB trips to prevent electric shock or hidden fire-risk leakage; bypassing removes life safety protection.' },
    ],
    relatedSlugs: ['electrical-safety-inspection', 'electrical-maintenance', 'elevator-repair-services'],
  }),
  defineService({
    slug: 'power-distribution-solutions',
    title: 'Power Distribution Solutions',
    shortTitle: 'Power Distribution Solutions',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Three-phase LT power distribution, rising mains, and changeover architecture',
    seoTitle: 'Power Distribution Solutions & Rising Mains | Hyderabad | LCW',
    metaDescription:
      'Engineered 3-phase LT power distribution solutions in Hyderabad & Telangana: rising mains, feeder pillars, UPS/DG changeover & lift power systems by LCW.',
    keywords: ['power distribution solutions Hyderabad', '3 phase rising mains', 'building LT distribution'],
    summary: 'Structured 3-phase rising mains, sub-main feeders, changeover boards, and earthing grids.',
    heroDescription:
      'Design and build reliable three-phase power paths from main transformer/meter rooms up to every floor, elevator shaft, HVAC plant, and UPS room.',
    overview:
      'We engineer voltage-drop-checked cable sizing, selective breaker discrimination, and clean changeover transitions between grid utility and backup DG/UPS.',
    problemsAndSolutions: [
      { problem: 'Top-floor elevators suffer low voltage when HVAC/pumps start.', solution: 'Dedicated low-loss feeder sizing and phase-balanced main riser separation.' },
    ],
    highlights: [
      'Main meter board to floor DB rising-main feeders',
      'Dedicated elevator & fire-pump power feeders',
      'Selective MCCB/MCB coordination & surge arresters',
    ],
    applications: ['Multi-story apartments & towers', 'Hospitals & commercial parks', 'Factories & warehouses'],
    technicalScope: [
      { label: 'Sizing Check', value: 'Load Demand + Voltage Drop Calculation' },
      { label: 'Coordination', value: 'Utility Grid + DG + UPS Segregation' },
    ],
    faqs: [
      { question: 'Why should elevators have a dedicated feeder separate from general lighting?', answer: 'Dedicated lift feeders protect elevator VVVF drives from transient surges caused by heavy inductive loads.' },
    ],
    relatedSlugs: ['electrical-panel-installation', 'hospital-elevators', 'industrial-electrical-services'],
  }),
  defineService({
    slug: 'electrical-safety-inspection',
    title: 'Electrical Safety Inspection',
    shortTitle: 'Electrical Safety Inspection',
    divisionGroup: 'electrical',
    category: ServiceCategory.ELECTRICAL_SERVICES,
    image: '/images/svc-electrical.jpg',
    imageAlt: 'Electrical safety audit testing earth resistance, RCCB trip, and insulation',
    seoTitle: 'Electrical Safety Inspection & Audit Services | Hyderabad | LCW',
    metaDescription:
      'Comprehensive electrical safety inspections in Hyderabad & Telangana testing earth pit resistance, RCCB/ELCB trips, cable insulation, and panel load balance.',
    keywords: ['electrical safety inspection Hyderabad', 'building electrical audit Telangana', 'earth resistance test'],
    summary: 'Structured site electrical audit covering earthing, RCCB trips, insulation, and panel safety.',
    heroDescription:
      'Verify that your residential building, office, clinic, or factory is protected against shock hazards, overload fires, and weak earthing.',
    overview:
      'Receive a practical defect & remediation list covering DB enclosures, loose terminations, missing RCCBs, earth resistance, and surge protection.',
    problemsAndSolutions: [
      { problem: 'Building has metallic lift/panel frames without verified low-resistance earthing.', solution: 'Measured earth continuity & pit check with clear remediation scope.' },
    ],
    highlights: [
      'Earth pit & frame earthing continuity verification',
      'RCCB/ELCB sensitivity & breaker rating check',
      'Panel enclosure, cable glanding & overheating inspection',
    ],
    applications: ['Apartment associations & schools', 'Offices, clinics & shops', 'Pre-elevator commissioning checks'],
    technicalScope: [
      { label: 'Audited Areas', value: 'Main Board, Sub-DBs, Earthing & Lift Feeder' },
      { label: 'Output', value: 'Prioritized Safety Observation Checklist' },
    ],
    faqs: [
      { question: 'When is an electrical safety inspection recommended?', answer: 'Before monsoon season, before elevator installation/handover, or when taking over an older commercial space.' },
    ],
    relatedSlugs: ['elevator-safety-inspection', 'electrical-troubleshooting', 'electrical-maintenance'],
  }),
];

export const SERVICE_PAGES: ServiceDetail[] = [
  ...LIFT_SERVICES,
  ...CCTV_SERVICES,
  ...ELECTRICAL_SERVICES,
];

export function getServiceBySlug(slug: string): ServiceDetail | undefined {
  return SERVICE_PAGES.find((svc) => svc.slug === slug);
}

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

export const COMPANY_CONTACT = LCW_CONTACT;
