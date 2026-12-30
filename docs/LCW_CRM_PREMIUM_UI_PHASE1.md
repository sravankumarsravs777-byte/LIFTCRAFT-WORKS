# LCW premium CRM — Phase 1 staging checkpoint

Base: PR #17 (manual SEO control center); this stacked change is for staging only. Production release requires a separate approval.

## Audit and decisions
- Existing dashboard was 1,400+ lines with up to 8 automatic API requests plus shell counters. It displayed fallback zero values even before some data was available, and contained overlapping hero, repeated quick actions, launcher and densely nested cards.
- Reviewed representative screens: customers, enquiries, quotations, projects, finance, technicians, materials, documents, CMS, blog CMS, SEO, reports and employees. They share CrmShell; most use DataTable and Modal. Existing forms, business rules and endpoints are not rewritten in this phase.
- Use light surfaces, restrained LCW blue actions, compact navigation, normal-case labels, accessible focus, mobile table cards, no decorative dashboard hero/watermark. PDF watermark is not changed.
- Dashboard starts with unavailable (—) values, not fake zeros. Explicit Refresh overview uses the existing dashboard summary endpoint. Each optional enquiry or quotation sample is manually loaded with its existing bounded list API and labelled as a sample, not an overall business rate. Priority actions and links still lead to the full workflow. Specialized invoice/technician/AMC lists are available in their own existing modules; do not preload them on the dashboard.
- Shared shell no longer fetches notification/dashboard counters on mount; explicit profile-menu refresh retains the functionality on applicable pages. Existing authentication session checks, notification opening, and individual modules' existing fetch behavior are preserved. Dashboard and SEO do not add automatic report requests.
- Existing roles/permissions preserved; dashboard cards/links gated by respective read/write permissions. No server, package, database, API, website or Android changes.

## Validation
Run CI install/build/typecheck/workspace tests. Then use authenticated staging to check overview, missing/zero values, summary refresh, sales sample requests, read/write roles, notification/profile menus, mobile drawer and mobile table layout. Compare CRM pages with production and verify quotation/invoice/CRM publishing functionality. No production records changed for this checkpoint.
