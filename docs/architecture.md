# Architecture Overview

See the detailed architecture and brand identity specifications:
- [00-brand-identity.md](./00-brand-identity.md) — Logo preservation and strict 4-color design system (`#1A2C43`, `#1E95D0`, `#FFFFFF`, `#F5F7FA`)
- [01-architecture-and-monorepo.md](./01-architecture-and-monorepo.md) — System topology, monorepo layout, folder responsibilities, and approved stack

## Summary
- **Single Monorepo:** `apps/website`, `apps/crm`, `apps/technician-android`, `backend/api`, `packages/shared`, `docs/`
- **Central Backend:** NestJS (`/api/v1/`) with centralized Auth, RBAC, Validation, Rate Limiting, and Audit Logs
- **Central Database:** MongoDB Atlas / Replica Set via Mongoose
- **Mobile Offline Core:** React Native CLI (no Expo) + SQLite + Android `WorkManager`
