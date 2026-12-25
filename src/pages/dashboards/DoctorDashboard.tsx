import {
  CalendarClock,
  ClipboardPlus,
  LayoutDashboard,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DashboardShell, type NavItem } from '../../components/DashboardShell';
import { EmptyState, KpiTile, Modal, SkeletonRows, StatusText } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n/translations';
import { api, getErrorMessage } from '../../lib/api';
import type { Appointment, DutySlot, Medicine, Patient, Prescription } from '../../types';

export function DoctorDashboard() {
  const { doctorProfile, refreshProfile, language } = useAuth();
  const copy = t(language);

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);

  const [roomNumber, setRoomNumber] = useState(doctorProfile?.roomNumber || 'OPD-102');
  const [maxDaily, setMaxDaily] = useState(doctorProfile?.maxDailyAppointments || 24);
  const [schedule, setSchedule] = useState<DutySlot[]>(doctorProfile?.dutySchedule || []);

  // Consultation & Prescription modal
  const [activeApt, setActiveApt] = useState<Appointment | null>(null);
  const [diagnosis, setDiagnosis] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [vitals, setVitals] = useState({ bp: '120/80 mmHg', pulse: '76 bpm', temp: '98.6°F', weight: '65 kg' });
  const [rxItems, setRxItems] = useState<Array<{ medicineId: string; dosage: string; frequency: string; durationDays: number; quantity: number; instructions: string }>>([]);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [aptRes, patRes, medRes, rxRes] = await Promise.all([
        api.get('/appointments'),
        api.get('/patients?limit=50'),
        api.get('/medicines'),
        api.get('/prescriptions'),
      ]);
      setAppointments(aptRes.data.appointments || []);
      setPatients(patRes.data.patients || []);
      setMedicines(medRes.data.medicines || []);
      setPrescriptions(rxRes.data.prescriptions || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (doctorProfile) {
      setRoomNumber(doctorProfile.roomNumber);
      setMaxDaily(doctorProfile.maxDailyAppointments);
      setSchedule(doctorProfile.dutySchedule || []);
    }
  }, [doctorProfile]);

  async function handleStatusSwitch(next: 'available' | 'busy' | 'on_leave') {
    if (!doctorProfile) return;
    setError('');
    setFeedback('');
    try {
      await api.patch(`/doctors/${doctorProfile._id}/status`, { availability: next });
      await refreshProfile();
      setFeedback(`Availability updated to "${next.replace('_', ' ')}". Synced across hospital dashboards.`);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleAptStatus(aptId: string, status: Appointment['status']) {
    try {
      await api.patch(`/appointments/${aptId}/status`, { status });
      setFeedback(`Token updated to ${status.replace('_', ' ')}.`);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function addRxRow() {
    if (!medicines[0]) return;
    setRxItems((prev) => [
      ...prev,
      { medicineId: medicines[0]._id, dosage: '1 tab', frequency: 'Twice daily', durationDays: 5, quantity: 10, instructions: 'After food' },
    ]);
  }

  async function handleCreatePrescription(e: FormEvent) {
    e.preventDefault();
    if (!activeApt) return;
    setError('');
    setFeedback('');
    try {
      const { data } = await api.post('/prescriptions', {
        appointmentId: activeApt._id,
        diagnosis,
        clinicalNotes,
        vitals,
        items: rxItems,
      });
      setFeedback(`Issued prescription ${data.prescription.prescriptionCode}. Sent to Pharmacy queue for FEFO dispensing.`);
      setActiveApt(null);
      setDiagnosis('');
      setClinicalNotes('');
      setRxItems([]);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleSaveSchedule(e: FormEvent) {
    e.preventDefault();
    if (!doctorProfile) return;
    setError('');
    setFeedback('');
    try {
      await api.patch(`/doctors/${doctorProfile._id}/schedule`, {
        roomNumber,
        maxDailyAppointments: Number(maxDaily),
        dutySchedule: schedule,
      });
      await refreshProfile();
      setFeedback('Duty schedule saved.');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const todaysApts = appointments.filter((a) => a.appointmentDate === today && a.status !== 'cancelled');
  const waitingApts = todaysApts.filter((a) => a.status === 'booked' || a.status === 'checked_in');
  const completedCount = appointments.filter((a) => a.status === 'completed').length;

  const filteredPatients = patients.filter(
    (p) => !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.patientId.toLowerCase().includes(search.toLowerCase())
  );

  const navItems: NavItem[] = [
    { id: 'overview', label: copy.nav.overview, icon: LayoutDashboard },
    { id: 'queue', label: copy.nav.appointments, icon: CalendarClock, badgeCount: waitingApts.length },
    { id: 'patients', label: 'Patient List', icon: Users },
    { id: 'prescriptions', label: copy.nav.prescriptions, icon: ClipboardPlus },
    { id: 'schedule', label: copy.nav.schedule, icon: CalendarClock },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      breadcrumb={navItems.find((n) => n.id === tab)?.label || 'Doctor'}
      globalSearch={search}
      onGlobalSearchChange={setSearch}
    >
      {error && <div className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">{error}</div>}
      {feedback && <div className="mb-4 rounded-lg border border-[#A7E4D5] bg-[#EDF8F5] px-4 py-3 text-xs font-medium text-[#0B7A75]">{feedback}</div>}

      {/* Live Availability Banner Control */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DCE7E5] bg-white p-5">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0D1F3C]">{doctorProfile?.name}</h1>
          <p className="text-xs text-[#516278]">
            {doctorProfile?.specialization} · {doctorProfile?.qualification} · Room {doctorProfile?.roomNumber}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#EFF6F5] p-1" role="group" aria-label="Doctor availability status">
          {(['available', 'busy', 'on_leave'] as const).map((st) => {
            const active = doctorProfile?.availability === st;
            const style =
              active && st === 'available'
                ? 'bg-[#0B7A75] text-white'
                : active && st === 'busy'
                ? 'bg-[#D97706] text-white'
                : active && st === 'on_leave'
                ? 'bg-[#B91C1C] text-white'
                : 'text-[#516278] hover:text-[#0D1F3C]';
            return (
              <button
                key={st}
                type="button"
                onClick={() => handleStatusSwitch(st)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${style}`}
              >
                {copy.common[st]}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="space-y-6 animate-fade-up">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Today's Appointments" value={todaysApts.length} sublabel={`Capacity: ${doctorProfile?.maxDailyAppointments ?? 20}`} tone="teal" />
            <KpiTile label="Waiting Queue" value={waitingApts.length} sublabel="Booked or checked-in" tone="warning" onClick={() => setTab('queue')} />
            <KpiTile label="Completed Consultations" value={completedCount} sublabel="Total recorded" />
            <KpiTile label="Prescriptions Issued" value={prescriptions.length} sublabel="Sent to pharmacy" onClick={() => setTab('prescriptions')} />
          </div>

          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0D1F3C]">Next Patients in Consultation Queue</h2>
              <button type="button" onClick={() => setTab('queue')} className="text-xs font-semibold text-[#0B7A75] hover:underline">
                View all
              </button>
            </div>
            {loading ? (
              <SkeletonRows />
            ) : todaysApts.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No appointments scheduled today" description="New patient bookings will appear automatically." />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE7E5] text-[#516278]">
                      <th className="py-2 pr-4 font-semibold">Token</th>
                      <th className="py-2 pr-4 font-semibold">Patient</th>
                      <th className="py-2 pr-4 font-semibold">Slot</th>
                      <th className="py-2 pr-4 font-semibold">Reason</th>
                      <th className="py-2 pr-4 font-semibold">Status</th>
                      <th className="py-2 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF6F5]">
                    {todaysApts.map((apt) => (
                      <tr key={apt._id} className="hover:bg-[#F7FAFA]">
                        <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{apt.tokenNumber}</td>
                        <td className="py-3 pr-4">
                          <span className="font-medium text-[#0D1F3C]">{apt.patientName}</span>
                          <span className="ml-1.5 text-[11px] text-[#516278]">{apt.patientCode}</span>
                        </td>
                        <td className="py-3 pr-4 font-mono-num text-[#516278]">{apt.timeSlot}</td>
                        <td className="py-3 pr-4 text-[#516278] max-w-xs truncate">{apt.reason}</td>
                        <td className="py-3 pr-4"><StatusText status={apt.status} /></td>
                        <td className="py-3 text-right">
                          {apt.status !== 'completed' && apt.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveApt(apt);
                                setRxItems([]);
                                if (apt.status !== 'in_consultation') handleAptStatus(apt._id, 'in_consultation');
                              }}
                              className="rounded-md bg-[#0B7A75] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#08615D]"
                            >
                              Consult & Rx
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'queue' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">All Assigned Appointments</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Token</th>
                  <th className="py-2 pr-4 font-semibold">Date & Slot</th>
                  <th className="py-2 pr-4 font-semibold">Patient</th>
                  <th className="py-2 pr-4 font-semibold">KYC</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {appointments.map((apt) => (
                  <tr key={apt._id} className="hover:bg-[#F7FAFA]">
                    <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{apt.tokenNumber}</td>
                    <td className="py-3 pr-4 font-mono-num text-[#516278]">{apt.appointmentDate} · {apt.timeSlot}</td>
                    <td className="py-3 pr-4 text-[#0D1F3C]">{apt.patientName}</td>
                    <td className="py-3 pr-4"><StatusText status={apt.patientKycStatus} /></td>
                    <td className="py-3 pr-4"><StatusText status={apt.status} /></td>
                    <td className="py-3 text-right space-x-2">
                      {apt.status !== 'completed' && apt.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveApt(apt);
                            setRxItems([]);
                          }}
                          className="font-semibold text-[#0B7A75] hover:underline"
                        >
                          Write Rx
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

      {tab === 'patients' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Authorized Patient Directory</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Patient ID</th>
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Age / Gender</th>
                  <th className="py-2 pr-4 font-semibold">Blood Group</th>
                  <th className="py-2 pr-4 font-semibold">Phone</th>
                  <th className="py-2 font-semibold">KYC Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {filteredPatients.map((p) => (
                  <tr key={p._id} className="hover:bg-[#F7FAFA]">
                    <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{p.patientId}</td>
                    <td className="py-3 pr-4 font-medium text-[#0D1F3C]">{p.name}</td>
                    <td className="py-3 pr-4 text-[#516278]">{p.age} yrs · {p.gender}</td>
                    <td className="py-3 pr-4 font-semibold text-[#0D1F3C]">{p.bloodGroup}</td>
                    <td className="py-3 pr-4 font-mono-num text-[#516278]">{p.phone}</td>
                    <td className="py-3"><StatusText status={p.kycStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'prescriptions' && (
        <div className="space-y-4 animate-fade-up">
          <h2 className="font-display text-xl font-bold text-[#0D1F3C]">Issued Prescriptions</h2>
          {prescriptions.map((rx) => (
            <div key={rx._id} className="rounded-xl border border-[#DCE7E5] bg-white p-5">
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono-num text-xs font-semibold text-[#0B7A75]">{rx.prescriptionCode}</span>
                  <h3 className="text-base font-bold text-[#0D1F3C]">{rx.patientName} — {rx.diagnosis}</h3>
                  <p className="text-xs text-[#516278]">{rx.clinicalNotes}</p>
                </div>
                <StatusText status={rx.dispenseStatus} />
              </div>
              <div className="mt-3 text-xs text-[#516278]">
                {rx.items.map((it, idx) => (
                  <div key={idx} className="py-1 flex justify-between border-t border-[#EFF6F5]">
                    <span>{it.medicineName} ({it.dosage}, {it.frequency}, {it.durationDays}d)</span>
                    <span className="font-mono-num font-semibold text-[#0D1F3C]">Qty {it.quantity}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'schedule' && (
        <form onSubmit={handleSaveSchedule} className="max-w-2xl rounded-xl border border-[#DCE7E5] bg-white p-6 space-y-4 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Duty Schedule & Capacity</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Consultation Room</label>
              <input value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Max Daily Appointments</label>
              <input type="number" min={1} max={100} value={maxDaily} onChange={(e) => setMaxDaily(Number(e.target.value))} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" />
            </div>
          </div>

          <div className="space-y-2 border-t border-[#EFF6F5] pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0D1F3C]">Weekly Duty Slots</span>
              <button
                type="button"
                onClick={() => setSchedule((s) => [...s, { day: 'Friday', startTime: '09:00', endTime: '13:00', room: roomNumber }])}
                className="text-xs font-semibold text-[#0B7A75] hover:underline"
              >
                + Add Slot
              </button>
            </div>
            {schedule.map((slot, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  value={slot.day}
                  onChange={(e) => {
                    const copyS = [...schedule];
                    copyS[idx].day = e.target.value;
                    setSchedule(copyS);
                  }}
                  className="col-span-4 rounded-lg border border-[#DCE7E5] px-2.5 py-1.5 text-xs"
                />
                <input
                  value={slot.startTime}
                  onChange={(e) => {
                    const copyS = [...schedule];
                    copyS[idx].startTime = e.target.value;
                    setSchedule(copyS);
                  }}
                  className="col-span-3 rounded-lg border border-[#DCE7E5] px-2 py-1.5 font-mono-num text-xs"
                />
                <input
                  value={slot.endTime}
                  onChange={(e) => {
                    const copyS = [...schedule];
                    copyS[idx].endTime = e.target.value;
                    setSchedule(copyS);
                  }}
                  className="col-span-3 rounded-lg border border-[#DCE7E5] px-2 py-1.5 font-mono-num text-xs"
                />
                <button
                  type="button"
                  onClick={() => setSchedule((s) => s.filter((_, i) => i !== idx))}
                  className="col-span-2 flex justify-center text-[#B91C1C]"
                  aria-label="Remove slot"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#08615D]">
            Save Schedule
          </button>
        </form>
      )}

      {/* Consultation & E-Prescription Modal */}
      <Modal
        open={Boolean(activeApt)}
        title={`Consultation — ${activeApt?.patientName || ''}`}
        subtitle={`Token ${activeApt?.tokenNumber} · ${activeApt?.patientCode}`}
        onClose={() => setActiveApt(null)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreatePrescription} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#516278]">BP</label>
              <input value={vitals.bp} onChange={(e) => setVitals({ ...vitals, bp: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#516278]">Pulse</label>
              <input value={vitals.pulse} onChange={(e) => setVitals({ ...vitals, pulse: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#516278]">Temp</label>
              <input value={vitals.temp} onChange={(e) => setVitals({ ...vitals, temp: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#516278]">Weight</label>
              <input value={vitals.weight} onChange={(e) => setVitals({ ...vitals, weight: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-2.5 py-1.5 text-xs" />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Primary Diagnosis</label>
            <input required value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" placeholder="e.g., Acute Viral Fever" />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Consultation Notes & Advice</label>
            <textarea rows={2} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
          </div>

          <div className="border-t border-[#EFF6F5] pt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#0D1F3C]">Prescribed Medicines</span>
              <button type="button" onClick={addRxRow} className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B7A75] hover:underline">
                <Plus className="h-3.5 w-3.5" /> Add Medicine
              </button>
            </div>
            {rxItems.length === 0 ? (
              <p className="text-xs text-[#516278]">No medicines added yet. Click &ldquo;Add Medicine&rdquo; to prescribe from live hospital stock.</p>
            ) : (
              <div className="space-y-2.5">
                {rxItems.map((it, idx) => (
                  <div key={idx} className="grid gap-2 rounded-lg bg-[#F7FAFA] p-3 sm:grid-cols-12 items-center">
                    <select
                      value={it.medicineId}
                      onChange={(e) => {
                        const c = [...rxItems];
                        c[idx].medicineId = e.target.value;
                        setRxItems(c);
                      }}
                      className="sm:col-span-5 rounded-lg border border-[#DCE7E5] bg-white px-2.5 py-1.5 text-xs"
                    >
                      {medicines.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.name} (Avail: {m.usableStock})
                        </option>
                      ))}
                    </select>
                    <input
                      value={it.frequency}
                      onChange={(e) => {
                        const c = [...rxItems];
                        c[idx].frequency = e.target.value;
                        setRxItems(c);
                      }}
                      placeholder="BID"
                      className="sm:col-span-3 rounded-lg border border-[#DCE7E5] px-2 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => {
                        const c = [...rxItems];
                        c[idx].quantity = Number(e.target.value);
                        setRxItems(c);
                      }}
                      className="sm:col-span-2 rounded-lg border border-[#DCE7E5] px-2 py-1.5 font-mono-num text-xs"
                      placeholder="Qty"
                    />
                    <button
                      type="button"
                      onClick={() => setRxItems((r) => r.filter((_, i) => i !== idx))}
                      className="sm:col-span-2 text-xs text-[#B91C1C] hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setActiveApt(null)} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold text-[#0D1F3C]">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2 text-xs font-semibold text-white hover:bg-[#08615D]">
              Complete Consultation & Issue Rx
            </button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
