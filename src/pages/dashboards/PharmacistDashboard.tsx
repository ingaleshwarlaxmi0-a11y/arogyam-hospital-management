import {
  AlertTriangle,
  ArrowDownToLine,
  ClipboardCheck,
  History,
  LayoutDashboard,
  Pill,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DispensingTrendChart, InventoryExpiryChart } from '../../components/AnalyticsCharts';
import { DashboardShell, type NavItem } from '../../components/DashboardShell';
import { ConfirmDialog, EmptyState, KpiTile, Modal, SkeletonRows, StatusText } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n/translations';
import { api, downloadCsvReport, getErrorMessage } from '../../lib/api';
import type { DashboardPayload, InventoryTransaction, Medicine, Prescription } from '../../types';

interface AlertItem {
  batchId?: string;
  medicineId: string;
  medicineName: string;
  batchNumber?: string;
  expiryDate?: string;
  daysToExpiry?: number;
  quantity?: number;
  usableStock?: number;
  minStock?: number;
  deficit?: number;
  supplier: string;
}

interface ForecastRow {
  medicineId: string;
  name: string;
  category: string;
  usableStock: number;
  minStock: number;
  recordedOutQty: number;
  dailyVelocity: number;
  projected30d: number;
  daysOfCover: number;
  suggestedOrder: number;
  riskLevel: 'high' | 'medium' | 'low';
}

export function PharmacistDashboard() {
  const { language } = useAuth();
  const copy = t(language);

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [alertTab, setAlertTab] = useState<'expired' | 'within30' | 'within60' | 'within90' | 'lowStock'>('expired');

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<{
    expired: AlertItem[];
    within30: AlertItem[];
    within60: AlertItem[];
    within90: AlertItem[];
    lowStock: AlertItem[];
  }>({ expired: [], within30: [], within60: [], within90: [], lowStock: [] });
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [forecasts, setForecasts] = useState<ForecastRow[]>([]);

  // Modals
  const [addMedOpen, setAddMedOpen] = useState(false);
  const [editMed, setEditMed] = useState<Medicine | null>(null);
  const [receiveMed, setReceiveMed] = useState<Medicine | null>(null);
  const [issueMed, setIssueMed] = useState<Medicine | null>(null);
  const [writeoffTarget, setWriteoffTarget] = useState<AlertItem | null>(null);

  // Forms
  const [medForm, setMedForm] = useState({
    name: '',
    genericName: '',
    category: 'Antibiotic',
    manufacturer: '',
    dosageForm: 'Tablet',
    strength: '',
    minStock: 100,
    unitPrice: 5,
    supplier: 'State Medical Supplies Corp',
  });
  const [rcvForm, setRcvForm] = useState({
    batchNumber: '',
    manufacturingDate: new Date().toISOString().slice(0, 10),
    expiryDate: '',
    quantity: 100,
    supplier: '',
    notes: '',
  });
  const [issueForm, setIssueForm] = useState({
    quantity: 10,
    batchId: '', // empty = automatic FEFO!
    notes: '',
  });

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [dashRes, medRes, alertRes, rxRes, txnRes, fcRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/medicines'),
        api.get('/medicines/alerts'),
        api.get('/prescriptions'),
        api.get('/medicines/transactions'),
        api.get('/medicines/forecast'),
      ]);
      setDashboard(dashRes.data);
      setMedicines(medRes.data.medicines || []);
      setCategories(medRes.data.categories || []);
      setAlerts(alertRes.data);
      setPrescriptions(rxRes.data.prescriptions || []);
      setTransactions(txnRes.data.transactions || []);
      setForecasts(fcRes.data.forecasts || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSaveMedicine(e: FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      if (editMed) {
        await api.put(`/medicines/${editMed._id}`, medForm);
        setFeedback(`Updated medicine ${medForm.name}.`);
      } else {
        await api.post('/medicines', medForm);
        setFeedback(`Added medicine ${medForm.name}.`);
      }
      setAddMedOpen(false);
      setEditMed(null);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleReceiveStock(e: FormEvent) {
    e.preventDefault();
    if (!receiveMed) return;
    setError('');
    setFeedback('');
    try {
      await api.post('/medicines/receive', {
        medicineId: receiveMed._id,
        ...rcvForm,
        quantity: Number(rcvForm.quantity),
        supplier: rcvForm.supplier || receiveMed.supplier,
      });
      setFeedback(`Received ${rcvForm.quantity} units of ${receiveMed.name} (Batch ${rcvForm.batchNumber}).`);
      setReceiveMed(null);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleIssueStock(e: FormEvent) {
    e.preventDefault();
    if (!issueMed) return;
    setError('');
    setFeedback('');
    try {
      const { data } = await api.post('/medicines/issue', {
        medicineId: issueMed._id,
        quantity: Number(issueForm.quantity),
        batchId: issueForm.batchId || undefined,
        notes: issueForm.notes || 'Counter issue',
      });
      const summary = (data.transactions || []).map((t: InventoryTransaction) => `${t.batchNumber} (${t.quantity})`).join(', ');
      setFeedback(`Dispensed ${issueForm.quantity} units of ${issueMed.name} via FEFO: ${summary}`);
      setIssueMed(null);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleDispenseRx(rx: Prescription) {
    setError('');
    setFeedback('');
    try {
      const { data } = await api.post(`/prescriptions/${rx._id}/dispense`);
      const detail = (data.dispensedLog || []).map((d: { medicineName: string; batchNumber: string; qty: number }) => `${d.medicineName}: ${d.qty} from ${d.batchNumber}`).join('; ');
      setFeedback(`Dispensed ${rx.prescriptionCode} via FEFO — ${detail}`);
      if (data.warnings?.length) {
        setError(`Partial shortage warnings: ${data.warnings.join(' | ')}`);
      }
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleConfirmWriteoff() {
    if (!writeoffTarget?.batchId) return;
    setError('');
    setFeedback('');
    try {
      await api.post(`/medicines/batches/${writeoffTarget.batchId}/writeoff`, {
        notes: 'Quarantined expired batch disposed per pharmacy safety policy.',
      });
      setFeedback(`Wrote off expired batch ${writeoffTarget.batchNumber}.`);
      setWriteoffTarget(null);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
      setWriteoffTarget(null);
    }
  }

  const filteredMeds = medicines.filter((m) => {
    if (categoryFilter && m.category !== categoryFilter) return false;
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      m.name.toLowerCase().includes(s) ||
      m.genericName.toLowerCase().includes(s) ||
      m.batches.some((b) => b.batchNumber.toLowerCase().includes(s))
    );
  });

  const pendingRx = prescriptions.filter((r) => r.dispenseStatus !== 'dispensed');
  const totalAlertCount = alerts.expired.length + alerts.within30.length + alerts.lowStock.length;

  const navItems: NavItem[] = [
    { id: 'overview', label: copy.nav.overview, icon: LayoutDashboard },
    { id: 'inventory', label: copy.nav.inventory, icon: Pill },
    { id: 'alerts', label: copy.nav.alerts, icon: AlertTriangle, badgeCount: totalAlertCount },
    { id: 'prescriptions', label: copy.nav.prescriptions, icon: ClipboardCheck, badgeCount: pendingRx.length },
    { id: 'transactions', label: copy.nav.transactions, icon: History },
    { id: 'forecast', label: copy.nav.forecast, icon: TrendingUp },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      breadcrumb={navItems.find((n) => n.id === tab)?.label || 'Pharmacy'}
      globalSearch={search}
      onGlobalSearchChange={setSearch}
    >
      {error && <div role="alert" className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">{error}</div>}
      {feedback && <div className="mb-4 rounded-lg border border-[#A7E4D5] bg-[#EDF8F5] px-4 py-3 text-xs font-medium text-[#0B7A75]">{feedback}</div>}

      {tab === 'overview' && (
        <div className="space-y-6 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0D1F3C]">Pharmacy Inventory</h1>
              <p className="text-xs text-[#516278]">FEFO active · Expired blocked</p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => downloadCsvReport('inventory')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5]"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditMed(null);
                  setMedForm({
                    name: '',
                    genericName: '',
                    category: 'Antibiotic',
                    manufacturer: '',
                    dosageForm: 'Tablet',
                    strength: '',
                    minStock: 100,
                    unitPrice: 5,
                    supplier: 'State Medical Supplies Corp',
                  });
                  setAddMedOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Medicine
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Usable Stock Units" value={dashboard?.stats.totalUsableUnits ?? 0} sublabel={`${dashboard?.stats.totalMedicines ?? 0} master medicines`} tone="teal" onClick={() => setTab('inventory')} />
            <KpiTile label="Low-Stock Medicines" value={alerts.lowStock.length} sublabel="Below minimum threshold" tone={alerts.lowStock.length > 0 ? 'warning' : 'default'} onClick={() => { setAlertTab('lowStock'); setTab('alerts'); }} />
            <KpiTile label="Expiring ≤30 Days" value={alerts.within30.length} sublabel={`${alerts.within60.length} in 31–60d · ${alerts.within90.length} in 61–90d`} tone={alerts.within30.length > 0 ? 'warning' : 'default'} onClick={() => { setAlertTab('within30'); setTab('alerts'); }} />
            <KpiTile label="Expired (Blocked)" value={alerts.expired.length} sublabel={`${dashboard?.stats.expiredUnits ?? 0} units quarantined`} tone={alerts.expired.length > 0 ? 'danger' : 'default'} onClick={() => { setAlertTab('expired'); setTab('alerts'); }} />
          </div>

          {dashboard && (
            <div className="grid gap-6 lg:grid-cols-2">
              <InventoryExpiryChart data={dashboard.charts.inventoryBreakdown} />
              <DispensingTrendChart data={dashboard.charts.visitTrend} />
            </div>
          )}
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter('')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${!categoryFilter ? 'bg-[#0D1F3C] text-white' : 'bg-white border border-[#DCE7E5] text-[#516278]'}`}
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${categoryFilter === cat ? 'bg-[#0B7A75] text-white' : 'bg-white border border-[#DCE7E5] text-[#516278]'}`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setEditMed(null);
                setAddMedOpen(true);
              }}
              className="rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
            >
              + New Medicine
            </button>
          </div>

          {loading ? (
            <SkeletonRows />
          ) : (
            <div className="space-y-4">
              {filteredMeds.map((med) => (
                <div key={med._id} className="rounded-xl border border-[#DCE7E5] bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[#0D1F3C]">{med.name}</h3>
                        <span className="text-xs text-[#516278]">· {med.genericName}</span>
                        <span className="text-xs text-[#516278]">· {med.category}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#516278]">
                        {med.manufacturer} · Supplier: {med.supplier} · Min Stock: <span className="font-mono-num">{med.minStock}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`font-mono-num text-sm font-bold ${med.isLowStock ? 'text-[#B45309]' : 'text-[#0B7A75]'}`}>
                        {med.usableStock} usable
                      </span>
                      {med.expiredStock > 0 && (
                        <span className="font-mono-num text-xs font-semibold text-[#B91C1C]">({med.expiredStock} expired)</span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setReceiveMed(med);
                          setRcvForm({
                            batchNumber: '',
                            manufacturingDate: new Date().toISOString().slice(0, 10),
                            expiryDate: '',
                            quantity: 100,
                            supplier: med.supplier,
                            notes: '',
                          });
                        }}
                        className="rounded-lg border border-[#DCE7E5] px-3 py-1.5 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5]"
                      >
                        Receive Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIssueMed(med);
                          setIssueForm({ quantity: 10, batchId: '', notes: '' });
                        }}
                        className="rounded-lg bg-[#0B7A75] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#08615D]"
                      >
                        Issue (FEFO)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditMed(med);
                          setMedForm({
                            name: med.name,
                            genericName: med.genericName,
                            category: med.category,
                            manufacturer: med.manufacturer,
                            dosageForm: med.dosageForm,
                            strength: med.strength,
                            minStock: med.minStock,
                            unitPrice: med.unitPrice,
                            supplier: med.supplier,
                          });
                          setAddMedOpen(true);
                        }}
                        className="text-xs font-semibold text-[#516278] hover:text-[#0D1F3C]"
                      >
                        Edit
                      </button>
                    </div>
                  </div>

                  {/* Batch-wise Table */}
                  <div className="mt-4 overflow-x-auto border-t border-[#EFF6F5] pt-3">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-[#516278]">
                          <th className="py-1.5 pr-4 font-semibold">Batch #</th>
                          <th className="py-1.5 pr-4 font-semibold">Mfg Date</th>
                          <th className="py-1.5 pr-4 font-semibold">Expiry Date</th>
                          <th className="py-1.5 pr-4 font-semibold">Days Left</th>
                          <th className="py-1.5 pr-4 font-semibold">Qty</th>
                          <th className="py-1.5 text-right font-semibold">Safety State</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFF6F5]">
                        {med.batches.map((b) => {
                          const state = b.isExpired
                            ? 'expired'
                            : b.daysToExpiry <= 30
                            ? 'expiring_30'
                            : b.daysToExpiry <= 60
                            ? 'expiring_60'
                            : 'ok';
                          const label = b.isExpired
                            ? 'Expired — Blocked'
                            : b.daysToExpiry <= 30
                            ? 'FEFO Priority (≤30d)'
                            : b.daysToExpiry <= 60
                            ? 'Watch (31–60d)'
                            : b.daysToExpiry <= 90
                            ? 'Notice (61–90d)'
                            : 'Healthy';
                          return (
                            <tr key={b._id}>
                              <td className="py-2 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{b.batchNumber}</td>
                              <td className="py-2 pr-4 font-mono-num text-[#516278]">{b.manufacturingDate}</td>
                              <td className="py-2 pr-4 font-mono-num text-[#516278]">{b.expiryDate}</td>
                              <td className={`py-2 pr-4 font-mono-num font-semibold ${b.isExpired ? 'text-[#B91C1C]' : b.daysToExpiry <= 30 ? 'text-[#B45309]' : 'text-[#0D1F3C]'}`}>
                                {b.daysToExpiry}d
                              </td>
                              <td className="py-2 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{b.quantity}</td>
                              <td className="py-2 text-right">
                                <StatusText status={state} label={label} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="space-y-4 animate-fade-up">
          <div className="flex flex-wrap gap-1 rounded-lg bg-[#EFF6F5] p-1 w-fit">
            {[
              { id: 'expired', label: `Expired (${alerts.expired.length})` },
              { id: 'within30', label: `≤30 Days (${alerts.within30.length})` },
              { id: 'within60', label: `31–60 Days (${alerts.within60.length})` },
              { id: 'within90', label: `61–90 Days (${alerts.within90.length})` },
              { id: 'lowStock', label: `Low Stock (${alerts.lowStock.length})` },
            ].map((tItem) => (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setAlertTab(tItem.id as typeof alertTab)}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  alertTab === tItem.id ? 'bg-white text-[#0D1F3C] shadow-xs' : 'text-[#516278]'
                }`}
              >
                {tItem.label}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6">
            {alerts[alertTab].length === 0 ? (
              <EmptyState title="No Alerts" description="All batches healthy." />
            ) : alertTab === 'lowStock' ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE7E5] text-[#516278]">
                    <th className="py-2 pr-4 font-semibold">Medicine</th>
                    <th className="py-2 pr-4 font-semibold">Usable Qty</th>
                    <th className="py-2 pr-4 font-semibold">Min Stock</th>
                    <th className="py-2 pr-4 font-semibold">Deficit</th>
                    <th className="py-2 font-semibold">Supplier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF6F5]">
                  {alerts.lowStock.map((item) => (
                    <tr key={item.medicineId}>
                      <td className="py-3 pr-4 font-semibold text-[#0D1F3C]">{item.medicineName}</td>
                      <td className="py-3 pr-4 font-mono-num text-[#B45309] font-semibold">{item.usableStock}</td>
                      <td className="py-3 pr-4 font-mono-num">{item.minStock}</td>
                      <td className="py-3 pr-4 font-mono-num text-[#B91C1C] font-semibold">-{item.deficit}</td>
                      <td className="py-3 text-[#516278]">{item.supplier}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE7E5] text-[#516278]">
                    <th className="py-2 pr-4 font-semibold">Medicine</th>
                    <th className="py-2 pr-4 font-semibold">Batch #</th>
                    <th className="py-2 pr-4 font-semibold">Expiry Date</th>
                    <th className="py-2 pr-4 font-semibold">Days Left</th>
                    <th className="py-2 pr-4 font-semibold">Qty</th>
                    <th className="py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF6F5]">
                  {alerts[alertTab].map((item) => (
                    <tr key={item.batchId}>
                      <td className="py-3 pr-4 font-semibold text-[#0D1F3C]">{item.medicineName}</td>
                      <td className="py-3 pr-4 font-mono-num">{item.batchNumber}</td>
                      <td className="py-3 pr-4 font-mono-num text-[#516278]">{item.expiryDate}</td>
                      <td className={`py-3 pr-4 font-mono-num font-semibold ${(item.daysToExpiry ?? 0) < 0 ? 'text-[#B91C1C]' : 'text-[#B45309]'}`}>
                        {item.daysToExpiry}d
                      </td>
                      <td className="py-3 pr-4 font-mono-num">{item.quantity}</td>
                      <td className="py-3 text-right">
                        {alertTab === 'expired' ? (
                          <button
                            type="button"
                            onClick={() => setWriteoffTarget(item)}
                            className="rounded-md bg-[#B91C1C] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#991B1B]"
                          >
                            Write Off Batch
                          </button>
                        ) : (
                          <span className="text-[#0B7A75] font-medium">FEFO Active</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'prescriptions' && (
        <div className="space-y-4 animate-fade-up">
          <h2 className="font-display text-xl font-bold text-[#0D1F3C]">Prescription Dispensing Queue (FEFO)</h2>
          {prescriptions.map((rx) => (
            <div key={rx._id} className="rounded-xl border border-[#DCE7E5] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="font-mono-num text-xs font-semibold text-[#0B7A75]">{rx.prescriptionCode}</span>
                  <h3 className="text-base font-bold text-[#0D1F3C]">{rx.patientName} ({rx.patientCode})</h3>
                  <p className="text-xs text-[#516278]">{rx.doctorName} · {rx.diagnosis}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={rx.dispenseStatus} />
                  {rx.dispenseStatus !== 'dispensed' && (
                    <button
                      type="button"
                      onClick={() => handleDispenseRx(rx)}
                      className="rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
                    >
                      Dispense via FEFO
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-3 divide-y divide-[#EFF6F5] text-xs">
                {rx.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between py-2">
                    <span className="text-[#0D1F3C] font-medium">{it.medicineName} — {it.dosage}, {it.frequency}</span>
                    <span className="font-mono-num text-[#516278]">Dispensed {it.dispensedQuantity} / {it.quantity}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'transactions' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Stock Transaction Ledger</h2>
            <button
              type="button"
              onClick={() => downloadCsvReport('inventory')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7E5] px-3 py-1.5 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5]"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Time</th>
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">Medicine</th>
                  <th className="py-2 pr-4 font-semibold">Batch</th>
                  <th className="py-2 pr-4 font-semibold">Qty Delta</th>
                  <th className="py-2 pr-4 font-semibold">By</th>
                  <th className="py-2 font-semibold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {transactions.map((txn) => (
                  <tr key={txn._id} className="hover:bg-[#F7FAFA]">
                    <td className="py-2.5 pr-4 font-mono-num text-[#516278]">{txn.createdAt.slice(0, 10)}</td>
                    <td className="py-2.5 pr-4">
                      <span className={`font-semibold ${txn.type === 'IN' ? 'text-[#0B7A75]' : txn.type === 'OUT' ? 'text-[#0D1F3C]' : 'text-[#B91C1C]'}`}>
                        {txn.type}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-[#0D1F3C]">{txn.medicineName}</td>
                    <td className="py-2.5 pr-4 font-mono-num">{txn.batchNumber}</td>
                    <td className="py-2.5 pr-4 font-mono-num">
                      {txn.type === 'IN' ? `+${txn.quantity}` : `-${txn.quantity}`} ({txn.previousQuantity}→{txn.newQuantity})
                    </td>
                    <td className="py-2.5 pr-4 text-[#516278]">{txn.performedByName}</td>
                    <td className="py-2.5 text-[#516278] max-w-xs truncate">{txn.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'forecast' && (
        <div className="space-y-6 animate-fade-up">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0D1F3C]">30-Day Forecast</h2>
          </div>
          <div className="rounded-xl border border-[#DCE7E5] bg-white p-5">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={forecasts.slice(0, 8)} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFF6F5" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#516278' }} interval={0} angle={-12} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 11, fill: '#516278' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="usableStock" name="Usable Stock" fill="#0B7A75" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="projected30d" name="Projected 30d Demand" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Medicine</th>
                  <th className="py-2 pr-4 font-semibold">Usable Stock</th>
                  <th className="py-2 pr-4 font-semibold">Daily Velocity</th>
                  <th className="py-2 pr-4 font-semibold">Projected 30d</th>
                  <th className="py-2 pr-4 font-semibold">Days of Cover</th>
                  <th className="py-2 pr-4 font-semibold">Suggested Reorder</th>
                  <th className="py-2 font-semibold">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {forecasts.map((f) => (
                  <tr key={f.medicineId}>
                    <td className="py-3 pr-4 font-semibold text-[#0D1F3C]">{f.name}</td>
                    <td className="py-3 pr-4 font-mono-num">{f.usableStock}</td>
                    <td className="py-3 pr-4 font-mono-num">{f.dailyVelocity}/day</td>
                    <td className="py-3 pr-4 font-mono-num">{f.projected30d}</td>
                    <td className="py-3 pr-4 font-mono-num font-semibold">{f.daysOfCover}d</td>
                    <td className="py-3 pr-4 font-mono-num font-bold text-[#0B7A75]">{f.suggestedOrder}</td>
                    <td className="py-3"><StatusText status={f.riskLevel} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Medicine Modal */}
      <Modal open={addMedOpen} title={editMed ? 'Edit Medicine' : 'Add Medicine to Master'} onClose={() => setAddMedOpen(false)}>
        <form onSubmit={handleSaveMedicine} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Medicine Name</label>
              <input required value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Generic Name</label>
              <input required value={medForm.genericName} onChange={(e) => setMedForm({ ...medForm, genericName: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Category</label>
              <input required value={medForm.category} onChange={(e) => setMedForm({ ...medForm, category: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Manufacturer</label>
              <input required value={medForm.manufacturer} onChange={(e) => setMedForm({ ...medForm, manufacturer: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Minimum Stock Alert</label>
              <input type="number" min={0} required value={medForm.minStock} onChange={(e) => setMedForm({ ...medForm, minStock: Number(e.target.value) })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Supplier</label>
              <input required value={medForm.supplier} onChange={(e) => setMedForm({ ...medForm, supplier: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddMedOpen(false)} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2 text-xs font-semibold text-white">Save Medicine</button>
          </div>
        </form>
      </Modal>

      {/* Receive Batch Modal */}
      <Modal open={Boolean(receiveMed)} title={`Receive Batch — ${receiveMed?.name || ''}`} onClose={() => setReceiveMed(null)}>
        <form onSubmit={handleReceiveStock} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Batch Number</label>
              <input required value={rcvForm.batchNumber} onChange={(e) => setRcvForm({ ...rcvForm, batchNumber: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" placeholder="BATCH-2026-K1" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Quantity Received</label>
              <input type="number" min={1} required value={rcvForm.quantity} onChange={(e) => setRcvForm({ ...rcvForm, quantity: Number(e.target.value) })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Manufacturing Date</label>
              <input type="date" required value={rcvForm.manufacturingDate} onChange={(e) => setRcvForm({ ...rcvForm, manufacturingDate: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Expiry Date</label>
              <input type="date" required value={rcvForm.expiryDate} onChange={(e) => setRcvForm({ ...rcvForm, expiryDate: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Supplier / Notes</label>
            <input value={rcvForm.notes} onChange={(e) => setRcvForm({ ...rcvForm, notes: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" placeholder="PO reference or delivery note" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReceiveMed(null)} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2 text-xs font-semibold text-white">Receive Into Stock</button>
          </div>
        </form>
      </Modal>

      {/* Issue Stock (FEFO) Modal */}
      <Modal
        open={Boolean(issueMed)}
        title={`Issue Stock — ${issueMed?.name || ''}`}
        subtitle="Leave batch on Auto-FEFO to automatically dispense earliest-expiring safe stock. Expired batches are strictly blocked."
        onClose={() => setIssueMed(null)}
      >
        <form onSubmit={handleIssueStock} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Quantity to Issue</label>
            <input type="number" min={1} required value={issueForm.quantity} onChange={(e) => setIssueForm({ ...issueForm, quantity: Number(e.target.value) })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Batch Selection</label>
            <select value={issueForm.batchId} onChange={(e) => setIssueForm({ ...issueForm, batchId: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm">
              <option value="">Auto-FEFO (Recommended — earliest safe expiry)</option>
              {issueMed?.batches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.batchNumber} · Exp {b.expiryDate} · Qty {b.quantity} {b.isExpired ? '[EXPIRED - BLOCKED]' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Notes</label>
            <input value={issueForm.notes} onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" placeholder="OPD counter / ward issue" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setIssueMed(null)} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2 text-xs font-semibold text-white">Issue Stock</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(writeoffTarget)}
        title="Write Off Expired Batch"
        message={`Write off ${writeoffTarget?.quantity} expired units of ${writeoffTarget?.medicineName} (Batch ${writeoffTarget?.batchNumber})? This permanently sets batch quantity to 0 and records an audit entry.`}
        confirmLabel="Confirm Write-Off"
        destructive
        onConfirm={handleConfirmWriteoff}
        onCancel={() => setWriteoffTarget(null)}
      />
    </DashboardShell>
  );
}
