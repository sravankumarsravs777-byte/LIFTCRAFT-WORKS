# LIFTCRAFT WORKS Infrastructure & Deployment Notes

See [docs/deployment.md](../../docs/deployment.md) for the complete production environment checklist, secret generation, backups, and release APK signing instructions.

## Quick Verification Scripts
- **All Workspaces (Lint, Build, Typecheck, Unit, E2E):**
  ```powershell
  powershell -File infrastructure/scripts/verify-all.ps1
  ```
- **API Readiness Probe:**
  ```powershell
  curl.exe -fsS http://localhost:4000/api/v1/health/ready
  ```
