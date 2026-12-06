import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
} from '@react-native-firebase/firestore';

import type { AuthUser } from '@/core/auth';
import { getFirebaseFirestore } from '@/core/firebase';

import { mapFirestoreError } from './firestoreError';
import {
  type InviteDoc,
  KNOWN_MODULES,
  type MemberDoc,
  type ModuleRolesMap,
  type SharedModulesMap,
} from './types';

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

export function normalizeSharedModulesMap(raw: unknown): SharedModulesMap {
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
          ...(typeof pointer.shareInviteId === 'string'
            ? { shareInviteId: pointer.shareInviteId }
            : {}),
          ...(typeof pointer.ownerEmail === 'string' ? { ownerEmail: pointer.ownerEmail } : {}),
          ...(typeof pointer.ownerDisplayName === 'string' &&
          pointer.ownerDisplayName.trim().length > 0
            ? { ownerDisplayName: pointer.ownerDisplayName.trim() }
            : {}),
          ...(typeof pointer.ownerPhotoUrl === 'string' && pointer.ownerPhotoUrl.trim().length > 0
            ? { ownerPhotoUrl: pointer.ownerPhotoUrl.trim() }
            : {}),
          ...(typeof pointer.spaceName === 'string' && pointer.spaceName.trim().length > 0
            ? { spaceName: pointer.spaceName.trim() }
            : {}),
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
    photoUrl: typeof raw.photoUrl === 'string' ? raw.photoUrl : null,
    status: raw.status === 'revoked' ? 'revoked' : 'active',
    sharedModules: normalizeSharedModulesMap(raw.sharedModules),
    invitedByUid: typeof raw.invitedByUid === 'string' ? raw.invitedByUid : null,
    invitedAt: typeof raw.invitedAt === 'string' ? raw.invitedAt : null,
    onboardedAt: typeof raw.onboardedAt === 'string' ? raw.onboardedAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function parseInviteDoc(emailLower: string, raw: Record<string, unknown>): InviteDoc {
  return {
    emailLower: typeof raw.emailLower === 'string' ? raw.emailLower : emailLower,
    invitedByUid: typeof raw.invitedByUid === 'string' ? raw.invitedByUid : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function sharedModulesEqual(a: SharedModulesMap, b: SharedModulesMap): boolean {
  for (const key of KNOWN_MODULES) {
    const left = a[key];
    const right = b[key];
    if (!left && !right) {
      continue;
    }
    if (!left || !right) {
      return false;
    }
    if (
      left.ownerUid !== right.ownerUid ||
      left.role !== right.role ||
      left.shareInviteId !== right.shareInviteId ||
      left.spaceName !== right.spaceName
    ) {
      return false;
    }
  }
  return true;
}

export type ResolveAccessResult =
  | { status: 'active'; member: MemberDoc }
  | { status: 'revoked'; member: MemberDoc }
  | { status: 'not-onboarded' };

export const inviteRepository = {
  /**
   * Resolves app onboarding status and reconciles active shared-module pointers against
   * authoritative `users/{ownerUid}/moduleGrants/{uid}` docs (ADR-0004):
   * 1. Reads `members/{uid}`. If active, verifies any active `sharedModules` pointers against live grants.
   * 2. If missing and caller is `ownerUid`, initializes Super-Admin's member doc.
   * 3. Otherwise checks `invites/{emailLower}` and atomically creates `members/{uid}` + deletes `invites/{emailLower}`.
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
        if (member.status === 'revoked') {
          return { status: 'revoked', member };
        }

        const reconciled: SharedModulesMap = {};
        for (const moduleKey of KNOWN_MODULES) {
          const pointer = member.sharedModules[moduleKey];
          if (!pointer) {
            continue;
          }
          if (pointer.ownerUid === user.uid) {
            continue;
          }
          const grantRef = doc(db, 'users', pointer.ownerUid, 'moduleGrants', user.uid);
          const grantSnap = await getDoc(grantRef);
          if (!grantSnap.exists()) {
            continue;
          }
          const grantData = grantSnap.data() as Record<string, unknown>;
          const grantDisplayName =
            typeof grantData.displayName === 'string' ? grantData.displayName : null;
          const grantPhotoUrl =
            typeof grantData.photoUrl === 'string' ? grantData.photoUrl : null;
          const syncedDisplayName = user.displayName ?? grantDisplayName;
          const syncedPhotoUrl = user.photoUrl ?? grantPhotoUrl;
          if (syncedDisplayName !== grantDisplayName || syncedPhotoUrl !== grantPhotoUrl) {
            try {
              await updateDoc(grantRef, {
                displayName: syncedDisplayName,
                photoUrl: syncedPhotoUrl,
                updatedAt: now,
              });
            } catch {
              // Non-blocking profile backfill on shared grant.
            }
          }
          const grantModules = normalizeModulesMap(grantData.modules);
          const grantSpaceNames =
            typeof grantData.spaceNames === 'object' && grantData.spaceNames !== null
              ? (grantData.spaceNames as Record<string, unknown>)
              : null;
          const liveSpaceName =
            grantSpaceNames && typeof grantSpaceNames[moduleKey] === 'string'
              ? (grantSpaceNames[moduleKey] as string).trim()
              : undefined;
          const liveRole = grantModules[moduleKey];
          if (liveRole === 'viewer' || liveRole === 'editor') {
            const nextPointer = {
              ...pointer,
              role: liveRole,
            };
            if (liveSpaceName) {
              nextPointer.spaceName = liveSpaceName;
            } else if (grantSpaceNames && moduleKey in grantSpaceNames) {
              delete nextPointer.spaceName;
            }
            reconciled[moduleKey] = nextPointer;
          }
        }

        const nextDisplayName = user.displayName ?? member.displayName;
        const nextPhotoUrl = user.photoUrl ?? member.photoUrl;
        const profileChanged =
          nextDisplayName !== member.displayName || nextPhotoUrl !== member.photoUrl;
        const sharesChanged = !sharedModulesEqual(member.sharedModules, reconciled);

        if (sharesChanged || profileChanged) {
          await updateDoc(memberRef, {
            displayName: nextDisplayName,
            photoUrl: nextPhotoUrl,
            sharedModules: reconciled,
            updatedAt: now,
          });
          return {
            status: 'active',
            member: {
              ...member,
              displayName: nextDisplayName,
              photoUrl: nextPhotoUrl,
              sharedModules: reconciled,
              updatedAt: now,
            },
          };
        }

        return { status: 'active', member };
      }

      if (user.uid === ownerUid) {
        const ownerMember: MemberDoc = {
          uid: user.uid,
          email: emailLower,
          displayName: user.displayName,
          photoUrl: user.photoUrl,
          status: 'active',
          sharedModules: {},
          invitedByUid: null,
          invitedAt: null,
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
      const newMember: MemberDoc = {
        uid: user.uid,
        email: emailLower,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
        status: 'active',
        sharedModules: {},
        invitedByUid: invite.invitedByUid,
        invitedAt: invite.createdAt,
        onboardedAt: now,
        updatedAt: now,
      };

      const batch = writeBatch(db);
      batch.set(memberRef, newMember);
      batch.delete(inviteRef);
      await batch.commit();

      return { status: 'active', member: newMember };
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to verify onboarding and account access.');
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

  async upsertInvite(params: { email: string; ownerUid: string }): Promise<InviteDoc> {
    const db = getFirebaseFirestore();
    const emailLower = params.email.trim().toLowerCase();
    const now = new Date().toISOString();
    const invite: InviteDoc = {
      emailLower,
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

  async revokeMember(params: { ownerUid: string; member: MemberDoc }): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'members', params.member.uid), {
        uid: params.member.uid,
        email: params.member.email,
        displayName: params.member.displayName,
        photoUrl: params.member.photoUrl,
        status: 'revoked',
        sharedModules: {},
        invitedByUid: params.member.invitedByUid,
        invitedAt: params.member.invitedAt,
        onboardedAt: params.member.onboardedAt,
        updatedAt: now,
      });
      batch.delete(doc(db, 'users', params.ownerUid, 'moduleGrants', params.member.uid));
      batch.delete(doc(db, 'invites', params.member.email.trim().toLowerCase()));
      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to revoke member access.');
    }
  },

  async restoreMember(member: MemberDoc): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();

    try {
      await setDoc(doc(db, 'members', member.uid), {
        uid: member.uid,
        email: member.email,
        displayName: member.displayName,
        photoUrl: member.photoUrl,
        status: 'active',
        sharedModules: {},
        invitedByUid: member.invitedByUid,
        invitedAt: member.invitedAt,
        onboardedAt: member.onboardedAt,
        updatedAt: now,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to restore member access.');
    }
  },
};
