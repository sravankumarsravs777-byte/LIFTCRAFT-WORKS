# LIFTCRAFT WORKS — Website Contact Details Update Report

**Date:** 2026-12-04  
**Target Application:** `apps/website` (`@lcw/website`)  
**Scope:** Centralized contact configuration, 4-column footer update, floating WhatsApp & Phone integrations, and removal of all `+91 90000 00000` placeholder contact numbers. No changes were made to `apps/crm`, `apps/technician-android`, or `/brand/lcw-logo.png`.

---

## 1. Centralized Contact Configuration Summary

Created a single source of truth at `apps/website/lib/contact-config.ts` (`LCW_CONTACT`), re-exported cleanly via `COMPANY_CONTACT` in `apps/website/lib/services-data.ts`:

- **Company Name:** `LIFTCRAFT WORKS` (`LCW`)
- **Phone Display & `tel:` Link:** `+91 94404 09484` → `tel:+919440409484`
- **WhatsApp Display & Pre-filled Link:** `+91 94404 09484` (`919440409484`) → `https://wa.me/919440409484?text=Hello%20LIFTCRAFT%20WORKS%2C%20I%20would%20like%20to%20enquire%20about%20your%20Elevator%2C%20CCTV%20Security%20or%20Electrical%20services.%20Please%20share%20more%20details.`
- **Address:** `Hyderabad, Telangana, India`
- **Configurable Email:** `process.env.NEXT_PUBLIC_CONTACT_EMAIL` (defaults cleanly to existing `info@liftcraftworks.com` until an official override is configured)
- **Website Domain:** `process.env.NEXT_PUBLIC_SITE_URL` when configured to a non-localhost production host, falling back to the documented project domain `https://liftcraftworks.com`
- **Business Hours:** `Monday – Saturday: 9:00 AM – 6:30 PM` (removed unverified `24/7` SLA wording from footer, homepage card, and FAQ while keeping factual AMC breakdown support descriptions)

---

## 2. Updated Files (`apps/website`)

- `apps/website/lib/contact-config.ts` — Created centralized `LCW_CONTACT` configuration object with phone, WhatsApp URL & pre-filled enquiry text, email, domain, address, and business hours.
- `apps/website/lib/services-data.ts` — Replaced old `+91 90000 00000` `COMPANY_CONTACT` object with re-export of `LCW_CONTACT`.
- `apps/website/components/Footer.tsx` — Updated 4-column desktop / stacked mobile footer (`#1A2C43` navy, `#1E95D0` blue accents, `#FFFFFF` text, original `BrandLogo`) with Company + divisions, Quick Navigation, all 8 Our Services links, and Contact Details (Company, Hyderabad address, Phone link, WhatsApp link, configurable Email link, Website link, Business Hours).
- `apps/website/components/FloatingContactButtons.tsx` — Bound circular WhatsApp (`wa.me/919440409484?text=...`) and Phone (`tel:+919440409484`) actions directly to `LCW_CONTACT` with accessible `aria-label` attributes (`#1A2C43` / `#1E95D0` hover palette).
- `apps/website/app/page.tsx` — Replaced `COMPANY_CONTACT` / `24/7 AMC` text with centralized `LCW_CONTACT` bindings (Address, Phone, WhatsApp, Email, Business Hours) and verified `"AMC Support"` wording.
- `apps/website/app/contact/page.tsx` — Updated Direct Contact panel to use `LCW_CONTACT` with clickable Phone, WhatsApp, Email, Website, Address, and Business Hours.
- `apps/website/app/quote/page.tsx` — Added direct Call & WhatsApp quick assistance actions using `LCW_CONTACT`.
- `apps/website/components/FaqAccordion.tsx` — Replaced unverified `24/7` wording with factual emergency breakdown support for active AMC customers.
- `docs/contact-details-update-report.md` — Created this validation & change report.

---

## 3. Validation Results

| Check | Scope | Result | Details |
| :--- | :--- | :--- | :--- |
| Placeholder Number Sweep | Entire `apps/website` (excluding `.next` / `node_modules`) | **Passed** | `0` remaining matches for `90000`; all contact links trace to `apps/website/lib/contact-config.ts` |
| TypeScript Check | `pnpm --filter @lcw/website run typecheck` | **Passed** | `tsc --noEmit` exited `0` (`0` errors) |
| Production Build | `pnpm --filter @lcw/website run build` | **Passed** | Next.js `15.5.29` built all `16/16` static pages across all `13` routes (`0` errors/warnings) |
| Live Link Verification (`http://localhost:3000`) | `/`, `/contact`, `/quote`, `/about`, `/projects`, `/services/passenger-elevators` | **Passed** | All returned HTTP `200`, `hasOld90000=false`, live `tel:+919440409484` & `https://wa.me/919440409484?text=...` links present on every page |
| Live Browser Responsive Click-Through | Chrome DevTools MCP | **Not Verified** | Chrome remote debugging was unavailable earlier (`DevToolsActivePort` missing); footer/floating visual layout should be reviewed directly at `http://localhost:3000` |
