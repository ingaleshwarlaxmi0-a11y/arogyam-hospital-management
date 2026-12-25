import mongoose, { Schema } from 'mongoose';

const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['patient', 'doctor', 'pharmacist', 'receptionist', 'admin'], required: true, index: true },
    approvalStatus: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'pending', index: true },
    phone: { type: String, required: true, trim: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    isActive: { type: Boolean, default: true },
    resetTokenHash: { type: String },
    resetTokenExpiresAt: { type: Date },
  },
  { timestamps: true }
);

const DepartmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    nameKn: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    floor: { type: String, default: 'Ground Floor' },
    headDoctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    dailyCapacityPerDoctor: { type: Number, default: 25, min: 1 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const PatientSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    patientId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    dob: { type: String, required: true },
    gender: { type: String, enum: ['male', 'female', 'other'], required: true },
    bloodGroup: { type: String, default: 'O+' },
    phone: { type: String, required: true, trim: true, index: true },
    email: { type: String, lowercase: true, trim: true },
    address: { type: String, required: true, trim: true },
    emergencyContactName: { type: String, required: true, trim: true },
    emergencyContactPhone: { type: String, required: true, trim: true },
    kycIdType: { type: String },
    kycIdMasked: { type: String, index: true },
    kycStatus: { type: String, enum: ['verified', 'pending', 'rejected', 'unverified'], default: 'unverified', index: true },
    kycNotes: { type: String },
    kycVerifiedBy: { type: String },
    kycVerifiedAt: { type: Date },
  },
  { timestamps: true }
);

const DutySlotSchema = new Schema(
  {
    day: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    room: { type: String, required: true },
  },
  { _id: false }
);

const DoctorSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    doctorCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    specialization: { type: String, required: true },
    qualification: { type: String, required: true },
    availability: { type: String, enum: ['available', 'busy', 'on_leave'], default: 'available', index: true },
    roomNumber: { type: String, required: true },
    maxDailyAppointments: { type: Number, default: 25, min: 1 },
    dutySchedule: { type: [DutySlotSchema], default: [] },
  },
  { timestamps: true }
);

const MedicineSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    genericName: { type: String, required: true, trim: true, index: true },
    category: { type: String, required: true, index: true },
    manufacturer: { type: String, required: true },
    dosageForm: { type: String, default: 'Tablet' },
    strength: { type: String, default: '' },
    minStock: { type: Number, required: true, min: 0 },
    unitPrice: { type: Number, default: 0, min: 0 },
    supplier: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const MedicineBatchSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true, index: true },
    batchNumber: { type: String, required: true, trim: true },
    manufacturingDate: { type: String, required: true },
    expiryDate: { type: String, required: true, index: true },
    quantity: { type: Number, required: true, min: 0 },
    initialQuantity: { type: Number, required: true, min: 0 },
    supplier: { type: String, required: true },
    receivedBy: { type: String, required: true },
  },
  { timestamps: true }
);
MedicineBatchSchema.index({ medicineId: 1, batchNumber: 1 }, { unique: true });

const InventoryTransactionSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true, index: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'MedicineBatch', required: true },
    batchNumber: { type: String, required: true },
    type: { type: String, enum: ['IN', 'OUT', 'EXPIRED_WRITEOFF'], required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    previousQuantity: { type: Number, required: true, min: 0 },
    newQuantity: { type: Number, required: true, min: 0 },
    referenceType: { type: String, enum: ['purchase', 'prescription', 'manual_issue', 'writeoff'], required: true },
    referenceId: { type: String },
    patientId: { type: String },
    notes: { type: String, default: '' },
    performedBy: { type: String, required: true },
    performedByName: { type: String, required: true },
  },
  { timestamps: true }
);

const AppointmentSchema = new Schema(
  {
    tokenNumber: { type: String, required: true, unique: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    appointmentDate: { type: String, required: true, index: true },
    timeSlot: { type: String, required: true },
    reason: { type: String, default: 'General consultation' },
    status: { type: String, enum: ['booked', 'checked_in', 'in_consultation', 'completed', 'cancelled'], default: 'booked', index: true },
    priority: { type: String, enum: ['normal', 'senior', 'urgent'], default: 'normal' },
    queueOrder: { type: Number, required: true },
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);
AppointmentSchema.index({ patientId: 1, doctorId: 1, appointmentDate: 1, status: 1 });

const PrescriptionItemSchema = new Schema(
  {
    medicineId: { type: Schema.Types.ObjectId, ref: 'Medicine', required: true },
    medicineName: { type: String, required: true },
    dosage: { type: String, required: true },
    frequency: { type: String, required: true },
    durationDays: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 1 },
    dispensedQuantity: { type: Number, default: 0, min: 0 },
    instructions: { type: String, default: '' },
  },
  { _id: false }
);

const PrescriptionSchema = new Schema(
  {
    prescriptionCode: { type: String, required: true, unique: true, index: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    diagnosis: { type: String, required: true },
    clinicalNotes: { type: String, default: '' },
    vitals: {
      bp: String,
      pulse: String,
      temp: String,
      weight: String,
    },
    items: { type: [PrescriptionItemSchema], default: [] },
    dispenseStatus: { type: String, enum: ['pending', 'partial', 'dispensed'], default: 'pending', index: true },
  },
  { timestamps: true }
);

const NotificationSchema = new Schema(
  {
    recipientRole: { type: String, enum: ['patient', 'doctor', 'pharmacist', 'receptionist', 'admin'], index: true },
    recipientUserId: { type: String, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    category: { type: String, required: true },
    severity: { type: String, enum: ['info', 'warning', 'critical', 'success'], default: 'info' },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

const AuditLogSchema = new Schema(
  {
    actorUserId: { type: String, index: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true, index: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String },
    details: { type: String, required: true },
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const DepartmentModel = mongoose.models.Department || mongoose.model('Department', DepartmentSchema);
export const PatientModel = mongoose.models.Patient || mongoose.model('Patient', PatientSchema);
export const DoctorModel = mongoose.models.Doctor || mongoose.model('Doctor', DoctorSchema);
export const MedicineModel = mongoose.models.Medicine || mongoose.model('Medicine', MedicineSchema);
export const MedicineBatchModel = mongoose.models.MedicineBatch || mongoose.model('MedicineBatch', MedicineBatchSchema);
export const InventoryTransactionModel = mongoose.models.InventoryTransaction || mongoose.model('InventoryTransaction', InventoryTransactionSchema);
export const AppointmentModel = mongoose.models.Appointment || mongoose.model('Appointment', AppointmentSchema);
export const PrescriptionModel = mongoose.models.Prescription || mongoose.model('Prescription', PrescriptionSchema);
export const NotificationModel = mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);
export const AuditLogModel = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
