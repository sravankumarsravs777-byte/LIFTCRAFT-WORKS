import { LCW_BRAND } from '@lcw/shared';

const PHONE_E164 = '+919440409484';
const PHONE_DISPLAY = '+91 94404 09484';
const WHATSAPP_DIGITS = '919440409484';
const WHATSAPP_PREFILL_MESSAGE =
  'Hello LIFTCRAFT WORKS, I would like to enquire about your Elevator, CCTV Security or Electrical services. Please share more details.';

const configuredEmail =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || 'contact@liftcraftworks.in';

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
const websiteUrl =
  configuredSiteUrl && !configuredSiteUrl.includes('localhost')
    ? configuredSiteUrl.replace(/\/+$/, '')
    : 'https://liftcraftworks.in';

export const LCW_CONTACT = {
  companyName: LCW_BRAND.COMPANY_NAME,
  shortName: LCW_BRAND.SHORT_NAME,
  address: 'Hyderabad, Telangana, India',
  phone: PHONE_DISPLAY,
  phoneHref: `tel:${PHONE_E164}`,
  whatsappNumber: WHATSAPP_DIGITS,
  whatsappDisplay: PHONE_DISPLAY,
  whatsappBaseUrl: `https://wa.me/${WHATSAPP_DIGITS}`,
  whatsappMessage: WHATSAPP_PREFILL_MESSAGE,
  whatsappHref: `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(
    WHATSAPP_PREFILL_MESSAGE,
  )}`,
  email: configuredEmail,
  emailHref: `mailto:${configuredEmail}`,
  website: websiteUrl,
  websiteHost: websiteUrl.replace(/^https?:\/\//, ''),
  hours: 'Monday – Saturday: 9:00 AM – 6:30 PM',
  amcNote: 'Emergency breakdown support available for active AMC customers',
} as const;
