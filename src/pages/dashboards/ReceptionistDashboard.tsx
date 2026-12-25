import {
  CalendarPlus,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DashboardShell, type NavItem } from '../../components/DashboardShell';
import { KpiTile, Modal, SkeletonRows, StatusText } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n/translations';
import { api, getErrorMessage } from '../../lib/api';
import { isValidPhone10, sanitizePhone10 } from '../../lib/validation';
import type { Appointment, DashboardPayload, Doctor, Patient } from '../../types';

interface DuplicateMatch {
  _id: string;
  patientId: string;
  name: string;
  phone: string;
  dob: string;
  reasons: string[];
}

export function ReceptionistDashboard() {
  const { language } = useAuth();
  const copy = t(language);

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  // Registration & live duplicate detection
  const [regForm, setRegForm] = useState({
    name: '',
    dob: '1992-05-10',
    gender: 'female',
    bloodGroup: 'O+',
    phone: '',
    address: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    kycIdType: 'Fictional Health Card',
    kycIdMasked: '',
  });
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);

  // Assisted Booking
  const [bkPatientId, setBkPatientId] = useState('');
  const [bkDoctorId, setBkDoctorId] = useState('');
  const [bkDate, setBkDate] = useState(new Date().toISOString().slice(0, 10));
  const [bkSlot, setBkSlot] = useState('10:00 AM');
  const [bkReason, setBkReason] = useState('');
  const [bkPriority, setBkPriority] = useState<'normal' | 'senior' | 'urgent'>('normal');

  // KYC Modal & QR Modal
  const [kycTarget, setKycTarget] = useState<Patient | null>(null);
  const [kycDecision, setKycDecision] = useState<'verified' | 'rejected'>('verified');
  const [kycNotes, setKycNotes] = useState('');
  const [qrView, setQrView] = useState<{ patient: Patient; url: string } | null>(null);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [dashRes, patRes, docRes, aptRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/patients?limit=100'),
        api.get('/doctors'),
        api.get('/appointments'),
      ]);
      setDashboard(dashRes.data);
      setPatients(patRes.data.patients || []);
      setDoctors(docRes.data.doctors || []);
      setAppointments(aptRes.data.appointments || []);
      if (patRes.data.patients?.[0]?._id && !bkPatientId) setBkPatientId(patRes.data.patients[0]._id);
      if (docRes.data.doctors?.[0]?._id && !bkDoctorId) setBkDoctorId(docRes.data.doctors[0]._id);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function runDuplicateCheck() {
    if (!regForm.phone && !regForm.name && !regForm.kycIdMasked) return;
    try {
      const { data } = await api.post('/patients/check-duplicate', {
        name: regForm.name,
        phone: regForm.phone,
        dob: regForm.dob,
        kycIdMasked: regForm.kycIdMasked,
      });
      setDuplicates(data.duplicates || []);
    } catch {
      // Quietly ignore
    }
  }

  async function handleRegisterPatient(e: FormEvent, override = false) {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (!isValidPhone10(regForm.phone) || !isValidPhone10(regForm.emergencyContactPhone)) {
      setError('Mobile and emergency numbers must be exactly 10 digits.');
      return;
    }
    try {
      const { data } = await api.post('/patients', { ...regForm, overrideDuplicate: override });
      setFeedback(`Registered ${data.patient.name} (${data.patient.patientId}).`);
      setRegForm({
        name: '',
        dob: '1992-05-10',
        gender: 'female',
        bloodGroup: 'O+',
        phone: '',
        address: '',
        emergencyContactName: '',
        emergencyContactPhone: '',
        kycIdType: 'Health Card',
        kycIdMasked: '',
      });
      setDuplicates([]);
      await loadAll();
    } catch (err: unknown) {
      setError(getErrorMessage(err));
      await runDuplicateCheck();
    }
  }

  async function handleKycSubmit(e: FormEvent) {
    e.preventDefault();
    if (!kycTarget) return;
    setError('');
    setFeedback('');
    try {
      await api.patch(`/patients/${kycTarget._id}/kyc`, { kycStatus: kycDecision, kycNotes });
      setFeedback(`KYC updated to ${kycDecision} for ${kycTarget.patientId}.`);
      setKycTarget(null);
      setKycNotes('');
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleAssistBook(e: FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      const { data } = await api.post('/appointments', {
        patientId: bkPatientId,
        doctorId: bkDoctorId,
        appointmentDate: bkDate,
        timeSlot: bkSlot,
        reason: bkReason || 'Walk-in desk registration',
        priority: bkPriority,
      });
      setFeedback(`Generated Token ${data.appointment.tokenNumber} for ${data.appointment.patientName}.`);
      setBkReason('');
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function handleQueueStatus(aptId: string, status: Appointment['status']) {
    try {
      await api.patch(`/appointments/${aptId}/status`, { status });
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  async function openQr(patient: Patient) {
    const { data } = await api.get(`/patients/${patient._id}/qr`);
    setQrView({ patient, url: data.qrDataUrl });
  }

  const pendingKyc = patients.filter((p) => p.kycStatus === 'pending' || p.kycStatus === 'unverified');
  const today = new Date().toISOString().slice(0, 10);
  const queueToday = appointments.filter((a) => a.appointmentDate === today && a.status !== 'cancelled');
  const filteredPatients = patients.filter(
    (p) =>
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.patientId.toLowerCase().includes(search.toLowerCase()) ||
      p.phone.includes(search)
  );

  const navItems: NavItem[] = [
    { id: 'overview', label: copy.nav.overview, icon: LayoutDashboard },
    { id: 'register', label: 'Register Patient', icon: UserPlus },
    { id: 'kyc', label: 'KYC Queue', icon: ShieldCheck, badgeCount: pendingKyc.length },
    { id: 'patients', label: copy.nav.patients, icon: Users },
    { id: 'booking', label: 'Book & Tokens', icon: CalendarPlus },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      breadcrumb={navItems.find((n) => n.id === tab)?.label || 'Reception'}
      globalSearch={search}
      onGlobalSearchChange={setSearch}
    >
      {error && <div role="alert" className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">{error}</div>}
      {feedback && <div className="mb-4 rounded-lg border border-[#A7E4D5] bg-[#EDF8F5] px-4 py-3 text-xs font-medium text-[#0B7A75]">{feedback}</div>}

      {tab === 'overview' && (
        <div className="space-y-6 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0D1F3C]">Front Desk Queue</h1>
            </div>
            <button
              type="button"
              onClick={() => setTab('register')}
              className="rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
            >
              + Register Patient
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Registered Patients" value={dashboard?.stats.totalPatients ?? 0} sublabel={`${dashboard?.stats.verifiedKycCount ?? 0} KYC verified`} onClick={() => setTab('patients')} />
            <KpiTile label="Pending KYC Reviews" value={pendingKyc.length} sublabel="Awaiting desk check" tone="warning" onClick={() => setTab('kyc')} />
            <KpiTile label="Today's Waiting Queue" value={queueToday.filter((q) => q.status === 'booked' || q.status === 'checked_in').length} sublabel={`${queueToday.length} total tokens today`} tone="teal" />
            <KpiTile label="Available Doctors" value={dashboard?.stats.availableDoctors ?? 0} sublabel={`${dashboard?.stats.busyDoctors ?? 0} busy · ${dashboard?.stats.onLeaveDoctors ?? 0} on leave`} />
          </div>

          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#0D1F3C]">Today&apos;s Live Token Queue</h2>
            {loading ? (
              <SkeletonRows />
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE7E5] text-[#516278]">
                      <th className="py-2 pr-4 font-semibold">Token</th>
                      <th className="py-2 pr-4 font-semibold">Patient</th>
                      <th className="py-2 pr-4 font-semibold">Doctor</th>
                      <th className="py-2 pr-4 font-semibold">Doc Status</th>
                      <th className="py-2 pr-4 font-semibold">Queue Status</th>
                      <th className="py-2 text-right font-semibold">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF6F5]">
                    {queueToday.map((apt) => (
                      <tr key={apt._id} className="hover:bg-[#F7FAFA]">
                        <td className="py-3 pr-4 font-mono-num font-bold text-[#0D1F3C]">{apt.tokenNumber}</td>
                        <td className="py-3 pr-4">{apt.patientName} <span className="text-[#516278]">({apt.priority})</span></td>
                        <td className="py-3 pr-4 text-[#516278]">{apt.doctorName} · {apt.doctorRoom}</td>
                        <td className="py-3 pr-4"><StatusText status={apt.doctorAvailability} /></td>
                        <td className="py-3 pr-4"><StatusText status={apt.status} /></td>
                        <td className="py-3 text-right space-x-2">
                          {apt.status === 'booked' && (
                            <button type="button" onClick={() => handleQueueStatus(apt._id, 'checked_in')} className="font-semibold text-[#0B7A75] hover:underline">
                              Check In
                            </button>
                          )}
                          {(apt.status === 'checked_in' || apt.status === 'booked') && (
                            <button type="button" onClick={() => handleQueueStatus(apt._id, 'in_consultation')} className="font-semibold text-[#0D1F3C] hover:underline">
                              Call In
                            </button>
                          )}
                          {apt.status === 'in_consultation' && (
                            <button type="button" onClick={() => handleQueueStatus(apt._id, 'completed')} className="font-semibold text-[#0B7A75] hover:underline">
                              Complete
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

      {tab === 'register' && (
        <div className="max-w-3xl rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Register Patient</h2>

          {duplicates.length > 0 && (
            <div className="mt-4 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
              <p className="font-semibold">Potential Duplicate Record(s) Detected:</p>
              <ul className="mt-1.5 space-y-1">
                {duplicates.map((d) => (
                  <li key={d._id}>
                    <strong>{d.name}</strong> ({d.patientId}, {d.phone}) — {d.reasons.join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form onSubmit={(e) => handleRegisterPatient(e, false)} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Full Name</label>
                <input required placeholder="e.g. Full Name" value={regForm.name} onBlur={runDuplicateCheck} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm placeholder:text-[#9AA5B1]" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Mobile Number (10 digits)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="e.g. 9876543210"
                  value={regForm.phone}
                  onBlur={runDuplicateCheck}
                  onChange={(e) => setRegForm({ ...regForm, phone: sanitizePhone10(e.target.value) })}
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm placeholder:text-[#9AA5B1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Date of Birth</label>
                <input type="date" required value={regForm.dob} onBlur={runDuplicateCheck} onChange={(e) => setRegForm({ ...regForm, dob: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Gender</label>
                  <select value={regForm.gender} onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-2.5 py-2 text-sm">
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Blood</label>
                  <select value={regForm.bloodGroup} onChange={(e) => setRegForm({ ...regForm, bloodGroup: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-2.5 py-2 text-sm">
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => <option key={b}>{b}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Residential Address</label>
              <input required placeholder="e.g. Street, City, State" value={regForm.address} onChange={(e) => setRegForm({ ...regForm, address: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm placeholder:text-[#9AA5B1]" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Emergency Contact Name</label>
                <input required placeholder="e.g. Full Name" value={regForm.emergencyContactName} onChange={(e) => setRegForm({ ...regForm, emergencyContactName: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm placeholder:text-[#9AA5B1]" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Emergency Mobile (10 digits)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="e.g. 9876543210"
                  value={regForm.emergencyContactPhone}
                  onChange={(e) => setRegForm({ ...regForm, emergencyContactPhone: sanitizePhone10(e.target.value) })}
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm placeholder:text-[#9AA5B1]"
                />
              </div>
            </div>
            <div className="grid gap-4 border-t border-[#EFF6F5] pt-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">ID Type</label>
                <select value={regForm.kycIdType} onChange={(e) => setRegForm({ ...regForm, kycIdType: e.target.value })} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm">
                  <option>Health Card</option>
                  <option>Voter ID</option>
                  <option>Ration Card</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">ID Reference</label>
                <input value={regForm.kycIdMasked} onBlur={runDuplicateCheck} onChange={(e) => setRegForm({ ...regForm, kycIdMasked: e.target.value })} placeholder="ID number" className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button type="button" onClick={runDuplicateCheck} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold text-[#0D1F3C]">
                Check Duplicates
              </button>
              <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#08615D]">
                Register Patient
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'kyc' && (
        <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">KYC Queue</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">Patient ID</th>
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Phone</th>
                  <th className="py-2 pr-4 font-semibold">ID Type & Ref</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 text-right font-semibold">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {patients.map((p) => (
                  <tr key={p._id} className="hover:bg-[#F7FAFA]">
                    <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{p.patientId}</td>
                    <td className="py-3 pr-4 font-medium">{p.name}</td>
                    <td className="py-3 pr-4 font-mono-num text-[#516278]">{p.phone}</td>
                    <td className="py-3 pr-4 text-[#516278]">{p.kycIdType || '-'} · <span className="font-mono-num">{p.kycIdMasked || 'None'}</span></td>
                    <td className="py-3 pr-4"><StatusText status={p.kycStatus} /></td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setKycTarget(p);
                          setKycDecision('verified');
                          setKycNotes(p.kycNotes || '');
                        }}
                        className="font-semibold text-[#0B7A75] hover:underline"
                      >
                        Review KYC
                      </button>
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
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Patient Search & QR Lookup</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE7E5] text-[#516278]">
                  <th className="py-2 pr-4 font-semibold">ID</th>
                  <th className="py-2 pr-4 font-semibold">Name</th>
                  <th className="py-2 pr-4 font-semibold">Age / Blood</th>
                  <th className="py-2 pr-4 font-semibold">Phone</th>
                  <th className="py-2 pr-4 font-semibold">KYC</th>
                  <th className="py-2 text-right font-semibold">QR Card</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6F5]">
                {filteredPatients.map((p) => (
                  <tr key={p._id} className="hover:bg-[#F7FAFA]">
                    <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{p.patientId}</td>
                    <td className="py-3 pr-4 font-medium">{p.name}</td>
                    <td className="py-3 pr-4 text-[#516278]">{p.age} yrs · {p.bloodGroup}</td>
                    <td className="py-3 pr-4 font-mono-num">{p.phone}</td>
                    <td className="py-3 pr-4"><StatusText status={p.kycStatus} /></td>
                    <td className="py-3 text-right">
                      <button type="button" onClick={() => openQr(p)} className="inline-flex items-center gap-1 font-semibold text-[#0B7A75] hover:underline">
                        <QrCode className="h-3.5 w-3.5" /> View QR
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'booking' && (
        <div className="max-w-2xl rounded-xl border border-[#DCE7E5] bg-white p-6 animate-fade-up">
          <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Book Appointment & Generate Digital Token</h2>
          <form onSubmit={handleAssistBook} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Patient</label>
                <select value={bkPatientId} onChange={(e) => setBkPatientId(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm">
                  {patients.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.patientId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Doctor (Live Availability)</label>
                <select value={bkDoctorId} onChange={(e) => setBkDoctorId(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm">
                  {doctors.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name} — {d.availability.replace('_', ' ')} ({d.remainingSlots} left)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Date</label>
                <input type="date" value={bkDate} onChange={(e) => setBkDate(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Slot & Priority</label>
                <div className="flex gap-2">
                  <select value={bkSlot} onChange={(e) => setBkSlot(e.target.value)} className="flex-1 rounded-lg border border-[#DCE7E5] bg-white px-2 py-2 text-xs">
                    {['09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '02:30 PM'].map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <select value={bkPriority} onChange={(e) => setBkPriority(e.target.value as 'normal' | 'senior' | 'urgent')} className="rounded-lg border border-[#DCE7E5] bg-white px-2 py-2 text-xs">
                    <option value="normal">Normal</option>
                    <option value="senior">Senior</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Reason for Visit</label>
              <input value={bkReason} onChange={(e) => setBkReason(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" placeholder="OPD walk-in reason" />
            </div>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#08615D]">
              Confirm Booking & Issue Token
            </button>
          </form>
        </div>
      )}

      <Modal open={Boolean(kycTarget)} title={`Review KYC — ${kycTarget?.name || ''}`} subtitle={`${kycTarget?.patientId} · ${kycTarget?.kycIdType || 'ID'} ${kycTarget?.kycIdMasked || ''}`} onClose={() => setKycTarget(null)}>
        <form onSubmit={handleKycSubmit} className="space-y-4">
          <div className="flex gap-2">
            <button type="button" onClick={() => setKycDecision('verified')} className={`flex-1 rounded-lg py-2 text-xs font-semibold border ${kycDecision === 'verified' ? 'bg-[#0B7A75] text-white border-[#0B7A75]' : 'border-[#DCE7E5] text-[#0D1F3C]'}`}>
              Mark Verified
            </button>
            <button type="button" onClick={() => setKycDecision('rejected')} className={`flex-1 rounded-lg py-2 text-xs font-semibold border ${kycDecision === 'rejected' ? 'bg-[#B91C1C] text-white border-[#B91C1C]' : 'border-[#DCE7E5] text-[#0D1F3C]'}`}>
              Reject
            </button>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Verification Notes</label>
            <textarea rows={2} value={kycNotes} onChange={(e) => setKycNotes(e.target.value)} className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm" placeholder="Matched fictional health card record" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setKycTarget(null)} className="rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded-lg bg-[#0B7A75] px-5 py-2 text-xs font-semibold text-white">Save Decision</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(qrView)} title={`QR Card — ${qrView?.patient.name || ''}`} onClose={() => setQrView(null)} maxWidth="max-w-xs">
        {qrView && (
          <div className="flex flex-col items-center text-center">
            <img src={qrView.url} alt="Patient QR Code" className="h-48 w-48 rounded-lg border border-[#DCE7E5] p-2" />
            <p className="mt-3 font-mono-num text-base font-bold text-[#0D1F3C]">{qrView.patient.patientId}</p>
            <p className="text-xs text-[#516278]">Blood {qrView.patient.bloodGroup} · <StatusText status={qrView.patient.kycStatus} /></p>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
