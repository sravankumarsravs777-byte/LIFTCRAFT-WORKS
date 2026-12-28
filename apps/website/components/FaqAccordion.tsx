'use client';

import React, { useId, useState } from 'react';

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
    question: 'What is included in an elevator installation?',
    answer:
      'We assist with the site survey, lift selection, shaft and electrical coordination, installation, safety checks and commissioning. The exact scope is agreed in your quotation.',
  },
  {
    category: 'Home Elevators',
    question: 'Can I install a home elevator in an existing house?',
    answer:
      'Often, yes. We assess the available space, structure, pit, headroom and power supply before recommending a suitable home lift. Requirements depend on the model and site conditions.',
  },
  {
    category: 'Maintenance Services',
    question: 'Do you provide maintenance and AMC support?',
    answer:
      'Yes. We offer preventive servicing and Annual Maintenance Contracts (AMC). Visit frequency, parts coverage and breakdown support depend on the selected service agreement.',
  },
  {
    category: 'CCTV Installation',
    question: 'Can you install CCTV for lifts and buildings?',
    answer:
      'Yes. We can plan CCTV coverage for lift cabins, entrances, lobbies, parking areas and other building spaces, with recording and access control options based on your requirements.',
  },
  {
    category: 'Electrical Services',
    question: 'Do you provide electrical services for lifts and buildings?',
    answer:
      'Yes. Our electrical services cover lift power supply, distribution panels, wiring and earthing. We assess the site and agree the work required before installation.',
  },
  {
    category: 'Project Quotations',
    question: 'How can I get a quotation, and what affects the price?',
    answer:
      'Contact our team by phone or WhatsApp with your location and project details. Pricing and estimated installation time depend on the equipment, site conditions and scope of work. We confirm these after reviewing your requirements.',
  },
  {
    category: 'Service Support',
    question: 'How do you manage installation quality and service support?',
    answer:
      'Our process includes technician verification, site inspections, work checklists and documented service visits. Contact our team for installation updates or maintenance assistance.',
  },
];

export function FaqAccordion({ items = FAQ_ITEMS }: FaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const accordionId = useId();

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
              onClick={() => setOpenIndex((current) => (current === idx ? null : idx))}
              id={`${accordionId}-question-${idx}`}
              aria-expanded={isOpen}
              aria-controls={`${accordionId}-answer-${idx}`}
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
            <div
              id={`${accordionId}-answer-${idx}`}
              role="region"
              aria-labelledby={`${accordionId}-question-${idx}`}
              hidden={!isOpen}
              className="border-t border-slate-100 px-5 pb-5 pt-3 text-sm leading-relaxed text-slate-600 sm:px-6"
            >
              {item.answer}
            </div>
          </div>
        );
      })}
    </div>
  );
}
