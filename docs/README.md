# LIFTCRAFT WORKS (LCW) — Technical Documentation Index

> **Phase:** Phase 1 — Requirements, Architecture, Database Design, API Planning & Folder Structure  
-> **Status:** Production readiness audit in progress
> **Domain:** `liftcraftworks.in` (`crm.liftcraftworks.in`, `api.liftcraftworks.in`)

## Business Divisions
1. **Lifts & Elevators** (Passenger, Home, Hospital, Goods, Installation, Maintenance)
2. **CCTV & Security Systems**
3. **Electrical Services**

## Documentation Suite

| Document | Description | Link |
| :--- | :--- | :--- |
| **00. Brand Identity & Visual System** | Original logo preservation rules, strict 4-color palette, and cross-app UI consistency | [00-brand-identity.md](./00-brand-identity.md) |
| **01. Architecture & Monorepo** | System topology, full monorepo folder tree, folder responsibilities, brand tokens, and tech stack | [01-architecture-and-monorepo.md](./01-architecture-and-monorepo.md) |
| **02. Database Schema** | MongoDB/Mongoose collections, indexes, atomic ID counters, transactions, and Android SQLite offline schema | [02-database-schema.md](./02-database-schema.md) |
| **03. API Specification** | Versioned `/api/v1/` REST endpoints, centralized auth, RBAC permission matrix, and sync/upload contracts | [03-api-specification.md](./03-api-specification.md) |
| **04. Security, Compliance & Sync** | Indian privacy/UIDAI controls, private media storage, offline-first SQLite + WorkManager sync, and GPS rules | [04-security-compliance-and-offline-sync.md](./04-security-compliance-and-offline-sync.md) |
| **05. Tools, Risks & Roadmap** | Workstation tool audit, open requirement clarifications, technical risks, hosting cost notes, and Phases 2–10 sequence | [05-requirements-risks-and-roadmap.md](./05-requirements-risks-and-roadmap.md) |
| **06. Public Website Spec** | Required 13 routes, 10 homepage sections, quote enquiry fields, spam protection, and CRM intake flow | [06-public-website-spec.md](./06-public-website-spec.md) |
| **07. CRM Application Spec** | CRM RBAC roles (Super Admin, Admin, Employees) and full specifications for all 12 CRM modules (A–L) | [07-crm-application-spec.md](./07-crm-application-spec.md) |
| **08. Android Technician Spec** | Technician KYC/approval, all 20 Android screens, GPS, partial progress, and field material workflows | [08-technician-android-spec.md](./08-technician-android-spec.md) |
| **09. Complete PDF Engine & Payment Settings** | A4 dynamic PDF templates, Indian GST/amount-in-words, Payment Settings toggles, and immutable snapshots | [pdf-and-payment-settings.md](./pdf-and-payment-settings.md) |

## Brand Identity Guardrails
- **Logo:** Original LIFTCRAFT WORKS (`LW`) supplied logo — preserved without redrawing or replacement.
- **Primary Navy:** `#1A2C43` (headings, navigation, primary surfaces)
- **Secondary Blue:** `#1E95D0` (interactive controls, links, highlights)
- **Backgrounds:** `#FFFFFF` (cards/surfaces) and `#F5F7FA` (page/canvas background)
