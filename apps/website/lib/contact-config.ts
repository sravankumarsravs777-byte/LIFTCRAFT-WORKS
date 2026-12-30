import { LCW_BRAND } from '@lcw/shared';

const PHONE_E164 = '+919440409484';
const PHONE_DISPLAY = '+91 94404 09484';
const WHATSAPP_DIGITS = '919440409484';
const WHATSAPP_PREFILL_MESSAGE =
  'Hello LIFTCRAFT WORKS, I would like to enquire about your Elevator, CCTV Security or Electrical services. Please share more details.';

const configuredEmail =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || LCW_BRAND.CONTACT.EMAIL;

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
const websiteUrl =
  configuredSiteUrl && !configuredSiteUrl.includes('localhost')
    ? configuredSiteUrl.replace(/\/+$/, '')
    : LCW_BRAND.DOMAINS.WEBSITE;

export const LCW_CONTACT = {
  companyName: LCW_BRAND.COMPANY_NAME,
  shortName: LCW_BRAND.SHORT_NAME,
  address: 'KPHB, Kukatpally, Hyderabad, Telangana – 500072, India',
  serviceArea: 'Telangana & Andhra Pradesh',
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
  mapsUrl: 'https://maps.google.com/maps?cid=458717193134444649',
  hours: 'Monday – Sunday: 9:00 AM – 8:00 PM',
  supportHours: '24/7 customer call & response support',
  amcNote: 'Emergency breakdown support available for active AMC customers',
} as const;
