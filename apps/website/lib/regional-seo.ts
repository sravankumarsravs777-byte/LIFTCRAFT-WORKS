/** One useful service-area guide per region, not one page per keyword or city. */
export const REGIONAL_SERVICE_LINKS = [
  { slug: 'elevator-installation', label: 'Lift and elevator installation' },
  { slug: 'home-elevators', label: 'Home lifts and residential elevators' },
  { slug: 'elevator-amc-services', label: 'Lift AMC contracts' },
  { slug: 'elevator-repair-services', label: 'Lift repair services' },
  { slug: 'cctv-camera-installation', label: 'CCTV and CC camera installation' },
  { slug: 'electrical-services', label: 'Electrical contractors and installations' },
] as const;

export const REGIONAL_GUIDES = [
  {
    slug: 'hyderabad',
    label: 'Hyderabad & Kukatpally',
    title: 'Lifts, CCTV & Electrical in Kukatpally, Hyderabad | LCW',
    description: 'Request home lifts, elevator repair, AMC, CCTV cameras and electrical installations in Kukatpally, KPHB and Hyderabad. Discuss your site with LCW.',
    heading: 'Lift, CCTV and electrical services in Hyderabad',
    introduction: 'LiftCraft Works operates from the Kukatpally/KPHB area and serves Hyderabad through site-based consultations. Contact us for a site appointment rather than visiting a showroom.',
    areas: 'Kukatpally, KPHB and surrounding Hyderabad neighbourhoods, subject to site access and service availability.',
    sections: [
      { title: 'Home lifts for existing houses and villas', body: 'For an existing house, share the available shaft or open space, number of stops, floor heights and access for installation. We can discuss compact residential elevators and the civil work that may be needed before a quote.' },
      { title: 'Apartment lift repair and annual maintenance', body: 'Apartment associations can share the existing lift type, age, current fault and previous service schedule. Ask which visits, call-outs and replacement parts are included in an AMC; maintenance terms depend on the equipment and contract.' },
      { title: 'CCTV and electrical work for your building', body: 'For a house, apartment or office, identify entrances and parking areas needing camera coverage, storage requirements and existing wiring. For electrical work, share the load, distribution panel and proposed changes so the site requirements can be reviewed together.' },
    ],
  },
  {
    slug: 'telangana',
    label: 'Telangana',
    title: 'Lift, CCTV & Electrical Services in Telangana | LCW',
    description: 'Plan elevators, lift maintenance, security cameras and electrical work in Telangana, including Hyderabad and Warangal. Request a site-specific estimate.',
    heading: 'Elevators, CCTV and electrical projects across Telangana',
    introduction: 'From our Hyderabad business base, LiftCraft Works accepts project enquiries across Telangana, including Warangal. Site visits, service scheduling and installation scope are confirmed for each individual project.',
    areas: 'Hyderabad, Warangal and other Telangana locations by project arrangement; this does not indicate a separate local office.',
    sections: [
      { title: 'Plan equipment before construction progresses', body: 'For residential and commercial buildings, provide floor plans, intended lift capacity, opening dimensions and construction stage. Coordinating the shaft, power supply and installation access early helps clarify the quotation and responsibilities.' },
      { title: 'Goods lifts and industrial electrical work', body: 'Factories and warehouses should identify the maximum intended load, loading method, travel height, operating environment and power distribution requirements. Equipment and electrical work need to be assessed for the actual site and use.' },
      { title: 'Coordinate regional maintenance visits', body: 'For existing lifts outside Hyderabad, share the address, lift make and service history. Confirm travel arrangements, maintenance coverage and visit frequency in the proposed contract before booking.' },
    ],
  },
  {
    slug: 'andhra-pradesh',
    label: 'Andhra Pradesh',
    title: 'Lift, CCTV & Electrical Services in Andhra Pradesh | LCW',
    description: 'Enquire about lifts, CCTV cameras and electrical work in Andhra Pradesh, including Nandyal. Confirm project scope, site visits and maintenance arrangements.',
    heading: 'Lift, CCTV and electrical services across Andhra Pradesh',
    introduction: 'LiftCraft Works accepts enquiries for installation and maintenance projects in Andhra Pradesh, including Nandyal. Our business base is in Hyderabad; we coordinate regional site visits by appointment, not through claimed local branches.',
    areas: 'Nandyal and other Andhra Pradesh project locations, with availability confirmed before booking.',
    sections: [
      { title: 'Prepare an outstation elevator quotation', body: 'Share the project town, building use, number of floors, drawings and installation timeline. Ask for the scope of equipment delivery, site preparation, installation, commissioning and any travel-related charges in the quotation.' },
      { title: 'Security cameras and electrical project coordination', body: 'For a new building, share camera coverage goals, recording needs, cable routes and electrical requirements. Confirm the proposed work sequence with your civil or electrical site team so access is available when work is scheduled.' },
      { title: 'Service and AMC arrangements after installation', body: 'Before choosing a maintenance plan, ask how visits outside Hyderabad are scheduled, what support is included and how parts or additional travel are handled. The written service scope should reflect the equipment and location.' },
    ],
  },
] as const;

export const REGIONAL_ROUTES = ['/service-areas', ...REGIONAL_GUIDES.map(guide => '/service-areas/' + guide.slug)];
