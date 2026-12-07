'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { LCW_BRAND, PdfTemplateType } from '@lcw/shared';
import { CrmShell } from '../../../components/CrmShell';
import { useAuth } from '../../../hooks/useAuth';
import { apiFetch, fetchApi, getStoredTokens } from '../../../modules/api-client';

interface DocumentVisibilityEntry {
  showBankDetails?: boolean;
  showUpiQr?: boolean;
  showUpiId?: boolean;
  showPaymentInstructions?: boolean;
}

interface PaymentSettingsData {
  upiId?: string;
  showUpiIdOnPdf: boolean;
  showUpiQrOnPdf: boolean;
  hasUpiQr: boolean;
  bankName?: string;
  accountHolderName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branchName?: string;
  showBankDetailsOnPdf: boolean;
  paymentInstructions?: string;
  showPaymentInstructionsOnPdf: boolean;
  documentVisibility?: Record<string, DocumentVisibilityEntry>;
  companyGstin?: string;
  companyAddress?: string;
  companyState?: string;
  companyStateCode?: string;
  authorizedSignatoryName?: string;
  preparedByDefault?: string;
  checkedByDefault?: string;
  hasSignature: boolean;
  hasSeal: boolean;
  quotationTerms: string[];
  agreementTerms: string[];
  invoiceTerms: string[];
  amcTerms: string[];
}

const DOC_VISIBILITY_KEYS: Array<{ key: PdfTemplateType; label: string }> = [
  { key: PdfTemplateType.QUOTATION, label: 'Quotations' },
  { key: PdfTemplateType.ADVANCE_DOCUMENT, label: 'Advance Documents' },
  { key: PdfTemplateType.PROGRESS_INVOICE, label: 'Progress Invoices' },
  { key: PdfTemplateType.FINAL_INVOICE, label: 'Final & Tax Invoices' },
  { key: PdfTemplateType.PAYMENT_RECEIPT, label: 'Payment Receipts' },
];

export default function PaymentSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('settings.payment.manage');

  const [initial, setInitial] = useState<PaymentSettingsData | null>(null);
  const [form, setForm] = useState<PaymentSettingsData | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [sigUrl, setSigUrl] = useState<string | null>(null);
  const [sealUrl, setSealUrl] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadImagePreview = useCallback(async (path: string, setter: (u: string | null) => void) => {
    try {
      const { accessToken } = getStoredTokens();
      const headers = new Headers();
      if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
      const res = await fetchApi(path, { headers });
      if (!res.ok) {
        setter(null);
        return;
      }
      const blob = await res.blob();
      setter(URL.createObjectURL(blob));
    } catch {
      setter(null);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    if (!canManage) return;
    setError(null);
    try {
      const data = await apiFetch<PaymentSettingsData>('/settings/payment');
      setInitial(data);
      setForm(data);
      if (data.hasUpiQr) {
        loadImagePreview('/settings/payment/upi-qr-image', setQrUrl);
      } else {
        setQrUrl(null);
      }
      if (data.hasSignature) {
        loadImagePreview('/settings/payment/signature-image', setSigUrl);
      } else {
        setSigUrl(null);
      }
      if (data.hasSeal) {
        loadImagePreview('/settings/payment/seal-image', setSealUrl);
      } else {
        setSealUrl(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Payment Settings',
      );
    }
  }, [canManage, loadImagePreview]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const saved = await apiFetch<PaymentSettingsData>('/settings/payment', {
        method: 'PUT',
        body: JSON.stringify({
          upiId: form.upiId || '',
          showUpiIdOnPdf: form.showUpiIdOnPdf,
          showUpiQrOnPdf: form.showUpiQrOnPdf,
          bankName: form.bankName || '',
          accountHolderName: form.accountHolderName || '',
          accountNumber: form.accountNumber || '',
          ifscCode: form.ifscCode || '',
          branchName: form.branchName || '',
          showBankDetailsOnPdf: form.showBankDetailsOnPdf,
          paymentInstructions: form.paymentInstructions || '',
          showPaymentInstructionsOnPdf: form.showPaymentInstructionsOnPdf,
          documentVisibility: form.documentVisibility || {},
          companyGstin: form.companyGstin || '',
          companyAddress: form.companyAddress || '',
          companyState: form.companyState || '',
          companyStateCode: form.companyStateCode || '',
          authorizedSignatoryName: form.authorizedSignatoryName || '',
          preparedByDefault: form.preparedByDefault || '',
          checkedByDefault: form.checkedByDefault || '',
          quotationTerms: form.quotationTerms,
          agreementTerms: form.agreementTerms,
          invoiceTerms: form.invoiceTerms,
          amcTerms: form.amcTerms,
        }),
      });
      setInitial(saved);
      setForm(saved);
      setMessage('Payment settings saved. Newly generated PDFs will use the updated configuration.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save payment settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleAssetUpload(
    kind: 'upi-qr' | 'signature' | 'seal',
    file: File | null,
  ) {
    if (!file) return;
    setError(null);
    setMessage(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Only PNG, JPEG, or WEBP images are allowed');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller');
      return;
    }

    setUploadingKind(kind);
    try {
      const body = new FormData();
      body.append('file', file);
      await apiFetch(`/settings/payment/${kind}`, { method: 'POST', body });
      setMessage(`${kind.toUpperCase()} uploaded securely.`);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to upload ${kind}`);
    } finally {
      setUploadingKind(null);
    }
  }

  async function handleAssetRemove(kind: 'upi-qr' | 'signature' | 'seal') {
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/settings/payment/${kind}`, { method: 'DELETE' });
      setMessage(`${kind.toUpperCase()} removed.`);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to remove ${kind}`);
    }
  }

  if (!canManage) {
    return (
      <CrmShell title="Payment Settings" subtitle="Admin & Super Admin Controls">
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm font-semibold text-lcw-navy">
          Access Restricted: Only Super Admin or explicitly authorized Admin users with{' '}
          <code>settings.payment.manage</code> permission can access Payment Settings.
        </div>
      </CrmShell>
    );
  }

  const showLiveBank = Boolean(
    form?.showBankDetailsOnPdf &&
      (form.bankName || form.accountNumber || form.ifscCode || form.accountHolderName),
  );
  const showLiveQr = Boolean(form?.showUpiQrOnPdf && qrUrl);
  const showLiveUpiId = Boolean(form?.showUpiIdOnPdf && form.upiId?.trim());
  const showLivePaymentSection = showLiveBank || showLiveQr || showLiveUpiId;

  return (
    <CrmShell
      title="LCW Payment Settings"
      subtitle="Configure company bank details, verified UPI ID, admin-uploaded UPI QR, signatures, seal & reusable PDF terms (changes apply to newly generated PDFs only)"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-4 rounded-lg border border-lcw-blue/40 bg-lcw-blue/10 p-3 text-xs font-bold text-lcw-navy">
          {message}
        </div>
      )}

      {!form ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading Payment Settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Row 1: UPI QR Code + UPI ID Management */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-lcw-navy">UPI QR Code</h2>
                  <p className="text-xs text-slate-500">
                    Upload official company UPI QR (PNG, JPG, WEBP up to 5 MB)
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-lcw-navy">
                  <input
                    type="checkbox"
                    checked={form.showUpiQrOnPdf}
                    onChange={(e) =>
                      setForm({ ...form, showUpiQrOnPdf: e.target.checked })
                    }
                  />
                  Show QR on PDF
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-lcw-bg">
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt="Uploaded UPI QR"
                      className="h-24 w-24 object-contain"
                    />
                  ) : (
                    <span className="px-2 text-center text-[11px] text-slate-400">
                      No QR uploaded
                    </span>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="inline-block cursor-pointer rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-white">
                    {uploadingKind === 'upi-qr'
                      ? 'Uploading...'
                      : qrUrl
                        ? 'Replace QR'
                        : 'Upload QR'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleAssetUpload('upi-qr', e.target.files?.[0] || null)
                      }
                    />
                  </label>
                  {form.hasUpiQr && (
                    <button
                      type="button"
                      onClick={() => handleAssetRemove('upi-qr')}
                      className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700"
                    >
                      Remove QR
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-lcw-navy">UPI ID</h2>
                  <p className="text-xs text-slate-500">
                    Enter verified company UPI ID (never auto-prefilled)
                  </p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-lcw-navy">
                  <input
                    type="checkbox"
                    checked={form.showUpiIdOnPdf}
                    onChange={(e) =>
                      setForm({ ...form, showUpiIdOnPdf: e.target.checked })
                    }
                  />
                  Show UPI ID on PDF
                </label>
              </div>
              <input
                value={form.upiId || ''}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                placeholder="example@bank"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-lcw-navy"
              />
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-bold text-lcw-navy">
                    Payment Instructions
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-lcw-navy">
                    <input
                      type="checkbox"
                      checked={form.showPaymentInstructionsOnPdf}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          showPaymentInstructionsOnPdf: e.target.checked,
                        })
                      }
                    />
                    Show on PDF
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={form.paymentInstructions || ''}
                  onChange={(e) =>
                    setForm({ ...form, paymentInstructions: e.target.value })
                  }
                  placeholder="Optional payment instructions shown below bank/UPI section..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-lcw-navy"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Bank Details Management */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-lcw-navy">
                  Company Bank Account Details
                </h2>
                <p className="text-xs text-slate-500">
                  Leave disabled or empty to hide bank details from generated PDFs
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-lcw-navy">
                <input
                  type="checkbox"
                  checked={form.showBankDetailsOnPdf}
                  onChange={(e) =>
                    setForm({ ...form, showBankDetailsOnPdf: e.target.checked })
                  }
                />
                Show Bank Details on PDF
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                value={form.bankName || ''}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                placeholder="Bank Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={form.accountHolderName || ''}
                onChange={(e) =>
                  setForm({ ...form, accountHolderName: e.target.value })
                }
                placeholder="Account Holder Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={form.accountNumber || ''}
                onChange={(e) =>
                  setForm({ ...form, accountNumber: e.target.value })
                }
                placeholder="Account Number"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={form.ifscCode || ''}
                onChange={(e) =>
                  setForm({ ...form, ifscCode: e.target.value.toUpperCase() })
                }
                placeholder="IFSC Code (e.g. HDFC0001234)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={form.branchName || ''}
                onChange={(e) => setForm({ ...form, branchName: e.target.value })}
                placeholder="Branch Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={form.companyGstin || ''}
                onChange={(e) =>
                  setForm({ ...form, companyGstin: e.target.value.toUpperCase() })
                }
                placeholder="Company GSTIN"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Row 3: Per-Document Visibility Overrides + Signatures & Seal */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-2 text-sm font-bold text-lcw-navy">
                Document-Specific Visibility Controls
              </h2>
              <p className="mb-3 text-xs text-slate-500">
                Optionally customize which payment components appear per PDF template.
              </p>
              <div className="space-y-2 text-xs">
                {DOC_VISIBILITY_KEYS.map(({ key, label }) => {
                  const vis = form.documentVisibility?.[key] || {};
                  const setVis = (patch: Partial<DocumentVisibilityEntry>) =>
                    setForm({
                      ...form,
                      documentVisibility: {
                        ...(form.documentVisibility || {}),
                        [key]: { ...vis, ...patch },
                      },
                    });
                  return (
                    <div
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                    >
                      <span className="font-bold text-lcw-navy">{label}</span>
                      <div className="flex flex-wrap gap-3">
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={vis.showBankDetails ?? form.showBankDetailsOnPdf}
                            onChange={(e) =>
                              setVis({ showBankDetails: e.target.checked })
                            }
                          />
                          Bank
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={vis.showUpiQr ?? form.showUpiQrOnPdf}
                            onChange={(e) => setVis({ showUpiQr: e.target.checked })}
                          />
                          QR
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={vis.showUpiId ?? form.showUpiIdOnPdf}
                            onChange={(e) => setVis({ showUpiId: e.target.checked })}
                          />
                          UPI ID
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-lcw-navy">
                Authorized Signatory, Signature & Company Seal
              </h2>
              <div className="mb-3 grid gap-2 sm:grid-cols-3">
                <input
                  value={form.authorizedSignatoryName || ''}
                  onChange={(e) =>
                    setForm({ ...form, authorizedSignatoryName: e.target.value })
                  }
                  placeholder="Signatory Title"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={form.preparedByDefault || ''}
                  onChange={(e) =>
                    setForm({ ...form, preparedByDefault: e.target.value })
                  }
                  placeholder="Default Prepared By"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={form.checkedByDefault || ''}
                  onChange={(e) =>
                    setForm({ ...form, checkedByDefault: e.target.value })
                  }
                  placeholder="Default Checked By"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-2 text-xs font-bold text-lcw-navy">
                    Signature Image
                  </p>
                  {sigUrl ? (
                    <img
                      src={sigUrl}
                      alt="Authorized Signature"
                      className="mb-2 h-12 object-contain"
                    />
                  ) : (
                    <p className="mb-2 text-[11px] text-slate-400">
                      Not configured
                    </p>
                  )}
                  <label className="cursor-pointer rounded bg-lcw-blue px-2.5 py-1 text-[11px] font-bold text-white">
                    Upload Signature
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleAssetUpload('signature', e.target.files?.[0] || null)
                      }
                    />
                  </label>
                  {form.hasSignature && (
                    <button
                      type="button"
                      onClick={() => handleAssetRemove('signature')}
                      className="ml-2 text-[11px] font-bold text-slate-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-2 text-xs font-bold text-lcw-navy">
                    Company Seal Image
                  </p>
                  {sealUrl ? (
                    <img
                      src={sealUrl}
                      alt="Company Seal"
                      className="mb-2 h-14 object-contain"
                    />
                  ) : (
                    <p className="mb-2 text-[11px] text-slate-400">
                      Not configured
                    </p>
                  )}
                  <label className="cursor-pointer rounded bg-lcw-blue px-2.5 py-1 text-[11px] font-bold text-white">
                    Upload Seal
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleAssetUpload('seal', e.target.files?.[0] || null)
                      }
                    />
                  </label>
                  {form.hasSeal && (
                    <button
                      type="button"
                      onClick={() => handleAssetRemove('seal')}
                      className="ml-2 text-[11px] font-bold text-slate-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Row 4: Live PDF Payment Section & Footer Preview */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-lcw-navy">
                Live PDF Payment & Footer Preview
              </h2>
              <span className="text-[11px] font-semibold text-lcw-blue">
                {showLivePaymentSection
                  ? 'Payment section visible per current toggles'
                  : 'All payment options disabled — No payment block rendered on PDF'}
              </span>
            </div>

            {showLivePaymentSection && (
              <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 bg-lcw-bg p-4 sm:grid-cols-2">
                {showLiveBank && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                    <p className="mb-1 font-bold text-lcw-navy">
                      Payment Details (Bank Transfer)
                    </p>
                    <p>Bank: {form.bankName || '—'}</p>
                    <p>A/c Name: {form.accountHolderName || '—'}</p>
                    <p>A/c No.: {form.accountNumber || '—'}</p>
                    <p>IFSC: {form.ifscCode || '—'}</p>
                  </div>
                )}
                {(showLiveQr || showLiveUpiId) && (
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                    {showLiveQr && qrUrl && (
                      <img src={qrUrl} alt="QR" className="h-16 w-16 object-contain" />
                    )}
                    <div>
                      <p className="font-bold text-lcw-navy">UPI Payment</p>
                      {showLiveUpiId && (
                        <p className="mt-1 rounded bg-sky-50 px-2 py-1 font-bold text-lcw-navy">
                          {form.upiId}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#071A32] px-5 py-2.5 text-xs font-bold text-white">
              <span>{LCW_BRAND.CONTACT.MOBILE}</span>
              <span>{LCW_BRAND.CONTACT.EMAIL}</span>
              <span>{LCW_BRAND.CONTACT.WEBSITE}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => initial && setForm(initial)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-lcw-navy"
            >
              Cancel Changes
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-lcw-navy px-5 py-2 text-xs font-bold text-white hover:bg-lcw-blue disabled:opacity-50"
            >
              {saving ? 'Saving Settings...' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}
    </CrmShell>
  );
}
