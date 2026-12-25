import {
  ArrowDownToLine,
  Building2,
  FileBarChart,
  LayoutDashboard,
  ScrollText,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  DepartmentBarChart,
  DispensingTrendChart,
  InventoryExpiryChart,
  VisitTrendChart,
} from '../../components/AnalyticsCharts';
import { DashboardShell, type NavItem } from '../../components/DashboardShell';
import { KpiTile, Modal, SkeletonRows, StatusText } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n/translations';
import { api, downloadCsvReport, getErrorMessage } from '../../lib/api';
import type { AuditLogItem, DashboardPayload, Department, Doctor, User, UserRole } from '../../types';

export function AdminDashboard() {
  const { language } = useAuth();
  const copy = t(language);

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [staff, setStaff] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [deptOpen, setDeptOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({
    name: '',
    nameKn: '',
    code: '',
    floor: 'Ground Floor',
    description: '',
    dailyCapacityPerDoctor: 20,
  });

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [dashRes, staffRes, deptRes, docRes, auditRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/admin/staff'),
        api.get('/departments'),
        api.get('/doctors'),
        api.get('/admin/audit-logs'),
      ]);
      setDashboard(dashRes.data);
      setStaff(staffRes.data.staff || []);
      setDepartments(deptRes.data.departments || []);
      setDoctors(docRes.data.doctors || []);
      setAuditLogs(auditRes.data.logs || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleStaffApproval(id: string, approvalStatus: 'approved' | 'rejected') {
    setError('');
    setFeedback('');
    try {
      await api.patch(`/admin/staff/${id}/approval`, { approvalStatus });
      setFeedback(`Staff account ${approvalStatus}.`);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleRoleChange(id: string, role: UserRole) {
    setError('');
    setFeedback('');
    try {
      await api.patch(`/admin/staff/${id}/role`, { role });
      setFeedback(`Updated staff role to ${role}.`);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleCreateDept(e: FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await api.post('/departments', {
        ...deptForm,
        dailyCapacityPerDoctor: Number(deptForm.dailyCapacityPerDoctor),
      });
      setFeedback(`Added department ${deptForm.name}.`);
      setDeptOpen(false);
      setDeptForm({ name: '', nameKn: '', code: '', floor: 'Ground Floor', description: '', dailyCapacityPerDoctor: 20 });
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const pendingStaffCount = staff.filter((s) => s.approvalStatus === 'pending').length;
  const filteredLogs = auditLogs.filter(
    (l) =>
      !search ||
      l.action.toLowerCase().includes(search.toLowerCase()) ||
      l.actorName.toLowerCase().includes(search.toLowerCase()) ||
      l.details.toLowerCase().includes(search.toLowerCase())
  );

  const navItems: NavItem[] = [
    { id: 'overview', label: copy.nav.overview, icon: LayoutDashboard },
    { id: 'staff', label: copy.nav.staff, icon: UserCheck, badgeCount: pendingStaffCount },
    { id: 'departments', label: copy.nav.departments, icon: Building2 },
    { id: 'doctors', label: copy.nav.doctors, icon: Stethoscope },
    { id: 'reports', label: copy.nav.reports, icon: FileBarChart },
    { id: 'audit', label: copy.nav.auditLogs, icon: ScrollText },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      breadcrumb={navItems.find((n) => n.id === tab)?.label || 'Administrator'}
      globalSearch={search}
      onGlobalSearchChange={setSearch}
    >
      {error && <div role="alert" className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">{error}</div>}
      {feedback && <div className="mb-4 rounded-lg border border-[#A7E4D5] bg-[#EDF8F5] px-4 py-3 text-xs font-medium text-[#0B7A75]">{feedback}</div>}

      {tab === 'overview' && (
        <div className="space-y-6 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0D1F3C]">Operations Overview</h1>
            </div>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className="rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
            >
              Export Reports
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Registered Patients" value={dashboard?.stats.totalPatients ?? 0} sublabel={`${dashboard?.stats.verifiedKycCount ?? 0} verified · ${dashboard?.stats.pendingKycCount ?? 0} pending KYC`} />
            <KpiTile label="Doctors Available" value={`${dashboard?.stats.availableDoctors ?? 0}/${dashboard?.stats.totalDoctors ?? 0}`} sublabel={`${dashboard?.stats.busyDoctors ?? 0} busy · ${dashboard?.stats.onLeaveDoctors ?? 0} leave`} tone="teal" onClick={() => setTab('doctors')} />
            <KpiTile label="Staff Approvals Pending" value={pendingStaffCount} sublabel="Action required" tone={pendingStaffCount > 0 ? 'warning' : 'default'} onClick={() => setTab('staff')} />
            <KpiTile label="Inventory Alerts" value={(dashboard?.stats.lowStockMedicines ?? 0) + (dashboard?.stats.expiredUnits ? 1 : 0)} sublabel={`${dashboard?.stats.lowStockMedicines ?? 0} low stock · ${dashboard?.stats.expiring30Units ?? 0} units ≤30d`} tone={(dashboard?.stats.expiredUnits ?? 0) > 0 ? 'danger' : 'warning'} />
          </div>

          {loading || !dashboard ? (
            <SkeletonRows rows={6} />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <VisitTrendChart data={dashboard.charts.visitTrend} />
              <DepartmentBarChart data={dashboard.charts.departmentAppointments} />
              <InventoryExpiryChart data={dashboard.charts.inventoryBreakdown} />
              <DispensingTrendChart data={dashboard.charts.visitTrend} />
            </div>
          )}
        </div>
      )}

      {tab === 'staff' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Staff Approvals</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Email</th>
                  <th className="py-2 pr-4 font-semibold">Role</th>
                  <th className="py-2 pr-4 font-semibold">Approval</th>
                  <th className="py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {staff.map((u) => (
                  <tr key={u._id} className="hover:bg-[#F7FAFA]">
                    <td className="py-3 pr-4 font-semibold text-[#0D1F3C]">{u.name}</td>
                    <td className="py-3 pr-4 text-[#516278]">{u.email}</td>
                    <td className="py-3 pr-4">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u._id, e.target.value as UserRole)}
                        className="rounded-md border border-[#DCE7E5] bg-white px-2 py-1 text-xs"
                      >
                        <option value="doctor">Doctor</option>
                        <option value="pharmacist">Pharmacist</option>
                        <option value="receptionist">Receptionist</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 pr-4"><StatusText status={u.approvalStatus} /></td>
                    <td className="py-3 text-right space-x-2">
                      {u.approvalStatus !== 'approved' && (
                        <button type="button" onClick={() => handleStaffApproval(u._id, 'approved')} className="rounded-md bg-[#0B7A75] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#08615D]">
                          Approve
                        </button>
                      )}
                      {u.approvalStatus === 'pending' && (
                        <button type="button" onClick={() => handleStaffApproval(u._id, 'rejected')} className="rounded-md border border-[#FECACA] px-3 py-1 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]">
                          Reject
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div className="space-y-4 animate-fade-up">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#0D1F3C]">Clinical Departments</h2>
            <button type="button" onClick={() => setDeptOpen(true)} className="rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white">
              + Add Department
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {departments.map((d) => (
              <div key={d._id} className="rounded-xl border border-[#DCE7E5] bg-white p-5">
                <div className="flex items-start justify-between">
                  <h3 className="text-base font-bold text-[#0D1F3C]">{d.name}</h3>
                  <span className="font-mono-num text-xs font-semibold text-[#0B7A75]">{d.code}</span>
                </div>
                <p className="text-xs text-[#516278]">{d.nameKn}</p>
                <p className="mt-2 text-xs text-[#516278] leading-relaxed">{d.description}</p>
                <div className="mt-4 flex justify-between border-t border-[#EFF6F5] pt-3 text-xs text-[#516278]">
                  <span>{d.floor}</span>
                  <span className="font-mono-num">{d.availableDoctorCount}/{d.doctorCount} doctors avail</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'doctors' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Live Doctor Schedules & Availability</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Code</th>
                  <th className="py-2 pr-4 font-semibold">Doctor</th>
                  <th className="py-2 pr-4 font-semibold">Department</th>
                  <th className="py-2 pr-4 font-semibold">Room</th>
                  <th className="py-2 pr-4 font-semibold">Booked / Cap</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {doctors.map((d) => (
                  <tr key={d._id}>
                    <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{d.doctorCode}</td>
                    <td className="py-3 pr-4 font-medium">{d.name}</td>
                    <td className="py-3 pr-4 text-[#516278]">{d.departmentName}</td>
                    <td className="py-3 pr-4 font-mono-num">{d.roomNumber}</td>
                    <td className="py-3 pr-4 font-mono-num">{d.todaysBooked} / {d.maxDailyAppointments}</td>
                    <td className="py-3"><StatusText status={d.availability} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-4 animate-fade-up">
          <h2 className="font-display text-xl font-bold text-[#0D1F3C]">Reports & Exports</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { type: 'patients' as const, title: 'Patient Register & KYC Report', desc: 'All patient IDs, calculated ages, blood groups, and KYC verification status.' },
              { type: 'inventory' as const, title: 'Batch Inventory & Expiry Report', desc: 'Medicine stock levels, expiry countdowns, low-stock flags, and blocked expired batches.' },
              { type: 'appointments' as const, title: 'Appointments & Token Log', desc: 'Complete booking history, departments, priority tiers, and queue statuses.' },
              { type: 'audit' as const, title: 'System Audit Trail', desc: 'Immutable log of logins, KYC reviews, stock issues, staff approvals, and mutations.' },
            ].map((rep) => (
              <div key={rep.type} className="flex flex-col justify-between rounded-xl border border-[#DCE7E5] bg-white p-5">
                <div>
                  <h3 className="text-base font-bold text-[#0D1F3C]">{rep.title}</h3>
                  <p className="mt-1 text-xs text-[#516278]">{rep.desc}</p>
                </div>
                <div className="mt-5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => downloadCsvReport(rep.type)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                    Download CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5]"
                  >
                    Print / PDF View
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Immutable Audit Logs</h2>
            <button type="button" onClick={() => downloadCsvReport('audit')} className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7E5] px-3 py-1.5 text-xs font-semibold">
              <ArrowDownToLine className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Timestamp</th>
                  <th className="py-2 pr-4 font-semibold">Actor</th>
                  <th className="py-2 pr-4 font-semibold">Role</th>
                  <th className="py-2 pr-4 font-semibold">Action</th>
                  <th className="py-2 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {filteredLogs.map((l) => (
                  <tr key={l._id}>
                    <td className="py-2.5 pr-4 font-mono-num text-[#516278] whitespace-nowrap">{l.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2.5 pr-4 font-medium text-[#0D1F3C]">{l.actorName}</td>
                    <td className="py-2.5 pr-4 text-[#516278]">{l.actorRole}</td>
                    <td className="py-2.5 pr-4 font-mono-num text-[#0B7A75] font-semibold">{l.action}</td>
                    <td className="py-2.5 text-[#516278]">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={deptOpen} title="Add Clinical Department" onClose={() => setDeptOpen(false)}>
        <form onSubmit={handleCreateDept} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Department Name (English)</label>
              <input required value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Department Name (Kannada)</label>
              <input value={deptForm.nameKn} onChange={(e) => setDeptForm({ ...deptForm, nameKn: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Code (e.g., ENT)</label>
              <input required maxLength={6} value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Location / Floor</label>
              <input value={deptForm.floor} onChange={(e) => setDeptForm({ ...deptForm, floor: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Description</label>
            <input value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDeptOpen(false)} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2 text-xs font-semibold text-white">Create Department</button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
