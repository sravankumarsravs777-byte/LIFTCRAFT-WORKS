import type { Metadata } from 'next';
import { LCW_CONTACT } from '../lib/contact-config';
import HomePageClient from './HomePageClient';

export const metadata: Metadata = {
  alternates: { canonical: LCW_CONTACT.website },
};

export default function HomePage() {
  return <HomePageClient />;
}