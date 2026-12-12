import { LCW_BRAND } from '@lcw/shared';

export default function Loading() {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-lcw-navy"
      role="status"
      aria-live="polite"
      aria-label="Loading LIFTCRAFT WORKS CRM"
    >
      <div className="flex flex-col items-center px-6 text-center">
        <div className="lcw-loader-logo rounded-2xl bg-lcw-white p-4 shadow-2xl">
          <img
            src="/brand/lcw-logo.png"
            alt={LCW_BRAND.COMPANY_NAME}
            className="h-20 w-auto object-contain"
          />
        </div>
        <p className="mt-5 text-sm font-extrabold tracking-[0.18em] text-lcw-white">
          {LCW_BRAND.COMPANY_NAME}
        </p>
        <p className="mt-1 text-xs font-semibold tracking-wide text-lcw-blue">
          CRM Workspace
        </p>
        <div className="lcw-page-loader mt-6" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}
