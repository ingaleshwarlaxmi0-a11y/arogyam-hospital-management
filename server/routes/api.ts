import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Router, type Response } from 'express';
import QRCode from 'qrcode';
import {
  addAuditLog,
  addDaysISO,
  addNotification,
  allocateFefoBatches,
  calculateAge,
  daysUntil,
  findDuplicatePatients,
  generateId,
  getDb,
  getMedicineStockSummary,
  isMongoConnected,
  persistDb,
  todayISO,
} from '../db';
import {
  type AuthenticatedRequest,
  csvCell,
  isValidPhone10,
  requireAuth,
  requireRole,
  safeDateString,
  safePositiveInt,
  safeString,
  signToken,
  validatePasswordStrength,
} from '../middleware/auth';
import {
  AppointmentStatus,
  ApprovalStatus,
  DoctorAvailability,
  KycStatus,
  UserRole,
  type UserDoc,
} from '../types';

const router = Router();

function sanitizeUser(u: UserDoc) {
  return {
    _id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    approvalStatus: u.approvalStatus,
    phone: u.phone,
    departmentId: u.departmentId,
    isActive: u.isActive,
    createdAt: u.createdAt,
  };
}

function enrichAppointment(db: ReturnType<typeof getDb>, apt: ReturnType<typeof getDb>['appointments'][number]) {
  const patient = db.patients.find((p) => p._id === apt.patientId);
  const doctor = db.doctors.find((d) => d._id === apt.doctorId);
  const dept = db.departments.find((d) => d._id === apt.departmentId);
  return {
    ...apt,
    patientName: patient?.name || 'Unknown Patient',
    patientCode: patient?.patientId || '-',
    patientPhone: patient?.phone || '-',
    patientKycStatus: patient?.kycStatus || KycStatus.UNVERIFIED,
    doctorName: doctor?.name || 'Unknown Doctor',
    doctorRoom: doctor?.roomNumber || '-',
    doctorAvailability: doctor?.availability || DoctorAvailability.AVAILABLE,
    departmentName: dept?.name || 'General',
    departmentNameKn: dept?.nameKn || 'ಸಾಮಾನ್ಯ',
    departmentCode: dept?.code || 'GEN',
  };
}

function enrichPrescription(db: ReturnType<typeof getDb>, rx: ReturnType<typeof getDb>['prescriptions'][number]) {
  const patient = db.patients.find((p) => p._id === rx.patientId);
  const doctor = db.doctors.find((d) => d._id === rx.doctorId);
  const dept = db.departments.find((d) => d._id === rx.departmentId);
  return {
    ...rx,
    patientName: patient?.name || 'Unknown Patient',
    patientCode: patient?.patientId || '-',
    doctorName: doctor?.name || 'Unknown Doctor',
    doctorQualification: doctor?.qualification || '',
    departmentName: dept?.name || 'General',
  };
}

// ---------- HEALTH & PUBLIC METADATA ----------
router.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'AROGYAM HMS API',
    storageMode: isMongoConnected() ? 'mongodb' : 'persistent-local-store',
  });
});

router.get('/public/departments', (_req, res) => {
  const db = getDb();
  const active = db.departments.filter((d) => d.isActive);
  res.json({ departments: active });
});

router.get('/auth/setup-status', (_req, res) => {
  const db = getDb();
  const adminExists = db.users.some((u) => u.role === UserRole.ADMIN);
  res.json({ adminExists });
});

router.post('/auth/setup-admin', (req, res) => {
  const db = getDb();
  const adminExists = db.users.some((u) => u.role === UserRole.ADMIN);
  if (adminExists) {
    res.status(409).json({ error: 'Admin already configured.' });
    return;
  }

  const name = safeString(req.body?.name, 120);
  const email = safeString(req.body?.email, 160).toLowerCase();
  const phone = safeString(req.body?.phone, 20);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid name and email required.' });
    return;
  }
  if (!isValidPhone10(phone)) {
    res.status(400).json({ error: 'Mobile number must be exactly 10 digits.' });
    return;
  }
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    res.status(400).json({ error: pwError });
    return;
  }

  const now = new Date().toISOString();
  const user: UserDoc = {
    _id: generateId('usr'),
    name,
    email,
    passwordHash: bcrypt.hashSync(password, 10),
    role: UserRole.ADMIN,
    approvalStatus: ApprovalStatus.APPROVED,
    phone,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  db.users.unshift(user);
  addAuditLog({
    actorUserId: user._id,
    actorName: name,
    actorRole: UserRole.ADMIN,
    action: 'ADMIN_INITIALIZED',
    entityType: 'User',
    entityId: user._id,
    details: 'Primary administrator account created.',
  });
  persistDb();

  const token = signToken({ sub: user._id, email: user.email, role: user.role, name: user.name });
  res.status(201).json({ token, user: sanitizeUser(user), patientProfile: null, doctorProfile: null });
});

// ---------- AUTHENTICATION ----------
router.post('/auth/login', (req, res) => {
  const email = safeString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expectedRole = safeString(req.body?.role, 32);

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.email === email);
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (expectedRole && Object.values(UserRole).includes(expectedRole as UserRole) && user.role !== expectedRole) {
    res.status(403).json({
      error: `This account is registered as ${user.role}. Please select the matching role portal to sign in.`,
    });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ error: 'Account is deactivated. Contact the hospital administrator.' });
    return;
  }

  if (user.approvalStatus === ApprovalStatus.PENDING) {
    res.status(403).json({
      error: 'Your staff account is pending administrator approval. Please try again after verification.',
    });
    return;
  }

  if (user.approvalStatus === ApprovalStatus.REJECTED) {
    res.status(403).json({
      error: 'Your staff registration was rejected. Please contact the hospital administrator.',
    });
    return;
  }

  const token = signToken({
    sub: user._id,
    email: user.email,
    role: user.role,
    name: user.name,
  });

  const patientProfile = user.role === UserRole.PATIENT ? db.patients.find((p) => p.userId === user._id) : undefined;
  const doctorProfile = user.role === UserRole.DOCTOR ? db.doctors.find((d) => d.userId === user._id) : undefined;

  addAuditLog({
    actorUserId: user._id,
    actorName: user.name,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user._id,
    details: `${user.name} signed into the ${user.role} portal.`,
  });
  persistDb();

  res.json({
    token,
    user: sanitizeUser(user),
    patientProfile: patientProfile ? { ...patientProfile, age: calculateAge(patientProfile.dob) } : null,
    doctorProfile: doctorProfile || null,
  });
});

router.post('/auth/register', (req, res) => {
  const name = safeString(req.body?.name, 120);
  const email = safeString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const phone = safeString(req.body?.phone, 20);
  const roleInput = safeString(req.body?.role, 32) as UserRole;

  if (!name || name.length < 2) {
    res.status(400).json({ error: 'Please provide your full name.' });
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const pwError = validatePasswordStrength(password);
  if (pwError) {
    res.status(400).json({ error: pwError });
    return;
  }
  if (!isValidPhone10(phone)) {
    res.status(400).json({ error: 'Mobile number must be exactly 10 digits.' });
    return;
  }
  if (!Object.values(UserRole).includes(roleInput)) {
    res.status(400).json({ error: 'Invalid role selected.' });
    return;
  }
  if (roleInput === UserRole.ADMIN) {
    res.status(403).json({ error: 'Administrator accounts cannot be self-registered.' });
    return;
  }

  const db = getDb();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const userId = generateId('usr');
  const isPatient = roleInput === UserRole.PATIENT;
  const approvalStatus = isPatient ? ApprovalStatus.APPROVED : ApprovalStatus.PENDING;
  const departmentId = safeString(req.body?.departmentId, 64) || undefined;

  const newUser: UserDoc = {
    _id: userId,
    name,
    email,
    passwordHash: bcrypt.hashSync(password, 10),
    role: roleInput,
    approvalStatus,
    phone,
    departmentId,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  let createdPatient = null;
  if (isPatient) {
    const dob = safeDateString(req.body?.dob) || '1995-01-01';
    const genderRaw = safeString(req.body?.gender, 16).toLowerCase();
    const gender = genderRaw === 'female' || genderRaw === 'other' ? genderRaw : 'male';
    const address = safeString(req.body?.address, 240) || 'Karnataka, India';
    const emergencyContactName = safeString(req.body?.emergencyContactName, 120) || 'Family Contact';
    const emergencyContactPhone = safeString(req.body?.emergencyContactPhone, 20) || phone;
    if (!isValidPhone10(emergencyContactPhone)) {
      res.status(400).json({ error: 'Emergency mobile must be exactly 10 digits.' });
      return;
    }
    const kycIdType = safeString(req.body?.kycIdType, 60) as PatientDocKyc;
    const kycIdMasked = safeString(req.body?.kycIdMasked, 40);

    const dupes = findDuplicatePatients(db, { name, phone, dob, kycIdMasked });
    if (dupes.length > 0 && req.body?.confirmDuplicate !== true) {
      res.status(409).json({
        error: 'Potential duplicate patient profile found. Check existing records or confirm registration.',
        duplicates: dupes.map((d) => ({
          patientId: d.patient.patientId,
          name: d.patient.name,
          phone: d.patient.phone,
          reasons: d.reasons,
        })),
      });
      return;
    }

    const pCode = `ARG-PAT-${db.meta.counters.patient++}`;
    createdPatient = {
      _id: generateId('pat'),
      userId,
      patientId: pCode,
      name,
      dob,
      gender: gender as 'male' | 'female' | 'other',
      bloodGroup: safeString(req.body?.bloodGroup, 10) || 'O+',
      phone,
      email,
      address,
      emergencyContactName,
      emergencyContactPhone,
      kycIdType: kycIdMasked ? kycIdType || 'Demo ID Reference' : undefined,
      kycIdMasked: kycIdMasked || undefined,
      kycStatus: kycIdMasked ? KycStatus.PENDING : KycStatus.UNVERIFIED,
      createdAt: now,
      updatedAt: now,
    };
    db.patients.unshift(createdPatient);

    if (kycIdMasked) {
      addNotification({
        recipientRole: UserRole.RECEPTIONIST,
        title: 'New KYC submission',
        message: `${name} (${pCode}) submitted ${kycIdMasked} for verification.`,
        category: 'kyc',
        severity: 'info',
      });
    }
  } else {
    addNotification({
      recipientRole: UserRole.ADMIN,
      title: 'Staff approval requested',
      message: `${name} applied for ${roleInput} access (${email}).`,
      category: 'staff_approval',
      severity: 'warning',
    });
  }

  db.users.unshift(newUser);
  addAuditLog({
    actorUserId: userId,
    actorName: name,
    actorRole: roleInput,
    action: isPatient ? 'PATIENT_REGISTERED' : 'STAFF_REGISTERED_PENDING',
    entityType: 'User',
    entityId: userId,
    details: isPatient
      ? `Self-registered patient account ${createdPatient?.patientId}.`
      : `Staff registration pending administrator approval (${roleInput}).`,
  });
  persistDb();

  if (!isPatient) {
    res.status(201).json({
      pendingApproval: true,
      message: 'Registration submitted. An administrator must approve your staff account before you can sign in.',
      user: sanitizeUser(newUser),
    });
    return;
  }

  const token = signToken({
    sub: newUser._id,
    email: newUser.email,
    role: newUser.role,
    name: newUser.name,
  });

  res.status(201).json({
    token,
    user: sanitizeUser(newUser),
    patientProfile: createdPatient ? { ...createdPatient, age: calculateAge(createdPatient.dob) } : null,
    doctorProfile: null,
  });
});

type PatientDocKyc = 'Fictional Voter ID' | 'Fictional Health Card' | 'Fictional Ration Card' | 'Demo ID Reference';

router.post('/auth/forgot-password', (req, res) => {
  const email = safeString(req.body?.email, 160).toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'Please enter your registered email address.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email === email);
  if (!user) {
    res.json({ message: 'If an account matches that email, a password reset code has been generated.' });
    return;
  }
  const resetCode = crypto.randomInt(100000, 999999).toString();
  user.resetTokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
  user.resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  user.updatedAt = new Date().toISOString();
  addAuditLog({
    actorUserId: user._id,
    actorName: user.name,
    actorRole: user.role,
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: 'User',
    entityId: user._id,
    details: 'Generated temporary prototype password reset verification code.',
  });
  persistDb();

  // In this offline prototype (no SMTP server), return demoResetCode for workflow testing
  res.json({
    message: 'Reset verification code generated (valid 15 minutes).',
    demoResetCode: resetCode,
  });
});

router.post('/auth/reset-password', (req, res) => {
  const email = safeString(req.body?.email, 160).toLowerCase();
  const code = safeString(req.body?.code, 12);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!email || !code) {
    res.status(400).json({ error: 'Email and 6-digit code are required.' });
    return;
  }
  const pwError = validatePasswordStrength(newPassword);
  if (pwError) {
    res.status(400).json({ error: pwError });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email === email);
  if (!user || !user.resetTokenHash || !user.resetTokenExpiresAt) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  if (codeHash !== user.resetTokenHash || new Date(user.resetTokenExpiresAt).getTime() < Date.now()) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }
  user.passwordHash = bcrypt.hashSync(newPassword, 10);
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
  user.updatedAt = new Date().toISOString();
  addAuditLog({
    actorUserId: user._id,
    actorName: user.name,
    actorRole: user.role,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'User',
    entityId: user._id,
    details: 'User reset password successfully.',
  });
  persistDb();
  res.json({ message: 'Password updated successfully. You may now sign in.' });
});

router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const user = db.users.find((u) => u._id === req.user!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const patientProfile = user.role === UserRole.PATIENT ? db.patients.find((p) => p.userId === user._id) : undefined;
  const doctorProfile = user.role === UserRole.DOCTOR ? db.doctors.find((d) => d.userId === user._id) : undefined;

  res.json({
    user: sanitizeUser(user),
    patientProfile: patientProfile ? { ...patientProfile, age: calculateAge(patientProfile.dob) } : null,
    doctorProfile: doctorProfile || null,
  });
});

router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  addAuditLog({
    actorUserId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'USER_LOGOUT',
    entityType: 'User',
    entityId: req.user!.sub,
    details: `${req.user!.name} signed out.`,
  });
  persistDb();
  res.json({ ok: true });
});

// ---------- DASHBOARD STATISTICS (100% DB-COMPUTED) ----------
router.get('/dashboard/stats', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const today = todayISO();

  const totalPatients = db.patients.length;
  const verifiedKycCount = db.patients.filter((p) => p.kycStatus === KycStatus.VERIFIED).length;
  const pendingKycCount = db.patients.filter((p) => p.kycStatus === KycStatus.PENDING).length;

  const availableDoctors = db.doctors.filter((d) => d.availability === DoctorAvailability.AVAILABLE).length;
  const busyDoctors = db.doctors.filter((d) => d.availability === DoctorAvailability.BUSY).length;
  const onLeaveDoctors = db.doctors.filter((d) => d.availability === DoctorAvailability.ON_LEAVE).length;

  const todaysAppointments = db.appointments.filter((a) => a.appointmentDate === today && a.status !== AppointmentStatus.CANCELLED);
  const completedToday = db.appointments.filter((a) => a.appointmentDate === today && a.status === AppointmentStatus.COMPLETED).length;
  const waitingQueueCount = db.appointments.filter(
    (a) =>
      a.appointmentDate === today &&
      (a.status === AppointmentStatus.BOOKED || a.status === AppointmentStatus.CHECKED_IN)
  ).length;

  const pendingStaffApprovals = db.users.filter((u) => u.approvalStatus === ApprovalStatus.PENDING).length;
  const pendingPrescriptions = db.prescriptions.filter((r) => r.dispenseStatus !== 'dispensed').length;

  let lowStockMedicines = 0;
  let totalUsableUnits = 0;
  let expiredUnits = 0;
  let expiring30Units = 0;
  let expiring60Units = 0;
  let expiring90Units = 0;
  let healthyUnits = 0;

  for (const med of db.medicines) {
    const s = getMedicineStockSummary(db, med);
    if (s.isLowStock) lowStockMedicines++;
    totalUsableUnits += s.usableStock;
    expiredUnits += s.expiredStock;
    expiring30Units += s.expiring30;
    expiring60Units += s.expiring60;
    expiring90Units += s.expiring90;
    healthyUnits += Math.max(0, s.usableStock - s.expiring30 - s.expiring60 - s.expiring90);
  }

  const departmentAppointments = db.departments.map((dept) => ({
    department: dept.code,
    name: dept.name,
    appointments: db.appointments.filter((a) => a.departmentId === dept._id && a.status !== AppointmentStatus.CANCELLED).length,
    doctors: db.doctors.filter((d) => d.departmentId === dept._id).length,
  }));

  const visitTrend = Array.from({ length: 7 }).map((_, idx) => {
    const iso = addDaysISO(idx - 6);
    const dayAppointments = db.appointments.filter(
      (a) => a.appointmentDate === iso && a.status !== AppointmentStatus.CANCELLED
    );
    const uniquePatients = new Set(dayAppointments.map((a) => a.patientId)).size;
    const dispensed = db.inventoryTransactions
      .filter((t) => t.type === 'OUT' && t.createdAt.slice(0, 10) === iso)
      .reduce((acc, t) => acc + t.quantity, 0);
    return {
      date: iso.slice(5),
      patients: uniquePatients,
      appointments: dayAppointments.length,
      dispensed,
    };
  });

  const inventoryBreakdown = [
    { name: 'Healthy (>90d)', value: healthyUnits, color: '#0B7A75' },
    { name: '61–90 Days', value: expiring90Units, color: '#22B59B' },
    { name: '31–60 Days', value: expiring60Units, color: '#D97706' },
    { name: '≤30 Days', value: expiring30Units, color: '#EA580C' },
    { name: 'Expired (Blocked)', value: expiredUnits, color: '#B91C1C' },
  ];

  const myPatient = req.user!.role === UserRole.PATIENT ? db.patients.find((p) => p.userId === req.user!.sub) : undefined;
  const myDoctor = req.user!.role === UserRole.DOCTOR ? db.doctors.find((d) => d.userId === req.user!.sub) : undefined;

  const roleSpecific = {
    myUpcomingAppointments: myPatient
      ? db.appointments.filter(
          (a) => a.patientId === myPatient._id && a.status !== AppointmentStatus.CANCELLED && a.status !== AppointmentStatus.COMPLETED
        ).length
      : myDoctor
      ? db.appointments.filter(
          (a) => a.doctorId === myDoctor._id && a.appointmentDate === today && a.status !== AppointmentStatus.CANCELLED
        ).length
      : 0,
    myPrescriptions: myPatient
      ? db.prescriptions.filter((r) => r.patientId === myPatient._id).length
      : myDoctor
      ? db.prescriptions.filter((r) => r.doctorId === myDoctor._id).length
      : 0,
    myKycStatus: myPatient?.kycStatus || null,
    myAvailability: myDoctor?.availability || null,
  };

  res.json({
    stats: {
      totalPatients,
      verifiedKycCount,
      pendingKycCount,
      totalDoctors: db.doctors.length,
      availableDoctors,
      busyDoctors,
      onLeaveDoctors,
      totalDepartments: db.departments.filter((d) => d.isActive).length,
      todaysAppointments: todaysAppointments.length,
      completedToday,
      waitingQueueCount,
      pendingStaffApprovals,
      pendingPrescriptions,
      totalMedicines: db.medicines.length,
      lowStockMedicines,
      totalUsableUnits,
      expiredUnits,
      expiring30Units,
      expiring60Units,
      expiring90Units,
    },
    charts: {
      visitTrend,
      departmentAppointments,
      inventoryBreakdown,
    },
    roleSpecific,
  });
});

// ---------- DEPARTMENTS ----------
router.get('/departments', requireAuth, (_req, res) => {
  const db = getDb();
  const list = db.departments.map((d) => ({
    ...d,
    doctorCount: db.doctors.filter((doc) => doc.departmentId === d._id).length,
    availableDoctorCount: db.doctors.filter(
      (doc) => doc.departmentId === d._id && doc.availability === DoctorAvailability.AVAILABLE
    ).length,
    headDoctorName: db.doctors.find((doc) => doc._id === d.headDoctorId)?.name || 'Unassigned',
  }));
  res.json({ departments: list });
});

router.post('/departments', requireAuth, requireRole(UserRole.ADMIN), (req: AuthenticatedRequest, res: Response) => {
  const name = safeString(req.body?.name, 80);
  const nameKn = safeString(req.body?.nameKn, 100) || name;
  const code = safeString(req.body?.code, 6).toUpperCase();
  const floor = safeString(req.body?.floor, 80) || 'Ground Floor';
  const description = safeString(req.body?.description, 300);
  const dailyCapacityPerDoctor = safePositiveInt(req.body?.dailyCapacityPerDoctor, 1, 200) || 20;

  if (!name || !code) {
    res.status(400).json({ error: 'Department name and short code are required.' });
    return;
  }
  const db = getDb();
  if (db.departments.some((d) => d.code === code || d.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: 'Department name or code already exists.' });
    return;
  }
  const now = new Date().toISOString();
  const dept = {
    _id: generateId('dept'),
    name,
    nameKn,
    code,
    floor,
    description,
    dailyCapacityPerDoctor,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  db.departments.push(dept);
  addAuditLog({
    actorUserId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'DEPARTMENT_CREATED',
    entityType: 'Department',
    entityId: dept._id,
    details: `Created department ${name} (${code}).`,
  });
  persistDb();
  res.status(201).json({ department: dept });
});

router.put('/departments/:id', requireAuth, requireRole(UserRole.ADMIN), (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const dept = db.departments.find((d) => d._id === req.params.id);
  if (!dept) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }
  if (req.body?.name) dept.name = safeString(req.body.name, 80);
  if (req.body?.nameKn) dept.nameKn = safeString(req.body.nameKn, 100);
  if (req.body?.floor) dept.floor = safeString(req.body.floor, 80);
  if (typeof req.body?.description === 'string') dept.description = safeString(req.body.description, 300);
  if (req.body?.dailyCapacityPerDoctor) {
    const cap = safePositiveInt(req.body.dailyCapacityPerDoctor, 1, 200);
    if (cap) dept.dailyCapacityPerDoctor = cap;
  }
  if (typeof req.body?.isActive === 'boolean') dept.isActive = req.body.isActive;
  dept.updatedAt = new Date().toISOString();

  addAuditLog({
    actorUserId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'DEPARTMENT_UPDATED',
    entityType: 'Department',
    entityId: dept._id,
    details: `Updated department ${dept.name}.`,
  });
  persistDb();
  res.json({ department: dept });
});

// ---------- DOCTORS & LIVE AVAILABILITY ----------
router.get('/doctors', requireAuth, (req, res) => {
  const db = getDb();
  const departmentId = safeString(req.query.departmentId, 64);
  const availability = safeString(req.query.availability, 32);
  const today = todayISO();

  const list = db.doctors
    .filter((d) => (!departmentId || d.departmentId === departmentId) && (!availability || d.availability === availability))
    .map((d) => {
      const dept = db.departments.find((dp) => dp._id === d.departmentId);
      const todayCount = db.appointments.filter(
        (a) => a.doctorId === d._id && a.appointmentDate === today && a.status !== AppointmentStatus.CANCELLED
      ).length;
      return {
        ...d,
        departmentName: dept?.name || 'General',
        departmentNameKn: dept?.nameKn || 'ಸಾಮಾನ್ಯ',
        departmentCode: dept?.code || 'GEN',
        todaysBooked: todayCount,
        remainingSlots: Math.max(0, d.maxDailyAppointments - todayCount),
      };
    });

  res.json({ doctors: list });
});

router.patch(
  '/doctors/:id/status',
  requireAuth,
  requireRole(UserRole.DOCTOR, UserRole.ADMIN, UserRole.RECEPTIONIST),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const doctor = db.doctors.find((d) => d._id === req.params.id);
    if (!doctor) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }
    if (req.user!.role === UserRole.DOCTOR && doctor.userId !== req.user!.sub) {
      res.status(403).json({ error: 'You can only update your own availability status.' });
      return;
    }
    const nextStatus = safeString(req.body?.availability, 24) as DoctorAvailability;
    if (!Object.values(DoctorAvailability).includes(nextStatus)) {
      res.status(400).json({ error: 'Availability must be available, busy, or on_leave.' });
      return;
    }
    const prev = doctor.availability;
    doctor.availability = nextStatus;
    doctor.updatedAt = new Date().toISOString();

    const label = nextStatus === DoctorAvailability.AVAILABLE ? 'Available' : nextStatus === DoctorAvailability.BUSY ? 'Busy' : 'On Leave';
    addNotification({
      recipientRole: UserRole.RECEPTIONIST,
      title: `Doctor status: ${label}`,
      message: `${doctor.name} (${doctor.roomNumber}) changed availability from ${prev.replace('_', ' ')} to ${label}.`,
      category: 'doctor_status',
      severity: nextStatus === DoctorAvailability.ON_LEAVE ? 'warning' : 'info',
    });
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'DOCTOR_AVAILABILITY_CHANGED',
      entityType: 'Doctor',
      entityId: doctor._id,
      details: `${doctor.name} status changed from ${prev} to ${nextStatus}.`,
    });
    persistDb();
    res.json({ doctor });
  }
);

router.patch(
  '/doctors/:id/schedule',
  requireAuth,
  requireRole(UserRole.DOCTOR, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const doctor = db.doctors.find((d) => d._id === req.params.id);
    if (!doctor) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }
    if (req.user!.role === UserRole.DOCTOR && doctor.userId !== req.user!.sub) {
      res.status(403).json({ error: 'You can only update your own duty schedule.' });
      return;
    }
    if (Array.isArray(req.body?.dutySchedule)) {
      doctor.dutySchedule = req.body.dutySchedule.slice(0, 7).map((s: Record<string, unknown>) => ({
        day: safeString(s?.day, 40) || 'Mon - Fri',
        startTime: safeString(s?.startTime, 12) || '09:00',
        endTime: safeString(s?.endTime, 12) || '13:00',
        room: safeString(s?.room, 24) || doctor.roomNumber,
      }));
    }
    if (req.body?.roomNumber) doctor.roomNumber = safeString(req.body.roomNumber, 24);
    if (req.body?.maxDailyAppointments) {
      const max = safePositiveInt(req.body.maxDailyAppointments, 1, 100);
      if (max) doctor.maxDailyAppointments = max;
    }
    doctor.updatedAt = new Date().toISOString();
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'DOCTOR_SCHEDULE_UPDATED',
      entityType: 'Doctor',
      entityId: doctor._id,
      details: `Updated duty schedule for ${doctor.name}.`,
    });
    persistDb();
    res.json({ doctor });
  }
);

// ---------- PATIENTS, KYC & DUPLICATE DETECTION ----------
router.get('/patients', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  if (req.user!.role === UserRole.PATIENT) {
    const mine = db.patients.filter((p) => p.userId === req.user!.sub).map((p) => ({ ...p, age: calculateAge(p.dob) }));
    res.json({ patients: mine, total: mine.length });
    return;
  }

  const search = safeString(req.query.search, 120).toLowerCase();
  const kycStatus = safeString(req.query.kycStatus, 24);
  const page = safePositiveInt(req.query.page, 1, 500) || 1;
  const limit = safePositiveInt(req.query.limit, 1, 100) || 20;

  const filtered = db.patients
    .filter((p) => {
      if (kycStatus && p.kycStatus !== kycStatus) return false;
      if (!search) return true;
      return (
        p.name.toLowerCase().includes(search) ||
        p.patientId.toLowerCase().includes(search) ||
        p.phone.toLowerCase().includes(search) ||
        (p.kycIdMasked || '').toLowerCase().includes(search)
      );
    })
    .map((p) => ({ ...p, age: calculateAge(p.dob) }));

  const start = (page - 1) * limit;
  res.json({
    patients: filtered.slice(start, start + limit),
    total: filtered.length,
    page,
    totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
  });
});

router.post(
  '/patients/check-duplicate',
  requireAuth,
  requireRole(UserRole.RECEPTIONIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const matches = findDuplicatePatients(db, {
      name: safeString(req.body?.name, 120),
      phone: safeString(req.body?.phone, 20),
      dob: safeString(req.body?.dob, 12),
      kycIdMasked: safeString(req.body?.kycIdMasked, 40),
    });
    res.json({
      duplicates: matches.map((m) => ({
        _id: m.patient._id,
        patientId: m.patient.patientId,
        name: m.patient.name,
        phone: m.patient.phone,
        dob: m.patient.dob,
        kycStatus: m.patient.kycStatus,
        reasons: m.reasons,
      })),
    });
  }
);

router.post(
  '/patients',
  requireAuth,
  requireRole(UserRole.RECEPTIONIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const name = safeString(req.body?.name, 120);
    const dob = safeDateString(req.body?.dob);
    const phone = safeString(req.body?.phone, 20);
    const address = safeString(req.body?.address, 240);
    const emergencyContactName = safeString(req.body?.emergencyContactName, 120);
    const emergencyContactPhone = safeString(req.body?.emergencyContactPhone, 20);
    const genderRaw = safeString(req.body?.gender, 16).toLowerCase();
    const bloodGroup = safeString(req.body?.bloodGroup, 10) || 'O+';
    const kycIdType = safeString(req.body?.kycIdType, 60) as PatientDocKyc;
    const kycIdMasked = safeString(req.body?.kycIdMasked, 40);

    if (!name || !dob || !phone || !address || !emergencyContactName || !emergencyContactPhone) {
      res.status(400).json({ error: 'All mandatory fields are required.' });
      return;
    }
    if (!isValidPhone10(phone) || !isValidPhone10(emergencyContactPhone)) {
      res.status(400).json({ error: 'Mobile and emergency numbers must be exactly 10 digits.' });
      return;
    }

    const db = getDb();
    const dupes = findDuplicatePatients(db, { name, phone, dob, kycIdMasked });
    if (dupes.length > 0 && req.body?.overrideDuplicate !== true) {
      res.status(409).json({
        error: 'Duplicate patient detected! Review matching records before creating a new ID.',
        duplicates: dupes.map((d) => ({
          _id: d.patient._id,
          patientId: d.patient.patientId,
          name: d.patient.name,
          phone: d.patient.phone,
          dob: d.patient.dob,
          reasons: d.reasons,
        })),
      });
      return;
    }

    const now = new Date().toISOString();
    const newPatient = {
      _id: generateId('pat'),
      patientId: `ARG-PAT-${db.meta.counters.patient++}`,
      name,
      dob,
      gender: (genderRaw === 'female' || genderRaw === 'other' ? genderRaw : 'male') as 'male' | 'female' | 'other',
      bloodGroup,
      phone,
      email: safeString(req.body?.email, 160).toLowerCase() || undefined,
      address,
      emergencyContactName,
      emergencyContactPhone,
      kycIdType: kycIdMasked ? kycIdType || 'Demo ID Reference' : undefined,
      kycIdMasked: kycIdMasked || undefined,
      kycStatus: kycIdMasked ? KycStatus.PENDING : KycStatus.UNVERIFIED,
      kycNotes: safeString(req.body?.kycNotes, 240) || undefined,
      createdAt: now,
      updatedAt: now,
    };

    db.patients.unshift(newPatient);
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'PATIENT_CREATED',
      entityType: 'Patient',
      entityId: newPatient._id,
      details: `Registered ${newPatient.name} (${newPatient.patientId}) at front desk.`,
    });
    persistDb();
    res.status(201).json({ patient: { ...newPatient, age: calculateAge(newPatient.dob) } });
  }
);

router.put('/patients/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const patient = db.patients.find((p) => p._id === req.params.id);
  if (!patient) {
    res.status(404).json({ error: 'Patient record not found.' });
    return;
  }
  const canEdit =
    req.user!.role === UserRole.ADMIN ||
    req.user!.role === UserRole.RECEPTIONIST ||
    (req.user!.role === UserRole.PATIENT && patient.userId === req.user!.sub);
  if (!canEdit) {
    res.status(403).json({ error: 'Not authorized to update this patient profile.' });
    return;
  }

  if (req.body?.phone) {
    const nextPhone = safeString(req.body.phone, 20);
    if (!isValidPhone10(nextPhone)) {
      res.status(400).json({ error: 'Mobile number must be exactly 10 digits.' });
      return;
    }
    patient.phone = nextPhone;
  }
  if (req.body?.address) patient.address = safeString(req.body.address, 240);
  if (req.body?.emergencyContactName) patient.emergencyContactName = safeString(req.body.emergencyContactName, 120);
  if (req.body?.emergencyContactPhone) {
    const nextEmer = safeString(req.body.emergencyContactPhone, 20);
    if (!isValidPhone10(nextEmer)) {
      res.status(400).json({ error: 'Emergency mobile must be exactly 10 digits.' });
      return;
    }
    patient.emergencyContactPhone = nextEmer;
  }
  if (req.body?.bloodGroup) patient.bloodGroup = safeString(req.body.bloodGroup, 10);
  if (req.body?.kycIdMasked) {
    patient.kycIdType = (safeString(req.body.kycIdType, 60) || 'Demo ID Reference') as PatientDocKyc;
    patient.kycIdMasked = safeString(req.body.kycIdMasked, 40);
    if (req.user!.role === UserRole.PATIENT && patient.kycStatus !== KycStatus.VERIFIED) {
      patient.kycStatus = KycStatus.PENDING;
      addNotification({
        recipientRole: UserRole.RECEPTIONIST,
        title: 'Patient KYC updated',
        message: `${patient.name} (${patient.patientId}) submitted fictional ID ${patient.kycIdMasked} for verification.`,
        category: 'kyc',
        severity: 'info',
      });
    }
  }
  patient.updatedAt = new Date().toISOString();
  addAuditLog({
    actorUserId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'PATIENT_UPDATED',
    entityType: 'Patient',
    entityId: patient._id,
    details: `Updated contact/KYC details for ${patient.patientId}.`,
  });
  persistDb();
  res.json({ patient: { ...patient, age: calculateAge(patient.dob) } });
});

router.patch(
  '/patients/:id/kyc',
  requireAuth,
  requireRole(UserRole.RECEPTIONIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const patient = db.patients.find((p) => p._id === req.params.id);
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }
    const status = safeString(req.body?.kycStatus, 24) as KycStatus;
    if (!Object.values(KycStatus).includes(status)) {
      res.status(400).json({ error: 'Invalid KYC status.' });
      return;
    }
    patient.kycStatus = status;
    patient.kycNotes = safeString(req.body?.kycNotes, 240);
    if (req.body?.kycIdType) patient.kycIdType = safeString(req.body.kycIdType, 60) as PatientDocKyc;
    if (req.body?.kycIdMasked) patient.kycIdMasked = safeString(req.body.kycIdMasked, 40);
    if (status === KycStatus.VERIFIED || status === KycStatus.REJECTED) {
      patient.kycVerifiedBy = req.user!.name;
      patient.kycVerifiedAt = new Date().toISOString();
    }
    patient.updatedAt = new Date().toISOString();

    if (patient.userId) {
      addNotification({
        recipientUserId: patient.userId,
        title: `KYC ${status}`,
        message: `Your hospital KYC status is now ${status}.${patient.kycNotes ? ` Note: ${patient.kycNotes}` : ''}`,
        category: 'kyc',
        severity: status === KycStatus.VERIFIED ? 'success' : status === KycStatus.REJECTED ? 'critical' : 'info',
      });
    }

    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `KYC_${status.toUpperCase()}`,
      entityType: 'Patient',
      entityId: patient._id,
      details: `Set KYC status to ${status} for ${patient.name} (${patient.patientId}).`,
    });
    persistDb();
    res.json({ patient: { ...patient, age: calculateAge(patient.dob) } });
  }
);

router.get('/patients/:id/qr', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const patient = db.patients.find((p) => p._id === req.params.id || p.patientId === req.params.id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }
  if (req.user!.role === UserRole.PATIENT && patient.userId !== req.user!.sub) {
    res.status(403).json({ error: 'You may only access your own QR patient card.' });
    return;
  }
  const qrPayload = JSON.stringify({
    system: 'AROGYAM',
    patientId: patient.patientId,
    name: patient.name,
    bloodGroup: patient.bloodGroup,
    kycStatus: patient.kycStatus,
  });
  const dataUrl = await QRCode.toDataURL(qrPayload, {
    width: 260,
    margin: 2,
    color: { dark: '#0D1F3C', light: '#FFFFFF' },
  });
  res.json({ qrDataUrl: dataUrl, patientCode: patient.patientId, payload: qrPayload });
});

// ---------- APPOINTMENTS & WAITING QUEUE ----------
router.get('/appointments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const dateFilter = safeString(req.query.date, 12);
  const statusFilter = safeString(req.query.status, 24);
  const doctorFilter = safeString(req.query.doctorId, 64);
  const search = safeString(req.query.search, 120).toLowerCase();

  let list = db.appointments.slice();
  if (req.user!.role === UserRole.PATIENT) {
    const p = db.patients.find((pt) => pt.userId === req.user!.sub);
    list = p ? list.filter((a) => a.patientId === p._id) : [];
  } else if (req.user!.role === UserRole.DOCTOR) {
    const d = db.doctors.find((dc) => dc.userId === req.user!.sub);
    list = d ? list.filter((a) => a.doctorId === d._id) : [];
  }

  const enriched = list
    .filter((a) => {
      if (dateFilter && a.appointmentDate !== dateFilter) return false;
      if (statusFilter && a.status !== statusFilter) return false;
      if (doctorFilter && a.doctorId !== doctorFilter) return false;
      return true;
    })
    .map((a) => enrichAppointment(db, a))
    .filter((a) => {
      if (!search) return true;
      return (
        a.tokenNumber.toLowerCase().includes(search) ||
        a.patientName.toLowerCase().includes(search) ||
        a.patientCode.toLowerCase().includes(search) ||
        a.doctorName.toLowerCase().includes(search)
      );
    })
    .sort((a, b) => `${b.appointmentDate}-${String(b.queueOrder).padStart(3, '0')}`.localeCompare(`${a.appointmentDate}-${String(a.queueOrder).padStart(3, '0')}`));

  res.json({ appointments: enriched });
});

router.post(
  '/appointments',
  requireAuth,
  requireRole(UserRole.PATIENT, UserRole.RECEPTIONIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    let patientId = safeString(req.body?.patientId, 64);
    if (req.user!.role === UserRole.PATIENT) {
      const selfPatient = db.patients.find((p) => p.userId === req.user!.sub);
      if (!selfPatient) {
        res.status(404).json({ error: 'Patient profile not found for your account.' });
        return;
      }
      patientId = selfPatient._id;
    }

    const patient = db.patients.find((p) => p._id === patientId);
    const doctorId = safeString(req.body?.doctorId, 64);
    const doctor = db.doctors.find((d) => d._id === doctorId);
    const appointmentDate = safeDateString(req.body?.appointmentDate) || todayISO();
    const timeSlot = safeString(req.body?.timeSlot, 24) || '10:00 AM';
    const reason = safeString(req.body?.reason, 240) || 'General outpatient consultation';
    const priorityRaw = safeString(req.body?.priority, 16);
    const priority = priorityRaw === 'urgent' || priorityRaw === 'senior' ? priorityRaw : 'normal';

    if (!patient || !doctor) {
      res.status(400).json({ error: 'Valid patient and doctor selection are required.' });
      return;
    }

    if (doctor.availability === DoctorAvailability.ON_LEAVE && appointmentDate === todayISO()) {
      res.status(409).json({ error: `${doctor.name} is currently On Leave today. Please choose another doctor or future date.` });
      return;
    }

    // Duplicate booking prevention
    const duplicate = db.appointments.find(
      (a) =>
        a.patientId === patient._id &&
        a.doctorId === doctor._id &&
        a.appointmentDate === appointmentDate &&
        a.status !== AppointmentStatus.CANCELLED
    );
    if (duplicate) {
      res.status(409).json({
        error: `Duplicate booking prevented. Patient already holds token ${duplicate.tokenNumber} with ${doctor.name} on ${appointmentDate}.`,
      });
      return;
    }

    // Overbooking prevention
    const bookedForDoctor = db.appointments.filter(
      (a) => a.doctorId === doctor._id && a.appointmentDate === appointmentDate && a.status !== AppointmentStatus.CANCELLED
    );
    if (bookedForDoctor.length >= doctor.maxDailyAppointments) {
      res.status(409).json({
        error: `Overbooking prevented. ${doctor.name} has reached maximum daily capacity (${doctor.maxDailyAppointments}) on ${appointmentDate}.`,
      });
      return;
    }

    const dept = db.departments.find((d) => d._id === doctor.departmentId);
    const deptCode = dept?.code || 'GEN';
    const seq = db.meta.counters.token++;
    const tokenNumber = `TKN-${deptCode}-${seq}`;
    const queueOrder = bookedForDoctor.length + 1;
    const now = new Date().toISOString();

    const apt = {
      _id: generateId('apt'),
      tokenNumber,
      patientId: patient._id,
      doctorId: doctor._id,
      departmentId: doctor.departmentId,
      appointmentDate,
      timeSlot,
      reason,
      status: req.user!.role === UserRole.RECEPTIONIST ? AppointmentStatus.CHECKED_IN : AppointmentStatus.BOOKED,
      priority: priority as 'normal' | 'senior' | 'urgent',
      queueOrder,
      createdBy: req.user!.sub,
      createdAt: now,
      updatedAt: now,
    };

    db.appointments.unshift(apt);
    if (patient.userId) {
      addNotification({
        recipientUserId: patient.userId,
        title: `Token ${tokenNumber} confirmed`,
        message: `Appointment with ${doctor.name} (${dept?.name}) on ${appointmentDate} at ${timeSlot}.`,
        category: 'appointment',
        severity: 'success',
      });
    }
    addNotification({
      recipientUserId: doctor.userId,
      title: `New appointment ${tokenNumber}`,
      message: `${patient.name} booked for ${appointmentDate} at ${timeSlot}.`,
      category: 'appointment',
      severity: 'info',
    });
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'APPOINTMENT_BOOKED',
      entityType: 'Appointment',
      entityId: apt._id,
      details: `Issued ${tokenNumber} for ${patient.name} with ${doctor.name} on ${appointmentDate}.`,
    });
    persistDb();
    res.status(201).json({ appointment: enrichAppointment(db, apt) });
  }
);

router.patch('/appointments/:id/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const apt = db.appointments.find((a) => a._id === req.params.id);
  if (!apt) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  const nextStatus = safeString(req.body?.status, 24) as AppointmentStatus;
  if (!Object.values(AppointmentStatus).includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid appointment status.' });
    return;
  }

  if (req.user!.role === UserRole.PATIENT) {
    const selfPatient = db.patients.find((p) => p.userId === req.user!.sub);
    if (!selfPatient || apt.patientId !== selfPatient._id || nextStatus !== AppointmentStatus.CANCELLED) {
      res.status(403).json({ error: 'Patients may only cancel their own appointments.' });
      return;
    }
  } else if (![UserRole.DOCTOR, UserRole.RECEPTIONIST, UserRole.ADMIN].includes(req.user!.role)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  apt.status = nextStatus;
  apt.updatedAt = new Date().toISOString();
  addAuditLog({
    actorUserId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: `APPOINTMENT_${nextStatus.toUpperCase()}`,
    entityType: 'Appointment',
    entityId: apt._id,
    details: `Token ${apt.tokenNumber} updated to ${nextStatus}.`,
  });
  persistDb();
  res.json({ appointment: enrichAppointment(db, apt) });
});

// ---------- PRESCRIPTIONS ----------
router.get('/prescriptions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  let list = db.prescriptions.slice();
  if (req.user!.role === UserRole.PATIENT) {
    const p = db.patients.find((pt) => pt.userId === req.user!.sub);
    list = p ? list.filter((r) => r.patientId === p._id) : [];
  } else if (req.user!.role === UserRole.DOCTOR) {
    const d = db.doctors.find((dc) => dc.userId === req.user!.sub);
    list = d ? list.filter((r) => r.doctorId === d._id) : [];
  }
  res.json({ prescriptions: list.map((r) => enrichPrescription(db, r)) });
});

router.post(
  '/prescriptions',
  requireAuth,
  requireRole(UserRole.DOCTOR, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const appointmentId = safeString(req.body?.appointmentId, 64);
    const appointment = db.appointments.find((a) => a._id === appointmentId);
    if (!appointment) {
      res.status(404).json({ error: 'Linked appointment not found.' });
      return;
    }

    const diagnosis = safeString(req.body?.diagnosis, 240);
    const clinicalNotes = safeString(req.body?.clinicalNotes, 1000);
    if (!diagnosis) {
      res.status(400).json({ error: 'Diagnosis is required to issue a prescription.' });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const items = [];
    for (const row of rawItems.slice(0, 15)) {
      const med = db.medicines.find((m) => m._id === safeString(row?.medicineId, 64));
      const qty = safePositiveInt(row?.quantity, 1, 500);
      const duration = safePositiveInt(row?.durationDays, 1, 365) || 5;
      if (!med || !qty) continue;
      items.push({
        medicineId: med._id,
        medicineName: med.name,
        dosage: safeString(row?.dosage, 60) || '1 tab',
        frequency: safeString(row?.frequency, 80) || 'Twice daily',
        durationDays: duration,
        quantity: qty,
        dispensedQuantity: 0,
        instructions: safeString(row?.instructions, 160),
      });
    }

    const now = new Date().toISOString();
    const rxCode = `RX-2026-0${db.meta.counters.rx++}`;
    const rx = {
      _id: generateId('rx'),
      prescriptionCode: rxCode,
      appointmentId: appointment._id,
      patientId: appointment.patientId,
      doctorId: appointment.doctorId,
      departmentId: appointment.departmentId,
      diagnosis,
      clinicalNotes,
      vitals: {
        bp: safeString(req.body?.vitals?.bp, 24),
        pulse: safeString(req.body?.vitals?.pulse, 24),
        temp: safeString(req.body?.vitals?.temp, 24),
        weight: safeString(req.body?.vitals?.weight, 24),
      },
      items,
      dispenseStatus: (items.length === 0 ? 'dispensed' : 'pending') as 'pending' | 'partial' | 'dispensed',
      createdAt: now,
      updatedAt: now,
    };

    appointment.status = AppointmentStatus.COMPLETED;
    appointment.updatedAt = now;
    db.prescriptions.unshift(rx);

    const patient = db.patients.find((p) => p._id === appointment.patientId);
    if (patient?.userId) {
      addNotification({
        recipientUserId: patient.userId,
        title: `New prescription ${rxCode}`,
        message: `Consultation complete. Diagnosis: ${diagnosis}. View details in Medical Records.`,
        category: 'prescription',
        severity: 'success',
      });
    }
    if (items.length > 0) {
      addNotification({
        recipientRole: UserRole.PHARMACIST,
        title: `Prescription ready: ${rxCode}`,
        message: `${items.length} medicine(s) prescribed for ${patient?.name || 'patient'}. Ready for FEFO dispensing.`,
        category: 'prescription',
        severity: 'info',
      });
    }
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'PRESCRIPTION_CREATED',
      entityType: 'Prescription',
      entityId: rx._id,
      details: `Issued ${rxCode} for ${patient?.name} (${items.length} item(s)).`,
    });
    persistDb();
    res.status(201).json({ prescription: enrichPrescription(db, rx) });
  }
);

router.post(
  '/prescriptions/:id/dispense',
  requireAuth,
  requireRole(UserRole.PHARMACIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const rx = db.prescriptions.find((r) => r._id === req.params.id);
    if (!rx) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }
    if (rx.dispenseStatus === 'dispensed') {
      res.status(400).json({ error: 'This prescription has already been fully dispensed.' });
      return;
    }

    const now = new Date().toISOString();
    const dispensedLog: Array<{ medicineName: string; batchNumber: string; qty: number }> = [];
    const shortageErrors: string[] = [];

    for (const item of rx.items) {
      const remainingToDispense = item.quantity - item.dispensedQuantity;
      if (remainingToDispense <= 0) continue;

      const fefo = allocateFefoBatches(db, item.medicineId, remainingToDispense);
      if (!fefo.ok) {
        shortageErrors.push(`${item.medicineName}: ${fefo.error}`);
        continue;
      }

      for (const alloc of fefo.allocations) {
        const prevQty = alloc.batch.quantity;
        alloc.batch.quantity = prevQty - alloc.take;
        alloc.batch.updatedAt = now;
        db.inventoryTransactions.unshift({
          _id: generateId('txn'),
          medicineId: item.medicineId,
          batchId: alloc.batch._id,
          batchNumber: alloc.batch.batchNumber,
          type: 'OUT',
          quantity: alloc.take,
          previousQuantity: prevQty,
          newQuantity: alloc.batch.quantity,
          referenceType: 'prescription',
          referenceId: rx.prescriptionCode,
          patientId: rx.patientId,
          notes: `FEFO dispense for ${rx.prescriptionCode} (Expiry ${alloc.batch.expiryDate}).`,
          performedBy: req.user!.sub,
          performedByName: req.user!.name,
          createdAt: now,
        });
        dispensedLog.push({ medicineName: item.medicineName, batchNumber: alloc.batch.batchNumber, qty: alloc.take });
      }
      item.dispensedQuantity = item.quantity;
    }

    const allDone = rx.items.every((i) => i.dispensedQuantity >= i.quantity);
    const anyDone = rx.items.some((i) => i.dispensedQuantity > 0);
    rx.dispenseStatus = allDone ? 'dispensed' : anyDone ? 'partial' : 'pending';
    rx.updatedAt = now;

    if (dispensedLog.length > 0) {
      addAuditLog({
        actorUserId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        action: 'PRESCRIPTION_DISPENSED',
        entityType: 'Prescription',
        entityId: rx._id,
        details: `Dispensed ${rx.prescriptionCode} via FEFO (${dispensedLog.map((d) => `${d.medicineName}:${d.qty}@${d.batchNumber}`).join(', ')}).`,
      });
    }
    persistDb();

    if (dispensedLog.length === 0 && shortageErrors.length > 0) {
      res.status(409).json({ error: shortageErrors.join(' | ') });
      return;
    }

    res.json({
      prescription: enrichPrescription(db, rx),
      dispensedLog,
      warnings: shortageErrors,
    });
  }
);

// ---------- MEDICINES, BATCHES, FEFO & EXPIRY ALERTS ----------
router.get('/medicines', requireAuth, (req, res) => {
  const db = getDb();
  const search = safeString(req.query.search, 120).toLowerCase();
  const category = safeString(req.query.category, 60);
  const filter = safeString(req.query.filter, 32); // low_stock | expiring_30 | expiring_60 | expiring_90 | expired

  const list = db.medicines
    .map((m) => {
      const summary = getMedicineStockSummary(db, m);
      return {
        ...m,
        ...summary,
        batches: summary.batches.map((b) => ({
          ...b,
          daysToExpiry: daysUntil(b.expiryDate),
          isExpired: daysUntil(b.expiryDate) < 0,
        })),
      };
    })
    .filter((m) => {
      if (category && m.category !== category) return false;
      if (search) {
        const hit =
          m.name.toLowerCase().includes(search) ||
          m.genericName.toLowerCase().includes(search) ||
          m.supplier.toLowerCase().includes(search) ||
          m.batches.some((b) => b.batchNumber.toLowerCase().includes(search));
        if (!hit) return false;
      }
      if (filter === 'low_stock') return m.isLowStock;
      if (filter === 'expired') return m.expiredStock > 0;
      if (filter === 'expiring_30') return m.expiring30 > 0;
      if (filter === 'expiring_60') return m.expiring30 + m.expiring60 > 0;
      if (filter === 'expiring_90') return m.expiring30 + m.expiring60 + m.expiring90 > 0;
      return true;
    });

  const categories = Array.from(new Set(db.medicines.map((m) => m.category))).sort();
  res.json({ medicines: list, categories });
});

router.post(
  '/medicines',
  requireAuth,
  requireRole(UserRole.PHARMACIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const name = safeString(req.body?.name, 120);
    const genericName = safeString(req.body?.genericName, 120);
    const category = safeString(req.body?.category, 60) || 'General';
    const manufacturer = safeString(req.body?.manufacturer, 120) || 'Generic Supplier';
    const dosageForm = safeString(req.body?.dosageForm, 40) || 'Tablet';
    const strength = safeString(req.body?.strength, 40);
    const supplier = safeString(req.body?.supplier, 120) || 'State Medical Depot';
    const minStock = safePositiveInt(req.body?.minStock, 0, 100000);
    const unitPrice = Math.max(0, Number(req.body?.unitPrice) || 0);

    if (!name || !genericName || minStock === null) {
      res.status(400).json({ error: 'Medicine name, generic name, and minimum stock level are required.' });
      return;
    }

    const db = getDb();
    if (db.medicines.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: 'Medicine with this name already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const med = {
      _id: generateId('med'),
      name,
      genericName,
      category,
      manufacturer,
      dosageForm,
      strength,
      minStock,
      unitPrice,
      supplier,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    db.medicines.unshift(med);
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'MEDICINE_ADDED',
      entityType: 'Medicine',
      entityId: med._id,
      details: `Added ${name} (${genericName}) with min stock ${minStock}.`,
    });
    persistDb();
    res.status(201).json({ medicine: { ...med, ...getMedicineStockSummary(db, med) } });
  }
);

router.put(
  '/medicines/:id',
  requireAuth,
  requireRole(UserRole.PHARMACIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const med = db.medicines.find((m) => m._id === req.params.id);
    if (!med) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }
    if (req.body?.name) med.name = safeString(req.body.name, 120);
    if (req.body?.genericName) med.genericName = safeString(req.body.genericName, 120);
    if (req.body?.category) med.category = safeString(req.body.category, 60);
    if (req.body?.manufacturer) med.manufacturer = safeString(req.body.manufacturer, 120);
    if (req.body?.supplier) med.supplier = safeString(req.body.supplier, 120);
    if (req.body?.dosageForm) med.dosageForm = safeString(req.body.dosageForm, 40);
    if (typeof req.body?.strength === 'string') med.strength = safeString(req.body.strength, 40);
    if (req.body?.minStock !== undefined) {
      const ms = safePositiveInt(req.body.minStock, 0, 100000);
      if (ms !== null) med.minStock = ms;
    }
    if (req.body?.unitPrice !== undefined && Number.isFinite(Number(req.body.unitPrice))) {
      med.unitPrice = Math.max(0, Number(req.body.unitPrice));
    }
    med.updatedAt = new Date().toISOString();
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'MEDICINE_UPDATED',
      entityType: 'Medicine',
      entityId: med._id,
      details: `Updated master details for ${med.name}.`,
    });
    persistDb();
    res.json({ medicine: { ...med, ...getMedicineStockSummary(db, med) } });
  }
);

router.post(
  '/medicines/receive',
  requireAuth,
  requireRole(UserRole.PHARMACIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const medicineId = safeString(req.body?.medicineId, 64);
    const med = db.medicines.find((m) => m._id === medicineId);
    const batchNumber = safeString(req.body?.batchNumber, 60).toUpperCase();
    const manufacturingDate = safeDateString(req.body?.manufacturingDate);
    const expiryDate = safeDateString(req.body?.expiryDate);
    const quantity = safePositiveInt(req.body?.quantity, 1, 100000);
    const supplier = safeString(req.body?.supplier, 120) || med?.supplier || 'State Medical Depot';
    const notes = safeString(req.body?.notes, 240) || 'Received batch stock';

    if (!med || !batchNumber || !manufacturingDate || !expiryDate || !quantity) {
      res.status(400).json({ error: 'Medicine, batch number, manufacturing date, expiry date, and positive quantity are required.' });
      return;
    }
    if (expiryDate <= manufacturingDate) {
      res.status(400).json({ error: 'Expiry date must be after manufacturing date.' });
      return;
    }
    if (daysUntil(expiryDate) < 0) {
      res.status(400).json({ error: 'Cannot receive an already-expired batch into active stock.' });
      return;
    }

    const now = new Date().toISOString();
    let batch = db.medicineBatches.find((b) => b.medicineId === med._id && b.batchNumber.toUpperCase() === batchNumber);
    const prevQty = batch ? batch.quantity : 0;

    if (batch) {
      batch.quantity += quantity;
      batch.initialQuantity += quantity;
      batch.expiryDate = expiryDate;
      batch.manufacturingDate = manufacturingDate;
      batch.supplier = supplier;
      batch.updatedAt = now;
    } else {
      batch = {
        _id: generateId('bat'),
        medicineId: med._id,
        batchNumber,
        manufacturingDate,
        expiryDate,
        quantity,
        initialQuantity: quantity,
        supplier,
        receivedBy: req.user!.name,
        createdAt: now,
        updatedAt: now,
      };
      db.medicineBatches.push(batch);
    }

    const txn = {
      _id: generateId('txn'),
      medicineId: med._id,
      batchId: batch._id,
      batchNumber: batch.batchNumber,
      type: 'IN' as const,
      quantity,
      previousQuantity: prevQty,
      newQuantity: batch.quantity,
      referenceType: 'purchase' as const,
      referenceId: safeString(req.body?.referenceId, 60) || undefined,
      notes,
      performedBy: req.user!.sub,
      performedByName: req.user!.name,
      createdAt: now,
    };
    db.inventoryTransactions.unshift(txn);

    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'STOCK_RECEIVED',
      entityType: 'MedicineBatch',
      entityId: batch._id,
      details: `Received ${quantity} units of ${med.name} (Batch ${batchNumber}, Exp ${expiryDate}).`,
    });
    persistDb();
    res.status(201).json({ batch, transaction: txn });
  }
);

router.post(
  '/medicines/issue',
  requireAuth,
  requireRole(UserRole.PHARMACIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const medicineId = safeString(req.body?.medicineId, 64);
    const med = db.medicines.find((m) => m._id === medicineId);
    const quantity = safePositiveInt(req.body?.quantity, 1, 100000);
    const selectedBatchId = safeString(req.body?.batchId, 64);
    const notes = safeString(req.body?.notes, 240) || 'Issued stock from pharmacy counter';
    const referenceId = safeString(req.body?.referenceId, 60) || undefined;

    if (!med || !quantity) {
      res.status(400).json({ error: 'Valid medicine and positive quantity are required.' });
      return;
    }

    const now = new Date().toISOString();
    const createdTxns = [];

    if (selectedBatchId) {
      const batch = db.medicineBatches.find((b) => b._id === selectedBatchId && b.medicineId === med._id);
      if (!batch) {
        res.status(404).json({ error: 'Selected batch not found.' });
        return;
      }
      if (daysUntil(batch.expiryDate) < 0) {
        res.status(400).json({ error: `SAFETY BLOCK: Batch ${batch.batchNumber} expired on ${batch.expiryDate}. Expired medicine cannot be dispensed.` });
        return;
      }
      if (batch.quantity < quantity) {
        res.status(400).json({ error: `Negative stock blocked: Batch ${batch.batchNumber} only has ${batch.quantity} units available.` });
        return;
      }
      const prevQty = batch.quantity;
      batch.quantity = prevQty - quantity;
      batch.updatedAt = now;
      const txn = {
        _id: generateId('txn'),
        medicineId: med._id,
        batchId: batch._id,
        batchNumber: batch.batchNumber,
        type: 'OUT' as const,
        quantity,
        previousQuantity: prevQty,
        newQuantity: batch.quantity,
        referenceType: 'manual_issue' as const,
        referenceId,
        notes,
        performedBy: req.user!.sub,
        performedByName: req.user!.name,
        createdAt: now,
      };
      db.inventoryTransactions.unshift(txn);
      createdTxns.push(txn);
    } else {
      // Automatic FEFO allocation prioritizing earliest non-expired expiry
      const fefo = allocateFefoBatches(db, med._id, quantity);
      if (!fefo.ok) {
        res.status(400).json({ error: fefo.error });
        return;
      }
      for (const alloc of fefo.allocations) {
        const prevQty = alloc.batch.quantity;
        alloc.batch.quantity = prevQty - alloc.take;
        alloc.batch.updatedAt = now;
        const txn = {
          _id: generateId('txn'),
          medicineId: med._id,
          batchId: alloc.batch._id,
          batchNumber: alloc.batch.batchNumber,
          type: 'OUT' as const,
          quantity: alloc.take,
          previousQuantity: prevQty,
          newQuantity: alloc.batch.quantity,
          referenceType: 'manual_issue' as const,
          referenceId,
          notes: `${notes} (FEFO auto-selected Exp ${alloc.batch.expiryDate})`,
          performedBy: req.user!.sub,
          performedByName: req.user!.name,
          createdAt: now,
        };
        db.inventoryTransactions.unshift(txn);
        createdTxns.push(txn);
      }
    }

    const summary = getMedicineStockSummary(db, med);
    if (summary.isLowStock) {
      addNotification({
        recipientRole: UserRole.PHARMACIST,
        title: `Low stock: ${med.name}`,
        message: `Usable stock dropped to ${summary.usableStock} (minimum threshold ${med.minStock}).`,
        category: 'inventory',
        severity: 'warning',
      });
      addNotification({
        recipientRole: UserRole.ADMIN,
        title: `Reorder needed: ${med.name}`,
        message: `${summary.usableStock} usable units remaining (min ${med.minStock}).`,
        category: 'inventory',
        severity: 'warning',
      });
    }

    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'STOCK_ISSUED_FEFO',
      entityType: 'Medicine',
      entityId: med._id,
      details: `Issued ${quantity} units of ${med.name} across ${createdTxns.map((t) => `${t.batchNumber}(${t.quantity})`).join(', ')}.`,
    });
    persistDb();
    res.json({ transactions: createdTxns, usableStock: summary.usableStock });
  }
);

router.post(
  '/medicines/batches/:id/writeoff',
  requireAuth,
  requireRole(UserRole.PHARMACIST, UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const batch = db.medicineBatches.find((b) => b._id === req.params.id);
    if (!batch) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    if (batch.quantity <= 0) {
      res.status(400).json({ error: 'Batch already has zero quantity.' });
      return;
    }
    const med = db.medicines.find((m) => m._id === batch.medicineId);
    const prevQty = batch.quantity;
    batch.quantity = 0;
    const now = new Date().toISOString();
    batch.updatedAt = now;

    const txn = {
      _id: generateId('txn'),
      medicineId: batch.medicineId,
      batchId: batch._id,
      batchNumber: batch.batchNumber,
      type: 'EXPIRED_WRITEOFF' as const,
      quantity: prevQty,
      previousQuantity: prevQty,
      newQuantity: 0,
      referenceType: 'writeoff' as const,
      notes: safeString(req.body?.notes, 200) || 'Quarantined expired batch written off for safe disposal.',
      performedBy: req.user!.sub,
      performedByName: req.user!.name,
      createdAt: now,
    };
    db.inventoryTransactions.unshift(txn);
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'BATCH_WRITEOFF',
      entityType: 'MedicineBatch',
      entityId: batch._id,
      details: `Wrote off ${prevQty} expired/damaged units of ${med?.name || batch.medicineId} (${batch.batchNumber}).`,
    });
    persistDb();
    res.json({ batch, transaction: txn });
  }
);

router.get('/medicines/alerts', requireAuth, (_req, res) => {
  const db = getDb();
  const expired: Array<Record<string, unknown>> = [];
  const within30: Array<Record<string, unknown>> = [];
  const within60: Array<Record<string, unknown>> = [];
  const within90: Array<Record<string, unknown>> = [];
  const lowStock: Array<Record<string, unknown>> = [];

  for (const med of db.medicines) {
    const s = getMedicineStockSummary(db, med);
    if (s.isLowStock) {
      lowStock.push({
        medicineId: med._id,
        medicineName: med.name,
        category: med.category,
        usableStock: s.usableStock,
        minStock: med.minStock,
        deficit: Math.max(0, med.minStock - s.usableStock),
        supplier: med.supplier,
      });
    }
    for (const b of s.batches) {
      if (b.quantity <= 0) continue;
      const d = daysUntil(b.expiryDate);
      const item = {
        batchId: b._id,
        medicineId: med._id,
        medicineName: med.name,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        daysToExpiry: d,
        quantity: b.quantity,
        supplier: b.supplier,
      };
      if (d < 0) expired.push(item);
      else if (d <= 30) within30.push(item);
      else if (d <= 60) within60.push(item);
      else if (d <= 90) within90.push(item);
    }
  }

  res.json({ expired, within30, within60, within90, lowStock });
});

router.get('/medicines/transactions', requireAuth, (req, res) => {
  const db = getDb();
  const type = safeString(req.query.type, 24);
  const search = safeString(req.query.search, 120).toLowerCase();

  const list = db.inventoryTransactions
    .filter((t) => !type || t.type === type)
    .map((t) => ({
      ...t,
      medicineName: db.medicines.find((m) => m._id === t.medicineId)?.name || 'Unknown Medicine',
    }))
    .filter((t) => {
      if (!search) return true;
      return (
        t.medicineName.toLowerCase().includes(search) ||
        t.batchNumber.toLowerCase().includes(search) ||
        t.performedByName.toLowerCase().includes(search) ||
        t.notes.toLowerCase().includes(search)
      );
    });

  res.json({ transactions: list });
});

router.get('/medicines/forecast', requireAuth, (_req, res) => {
  const db = getDb();
  // Estimate 30-day demand based on actual recorded OUT velocity over trailing 7 days
  const forecasts = db.medicines.map((med) => {
    const outQty7d = db.inventoryTransactions
      .filter((t) => t.medicineId === med._id && t.type === 'OUT')
      .reduce((acc, t) => acc + t.quantity, 0);
    const dailyVelocity = Math.max(0.5, Number((outQty7d / 7).toFixed(1)));
    const projected30d = Math.round(dailyVelocity * 30);
    const summary = getMedicineStockSummary(db, med);
    const daysOfCover = dailyVelocity > 0 ? Math.round(summary.usableStock / dailyVelocity) : 999;
    const suggestedOrder = Math.max(0, projected30d + med.minStock - summary.usableStock);
    return {
      medicineId: med._id,
      name: med.name,
      category: med.category,
      usableStock: summary.usableStock,
      minStock: med.minStock,
      recordedOutQty: outQty7d,
      dailyVelocity,
      projected30d,
      daysOfCover,
      suggestedOrder,
      riskLevel: daysOfCover < 14 || summary.isLowStock ? 'high' : daysOfCover < 30 ? 'medium' : 'low',
    };
  });
  res.json({ forecasts: forecasts.sort((a, b) => a.daysOfCover - b.daysOfCover) });
});

// ---------- NOTIFICATIONS ----------
router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const mine = db.notifications.filter(
    (n) =>
      n.recipientUserId === req.user!.sub ||
      n.recipientRole === req.user!.role ||
      (req.user!.role === UserRole.ADMIN && !n.recipientUserId)
  );
  res.json({
    notifications: mine.slice(0, 40),
    unreadCount: mine.filter((n) => !n.isRead).length,
  });
});

router.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const n = db.notifications.find((item) => item._id === req.params.id);
  if (n) {
    n.isRead = true;
    persistDb();
  }
  res.json({ ok: true });
});

router.patch('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  for (const n of db.notifications) {
    if (
      n.recipientUserId === req.user!.sub ||
      n.recipientRole === req.user!.role ||
      (req.user!.role === UserRole.ADMIN && !n.recipientUserId)
    ) {
      n.isRead = true;
    }
  }
  persistDb();
  res.json({ ok: true });
});

// ---------- ADMIN: STAFF APPROVAL, ROLES, AUDIT LOGS & CSV REPORTS ----------
router.get('/admin/staff', requireAuth, requireRole(UserRole.ADMIN), (_req, res) => {
  const db = getDb();
  const list = db.users
    .filter((u) => u.role !== UserRole.PATIENT)
    .map((u) => ({
      ...sanitizeUser(u),
      departmentName: db.departments.find((d) => d._id === u.departmentId)?.name || '-',
    }));
  res.json({ staff: list });
});

router.patch(
  '/admin/staff/:id/approval',
  requireAuth,
  requireRole(UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u._id === req.params.id);
    if (!user || user.role === UserRole.PATIENT) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }
    const status = safeString(req.body?.approvalStatus, 24) as ApprovalStatus;
    if (!Object.values(ApprovalStatus).includes(status)) {
      res.status(400).json({ error: 'Invalid approval status.' });
      return;
    }
    user.approvalStatus = status;
    user.updatedAt = new Date().toISOString();

    if (status === ApprovalStatus.APPROVED && user.role === UserRole.DOCTOR) {
      const exists = db.doctors.some((d) => d.userId === user._id);
      if (!exists) {
        const defaultDeptId = user.departmentId || db.departments[0]?._id;
        db.doctors.push({
          _id: generateId('doc'),
          userId: user._id,
          doctorCode: `ARG-DOC-${db.meta.counters.doctor++}`,
          name: user.name,
          email: user.email,
          phone: user.phone,
          departmentId: defaultDeptId,
          specialization: 'Consultant Physician',
          qualification: 'MBBS, MD',
          availability: DoctorAvailability.AVAILABLE,
          roomNumber: 'OPD-108',
          maxDailyAppointments: 20,
          dutySchedule: [{ day: 'Mon - Fri', startTime: '09:00', endTime: '14:00', room: 'OPD-108' }],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `STAFF_${status.toUpperCase()}`,
      entityType: 'User',
      entityId: user._id,
      details: `${status} staff account ${user.name} (${user.role}).`,
    });
    persistDb();
    res.json({ staff: sanitizeUser(user) });
  }
);

router.patch(
  '/admin/staff/:id/role',
  requireAuth,
  requireRole(UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const user = db.users.find((u) => u._id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const newRole = safeString(req.body?.role, 24) as UserRole;
    if (!Object.values(UserRole).includes(newRole) || newRole === UserRole.PATIENT) {
      res.status(400).json({ error: 'Select a valid staff role.' });
      return;
    }
    if (user._id === req.user!.sub && newRole !== UserRole.ADMIN) {
      res.status(400).json({ error: 'You cannot revoke your own administrator role.' });
      return;
    }
    const prevRole = user.role;
    user.role = newRole;
    user.updatedAt = new Date().toISOString();
    addAuditLog({
      actorUserId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'STAFF_ROLE_CHANGED',
      entityType: 'User',
      entityId: user._id,
      details: `Changed ${user.name} role from ${prevRole} to ${newRole}.`,
    });
    persistDb();
    res.json({ staff: sanitizeUser(user) });
  }
);

router.get('/admin/audit-logs', requireAuth, requireRole(UserRole.ADMIN), (req, res) => {
  const db = getDb();
  const search = safeString(req.query.search, 120).toLowerCase();
  const roleFilter = safeString(req.query.role, 24);
  const logs = db.auditLogs.filter((l) => {
    if (roleFilter && l.actorRole !== roleFilter) return false;
    if (!search) return true;
    return (
      l.action.toLowerCase().includes(search) ||
      l.actorName.toLowerCase().includes(search) ||
      l.details.toLowerCase().includes(search)
    );
  });
  res.json({ logs: logs.slice(0, 200) });
});

router.get(
  '/admin/reports/:type',
  requireAuth,
  requireRole(UserRole.ADMIN, UserRole.PHARMACIST, UserRole.RECEPTIONIST),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const type = safeString(req.params.type, 32);
    let rows: string[] = [];
    let filename = `arogyam-${type}-${todayISO()}.csv`;

    if (type === 'patients') {
      rows.push(['Patient ID', 'Name', 'DOB', 'Age', 'Gender', 'Blood Group', 'Phone', 'KYC Status', 'Fictional KYC Ref'].map(csvCell).join(','));
      for (const p of db.patients) {
        rows.push([p.patientId, p.name, p.dob, calculateAge(p.dob), p.gender, p.bloodGroup, p.phone, p.kycStatus, p.kycIdMasked || ''].map(csvCell).join(','));
      }
    } else if (type === 'inventory') {
      rows.push(['Medicine', 'Generic Name', 'Category', 'Batch Number', 'Mfg Date', 'Expiry Date', 'Days Left', 'Qty', 'Min Stock', 'Status'].map(csvCell).join(','));
      for (const med of db.medicines) {
        const s = getMedicineStockSummary(db, med);
        for (const b of s.batches) {
          const d = daysUntil(b.expiryDate);
          const status = d < 0 ? 'EXPIRED_BLOCKED' : d <= 30 ? 'EXPIRING_30D' : d <= 60 ? 'EXPIRING_60D' : d <= 90 ? 'EXPIRING_90D' : 'OK';
          rows.push([med.name, med.genericName, med.category, b.batchNumber, b.manufacturingDate, b.expiryDate, d, b.quantity, med.minStock, status].map(csvCell).join(','));
        }
      }
    } else if (type === 'appointments') {
      rows.push(['Token', 'Date', 'Slot', 'Patient', 'Doctor', 'Department', 'Status', 'Priority'].map(csvCell).join(','));
      for (const apt of db.appointments) {
        const e = enrichAppointment(db, apt);
        rows.push([e.tokenNumber, e.appointmentDate, e.timeSlot, e.patientName, e.doctorName, e.departmentName, e.status, e.priority].map(csvCell).join(','));
      }
    } else if (type === 'audit') {
      if (req.user!.role !== UserRole.ADMIN) {
        res.status(403).json({ error: 'Only administrators may export audit logs.' });
        return;
      }
      rows.push(['Timestamp', 'Actor', 'Role', 'Action', 'Entity', 'Details'].map(csvCell).join(','));
      for (const l of db.auditLogs) {
        rows.push([l.createdAt, l.actorName, l.actorRole, l.action, l.entityType, l.details].map(csvCell).join(','));
      }
    } else {
      res.status(400).json({ error: 'Unknown report type.' });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(rows.join('\n'));
  }
);

export default router;
