import type { Metadata } from 'next';
import '../styles/globals.css';
import { FloatingContactButtons } from '../components/FloatingContactButtons';
import { Footer } from '../components/Footer';
import { Navbar } from '../components/Navbar';

export const metadata: Metadata = {
  title:
    'LIFTCRAFT WORKS | Lifts & Elevators, CCTV & Security, Electrical Services',
  description:
    'LIFTCRAFT WORKS (LCW) provides engineered Passenger, Home, Hospital & Goods Elevators, Installation & AMC Maintenance, CCTV & Security Systems, and Electrical Services.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-lcw-bg font-sans text-lcw-navy antialiased">
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer />
        <FloatingContactButtons />
      </body>
    </html>
  );
}
