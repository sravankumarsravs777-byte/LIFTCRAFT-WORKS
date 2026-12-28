# Premium redesign checkpoint

This branch is based on the verified production `main` source, not the divergent legacy staging branch. It is a **preview/checkpoint**, not approved for production until the media gate and browser QA pass.

## Service media

The six core service cards and their detail pages share a local carousel manifest. A single existing service image is displayed if the three approved assets have not yet been imported. No missing-image requests or background CMS calls are made by the carousel.

Download the 18 approved original PNGs from the LCW conversation/Library into one folder, keeping their original filenames. Then install the repository dependencies and run from `apps/website`:

```sh
node scripts/import-service-media.cjs /path/to/approved-originals
node scripts/update-service-media.cjs --strict
```

The importer validates presence, landscape dimensions and duplicate hashes before converting the originals to WebP. It writes 18 files under `public/images/services/<slug>/[1-3].webp` and updates the checked-in manifest. Commit the WebP assets and the manifest together. The strict gate must report 18/18.

## Gallery

The homepage no longer reuses service or hero stock photos as gallery entries. CRM-published project media remains prioritized, with filters and the photo/video lightbox. Distinct Indian installation reference photography can be published through the existing gallery CMS fields, with proper rights and reference labels; real LCW project photos must be actual authorized LCW work. Do not add service slider photos here. Source-level duplicate filtering is not a byte-level audit of CMS content.

## Release gate

1. Typecheck and run a full static website build.
2. Confirm 18/18 optimized service images and unique gallery media.
3. Inspect desktop and mobile, four-second auto advance, dots, swipe, pause, reduced motion, gallery filters/lightbox and all enquiry paths. Confirm no polling or background API requests were added.
4. Deploy to the existing staging website via the manual website workflow from this branch and ask for approval. Do not deploy or merge to production until that approval.
