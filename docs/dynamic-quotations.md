# Dynamic quotation builder (staging candidate)

Open CRM → Quotations → New quotation. Choose existing customer or enter a new one, then expand the relevant specification sections. Text fields always allow manual values; suggestions are convenience only. The section and field visibility checkboxes apply to both the live preview and server PDF; empty sections are omitted. Custom sections/fields may be added, removed and reordered. Commercial, total-only, and technical/no-price PDF modes are available.

Use Save draft, then Inspect → Edit draft or Duplicate. Preview PDF is a server-generated A4 document. Internal notes never enter the PDF renderer. Drafts are labeled as such. The CRM uses its existing quotations.write/read/approve RBAC and requires customers.write to create a new customer. Company default edits require settings.payment.manage. The shared brand constants supply the initial logo and contact fields; registration data must be entered and verified by authorized staff. No technical dimensions, tax rate or prices are assumed.

API:
- GET /quotations and GET /quotations/:id (existing pagination and record shape)
- POST /quotations (draft), PATCH /quotations/:id (draft only)
- POST /quotations/preview-pdf, GET /quotations/:id/pdf
- GET/PUT /quotations/company-profile (PUT restricted)
- POST /quotations/:id/approve, /send (confirmed:true), /viewed, /accept, /reject, /expire, /convert-to-project

Existing MongoDB quotations collection gains layout, approvedSnapshot and draft version metadata. Existing paymentSettings collection stores a company-default profile keyed quotation-company. Server calculates prices and freezes approved PDF content. It does not change any existing records through a migration or create a new database. Project conversion is retryable and requires accepted state. Approval requires applicable safety details, a recorded engineering-review confirmation, and commercial terms and price for priced quotes. This confirmation is not a regulatory certification or technical validation.

The original logo is embedded in a compact A4 PDF and repeated on each page. The PDF currently uses basic Latin fonts (unsupported customer-facing text produces an explicit error; internal notes remain unrestricted). Multi-package comparison, catalogue CRUD, reusable templates, detailed GST split/payment milestones, customer notifications, and separate sales order creation remain follow-up work. Approved content is snapshotted in MongoDB, and final rendered bytes are uploaded to the existing private Supabase documents bucket before approval. Download is authenticated and served via the Worker. Native file sharing is supported where the browser allows it, otherwise download manually and confirm sent only after actual transmission.

Local validation: Node 24 native TypeScript execution exercised the shared calculations, visibility, all three pricing modes, PDF xref, logo and multipage rendering; Poppler opened/rendered one-page and three-page A4 files. GitHub Worker unit tests include these assertions. Full Worker and CRM type checks/build/deployment require the repository GitHub Actions workflows and existing staging credentials.


## Guided LCW quotation editor
The editor now follows Customer → Specifications → Pricing → PDF. Select a navigation section, choose a suggestion or enter/modify the value manually, and tick the fields intended for the customer. “Edit section” enables editable labels, field ordering and removal. Add a custom field/section or add missing standard fields to an older draft without overwriting existing selections. The reference-based catalogue includes project location and quantities, landing count, machine location, indicator, entrances, door model, hoistway/cabin dimensions A–D and clear openings, machine room, drawing reference/revision, machine/drive/controller make and rating, ropes, car/counterweight guide rails, cables, indicators, optional accessories, safety and commercial terms. Numeric values are never prefilled; example makes are suggestions, not technical endorsements. Approved drawing files are not generated or attached automatically; enter the verified drawing reference and dimensions manually.

The actual server PDF uses the original LCW logo at full opacity in the header and 5.5% opacity as a centered watermark on each page, aligned two-column tables, grouped commercial totals, blank client/LCW signatory spaces, contact footer, and page count. Approved PDF archival remains unchanged (immutable downloaded bytes); old approved PDFs are not rewritten. Company registration details remain editable and require confirmation. The HTML live preview is a layout aid; use Preview PDF for the final paginated PDF.
