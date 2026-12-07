import React from 'react';
import { LCW_CONTACT } from '../../lib/contact-config';

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
        Legal &amp; Data Protection
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-lcw-navy">
        Privacy Policy
      </h1>
      <p className="mt-2 text-xs text-slate-500">
        {LCW_CONTACT.companyName} ({LCW_CONTACT.shortName}) &bull; {LCW_CONTACT.address}
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <section>
          <h2 className="text-base font-bold text-lcw-navy">1. Information We Collect</h2>
          <p className="mt-2">
            When you submit an enquiry or quotation request through our website, we
            collect your name, contact mobile number, optional email address, site
            location, service requirement, and any optional site photos you attach.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">2. How We Use Information</h2>
          <p className="mt-2">
            Enquiry details are transmitted directly to the central LIFTCRAFT WORKS
            CRM to respond to your request, prepare engineering quotations, schedule
            site inspections, and deliver ongoing project or AMC support.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">3. Security &amp; Access Control</h2>
          <p className="mt-2">
            Platform access is protected with role-based permissions, encrypted
            transport, and audit logging. Field technician identity verification
            documents are stored with application-level encryption and accessed only
            by authorized compliance personnel.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">4. Contact</h2>
          <p className="mt-2">
            For data correction or privacy questions, contact {LCW_CONTACT.companyName} at{' '}
            <a href={LCW_CONTACT.emailHref} className="font-semibold text-lcw-blue underline">
              {LCW_CONTACT.email}
            </a>{' '}
            or call {LCW_CONTACT.phone}.
          </p>
        </section>
      </div>
    </div>
  );
}
