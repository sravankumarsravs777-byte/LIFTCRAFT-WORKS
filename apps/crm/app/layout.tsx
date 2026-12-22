import type { Metadata } from 'next';
import { LCW_BRAND } from '@lcw/shared';
import './globals.css';
import { ToastProvider } from '../components/ui/ToastProvider';
import { AuthProvider } from '../hooks/useAuth';
import { WorkspaceProvider } from '../hooks/useWorkspace';

export const metadata: Metadata = {
  title: 'LIFTCRAFT WORKS CRM',
  description: 'LIFTCRAFT WORKS (LCW) Enterprise Operations & Field Service CRM',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: LCW_BRAND.ASSETS.FAVICON, type: 'image/png', sizes: '64x64' },
    ],
    apple: [
      { url: LCW_BRAND.ASSETS.APP_ICON, type: 'image/png', sizes: '512x512' },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-lcw-bg font-sans text-lcw-text antialiased">
        <AuthProvider>
          <WorkspaceProvider><ToastProvider>{children}</ToastProvider></WorkspaceProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
