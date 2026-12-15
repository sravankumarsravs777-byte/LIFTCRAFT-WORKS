# LIFTCRAFT WORKS (LCW)

Integrated monorepo business platform for **LIFTCRAFT WORKS** across all three business divisions:
1. **Lifts & Elevators**
2. **CCTV & Security Systems**
3. **Electrical Services**

## Monorepo Layout

```text
LIFTCRAFT-WORKS/
├── apps/
│   ├── website/             # Public Website (Next.js, TypeScript, Tailwind CSS)
│   ├── crm/                 # CRM Web Application (Next.js, TypeScript, Tailwind CSS)
│   └── technician-android/  # Android Technician App (React Native CLI, TypeScript, SQLite, Gradle)
├── backend/
│   └── worker/              # Production Cloudflare Worker API (/api/v1) + MongoDB
├── packages/
│   └── shared/              # Shared TypeScript contracts, enums, validation, brand tokens
└── docs/                    # Architecture, database, API, workflow & deployment docs
```

## Quick Commands

```bash
pnpm install
pnpm --filter @lcw/worker run dev
pnpm run dev:website  # Starts the public website
pnpm run dev:crm      # Starts the CRM
pnpm run build        # Builds shared, API rollback, website, and CRM
pnpm run typecheck    # Runs TypeScript checks across all workspaces
pnpm run test         # Runs all workspace test suites
```

The approved production architecture is Cloudflare Pages + Cloudflare Workers +
MongoDB Atlas + Supabase Storage. Supabase is used only for files; MongoDB remains
the application database.

See [docs/README.md](./docs/README.md) for the full documentation index.
