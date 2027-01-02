import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'manager' | 'coordinator' | 'viewer' | 'pending';
export type UserStatus = 'active' | 'pending' | 'disabled';
export type EventStatus = '' | 'upcoming' | 'active' | 'completed';
export type AttendanceStatus = 'registered' | 'confirmed' | 'attended' | 'cancelled';
export type CommitmentStatus = 'pending' | 'partial' | 'completed';
export type PaymentMode = 'cash' | 'online' | 'upi' | 'bank_transfer' | 'cheque' | 'other';
export type DynamicFieldType = 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'email' | 'phone' | 'textarea';
export type ActivityEntityType = 'company' | 'contact' | 'event' | 'list' | 'commitment' | 'payment' | 'archive' | 'user';
export type ActivityAction = 'created' | 'updated' | 'deleted' | 'imported' | 'linked';
export type Language = 'en' | 'gu';

export type NavSection =
  | 'dashboard'
  | 'companies'
  | 'contacts'
  | 'events'
  | 'lists'
  | 'finance'
  | 'archive'
  | 'reports'
  | 'users';

export const BOOTSTRAP_ADMIN_EMAIL = 'princepatel12124@gmail.com';
export const ORG_ID = 'default';

export const FIELD_LIMITS = {
  NAME: 180,
  CONTACT_NAME: 160,
  CATEGORY: 100,
  REG_NO: 80,
  GST_NO: 40,
  ADDRESS: 360,
  CITY_STATE: 100,
  PINCODE: 20,
  PHONE: 40,
  EMAIL: 180,
  WEBSITE: 240,
  NOTES: 1500,
  DESCRIPTION: 2000,
  LIST_NAME: 160,
  LIST_DESC: 800,
  LIST_FIELDS_MAX: 25,
  WORKBOOK_NAME: 200,
  SHEET_NAME: 120,
  REF_NO: 100,
  SEARCH_TEXT: 2500,
  OWNERS_MAX: 20,
  REFERENCES_MAX: 20,
} as const;

export interface CompanyOwner {
  name: string;
  phone: string;
}

export interface CompanyReference {
  name: string;
  phone: string;
}

export type PermissionLevel = 'full' | 'manage' | 'view' | 'none';

export type PermissionKey =
  | 'users'
  | 'companies'
  | 'events'
  | 'finance'
  | 'lists'
  | 'archive'
  | 'reports'
  | 'export'
  | 'deletion';

export type RolePermissionsConfig = Record<
  'admin' | 'manager' | 'coordinator' | 'viewer',
  Record<PermissionKey, PermissionLevel>
>;

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsConfig = {
  admin: {
    users: 'full',
    companies: 'full',
    events: 'full',
    finance: 'full',
    lists: 'full',
    archive: 'full',
    reports: 'full',
    export: 'full',
    deletion: 'full',
  },
  manager: {
    users: 'none',
    companies: 'manage',
    events: 'manage',
    finance: 'manage',
    lists: 'manage',
    archive: 'manage',
    reports: 'full',
    export: 'full',
    deletion: 'none',
  },
  coordinator: {
    users: 'none',
    companies: 'view',
    events: 'manage',
    finance: 'view',
    lists: 'manage',
    archive: 'view',
    reports: 'full',
    export: 'full',
    deletion: 'none',
  },
  viewer: {
    users: 'none',
    companies: 'view',
    events: 'view',
    finance: 'view',
    lists: 'view',
    archive: 'view',
    reports: 'full',
    export: 'full',
    deletion: 'none',
  },
};

export interface UserProfile {
  uid: string;
  userId: string;
  password?: string;
  email?: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: UserStatus;
  customPermissions?: Partial<Record<PermissionKey, PermissionLevel>>;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Company {
  id: string;
  orgId: 'default';
  name: string;
  category: string;
  registrationNo?: string;
  gstNo?: string;
  address?: string;
  city: string;
  state: string;
  pincode?: string;
  phone?: string;
  email?: string;
  website?: string;
  notes?: string;
  owners?: CompanyOwner[];
  references?: CompanyReference[];
  referenceName?: string;
  referencePhone?: string;
  mapLink?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Contact {
  id: string;
  orgId: 'default';
  fullName: string;
  mobile: string;
  mobileNormalized: string;
  altPhone?: string;
  email?: string;
  emailNormalized: string;
  city?: string;
  state?: string;
  address?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CompanyContactLink {
  id: string;
  orgId: 'default';
  companyId: string;
  companyName: string;
  contactId: string;
  contactName: string;
  designation?: string;
  isPrimary: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface EventRecord {
  id: string;
  orgId: 'default';
  name: string;
  year?: string;
  startDate?: string;
  endDate?: string;
  location: string;
  description?: string;
  remark?: string;
  status?: EventStatus;
  registrationCount: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EventRegistration {
  id: string;
  orgId: 'default';
  eventId: string;
  contactId?: string;
  contactName: string;
  companyId?: string;
  companyName?: string;
  mobile?: string;
  roleTag?: string;
  attendanceStatus: AttendanceStatus;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DynamicFieldDef {
  id: string;
  label: string;
  type: DynamicFieldType;
  required: boolean;
  options?: string[];
}

export interface DynamicList {
  id: string;
  orgId: 'default';
  name: string;
  description?: string;
  eventId?: string;
  eventName?: string;
  fields: DynamicFieldDef[];
  entryCount: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DynamicListEntry {
  id: string;
  orgId: 'default';
  listId: string;
  values: Record<string, string | number | boolean>;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Commitment {
  id: string;
  orgId: 'default';
  title: string;
  category?: string;
  companyId?: string;
  companyName?: string;
  contactId?: string;
  contactName?: string;
  eventId?: string;
  eventName?: string;
  currency: 'INR';
  committedAmount: number;
  receivedAmount: number;
  balanceAmount: number;
  dueDate?: string;
  status: CommitmentStatus;
  notes?: string;
  receiverName?: string;
  lastPaymentMode?: string;
  paymentCount: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  orgId: 'default';
  commitmentId: string;
  amount: number;
  paymentDate: string;
  mode: PaymentMode;
  referenceNo?: string;
  receiverName?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface LegacyBatch {
  id: string;
  orgId: 'default';
  workbookName: string;
  sheetNames: string[];
  headers: string[];
  rowCount: number;
  notes?: string;
  importedBy: string;
  importedByName?: string;
  createdAt?: Timestamp;
}

export interface LegacyRow {
  id: string;
  orgId: 'default';
  batchId: string;
  workbookName: string;
  sheetName: string;
  rowNumber: number;
  cells: Record<string, string>;
  searchText: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ActivityLog {
  id: string;
  orgId: 'default';
  entityType: ActivityEntityType;
  action: ActivityAction;
  title: string;
  actorUid: string;
  actorName: string;
  createdAt?: Timestamp;
}
