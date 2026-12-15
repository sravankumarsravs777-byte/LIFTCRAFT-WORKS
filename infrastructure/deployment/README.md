# LIFTCRAFT WORKS Infrastructure & Deployment Notes

See [docs/deployment.md](../../docs/deployment.md) for the complete production environment checklist, secret generation, backups, and release APK signing instructions.

## Quick Verification Scripts
- **All Workspaces (Lint, Build, Typecheck, Unit, E2E):**
  ```powershell
  powershell -File infrastructure/scripts/verify-all.ps1
  ```
- **Worker staging dry-run:**
  ```powershell
  pnpm --filter @lcw/worker exec wrangler deploy --env staging --dry-run
  ```
- **Staging API readiness probe:**
  ```powershell
  curl.exe -fsS https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/health/ready
  ```
