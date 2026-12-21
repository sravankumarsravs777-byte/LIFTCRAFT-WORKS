/**
 * Official LIFTCRAFT WORKS (LCW) brand identity constants.
 * Strictly preserve the original supplied logo and these exact four colors.
 */
export const LCW_BRAND = {
  COMPANY_NAME: 'LIFTCRAFT WORKS',
  SHORT_NAME: 'LCW',
  DIVISIONS: [
    'Lifts & Elevators',
    'CCTV & Security Systems',
    'Electrical Services',
  ] as const,
  COLORS: {
    PRIMARY_NAVY: '#1A2C43',
    SECONDARY_BLUE: '#1E95D0',
    WHITE: '#FFFFFF',
    LIGHT_BACKGROUND: '#F5F7FA',
    TEXT_PRIMARY: '#1A2C43',
    TEXT_BODY: '#334155',
    TEXT_MUTED: '#64748B',
    BORDER_SUBTLE: '#E2E8F0',
  },
  PDF_COLORS: {
    NAVY: '#071A32',
    PRIMARY_BLUE: '#078BD0',
    LIGHT_BLUE: '#EAF4FC',
    WHITE: '#FFFFFF',
    GREY: '#667085',
  },
  CONTACT: {
    MOBILE: '+91 9440409484',
    MOBILE_DISPLAY: '+91 94404 09484',
    EMAIL: 'contact@liftcraftworks.in',
    WEBSITE: 'liftcraftworks.in',
    OFFICE_ADDRESS: 'H.No. 2-18/45, Road No. 5, Kukatpally, Hyderabad - 500072, Telangana.',
    DIVISIONS_TAGLINE: 'ELEVATORS | SECURITY | ELECTRICAL',
    ENGINEERING_TAGLINE: 'ENGINEERING \u2022 SERVICE \u2022 TRUST',
  },
  ASSETS: {
    ORIGINAL_LOGO: '/brand/lcw-logo-original.png',
    HORIZONTAL_LOGO: '/brand/lcw-logo-horizontal.png',
    SYMBOL_LOGO: '/brand/lcw-logo-symbol.png',
    FAVICON: '/brand/lcw-favicon.png',
    APP_ICON: '/brand/lcw-app-icon.png',
    LOADER_LOTTIE: '/brand/lcw-logo-loader.json',
    LOADER_WEBP: '/brand/lcw-logo-loader.webp',
    LOADER_WEBP_DARK: '/brand/lcw-logo-loader-on-dark.webp',
    LOADER_GIF: '/brand/lcw-logo-loader.gif',
    STATIC_LOGO: '/brand/lcw-logo-static.png',
    STATIC_LOGO_DARK: '/brand/lcw-logo-static-on-dark.png',
  },
  WATERMARK_OPACITY: {
    WEBSITE: 0.04,
    CRM_DASHBOARD: 0.05,
    LOGIN: 0.06,
    PDF: 0.04,
  },
  DOMAINS: {
    WEBSITE: 'https://liftcraftworks.in',
    CRM: 'https://crm.liftcraftworks.in',
  },
} as const;
