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
│   └── api/                 # Central NestJS REST API (/api/v1) + MongoDB (Mongoose)
├── packages/
│   └── shared/              # Shared TypeScript contracts, enums, validation, brand tokens
└── docs/                    # Architecture, database, API, workflow & deployment docs
```

## Quick Commands

```bash
pnpm install
pnpm run start:dev    # Starts the NestJS API in watch mode
pnpm run dev:website  # Starts the public website
pnpm run dev:crm      # Starts the CRM
pnpm run build        # Builds @lcw/shared, @lcw/api, @lcw/website, @lcw/crm
pnpm run typecheck    # Runs TypeScript checks across all 5 workspaces
pnpm run test         # Runs Jest suites across shared, backend, and Android app
```

See [docs/README.md](./docs/README.md) for the full documentation index.
