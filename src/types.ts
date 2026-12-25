export type UserRole = 'patient' | 'doctor' | 'pharmacist' | 'receptionist' | 'admin';

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  approvalStatus: 'approved' | 'pending' | 'rejected';
  phone: string;
  departmentId?: string;
  isActive: boolean;
  departmentName?: string;
  createdAt?: string;
}

export interface Department {
  _id: string;
  name: string;
  nameKn: string;
  code: string;
  description: string;
  floor: string;
  headDoctorId?: string;
  headDoctorName?: string;
  dailyCapacityPerDoctor: number;
  isActive: boolean;
  doctorCount?: number;
  availableDoctorCount?: number;
}

export interface Patient {
  _id: string;
  userId?: string;
  patientId: string;
  name: string;
  dob: string;
  age?: number;
  gender: 'male' | 'female' | 'other';
  bloodGroup: string;
  phone: string;
  email?: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  kycIdType?: string;
  kycIdMasked?: string;
  kycStatus: 'verified' | 'pending' | 'rejected' | 'unverified';
  kycNotes?: string;
  kycVerifiedBy?: string;
  kycVerifiedAt?: string;
  createdAt?: string;
}

export interface DutySlot {
  day: string;
  startTime: string;
  endTime: string;
  room: string;
}

export interface Doctor {
  _id: string;
  userId: string;
  doctorCode: string;
  name: string;
  email: string;
  phone: string;
  departmentId: string;
  departmentName?: string;
  departmentNameKn?: string;
  departmentCode?: string;
  specialization: string;
  qualification: string;
  availability: 'available' | 'busy' | 'on_leave';
  roomNumber: string;
  maxDailyAppointments: number;
  todaysBooked?: number;
  remainingSlots?: number;
  dutySchedule: DutySlot[];
}

export interface MedicineBatch {
  _id: string;
  medicineId: string;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  quantity: number;
  initialQuantity: number;
  supplier: string;
  receivedBy: string;
  daysToExpiry: number;
  isExpired: boolean;
}

export interface Medicine {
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
  usableStock: number;
  expiredStock: number;
  expiring30: number;
  expiring60: number;
  expiring90: number;
  isLowStock: boolean;
  earliestValidExpiry: string | null;
  batchCount: number;
  batches: MedicineBatch[];
}

export interface InventoryTransaction {
  _id: string;
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  type: 'IN' | 'OUT' | 'EXPIRED_WRITEOFF';
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceType: string;
  referenceId?: string;
  notes: string;
  performedByName: string;
  createdAt: string;
}

export interface Appointment {
  _id: string;
  tokenNumber: string;
  patientId: string;
  patientName: string;
  patientCode: string;
  patientPhone: string;
  patientKycStatus: string;
  doctorId: string;
  doctorName: string;
  doctorRoom: string;
  doctorAvailability: 'available' | 'busy' | 'on_leave';
  departmentId: string;
  departmentName: string;
  departmentNameKn: string;
  departmentCode: string;
  appointmentDate: string;
  timeSlot: string;
  reason: string;
  status: 'booked' | 'checked_in' | 'in_consultation' | 'completed' | 'cancelled';
  priority: 'normal' | 'senior' | 'urgent';
  queueOrder: number;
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

export interface Prescription {
  _id: string;
  prescriptionCode: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  patientCode: string;
  doctorId: string;
  doctorName: string;
  doctorQualification?: string;
  departmentName: string;
  diagnosis: string;
  clinicalNotes: string;
  vitals: { bp?: string; pulse?: string; temp?: string; weight?: string };
  items: PrescriptionItem[];
  dispenseStatus: 'pending' | 'partial' | 'dispensed';
  createdAt: string;
}

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  category: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  _id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface DashboardPayload {
  stats: {
    totalPatients: number;
    verifiedKycCount: number;
    pendingKycCount: number;
    totalDoctors: number;
    availableDoctors: number;
    busyDoctors: number;
    onLeaveDoctors: number;
    totalDepartments: number;
    todaysAppointments: number;
    completedToday: number;
    waitingQueueCount: number;
    pendingStaffApprovals: number;
    pendingPrescriptions: number;
    totalMedicines: number;
    lowStockMedicines: number;
    totalUsableUnits: number;
    expiredUnits: number;
    expiring30Units: number;
    expiring60Units: number;
    expiring90Units: number;
  };
  charts: {
    visitTrend: Array<{ date: string; patients: number; appointments: number; dispensed: number }>;
    departmentAppointments: Array<{ department: string; name: string; appointments: number; doctors: number }>;
    inventoryBreakdown: Array<{ name: string; value: number; color: string }>;
  };
  roleSpecific: {
    myUpcomingAppointments: number;
    myPrescriptions: number;
    myKycStatus: string | null;
    myAvailability: string | null;
  };
}
