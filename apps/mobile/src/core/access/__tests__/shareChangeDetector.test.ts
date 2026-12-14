import {
  detectShareChanges,
  resolveModuleAccess,
  resolveNativeSmsSpaceOwnerUid,
} from '../shareChangeDetector';
import type { MemberDoc } from '../types';

describe('detectShareChanges', () => {
  it('returns empty array on initial snapshot (previous is null)', () => {
    expect(
      detectShareChanges(null, {
        expenses: { ownerUid: 'owner-1', role: 'editor' },
      }),
    ).toEqual([]);
  });

  it('detects newly granted module share', () => {
    expect(
      detectShareChanges(
        {},
        {
          expenses: { ownerUid: 'owner-1', role: 'editor' },
        },
      ),
    ).toEqual([
      {
        moduleKey: 'expenses',
        kind: 'granted',
        previousRole: null,
        nextRole: 'editor',
        ownerUid: 'owner-1',
      },
    ]);
  });

  it('detects role changes (editor <-> viewer)', () => {
    expect(
      detectShareChanges(
        { expenses: { ownerUid: 'owner-1', role: 'editor' } },
        { expenses: { ownerUid: 'owner-1', role: 'viewer' } },
      ),
    ).toEqual([
      {
        moduleKey: 'expenses',
        kind: 'role_changed',
        previousRole: 'editor',
        nextRole: 'viewer',
        ownerUid: 'owner-1',
      },
    ]);
  });

  it('detects revoked module share', () => {
    expect(
      detectShareChanges({ expenses: { ownerUid: 'owner-1', role: 'viewer' } }, {}),
    ).toEqual([
      {
        moduleKey: 'expenses',
        kind: 'revoked',
        previousRole: 'viewer',
        nextRole: null,
        ownerUid: 'owner-1',
      },
    ]);
  });

  it('returns empty array when unchanged', () => {
    expect(
      detectShareChanges(
        { expenses: { ownerUid: 'owner-1', role: 'editor' } },
        { expenses: { ownerUid: 'owner-1', role: 'editor' } },
      ),
    ).toEqual([]);
  });
});

describe('resolveModuleAccess (ADR-0004 decoupled personal-by-default & peer sharing)', () => {
  const baseMember: MemberDoc = {
    uid: 'member-1',
    email: 'member@example.com',
    displayName: 'Member',
    photoUrl: null,
    status: 'active',
    sharedModules: {},
    invitedByUid: null,
    invitedAt: null,
    onboardedAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
  };

  it('grants owner permission in own space for Super-Admin even before member doc loads', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'owner-1',
        isOwner: true,
        member: null,
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'owner',
      spaceOwnerUid: 'owner-1',
      isSharedSpace: false,
    });
  });

  it('grants personal owner space by default to every active member when module is unshared', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: baseMember,
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'owner',
      spaceOwnerUid: 'member-1',
      isSharedSpace: false,
    });
  });

  it('marks sharer as shared-space owner with optional spaceName when at least one outgoing share is active', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: baseMember,
        moduleKey: 'expenses',
        outgoingShares: {
          expenses: { activeCount: 1, spaceName: 'Home Expenses' },
        },
      }),
    ).toEqual({
      permission: 'owner',
      spaceOwnerUid: 'member-1',
      isSharedSpace: true,
      spaceName: 'Home Expenses',
    });
  });

  it('resolves shared editor/viewer space when member has accepted a peer share', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: {
          ...baseMember,
          sharedModules: {
            expenses: {
              ownerUid: 'peer-2',
              role: 'viewer',
              ownerEmail: 'peer@example.com',
              shareInviteId: 'peer-2__expenses__member@example.com',
              spaceName: 'Family',
            },
          },
        },
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'viewer',
      spaceOwnerUid: 'peer-2',
      isSharedSpace: true,
      ownerEmail: 'peer@example.com',
      shareInviteId: 'peer-2__expenses__member@example.com',
      spaceName: 'Family',
    });
  });

  it('returns none when member is missing (non-owner) or revoked', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: null,
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'none',
      spaceOwnerUid: 'member-1',
      isSharedSpace: false,
    });

    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: {
          ...baseMember,
          status: 'revoked',
          sharedModules: {
            expenses: { ownerUid: 'owner-1', role: 'editor' },
          },
        },
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'none',
      spaceOwnerUid: 'member-1',
      isSharedSpace: false,
    });
  });
});

describe('resolveNativeSmsSpaceOwnerUid (BOW-11 background sync)', () => {
  it('preserves cached native pref while auth is initializing or access is loading/error', () => {
    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: true,
        hasUser: false,
        status: 'loading',
        expenseAccess: { permission: 'none', spaceOwnerUid: '', isSharedSpace: false },
      }),
    ).toBeUndefined();

    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'loading',
        expenseAccess: { permission: 'none', spaceOwnerUid: 'u1', isSharedSpace: false },
      }),
    ).toBeUndefined();

    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'error',
        expenseAccess: { permission: 'none', spaceOwnerUid: 'u1', isSharedSpace: false },
      }),
    ).toBeUndefined();
  });

  it('clears cached native pref when signed out, revoked, not-onboarded, or lacking access', () => {
    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: false,
        status: 'loading',
        expenseAccess: { permission: 'none', spaceOwnerUid: '', isSharedSpace: false },
      }),
    ).toBeNull();

    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'revoked',
        expenseAccess: { permission: 'none', spaceOwnerUid: 'u1', isSharedSpace: false },
      }),
    ).toBeNull();

    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'not-onboarded',
        expenseAccess: { permission: 'none', spaceOwnerUid: 'u1', isSharedSpace: false },
      }),
    ).toBeNull();

    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'active',
        expenseAccess: { permission: 'none', spaceOwnerUid: 'u1', isSharedSpace: false },
      }),
    ).toBeNull();
  });

  it('returns active spaceOwnerUid for owner, editor, and opt-in viewer', () => {
    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'active',
        expenseAccess: { permission: 'owner', spaceOwnerUid: 'owner-1', isSharedSpace: false },
      }),
    ).toBe('owner-1');

    expect(
      resolveNativeSmsSpaceOwnerUid({
        isInitializing: false,
        hasUser: true,
        status: 'active',
        expenseAccess: { permission: 'viewer', spaceOwnerUid: 'shared-owner-2', isSharedSpace: true },
      }),
    ).toBe('shared-owner-2');
  });
});
