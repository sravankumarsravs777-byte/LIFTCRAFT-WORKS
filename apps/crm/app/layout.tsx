import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '../components/ui/ToastProvider';
import { AuthProvider } from '../hooks/useAuth';

export const metadata: Metadata = {
  title: 'LIFTCRAFT WORKS CRM',
  description: 'LIFTCRAFT WORKS (LCW) Enterprise Operations & Field Service CRM',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-lcw-bg font-sans text-lcw-text antialiased">
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
