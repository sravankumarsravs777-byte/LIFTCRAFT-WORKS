'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { UserRole } from '@lcw/shared';
import { CrmShell } from '../../../components/CrmShell';
import {
  AgreementTemplateRecord,
  TemplateSectionItem,
} from '../../../components/agreements/agreement-types';
import { useToast } from '../../../components/ui/ToastProvider';
import { useAuth } from '../../../hooks/useAuth';
import { apiFetch, authorizedFetch } from '../../../modules/api-client';

interface TemplateVersionItem {
  _id: string;
  versionNumber: number;
  changeNote?: string;
  createdAt: string;
}

export default function AgreementTemplatesPage() {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();

  const canManage =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    hasPermission('agreements.templates.manage');

  const [templates, setTemplates] = useState<AgreementTemplateRecord[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [draft, setDraft] = useState<AgreementTemplateRecord | null>(null);
  const [versions, setVersions] = useState<TemplateVersionItem[]>([]);
  const [changeNote, setChangeNote] = useState('');
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadTemplateVersionsAndLogo = useCallback(async (tpl: AgreementTemplateRecord) => {
    try {
      const vers = await apiFetch<TemplateVersionItem[]>(
        `/agreements/templates/${tpl._id}/versions`,
      );
      setVersions(Array.isArray(vers) ? vers : []);
    } catch {
      setVersions([]);
    }

    if (tpl.companyLogoStorageKey) {
      try {
        const res = await authorizedFetch(`/agreements/templates/${tpl._id}/logo-image`);
        if (res.ok) {
          const blob = await res.blob();
          setLogoPreviewUrl(URL.createObjectURL(blob));
          return;
        }
      } catch {
        // Fallback to default logo display
      }
    }
    setLogoPreviewUrl(null);
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch<AgreementTemplateRecord[]>('/agreements/templates');
      const arr = Array.isArray(list) ? list : [];
      setTemplates(arr);
      const picked =
        arr.find((t) => t.templateKey === selectedKey) || arr[0] || null;
      if (picked) {
        setSelectedKey(picked.templateKey);
        setDraft({
          ...picked,
          companyDetailsOverride: picked.companyDetailsOverride || {},
          sections: (picked.sections || []).map((s) => ({
            ...s,
            clauses: [...(s.clauses || [])],
          })),
        });
        loadTemplateVersionsAndLogo(picked);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load agreement templates',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedKey, loadTemplateVersionsAndLogo, showToast]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  function selectTemplate(tpl: AgreementTemplateRecord) {
    setSelectedKey(tpl.templateKey);
    setDraft({
      ...tpl,
      companyDetailsOverride: tpl.companyDetailsOverride || {},
      sections: (tpl.sections || []).map((s) => ({
        ...s,
        clauses: [...(s.clauses || [])],
      })),
    });
    setChangeNote('');
    loadTemplateVersionsAndLogo(tpl);
  }

  function moveSection(index: number, delta: -1 | 1) {
    if (!draft) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draft.sections.length) return;
    const arr = [...draft.sections];
    const [moved] = arr.splice(index, 1);
    arr.splice(nextIdx, 0, moved);
    const reordered = arr.map((sec, idx) => ({ ...sec, order: idx + 1 }));
    setDraft({ ...draft, sections: reordered });
  }

  function addSection() {
    if (!draft) return;
    const nextOrder = draft.sections.length + 1;
    const nextSec: TemplateSectionItem = {
      key: `custom_section_${Date.now()}`,
      order: nextOrder,
      title: `Custom Clause ${nextOrder}`,
      enabled: true,
      clauses: ['Specify clause terms here.'],
    };
    setDraft({ ...draft, sections: [...draft.sections, nextSec] });
  }

  async function handleSaveTemplate() {
    if (!draft) return;
    setSaving(true);
    try {
      const updated = await apiFetch<AgreementTemplateRecord>(
        `/agreements/templates/${draft._id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: draft.title,
            subtitle: draft.subtitle,
            defaultPaymentTerms: draft.defaultPaymentTerms,
            defaultWarrantyConditions: draft.defaultWarrantyConditions,
            defaultAmcConditions: draft.defaultAmcConditions,
            footerText: draft.footerText,
            companyDetailsOverride: draft.companyDetailsOverride,
            sections: draft.sections,
            changeNote: changeNote.trim() || 'Admin template customization',
          }),
        },
      );
      showToast(
        `Saved ${updated.templateKey} v${updated.currentVersion} without modifying past agreements`,
        'success',
      );
      setChangeNote('');
      await loadTemplates();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save template',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadLogo(file: File | null) {
    if (!draft || !file) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authorizedFetch(
        `/agreements/templates/${draft._id}/logo`,
        { method: 'POST', body: form },
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.message || 'Logo upload failed');
      }
      showToast('Template logo updated cleanly', 'success');
      await loadTemplates();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Logo upload failed',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <CrmShell
      title="Agreement Templates Manager"
      subtitle="Customize CCTV, Lift & Electrical agreement sections, default terms, logos and version snapshots"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-lcw-navy">
            Template Version Isolation Enabled
          </h2>
          <p className="text-xs text-slate-500">
            Saving edits creates a new version snapshot for future agreements without altering any previously issued or saved agreements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link prefetch={false}
            href="/agreements"
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
          >
            Back to Agreements
          </Link>
          {draft && canManage && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveTemplate}
              className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              {saving ? 'Saving Version...' : 'Save Template Version'}
            </button>
          )}
        </div>
      </div>

      {!canManage ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm font-semibold text-rose-800">
          Super Admin or Admin role required to edit global agreement templates.
        </div>
      ) : loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500">
          Loading agreement templates...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Template Selector & Version History */}
          <aside className="space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                Service Templates ({templates.length})
              </p>
              <div className="space-y-2">
                {templates.map((tpl) => (
                  <button
                    key={tpl._id}
                    type="button"
                    onClick={() => selectTemplate(tpl)}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      draft?._id === tpl._id
                        ? 'border-lcw-blue bg-lcw-light/50 ring-2 ring-lcw-blue/20'
                        : 'border-slate-200 hover:border-lcw-navy/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-lcw-blue">
                        {tpl.templateKey}
                      </span>
                      <span className="rounded bg-lcw-navy px-2 py-0.5 text-[10px] font-bold text-white">
                        v{tpl.currentVersion}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-lcw-navy">{tpl.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {tpl.sections?.length || 0} sections configured
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {draft && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Version History ({versions.length})
                </p>
                <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                  {versions.map((v) => (
                    <div
                      key={v._id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                    >
                      <div className="flex justify-between font-bold text-lcw-navy">
                        <span>Version v{v.versionNumber}</span>
                        <span className="font-normal text-slate-500">
                          {new Date(v.createdAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      {v.changeNote && (
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {v.changeNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Template Editor */}
          {draft && (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-lcw-navy">
                    Agreement Document Heading
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-lcw-navy">
                    Subtitle
                  </label>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-lcw-navy">
                    Default Payment Terms
                  </label>
                  <textarea
                    rows={2}
                    value={draft.defaultPaymentTerms}
                    onChange={(e) =>
                      setDraft({ ...draft, defaultPaymentTerms: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-lcw-navy">
                    Default Warranty Conditions
                  </label>
                  <textarea
                    rows={2}
                    value={draft.defaultWarrantyConditions}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        defaultWarrantyConditions: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-lcw-navy">
                    Default AMC Conditions
                  </label>
                  <textarea
                    rows={2}
                    value={draft.defaultAmcConditions}
                    onChange={(e) =>
                      setDraft({ ...draft, defaultAmcConditions: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-lcw-navy">
                    Custom PDF Footer Text
                  </label>
                  <textarea
                    rows={2}
                    value={draft.footerText}
                    onChange={(e) => setDraft({ ...draft, footerText: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Custom Logo & Company Override */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-xs font-bold uppercase text-lcw-navy">
                  Header Brand Logo & Company Details Override
                </h3>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <img
                    src={logoPreviewUrl || '/images/lcw-logo.png'}
                    alt="Template Brand Logo"
                    className="h-12 w-auto rounded border border-slate-200 bg-white p-1"
                  />
                  <div>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) =>
                        handleUploadLogo(e.target.files?.[0] || null)
                      }
                      className="text-xs"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Upload custom PNG/JPEG logo or leave default official LCW brand mark.
                    </p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      ['companyName', 'Company Name Override'],
                      ['gstin', 'GSTIN'],
                      ['phone', 'Phone'],
                      ['email', 'Email'],
                      ['website', 'Website'],
                      ['address', 'Registered Office Address'],
                    ] as const
                  ).map(([field, label]) => (
                    <input
                      key={field}
                      type="text"
                      placeholder={label}
                      value={draft.companyDetailsOverride?.[field] || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          companyDetailsOverride: {
                            ...(draft.companyDetailsOverride || {}),
                            [field]: e.target.value,
                          },
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  ))}
                </div>
              </div>

              {/* Clause Sections Editor */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-lcw-navy">
                    Structured Agreement Sections & Clauses ({draft.sections.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addSection}
                    className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white"
                  >
                    + Add Section
                  </button>
                </div>

                <div className="space-y-3">
                  {draft.sections.map((sec, idx) => (
                    <div
                      key={sec.key}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={sec.enabled}
                            onChange={(e) => {
                              const next = [...draft.sections];
                              next[idx] = { ...sec, enabled: e.target.checked };
                              setDraft({ ...draft, sections: next });
                            }}
                          />
                          <span className="font-mono text-[11px] font-bold text-slate-500">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) => {
                              const next = [...draft.sections];
                              next[idx] = { ...sec, title: e.target.value };
                              setDraft({ ...draft, sections: next });
                            }}
                            className="w-64 rounded border border-slate-300 bg-white px-2 py-1 font-bold text-lcw-navy"
                          />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSection(idx, -1)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] disabled:opacity-40"
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.sections.length - 1}
                            onClick={() => moveSection(idx, 1)}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] disabled:opacity-40"
                          >
                            Down
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                sections: draft.sections.filter((_, i) => i !== idx),
                              })
                            }
                            className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={(sec.clauses || []).join('\n')}
                        onChange={(e) => {
                          const next = [...draft.sections];
                          next[idx] = {
                            ...sec,
                            clauses: e.target.value.split('\n'),
                          };
                          setDraft({ ...draft, sections: next });
                        }}
                        className="mt-2 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Version change note (e.g., Updated GST & arbitration clause)..."
                  className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveTemplate}
                  className="rounded-lg bg-lcw-blue px-5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? 'Saving Version...' : 'Save New Template Version'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </CrmShell>
  );
}
