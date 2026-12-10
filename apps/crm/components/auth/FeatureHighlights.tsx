'use client';

import React from 'react';
import { BarChart3, HardHat, IndianRupee, Wrench } from 'lucide-react';

const HIGHLIGHTS = [
  {
    title: 'CRM & Sales',
    subtitle: 'Leads, Customers and Projects.',
    icon: BarChart3,
    badgeBg: 'bg-[#EFF6FF] border-[#2563EB]/20 text-[#2563EB]',
  },
  {
    title: 'Field Operations',
    subtitle: 'Technicians, Attendance and Service Jobs.',
    icon: HardHat,
    badgeBg: 'bg-[#FFF7ED] border-[#FF8A00]/25 text-[#FF8A00]',
  },
  {
    title: 'Finance & Billing',
    subtitle: 'Invoices, Payments and Expenses.',
    icon: IndianRupee,
    badgeBg: 'bg-[#FFF7ED] border-[#FF8A00]/25 text-[#FF8A00]',
  },
  {
    title: 'AMC & Maintenance',
    subtitle: 'Service Requests and Renewals.',
    icon: Wrench,
    badgeBg: 'bg-[#EFF6FF] border-[#2563EB]/20 text-[#2563EB]',
  },
] as const;

export function FeatureHighlights() {
  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      {HIGHLIGHTS.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.title}
            className="group flex flex-row items-center gap-3 rounded-xl border border-slate-200/75 bg-white/70 p-3 backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2563EB]/30 hover:bg-white hover:shadow-sm xl:flex-col xl:items-start xl:gap-2.5 xl:p-3.5"
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-105 ${item.badgeBg}`}
            >
              <Icon className="h-5 w-5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#071A32]">{item.title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                {item.subtitle}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
