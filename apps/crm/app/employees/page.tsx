'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AttendanceStatus, LeaveStatus, UserRole, UserStatus, normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch } from '../../modules/api-client';

interface EmployeeRecord {
  _id: string;
  employeeCode?: string;
  fullName: string;
  mobile: string;
  email?: string;
  department: string;
  status: UserStatus;
  extraPermissions: string[];
  roleId?: { name: string; permissionKeys: string[] };
}

interface AttendanceEntry {
  _id: string;
  date: string;
  status: AttendanceStatus;
  checkInNote?: string;
  userId?: { fullName: string; employeeCode?: string; department?: string };
}

interface LeaveEntry {
  _id: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: LeaveStatus;
  userId?: { fullName: string; employeeCode?: string; department?: string };
}

interface PermissionCatalogItem {
  key: string;
  module: string;
  description: string;
}

type EmployeeSection = 'attendance' | 'leaves' | 'permissions';
type SectionStatus = 'idle' | 'loading' | 'ready' | 'error';

export default function EmployeesPage() {
  const { user, loading, hasPermission } = useAuth();
  const canReadEmployees = hasPermission('employees.read');
  const [tab, setTab] = useState<'staff' | 'attendance' | 'leaves'>('staff');
  const [tabReady, setTabReady] = useState(false);
  const [attModalOpen, setAttModalOpen] = useState(false);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (requested === 'attendance' || requested === 'leaves' || requested === 'staff') {
      setTab(requested);
    }
    setTabReady(true);
  }, []);
  const staffTable = useServerTable<
    EmployeeRecord,
    { status: string }
  >({
    endpoint: '/employees',
    enabled: tabReady && !loading && Boolean(user) && canReadEmployees && (tab === 'staff' || attModalOpen),
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '' },
  });
  const rows = staffTable.rows;
  const setError = staffTable.setError;
  const error = staffTable.error;
  const [attendanceRows, setAttendanceRows] = useState<AttendanceEntry[]>([]);
  const [leaveRows, setLeaveRows] = useState<LeaveEntry[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<
    PermissionCatalogItem[]
  >([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [attUserId, setAttUserId] = useState('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<AttendanceStatus>(
    AttendanceStatus.PRESENT,
  );
  const [leaveStart, setLeaveStart] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [leaveEnd, setLeaveEnd] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [leaveReason, setLeaveReason] = useState('');
  const [editTarget, setEditTarget] = useState<EmployeeRecord | null>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<UserStatus>(UserStatus.ACTIVE);

  const [form, setForm] = useState({
    fullName: '',
    mobile: '',
    email: '',
    password: '',
    roleName: UserRole.EMPLOYEE as UserRole,
    department: 'Elevators',
  });

  const canWrite = hasPermission('employees.write');
  const inFlight = useRef(new Set<EmployeeSection>());
  const [sectionStatus, setSectionStatus] = useState<Record<EmployeeSection, SectionStatus>>({
    attendance: 'idle', leaves: 'idle', permissions: 'idle',
  });

  // Secondary reads are only triggered by explicit UI actions or a successful write.
  // Never attach the changing table object to an effect that calls reload().
  async function loadSection(section: EmployeeSection) {
    if (loading || !user || !canReadEmployees || (section === 'permissions' && !canWrite)) return;
    if (inFlight.current.has(section)) return;
    inFlight.current.add(section);
    setSectionStatus((prev) => ({ ...prev, [section]: 'loading' }));
    setError(null);
    try {
      if (section === 'permissions') {
        const res = await apiFetch<unknown>('/permissions');
        setPermissionsCatalog(normalizePaginatedPayload<PermissionCatalogItem>(res).data);
      } else if (section === 'attendance') {
        const res = await apiFetch<unknown>('/employees/attendance?limit=100');
        setAttendanceRows(normalizePaginatedPayload<AttendanceEntry>(res).data);
      } else {
        const res = await apiFetch<unknown>('/employees/leaves?limit=100');
        setLeaveRows(normalizePaginatedPayload<LeaveEntry>(res).data);
      }
      setSectionStatus((prev) => ({ ...prev, [section]: 'ready' }));
    } catch (err) {
      setSectionStatus((prev) => ({ ...prev, [section]: 'error' }));
      setError(err instanceof Error ? err.message : 'Failed to load records');
    } finally {
      inFlight.current.delete(section);
    }
  }

  function refreshCurrentTab() {
    if (tab === 'staff') staffTable.reload();
    else void loadSection(tab);
  }

  function selectTab(next: typeof tab) {
    if (next === tab) return;
    setTab(next);
    if (next !== 'staff' && sectionStatus[next] === 'idle') void loadSection(next);
  }

  useEffect(() => {
    if (!attUserId && rows[0]) {
      setAttUserId(rows[0]._id);
    }
  }, [attUserId, rows]);

  async function handleMarkAttendance(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/employees/attendance', {
        method: 'POST',
        body: JSON.stringify({
          userId: attUserId,
          date: attDate,
          status: attStatus,
        }),
      });
      setAttModalOpen(false);
      await loadSection('attendance');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attendance save failed');
    }
  }

  async function handleRequestLeave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/employees/leaves', {
        method: 'POST',
        body: JSON.stringify({
          startDate: leaveStart,
          endDate: leaveEnd,
          reason: leaveReason,
        }),
      });
      setLeaveModalOpen(false);
      setLeaveReason('');
      await loadSection('leaves');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Leave request failed');
    }
  }

  async function handleLeaveDecision(
    id: string,
    status: LeaveStatus.APPROVED | LeaveStatus.REJECTED,
  ) {
    try {
      await apiFetch(`/employees/leaves/${id}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadSection('leaves');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  }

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
      staffTable.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function handleSavePermissions(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget || sectionStatus.permissions !== 'ready') return;
    try {
      await apiFetch(`/employees/${editTarget._id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editStatus,
          extraPermissions: editPerms,
        }),
      });
      setEditTarget(null);
      staffTable.reload();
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
          <p className="font-semibold text-lcw-navy">
            {r.employeeCode ? `${r.employeeCode} • ` : ''}
            {r.fullName}
          </p>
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
              if (sectionStatus.permissions !== 'ready') void loadSection('permissions');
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
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={loading || !canReadEmployees || (tab === 'staff' ? staffTable.loading : sectionStatus[tab] === 'loading')}
            onClick={refreshCurrentTab}
            className="rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue disabled:opacity-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setLeaveModalOpen(true)}
            className="rounded-lg border border-lcw-navy px-3 py-2 text-xs font-bold text-lcw-navy"
          >
            + Request Leave
          </button>
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => setAttModalOpen(true)}
                className="rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue"
              >
                + Mark Attendance
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
              >
                + Add Employee
              </button>
            </>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['staff', `Staff Directory (${staffTable.totalRecords})`],
            ['attendance', `Attendance (${attendanceRows.length})`],
            ['leaves', `Leave Requests (${leaveRows.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => selectTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === key
                ? 'bg-lcw-navy text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'staff' && (
        <DataTable
          columns={columns}
          rowKey={(r) => r._id}
          {...staffTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={staffTable.search}
                onChange={staffTable.setSearch}
                placeholder="Search employee code, name, email, or mobile..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={staffTable.setFilter}
                onResetFilters={staffTable.resetAll}
                fields={[
                  {
                    key: 'status',
                    label: 'Status',
                    value: staffTable.filters.status,
                    options: Object.values(UserStatus).map((st) => ({
                      value: st,
                      label: st.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
            </div>
          }
        />
      )}
      {tab !== 'staff' && sectionStatus[tab] === 'idle' && (
        <p className="mb-3 text-sm text-slate-500">Select Refresh to load records.</p>
      )}
      {tab === 'attendance' && (
        <DataTable
          loading={sectionStatus.attendance === 'loading'}
          rowKey={(r) => r._id}
          rows={attendanceRows}
          columns={[
            {
              key: 'date',
              header: 'Date',
              render: (r) => <span className="font-bold text-lcw-navy">{r.date}</span>,
            },
            {
              key: 'emp',
              header: 'Employee',
              render: (r) =>
                `${r.userId?.employeeCode ? `${r.userId.employeeCode} • ` : ''}${r.userId?.fullName || 'Staff'}`,
            },
            {
              key: 'dept',
              header: 'Department',
              render: (r) => r.userId?.department || '-',
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}
      {tab === 'leaves' && (
        <DataTable
          loading={sectionStatus.leaves === 'loading'}
          rowKey={(r) => r._id}
          rows={leaveRows}
          columns={[
            {
              key: 'emp',
              header: 'Employee',
              render: (r) => r.userId?.fullName || 'Staff',
            },
            {
              key: 'dates',
              header: 'Period',
              render: (r) =>
                `${new Date(r.startDate).toLocaleDateString()} - ${new Date(r.endDate).toLocaleDateString()}`,
            },
            {
              key: 'reason',
              header: 'Reason',
              render: (r) => <span className="text-xs">{r.reason}</span>,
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
                canWrite && r.status === LeaveStatus.PENDING ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleLeaveDecision(r._id, LeaveStatus.APPROVED)
                      }
                      className="rounded bg-lcw-blue px-2.5 py-1 text-xs font-bold text-lcw-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleLeaveDecision(r._id, LeaveStatus.REJECTED)
                      }
                      className="rounded border border-lcw-navy px-2.5 py-1 text-xs font-bold text-lcw-navy"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">-</span>
                ),
            },
          ]}
        />
      )}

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
                  roleName: e.target.value as UserRole,
                }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value={UserRole.EMPLOYEE}>Employee</option>
              <option value={UserRole.MANAGER}>Manager</option>
              <option value={UserRole.PROJECT_MANAGER}>Project Manager</option>
              <option value={UserRole.WEBSITE_MANAGER}>Website Manager</option>
              <option value={UserRole.CONTENT_EDITOR}>Content Editor</option>
              <option value={UserRole.MARKETING_MANAGER}>Marketing Manager</option>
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
              {sectionStatus.permissions === 'loading' && <p>Loading permissions…</p>}
              {sectionStatus.permissions === 'error' && (
                <button type="button" className="text-lcw-blue underline" onClick={() => void loadSection('permissions')}>
                  Retry loading permissions
                </button>
              )}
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
              disabled={sectionStatus.permissions !== 'ready'}
              className="rounded-lg bg-lcw-navy px-4 py-2 font-bold text-lcw-white disabled:opacity-50"
            >
              Save Permissions
            </button>
          </form>
        )}
      </Modal>

      <Modal
        open={attModalOpen}
        title="Mark Employee Attendance"
        onClose={() => setAttModalOpen(false)}
      >
        <form onSubmit={handleMarkAttendance} className="space-y-3 text-sm">
          <select
            required
            value={attUserId}
            onChange={(e) => setAttUserId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            {rows.map((emp) => (
              <option key={emp._id} value={emp._id}>
                {emp.fullName} ({emp.department})
              </option>
            ))}
          </select>
          <input
            type="date"
            required
            value={attDate}
            onChange={(e) => setAttDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <select
            value={attStatus}
            onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            {Object.values(AttendanceStatus).map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
          >
            Save Attendance
          </button>
        </form>
      </Modal>

      <Modal
        open={leaveModalOpen}
        title="Submit Leave Request"
        onClose={() => setLeaveModalOpen(false)}
      >
        <form onSubmit={handleRequestLeave} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              required
              value={leaveStart}
              onChange={(e) => setLeaveStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              type="date"
              required
              value={leaveEnd}
              onChange={(e) => setLeaveEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <textarea
            required
            minLength={3}
            rows={3}
            value={leaveReason}
            onChange={(e) => setLeaveReason(e.target.value)}
            placeholder="Reason for leave..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-navy py-2.5 text-sm font-bold text-lcw-white"
          >
            Submit Leave Request
          </button>
        </form>
      </Modal>
    </CrmShell>
  );
}
