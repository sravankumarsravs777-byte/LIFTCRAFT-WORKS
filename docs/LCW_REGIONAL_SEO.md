# LCW regional SEO & CRM publishing workflow

## Strategy and keyword map
Preserve existing URLs and Hyderabad service metadata; add a coverage hub and three region guides, not a separate near-duplicate page for every town or keyword. No fake offices, reviews, or ranking guarantees. Use genuine project details only.

| Search intent | Primary destination |
|---|---|
| lift company / elevator company Hyderabad | /services/elevator-installation |
| home lift / residential elevator Hyderabad | /services/home-elevators |
| lift service / lift maintenance | /services/elevator-maintenance |
| lift repair | /services/elevator-repair-services |
| lift AMC / annual maintenance contract | /services/elevator-amc-services |
| CCTV installation / CC cameras | /services/cctv-camera-installation |
| electrical contractors / electrical installation | /services/electrical-services |
| industrial electrical contractors | /services/industrial-electrical-services |
| best lift company / compare contractors | /service-areas (selection checklist, no unsubstantiated ranking) |
| lift / CCTV / electrical in Kukatpally, KPHB or Hyderabad | /service-areas/hyderabad (regional overview; specialist pages for specific services) |
| Telangana / Warangal service coverage | /service-areas/telangana |
| Andhra Pradesh / Nandyal service coverage | /service-areas/andhra-pradesh |

## Existing evidence and competitor opportunities
The prior GSC baseline (2026-11-30 through 2026-12-27) was 11 clicks, 215 impressions, 5.12% CTR, average position 24.83. This is not a Maps rank. The prior organic competitor snapshot included Pawan Electricals, ConstructionCloud and Justdial for electrical, and LocalRamu, SmartSecures and RadiantSecure for CCTV (see LCW_ADVANCED_SEO_CHECKPOINT.md). Candidate content gaps to validate against fresh SERPs: home lift in an existing house; lift AMC coverage vs repair; CCTV camera coverage and recording; commercial electrical installation scope. These are opportunities, not measured competitor gap counts. Do not repeat paid scans automatically.

## CRM publishing
Use the existing Blog CMS editor, not a new database or integration.
1. Save a draft with a specific genuine customer question (e.g. lift in an existing house, AMC coverage, camera recording, or electrical project scope). Use the appropriate existing category.
2. Write original guidance with real project evidence only; add approved images and descriptive alt text. Link naturally to the relevant primary service and regional guide in the article. Select an available related service in the editor.
3. Set unique slug, focus keyword, title, meta description, social image and canonical (blank for self canonical). Keep draft noindex if exposed. Enable sitemap inclusion only for the final publishable page.
4. Authorized blog.publish role reviews and explicitly publishes. For static export, trigger an approved staging rebuild to create the article URL and regenerate the sitemap. Confirm article and links appear; verify metadata, canonical, indexability and privacy. Production rebuild requires approval.
5. Use GSC for impressions, clicks, query and URL performance. Record GA4 true successful enquiries separately from phone, WhatsApp and quotation clicks. Keep existing consent and analytics unchanged.
6. For CRM SEO Manager changes, verify the generated HTML: the current sitemap reads route exclusions; arbitrary route title/description overrides are not universally wired into static metadata, so do not assume they take effect without verification.

## Release gate
Branch preview only: static build/typecheck/tests, four regional routes, six service destinations, breadcrumbs, canonical/metadata, sitemap, robots/noindex, mobile/desktop presentation. Do not send a production enquiry or deploy main. After separate approval verify production and resubmit sitemap. Only add additional city pages when LCW has distinct useful content, genuine coverage and observed demand.
