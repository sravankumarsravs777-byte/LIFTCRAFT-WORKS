# LCW Technician project payment slips

Staging implementation; no real payment is performed by the software.

## Workflow
1. CRM → Finance → Technician Slips. Staff must have finance.write to issue or void; finance.read to list/download.
2. Enter an exact project code (optional job code), select a verified active technician's eligible assignment, enter the recorded paid amount/date/type/method and optional reference/note.
3. Issue a slip. Server derives technician, job and project from the assignment, stores the amount as integer paise, assigns a deterministic unique document ID for a retry, records issuer and date, and saves an immutable snapshot. Customer payments remain separate.
4. Technician APK → Payments → Load/Refresh. The list is authenticated and scoped to that technician only. It groups records by project. Download PDF explicitly generates the PDF on the Worker and opens Android's document picker. No public asset URL, storage permission, background polling, or automatic upload.
5. Corrections: void an issued record with reason (stores actor and date), then issue a corrected slip. Voided records remain visible in history but cannot be newly downloaded. Previously saved local PDFs cannot be recalled.

## Deployment & QA
The staging-only CI marker `[deploy-staging-technician]` verifies the monorepo, deploys the staging Worker and CRM only, builds the staging APK. Production deployment and real financial entries are not part of QA.
Real Android validation: sign in with two separate verified test technicians; issue a fictional test slip for a selected assignment in staging; load on the owner device, verify other account cannot see it, save via Android file picker, open and verify amount/project/tech/date; void and verify new download is rejected. Verify API traffic is zero until explicit actions. Test mobile widths and English/Telugu/Hindi. Existing PDF generator uses standard ASCII font; validate real names and notes in PDFs before production. It does not embed Telugu/Hindi fonts.
