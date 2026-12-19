import { GALLERY_ITEMS } from '@lcw/shared/dist/content/gallery';
import { SERVICE_PAGES } from '@lcw/shared/dist/content/services';

export type CmsItem = { label: string; value?: string; href?: string; description?: string };
export type CmsSection = { key: string; type: string; heading?: string; subheading?: string; body?: string; ctaLabel?: string; ctaHref?: string; mediaUrl?: string; mediaAlt?: string; videoUrl?: string; items?: CmsItem[] };
export type CmsTemplate = { slug: string; title: string; pageType: string; sections: CmsSection[] };
export const CMS_TEMPLATES: CmsTemplate[] = [
  { slug: 'home', title: 'Home page', pageType: 'HOME', sections: [
    { key: 'hero', type: 'HERO', heading: 'Moving People. Powering Buildings. Building Trust.', subheading: 'ENGINEERING • INSTALLATION • MAINTENANCE', body: 'Reliable elevator, security and electrical solutions engineered to make every building safer, smarter and more efficient.', mediaUrl: '/images/hero-elevator.jpg', ctaLabel: 'Explore Our Services', ctaHref: '#services' },
    { key: 'services', type: 'CONTENT', heading: 'Complete Building Solutions', subheading: 'Our Services', body: 'Six specialized engineering offerings across vertical mobility, intelligent surveillance, and electrical distribution — backed by turnkey installation and lifecycle AMC.' },
    ...SERVICE_PAGES.filter(s => ['passenger-elevators','home-elevators','hospital-elevators','goods-elevators','cctv-security','electrical-services','elevator-installation','elevator-maintenance'].includes(s.slug)).map(s => ({key:'card-' + s.slug,type:'CONTENT',heading:s.shortTitle,body:s.summary,mediaUrl:s.image,mediaAlt:s.imageAlt})),
    { key: 'capabilities', type:'CONTENT', heading:'Capabilities', items:[
      {label:'Integrated Engineering',value:'3 Divisions',description:'Lifts & Elevators, CCTV & Security, and Electrical Services'},
      {label:'Turnkey Capabilities',value:'8 Solutions',description:'Passenger, Home, Hospital, Goods, Installation & AMC'},
      {label:'KYC Field Technicians',value:'100% Verified',description:'GPS check-ins, safety checklists, and CRM-tracked execution'},
      {label:'Preventive Maintenance',value:'AMC Support',description:'Scheduled inspections, genuine spares & breakdown support'},
    ]},
    { key: 'why', type:'CONTENT', heading:'Why Choose LiftCraft Works?', subheading:'Engineering & Safety Standard', body:'Built around safety, code-compliant engineering, verified field teams, and responsive post-handover maintenance.' },
    {"key":"technician-app","type":"CONTENT","heading":"Maintenance You Can Trust","subheading":"Connected Service","body":"Our LCW Technician app helps our field team coordinate service visits, maintenance and follow-up.","mediaUrl":"/images/technician-showcase/dashboard.png","mediaAlt":"LCW Technician app dashboard preview with sample data","ctaLabel":"Request Service","items":[{"label":"Service Requests","description":"Issues recorded and assigned to the right field team."},{"label":"Scheduled Maintenance","description":"Technicians manage planned maintenance and inspection visits."},{"label":"Site Verification","description":"Site check-ins and visit details help document service work."},{"label":"Quick Issue Response","description":"Urgent breakdowns are prioritized for technician coordination."},{"label":"Service Progress","description":"Technicians update assigned work as it progresses."},{"label":"Digital Service Reports","description":"Service findings, photos and customer sign-off can be recorded digitally."}]},
    { key:'process', type:'CONTENT', heading:'From Planning to Performance', subheading:'Our Work Process', items:[
      {label:'Consultation',description:'Understand customer requirements and project needs.'},
      {label:'Planning & Design',description:'Develop the appropriate technical solution.'},
      {label:'Installation',description:'Execute installation with professional standards.'},
      {label:'Maintenance & Support',description:'Provide ongoing maintenance and technical assistance.'},
    ]},
    {key:'cta',type:'CONTENT',heading:'Have a Project in Mind?',subheading:'Start Your Project With LCW',body:"Let's discuss the right solution for your building.",ctaLabel:'Get a Free Quote',ctaHref:'/quote'},
    {key:'faqs',type:'CONTENT',heading:'FAQs'},
    { key: 'portfolio', type: 'CONTENT', heading: 'Engineering Projects That Matter', subheading: 'Portfolio' },
    { key: 'gallery', type: 'CONTENT', heading: 'Engineering & Installation Gallery', items:GALLERY_ITEMS.map(i=>({label:i.title,value:i.division,description:i.caption,href:i.src})) },
    { key: 'testimonials', type: 'CONTENT', heading: 'Customer Video Testimonials' },
    { key: 'sectors', type: 'CONTENT', heading: 'Industries We Serve Across Telangana, Andhra Pradesh & India', subheading: 'Sectors & Applications' },
    { key: 'about', type: 'CONTENT', heading: 'Engineering Reliable Building Solutions', subheading: 'About LIFTCRAFT WORKS', body: 'LIFTCRAFT WORKS (LCW) is an integrated building solutions company uniting Lifts & Elevators, CCTV & Security Systems, and Electrical Services under one disciplined field execution and operations team.' },
  ]},
  ...SERVICE_PAGES.map(s => ({slug: s.slug, title: s.title, pageType: 'SERVICE', sections: [
    { key: 'hero', type: 'HERO', heading: s.title, body: s.heroDescription, mediaUrl: s.image, mediaAlt: s.imageAlt },
    { key: 'overview', type: 'CONTENT', heading: 'Overview', body: s.overview },
    { key: 'features', type: 'CONTENT', heading: 'Key features', items: s.highlights.map(label => ({label})) },
    { key: 'specifications', type: 'CONTENT', heading: 'Technical specifications', items: s.technicalScope.map(i => ({...i})) },
    { key: 'applications', type: 'CONTENT', heading: 'Applications', items: s.applications.map(label => ({label})) },
    { key: 'process', type: 'CONTENT', heading: 'Installation process', items: s.workProcess.map(i => ({label:i.title, description:i.detail})) },
    { key: 'faqs', type: 'CONTENT', heading: 'Frequently asked questions', items: s.faqs.map(i => ({label:i.question, description:i.answer})) },
  ]})),
  {slug:'about',title:'About us',pageType:'ABOUT',sections:[
    {key:'hero',type:'HERO',subheading:'Integrated Engineering Solutions',heading:'Integrated Engineering for Vertical Mobility, Security & Power',body:'One Team. Three Divisions. Complete Building Engineering Support. We bring elevator installation, electronic surveillance, and electrical infrastructure together under one accountable partner.',mediaUrl:'/images/hero-elevator.jpg',ctaLabel:'Explore Our Services',ctaHref:'/products'},
    {key:'story',type:'CONTENT',heading:'Eliminating Fragmented Contracting Through One Accountable Partner',body:'LIFTCRAFT WORKS (LCW) was established with a clear objective: to simplify building engineering services through coordinated technical expertise and accountable project execution. LCW unites vertical mobility, electronic security, and electrical infrastructure under one engineering team from initial site inspection through installation, testing and ongoing AMC.',mediaUrl:'/images/svc-passenger.jpg'},
    ...SERVICE_PAGES.filter(s=>['passenger-elevators','cctv-security','electrical-services'].includes(s.slug)).map(s=>({key:'division-'+s.slug,type:'CONTENT',heading:s.divisionLabel,body:s.summary,mediaUrl:s.image,ctaLabel:'Explore services',ctaHref:'/services/'+s.slug})),
    {key:'why',type:'CONTENT',heading:'Why Choose LCW',items:[{label:'Integrated Engineering Expertise'},{label:'Safety-Conscious Execution'},{label:'Skilled Technical Workforce'},{label:'Transparent Project Execution'},{label:'Preventive Maintenance'},{label:'Long-Term Technical Support'}]},
    {key:'team',type:'CONTENT',heading:'Our Technical Team',items:[{label:'Engineering & Site Planning'},{label:'Installation & Commissioning Crew'},{label:'Electrical & Security Specialists'},{label:'AMC & Field Support Force'}]},
  ]},
  ...[
    ['services', 'Services overview', 'SERVICE'],
    ['amc-services', 'AMC services', 'SERVICE'], ['products', 'Products', 'LANDING'], ['contact', 'Contact us', 'CONTACT'],
  ].map(([slug, title, pageType]) => ({slug, title, pageType, sections: [
    { key: 'custom-intro', type: 'CONTENT', heading: title, body: '', ctaLabel: 'Request a Quote', ctaHref: '/quote' },
  ]})),
];

export function makeCustomSection(existing: CmsSection[]): CmsSection {
  let n = 1;
  while (existing.some(s => s.key === `custom-${n}`)) n++;
  return {key: `custom-${n}`, type: 'CONTENT', heading: ''};
}
