# Full monorepo verification script (Windows PowerShell)
$ErrorActionPreference = 'Stop'

Write-Host '1/5 Running Android ESLint...'
pnpm --filter @lcw/technician-android run lint
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '2/5 Running workspace build...'
pnpm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '3/5 Running workspace typecheck...'
pnpm run typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '4/5 Running workspace unit tests...'
pnpm run test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '5/5 Running backend E2E security & integration tests...'
pnpm --filter @lcw/api run test:e2e
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host 'All LIFTCRAFT WORKS verification checks passed!'
