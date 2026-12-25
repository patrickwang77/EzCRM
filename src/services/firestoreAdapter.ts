import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { firestoreDb } from './firebase';
import type {
  Activity,
  ActivityTypeConfig,
  ArmDomain,
  BudgetItemConfig,
  Company,
  Contact,
  Opportunity,
  OpportunityTitleIndexEntry,
  Organization,
  PeriodicReport,
  ProductLine,
  RoleConfig,
  SalesTarget,
  Stage,
  StageOutcome,
  User,
} from './db';
import {
  getDescendantOrgIds,
  hashOpportunityTitle,
  normalizeEmployeeId,
  sanitizeCollaboratorUserIds,
  sortActivityTypes,
} from './db';
import { getLocalTodayIso } from '../utils/dateUtils';

const COLLECTIONS = {
  ORGANIZATIONS: 'organizations',
  ROLE_CONFIGS: 'roleConfigs',
  USERS: 'users',
  ALLOWLIST: 'allowlist',
  COMPANIES: 'companies',
  CONTACTS: 'contacts',
  STAGES: 'stages',
  ACTIVITY_TYPES: 'activityTypes',
  PRODUCT_LINES: 'productLines',
  BUDGET_ITEMS: 'budgetItems',
  OPPORTUNITIES: 'opportunities',
  OPPORTUNITY_TITLE_INDEX: 'opportunityTitleIndex',
  ACTIVITIES: 'activities',
  SALES_TARGETS: 'salesTargets',
  PERIODIC_REPORTS: 'periodicReports',
} as const;

let currentSessionUser: User | null = null;
let companiesCache: Company[] | null = null;
let companiesInFlight: Promise<Company[]> | null = null;

const invalidateCompaniesCache = (): void => {
  companiesCache = null;
  companiesInFlight = null;
};

export const setFirestoreSessionUser = (user: User | null): void => {
  currentSessionUser = user;
  invalidateCompaniesCache();
};

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

const stripUndefined = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(item => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        result[key] = stripUndefined(val);
      }
    }
    return result as T;
  }
  return value;
};

const requireDb = (): Firestore => {
  if (!firestoreDb) {
    throw new Error('Firebase Firestore 尚未初始化');
  }
  return firestoreDb;
};

const notifyUsersChanged = (): void => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('crm:users-changed'));
  }
};

const readCollection = async <T>(name: string): Promise<T[]> => {
  const db = requireDb();
  const snap = await getDocs(collection(db, name));
  return snap.docs.map(d => d.data() as T);
};

export const firestoreAdapter = {
  // Resolve Firebase Auth user against allowlist/{emailLower} -> users/{userId}
  resolveAuthorizedUser: async (
    email: string,
    authUid: string,
    photoURL?: string | null
  ): Promise<User | null> => {
    const db = requireDb();
    const emailLower = normalizeEmail(email);
    if (!emailLower) return null;

    const allowSnap = await getDoc(doc(db, COLLECTIONS.ALLOWLIST, emailLower));
    if (!allowSnap.exists()) {
      return null;
    }

    const allowData = allowSnap.data() as { userId?: string };
    if (!allowData?.userId) return null;

    const userSnap = await getDoc(doc(db, COLLECTIONS.USERS, allowData.userId));
    if (!userSnap.exists()) {
      return null;
    }

    const userData = userSnap.data() as User;

    try {
      await updateDoc(
        doc(db, COLLECTIONS.USERS, allowData.userId),
        stripUndefined({
          authUid,
          photoURL: photoURL || null,
          lastLoginAt: new Date().toISOString(),
        })
      );
    } catch (err) {
      console.warn('Could not sync user login metadata:', err);
    }

    return {
      ...userData,
      authUid,
      photoURL: photoURL ?? userData.photoURL ?? null,
    };
  },

  // Bootstrap default stages & activity types if collections are empty (Clean Start)
  bootstrapCleanStartIfEmpty: async (
    defaultStages: Stage[],
    defaultActivityTypes: ActivityTypeConfig[]
  ): Promise<void> => {
    const db = requireDb();
    const [stagesSnap, actTypesSnap] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.STAGES)),
      getDocs(collection(db, COLLECTIONS.ACTIVITY_TYPES)),
    ]);

    if (!stagesSnap.empty && !actTypesSnap.empty) return;

    const batch = writeBatch(db);
    if (stagesSnap.empty) {
      for (const stage of defaultStages) {
        batch.set(doc(db, COLLECTIONS.STAGES, stage.id), stripUndefined(stage));
      }
    }
    if (actTypesSnap.empty) {
      for (const actType of defaultActivityTypes) {
        batch.set(doc(db, COLLECTIONS.ACTIVITY_TYPES, actType.id), stripUndefined(actType));
      }
    }
    await batch.commit();
  },

  // Organizations
  getOrganizations: async (): Promise<Organization[]> => {
    return readCollection<Organization>(COLLECTIONS.ORGANIZATIONS);
  },

  saveOrganization: async (org: Organization): Promise<Organization> => {
    const db = requireDb();
    const list = await readCollection<Organization>(COLLECTIONS.ORGANIZATIONS);

    if (org.parentId) {
      if (org.parentId === org.id) {
        throw new Error('不可將組織的父部門設為自己');
      }
      const descendants = getDescendantOrgIds(org.id, list);
      if (descendants.includes(org.parentId)) {
        throw new Error('不可將組織的父部門設為其下層子部門（會造成循環架構）');
      }
    }

    const clean = stripUndefined(org);
    await setDoc(doc(db, COLLECTIONS.ORGANIZATIONS, org.id), clean);
    return clean;
  },

  deleteOrganization: async (id: string): Promise<boolean> => {
    const db = requireDb();
    const [orgs, users, opps] = await Promise.all([
      readCollection<Organization>(COLLECTIONS.ORGANIZATIONS),
      readCollection<User>(COLLECTIONS.USERS),
      readCollection<Opportunity>(COLLECTIONS.OPPORTUNITIES),
    ]);

    const batch = writeBatch(db);
    batch.delete(doc(db, COLLECTIONS.ORGANIZATIONS, id));

    for (const org of orgs) {
      if (org.parentId === id) {
        batch.update(doc(db, COLLECTIONS.ORGANIZATIONS, org.id), { parentId: null });
      }
    }

    const affectedUsers = users.filter(u => u.orgId === id);
    const affectedUserIds = new Set(affectedUsers.map(u => u.id));

    for (const user of affectedUsers) {
      batch.update(doc(db, COLLECTIONS.USERS, user.id), { orgId: null });
      batch.set(
        doc(db, COLLECTIONS.ALLOWLIST, normalizeEmail(user.email)),
        { orgId: null },
        { merge: true }
      );
    }

    for (const opp of opps) {
      if (affectedUserIds.has(opp.userId) && opp.orgId !== null) {
        batch.update(doc(db, COLLECTIONS.OPPORTUNITIES, opp.id), { orgId: null });
      }
    }

    await batch.commit();
    if (affectedUsers.length > 0) {
      notifyUsersChanged();
    }
    return true;
  },

  // Users (synced with allowlist/{emailLower})
  getUsers: async (): Promise<User[]> => {
    return readCollection<User>(COLLECTIONS.USERS);
  },

  saveUser: async (user: User): Promise<User> => {
    const db = requireDb();
    const normalizedEmail = normalizeEmail(user.email);
    if (!normalizedEmail) {
      throw new Error('請輸入有效的 Email');
    }

    const [allowSnap, existingUserSnap, allUsers] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.ALLOWLIST, normalizedEmail)),
      getDoc(doc(db, COLLECTIONS.USERS, user.id)),
      readCollection<User>(COLLECTIONS.USERS),
    ]);

    if (allowSnap.exists() && allowSnap.data()?.userId !== user.id) {
      throw new Error(`Email「${normalizedEmail}」已指派給其他人員帳號`);
    }

    const normalizedEmpId = normalizeEmployeeId(user.employeeId);
    if (normalizedEmpId) {
      const dupEmp = allUsers.find(
        u => u.id !== user.id && normalizeEmployeeId(u.employeeId) === normalizedEmpId
      );
      if (dupEmp) {
        throw new Error(`員工編號「${normalizedEmpId}」已指派給其他人員（${dupEmp.name}），不可重複`);
      }
    }

    const existingUser = existingUserSnap.exists() ? (existingUserSnap.data() as User) : null;
    const oldEmailLower = existingUser?.email ? normalizeEmail(existingUser.email) : null;

    const savedUser: User = stripUndefined({
      ...user,
      email: normalizedEmail,
      employeeId: normalizedEmpId,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.USERS, savedUser.id), savedUser, { merge: true });

    if (oldEmailLower && oldEmailLower !== normalizedEmail) {
      batch.delete(doc(db, COLLECTIONS.ALLOWLIST, oldEmailLower));
    }

    batch.set(doc(db, COLLECTIONS.ALLOWLIST, normalizedEmail), {
      userId: savedUser.id,
      email: normalizedEmail,
      name: savedUser.name,
      role: savedUser.role,
      orgId: savedUser.orgId ?? null,
    });

    if (existingUser && existingUser.orgId !== savedUser.orgId) {
      const oppSnap = await getDocs(
        query(collection(db, COLLECTIONS.OPPORTUNITIES), where('userId', '==', savedUser.id))
      );
      oppSnap.forEach(oppDoc => {
        batch.update(oppDoc.ref, { orgId: savedUser.orgId ?? null });
      });
    }

    await batch.commit();
    notifyUsersChanged();
    return savedUser;
  },

  deleteUser: async (id: string): Promise<boolean> => {
    const db = requireDb();
    const users = await readCollection<User>(COLLECTIONS.USERS);
    const target = users.find(u => u.id === id);
    if (!target) return false;

    if (target.role === 'ADMIN' && users.filter(u => u.role === 'ADMIN').length <= 1) {
      throw new Error('系統至少必須保留一位 ADMIN 管理員帳號');
    }

    const ownedOppsSnap = await getDocs(
      query(collection(db, COLLECTIONS.OPPORTUNITIES), where('userId', '==', id))
    );
    if (!ownedOppsSnap.empty) {
      throw new Error(
        `此人員目前仍負責 ${ownedOppsSnap.size} 筆商機，請先將商機轉交其他業務後再刪除`
      );
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, COLLECTIONS.USERS, id));
    if (target.email) {
      batch.delete(doc(db, COLLECTIONS.ALLOWLIST, normalizeEmail(target.email)));
    }
    await batch.commit();
    notifyUsersChanged();
    return true;
  },

  // Companies
  getCompanies: async (): Promise<Company[]> => {
    if (companiesCache) {
      return [...companiesCache];
    }
    if (!companiesInFlight) {
      companiesInFlight = readCollection<Company>(COLLECTIONS.COMPANIES)
        .then(list => {
          companiesCache = list;
          return list;
        })
        .finally(() => {
          companiesInFlight = null;
        });
    }
    const list = await companiesInFlight;
    return [...list];
  },

  saveCompany: async (comp: Company): Promise<Company> => {
    const db = requireDb();
    const clean = stripUndefined(comp);
    await setDoc(doc(db, COLLECTIONS.COMPANIES, comp.id), clean);
    invalidateCompaniesCache();
    return clean;
  },

  deleteCompany: async (id: string): Promise<boolean> => {
    const db = requireDb();
    const contactsQuery = query(collection(db, COLLECTIONS.CONTACTS), where('companyId', '==', id));
    const oppsQuery =
      currentSessionUser?.role === 'AM'
        ? query(
            collection(db, COLLECTIONS.OPPORTUNITIES),
            where('companyId', '==', id),
            where('userId', '==', currentSessionUser.id)
          )
        : query(collection(db, COLLECTIONS.OPPORTUNITIES), where('companyId', '==', id));
    const actsQuery =
      currentSessionUser?.role === 'AM'
        ? query(collection(db, COLLECTIONS.ACTIVITIES), where('userId', '==', currentSessionUser.id))
        : collection(db, COLLECTIONS.ACTIVITIES);

    const [contactsSnap, oppsSnap, actsSnap] = await Promise.all([
      getDocs(contactsQuery),
      getDocs(oppsQuery),
      getDocs(actsQuery),
    ]);

    const oppIds = new Set(oppsSnap.docs.map(d => d.id));
    const idxRefsToDelete = await Promise.all(
      oppsSnap.docs.map(async d => {
        const oppData = d.data() as Opportunity;
        const hash = oppData.title ? await hashOpportunityTitle(oppData.title) : '';
        if (!hash) return null;
        const idxRef = doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, hash);
        const idxSnap = await getDoc(idxRef);
        if (idxSnap.exists() && (idxSnap.data() as OpportunityTitleIndexEntry).opportunityId === d.id) {
          return idxRef;
        }
        return null;
      })
    );
    const batch = writeBatch(db);
    batch.delete(doc(db, COLLECTIONS.COMPANIES, id));
    contactsSnap.forEach(d => batch.delete(d.ref));
    oppsSnap.forEach(d => batch.delete(d.ref));
    for (const ref of idxRefsToDelete) {
      if (ref) batch.delete(ref);
    }
    actsSnap.forEach(d => {
      const act = d.data() as Activity;
      if (oppIds.has(act.opportunityId)) {
        batch.delete(d.ref);
      }
    });

    await batch.commit();
    invalidateCompaniesCache();
    return true;
  },

  // Contacts
  getContacts: async (companyId?: string): Promise<Contact[]> => {
    const db = requireDb();
    if (companyId) {
      const snap = await getDocs(
        query(collection(db, COLLECTIONS.CONTACTS), where('companyId', '==', companyId))
      );
      return snap.docs.map(d => d.data() as Contact);
    }
    return readCollection<Contact>(COLLECTIONS.CONTACTS);
  },

  saveContact: async (contact: Contact): Promise<Contact> => {
    const db = requireDb();
    const clean = stripUndefined(contact);
    await setDoc(doc(db, COLLECTIONS.CONTACTS, contact.id), clean);
    return clean;
  },

  deleteContact: async (id: string): Promise<boolean> => {
    const db = requireDb();
    await deleteDoc(doc(db, COLLECTIONS.CONTACTS, id));
    return true;
  },

  // Role Configs
  getRoleConfigs: async (defaults: RoleConfig[]): Promise<RoleConfig[]> => {
    const db = requireDb();
    const snap = await getDocs(collection(db, COLLECTIONS.ROLE_CONFIGS));
    return snap.empty ? defaults : snap.docs.map(d => d.data() as RoleConfig);
  },

  saveRoleConfig: async (roleCfg: RoleConfig): Promise<RoleConfig> => {
    const db = requireDb();
    const clean = stripUndefined(roleCfg);
    await setDoc(doc(db, COLLECTIONS.ROLE_CONFIGS, clean.id), clean);
    return clean;
  },

  deleteRoleConfig: async (id: string): Promise<boolean> => {
    const db = requireDb();
    const usersSnap = await getDocs(
      query(collection(db, COLLECTIONS.USERS), where('customRoleId', '==', id))
    );
    if (!usersSnap.empty) {
      throw new Error(`此角色目前仍有 ${usersSnap.size} 位人員使用中，請先調整人員角色後再刪除`);
    }
    await deleteDoc(doc(db, COLLECTIONS.ROLE_CONFIGS, id));
    return true;
  },

  // Periodic Reports
  getPeriodicReports: async (userId?: string): Promise<PeriodicReport[]> => {
    const db = requireDb();
    const col = collection(db, COLLECTIONS.PERIODIC_REPORTS);
    const q = userId ? query(col, where('userId', '==', userId)) : col;
    const snap = await getDocs(q);
    return snap.docs
      .map(d => d.data() as PeriodicReport)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  savePeriodicReport: async (report: PeriodicReport): Promise<PeriodicReport> => {
    const db = requireDb();
    const clean = stripUndefined(report);
    await setDoc(doc(db, COLLECTIONS.PERIODIC_REPORTS, clean.id), clean);
    return clean;
  },

  deletePeriodicReport: async (id: string): Promise<boolean> => {
    const db = requireDb();
    await deleteDoc(doc(db, COLLECTIONS.PERIODIC_REPORTS, id));
    return true;
  },

  // Stages
  getStages: async (onlyActive = false, domain?: ArmDomain): Promise<Stage[]> => {
    let list = await readCollection<Stage>(COLLECTIONS.STAGES);
    if (domain) {
      list = list.filter(s => (s.domain || 'BD') === domain);
    }
    if (onlyActive) {
      list = list.filter(s => s.isActive);
    }
    return list.sort((a, b) => a.displayOrder - b.displayOrder);
  },

  saveStage: async (stage: Stage): Promise<Stage> => {
    const db = requireDb();
    const list = await readCollection<Stage>(COLLECTIONS.STAGES);
    const existing = list.find(s => s.id === stage.id);
    const domain: ArmDomain = existing?.domain || stage.domain || 'BD';
    const isBD = domain === 'BD';
    const outcome: StageOutcome = isBD ? (existing?.outcome || stage.outcome || 'OPEN') : 'OPEN';

    const enforced: Stage = stripUndefined({
      ...stage,
      domain,
      outcome,
      defaultWinProbability: isBD
        ? outcome === 'WON' || outcome === 'LOST'
          ? 100
          : Math.max(1, Math.min(99, stage.defaultWinProbability))
        : 0,
      isActive: isBD && (outcome === 'WON' || outcome === 'LOST') ? true : stage.isActive,
    });

    const sameDomain = list.filter(s => (s.domain || 'BD') === domain);
    if (!enforced.isActive) {
      const otherActive = sameDomain.filter(
        s => s.id !== enforced.id && s.isActive && (!isBD || s.outcome === 'OPEN')
      );
      if (otherActive.length === 0) {
        throw new Error(
          isBD
            ? '商機開發管線至少必須保留 1 個啟用的進行中階段'
            : '此領域至少必須保留 1 個啟用的階段'
        );
      }
    }

    await setDoc(doc(db, COLLECTIONS.STAGES, enforced.id), enforced);
    return enforced;
  },

  saveStages: async (stages: Stage[]): Promise<Stage[]> => {
    const db = requireDb();
    const batch = writeBatch(db);
    const cleaned = stages.map(s => stripUndefined(s));
    for (const s of cleaned) {
      batch.set(doc(db, COLLECTIONS.STAGES, s.id), s);
    }
    await batch.commit();
    return cleaned;
  },

  deleteStage: async (id: string): Promise<boolean> => {
    const db = requireDb();
    const list = await readCollection<Stage>(COLLECTIONS.STAGES);
    const target = list.find(s => s.id === id);
    if (!target) return false;

    const domain: ArmDomain = target.domain || 'BD';
    const isBD = domain === 'BD';

    if (isBD && (target.outcome === 'WON' || target.outcome === 'LOST')) {
      throw new Error('Case Awarded 與 Case Lost 為商機開發必要結案階段，不可刪除');
    }

    const sameDomain = list.filter(s => (s.domain || 'BD') === domain);
    const remainingActive = sameDomain.filter(
      s => s.id !== id && s.isActive && (!isBD || s.outcome === 'OPEN')
    );
    if (remainingActive.length === 0) {
      throw new Error(
        isBD
          ? '商機開發管線至少必須保留 1 個進行中階段'
          : '此領域至少必須保留 1 個啟用的階段'
      );
    }

    const oppsInStage = await getDocs(
      query(collection(db, COLLECTIONS.OPPORTUNITIES), where('stageId', '==', id))
    );
    if (!oppsInStage.empty) {
      throw new Error(`此階段目前仍有 ${oppsInStage.size} 筆案件，請先移動後再刪除`);
    }

    await deleteDoc(doc(db, COLLECTIONS.STAGES, id));
    return true;
  },

  // Activity Types
  getActivityTypes: async (domain?: ArmDomain): Promise<ActivityTypeConfig[]> => {
    const list = await readCollection<ActivityTypeConfig>(COLLECTIONS.ACTIVITY_TYPES);
    const filtered = domain ? list.filter(t => (t.domain || 'BD') === domain) : list;
    return sortActivityTypes(filtered);
  },

  saveActivityType: async (type: ActivityTypeConfig): Promise<ActivityTypeConfig> => {
    const db = requireDb();
    const clean = stripUndefined(type);
    await setDoc(doc(db, COLLECTIONS.ACTIVITY_TYPES, type.id), clean);
    return clean;
  },

  saveActivityTypesOrder: async (items: ActivityTypeConfig[]): Promise<ActivityTypeConfig[]> => {
    if (items.length === 0) return [];
    const db = requireDb();
    const batch = writeBatch(db);
    const cleaned = items.map(t => stripUndefined(t));
    for (const item of cleaned) {
      batch.set(doc(db, COLLECTIONS.ACTIVITY_TYPES, item.id), item);
    }
    await batch.commit();
    return cleaned;
  },

  deleteActivityType: async (id: string): Promise<boolean> => {
    const db = requireDb();
    await deleteDoc(doc(db, COLLECTIONS.ACTIVITY_TYPES, id));
    return true;
  },

  // Opportunities (RBAC-aware Firestore query for AM; optional collaboration fetch)
  getRawOpportunities: async (includeCollaborations = false): Promise<Opportunity[]> => {
    const db = requireDb();
    if (currentSessionUser?.role === 'AM') {
      const ownedPromise = getDocs(
        query(collection(db, COLLECTIONS.OPPORTUNITIES), where('userId', '==', currentSessionUser.id))
      );
      if (!includeCollaborations) {
        const snap = await ownedPromise;
        return snap.docs.map(d => d.data() as Opportunity);
      }
      const collabPromise = getDocs(
        query(
          collection(db, COLLECTIONS.OPPORTUNITIES),
          where('collaboratorUserIds', 'array-contains', currentSessionUser.id)
        )
      );
      const [ownedSnap, collabSnap] = await Promise.all([ownedPromise, collabPromise]);
      const byId = new Map<string, Opportunity>();
      ownedSnap.forEach(d => byId.set(d.id, d.data() as Opportunity));
      collabSnap.forEach(d => byId.set(d.id, d.data() as Opportunity));
      return Array.from(byId.values());
    }
    return readCollection<Opportunity>(COLLECTIONS.OPPORTUNITIES);
  },

  lookupOpportunityByExactTitle: async (
    rawTitle: string
  ): Promise<OpportunityTitleIndexEntry | null> => {
    const titleHash = await hashOpportunityTitle(rawTitle);
    if (!titleHash) return null;
    const db = requireDb();
    const snap = await getDoc(doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, titleHash));
    return snap.exists() ? (snap.data() as OpportunityTitleIndexEntry) : null;
  },

  getOpportunityById: async (id: string): Promise<Opportunity | undefined> => {
    const db = requireDb();
    const snap = await getDoc(doc(db, COLLECTIONS.OPPORTUNITIES, id));
    return snap.exists() ? (snap.data() as Opportunity) : undefined;
  },

  saveOpportunity: async (opp: Opportunity): Promise<Opportunity> => {
    const db = requireDb();
    const trimmedTitle = (opp.title || '').trim();
    const newHash = await hashOpportunityTitle(trimmedTitle);
    if (!newHash) {
      throw new Error('請輸入有效的商機／專案名稱');
    }

    const [users, stagesRaw, existingSnap, existingIdxSnap] = await Promise.all([
      readCollection<User>(COLLECTIONS.USERS),
      readCollection<Stage>(COLLECTIONS.STAGES),
      getDoc(doc(db, COLLECTIONS.OPPORTUNITIES, opp.id)),
      getDoc(doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, newHash)),
    ]);

    if (existingIdxSnap.exists()) {
      const idxData = existingIdxSnap.data() as OpportunityTitleIndexEntry;
      if (idxData.opportunityId !== opp.id) {
        throw new Error(
          `已有重複或高度相似的商機／專案名稱：「${idxData.title}」，請加上區隔字樣（例如客戶名、數量或期別）`
        );
      }
    }

    const domain: ArmDomain = opp.domain || 'BD';
    const isBD = domain === 'BD';
    const stages = stagesRaw
      .filter(s => s.isActive && (s.domain || 'BD') === domain)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const existing = existingSnap.exists() ? (existingSnap.data() as Opportunity) : undefined;

    const updated: Opportunity = {
      ...opp,
      title: trimmedTitle,
      domain,
      collaboratorUserIds: sanitizeCollaboratorUserIds(opp.collaboratorUserIds, opp.userId),
      collaboratorShowCommercial: Boolean(opp.collaboratorShowCommercial),
    };
    if (isBD) {
      updated.amount = (updated.monthlyQuantity || 0) * (updated.unitPrice || 0);
    } else {
      updated.amount = 0;
      updated.monthlyQuantity = 0;
      updated.unitPrice = 0;
      updated.winProbability = 0;
    }

    const amUser = users.find(u => u.id === updated.userId);
    updated.orgId = amUser ? amUser.orgId : null;

    if (!updated.stageId && stages.length > 0) {
      const firstStage = isBD ? stages.find(s => s.outcome === 'OPEN') || stages[0] : stages[0];
      updated.stageId = firstStage.id;
      updated.winProbability = isBD ? firstStage.defaultWinProbability : 0;
    }

    const todayStr = getLocalTodayIso();
    if (!updated.createdAt) {
      updated.createdAt = existing?.createdAt || todayStr;
    }
    const targetStage = stages.find(s => s.id === updated.stageId);
    if (isBD && (targetStage?.outcome === 'WON' || targetStage?.outcome === 'LOST')) {
      updated.winProbability = 100;
      if (!updated.closedAt || (existing && existing.stageId !== updated.stageId)) {
        updated.closedAt =
          existing?.stageId === updated.stageId && existing.closedAt ? existing.closedAt : todayStr;
      }
    } else {
      updated.closedAt = undefined;
    }

    const clean = stripUndefined(updated);
    const indexEntry: OpportunityTitleIndexEntry = {
      titleHash: newHash,
      opportunityId: clean.id,
      title: clean.title,
      domain,
      companyId: clean.companyId || '',
      ownerUserId: clean.userId,
    };

    const oldHash = existing?.title ? await hashOpportunityTitle(existing.title) : '';
    let shouldDeleteOldIdx = false;
    if (oldHash && oldHash !== newHash) {
      const oldIdxSnap = await getDoc(doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, oldHash));
      if (
        oldIdxSnap.exists() &&
        (oldIdxSnap.data() as OpportunityTitleIndexEntry).opportunityId === clean.id
      ) {
        shouldDeleteOldIdx = true;
      }
    }

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.OPPORTUNITIES, clean.id), clean);
    batch.set(doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, newHash), indexEntry);
    if (shouldDeleteOldIdx) {
      batch.delete(doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, oldHash));
    }
    await batch.commit();
    return clean;
  },

  deleteOpportunity: async (id: string): Promise<boolean> => {
    const db = requireDb();
    const oppRef = doc(db, COLLECTIONS.OPPORTUNITIES, id);
    const actsQuery =
      currentSessionUser?.role === 'AM'
        ? query(
            collection(db, COLLECTIONS.ACTIVITIES),
            where('opportunityId', '==', id),
            where('userId', '==', currentSessionUser.id)
          )
        : query(collection(db, COLLECTIONS.ACTIVITIES), where('opportunityId', '==', id));

    const [oppSnap, actsSnap] = await Promise.all([getDoc(oppRef), getDocs(actsQuery)]);
    const batch = writeBatch(db);
    batch.delete(oppRef);
    if (oppSnap.exists()) {
      const oppData = oppSnap.data() as Opportunity;
      const hash = oppData.title ? await hashOpportunityTitle(oppData.title) : '';
      if (hash) {
        const idxRef = doc(db, COLLECTIONS.OPPORTUNITY_TITLE_INDEX, hash);
        const idxSnap = await getDoc(idxRef);
        if (idxSnap.exists() && (idxSnap.data() as OpportunityTitleIndexEntry).opportunityId === id) {
          batch.delete(idxRef);
        }
      }
    }
    actsSnap.forEach(d => batch.delete(d.ref));
    await batch.commit();
    invalidateCompaniesCache();
    return true;
  },

  // Activities (RBAC-aware Firestore query for AM)
  getActivities: async (opportunityId?: string): Promise<Activity[]> => {
    const db = requireDb();
    const col = collection(db, COLLECTIONS.ACTIVITIES);
    let q;
    if (currentSessionUser?.role === 'AM' && opportunityId) {
      q = query(
        col,
        where('userId', '==', currentSessionUser.id),
        where('opportunityId', '==', opportunityId)
      );
    } else if (currentSessionUser?.role === 'AM') {
      q = query(col, where('userId', '==', currentSessionUser.id));
    } else if (opportunityId) {
      q = query(col, where('opportunityId', '==', opportunityId));
    } else {
      q = col;
    }
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as Activity);
  },

  saveActivity: async (act: Activity): Promise<Activity> => {
    const db = requireDb();
    const clean = stripUndefined(act);
    await setDoc(doc(db, COLLECTIONS.ACTIVITIES, clean.id), clean);
    return clean;
  },

  deleteActivity: async (id: string): Promise<boolean> => {
    const db = requireDb();
    await deleteDoc(doc(db, COLLECTIONS.ACTIVITIES, id));
    return true;
  },

  // Sales Targets
  getSalesTargets: async (): Promise<SalesTarget[]> => {
    return readCollection<SalesTarget>(COLLECTIONS.SALES_TARGETS);
  },

  saveSalesTarget: async (target: SalesTarget): Promise<SalesTarget> => {
    const db = requireDb();
    const clean = stripUndefined(target);
    await setDoc(doc(db, COLLECTIONS.SALES_TARGETS, target.month), clean);
    return clean;
  },

  // Product Lines
  getProductLines: async (): Promise<ProductLine[]> => {
    return readCollection<ProductLine>(COLLECTIONS.PRODUCT_LINES);
  },

  saveProductLine: async (item: ProductLine): Promise<ProductLine> => {
    const db = requireDb();
    const clean = stripUndefined(item);
    await setDoc(doc(db, COLLECTIONS.PRODUCT_LINES, clean.id), clean);
    return clean;
  },

  deleteProductLine: async (id: string): Promise<boolean> => {
    const db = requireDb();
    await deleteDoc(doc(db, COLLECTIONS.PRODUCT_LINES, id));
    return true;
  },

  // Budget Items
  getBudgetItems: async (): Promise<BudgetItemConfig[]> => {
    return readCollection<BudgetItemConfig>(COLLECTIONS.BUDGET_ITEMS);
  },

  saveBudgetItem: async (item: BudgetItemConfig): Promise<BudgetItemConfig> => {
    const db = requireDb();
    const clean = stripUndefined(item);
    await setDoc(doc(db, COLLECTIONS.BUDGET_ITEMS, clean.id), clean);
    return clean;
  },

  deleteBudgetItem: async (id: string): Promise<boolean> => {
    const db = requireDb();
    await deleteDoc(doc(db, COLLECTIONS.BUDGET_ITEMS, id));
    return true;
  },
};
