
import type { Metadata } from 'next';
import { LCW_BRAND } from '@lcw/shared';
import '../styles/globals.css';
import { BackToTopButton } from '../components/BackToTopButton';
import { FloatingContactButtons } from '../components/FloatingContactButtons';
import { Footer } from '../components/Footer';
import {
  getLocalBusinessSchema,
  getOrganizationSchema,
  JsonLd,
} from '../components/JsonLd';
import { ManagedPageContent } from '../components/CmsPageSections';
import { Navbar } from '../components/Navbar';
import { CookieConsentBanner } from '../components/CookieConsent';
import { GoogleAnalytics } from '../components/GoogleAnalytics';
import { LCW_CONTACT } from '../lib/contact-config';

export const metadata: Metadata = {
  metadataBase: new URL(LCW_CONTACT.website),
  ...(process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true' ? { robots: { index: false, follow: false } } : {}),
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: LCW_BRAND.ASSETS.FAVICON, type: 'image/png', sizes: '64x64' },
    ],
    apple: [
      { url: LCW_BRAND.ASSETS.APP_ICON, type: 'image/png', sizes: '512x512' },
    ],
  },
  title:
    'Lifts, CCTV & Electrical in Hyderabad | LiftCraft Works',
  description:
    'Lift installation, repair, AMC, CCTV cameras and electrical services in Hyderabad, Telangana and Andhra Pradesh. Request a quote from LiftCraft Works.',
  openGraph: {
    type: 'website',
    siteName: LCW_CONTACT.companyName,
    url: LCW_CONTACT.website,
    title:
      'Lifts, CCTV & Electrical in Hyderabad | LiftCraft Works',
    description:
      'Home and commercial lift installation, repairs, maintenance, CCTV and electrical services in Hyderabad, Telangana and Andhra Pradesh.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'LIFTCRAFT WORKS | Lifts, CCTV & Electrical Services',
    description:
      'Integrated Elevator, CCTV & Electrical Solutions in Hyderabad, Telangana & Andhra Pradesh.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-lcw-bg font-sans text-lcw-navy antialiased">
        <JsonLd data={getOrganizationSchema()} />
        <JsonLd data={getLocalBusinessSchema()} />
        <Navbar />
        <main className="flex-1"><ManagedPageContent>{children}</ManagedPageContent></main>
        <Footer />
        <FloatingContactButtons />
        <BackToTopButton />
        <CookieConsentBanner />
        <GoogleAnalytics />
      </body>
    </html>
  );
}
