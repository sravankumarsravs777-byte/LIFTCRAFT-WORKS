'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { UserRole, UserStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';

interface EmployeeRecord {
  _id: string;
  fullName: string;
  mobile: string;
  email?: string;
  department: string;
  status: UserStatus;
  extraPermissions: string[];
  roleId?: { name: string; permissionKeys: string[] };
}

interface PermissionCatalogItem {
  key: string;
  module: string;
  description: string;
}

export default function EmployeesPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<EmployeeRecord[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<
    PermissionCatalogItem[]
  >([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EmployeeRecord | null>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<UserStatus>(UserStatus.ACTIVE);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    mobile: '',
    email: '',
    password: '',
    roleName: UserRole.EMPLOYEE as
      | UserRole.SUPER_ADMIN
      | UserRole.ADMIN
      | UserRole.EMPLOYEE,
    department: 'Elevators',
  });

  const canWrite = hasPermission('employees.write');

  const loadData = useCallback(async () => {
    try {
      const [empRes, permRes] = await Promise.all([
        apiFetch<{ items: EmployeeRecord[] }>('/employees?limit=100'),
        apiFetch<PermissionCatalogItem[]>('/permissions'),
      ]);
      setRows(empRes.items);
      setPermissionsCatalog(permRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load employees');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/employees', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || undefined,
        }),
      });
      setCreateOpen(false);
      setForm({
        fullName: '',
        mobile: '',
        email: '',
        password: '',
        roleName: UserRole.EMPLOYEE,
        department: 'Elevators',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function handleSavePermissions(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiFetch(`/employees/${editTarget._id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editStatus,
          extraPermissions: editPerms,
        }),
      });
      setEditTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  const columns: ColumnDef<EmployeeRecord>[] = [
    {
      key: 'name',
      header: 'Employee',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.fullName}</p>
          <p className="text-xs text-slate-500">
            {r.mobile} {r.email ? `• ${r.email}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'dept',
      header: 'Department',
      render: (r) => <span className="text-xs font-medium">{r.department}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (r) => <StatusBadge status={r.roleId?.name || 'EMPLOYEE'} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canWrite ? (
          <button
            type="button"
            onClick={() => {
              setEditTarget(r);
              setEditPerms(r.extraPermissions || []);
              setEditStatus(r.status);
            }}
            className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
          >
            Permissions
          </button>
        ) : (
          <span className="text-xs text-slate-400">Read only</span>
        ),
    },
  ];

  return (
    <CrmShell
      title="Employee Management & RBAC"
      subtitle="Manage Super Admin, Admin, and Employee accounts, departments, and granular permissions"
      actions={
        canWrite && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + Add Employee
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <DataTable columns={columns} rows={rows} rowKey={(r) => r._id} />

      <Modal
        open={createOpen}
        title="Add Employee Account"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Full Name"
            value={form.fullName}
            onChange={(e) =>
              setForm((f) => ({ ...f, fullName: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            required
            placeholder="Mobile Number"
            value={form.mobile}
            onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Initial Password (min 8 chars)"
            value={form.password}
            onChange={(e) =>
              setForm((f) => ({ ...f, password: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={form.roleName}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  roleName: e.target.value as
                    | UserRole.SUPER_ADMIN
                    | UserRole.ADMIN
                    | UserRole.EMPLOYEE,
                }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value={UserRole.EMPLOYEE}>Employee</option>
              <option value={UserRole.ADMIN}>Admin</option>
              <option value={UserRole.SUPER_ADMIN}>Super Admin</option>
            </select>
            <input
              type="text"
              required
              placeholder="Department"
              value={form.department}
              onChange={(e) =>
                setForm((f) => ({ ...f, department: e.target.value }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Create Employee
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Permissions — ${editTarget.fullName}` : ''}
        onClose={() => setEditTarget(null)}
      >
        {editTarget && (
          <form onSubmit={handleSavePermissions} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-lcw-navy">
                Account Status
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as UserStatus)}
                className="mt-1 rounded border border-slate-300 px-3 py-1.5"
              >
                <option value={UserStatus.ACTIVE}>ACTIVE</option>
                <option value={UserStatus.INACTIVE}>INACTIVE</option>
                <option value={UserStatus.SUSPENDED}>SUSPENDED</option>
              </select>
            </div>

            <div>
              <p className="mb-2 font-bold text-lcw-navy">
                Additional Granular Permissions
              </p>
              <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
                {permissionsCatalog.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex items-start gap-2 rounded border border-slate-200 p-2"
                  >
                    <input
                      type="checkbox"
                      checked={editPerms.includes(perm.key)}
                      onChange={(e) =>
                        setEditPerms((prev) =>
                          e.target.checked
                            ? [...prev, perm.key]
                            : prev.filter((k) => k !== perm.key),
                        )
                      }
                    />
                    <span>
                      <strong className="block text-lcw-navy">{perm.key}</strong>
                      <span className="text-slate-500">{perm.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="rounded-lg bg-lcw-navy px-4 py-2 font-bold text-lcw-white"
            >
              Save Permissions
            </button>
          </form>
        )}
      </Modal>
    </CrmShell>
  );
}
