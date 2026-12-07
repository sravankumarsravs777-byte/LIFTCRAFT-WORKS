# LIFTCRAFT WORKS — Complete PDF Generation & Payment Settings Architecture

## Overview
All LIFTCRAFT WORKS (LCW) commercial, contractual, operational, and field-service PDFs are generated server-side in **A4 Portrait (210 × 297 mm / 595.28 × 841.89 pt)** by `LcwPdfService` (`backend/api/src/common/pdf/lcw-pdf.service.ts`) using `pdfkit` with real selectable text, dynamic tables, automatic pagination, repeating table headers, embedded original brand logo (`backend/api/assets/lcw-logo.png`), crisp vector division symbols (`ELEVATORS | SECURITY | ELECTRICAL`), Indian GST breakdowns, INR amount-in-words, and conditional Payment/Signature blocks.

---

## Brand & Page Standards
- **Palette (`LCW_BRAND.PDF_COLORS`):**
  - Navy: `#071A32`
  - Primary Blue: `#078BD0`
  - Light Blue: `#EAF4FC`
  - White: `#FFFFFF`
  - Grey: `#667085`
- **Header (all pages):** Original proportional LCW logo, division tagline (`ELEVATORS | SECURITY | ELECTRICAL`), three crisp vector division badges, and subtle header divider.
- **Footer (all pages):** Consistent Navy pill footer showing `+91 9440409484 | contact@liftcraftworks.in | liftcraftworks.in`, page count (`Page X of Y`), document reference number, and A4 format tag. UPI QR codes are never placed in the footer.

---

## All 12 Supported Dynamic PDF Templates (`PdfTemplateType`)
1. **Commercial Quotation** (`GET /api/v1/quotations/:id/pdf`) — `LCW-QUO-{MMM}-{YYYY}-{NNNN}`
2. **Service / Project Agreement** (`GET /api/v1/agreements/:id/pdf`) — `LCW-AGR-{MMM}-{YYYY}-{NNNN}`
3. **Advance Document / Receipt Voucher** (`GET /api/v1/finance/advances/:id/pdf`) — `LCW-ADV-{MMM}-{YYYY}-{NNNN}`
4. **Progress / Milestone Invoice** (`GET /api/v1/finance/invoices/:id/pdf`) — `LCW-INV-{MMM}-{YYYY}-{NNNN}`
5. **Final / Manual / Proforma Tax Invoice** (`GET /api/v1/finance/invoices/:id/pdf`) — `LCW-INV-{MMM}-{YYYY}-{NNNN}`
6. **Official Payment Receipt / Refund Voucher** (`GET /api/v1/finance/payments/:id/pdf`) — `LCW-RCP-{MMM}-{YYYY}-{NNNN}`
7. **Credit Note** (`GET /api/v1/finance/invoices/:id/pdf`) — `LCW-CN-{MMM}-{YYYY}-{NNNN}`
8. **Debit Note** (`GET /api/v1/finance/invoices/:id/pdf`) — `LCW-DN-{MMM}-{YYYY}-{NNNN}`
9. **Work Completion Certificate** (`POST /api/v1/projects/:id/completion-certificate`, `GET .../pdf`) — `LCW-WCC-{MMM}-{YYYY}-{NNNN}`
10. **Field Service Report** (`POST /api/v1/jobs/:id/service-report`, `GET .../pdf`) — `LCW-SRV-{MMM}-{YYYY}-{NNNN}`
11. **AMC Service Agreement** (`GET /api/v1/amc/:id/pdf`) — `LCW-AMC-{NNNN}`
12. **AMC Renewal Document** (`POST /api/v1/amc/:id/renew`, `GET /api/v1/amc/:id/renewal-pdf`) — `LCW-AMCR-{MMM}-{YYYY}-{NNNN}`

---

## Payment Settings & Immutability (`SettingsModule`)
- **CRM Route:** `/settings/payment` (Sidebar: *Settings → Payment Settings*)
- **Access Control:** Protected by permission `settings.payment.manage`, granted **only to Super Admin (`*`) by default**; Super Admin may grant it explicitly to trusted Admin users.
- **API Endpoints:**
  - `GET /api/v1/settings/payment`
  - `PUT /api/v1/settings/payment` (validates UPI ID and IFSC; preserves prior config on validation failure; masks account numbers in audit logs)
  - `POST / DELETE / GET /api/v1/settings/payment/upi-qr` (`upi-qr-image`)
  - `POST / DELETE / GET /api/v1/settings/payment/signature` (`signature-image`)
  - `POST / DELETE / GET /api/v1/settings/payment/seal` (`seal-image`)
  - `GET /api/v1/settings/terms-templates` (reusable quotation, agreement, invoice, and AMC terms)
- **Conditional Display Matrix:**
  - `Bank` ON/OFF, `UPI QR` ON/OFF, `UPI ID` ON/OFF, and `Payment Instructions` ON/OFF independently control PDF rendering (and per-template overrides via `documentVisibility`).
  - When all payment options are disabled or unconfigured, no empty box or blank space is rendered.
  - Existing UPI QR, signature, and seal files are preserved until a replacement succeeds in MongoDB.
- **Historical Immutability Guarantee:**
  - When any document is issued, `SettingsService.capturePaymentSnapshot(...)` freezes active bank/UPI/QR/signatory configuration into `paymentSettingsSnapshot`, and `UploadsService` saves an immutable PDF snapshot (`pdfSnapshotStorageKey`).
  - Subsequent changes to Payment Settings affect **newly generated PDFs only** and never mutate previously issued invoices, receipts, quotations, agreements, or certificates.

---

## CRM Document Creation & Live A4 Preview
- **Document Studio (`/documents`):** Create manual quotations, tax invoices, proforma invoices, progress invoices, advance requests, or agreements with or without a linked project/customer, configure HSN/SAC, line discounts, Intra-State (CGST+SGST) vs Inter-State (IGST) supply, round-off, and reusable terms templates.
- **Live A4 PDF Preview (`POST /api/v1/documents/preview-pdf` & `PdfPreviewModal`):** Renders exact server-generated A4 PDF output in-browser with Print and Download controls before saving drafts or issuing monthly document numbers.
