# LCW manual refresh staging QA

Scope: website, CRM, technician Android, Worker, MongoDB Atlas, Supabase Storage and Cloudflare Pages. Do not merge the older draft PR #6 blindly; this branch is based on the more recent `deploy/crm-cloudflare-only` commit with stronger storage/technician guards.

## API policy
- No periodic technician sync, automatic reconnect sync, background retries or blog view write.
- Initial public/page/session data and explicit actions (login/signup, submit, search, change filter/page, upload, save, retry) may call the API.
- Android read refresh occurs on pull-to-refresh or Sync Now. Save actions push queued changes without pulling unrelated data. Offline queues stay local until explicit retry/refresh.
- Verification Refresh button performs one status request; startup displays cached status.
- CRM Refresh dashboard and Refresh counts buttons explicitly request current data. Global search filters module links locally; record searches require Enter or the Search CRM records button (no debounce requests while typing). Opening notification panel remains user-initiated. Browser reload remains supported.
- Public website CMS responses are cached in the current browser tab after successful fetch; manual browser reload gets a new cache. Failed data is not cached.
- Authentication refresh triggered by a user request's 401 remains necessary; it is not polling.

## Release gate
1. Verify CI (build, typecheck, monorepo tests, Worker tests). Never claim an APK is built until an Android build succeeds.
2. Deploy staging Worker only, with staging MongoDB database and valid Supabase credentials. Verify health/ready, CORS for staging Pages, API endpoint environment, login/signup and validation.
3. Deploy website and CRM with staging API URL to stable staging aliases. In DevTools Network, leave each page idle for at least 20 minutes, background/foreground and reconnect. Confirm no unsolicited requests; verify manual refresh and normal action traffic.
4. Test public media upload/download/delete on explicitly labelled staging test files; ensure unauthenticated access to private KYC and operation objects is rejected. Do not change production bucket policies or delete existing objects.
5. Submit an explicitly labelled staging enquiry; verify MongoDB persistence and CRM mapping/optional fields.
6. Build and install staging Android APK; verify no auto requests on launch/reconnect/background; check manual sync and offline queue preservation, login/signup, verification status, push-only saves. Test old APK upgrade (scheduled legacy jobs must be inert).
7. Production API custom host/DNS must be verified separately. Never publish or reroute production until staging validation succeeds. Rollback: revert this isolated change or redeploy last known-good version; never delete databases or buckets.
