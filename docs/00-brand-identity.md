# 00. Company Identity, Branding & Shared Visual System

## 1. Company & Business Divisions

- **Company Name:** LIFTCRAFT WORKS
- **Short Name:** LCW
- **Business Divisions:**
  1. **Lifts & Elevators** (Passenger, Home, Hospital, Goods, Installation, Maintenance)
  2. **CCTV & Security Systems**
  3. **Electrical Services**

---

## 2. Logo Preservation Rules

- **Source Asset:** Use the **exact original company logo** supplied by the project owner (horizontal `LW` navy/blue emblem + `LIFTCRAFT WORKS` wordmark on clean white background).
- **Strict Rules:**
  - **Preserve the original logo verbatim** as a raster/master asset (`packages/shared/assets/lcw-logo.png`, distributed unmodified to `apps/website/public/brand/`, `apps/crm/public/brand/`, and `apps/technician-android/android/app/src/main/res/drawable*/`).
  - **Never redraw, trace, recolor, distort, or replace** the logo with custom SVGs or alternative icons.
  - Maintain clear breathing room around the logo lockup on `#FFFFFF` (or crisp `#F5F7FA`) surfaces so Navy `#1A2C43` and Blue `#1E95D0` remain high-contrast.
  - For app launcher icons / favicons, crop or center only from the original supplied mark without altering its geometry or colors.

---

## 3. Official Brand Color Palette

Only the four official brand colors extracted from the supplied logo (plus neutral grey border/body-text shades derived from Navy `#1A2C43` / `#F5F7FA`) are permitted across the entire ecosystem:

| Role | Color Name | Hex Code | Mandatory Usage Across Website, CRM & Android |
| :--- | :--- | :---: | :--- |
| **Primary** | **Primary Navy** | `#1A2C43` | Headings, top navigation bar, CRM sidebar, primary buttons, footer, Android splash/header |
| **Accent / Interactive** | **Secondary Blue** | `#1E95D0` | Interactive links, active tabs/nav states, primary highlights, focus rings, progress bars, CTAs |
| **Surface** | **White** | `#FFFFFF` | Cards, form panels, modals, input backgrounds, data tables, logo container backgrounds |
| **Canvas** | **Light Background** | `#F5F7FA` | Page backgrounds, alternating subtle table rows, section dividers, app screen scaffolds |

### Strict Color Governance
- **Do not introduce unrelated brand colors** (no purple, orange, teal, or off-brand gradients).
- Typography hierarchy uses `#1A2C43` for headings/labels, dark navy-slate (`#334155` / `#475569`) for readable body copy, and `#FFFFFF` text on `#1A2C43` or `#1E95D0` surfaces.
- Keep all three applications (`apps/website`, `apps/crm`, `apps/technician-android`) visually unified:
  - **Website (`liftcraftworks.com`):** Clean white `#FFFFFF` & light grey `#F5F7FA` sections, `#1A2C43` headers/navigation/hero typography, `#1E95D0` interactive CTAs & active highlights.
  - **CRM (`crm.liftcraftworks.com`):** `#1A2C43` navigation/sidebar, `#F5F7FA` dashboard canvas, `#FFFFFF` KPI/table cards, `#1E95D0` active menu items, links, and primary action highlights.
  - **Android Technician App:** `#1A2C43` app bar & splash identity, `#F5F7FA` screen background, `#FFFFFF` job/site cards, `#1E95D0` interactive buttons, tabs, and sync progress indicators.
