'use client';

import Link from 'next/link';
import React from 'react';
import { EmptyState } from './ui/EmptyState';

export interface MonthlyPoint {
  month: string;
  invoiced: number;
  collected: number;
  expenses: number;
}

export interface PipelineStage {
  key: string;
  label: string;
  count: number;
  amount: number;
  colorClass: string;
}

export interface FunnelStage {
  key: string;
  label: string;
  count: number;
  barClass: string;
}

export function MonthlyRevenueChart({ data }: { data: MonthlyPoint[] }) {
  if (!data || data.length === 0) {
    return (
      <EmptyState
        icon="reports"
        title="No monthly financial data yet"
        description="Issued invoices, recorded payments, and expenses will appear here automatically."
      />
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.invoiced, d.collected, d.expenses]),
  );

  return (
    <div className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
            Monthly Revenue Overview
          </h2>
          <p className="text-xs text-slate-500">
            Last 6 months: Invoiced vs Collected vs Expenses (INR)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-lcw-blue" />
            Invoiced
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-lcw-success" />
            Collected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-300" />
            Expenses
          </span>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-6 items-end gap-2 sm:gap-4">
        {data.map((point) => {
          const invH = Math.max(4, Math.round((point.invoiced / maxVal) * 140));
          const colH = Math.max(4, Math.round((point.collected / maxVal) * 140));
          const expH = Math.max(4, Math.round((point.expenses / maxVal) * 140));
          return (
            <div key={point.month} className="flex flex-col items-center">
              <div className="flex h-36 items-end justify-center gap-1 sm:gap-1.5">
                <div
                  title={`Invoiced: Rs. ${point.invoiced.toLocaleString('en-IN')}`}
                  style={{ height: `${point.invoiced > 0 ? invH : 4}px` }}
                  className="w-2.5 rounded-t-md bg-lcw-blue transition-all sm:w-3.5"
                />
                <div
                  title={`Collected: Rs. ${point.collected.toLocaleString('en-IN')}`}
                  style={{ height: `${point.collected > 0 ? colH : 4}px` }}
                  className="w-2.5 rounded-t-md bg-lcw-success transition-all sm:w-3.5"
                />
                <div
                  title={`Expenses: Rs. ${point.expenses.toLocaleString('en-IN')}`}
                  style={{ height: `${point.expenses > 0 ? expH : 4}px` }}
                  className="w-2.5 rounded-t-md bg-slate-300 transition-all sm:w-3.5"
                />
              </div>
              <span className="mt-2 text-[10px] font-bold text-slate-500 sm:text-xs">
                {point.month}
              </span>
            </div>
          );
        })}
      </div>

      <div
        className="mt-5 max-w-full overflow-x-auto border-t border-slate-100 pt-3"
        role="region"
        aria-label="Monthly financial summary"
        tabIndex={0}
      >
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <tr>
              <th className="py-1.5 pr-3">Month</th>
              <th className="py-1.5 pr-3">Invoiced</th>
              <th className="py-1.5 pr-3">Collected</th>
              <th className="py-1.5">Expenses</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((row) => (
              <tr key={row.month}>
                <td className="py-1.5 pr-3 font-semibold text-lcw-navy">
                  {row.month}
                </td>
                <td className="py-1.5 pr-3 font-semibold text-lcw-navy">
                  Rs. {row.invoiced.toLocaleString('en-IN')}
                </td>
                <td className="py-1.5 pr-3 font-semibold text-[#CC6E00]">
                  Rs. {row.collected.toLocaleString('en-IN')}
                </td>
                <td className="py-1.5 text-slate-500">
                  Rs. {row.expenses.toLocaleString('en-IN')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SalesPipelineCard({
  stages,
  totalValue,
}: {
  stages: PipelineStage[];
  totalValue: number;
}) {
  const maxAmount = Math.max(1, ...stages.map((s) => s.amount), ...stages.map((s) => s.count));

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
              Sales Pipeline Snapshot
            </h2>
            <p className="text-xs text-slate-500">
              Quotation stages in the loaded proposals
            </p>
          </div>
          <Link
            href="/quotations"
            className="text-xs font-semibold text-lcw-orange hover:underline"
          >
            Open Quotations
          </Link>
        </div>

        <div className="mt-4 rounded-xl bg-lcw-bg px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Value in loaded quotations
          </p>
          <p className="mt-0.5 text-xl font-bold text-lcw-navy">
            Rs. {totalValue.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {stages.map((stage) => {
            const pct =
              totalValue > 0
                ? Math.round((stage.amount / totalValue) * 100)
                : stage.count > 0
                  ? Math.round((stage.count / maxAmount) * 100)
                  : 0;
            return (
              <div key={stage.key}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-lcw-navy">
                    {stage.label}{' '}
                    <span className="ml-1 text-[11px] font-medium text-slate-400">
                      ({stage.count})
                    </span>
                  </span>
                  <span className="font-semibold text-slate-700">
                    Rs. {stage.amount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    style={{ width: `${Math.min(100, Math.max(stage.count > 0 ? 6 : 0, pct))}%` }}
                    className={`h-full rounded-full ${stage.colorClass}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function LeadConversionChart({
  stages,
  totalLeads,
  convertedCount,
}: {
  stages: FunnelStage[];
  totalLeads: number;
  convertedCount: number;
}) {
  const conversionRate =
    totalLeads > 0 ? Math.round((convertedCount / totalLeads) * 100) : 0;
  const maxCount = Math.max(1, ...stages.map((s) => s.count));

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
              Lead Status Snapshot
            </h2>
            <p className="text-xs text-slate-500">
              Enquiry distribution across sales stages
            </p>
          </div>
          <Link
            href="/enquiries"
            className="text-xs font-semibold text-lcw-orange hover:underline"
          >
            Open Leads
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-lcw-bg px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Loaded Leads
            </p>
            <p className="mt-0.5 text-lg font-bold text-lcw-navy">
              {totalLeads}
            </p>
          </div>
          <div className="rounded-xl bg-[#FF8A00]/10 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#B85D00]">
              Conversion Rate
            </p>
            <p className="mt-0.5 text-lg font-bold text-lcw-navy">
              {conversionRate}%
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {stages.map((stage) => {
            const pct = Math.round((stage.count / maxCount) * 100);
            return (
              <div key={stage.key}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-lcw-navy">
                    {stage.label}
                  </span>
                  <span className="font-bold text-slate-700">{stage.count}</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    style={{
                      width: `${stage.count > 0 ? Math.max(8, pct) : 0}%`,
                    }}
                    className={`h-full rounded-full ${stage.barClass}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
