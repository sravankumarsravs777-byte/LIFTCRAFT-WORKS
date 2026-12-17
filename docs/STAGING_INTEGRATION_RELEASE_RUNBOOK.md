# LCW Staging Integration & Release Runbook

## Objective

The staging Website, CRM, Cloudflare Worker API, Technician Android APK, MongoDB database, and Supabase Storage must operate as one isolated staging system. No staging client may read or write production data.

## Target architecture

```text
Staging Website (Cloudflare Pages: lcw-website, branch: staging) ----+
Staging CRM (Cloudflare Pages: lcw-crm, branch: staging) ------------+--> Staging Worker
Technician Android debug APK ---------------------------------------+    lcw-api-worker-staging
                                                                          |
                                                +-------------------------+----------------------+
                                                |                                                |
                                      MongoDB Atlas: lcw_staging                  Supabase staging project
                                                                                  public: lcw-public-media
                                                                                  private: lcw-private-documents
```

## Canonical staging endpoints

- API base: `https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1`
- Website preview: `https://staging.lcw-website.pages.dev`
- CRM preview: `https://staging.lcw-crm.pages.dev`
- Database name: `lcw_staging`
- Supabase project: `LCW Media Storage India` (project ref `oddqlkwpeooqavphbtwd`; confirm it remains the designated staging project before any production migration).

## Current live staging snapshot (2026-12-17)

Read-only Cloudflare inspection found the staging Worker exists and is deployed, with its workers.dev endpoint and MongoPoolDO binding. The six required secret binding names are present. The deployed Worker settings still report `STORAGE_DRIVER=r2`, however, so the live Worker has not yet adopted the Supabase migration code. The secret names being present does not prove their values point to the intended staging project; do not reveal or print secret values. Redeploy the validated PR revision and then verify runtime readiness and Storage operations.

The live Worker settings also previously included localhost origins in staging CORS. The repository staging config has now been tightened to the two staging Pages origins only; this change takes effect only after the next successful Worker deployment.

Cloudflare Pages inspection confirms both projects have production branch `main` and the custom production domains are attached. Recent automatic deployments from `fix/worker-deploy-pipeline` are preview deployments with unique hash URLs, not the stable `staging.lcw-website.pages.dev` / `staging.lcw-crm.pages.dev` aliases. Use the repository's manual staging deployment workflows to publish the tested build to branch `staging`; do not treat arbitrary PR preview URLs as the canonical staging environment because their origins are not in the staging Worker CORS allowlist.

## Environment isolation rules

1. Website and CRM static builds must receive `NEXT_PUBLIC_API_BASE_URL` for the selected environment at build time. Staging builds use the staging Worker URL; production builds use `https://api.liftcraftworks.in/api/v1`.
2. Technician debug builds default to the staging Worker URL. Release builds default to production. A previously saved API URL in secure storage overrides the default; QA must clear app data or reset the saved API endpoint before validating a fresh staging APK.
3. Staging Worker vars must use `NODE_ENV=staging`, `MONGODB_DB_NAME=lcw_staging`, staging Website/CRM CORS origins, and `STORAGE_DRIVER=supabase`.
4. Staging Worker secrets must be independently configured: `MONGODB_URI` (staging-scoped Atlas user), `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `KYC_ENCRYPTION_KEY`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY`. Never copy production secrets into staging or expose Supabase secret/service-role keys in website, CRM, or APK builds.
5. The staging Supabase public bucket accepts the agreed CMS types (JPEG, PNG, WebP, AVIF, MP4, WebM, PDF); private KYC bucket remains private. App upload limit must not exceed the Supabase plan/bucket limit (currently 50 MB global/bucket limit).
6. No production DNS, production Worker, production database, production storage, or Render service changes are part of staging validation.

## Implementation gates

### Gate A — source and CI
- Confirm PR #6 changes are based on the intended deployment branch and resolve merge conflicts without overwriting unrelated branch work.
- Run install, workspace build, TypeScript checks, and all workspace tests.
- Verify Worker tests cover health, CORS, CRM auth, technician auth, public media access denial for private KYC, upload MIME validation, and Supabase storage behavior.
- Do not merge while CI is red, stale, or missing.

### Gate B — staging secrets and Worker
- Configure the six staging-only secrets on the Cloudflare Worker environment.
- Deploy with `wrangler deploy --env staging` only after Gate A passes.
- Verify `/api/v1/health` returns healthy.
- Verify `/api/v1/health/ready` confirms MongoDB connectivity and reports `lcw_staging`.
- Check Worker logs for configuration, auth, database, and Storage errors. Never log secret values.

### Gate C — Website and CRM
- Build/deploy both Pages projects using the staging environment and staging API base URL.
- Inspect generated static output for localhost, production API, or legacy backend URLs.
- Browser-test Website enquiry submission and image upload.
- Browser-test CRM login, token refresh, `/auth/me`, list/search/pagination, create/update operations, and CMS media upload/download/delete.
- Confirm browser requests target only the staging Worker.

### Gate D — Technician APK
- Build a fresh debug APK from the validated commit after the Worker is deployed.
- Uninstall the old app or clear app data to remove any saved API endpoint override and stale auth tokens.
- Install the APK on a physical Android device and verify its configured API URL is the staging Worker.
- Test registration, login, refresh, profile, job read/update, attendance/check-in if enabled, KYC upload, private KYC retrieval/authorization, offline retry/sync, logout, and session expiry.
- Verify mandatory mobile number is exactly 10 digits and emergency contact is optional, as specified.
- Do not distribute a production release APK until the production gate is separately approved and tested.

### Gate E — end-to-end acceptance
- Submit one unique test enquiry from Website and confirm it appears in staging CRM.
- Create/update one staging CRM record and verify the same record is visible to the authorized Technician workflow where applicable.
- Upload one public media test file and confirm public retrieval.
- Upload one KYC test file and confirm only authorized private retrieval works; public endpoint must return not found/deny access.
- Confirm no staging records or objects are written to production.
- Capture request IDs, test outcomes, build SHA, APK artifact SHA-256, deployment IDs, and rollback reference.

## Production release gate (not yet authorized by this runbook)

Production is a separate controlled release. Before production:
- Re-run CI on the exact release commit.
- Verify production-specific Worker secrets, Atlas user/database, Supabase project/buckets, CORS origins, Pages environment variables, domain/custom-domain binding, rate limits, backup/restore and rollback.
- Deploy Worker first, run readiness and smoke tests, then deploy Website/CRM, then create and validate production APK.
- Keep previous stable deployment and rollback instructions available.
- Do not delete Render or disable the NestJS rollback target until production cutover is verified and a rollback window has passed.

## Known risks to track

- PR #6 was previously reported as `mergeable_state=dirty`; inspect and resolve conflicts before merge.
- CI originally only listened to PRs targeting `main`, so PR #6 targeting `deploy/crm-cloudflare-only` did not get the expected checks. Workflow branch filters have been expanded; verify the new run is green.
- Technician API client previously defaulted debug builds to `10.0.2.2:4000`; it now defaults to staging. Secure-storage overrides can still point to an old endpoint.
- Supabase Free plan's 50 MB global limit must remain aligned with frontend and Worker upload validation.
- Worker Free plan CPU limits may affect password hashing/auth flows; validate on the deployed staging runtime rather than relying only on local tests.
- A green build does not prove login, storage, private KYC authorization, or APK runtime behavior. Those require deployed integration tests.
