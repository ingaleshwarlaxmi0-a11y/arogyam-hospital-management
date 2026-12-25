import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import path from 'path';
import {
  DatabaseState,
  MedicineBatchDoc,
  MedicineDoc,
  NotificationDoc,
  PatientDoc,
  UserRole,
} from './types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'arogyam-store.json');

export function generateId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(offsetDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function daysUntil(isoDate: string): number {
  const now = new Date();
  now.setUTCHours(0, 0, 0, 0);
  const target = new Date(`${isoDate}T00:00:00Z`);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function calculateAge(dob: string): number {
  const birth = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return 0;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age--;
  }
  return Math.max(0, age);
}

function createEmptyState(): DatabaseState {
  return {
    users: [],
    departments: [],
    patients: [],
    doctors: [],
    medicines: [],
    medicineBatches: [],
    inventoryTransactions: [],
    appointments: [],
    prescriptions: [],
    notifications: [],
    auditLogs: [],
    meta: {
      seeded: true,
      counters: {
        patient: 1001,
        doctor: 201,
        token: 101,
        rx: 101,
      },
      visitHistory: [],
    },
  };
}

let dbState: DatabaseState | null = null;
let mongoConnected = false;

export async function initDatabase(): Promise<void> {
  const mongoUri = process.env.MONGO_URI?.trim();
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 3000 });
      mongoConnected = true;
      console.log('Connected to MongoDB.');
    } catch {
      mongoConnected = false;
      console.warn('MongoDB unavailable; using local store.');
    }
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseState;
      // Purge any legacy demo seeded records automatically on startup
      const hasLegacyDemo = parsed.users?.some((u) => u.email.endsWith('@arogyam.demo'));
      if (!hasLegacyDemo && parsed?.meta) {
        dbState = parsed;
        return;
      }
    } catch {
      console.warn('Store reset to clean empty state.');
    }
  }

  dbState = createEmptyState();
  persistDb();
}

export function isMongoConnected(): boolean {
  return mongoConnected;
}

export function getDb(): DatabaseState {
  if (!dbState) {
    dbState = createEmptyState();
    persistDb();
  }
  return dbState;
}

export function persistDb(): void {
  if (!dbState) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dbState, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function addAuditLog(params: {
  actorUserId?: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
}): void {
  const db = getDb();
  db.auditLogs.unshift({
    _id: generateId('aud'),
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    details: params.details,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

export function addNotification(params: {
  recipientRole?: UserRole;
  recipientUserId?: string;
  title: string;
  message: string;
  category: NotificationDoc['category'];
  severity: NotificationDoc['severity'];
}): void {
  const db = getDb();
  db.notifications.unshift({
    _id: generateId('ntf'),
    recipientRole: params.recipientRole,
    recipientUserId: params.recipientUserId,
    title: params.title,
    message: params.message,
    category: params.category,
    severity: params.severity,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 200) {
    db.notifications = db.notifications.slice(0, 200);
  }
}

export function findDuplicatePatients(
  db: DatabaseState,
  candidate: { name?: string; phone?: string; dob?: string; kycIdMasked?: string },
  excludeId?: string
): Array<{ patient: PatientDoc; reasons: string[] }> {
  const normPhone = (candidate.phone || '').replace(/\D/g, '').slice(-10);
  const normName = (candidate.name || '').trim().toLowerCase();
  const normKyc = (candidate.kycIdMasked || '').trim().toLowerCase();
  const normDob = (candidate.dob || '').trim();

  const matches: Array<{ patient: PatientDoc; reasons: string[] }> = [];

  for (const p of db.patients) {
    if (excludeId && p._id === excludeId) continue;
    const reasons: string[] = [];
    const pPhone = p.phone.replace(/\D/g, '').slice(-10);

    if (normPhone && normPhone.length >= 7 && pPhone === normPhone) {
      reasons.push('Matching phone');
    }
    if (normKyc && p.kycIdMasked && p.kycIdMasked.trim().toLowerCase() === normKyc) {
      reasons.push('Matching KYC ID');
    }
    if (normName && normDob && p.name.trim().toLowerCase() === normName && p.dob === normDob) {
      reasons.push('Matching name & DOB');
    }
    if (reasons.length > 0) {
      matches.push({ patient: p, reasons });
    }
  }
  return matches;
}

export function getMedicineStockSummary(db: DatabaseState, med: MedicineDoc) {
  const batches = db.medicineBatches
    .filter((b) => b.medicineId === med._id)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  let usableStock = 0;
  let expiredStock = 0;
  let expiring30 = 0;
  let expiring60 = 0;
  let expiring90 = 0;
  let earliestValidExpiry: string | null = null;

  for (const b of batches) {
    const left = daysUntil(b.expiryDate);
    if (left < 0) {
      expiredStock += b.quantity;
    } else {
      usableStock += b.quantity;
      if (b.quantity > 0 && (!earliestValidExpiry || b.expiryDate < earliestValidExpiry)) {
        earliestValidExpiry = b.expiryDate;
      }
      if (b.quantity > 0) {
        if (left <= 30) expiring30 += b.quantity;
        else if (left <= 60) expiring60 += b.quantity;
        else if (left <= 90) expiring90 += b.quantity;
      }
    }
  }

  return {
    usableStock,
    expiredStock,
    expiring30,
    expiring60,
    expiring90,
    isLowStock: usableStock <= med.minStock,
    earliestValidExpiry,
    batchCount: batches.length,
    batches,
  };
}

export function allocateFefoBatches(
  db: DatabaseState,
  medicineId: string,
  requestedQuantity: number
): { ok: true; allocations: Array<{ batch: MedicineBatchDoc; take: number }> } | { ok: false; error: string; available: number } {
  const eligible = db.medicineBatches
    .filter((b) => b.medicineId === medicineId && b.quantity > 0 && daysUntil(b.expiryDate) >= 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const available = eligible.reduce((sum, b) => sum + b.quantity, 0);
  if (available < requestedQuantity) {
    return {
      ok: false,
      available,
      error: `Need ${requestedQuantity}, available ${available} (expired blocked).`,
    };
  }

  let remaining = requestedQuantity;
  const allocations: Array<{ batch: MedicineBatchDoc; take: number }> = [];
  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantity, remaining);
    allocations.push({ batch, take });
    remaining -= take;
  }

  return { ok: true, allocations };
}
