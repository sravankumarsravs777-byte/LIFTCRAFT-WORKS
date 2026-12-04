import type { Metadata } from 'next';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'LIFTCRAFT WORKS | Lifts, CCTV & Electrical Services',
  description:
    'LIFTCRAFT WORKS (LCW) — Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-lcw-bg text-lcw-navy antialiased">
        {children}
      </body>
    </html>
  );
}
