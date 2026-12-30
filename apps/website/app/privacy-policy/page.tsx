import type { Metadata } from 'next';

import React from 'react';
import { LCW_CONTACT } from '../../lib/contact-config';
import { CookieSettingsButton } from '../../components/CookieConsent';

export const metadata: Metadata = {
  title: "Privacy Policy | LiftCraft Works",
  description: "Learn how LiftCraft Works handles website enquiry information, technician data and privacy choices.",
  alternates: { canonical: `${LCW_CONTACT.website}/privacy-policy` },
  openGraph: { title: "Privacy Policy | LiftCraft Works", description: "Learn how LiftCraft Works handles website enquiry information, technician data and privacy choices.", url: `${LCW_CONTACT.website}/privacy-policy`, siteName: LCW_CONTACT.companyName },
};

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
          <h2 className="text-base font-bold text-lcw-navy">
            1. Website &amp; Enquiry Information
          </h2>
          <p className="mt-2">
            When you submit an enquiry or quotation request through our website, we
            collect your name, contact mobile number, optional email address, site
            location, service requirement, and any optional site photos you attach.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">
            2. LCW Technician Android App
          </h2>
          <p className="mt-2">
            The official LCW Technician mobile application (
            <code>com.liftcraftworks.technician</code>) is intended for authorized
            field engineers, service technicians, and onboarding applicants. The app
            collects and processes:
          </p>

          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>Account &amp; Profile Data:</strong> Full name, mobile number,
              optional email address, employee/technician ID, engineering division
              specializations, and role assignment.
            </li>

            <li>
              <strong>Identity &amp; KYC Verification Documents:</strong> Government ID
              and address documents (such as Aadhaar, PAN, Voter ID, Driving Licence,
              or Utility/Bank proof) and technician profile photos uploaded for
              internal compliance verification.
            </li>

            <li>
              <strong>Location Data (<code>ACCESS_FINE_LOCATION</code> / <code>ACCESS_COARSE_LOCATION</code>):</strong>{' '}
              Foreground GPS coordinates captured strictly when the technician initiates
              a site check-in or check-out event. The app does not track continuous
              background movement outside explicit check-in/check-out actions.
            </li>

            <li>
              <strong>Camera &amp; Media Photos (<code>CAMERA</code> / <code>READ_MEDIA_IMAGES</code>):</strong>{' '}
              Site inspection photographs, before/after service photos, maintenance
              evidence, QR asset nameplate photos, customer sign-offs, and verification
              documents captured or selected by the technician.
            </li>

            <li>
              <strong>Notifications (<code>POST_NOTIFICATIONS</code>):</strong>{' '}
              Used only to alert technicians about assigned jobs, breakdown calls,
              and sync updates.
            </li>

            <li>
              <strong>Offline Operational Cache:</strong> Assigned job records and pending
              field updates are temporarily stored in on-device storage (SQLite) and
              synchronized with central LIFTCRAFT WORKS servers over HTTPS.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">
            3. How We Use Information
          </h2>
          <p className="mt-2">
            Collected details are used to respond to customer enquiries,
            prepare quotations, verify field technician identity, dispatch assigned
            elevator/CCTV/electrical jobs, record verified site attendance, and maintain
            service/AMC history. With your permission, optional website analytics
            are also used to understand website performance.
            LIFTCRAFT WORKS does not sell user data or display
            third-party advertising.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">
            4. Security, Retention &amp; Account Deletion
          </h2>
          <p className="mt-2">
            All API traffic is protected using HTTPS/TLS encryption and token-based
            authentication. Sensitive KYC document identifiers are encrypted using
            application-level AES-256-GCM encryption and masked in UI views, with access
            restricted to authorized compliance personnel and logged in audit trails.
            Technicians and customers may request data correction or account/data
            deletion by contacting us using the details below.
          </p>
        </section>

        <section
          id="cookie-policy"
          className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <h2 className="text-base font-bold text-lcw-navy">
            Cookie and browser storage preferences
          </h2>

          <p className="mt-2">
            We store your privacy choices on this device for up to 180 days.
            Essential website functions and enquiries remain available
            if you reject optional storage.
          </p>

          <ul className="mt-2 list-disc space-y-2 pl-5">
            <li>
              <strong>Necessary storage:</strong> Used to remember your
              privacy preferences and support essential website functions.
            </li>

            <li>
              <strong>Analytics:</strong> With your permission, we use
              Google Analytics 4 (GA4) through Google Tag Manager (GTM)
              and LCW blog visit tracking to understand website usage,
              visitor interactions, traffic sources and website performance.
              Google Analytics may use cookies and device identifiers.
            </li>

            <li>
              <strong>Enquiry attribution:</strong> If enabled, referral
              URLs and campaign parameters may be included with an enquiry.
              Session storage remembers those details during the browser session.
            </li>

            <li>
              <strong>External videos:</strong> If enabled, YouTube content
              loads only when you request playback. The external provider
              may receive connection information and use its own storage.
            </li>

            <li>
              <strong>Advertising and personal information:</strong> Our
              analytics configuration is intended for website measurement,
              not personalized advertising. We do not intentionally send
              customer names, phone numbers, email addresses, passwords,
              PINs or identity documents to Google Analytics.
            </li>
          </ul>

          <p className="mt-3">
            Optional analytics are enabled only after you grant analytics
            consent. You can change or withdraw your preferences at any time.
            Previously transmitted information is not removed by changing
            this preference.
          </p>

          <p className="mt-3">
            Learn more about how Google processes information in its{' '}
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-lcw-blue underline"
            >
              Privacy Policy
            </a>.
          </p>

          <CookieSettingsButton
            className="mt-3 inline-flex rounded-xl border border-lcw-blue px-4 py-2 font-semibold text-lcw-blue hover:bg-blue-50"
          />
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">
            5. Contact
          </h2>
          <p className="mt-2">
            For data correction, account deletion, or privacy questions, contact{' '}
            {LCW_CONTACT.companyName} at{' '}
            <a
              href={LCW_CONTACT.emailHref}
              className="font-semibold text-lcw-blue underline"
            >
              {LCW_CONTACT.email}
            </a>{' '}
            or call {LCW_CONTACT.phone}.
          </p>
        </section>
      </div>
    </div>
  );
}
