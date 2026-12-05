import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from '@react-native-firebase/firestore';

import type { AuthUser } from '@/core/auth';
import { RepositoryError } from '@/core/domain';
import { getFirebaseFirestore } from '@/core/firebase';

import {
  type InviteDoc,
  KNOWN_MODULES,
  type MemberDoc,
  type ModuleKey,
  type ModuleRolesMap,
  type SharedModulesMap,
  type ShareRole,
} from './types';

function mapFirestoreError(error: unknown, fallbackMessage: string): RepositoryError {
  if (error instanceof RepositoryError) {
    return error;
  }
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return new RepositoryError('unauthorized', fallbackMessage, error);
  }
  if (code.includes('unavailable') || code.includes('network')) {
    return new RepositoryError('network', fallbackMessage, error);
  }
  if (code.includes('not-found')) {
    return new RepositoryError('not_found', fallbackMessage, error);
  }
  if (code.includes('invalid-argument')) {
    return new RepositoryError('validation', fallbackMessage, error);
  }
  return new RepositoryError(
    'unknown',
    error instanceof Error ? error.message : fallbackMessage,
    error,
  );
}

function buildSharedModulesMap(
  targetOwnerUid: string | null,
  modules: ModuleRolesMap,
): SharedModulesMap {
  if (!targetOwnerUid) {
    return {};
  }
  const shared: SharedModulesMap = {};
  for (const moduleKey of KNOWN_MODULES) {
    const role = modules[moduleKey];
    if (role === 'viewer' || role === 'editor') {
      shared[moduleKey] = { ownerUid: targetOwnerUid, role };
    }
  }
  return shared;
}

function normalizeModulesMap(raw: unknown): ModuleRolesMap {
  const result: ModuleRolesMap = {};
  if (typeof raw !== 'object' || raw === null) {
    return result;
  }
  const record = raw as Record<string, unknown>;
  for (const moduleKey of KNOWN_MODULES) {
    const role = record[moduleKey];
    if (role === 'viewer' || role === 'editor') {
      result[moduleKey] = role;
    }
  }
  return result;
}

function normalizeSharedModulesMap(raw: unknown): SharedModulesMap {
  const result: SharedModulesMap = {};
  if (typeof raw !== 'object' || raw === null) {
    return result;
  }
  const record = raw as Record<string, unknown>;
  for (const moduleKey of KNOWN_MODULES) {
    const entry = record[moduleKey];
    if (typeof entry === 'object' && entry !== null) {
      const pointer = entry as Record<string, unknown>;
      if (
        typeof pointer.ownerUid === 'string' &&
        (pointer.role === 'viewer' || pointer.role === 'editor')
      ) {
        result[moduleKey] = {
          ownerUid: pointer.ownerUid,
          role: pointer.role,
        };
      }
    }
  }
  return result;
}

function parseMemberDoc(uid: string, raw: Record<string, unknown>): MemberDoc {
  return {
    uid: typeof raw.uid === 'string' ? raw.uid : uid,
    email: typeof raw.email === 'string' ? raw.email : '',
    displayName: typeof raw.displayName === 'string' ? raw.displayName : null,
    status: raw.status === 'revoked' ? 'revoked' : 'active',
    isolatedSpace: Boolean(raw.isolatedSpace),
    sharedModules: normalizeSharedModulesMap(raw.sharedModules),
    onboardedAt: typeof raw.onboardedAt === 'string' ? raw.onboardedAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function parseInviteDoc(emailLower: string, raw: Record<string, unknown>): InviteDoc {
  return {
    emailLower: typeof raw.emailLower === 'string' ? raw.emailLower : emailLower,
    targetOwnerUid: typeof raw.targetOwnerUid === 'string' ? raw.targetOwnerUid : null,
    modules: normalizeModulesMap(raw.modules),
    invitedByUid: typeof raw.invitedByUid === 'string' ? raw.invitedByUid : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export type ResolveAccessResult =
  | { status: 'active'; member: MemberDoc }
  | { status: 'revoked'; member: MemberDoc }
  | { status: 'not-onboarded' };

export const accessRepository = {
  /**
   * Resolves membership on sign-in or foreground resume:
   * 1. Reads `members/{uid}` (1 read for already-onboarded users).
   * 2. If missing and caller is `ownerUid`, initializes Owner's member doc.
   * 3. Otherwise checks `invites/{emailLower}` (self-only rule) and atomically activates
   *    `members/{uid}` + `users/{targetOwnerUid}/moduleGrants/{uid}`.
   */
  async resolveMemberAccess(user: AuthUser, ownerUid: string): Promise<ResolveAccessResult> {
    const db = getFirebaseFirestore();
    const emailLower = user.email.trim().toLowerCase();
    const now = new Date().toISOString();

    try {
      const memberRef = doc(db, 'members', user.uid);
      const memberSnap = await getDoc(memberRef);

      if (memberSnap.exists()) {
        const member = parseMemberDoc(user.uid, memberSnap.data() as Record<string, unknown>);
        return member.status === 'revoked'
          ? { status: 'revoked', member }
          : { status: 'active', member };
      }

      if (user.uid === ownerUid) {
        const ownerMember: MemberDoc = {
          uid: user.uid,
          email: emailLower,
          displayName: user.displayName,
          status: 'active',
          isolatedSpace: false,
          sharedModules: {},
          onboardedAt: now,
          updatedAt: now,
        };
        await setDoc(memberRef, ownerMember);
        return { status: 'active', member: ownerMember };
      }

      const inviteRef = doc(db, 'invites', emailLower);
      const inviteSnap = await getDoc(inviteRef);
      if (!inviteSnap.exists()) {
        return { status: 'not-onboarded' };
      }

      const invite = parseInviteDoc(emailLower, inviteSnap.data() as Record<string, unknown>);
      const sharedModules = buildSharedModulesMap(invite.targetOwnerUid, invite.modules);
      const newMember: MemberDoc = {
        uid: user.uid,
        email: emailLower,
        displayName: user.displayName,
        status: 'active',
        isolatedSpace: invite.targetOwnerUid === null,
        sharedModules,
        onboardedAt: now,
        updatedAt: now,
      };

      const batch = writeBatch(db);
      batch.set(memberRef, newMember);

      if (invite.targetOwnerUid) {
        const grantRef = doc(db, 'users', invite.targetOwnerUid, 'moduleGrants', user.uid);
        batch.set(grantRef, {
          granteeUid: user.uid,
          email: emailLower,
          modules: invite.modules,
          grantedByUid: invite.invitedByUid,
          createdAt: now,
          updatedAt: now,
        });
      }

      await batch.commit();
      return { status: 'active', member: newMember };
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to verify onboarding and family access.');
    }
  },

  async listInvites(): Promise<InviteDoc[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'invites'));
      return snap.docs.map((d) => parseInviteDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load pending invites.');
    }
  },

  async listMembers(): Promise<MemberDoc[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'members'));
      return snap.docs.map((d) => parseMemberDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load onboarded members.');
    }
  },

  async upsertInvite(params: {
    email: string;
    ownerUid: string;
    modules: ModuleRolesMap;
    isolatedSpace?: boolean;
  }): Promise<InviteDoc> {
    const db = getFirebaseFirestore();
    const emailLower = params.email.trim().toLowerCase();
    const now = new Date().toISOString();
    const invite: InviteDoc = {
      emailLower,
      targetOwnerUid: params.isolatedSpace ? null : params.ownerUid,
      modules: params.isolatedSpace ? {} : params.modules,
      invitedByUid: params.ownerUid,
      createdAt: now,
    };

    try {
      await setDoc(doc(db, 'invites', emailLower), invite);
      return invite;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save invite.');
    }
  },

  async deleteInvite(emailLower: string): Promise<void> {
    const db = getFirebaseFirestore();
    try {
      await deleteDoc(doc(db, 'invites', emailLower.trim().toLowerCase()));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to remove invite.');
    }
  },

  /**
   * Atomically updates both `users/{ownerUid}/moduleGrants/{memberUid}` (enforced by rules)
   * and `members/{memberUid}.sharedModules` (single-read mid-flight change pointer).
   */
  async updateMemberGrants(params: {
    ownerUid: string;
    member: MemberDoc;
    modules: ModuleRolesMap;
  }): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();
    const sharedModules = buildSharedModulesMap(params.ownerUid, params.modules);

    try {
      const batch = writeBatch(db);
      const memberRef = doc(db, 'members', params.member.uid);
      const grantRef = doc(db, 'users', params.ownerUid, 'moduleGrants', params.member.uid);

      batch.set(
        memberRef,
        {
          ...params.member,
          status: 'active',
          isolatedSpace: false,
          sharedModules,
          updatedAt: now,
        },
        { merge: true },
      );

      batch.set(grantRef, {
        granteeUid: params.member.uid,
        email: params.member.email,
        modules: params.modules,
        grantedByUid: params.ownerUid,
        createdAt: params.member.onboardedAt,
        updatedAt: now,
      });

      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to update member module permissions.');
    }
  },

  async revokeMember(params: { ownerUid: string; member: MemberDoc }): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();

    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'members', params.member.uid),
        {
          ...params.member,
          status: 'revoked',
          sharedModules: {},
          updatedAt: now,
        },
        { merge: true },
      );
      batch.delete(doc(db, 'users', params.ownerUid, 'moduleGrants', params.member.uid));
      batch.delete(doc(db, 'invites', params.member.email.trim().toLowerCase()));
      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to revoke member access.');
    }
  },
};

export function setModuleRole(
  current: ModuleRolesMap,
  moduleKey: ModuleKey,
  role: ShareRole | 'none',
): ModuleRolesMap {
  const next: ModuleRolesMap = { ...current };
  if (role === 'none') {
    delete next[moduleKey];
  } else {
    next[moduleKey] = role;
  }
  return next;
}
