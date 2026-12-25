export enum UserRole {
  PATIENT = 'patient',
  DOCTOR = 'doctor',
  PHARMACIST = 'pharmacist',
  RECEPTIONIST = 'receptionist',
  ADMIN = 'admin',
}

export enum ApprovalStatus {
  APPROVED = 'approved',
  PENDING = 'pending',
  REJECTED = 'rejected',
}

export enum KycStatus {
  VERIFIED = 'verified',
  PENDING = 'pending',
  REJECTED = 'rejected',
  UNVERIFIED = 'unverified',
}

export enum DoctorAvailability {
  AVAILABLE = 'available',
  BUSY = 'busy',
  ON_LEAVE = 'on_leave',
}

export enum AppointmentStatus {
  BOOKED = 'booked',
  CHECKED_IN = 'checked_in',
  IN_CONSULTATION = 'in_consultation',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export interface UserDoc {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  approvalStatus: ApprovalStatus;
  phone: string;
  departmentId?: string;
  isActive: boolean;
  resetTokenHash?: string;
  resetTokenExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentDoc {
  _id: string;
  name: string;
  nameKn: string;
  code: string;
  description: string;
  floor: string;
  headDoctorId?: string;
  dailyCapacityPerDoctor: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PatientDoc {
  _id: string;
  userId?: string;
  patientId: string; // e.g., ARG-PAT-1001
  name: string;
  dob: string; // YYYY-MM-DD
  gender: 'male' | 'female' | 'other';
  bloodGroup: string;
  phone: string;
  email?: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  kycIdType?: 'Fictional Voter ID' | 'Fictional Health Card' | 'Fictional Ration Card' | 'Demo ID Reference';
  kycIdMasked?: string; // Fictional reference only, e.g., DEMO-KA-8841
  kycStatus: KycStatus;
  kycNotes?: string;
  kycVerifiedBy?: string;
  kycVerifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DutySlot {
  day: string;
  startTime: string;
  endTime: string;
  room: string;
}

export interface DoctorDoc {
  _id: string;
  userId: string;
  doctorCode: string; // e.g., ARG-DOC-201
  name: string;
  email: string;
  phone: string;
  departmentId: string;
  specialization: string;
  qualification: string;
  availability: DoctorAvailability;
  roomNumber: string;
  maxDailyAppointments: number;
  dutySchedule: DutySlot[];
  createdAt: string;
  updatedAt: string;
}

export interface MedicineDoc {
  _id: string;
  name: string;
  genericName: string;
  category: string;
  manufacturer: string;
  dosageForm: string;
  strength: string;
  minStock: number;
  unitPrice: number;
  supplier: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MedicineBatchDoc {
  _id: string;
  medicineId: string;
  batchNumber: string;
  manufacturingDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  initialQuantity: number;
  supplier: string;
  receivedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryTransactionDoc {
  _id: string;
  medicineId: string;
  batchId: string;
  batchNumber: string;
  type: 'IN' | 'OUT' | 'EXPIRED_WRITEOFF';
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceType: 'purchase' | 'prescription' | 'manual_issue' | 'writeoff';
  referenceId?: string;
  patientId?: string;
  notes: string;
  performedBy: string;
  performedByName: string;
  createdAt: string;
}

export interface AppointmentDoc {
  _id: string;
  tokenNumber: string; // e.g., TKN-GEN-014
  patientId: string;
  doctorId: string;
  departmentId: string;
  appointmentDate: string; // YYYY-MM-DD
  timeSlot: string;
  reason: string;
  status: AppointmentStatus;
  priority: 'normal' | 'senior' | 'urgent';
  queueOrder: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionItem {
  medicineId: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  durationDays: number;
  quantity: number;
  dispensedQuantity: number;
  instructions: string;
}

export interface PrescriptionDoc {
  _id: string;
  prescriptionCode: string; // e.g., RX-2026-0101
  appointmentId: string;
  patientId: string;
  doctorId: string;
  departmentId: string;
  diagnosis: string;
  clinicalNotes: string;
  vitals: {
    bp?: string;
    pulse?: string;
    temp?: string;
    weight?: string;
  };
  items: PrescriptionItem[];
  dispenseStatus: 'pending' | 'partial' | 'dispensed';
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDoc {
  _id: string;
  recipientRole?: UserRole;
  recipientUserId?: string;
  title: string;
  message: string;
  category: 'appointment' | 'kyc' | 'inventory' | 'expiry' | 'doctor_status' | 'staff_approval' | 'prescription';
  severity: 'info' | 'warning' | 'critical' | 'success';
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogDoc {
  _id: string;
  actorUserId?: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface DatabaseState {
  users: UserDoc[];
  departments: DepartmentDoc[];
  patients: PatientDoc[];
  doctors: DoctorDoc[];
  medicines: MedicineDoc[];
  medicineBatches: MedicineBatchDoc[];
  inventoryTransactions: InventoryTransactionDoc[];
  appointments: AppointmentDoc[];
  prescriptions: PrescriptionDoc[];
  notifications: NotificationDoc[];
  auditLogs: AuditLogDoc[];
  meta: {
    seeded: boolean;
    counters: {
      patient: number;
      doctor: number;
      token: number;
      rx: number;
    };
    visitHistory: Array<{ date: string; patients: number; appointments: number; dispensed: number }>;
  };
}
