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
  DOMAINS: {
    WEBSITE: 'https://liftcraftworks.com',
    CRM: 'https://crm.liftcraftworks.com',
    API: 'https://api.liftcraftworks.com',
  },
} as const;
