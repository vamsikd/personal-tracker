import { detectShareChanges, resolveModuleAccess } from '../shareChangeDetector';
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

describe('resolveModuleAccess', () => {
  const baseMember: MemberDoc = {
    uid: 'member-1',
    email: 'member@example.com',
    displayName: 'Member',
    status: 'active',
    isolatedSpace: false,
    sharedModules: {},
    onboardedAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
  };

  it('grants owner permission in own space for OWNER_UID', () => {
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

  it('resolves shared editor/viewer space for granted family member', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: {
          ...baseMember,
          sharedModules: {
            expenses: { ownerUid: 'owner-1', role: 'viewer' },
          },
        },
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'viewer',
      spaceOwnerUid: 'owner-1',
      isSharedSpace: true,
    });
  });

  it('returns none when module is not granted or member is revoked', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-1',
        isOwner: false,
        member: baseMember,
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

  it('allows isolated onboarded member access to their own space', () => {
    expect(
      resolveModuleAccess({
        callerUid: 'member-2',
        isOwner: false,
        member: {
          ...baseMember,
          uid: 'member-2',
          isolatedSpace: true,
        },
        moduleKey: 'expenses',
      }),
    ).toEqual({
      permission: 'owner',
      spaceOwnerUid: 'member-2',
      isSharedSpace: false,
    });
  });
});
