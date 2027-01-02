import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  type ActivityAction,
  type ActivityEntityType,
  type ActivityLog,
  type AttendanceStatus,
  type Commitment,
  type CommitmentStatus,
  type Company,
  type CompanyContactLink,
  type CompanyOwner,
  type CompanyReference,
  type Contact,
  DEFAULT_ROLE_PERMISSIONS,
  type DynamicFieldDef,
  type DynamicList,
  type DynamicListEntry,
  type EventRecord,
  type EventRegistration,
  type EventStatus,
  FIELD_LIMITS,
  type LegacyBatch,
  type LegacyRow,
  ORG_ID,
  type PaymentMode,
  type PaymentRecord,
  type PermissionKey,
  type PermissionLevel,
  type RolePermissionsConfig,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../types/models';
import {
  db,
  handleFirestoreError,
  isTransientFirestoreError,
  OperationType,
} from './firebase';
import { clampString, getCompanyReferences, normalizeEmail, normalizePhone, safeId } from './format';

const MAX_LIST = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTransientRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt < retries && isTransientFirestoreError(err)) {
        attempt += 1;
        await sleep(350 * attempt);
        continue;
      }
      throw err;
    }
  }
}

async function safeCollectionCount(colName: string): Promise<number> {
  const orgFilter = where('orgId', '==', ORG_ID);
  try {
    const snap = await withTransientRetry(
      () => getCountFromServer(query(collection(db, colName), orgFilter)),
      1
    );
    return snap.data().count;
  } catch (err) {
    if (!isTransientFirestoreError(err)) {
      throw err;
    }
    // Fallback to a bounded getDocs query when RunAggregationQuery hits a transient transport drop
    await sleep(250);
    const snap = await withTransientRetry(
      () => getDocs(query(collection(db, colName), orgFilter, limit(MAX_LIST))),
      1
    );
    return snap.size;
  }
}

export async function logActivity(params: {
  entityType: ActivityEntityType;
  action: ActivityAction;
  title: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const id = safeId('act');
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      orgId: ORG_ID,
      entityType: params.entityType,
      action: params.action,
      title: clampString(params.title, 200) || 'Record updated',
      actorUid: params.actorUid,
      actorName: clampString(params.actorName, 120) || 'User',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Do not interrupt primary workflow if activity log fails
    console.warn('Activity log skipped:', err);
  }
}

export async function fetchDashboardCounts(existing?: {
  events?: number;
  archiveBatches?: number;
}): Promise<{
  companies: number;
  contacts: number;
  events: number;
  lists: number;
  archiveBatches: number;
}> {
  try {
    const [companies, contacts, events, lists, archiveBatches] = await Promise.all([
      safeCollectionCount('companies'),
      safeCollectionCount('contacts'),
      existing?.events !== undefined ? Promise.resolve(existing.events) : safeCollectionCount('events'),
      safeCollectionCount('dynamicLists'),
      existing?.archiveBatches !== undefined
        ? Promise.resolve(existing.archiveBatches)
        : safeCollectionCount('legacyBatches'),
    ]);
    return {
      companies,
      contacts,
      events,
      lists,
      archiveBatches,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dashboard_counts');
  }
}

export async function fetchRecentActivity(maxItems = 12): Promise<ActivityLog[]> {
  try {
    const q = query(
      collection(db, 'activityLogs'),
      where('orgId', '==', ORG_ID),
      limit(100)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
      .slice(0, maxItems);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'activityLogs');
  }
}

// ---------- COMPANIES ----------
export async function listCompanies(): Promise<Company[]> {
  try {
    const q = query(
      collection(db, 'companies'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Company, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companies');
  }
}

export async function saveCompany(
  input: {
    id?: string;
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
  },
  actor: UserProfile
): Promise<string> {
  const isNew = !input.id;
  const id = input.id ?? safeId('cmp');
  const cleanOwners: CompanyOwner[] = (input.owners ?? [])
    .map((o) => ({
      name: clampString(o.name, FIELD_LIMITS.CONTACT_NAME),
      phone: clampString(o.phone, FIELD_LIMITS.PHONE),
    }))
    .filter((o) => o.name || o.phone)
    .slice(0, FIELD_LIMITS.OWNERS_MAX);

  const cleanReferences: CompanyReference[] = (input.references ?? [])
    .map((r) => ({
      name: clampString(r.name, FIELD_LIMITS.CONTACT_NAME),
      phone: clampString(r.phone, FIELD_LIMITS.PHONE),
    }))
    .filter((r) => r.name || r.phone)
    .slice(0, FIELD_LIMITS.REFERENCES_MAX);

  const firstRef = cleanReferences[0];
  const fallbackRefName = firstRef ? firstRef.name : clampString(input.referenceName, FIELD_LIMITS.CONTACT_NAME);
  const fallbackRefPhone = firstRef ? firstRef.phone : clampString(input.referencePhone, FIELD_LIMITS.PHONE);

  const payloadBase = {
    name: clampString(input.name, FIELD_LIMITS.NAME),
    category: clampString(input.category, FIELD_LIMITS.CATEGORY),
    registrationNo: clampString(input.registrationNo, FIELD_LIMITS.REG_NO),
    gstNo: clampString(input.gstNo, FIELD_LIMITS.GST_NO),
    address: clampString(input.address, FIELD_LIMITS.ADDRESS),
    city: clampString(input.city, FIELD_LIMITS.CITY_STATE),
    state: clampString(input.state, FIELD_LIMITS.CITY_STATE),
    pincode: clampString(input.pincode, FIELD_LIMITS.PINCODE),
    phone: clampString(input.phone, FIELD_LIMITS.PHONE),
    email: clampString(input.email, FIELD_LIMITS.EMAIL),
    website: clampString(input.website, FIELD_LIMITS.WEBSITE),
    notes: clampString(input.notes, FIELD_LIMITS.NOTES),
    owners: cleanOwners,
    references: cleanReferences,
    referenceName: fallbackRefName,
    referencePhone: fallbackRefPhone,
    mapLink: clampString(input.mapLink, 600),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'companies', id), {
        orgId: ORG_ID,
        ...payloadBase,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'companies', id), payloadBase);
    }
    void logActivity({
      entityType: 'company',
      action: isNew ? 'created' : 'updated',
      title: payloadBase.name,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    // Automatically add/link owners & references into Contacts & Company-Contact links
    await syncCompanyPeopleToContacts(
      {
        id,
        name: payloadBase.name,
        city: payloadBase.city,
        state: payloadBase.state,
        owners: cleanOwners,
        references: cleanReferences,
        referenceName: fallbackRefName,
        referencePhone: fallbackRefPhone,
      },
      actor
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `companies/${id}`);
  }
}

async function syncCompanyPeopleToContacts(
  company: {
    id: string;
    name: string;
    city?: string;
    state?: string;
    owners?: CompanyOwner[];
    references?: CompanyReference[];
    referenceName?: string;
    referencePhone?: string;
  },
  actor: UserProfile,
  preloadedContacts?: Contact[],
  preloadedLinks?: CompanyContactLink[]
): Promise<boolean> {
  const owners = (company.owners ?? []).filter((o) => o.name.trim());
  const refs = getCompanyReferences(company).filter((r) => r.name.trim());
  if (owners.length === 0 && refs.length === 0) return false;

  // Merge duplicate people who appear in both Owners & References for the same company
  type PersonEntry = {
    name: string;
    phone: string;
    roles: Set<'Owner' | 'Reference'>;
    isPrimary: boolean;
  };
  const mergedPeople: PersonEntry[] = [];
  const addPerson = (nameRaw: string, phoneRaw: string, role: 'Owner' | 'Reference', isPrimary: boolean) => {
    const cleanName = clampString(nameRaw, FIELD_LIMITS.CONTACT_NAME);
    if (!cleanName) return;
    const cleanPhone = clampString(phoneRaw, FIELD_LIMITS.PHONE);
    const phoneNorm = normalizePhone(cleanPhone);
    const nameKey = cleanName.toLowerCase();
    const existing = mergedPeople.find(
      (p) => (phoneNorm.length >= 6 && normalizePhone(p.phone) === phoneNorm) || p.name.toLowerCase() === nameKey
    );
    if (existing) {
      existing.roles.add(role);
      if (!existing.phone && cleanPhone) existing.phone = cleanPhone;
      if (isPrimary) existing.isPrimary = true;
    } else {
      mergedPeople.push({
        name: cleanName,
        phone: cleanPhone,
        roles: new Set([role]),
        isPrimary,
      });
    }
  };

  owners.forEach((o, idx) => addPerson(o.name, o.phone || '', 'Owner', idx === 0));
  refs.forEach((r) => addPerson(r.name, r.phone || '', 'Reference', false));
  if (mergedPeople.length === 0) return false;

  const contacts = preloadedContacts ?? (await listContacts());
  const links = preloadedLinks ?? (await listCompanyContactLinks());
  let changed = false;

  for (const person of mergedPeople) {
    const phoneNorm = normalizePhone(person.phone);
    const nameKey = person.name.toLowerCase();
    const roleLabel =
      person.roles.has('Owner') && person.roles.has('Reference')
        ? 'Owner & Reference'
        : person.roles.has('Owner')
        ? 'Owner'
        : 'Reference';

    let matchedContact = contacts.find((ct) => {
      if (phoneNorm.length >= 6 && ct.mobileNormalized === phoneNorm) return true;
      return ct.fullName.trim().toLowerCase() === nameKey;
    });

    if (!matchedContact) {
      const contactId = safeId('cnt');
      const newContactPayload = {
        orgId: ORG_ID as 'default',
        fullName: person.name,
        mobile: person.phone,
        mobileNormalized: phoneNorm,
        altPhone: '',
        email: '',
        emailNormalized: '',
        city: clampString(company.city, FIELD_LIMITS.CITY_STATE),
        state: clampString(company.state, FIELD_LIMITS.CITY_STATE),
        address: '',
        notes: `${roleLabel} — ${company.name}`,
        createdBy: actor.uid,
      };
      await setDoc(doc(db, 'contacts', contactId), {
        ...newContactPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      matchedContact = { id: contactId, ...newContactPayload };
      contacts.push(matchedContact);
      changed = true;
    } else if (!matchedContact.mobile && person.phone) {
      await updateDoc(doc(db, 'contacts', matchedContact.id), {
        mobile: person.phone,
        mobileNormalized: phoneNorm,
        updatedAt: serverTimestamp(),
      });
      matchedContact.mobile = person.phone;
      matchedContact.mobileNormalized = phoneNorm;
      changed = true;
    }

    const linkId = `${company.id}__${matchedContact.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    const existingLink = links.find(
      (l) => l.id === linkId || (l.companyId === company.id && l.contactId === matchedContact!.id)
    );
    if (!existingLink) {
      const linkPayload = {
        orgId: ORG_ID as 'default',
        companyId: company.id,
        companyName: clampString(company.name, FIELD_LIMITS.NAME),
        contactId: matchedContact.id,
        contactName: clampString(matchedContact.fullName, FIELD_LIMITS.CONTACT_NAME),
        designation: roleLabel,
        isPrimary: person.isPrimary,
        createdBy: actor.uid,
      };
      await setDoc(doc(db, 'companyContacts', linkId), {
        ...linkPayload,
        createdAt: serverTimestamp(),
      });
      links.push({ id: linkId, ...linkPayload });
      changed = true;
    } else if (
      !existingLink.designation ||
      ((existingLink.designation === 'Owner' || existingLink.designation === 'Reference') &&
        existingLink.designation !== roleLabel &&
        roleLabel === 'Owner & Reference')
    ) {
      await updateDoc(doc(db, 'companyContacts', existingLink.id), {
        designation: roleLabel,
      });
      existingLink.designation = roleLabel;
      changed = true;
    }
  }

  return changed;
}

export async function syncMissingCompaniesToContacts(
  companies: Company[],
  contacts: Contact[],
  links: CompanyContactLink[],
  actor: UserProfile
): Promise<boolean> {
  const workingContacts = contacts.map((c) => ({ ...c }));
  const workingLinks = links.map((l) => ({ ...l }));
  let anyChanged = false;

  for (const c of companies) {
    const owners = (c.owners ?? []).filter((o) => o.name.trim());
    const refs = getCompanyReferences(c).filter((r) => r.name.trim());
    if (owners.length === 0 && refs.length === 0) continue;

    // Quick in-memory check before doing any write
    const companyLinks = workingLinks.filter((l) => l.companyId === c.id);
    const people = [...owners, ...refs];
    const hasMissing = people.some((p) => {
      const phoneNorm = normalizePhone(p.phone || '');
      const nameKey = p.name.trim().toLowerCase();
      const ct = workingContacts.find(
        (x) => (phoneNorm.length >= 6 && x.mobileNormalized === phoneNorm) || x.fullName.trim().toLowerCase() === nameKey
      );
      if (!ct) return true;
      return !companyLinks.some((l) => l.contactId === ct.id);
    });

    if (hasMissing) {
      const res = await syncCompanyPeopleToContacts(c, actor, workingContacts, workingLinks);
      if (res) anyChanged = true;
    }
  }

  return anyChanged;
}

export async function deleteCompany(id: string, name: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'companies', id));
    void logActivity({
      entityType: 'company',
      action: 'deleted',
      title: name,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `companies/${id}`);
  }
}

// ---------- CONTACTS ----------
export async function listContacts(): Promise<Contact[]> {
  try {
    const q = query(
      collection(db, 'contacts'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Contact, 'id'>) }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'contacts');
  }
}

export async function saveContact(
  input: {
    id?: string;
    fullName: string;
    mobile: string;
    altPhone?: string;
    email?: string;
    city?: string;
    state?: string;
    address?: string;
    notes?: string;
  },
  actor: UserProfile
): Promise<string> {
  const isNew = !input.id;
  const id = input.id ?? safeId('cnt');
  const mobile = clampString(input.mobile, FIELD_LIMITS.PHONE);
  const email = clampString(input.email, FIELD_LIMITS.EMAIL);
  const payloadBase = {
    fullName: clampString(input.fullName, FIELD_LIMITS.CONTACT_NAME),
    mobile,
    mobileNormalized: normalizePhone(mobile),
    altPhone: clampString(input.altPhone, FIELD_LIMITS.PHONE),
    email,
    emailNormalized: normalizeEmail(email),
    city: clampString(input.city, FIELD_LIMITS.CITY_STATE),
    state: clampString(input.state, FIELD_LIMITS.CITY_STATE),
    address: clampString(input.address, FIELD_LIMITS.ADDRESS),
    notes: clampString(input.notes, FIELD_LIMITS.NOTES),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'contacts', id), {
        orgId: ORG_ID,
        ...payloadBase,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'contacts', id), payloadBase);
    }
    void logActivity({
      entityType: 'contact',
      action: isNew ? 'created' : 'updated',
      title: payloadBase.fullName,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `contacts/${id}`);
  }
}

export async function deleteContact(id: string, fullName: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contacts', id));
    void logActivity({
      entityType: 'contact',
      action: 'deleted',
      title: fullName,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `contacts/${id}`);
  }
}

// ---------- COMPANY-CONTACT LINKS (M:N) ----------
export async function listCompanyContactLinks(): Promise<CompanyContactLink[]> {
  try {
    const q = query(
      collection(db, 'companyContacts'),
      where('orgId', '==', ORG_ID),
      limit(500)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CompanyContactLink, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companyContacts');
  }
}

export async function createCompanyContactLink(
  input: {
    companyId: string;
    companyName: string;
    contactId: string;
    contactName: string;
    designation?: string;
    isPrimary: boolean;
  },
  actor: UserProfile
): Promise<string> {
  const deterministicId = `${input.companyId}__${input.contactId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  try {
    await setDoc(doc(db, 'companyContacts', deterministicId), {
      orgId: ORG_ID,
      companyId: input.companyId,
      companyName: clampString(input.companyName, FIELD_LIMITS.NAME),
      contactId: input.contactId,
      contactName: clampString(input.contactName, FIELD_LIMITS.CONTACT_NAME),
      designation: clampString(input.designation, 120),
      isPrimary: input.isPrimary,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
    void logActivity({
      entityType: 'contact',
      action: 'linked',
      title: `${input.contactName} ↔ ${input.companyName}`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return deterministicId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `companyContacts/${deterministicId}`);
  }
}

export async function deleteCompanyContactLink(linkId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'companyContacts', linkId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `companyContacts/${linkId}`);
  }
}

// ---------- EVENTS & REGISTRATIONS ----------
export async function listEvents(): Promise<EventRecord[]> {
  try {
    const q = query(
      collection(db, 'events'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<EventRecord, 'id'>) }))
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'events');
  }
}

export async function saveEvent(
  input: {
    id?: string;
    name: string;
    year?: string;
    startDate?: string;
    endDate?: string;
    location: string;
    description?: string;
    remark?: string;
    status?: EventStatus;
  },
  actor: UserProfile
): Promise<string> {
  const isNew = !input.id;
  const id = input.id ?? safeId('evt');
  const inferredYear =
    clampString(input.year, 10) || (input.startDate ? input.startDate.slice(0, 4) : String(new Date().getFullYear()));
  const payloadBase = {
    name: clampString(input.name, FIELD_LIMITS.NAME),
    year: inferredYear,
    startDate: clampString(input.startDate, 20),
    endDate: clampString(input.endDate, 20),
    location: clampString(input.location, 200),
    description: clampString(input.description, FIELD_LIMITS.DESCRIPTION),
    remark: clampString(input.remark, FIELD_LIMITS.NOTES),
    status: input.status ?? '',
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'events', id), {
        orgId: ORG_ID,
        ...payloadBase,
        registrationCount: 0,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'events', id), payloadBase);
    }
    void logActivity({
      entityType: 'event',
      action: isNew ? 'created' : 'updated',
      title: payloadBase.name,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `events/${id}`);
  }
}

export async function deleteEvent(id: string, name: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'events', id));
    void logActivity({
      entityType: 'event',
      action: 'deleted',
      title: name,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `events/${id}`);
  }
}

export async function listEventRegistrations(eventId: string): Promise<EventRegistration[]> {
  try {
    const q = query(
      collection(db, 'events', eventId, 'registrations'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<EventRegistration, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `events/${eventId}/registrations`);
  }
}

export async function listAllEventRegistrations(events: EventRecord[]): Promise<EventRegistration[]> {
  if (events.length === 0) return [];
  const lists = await Promise.all(events.map((ev) => listEventRegistrations(ev.id)));
  return lists.flat();
}

export async function saveEventRegistration(
  eventId: string,
  input: {
    id?: string;
    contactId?: string;
    contactName: string;
    companyId?: string;
    companyName?: string;
    mobile?: string;
    roleTag?: string;
    attendanceStatus: AttendanceStatus;
    notes?: string;
  },
  actor: UserProfile
): Promise<string> {
  const isNew = !input.id;
  const id = input.id ?? safeId('reg');
  const payloadBase = {
    contactId: clampString(input.contactId, 128),
    contactName: clampString(input.contactName, FIELD_LIMITS.CONTACT_NAME),
    companyId: clampString(input.companyId, 128),
    companyName: clampString(input.companyName, FIELD_LIMITS.NAME),
    mobile: clampString(input.mobile, FIELD_LIMITS.PHONE),
    roleTag: clampString(input.roleTag, 80),
    attendanceStatus: input.attendanceStatus,
    notes: clampString(input.notes, 1000),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'events', eventId, 'registrations', id), {
        orgId: ORG_ID,
        eventId,
        ...payloadBase,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'events', eventId), {
        registrationCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'events', eventId, 'registrations', id), payloadBase);
    }
    return id;
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `events/${eventId}/registrations/${id}`
    );
  }
}

export async function deleteEventRegistration(eventId: string, regId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const evtRef = doc(db, 'events', eventId);
      const evtSnap = await tx.get(evtRef);
      tx.delete(doc(db, 'events', eventId, 'registrations', regId));
      if (evtSnap.exists()) {
        const curr = Number(evtSnap.data().registrationCount || 0);
        tx.update(evtRef, {
          registrationCount: Math.max(0, curr - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `events/${eventId}/registrations/${regId}`);
  }
}

// ---------- DYNAMIC LISTS & ENTRIES ----------
export async function listDynamicLists(): Promise<DynamicList[]> {
  try {
    const q = query(
      collection(db, 'dynamicLists'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DynamicList, 'id'>) }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dynamicLists');
  }
}

export async function saveDynamicList(
  input: {
    id?: string;
    name: string;
    description?: string;
    eventId?: string;
    eventName?: string;
    fields: DynamicFieldDef[];
  },
  actor: UserProfile
): Promise<string> {
  const isNew = !input.id;
  const id = input.id ?? safeId('lst');
  const cleanFields = input.fields.slice(0, FIELD_LIMITS.LIST_FIELDS_MAX).map((f) => ({
    id: f.id.replace(/[^a-zA-Z0-9_-]/g, '') || safeId('fld'),
    label: clampString(f.label, 80),
    type: f.type,
    required: Boolean(f.required),
    options: (f.options ?? []).map((o) => clampString(o, 60)).filter(Boolean).slice(0, 30),
  }));
  const payloadBase = {
    name: clampString(input.name, FIELD_LIMITS.LIST_NAME),
    description: clampString(input.description, FIELD_LIMITS.LIST_DESC),
    eventId: clampString(input.eventId, 128),
    eventName: clampString(input.eventName, FIELD_LIMITS.NAME),
    fields: cleanFields,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'dynamicLists', id), {
        orgId: ORG_ID,
        ...payloadBase,
        entryCount: 0,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'dynamicLists', id), payloadBase);
    }
    void logActivity({
      entityType: 'list',
      action: isNew ? 'created' : 'updated',
      title: payloadBase.name,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `dynamicLists/${id}`);
  }
}

export async function deleteDynamicList(id: string, name: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'dynamicLists', id));
    void logActivity({
      entityType: 'list',
      action: 'deleted',
      title: name,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dynamicLists/${id}`);
  }
}

export async function listDynamicEntries(listId: string): Promise<DynamicListEntry[]> {
  try {
    const q = query(
      collection(db, 'dynamicLists', listId, 'entries'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DynamicListEntry, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `dynamicLists/${listId}/entries`);
  }
}

export async function saveDynamicEntry(
  listId: string,
  values: Record<string, string | number | boolean>,
  actor: UserProfile,
  entryId?: string
): Promise<string> {
  const isNew = !entryId;
  const id = entryId ?? safeId('ent');
  try {
    if (isNew) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'dynamicLists', listId, 'entries', id), {
        orgId: ORG_ID,
        listId,
        values,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'dynamicLists', listId), {
        entryCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'dynamicLists', listId, 'entries', id), {
        values,
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `dynamicLists/${listId}/entries/${id}`
    );
  }
}

export async function deleteDynamicEntry(listId: string, entryId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const listRef = doc(db, 'dynamicLists', listId);
      const listSnap = await tx.get(listRef);
      tx.delete(doc(db, 'dynamicLists', listId, 'entries', entryId));
      if (listSnap.exists()) {
        const curr = Number(listSnap.data().entryCount || 0);
        tx.update(listRef, {
          entryCount: Math.max(0, curr - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dynamicLists/${listId}/entries/${entryId}`);
  }
}

// ---------- COMMITMENTS & PAYMENTS ----------
function computeStatus(committed: number, received: number): CommitmentStatus {
  if (received <= 0) return 'pending';
  if (received + 0.005 >= committed) return 'completed';
  return 'partial';
}

export async function listCommitments(): Promise<Commitment[]> {
  try {
    const q = query(
      collection(db, 'commitments'),
      where('orgId', '==', ORG_ID),
      limit(MAX_LIST)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Commitment, 'id'>) }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'commitments');
  }
}

export async function saveCommitment(
  input: {
    id?: string;
    title: string;
    category?: string;
    companyId?: string;
    companyName?: string;
    contactId?: string;
    contactName?: string;
    eventId?: string;
    eventName?: string;
    committedAmount: number;
    dueDate?: string;
    notes?: string;
    receiverName?: string;
    initialDeposit?: number;
    initialPaymentMode?: PaymentMode;
    initialReferenceNo?: string;
    initialPaymentDate?: string;
  },
  actor: UserProfile
): Promise<string> {
  const isNew = !input.id;
  const id = input.id ?? safeId('cmt');
  const committed = Math.max(0, Number(input.committedAmount) || 0);
  const deposit = Math.max(0, Math.min(committed, Number(input.initialDeposit) || 0));
  const cleanTitle =
    clampString(input.title, FIELD_LIMITS.NAME) ||
    (input.eventName ? `${clampString(input.eventName, 80)} Seva` : '') ||
    (input.companyName ? `${clampString(input.companyName, 80)} Seva` : '') ||
    'General Seva';

  try {
    if (isNew) {
      await setDoc(doc(db, 'commitments', id), {
        orgId: ORG_ID,
        title: cleanTitle,
        category: clampString(input.category, FIELD_LIMITS.CATEGORY),
        companyId: clampString(input.companyId, 128),
        companyName: clampString(input.companyName, FIELD_LIMITS.NAME),
        contactId: clampString(input.contactId, 128),
        contactName: clampString(input.contactName, FIELD_LIMITS.CONTACT_NAME),
        eventId: clampString(input.eventId, 128),
        eventName: clampString(input.eventName, FIELD_LIMITS.NAME),
        currency: 'INR',
        committedAmount: committed,
        receivedAmount: 0,
        balanceAmount: committed,
        dueDate: clampString(input.dueDate, 20),
        status: 'pending',
        notes: clampString(input.notes, 1200),
        receiverName: clampString(input.receiverName, FIELD_LIMITS.CONTACT_NAME),
        lastPaymentMode: deposit > 0 ? clampString(input.initialPaymentMode || 'cash', 30) : '',
        paymentCount: 0,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (deposit > 0) {
        await recordPayment(
          id,
          {
            amount: deposit,
            paymentDate: input.initialPaymentDate || new Date().toISOString().slice(0, 10),
            mode: input.initialPaymentMode || 'cash',
            referenceNo: input.initialReferenceNo || '',
            receiverName: input.receiverName || '',
            notes: 'Initial deposit',
          },
          actor
        );
      }
    } else {
      const ref = doc(db, 'commitments', id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Commitment not found');
        const received = Number(snap.data().receivedAmount || 0);
        const safeCommitted = Math.max(committed, received);
        const balance = Math.max(0, Math.round((safeCommitted - received) * 100) / 100);
        tx.update(ref, {
          title: cleanTitle,
          category: clampString(input.category, FIELD_LIMITS.CATEGORY),
          companyId: clampString(input.companyId, 128),
          companyName: clampString(input.companyName, FIELD_LIMITS.NAME),
          contactId: clampString(input.contactId, 128),
          contactName: clampString(input.contactName, FIELD_LIMITS.CONTACT_NAME),
          eventId: clampString(input.eventId, 128),
          eventName: clampString(input.eventName, FIELD_LIMITS.NAME),
          committedAmount: safeCommitted,
          balanceAmount: balance,
          dueDate: clampString(input.dueDate, 20),
          status: computeStatus(safeCommitted, received),
          notes: clampString(input.notes, 1200),
          receiverName: clampString(input.receiverName, FIELD_LIMITS.CONTACT_NAME),
          updatedAt: serverTimestamp(),
        });
      });
    }
    void logActivity({
      entityType: 'commitment',
      action: isNew ? 'created' : 'updated',
      title: input.title,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `commitments/${id}`);
  }
}

export async function deleteCommitment(id: string, title: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'commitments', id));
    void logActivity({
      entityType: 'commitment',
      action: 'deleted',
      title,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `commitments/${id}`);
  }
}

export async function listPayments(commitmentId: string): Promise<PaymentRecord[]> {
  try {
    const q = query(
      collection(db, 'commitments', commitmentId, 'payments'),
      where('orgId', '==', ORG_ID),
      limit(100)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `commitments/${commitmentId}/payments`);
  }
}

export async function recordPayment(
  commitmentId: string,
  input: {
    amount: number;
    paymentDate: string;
    mode: PaymentMode;
    referenceNo?: string;
    receiverName?: string;
    notes?: string;
  },
  actor: UserProfile
): Promise<string> {
  const payId = safeId('pay');
  const amt = Math.round(Math.max(0, Number(input.amount) || 0) * 100) / 100;
  if (amt <= 0) throw new Error('Payment amount must be greater than zero.');

  try {
    await runTransaction(db, async (tx) => {
      const cRef = doc(db, 'commitments', commitmentId);
      const cSnap = await tx.get(cRef);
      if (!cSnap.exists()) throw new Error('Commitment not found');
      const data = cSnap.data();
      const committed = Number(data.committedAmount || 0);
      const oldReceived = Number(data.receivedAmount || 0);
      const nextReceived = Math.round((oldReceived + amt) * 100) / 100;
      const nextBalance = Math.max(0, Math.round((committed - nextReceived) * 100) / 100);
      if (nextReceived > committed + 0.01) {
        throw new Error('Payment exceeds remaining balance.');
      }

      const cleanReceiver = clampString(input.receiverName, FIELD_LIMITS.CONTACT_NAME);

      tx.set(doc(db, 'commitments', commitmentId, 'payments', payId), {
        orgId: ORG_ID,
        commitmentId,
        amount: amt,
        paymentDate: clampString(input.paymentDate, 20),
        mode: input.mode,
        referenceNo: clampString(input.referenceNo, FIELD_LIMITS.REF_NO),
        receiverName: cleanReceiver,
        notes: clampString(input.notes, 800),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      tx.update(cRef, {
        receivedAmount: nextReceived,
        balanceAmount: nextBalance,
        status: computeStatus(committed, nextReceived),
        paymentCount: Number(data.paymentCount || 0) + 1,
        receiverName: cleanReceiver || String(data.receiverName || ''),
        lastPaymentMode: clampString(input.mode, 30),
        updatedAt: serverTimestamp(),
      });
    });

    void logActivity({
      entityType: 'payment',
      action: 'created',
      title: `₹${amt.toLocaleString('en-IN')} (${input.mode.toUpperCase()})`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return payId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `commitments/${commitmentId}/payments/${payId}`);
  }
}

export async function deletePayment(
  commitmentId: string,
  paymentId: string,
  amount: number
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const cRef = doc(db, 'commitments', commitmentId);
      const cSnap = await tx.get(cRef);
      tx.delete(doc(db, 'commitments', commitmentId, 'payments', paymentId));
      if (cSnap.exists()) {
        const data = cSnap.data();
        const committed = Number(data.committedAmount || 0);
        const oldReceived = Number(data.receivedAmount || 0);
        const nextReceived = Math.max(0, Math.round((oldReceived - amount) * 100) / 100);
        const nextBalance = Math.max(0, Math.round((committed - nextReceived) * 100) / 100);
        tx.update(cRef, {
          receivedAmount: nextReceived,
          balanceAmount: nextBalance,
          status: computeStatus(committed, nextReceived),
          paymentCount: Math.max(0, Number(data.paymentCount || 0) - 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `commitments/${commitmentId}/payments/${paymentId}`);
  }
}

// ---------- LEGACY DATA ARCHIVE ----------
export async function listLegacyBatches(): Promise<LegacyBatch[]> {
  try {
    const q = query(
      collection(db, 'legacyBatches'),
      where('orgId', '==', ORG_ID),
      limit(100)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LegacyBatch, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'legacyBatches');
  }
}

export async function listLegacyRows(batchId: string): Promise<LegacyRow[]> {
  try {
    const q = query(
      collection(db, 'legacyBatches', batchId, 'rows'),
      where('orgId', '==', ORG_ID),
      limit(400)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LegacyRow, 'id'>) }))
      .sort((a, b) => Number(a.rowNumber || 0) - Number(b.rowNumber || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `legacyBatches/${batchId}/rows`);
  }
}

export async function importLegacyBatch(
  input: {
    workbookName: string;
    sheetNames: string[];
    headers: string[];
    notes?: string;
    rows: { sheetName: string; rowNumber: number; cells: Record<string, string> }[];
  },
  actor: UserProfile,
  onProgress?: (done: number, total: number) => void
): Promise<string> {
  const batchId = safeId('bat');
  const cleanHeaders = input.headers.slice(0, 40).map((h) => clampString(h, 80) || 'Column');
  const cleanSheets = input.sheetNames.slice(0, 25).map((s) => clampString(s, FIELD_LIMITS.SHEET_NAME) || 'Sheet1');
  const maxRows = input.rows.slice(0, 400);

  try {
    await setDoc(doc(db, 'legacyBatches', batchId), {
      orgId: ORG_ID,
      workbookName: clampString(input.workbookName, FIELD_LIMITS.WORKBOOK_NAME),
      sheetNames: cleanSheets,
      headers: cleanHeaders,
      rowCount: maxRows.length,
      notes: clampString(input.notes, 800),
      importedBy: actor.uid,
      importedByName: clampString(actor.displayName, 120),
      createdAt: serverTimestamp(),
    });

    const CHUNK = 40;
    for (let i = 0; i < maxRows.length; i += CHUNK) {
      const slice = maxRows.slice(i, i + CHUNK);
      const wb = writeBatch(db);
      for (const r of slice) {
        const cleanCells: Record<string, string> = {};
        for (const h of cleanHeaders) {
          if (r.cells[h] !== undefined && r.cells[h] !== '') {
            cleanCells[h] = clampString(String(r.cells[h]), 400);
          }
        }
        const searchText = Object.values(cleanCells).join(' ').slice(0, FIELD_LIMITS.SEARCH_TEXT).toLowerCase();
        const rowId = safeId('row');
        wb.set(doc(db, 'legacyBatches', batchId, 'rows', rowId), {
          orgId: ORG_ID,
          batchId,
          workbookName: clampString(input.workbookName, FIELD_LIMITS.WORKBOOK_NAME),
          sheetName: clampString(r.sheetName, FIELD_LIMITS.SHEET_NAME) || 'Sheet1',
          rowNumber: Math.max(1, Number(r.rowNumber) || 1),
          cells: cleanCells,
          searchText,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
      await wb.commit();
      onProgress?.(Math.min(i + slice.length, maxRows.length), maxRows.length);
    }

    void logActivity({
      entityType: 'archive',
      action: 'imported',
      title: `${input.workbookName} (${maxRows.length} rows)`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return batchId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `legacyBatches/${batchId}`);
  }
}

export async function deleteLegacyBatch(batchId: string, workbookName: string, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'legacyBatches', batchId));
    void logActivity({
      entityType: 'archive',
      action: 'deleted',
      title: workbookName,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `legacyBatches/${batchId}`);
  }
}

// ---------- USERS & RBAC ----------
export async function listUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), orderBy('displayName', 'asc'), limit(200));
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserAccess(
  target: UserProfile,
  nextRole: UserRole,
  nextStatus: UserStatus,
  actor: UserProfile
): Promise<void> {
  try {
    const userRef = doc(db, 'users', target.uid);
    const adminRef = doc(db, 'admins', target.uid);

    await updateDoc(userRef, {
      role: nextRole,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (nextRole === 'admin' && nextStatus === 'active') {
      const aSnap = await getDoc(adminRef);
      if (!aSnap.exists()) {
        await setDoc(adminRef, {
          uid: target.uid,
          email: target.email || target.userId,
          grantedAt: serverTimestamp(),
        });
      }
    } else if (target.uid !== actor.uid) {
      const aSnap = await getDoc(adminRef);
      if (aSnap.exists()) {
        await deleteDoc(adminRef);
      }
    }

    void logActivity({
      entityType: 'user',
      action: 'updated',
      title: `${target.displayName} → ${nextRole} (${nextStatus})`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
  }
}

export async function saveUserByAdmin(
  input: {
    userId: string;
    password: string;
    displayName: string;
    role: UserRole;
    status: UserStatus;
  },
  actor: UserProfile
): Promise<string> {
  const uid = safeId('usr');
  const payload = {
    uid,
    userId: clampString(input.userId, 60).toLowerCase(),
    password: clampString(input.password, 100),
    displayName: clampString(input.displayName, 120),
    role: input.role,
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid), payload);
    if (input.role === 'admin' && input.status === 'active') {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: input.userId,
        grantedAt: serverTimestamp(),
      });
    }
    void logActivity({
      entityType: 'user',
      action: 'created',
      title: `${input.displayName} (${input.userId})`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
    return uid;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
  }
}

export async function updateUserPassword(
  targetUid: string,
  nextPassword: string,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      password: clampString(nextPassword, 100),
      updatedAt: serverTimestamp(),
    });
    void logActivity({
      entityType: 'user',
      action: 'updated',
      title: `Password updated for user`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function getRolePermissions(): Promise<RolePermissionsConfig> {
  try {
    const snap = await getDoc(doc(db, 'users', '__role_permissions_config'));
    if (snap.exists()) {
      const data = snap.data();
      const perms = data?.permissions as Partial<RolePermissionsConfig> | undefined;
      if (perms) {
        return {
          admin: { ...DEFAULT_ROLE_PERMISSIONS.admin, ...(perms.admin || {}) },
          manager: { ...DEFAULT_ROLE_PERMISSIONS.manager, ...(perms.manager || {}) },
          coordinator: { ...DEFAULT_ROLE_PERMISSIONS.coordinator, ...(perms.coordinator || {}) },
          viewer: { ...DEFAULT_ROLE_PERMISSIONS.viewer, ...(perms.viewer || {}) },
        };
      }
    }
  } catch (err) {
    console.warn('Could not fetch custom role permissions, using defaults:', err);
  }
  return DEFAULT_ROLE_PERMISSIONS;
}

export async function saveRolePermissions(
  permissions: RolePermissionsConfig,
  actor: UserProfile
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'users', '__role_permissions_config'),
      {
        uid: '__role_permissions_config',
        permissions,
        updatedAt: serverTimestamp(),
        updatedBy: actor.displayName,
      },
      { merge: true }
    );
    void logActivity({
      entityType: 'user',
      action: 'updated',
      title: `System Role Permissions matrix updated`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'users/__role_permissions_config');
  }
}

export async function updateUserCustomPermissions(
  targetUid: string,
  customPermissions: Partial<Record<PermissionKey, PermissionLevel>> | null,
  actor: UserProfile
): Promise<void> {
  try {
    const payload = customPermissions
      ? { customPermissions, updatedAt: serverTimestamp() }
      : { customPermissions: deleteField(), updatedAt: serverTimestamp() };
    await updateDoc(doc(db, 'users', targetUid), payload);
    void logActivity({
      entityType: 'user',
      action: 'updated',
      title: customPermissions
        ? `Custom permissions assigned to user`
        : `Custom permissions reset to role defaults`,
      actorUid: actor.uid,
      actorName: actor.displayName,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

