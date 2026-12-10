'use client';

import React, { useState } from 'react';

interface FaqItem {
  category?: string;
  question: string;
  answer: string;
}

interface FaqAccordionProps {
  items?: FaqItem[];
}

const FAQ_ITEMS: FaqItem[] = [
  {
    category: 'Elevator Installation',
    question: 'What does your turnkey elevator installation include?',
    answer:
      'LCW handles full site shaft survey, General Arrangement Drawing (GAD) guidance, laser guide-rail erection, traction/MRL machinery setup, microprocessor VVVF controller wiring, Automatic Rescue Device (ARD) integration, safety gear testing, and commissioning.',
  },
  {
    category: 'Home Elevators',
    question: 'What are the civil and electrical requirements for a home elevator?',
    answer:
      'Our residential home elevators support compact shaft footprints with low pit depth and reduced overhead clearance, making them practical for villas, duplex homes, and retrofits. Both single-phase and three-phase power options are supported depending on capacity.',
  },
  {
    category: 'Maintenance Services',
    question: 'Do you provide preventive AMC maintenance after installation?',
    answer:
      'Yes. We offer comprehensive and semi-comprehensive Annual Maintenance Contracts (AMC) with scheduled monthly/bi-monthly preventive inspections, digital checklist tracking, genuine spare parts dispatch, and emergency breakdown support for active AMC customers.',
  },
  {
    category: 'CCTV Installation',
    question: 'Can you install CCTV inside elevator cabins as well as lobbies and perimeters?',
    answer:
      'Yes. Our CCTV & Security division designs complete surveillance architectures covering elevator cabins (via travel-cable compatible IP/HD solutions), lobbies, parking areas, and building perimeters, paired with NVR storage and biometric access control.',
  },
  {
    category: 'Electrical Services',
    question: 'Do you handle dedicated elevator power feeders and building electrical panels?',
    answer:
      'Yes. Our Electrical Services division executes LT distribution panels, dedicated 3-phase lift power risers with isolators and surge protection, AMF/DG changeover panels, chemical/copper earthing pits, and safety audits under single-contractor accountability.',
  },
  {
    category: 'Project Quotations',
    question: 'How does the quotation and technical assessment process work?',
    answer:
      'Submit your project details using the Quick Enquiry form or Get a Quote page. Every submission generates a trackable LCW Enquiry ID in our CRM, followed by a site/drawing review and a clear engineering specification and cost proposal.',
  },
  {
    category: 'Service Support',
    question: 'How do you verify technicians and track on-site service quality?',
    answer:
      'All LIFTCRAFT WORKS field technicians undergo identity and address verification prior to site deployment. Each visit is tracked in our operations CRM with GPS check-ins, progress milestones, photo documentation, and signed site reports.',
  },
];

export function FaqAccordion({ items = FAQ_ITEMS }: FaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div
            key={item.question}
            className={`overflow-hidden rounded-2xl border bg-lcw-white transition-colors ${
              isOpen ? 'border-lcw-blue/50 shadow-card' : 'border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left sm:px-6"
            >
              <div>
                {item.category && (
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                    {item.category}
                  </span>
                )}
                <span className="mt-0.5 block text-sm font-bold text-lcw-navy sm:text-base">
                  {item.question}
                </span>
              </div>
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition-colors ${
                  isOpen
                    ? 'border-lcw-blue bg-lcw-blue text-lcw-white'
                    : 'border-slate-200 bg-lcw-bg text-lcw-navy'
                }`}
                aria-hidden="true"
              >
                {isOpen ? '−' : '+'}
              </span>
            </button>
            {isOpen && (
              <div className="border-t border-slate-100 px-5 pb-5 pt-3 text-sm leading-relaxed text-slate-600 sm:px-6">
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
