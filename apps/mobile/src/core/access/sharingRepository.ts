import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';

import type { AuthUser } from '@/core/auth';
import { RepositoryError } from '@/core/domain';
import { getFirebaseFirestore } from '@/core/firebase';

import { mapFirestoreError } from './firestoreError';
import {
  KNOWN_MODULES,
  type MemberDoc,
  MODULE_LABELS,
  type ModuleKey,
  type ModuleRolesMap,
  type SharedModuleMemberEntry,
  type SharedModulesMap,
  type ShareInviteDoc,
  type ShareInviteStatus,
  type ShareRole,
} from './types';

export function buildShareInviteId(
  fromUid: string,
  moduleKey: ModuleKey,
  toEmailLower: string,
): string {
  return `${fromUid}__${moduleKey}__${toEmailLower.trim().toLowerCase()}`;
}

function isKnownModuleKey(value: unknown): value is ModuleKey {
  return typeof value === 'string' && (KNOWN_MODULES as readonly string[]).includes(value);
}

function isShareRole(value: unknown): value is ShareRole {
  return value === 'viewer' || value === 'editor';
}

function isShareInviteStatus(value: unknown): value is ShareInviteStatus {
  return (
    value === 'pending' || value === 'accepted' || value === 'declined' || value === 'revoked'
  );
}

function normalizeSpaceName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().slice(0, 40);
  return trimmed.length > 0 ? trimmed : null;
}

function parseShareInviteDoc(id: string, raw: Record<string, unknown>): ShareInviteDoc | null {
  if (!isKnownModuleKey(raw.moduleKey) || !isShareRole(raw.role) || !isShareInviteStatus(raw.status)) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' ? raw.id : id,
    fromUid: typeof raw.fromUid === 'string' ? raw.fromUid : '',
    fromEmail: typeof raw.fromEmail === 'string' ? raw.fromEmail : '',
    fromDisplayName: typeof raw.fromDisplayName === 'string' ? raw.fromDisplayName : null,
    fromPhotoUrl: typeof raw.fromPhotoUrl === 'string' ? raw.fromPhotoUrl : null,
    toEmailLower: typeof raw.toEmailLower === 'string' ? raw.toEmailLower : '',
    toUid: typeof raw.toUid === 'string' ? raw.toUid : null,
    toDisplayName: typeof raw.toDisplayName === 'string' ? raw.toDisplayName : null,
    toPhotoUrl: typeof raw.toPhotoUrl === 'string' ? raw.toPhotoUrl : null,
    moduleKey: raw.moduleKey,
    role: raw.role,
    spaceName: normalizeSpaceName(raw.spaceName),
    status: raw.status,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function normalizeModulesMap(raw: unknown): ModuleRolesMap {
  const result: ModuleRolesMap = {};
  if (typeof raw !== 'object' || raw === null) {
    return result;
  }
  const record = raw as Record<string, unknown>;
  for (const key of KNOWN_MODULES) {
    const role = record[key];
    if (isShareRole(role)) {
      result[key] = role;
    }
  }
  return result;
}

export const sharingRepository = {
  async listIncomingShareInvites(userEmail: string): Promise<ShareInviteDoc[]> {
    const db = getFirebaseFirestore();
    const emailLower = userEmail.trim().toLowerCase();
    try {
      const snap = await getDocs(
        query(collection(db, 'shareInvites'), where('toEmailLower', '==', emailLower)),
      );
      return snap.docs
        .map((d) => parseShareInviteDoc(d.id, d.data() as Record<string, unknown>))
        .filter((item): item is ShareInviteDoc => item !== null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load incoming module shares.');
    }
  },

  async listModuleGrantMembers(
    spaceOwnerUid: string,
    moduleKey: ModuleKey,
  ): Promise<SharedModuleMemberEntry[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'moduleGrants'));
      const members: SharedModuleMemberEntry[] = [];
      for (const docSnap of snap.docs) {
        const data = docSnap.data() as Record<string, unknown>;
        const modules = normalizeModulesMap(data.modules);
        const role = modules[moduleKey];
        if (role === 'viewer' || role === 'editor') {
          members.push({
            uid: typeof data.granteeUid === 'string' ? data.granteeUid : docSnap.id,
            email: typeof data.email === 'string' ? data.email : docSnap.id,
            displayName: typeof data.displayName === 'string' ? data.displayName : null,
            photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : null,
            role,
          });
        }
      }
      return members.sort((a, b) =>
        (a.displayName ?? a.email).localeCompare(b.displayName ?? b.email),
      );
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load shared module members.');
    }
  },

  async listOutgoingShareInvites(userUid: string): Promise<ShareInviteDoc[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(
        query(collection(db, 'shareInvites'), where('fromUid', '==', userUid)),
      );
      return snap.docs
        .map((d) => parseShareInviteDoc(d.id, d.data() as Record<string, unknown>))
        .filter((item): item is ShareInviteDoc => item !== null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load modules you have shared.');
    }
  },

  async sendShareInvite(params: {
    fromUser: AuthUser;
    toEmail: string;
    moduleKey: ModuleKey;
    role: ShareRole;
    spaceName?: string;
  }): Promise<ShareInviteDoc> {
    const db = getFirebaseFirestore();
    const fromEmailLower = params.fromUser.email.trim().toLowerCase();
    const toEmailLower = params.toEmail.trim().toLowerCase();
    const spaceName = normalizeSpaceName(params.spaceName);

    if (toEmailLower === fromEmailLower) {
      throw new RepositoryError('validation', 'You cannot share a module with yourself.');
    }

    const shareId = buildShareInviteId(params.fromUser.uid, params.moduleKey, toEmailLower);
    const shareRef = doc(db, 'shareInvites', shareId);
    const now = new Date().toISOString();

    try {
      const existingSnap = await getDoc(shareRef);
      if (existingSnap.exists()) {
        const existing = parseShareInviteDoc(
          existingSnap.id,
          existingSnap.data() as Record<string, unknown>,
        );
        if (existing?.status === 'accepted') {
          throw new RepositoryError(
            'validation',
            `${MODULE_LABELS[params.moduleKey]} is already shared with ${toEmailLower}. Change their role below instead.`,
          );
        }
        if (existing?.status === 'pending') {
          await updateDoc(shareRef, {
            role: params.role,
            spaceName,
            fromDisplayName: params.fromUser.displayName,
            fromPhotoUrl: params.fromUser.photoUrl,
            updatedAt: now,
          });
          return {
            ...existing,
            role: params.role,
            spaceName,
            fromDisplayName: params.fromUser.displayName,
            fromPhotoUrl: params.fromUser.photoUrl,
            updatedAt: now,
          };
        }
        if (existing && (existing.status === 'declined' || existing.status === 'revoked')) {
          await updateDoc(shareRef, {
            role: params.role,
            spaceName,
            fromDisplayName: params.fromUser.displayName,
            fromPhotoUrl: params.fromUser.photoUrl,
            status: 'pending',
            toUid: null,
            toDisplayName: null,
            toPhotoUrl: null,
            updatedAt: now,
          });
          return {
            ...existing,
            role: params.role,
            spaceName,
            fromDisplayName: params.fromUser.displayName,
            fromPhotoUrl: params.fromUser.photoUrl,
            status: 'pending',
            toUid: null,
            toDisplayName: null,
            toPhotoUrl: null,
            updatedAt: now,
          };
        }
      }

      const invite: ShareInviteDoc = {
        id: shareId,
        fromUid: params.fromUser.uid,
        fromEmail: fromEmailLower,
        fromDisplayName: params.fromUser.displayName,
        fromPhotoUrl: params.fromUser.photoUrl,
        toEmailLower,
        toUid: null,
        toDisplayName: null,
        toPhotoUrl: null,
        moduleKey: params.moduleKey,
        role: params.role,
        spaceName,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(shareRef, invite);
      return invite;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to share module right now.');
    }
  },

  /**
   * Atomically accepts a pending share offer:
   * 1. Marks `/shareInvites/{id}` as `'accepted'` with `toUid`.
   * 2. Creates/updates `/users/{fromUid}/moduleGrants/{callerUid}` (verified by rules against the offer).
   * 3. Updates caller's `/members/{callerUid}.sharedModules`.
   */
  async acceptShareInvite(params: {
    user: AuthUser;
    member: MemberDoc;
    invite: ShareInviteDoc;
  }): Promise<SharedModulesMap> {
    const existingPointer = params.member.sharedModules[params.invite.moduleKey];
    if (existingPointer && existingPointer.ownerUid !== params.invite.fromUid) {
      throw new RepositoryError(
        'validation',
        `Leave your current shared ${MODULE_LABELS[params.invite.moduleKey]} before accepting a new share.`,
      );
    }

    const db = getFirebaseFirestore();
    const emailLower = params.user.email.trim().toLowerCase();
    const now = new Date().toISOString();

    const shareRef = doc(db, 'shareInvites', params.invite.id);
    const grantRef = doc(db, 'users', params.invite.fromUid, 'moduleGrants', params.user.uid);
    const memberRef = doc(db, 'members', params.user.uid);

    try {
      const grantSnap = await getDoc(grantRef);
      const grantData = grantSnap.exists() ? (grantSnap.data() as Record<string, unknown>) : null;
      const existingModules = grantData ? normalizeModulesMap(grantData.modules) : {};
      const existingSpaceNames =
        grantData && typeof grantData.spaceNames === 'object' && grantData.spaceNames !== null
          ? ({ ...(grantData.spaceNames as Record<string, string | null>) } as Record<
              string,
              string | null
            >)
          : {};
      const nextGrantModules: ModuleRolesMap = {
        ...existingModules,
        [params.invite.moduleKey]: params.invite.role,
      };
      existingSpaceNames[params.invite.moduleKey] = params.invite.spaceName;

      const nextSharedModules: SharedModulesMap = {
        ...params.member.sharedModules,
        [params.invite.moduleKey]: {
          ownerUid: params.invite.fromUid,
          role: params.invite.role,
          shareInviteId: params.invite.id,
          ownerEmail: params.invite.fromEmail,
          ...(params.invite.fromDisplayName
            ? { ownerDisplayName: params.invite.fromDisplayName }
            : {}),
          ...(params.invite.fromPhotoUrl ? { ownerPhotoUrl: params.invite.fromPhotoUrl } : {}),
          ...(params.invite.spaceName ? { spaceName: params.invite.spaceName } : {}),
        },
      };

      const batch = writeBatch(db);
      batch.update(shareRef, {
        status: 'accepted',
        toUid: params.user.uid,
        toDisplayName: params.user.displayName,
        toPhotoUrl: params.user.photoUrl,
        updatedAt: now,
      });

      if (grantSnap.exists()) {
        batch.update(grantRef, {
          displayName: params.user.displayName,
          photoUrl: params.user.photoUrl,
          modules: nextGrantModules,
          spaceNames: existingSpaceNames,
          updatedAt: now,
        });
      } else {
        batch.set(grantRef, {
          granteeUid: params.user.uid,
          email: emailLower,
          displayName: params.user.displayName,
          photoUrl: params.user.photoUrl,
          modules: nextGrantModules,
          spaceNames: existingSpaceNames,
          grantedByUid: params.invite.fromUid,
          createdAt: now,
          updatedAt: now,
        });
      }

      batch.update(memberRef, {
        sharedModules: nextSharedModules,
        updatedAt: now,
      });

      await batch.commit();
      return nextSharedModules;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to accept shared module.');
    }
  },

  async declineShareInvite(params: { user: AuthUser; invite: ShareInviteDoc }): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'shareInvites', params.invite.id), {
        status: 'declined',
        toUid: params.user.uid,
        updatedAt: now,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to decline share invite.');
    }
  },

  async updateOutgoingShareRole(params: {
    ownerUid: string;
    invite: ShareInviteDoc;
    role: ShareRole;
  }): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shareInvites', params.invite.id), {
        role: params.role,
        updatedAt: now,
      });

      if (params.invite.status === 'accepted' && params.invite.toUid) {
        const grantRef = doc(db, 'users', params.ownerUid, 'moduleGrants', params.invite.toUid);
        const grantSnap = await getDoc(grantRef);
        const existingModules = grantSnap.exists()
          ? normalizeModulesMap((grantSnap.data() as Record<string, unknown>).modules)
          : {};
        batch.set(
          grantRef,
          {
            granteeUid: params.invite.toUid,
            email: params.invite.toEmailLower,
            modules: {
              ...existingModules,
              [params.invite.moduleKey]: params.role,
            },
            grantedByUid: params.ownerUid,
            createdAt: grantSnap.exists()
              ? ((grantSnap.data() as Record<string, unknown>).createdAt ?? now)
              : now,
            updatedAt: now,
          },
          { merge: true },
        );
      }

      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to update shared module role.');
    }
  },

  async updateOutgoingSpaceName(params: {
    ownerUid: string;
    invites: ShareInviteDoc[];
    moduleKey: ModuleKey;
    spaceName: string;
  }): Promise<string | null> {
    const db = getFirebaseFirestore();
    const normalized = normalizeSpaceName(params.spaceName);
    const now = new Date().toISOString();
    const targetInvites = params.invites.filter(
      (item) =>
        item.moduleKey === params.moduleKey &&
        (item.status === 'pending' || item.status === 'accepted'),
    );

    if (targetInvites.length === 0) {
      return normalized;
    }

    try {
      const batch = writeBatch(db);
      for (const invite of targetInvites) {
        batch.update(doc(db, 'shareInvites', invite.id), {
          spaceName: normalized,
          updatedAt: now,
        });

        if (invite.status === 'accepted' && invite.toUid) {
          const grantRef = doc(db, 'users', params.ownerUid, 'moduleGrants', invite.toUid);
          const grantSnap = await getDoc(grantRef);
          if (grantSnap.exists()) {
            const grantData = grantSnap.data() as Record<string, unknown>;
            const nextSpaceNames =
              typeof grantData.spaceNames === 'object' && grantData.spaceNames !== null
                ? { ...(grantData.spaceNames as Record<string, string | null>) }
                : {};
            nextSpaceNames[params.moduleKey] = normalized;
            batch.update(grantRef, {
              spaceNames: nextSpaceNames,
              updatedAt: now,
            });
          }
        }
      }

      await batch.commit();
      return normalized;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to update shared space name.');
    }
  },

  async revokeOutgoingShare(params: { ownerUid: string; invite: ShareInviteDoc }): Promise<void> {
    const db = getFirebaseFirestore();
    const now = new Date().toISOString();

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'shareInvites', params.invite.id), {
        status: 'revoked',
        updatedAt: now,
      });

      if (params.invite.toUid) {
        const grantRef = doc(db, 'users', params.ownerUid, 'moduleGrants', params.invite.toUid);
        const grantSnap = await getDoc(grantRef);
        if (grantSnap.exists()) {
          const remaining = normalizeModulesMap((grantSnap.data() as Record<string, unknown>).modules);
          delete remaining[params.invite.moduleKey];
          if (Object.keys(remaining).length === 0) {
            batch.delete(grantRef);
          } else {
            batch.update(grantRef, {
              modules: remaining,
              updatedAt: now,
            });
          }
        }
      }

      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to revoke shared module access.');
    }
  },

  async leaveSharedModule(params: {
    user: AuthUser;
    member: MemberDoc;
    moduleKey: ModuleKey;
  }): Promise<SharedModulesMap> {
    const pointer = params.member.sharedModules[params.moduleKey];
    if (!pointer) {
      return params.member.sharedModules;
    }

    const db = getFirebaseFirestore();
    const now = new Date().toISOString();
    const grantRef = doc(db, 'users', pointer.ownerUid, 'moduleGrants', params.user.uid);
    const memberRef = doc(db, 'members', params.user.uid);
    const nextSharedModules: SharedModulesMap = { ...params.member.sharedModules };
    delete nextSharedModules[params.moduleKey];

    try {
      const grantSnap = await getDoc(grantRef);
      const batch = writeBatch(db);

      if (grantSnap.exists()) {
        const remaining = normalizeModulesMap((grantSnap.data() as Record<string, unknown>).modules);
        delete remaining[params.moduleKey];
        if (Object.keys(remaining).length === 0) {
          batch.delete(grantRef);
        } else {
          batch.update(grantRef, {
            modules: remaining,
            updatedAt: now,
          });
        }
      }

      if (pointer.shareInviteId) {
        const shareRef = doc(db, 'shareInvites', pointer.shareInviteId);
        const shareSnap = await getDoc(shareRef);
        if (shareSnap.exists()) {
          const shareData = shareSnap.data() as Record<string, unknown>;
          if (shareData.status === 'accepted') {
            batch.update(shareRef, {
              status: 'revoked',
              updatedAt: now,
            });
          }
        }
      }

      batch.update(memberRef, {
        sharedModules: nextSharedModules,
        updatedAt: now,
      });

      await batch.commit();
      return nextSharedModules;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to leave shared module.');
    }
  },
};
