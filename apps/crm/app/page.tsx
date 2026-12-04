import { LCW_BRAND } from '@lcw/shared';

export default function CrmHomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="rounded-xl bg-lcw-white p-10 shadow-sm border border-slate-200">
        <p className="text-xs font-semibold uppercase tracking-widest text-lcw-blue">
          {LCW_BRAND.SHORT_NAME} CRM Workspace
        </p>
        <h1 className="mt-2 text-3xl font-bold text-lcw-navy">
          {LCW_BRAND.COMPANY_NAME} Operations Portal
        </h1>
        <p className="mt-3 text-sm text-slate-600">
          Centralized Enquiries, Projects, Sites, Technicians, Jobs & Inventory
        </p>
      </div>
    </main>
  );
}
