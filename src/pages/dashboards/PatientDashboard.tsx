import {
  CalendarPlus,
  FileText,
  LayoutDashboard,
  Printer,
  QrCode,
  Stethoscope,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DashboardShell, type NavItem } from '../../components/DashboardShell';
import { ConfirmDialog, EmptyState, KpiTile, SkeletonRows, StatusText } from '../../components/UiPrimitives';
import { useAuth } from '../../context/AuthContext';
import { t } from '../../i18n/translations';
import { api, getErrorMessage } from '../../lib/api';
import { isValidPhone10, sanitizePhone10 } from '../../lib/validation';
import type { Appointment, DashboardPayload, Department, Doctor, Prescription } from '../../types';

export function PatientDashboard() {
  const { patientProfile, refreshProfile, language } = useAuth();
  const copy = t(language);

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [stats, setStats] = useState<DashboardPayload | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [qrUrl, setQrUrl] = useState('');

  // Booking form
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [bookingDate, setBookingDate] = useState(new Date().toISOString().slice(0, 10));
  const [bookingSlot, setBookingSlot] = useState('10:00 AM');
  const [bookingReason, setBookingReason] = useState('');
  const [bookingPriority, setBookingPriority] = useState<'normal' | 'senior'>('normal');
  const [submitting, setSubmitting] = useState(false);

  // KYC update form
  const [kycType, setKycType] = useState(patientProfile?.kycIdType || 'Fictional Health Card');
  const [kycRef, setKycRef] = useState(patientProfile?.kycIdMasked || '');
  const [phone, setPhone] = useState(patientProfile?.phone || '');
  const [address, setAddress] = useState(patientProfile?.address || '');
  const [emerName, setEmerName] = useState(patientProfile?.emergencyContactName || '');
  const [emerPhone, setEmerPhone] = useState(patientProfile?.emergencyContactPhone || '');

  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [statsRes, deptRes, docRes, aptRes, rxRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/departments'),
        api.get('/doctors'),
        api.get('/appointments'),
        api.get('/prescriptions'),
      ]);
      setStats(statsRes.data);
      setDepartments(deptRes.data.departments || []);
      setDoctors(docRes.data.doctors || []);
      setAppointments(aptRes.data.appointments || []);
      setPrescriptions(rxRes.data.prescriptions || []);

      if (patientProfile?._id) {
        const qrRes = await api.get(`/patients/${patientProfile._id}/qr`);
        setQrUrl(qrRes.data.qrDataUrl || '');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [patientProfile?._id]);

  const navItems: NavItem[] = [
    { id: 'overview', label: copy.nav.overview, icon: LayoutDashboard },
    { id: 'appointments', label: copy.nav.appointments, icon: CalendarPlus },
    { id: 'doctors', label: copy.nav.doctors, icon: Stethoscope },
    { id: 'records', label: copy.nav.records, icon: FileText },
    { id: 'profile', label: copy.nav.profileQr, icon: QrCode },
  ];

  const filteredDoctors = selectedDept ? doctors.filter((d) => d.departmentId === selectedDept) : doctors;

  async function handleBook(e: FormEvent) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/appointments', {
        doctorId: selectedDoctor,
        appointmentDate: bookingDate,
        timeSlot: bookingSlot,
        reason: bookingReason || 'Outpatient consultation',
        priority: bookingPriority,
      });
      setFeedback(`Appointment confirmed. Digital Token: ${data.appointment.tokenNumber}`);
      setBookingReason('');
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setError('');
    setFeedback('');
    try {
      await api.patch(`/appointments/${cancelTarget._id}/status`, { status: 'cancelled' });
      setFeedback(`Cancelled token ${cancelTarget.tokenNumber}.`);
      setCancelTarget(null);
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
      setCancelTarget(null);
    }
  }

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    if (!patientProfile) return;
    setError('');
    setFeedback('');
    if (!isValidPhone10(phone) || !isValidPhone10(emerPhone)) {
      setError('Mobile and emergency numbers must be exactly 10 digits.');
      return;
    }
    try {
      await api.put(`/patients/${patientProfile._id}`, {
        phone,
        address,
        emergencyContactName: emerName,
        emergencyContactPhone: emerPhone,
        kycIdType: kycType,
        kycIdMasked: kycRef,
      });
      await refreshProfile();
      setFeedback('Profile and KYC reference updated successfully.');
      await loadAll();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  const activeToken = appointments.find((a) => a.status === 'booked' || a.status === 'checked_in' || a.status === 'in_consultation');

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      breadcrumb={navItems.find((n) => n.id === tab)?.label || 'Patient'}
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="mb-4 rounded-lg border border-[#A7E4D5] bg-[#EDF8F5] px-4 py-3 text-xs font-medium text-[#0B7A75]">
          {feedback}
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-6 animate-fade-up">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0D1F3C]">
                Welcome, {patientProfile?.name || 'Patient'}
              </h1>
              <p className="mt-1 text-xs text-[#516278]">
                ID: <span className="font-mono-num font-semibold text-[#0D1F3C]">{patientProfile?.patientId}</span>
                <span className="mx-2">·</span>
                Age: <span className="font-mono-num">{patientProfile?.age ?? '-'}</span> yrs
                <span className="mx-2">·</span>
                Blood Group: <span className="font-semibold">{patientProfile?.bloodGroup}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('appointments')}
              className="rounded-lg bg-[#0B7A75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08615D]"
            >
              Book Appointment
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile
              label="Active Appointments"
              value={stats?.roleSpecific.myUpcomingAppointments ?? 0}
              sublabel="Confirmed or in queue"
              tone="teal"
              onClick={() => setTab('appointments')}
            />
            <KpiTile
              label="KYC Verification"
              value={(patientProfile?.kycStatus || 'unverified').replace(/\b\w/g, (c) => c.toUpperCase())}
              sublabel={patientProfile?.kycIdMasked || 'Submit ID reference'}
              tone={patientProfile?.kycStatus === 'verified' ? 'teal' : patientProfile?.kycStatus === 'rejected' ? 'danger' : 'warning'}
              onClick={() => setTab('profile')}
            />
            <KpiTile
              label="Available Doctors Now"
              value={stats?.stats.availableDoctors ?? 0}
              sublabel={`of ${stats?.stats.totalDoctors ?? 0} doctors on duty`}
              onClick={() => setTab('doctors')}
            />
            <KpiTile
              label="Medical Records"
              value={prescriptions.length}
              sublabel="Digital prescriptions"
              onClick={() => setTab('records')}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 lg:col-span-2">
              <h2 className="text-sm font-semibold text-[#0D1F3C]">Current Digital Token</h2>
              {activeToken ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#EDF8F5] p-5">
                  <div>
                    <p className="text-xs font-medium text-[#516278]">Token Number</p>
                    <p className="mt-1 font-mono-num text-3xl font-bold tracking-tight text-[#0D1F3C]">
                      {activeToken.tokenNumber}
                    </p>
                    <p className="mt-2 text-xs text-[#516278]">
                      {activeToken.doctorName} · {activeToken.departmentName} · Room {activeToken.doctorRoom}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusText status={activeToken.status} />
                    <p className="mt-1 font-mono-num text-xs text-[#0D1F3C]">
                      {activeToken.appointmentDate} · {activeToken.timeSlot}
                    </p>
                    <p className="mt-1 text-[11px] text-[#516278]">
                      Doctor Status: <StatusText status={activeToken.doctorAvailability} />
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-4">
                  <EmptyState
                    title="No Active Token"
                    description="Book a slot to generate token."
                    actionLabel="Book"
                    onAction={() => setTab('appointments')}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-[#DCE7E5] bg-white p-6 text-center">
              <h2 className="text-sm font-semibold text-[#0D1F3C]">QR Patient Health Card</h2>
              {qrUrl ? (
                <img src={qrUrl} alt="Patient QR identification code" className="mt-3 h-40 w-40 rounded-lg border border-[#DCE7E5] p-1" />
              ) : (
                <div className="mt-3 h-40 w-40 rounded-lg bg-[#EFF6F5]" />
              )}
              <p className="mt-2 font-mono-num text-xs font-semibold text-[#0D1F3C]">{patientProfile?.patientId}</p>
              <button
                type="button"
                onClick={() => setTab('profile')}
                className="mt-3 text-xs font-semibold text-[#0B7A75] hover:underline"
              >
                Open full printable card
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'appointments' && (
        <div className="space-y-6 animate-fade-up">
          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Book Appointment</h2>
            <form onSubmit={handleBook} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Department</label>
                <select
                  value={selectedDept}
                  onChange={(e) => {
                    setSelectedDept(e.target.value);
                    setSelectedDoctor('');
                  }}
                  className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {language === 'kn' ? d.nameKn : d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Doctor (Live Status)</label>
                <select
                  required
                  value={selectedDoctor}
                  onChange={(e) => setSelectedDoctor(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select doctor</option>
                  {filteredDoctors.map((doc) => (
                    <option key={doc._id} value={doc._id}>
                      {doc.name} — {doc.availability.replace('_', ' ')} ({doc.remainingSlots} slots left)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Appointment Date</label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().slice(0, 10)}
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Preferred Slot</label>
                <select
                  value={bookingSlot}
                  onChange={(e) => setBookingSlot(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm"
                >
                  {['09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '02:30 PM', '03:30 PM'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Priority</label>
                <select
                  value={bookingPriority}
                  onChange={(e) => setBookingPriority(e.target.value as 'normal' | 'senior')}
                  className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm"
                >
                  <option value="normal">Standard</option>
                  <option value="senior">Senior Citizen (60+)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Chief Complaint / Reason</label>
                <input
                  value={bookingReason}
                  onChange={(e) => setBookingReason(e.target.value)}
                  placeholder="Fever, follow-up, routine check"
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || !selectedDoctor}
                  className="rounded-lg bg-[#0B7A75] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#08615D] disabled:opacity-50"
                >
                  {submitting ? 'Generating Token...' : 'Confirm & Generate Digital Token'}
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6">
            <h3 className="text-sm font-semibold text-[#0D1F3C]">Appointment History</h3>
            {loading ? (
              <SkeletonRows />
            ) : appointments.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No appointments yet" description="Booked appointments and digital tokens will appear here." />
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE7E5] text-[#516278]">
                      <th className="py-2.5 pr-4 font-semibold">Token</th>
                      <th className="py-2.5 pr-4 font-semibold">Date & Slot</th>
                      <th className="py-2.5 pr-4 font-semibold">Doctor</th>
                      <th className="py-2.5 pr-4 font-semibold">Department</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFF6F5]">
                    {appointments.map((apt) => (
                      <tr key={apt._id} className="hover:bg-[#F7FAFA]">
                        <td className="py-3 pr-4 font-mono-num font-semibold text-[#0D1F3C]">{apt.tokenNumber}</td>
                        <td className="py-3 pr-4 font-mono-num text-[#516278]">
                          {apt.appointmentDate} · {apt.timeSlot}
                        </td>
                        <td className="py-3 pr-4 text-[#0D1F3C]">{apt.doctorName}</td>
                        <td className="py-3 pr-4 text-[#516278]">{apt.departmentName}</td>
                        <td className="py-3 pr-4">
                          <StatusText status={apt.status} />
                        </td>
                        <td className="py-3 text-right">
                          {apt.status === 'booked' || apt.status === 'checked_in' ? (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(apt)}
                              className="text-xs font-semibold text-[#B91C1C] hover:underline"
                            >
                              Cancel
                            </button>
                          ) : (
                            <span className="text-[#516278]">—</span>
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

      {tab === 'doctors' && (
        <div className="space-y-4 animate-fade-up">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0D1F3C]">Doctor Availability</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {doctors.map((doc) => (
              <div key={doc._id} className="rounded-xl border border-[#DCE7E5] bg-white p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-[#0D1F3C]">{doc.name}</h3>
                    <p className="text-xs text-[#516278]">
                      {doc.specialization} · {doc.departmentName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#516278]">{doc.qualification}</p>
                  </div>
                  <StatusText status={doc.availability} />
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFF6F5] pt-3 text-xs text-[#516278]">
                  <span>Room {doc.roomNumber}</span>
                  <span className="font-mono-num">
                    {doc.remainingSlots ?? doc.maxDailyAppointments} / {doc.maxDailyAppointments} slots left today
                  </span>
                </div>
                <div className="mt-3 space-y-1 text-[11px] text-[#516278]">
                  {doc.dutySchedule.map((s, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>{s.day}</span>
                      <span className="font-mono-num">{s.startTime} – {s.endTime}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'records' && (
        <div className="space-y-4 animate-fade-up">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0D1F3C]">Medical Records</h2>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 rounded-lg border border-[#DCE7E5] bg-white px-3.5 py-2 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Records
            </button>
          </div>

          {prescriptions.length === 0 ? (
            <EmptyState title="No medical records yet" description="Completed doctor consultations and digital prescriptions will appear here." />
          ) : (
            <div className="space-y-4">
              {prescriptions.map((rx) => (
                <article key={rx._id} className="rounded-xl border border-[#DCE7E5] bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFF6F5] pb-4">
                    <div>
                      <p className="font-mono-num text-xs font-semibold text-[#0B7A75]">{rx.prescriptionCode}</p>
                      <h3 className="mt-1 text-base font-bold text-[#0D1F3C]">{rx.diagnosis}</h3>
                      <p className="mt-0.5 text-xs text-[#516278]">
                        {rx.doctorName} · {rx.departmentName} · {rx.createdAt.slice(0, 10)}
                      </p>
                    </div>
                    <StatusText status={rx.dispenseStatus} />
                  </div>
                  {rx.clinicalNotes && <p className="mt-3 text-xs leading-relaxed text-[#516278]">{rx.clinicalNotes}</p>}
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCE7E5] text-[#516278]">
                          <th className="py-2 pr-4 font-semibold">Medicine</th>
                          <th className="py-2 pr-4 font-semibold">Dosage & Frequency</th>
                          <th className="py-2 pr-4 font-semibold">Duration</th>
                          <th className="py-2 text-right font-semibold">Qty (Dispensed)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFF6F5]">
                        {rx.items.map((item, i) => (
                          <tr key={i}>
                            <td className="py-2.5 pr-4 font-medium text-[#0D1F3C]">{item.medicineName}</td>
                            <td className="py-2.5 pr-4 text-[#516278]">
                              {item.dosage} · {item.frequency}
                            </td>
                            <td className="py-2.5 pr-4 font-mono-num">{item.durationDays} days</td>
                            <td className="py-2.5 text-right font-mono-num font-semibold text-[#0D1F3C]">
                              {item.quantity} ({item.dispensedQuantity})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && patientProfile && (
        <div className="grid gap-6 lg:grid-cols-3 animate-fade-up">
          <div className="rounded-xl border border-[#DCE7E5] bg-white p-6 text-center">
            <h2 className="font-display text-base font-bold text-[#0D1F3C]">AROGYAM Digital Health ID</h2>
            <p className="mt-1 text-xs text-[#516278]">Show this QR code at hospital reception or pharmacy</p>
            {qrUrl && (
              <img src={qrUrl} alt="QR Patient ID" className="mx-auto mt-5 h-48 w-48 rounded-lg border border-[#DCE7E5] p-2" />
            )}
            <p className="mt-4 font-mono-num text-lg font-bold text-[#0D1F3C]">{patientProfile.patientId}</p>
            <p className="text-sm font-semibold text-[#0D1F3C]">{patientProfile.name}</p>
            <p className="mt-1 text-xs text-[#516278]">
              Age {patientProfile.age} · {patientProfile.gender} · Blood {patientProfile.bloodGroup}
            </p>
            <div className="mt-3">
              KYC: <StatusText status={patientProfile.kycStatus} />
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print mt-5 inline-flex items-center gap-2 rounded-lg border border-[#DCE7E5] px-4 py-2 text-xs font-semibold text-[#0D1F3C] hover:bg-[#EDF8F5]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Health Card
            </button>
          </div>

          <form onSubmit={handleProfileSave} className="rounded-xl border border-[#DCE7E5] bg-white p-6 lg:col-span-2 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0D1F3C]">Profile & KYC</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Mobile Number (10 digits)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(sanitizePhone10(e.target.value))}
                  placeholder="e.g. 9876543210"
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm placeholder:text-[#9AA5B1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Date of Birth (Age: {patientProfile.age})</label>
                <input
                  disabled
                  value={patientProfile.dob}
                  className="w-full rounded-lg border border-[#DCE7E5] bg-[#F7FAFA] px-3 py-2 font-mono-num text-sm text-[#516278]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Street, City, State"
                className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm placeholder:text-[#9AA5B1]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Emergency Contact Name</label>
                <input
                  value={emerName}
                  onChange={(e) => setEmerName(e.target.value)}
                  placeholder="e.g. Full Name"
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 text-sm placeholder:text-[#9AA5B1]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">Emergency Mobile (10 digits)</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={emerPhone}
                  onChange={(e) => setEmerPhone(sanitizePhone10(e.target.value))}
                  placeholder="e.g. 9876543210"
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm placeholder:text-[#9AA5B1]"
                />
              </div>
            </div>

            <div className="grid gap-4 border-t border-[#EFF6F5] pt-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">ID Type</label>
                <select
                  value={kycType}
                  onChange={(e) => setKycType(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE7E5] bg-white px-3 py-2 text-sm"
                >
                  <option>Health Card</option>
                  <option>Voter ID</option>
                  <option>Ration Card</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0D1F3C]">ID Reference</label>
                <input
                  value={kycRef}
                  onChange={(e) => setKycRef(e.target.value)}
                  placeholder="ID number"
                  className="w-full rounded-lg border border-[#DCE7E5] px-3 py-2 font-mono-num text-sm"
                />
              </div>
            </div>

            {patientProfile.kycNotes && (
              <p className="text-xs text-[#516278]">
                Reviewer note: <span className="font-medium text-[#0D1F3C]">{patientProfile.kycNotes}</span>
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-[#0B7A75] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#08615D]"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Appointment"
        message={`Are you sure you want to cancel token ${cancelTarget?.tokenNumber} with ${cancelTarget?.doctorName}?`}
        confirmLabel="Yes, Cancel Token"
        destructive
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </DashboardShell>
  );
}
