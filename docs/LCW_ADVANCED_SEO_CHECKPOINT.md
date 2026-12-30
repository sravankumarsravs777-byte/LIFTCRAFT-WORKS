# LCW Advanced Website SEO — staging checkpoint (2026-12-30)

## First-party baseline
GSC Wizard live Google Search Console API, domain property, web, 2026-11-30 to 2026-12-27: 11 clicks, 215 impressions, CTR 5.12%, average position 24.83. Very small samples; average positions are not live SERP rankings. 57 URLs submitted in sitemap on Dec 28 (0 errors and warnings; not an indexed count).

## Priority keyword-to-page map
One primary intent per page; retain existing routes. India-wide estimated exact query volumes from prior OpenSEO research, not city-only demand. Unknown values are not zero.

| Target | Page | Priority | India est. monthly volume | GSC page impressions |
|---|---|---|---:|---:|
| electrical contractors Hyderabad | /services/electrical-services | P1 | 2400 | 6 |
| CCTV installation Hyderabad | /services/cctv-camera-installation | P1 | 390 | not reported |
| home elevators in Hyderabad | /services/home-elevators | P1 | 210 | 28 |
| lift maintenance Hyderabad | /services/elevator-maintenance | P1 | 10 | 35 |
| lift repair Hyderabad | /services/elevator-repair-services | P1 | 20 | 2 |
| lift AMC Hyderabad | /services/elevator-amc-services | P1 | 20 | 6 |
| industrial electrical contractors in Hyderabad | /services/industrial-electrical-services | P1 | 20 | 4 |
| passenger lifts in Hyderabad | /services/passenger-elevators | P2 | unknown | 19 |
| warehouse/goods lifts Hyderabad | /services/goods-elevators | P2 | unknown | 13 |
| hospital lift solutions | /services/hospital-elevators | P2 | unknown | 17 |
| lift installation Hyderabad | /services/elevator-installation | P2 | unknown | not reported |
| access control systems Hyderabad | /services/access-control-systems | P2 | unknown | 6 |
| lift modernization | /services/elevator-modernization | P2 | unknown | 10 |
| integrated building AMC | /amc-services | P2 | unknown | 2 |
| LiftCraft Works branded | / | P1 | unknown | 24 |

Existing local-service-copy.ts already maps these distinct intents in title/description/heading/intro. Preserve copy and URL slugs; no duplicate thin city pages. Electrical and CCTV demand is high relative to the other sampled terms but estimates are not forecasts. Prior organic competitor snapshot: constructioncloud.in, justdial.com, pawanelectricals.in (electrical); localramu.com, smartsecures.com, radiantsecure.com (CCTV); not verified Maps rankings.

## Changes
- Add unique page metadata and canonicals where missing; /about-us shares /about canonical and is omitted from sitemap.
- Sitemap deduplicates and omits project fragment URLs and unreliable synthetic last-modified dates; retains CMS index/sitemap exclusions and public blog posts.
- Stable schema entity links and safe JSON-LD serialization; correct absolute CMS images; retain verified coverage/hours.
- Relevant footer/AMC internal links; do not change form, GTM, consent, CRM/API integration or premium layout.
- GBP owner settings checked: Lift Service + security/electrical categories; 9–20 daily; phone and WhatsApp set; 19 service areas; edits pending. No live edits or fabricated location/review.

## Release gate
Preview only: check production remains untouched, build/typecheck/test and Cloudflare preview, inspect HTML metadata/canonicals, schema, staging noindex, internal links, sitemap. Test tracking with consent allowed/denied and no production enquiry. Production merge requires separate approval. Monitor GSC after deployment; no guaranteed ranking.
