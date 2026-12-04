# 06. Public Website Specification (`apps/website`)

- **Domain:** `https://liftcraftworks.com`
- **Stack:** Next.js (App Router), TypeScript, Tailwind CSS
- **Branding:** Strictly follows [00-brand-identity.md](./00-brand-identity.md) (Original LCW logo, `#1A2C43` Navy, `#1E95D0` Blue, `#FFFFFF` White, `#F5F7FA` Light Background)

---

## 1. Required Pages (13 Routes)

| # | Page Title | Route | Division / Purpose |
| :---: | :--- | :--- | :--- |
| 1 | **Home** | `/` | Primary landing page (all 10 required homepage sections below) |
| 2 | **About Us** | `/about` | Company story, engineering standards, safety commitment, 3 business divisions |
| 3 | **Passenger Elevators** | `/services/passenger-elevators` | Commercial & residential passenger lift specs, capacities, CTA to `/quote` |
| 4 | **Home Elevators** | `/services/home-elevators` | Villa & low-pit/shaftless residential lift solutions |
| 5 | **Hospital Elevators** | `/services/hospital-elevators` | Stretcher/bed-compliant, smooth-drive medical lifts |
| 6 | **Goods Elevators** | `/services/goods-elevators` | Heavy-duty freight/industrial lift systems |
| 7 | **Elevator Installation** | `/services/elevator-installation` | Turnkey erection, testing, commissioning & safety certification |
| 8 | **Elevator Maintenance** | `/services/elevator-maintenance` | Preventive AMC, modernization & emergency breakdown support |
| 9 | **CCTV & Security** | `/services/cctv-security` | IP cameras, NVR/DVR, access control & site surveillance systems |
| 10 | **Electrical Services** | `/services/electrical-services` | LT/HT panels, commercial wiring, earthing, backup & safety audits |
| 11 | **Projects / Portfolio** | `/projects` | Completed & featured installations across all 3 divisions (filterable) |
| 12 | **Contact Us** | `/contact` | Office address, phone/email, service hours & quick contact form |
| 13 | **Get a Quote** | `/quote` | Dedicated full-width quote enquiry & image attachment form |

---

## 2. Homepage Requirements (`/`)

The Homepage must include all 10 required elements in a responsive desktop/tablet/mobile layout:
1. **Professional Navigation:** Sticky `#1A2C43` / `#FFFFFF` navbar with Services dropdown (8 service pages), About, Projects, Contact, and `#1E95D0` "Get a Quote" CTA + mobile drawer.
2. **Original Company Logo:** Displayed intact in header and footer without redrawing or replacement.
3. **Premium Hero Section:** High-impact headline covering Lifts & Elevators, CCTV & Security, and Electrical Services with primary CTA ("Get a Quote") and secondary CTA ("Explore Services").
4. **Company Introduction:** Brief executive overview of LIFTCRAFT WORKS (`LCW`) quality and safety standards.
5. **Service Overview:** Interactive cards linking to all 3 divisions and 8 service pages.
6. **Why Choose Us:** Key engineering, safety, AMC reliability, and multi-division value pillars.
7. **Featured Projects:** Highlighted portfolio cards fetched from `GET /api/v1/public/projects`.
8. **Quote Enquiry Form:** Embedded quote form right on the homepage (matching `/quote`).
9. **Contact Details:** Phone, email, service coverage locations, and business hours.
10. **Responsive Mobile Layout:** Verified across mobile (360px+), tablet, and desktop breakpoints.

---

## 3. Quote Enquiry Form & Central CRM Integration

### Form Fields
| Field | Type | Required | Validation |
| :--- | :--- | :---: | :--- |
| **Customer Name** | Text | Yes | 2–100 chars, trimmed |
| **Mobile Number** | Tel | Yes | Validated Indian/E.164 mobile format |
| **Email** | Email | Optional | Valid RFC email if provided |
| **Service Category** | Select | Yes | Maps to `serviceCategory` enum (8 services) |
| **Location** | Text | Yes | City/Area/Site location (2–200 chars) |
| **Project Description** | Textarea | Yes | Scope details (10–2000 chars) |
| **Optional Images** | File Upload | Optional | Up to 5 images (`image/jpeg`, `image/png`, `image/webp`, max 5 MB each) |

### Submission, Security & CRM Sync Flow
1. **Spam Protection:** Server-side IP rate limiting (e.g., max 5 submissions/15 min per IP), hidden honeypot field, and optional Cloudflare Turnstile verification.
2. **Secure File Upload:** Images upload through `POST /api/v1/public/uploads/enquiry-image` with server-side magic-byte inspection, MIME allowlist, size limit, and randomized object keys (never executing or trusting client filenames).
3. **Central Backend Intake (`POST /api/v1/public/enquiries`):**
   - Performs NestJS `ValidationPipe` DTO validation.
   - Generates unique atomic **Enquiry ID** (`LCW-ENQ-0001`, etc.) and returns it to the customer confirmation view.
   - Saves to MongoDB `enquiries` with `source = 'WEBSITE'` and `leadStatus = 'NEW'`.
   - Emits a `NEW_ENQUIRY` notification so the new enquiry **automatically appears in CRM** (`apps/crm/enquiries` & Dashboard).
