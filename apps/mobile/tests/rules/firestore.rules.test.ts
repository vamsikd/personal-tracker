import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const RULES_PATH = path.resolve(__dirname, '../../firestore.rules');
const RULES_SOURCE = readFileSync(RULES_PATH, 'utf8');
const OWNER_UID_MATCH = /function ownerUid\(\)\s*\{\s*return '([^']+)';/.exec(RULES_SOURCE);
const OWNER_UID = OWNER_UID_MATCH?.[1] ?? 'REPLACE_WITH_OWNER_UID';

const OWNER_EMAIL = 'owner@example.test';
const ALICE_UID = 'alice-uid-1';
const ALICE_EMAIL = 'alice@example.test';
const BOB_UID = 'bob-uid-1';
const BOB_EMAIL = 'bob@example.test';
const CHARLIE_UID = 'charlie-uid-1';
const CHARLIE_EMAIL = 'charlie@example.test';
const REVOKED_UID = 'revoked-uid-1';
const REVOKED_EMAIL = 'revoked@example.test';
const UNINVITED_UID = 'stranger-uid-1';
const UNINVITED_EMAIL = 'stranger@example.test';

const NOW = '2026-12-06T10:00:00.000Z';

function makeExpense(id: string, createdByUid: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    createdByUid,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: 1,
    amountPaise: 25000,
    type: 'expense',
    categoryId: 'cat_groceries',
    categoryName: 'Groceries',
    merchant: 'BigBasket',
    notes: 'Weekly groceries',
    transactionDate: '2026-12-06',
    paymentSourceId: 'src_upi',
    paymentSourceName: 'UPI',
    sourceType: 'upi',
    cardLastFour: null,
    entryMethod: 'manual',
    smsMessageHash: null,
    ...overrides,
  };
}

function makeMember(
  uid: string,
  email: string,
  status: 'active' | 'revoked' = 'active',
  audit: { invitedByUid: string | null; invitedAt: string | null } = {
    invitedByUid: OWNER_UID,
    invitedAt: NOW,
  },
) {
  return {
    uid,
    email,
    displayName: uid,
    status,
    sharedModules: {},
    invitedByUid: audit.invitedByUid,
    invitedAt: audit.invitedAt,
    onboardedAt: NOW,
    updatedAt: NOW,
  };
}

function shareInviteId(fromUid: string, moduleKey: string, toEmailLower: string) {
  return `${fromUid}__${moduleKey}__${toEmailLower}`;
}

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'personal-tracker-rules-test',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: RULES_SOURCE,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

function authedDb(uid: string, email: string, emailVerified = true) {
  return testEnv
    .authenticatedContext(uid, {
      email,
      email_verified: emailVerified,
    })
    .firestore();
}

describe('firestore.rules (ADR-0004 decoupled invites & peer-to-peer module sharing)', () => {
  it('hard-denies unauthenticated and unverified users everywhere', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'invites', UNINVITED_EMAIL)));
    await assertFails(getDoc(doc(anonDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertFails(getDocs(collection(anonDb, 'shareInvites')));

    const unverifiedDb = authedDb(OWNER_UID, OWNER_EMAIL, false);
    await assertFails(getDoc(doc(unverifiedDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
  });

  it('hard-denies uninvited users from listing invites, activating membership, or reading/writing data', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'invites', ALICE_EMAIL), {
        emailLower: ALICE_EMAIL,
        invitedByUid: OWNER_UID,
        createdAt: NOW,
      });
      await setDoc(doc(db, 'users', OWNER_UID, 'expenses', 'exp-1'), makeExpense('exp-1', OWNER_UID));
    });

    const strangerDb = authedDb(UNINVITED_UID, UNINVITED_EMAIL);

    // Self invite lookup succeeds (returns missing doc); reading others or listing fails
    await assertSucceeds(getDoc(doc(strangerDb, 'invites', UNINVITED_EMAIL)));
    await assertFails(getDoc(doc(strangerDb, 'invites', ALICE_EMAIL)));
    await assertFails(getDocs(collection(strangerDb, 'invites')));

    // Cannot self-activate without an invite
    await assertFails(setDoc(doc(strangerDb, 'members', UNINVITED_UID), makeMember(UNINVITED_UID, UNINVITED_EMAIL)));

    // Cannot read or write any expenses
    await assertFails(getDoc(doc(strangerDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertFails(
      setDoc(
        doc(strangerDb, 'users', UNINVITED_UID, 'expenses', 'exp-self'),
        makeExpense('exp-self', UNINVITED_UID),
      ),
    );
  });

  it('restricts /invites management to Super-Admin and atomically deletes invite on first sign-in', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);

    // Super-Admin writes pure app allowlist invite (no modules)
    await assertSucceeds(
      setDoc(doc(ownerDb, 'invites', ALICE_EMAIL), {
        emailLower: ALICE_EMAIL,
        invitedByUid: OWNER_UID,
        createdAt: NOW,
      }),
    );

    const aliceDb = authedDb(ALICE_UID, ALICE_EMAIL);

    // Deleting invite WITHOUT creating active member doc MUST fail
    await assertFails(deleteDoc(doc(aliceDb, 'invites', ALICE_EMAIL)));

    // Forging invitedAt audit timestamp during activation MUST fail
    const forgedBatch = writeBatch(aliceDb);
    forgedBatch.set(
      doc(aliceDb, 'members', ALICE_UID),
      makeMember(ALICE_UID, ALICE_EMAIL, 'active', {
        invitedByUid: OWNER_UID,
        invitedAt: '2020-01-01T00:00:00.000Z',
      }),
    );
    forgedBatch.delete(doc(aliceDb, 'invites', ALICE_EMAIL));
    await assertFails(forgedBatch.commit());

    // Atomic activation copying invite audit fields to members/{uid} AND deleting invites/{email} succeeds
    const activationBatch = writeBatch(aliceDb);
    activationBatch.set(doc(aliceDb, 'members', ALICE_UID), makeMember(ALICE_UID, ALICE_EMAIL));
    activationBatch.delete(doc(aliceDb, 'invites', ALICE_EMAIL));
    await assertSucceeds(activationBatch.commit());

    // Invite is now gone
    const inviteAfter = await getDoc(doc(ownerDb, 'invites', ALICE_EMAIL));
    expect(inviteAfter.exists()).toBe(false);

    // Active non-admin member CANNOT create/list/delete app invites or list other members
    await assertFails(
      setDoc(doc(aliceDb, 'invites', BOB_EMAIL), {
        emailLower: BOB_EMAIL,
        invitedByUid: ALICE_UID,
        createdAt: NOW,
      }),
    );
    await assertFails(getDocs(collection(aliceDb, 'invites')));
    await assertFails(getDocs(collection(aliceDb, 'members')));

    // Active member automatically owns their own independent expenses space
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users', ALICE_UID, 'expenses', 'exp-a1'), makeExpense('exp-a1', ALICE_UID)),
    );
    await assertSucceeds(deleteDoc(doc(aliceDb, 'users', ALICE_UID, 'expenses', 'exp-a1')));
    // Cannot read owner's expenses without a share
    await assertFails(getDoc(doc(aliceDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
  });

  it('supports peer-to-peer share offer, opt-in accept, tamper rejection, editor/viewer enforcement, and leave', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);
    await assertSucceeds(setDoc(doc(ownerDb, 'members', ALICE_UID), makeMember(ALICE_UID, ALICE_EMAIL)));
    await assertSucceeds(setDoc(doc(ownerDb, 'members', BOB_UID), makeMember(BOB_UID, BOB_EMAIL)));
    await assertSucceeds(setDoc(doc(ownerDb, 'members', CHARLIE_UID), makeMember(CHARLIE_UID, CHARLIE_EMAIL)));

    const aliceDb = authedDb(ALICE_UID, ALICE_EMAIL);
    const bobDb = authedDb(BOB_UID, BOB_EMAIL);
    const charlieDb = authedDb(CHARLIE_UID, CHARLIE_EMAIL);

    // Alice creates an expense in her own space
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users', ALICE_UID, 'expenses', 'exp-1'), makeExpense('exp-1', ALICE_UID)),
    );

    // Alice cannot self-share
    await assertFails(
      setDoc(doc(aliceDb, 'shareInvites', shareInviteId(ALICE_UID, 'expenses', ALICE_EMAIL)), {
        id: shareInviteId(ALICE_UID, 'expenses', ALICE_EMAIL),
        fromUid: ALICE_UID,
        fromEmail: ALICE_EMAIL,
        fromDisplayName: 'Alice',
        toEmailLower: ALICE_EMAIL,
        toUid: null,
        moduleKey: 'expenses',
        role: 'editor',
        status: 'pending',
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    // Alice offers Expenses (viewer) to Bob
    const bobShareId = shareInviteId(ALICE_UID, 'expenses', BOB_EMAIL);
    await assertSucceeds(
      setDoc(doc(aliceDb, 'shareInvites', bobShareId), {
        id: bobShareId,
        fromUid: ALICE_UID,
        fromEmail: ALICE_EMAIL,
        fromDisplayName: 'Alice',
        toEmailLower: BOB_EMAIL,
        toUid: null,
        moduleKey: 'expenses',
        role: 'viewer',
        spaceName: 'Home Expenses',
        status: 'pending',
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    // Recipient cannot tamper with spaceName when accepting
    await assertFails(
      updateDoc(doc(bobDb, 'shareInvites', bobShareId), {
        status: 'accepted',
        toUid: BOB_UID,
        spaceName: 'Tampered Name',
        updatedAt: NOW,
      }),
    );

    // Charlie cannot see Alice -> Bob share invite
    await assertFails(getDoc(doc(charlieDb, 'shareInvites', bobShareId)));

    // Bob queries his incoming share invites
    const bobIncoming = await assertSucceeds(
      getDocs(query(collection(bobDb, 'shareInvites'), where('toEmailLower', '==', BOB_EMAIL))),
    );
    expect(bobIncoming.size).toBe(1);

    // Bob CANNOT escalate viewer -> editor while accepting
    const forgedBatch = writeBatch(bobDb);
    forgedBatch.update(doc(bobDb, 'shareInvites', bobShareId), {
      status: 'accepted',
      toUid: BOB_UID,
      updatedAt: NOW,
    });
    forgedBatch.set(doc(bobDb, 'users', ALICE_UID, 'moduleGrants', BOB_UID), {
      granteeUid: BOB_UID,
      email: BOB_EMAIL,
      modules: { expenses: 'editor' },
      grantedByUid: ALICE_UID,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await assertFails(forgedBatch.commit());

    // Bob accepts with the exact offered 'viewer' role
    const acceptBatch = writeBatch(bobDb);
    acceptBatch.update(doc(bobDb, 'shareInvites', bobShareId), {
      status: 'accepted',
      toUid: BOB_UID,
      updatedAt: NOW,
    });
    acceptBatch.set(doc(bobDb, 'users', ALICE_UID, 'moduleGrants', BOB_UID), {
      granteeUid: BOB_UID,
      email: BOB_EMAIL,
      modules: { expenses: 'viewer' },
      grantedByUid: ALICE_UID,
      createdAt: NOW,
      updatedAt: NOW,
    });
    acceptBatch.update(doc(bobDb, 'members', BOB_UID), {
      sharedModules: {
        expenses: { ownerUid: ALICE_UID, role: 'viewer', shareInviteId: bobShareId },
      },
      updatedAt: NOW,
    });
    await assertSucceeds(acceptBatch.commit());

    // Bob (viewer) can read Alice's expense and list moduleGrants roster, but CANNOT write expenses or edit grants
    await assertSucceeds(getDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-1')));
    await assertSucceeds(getDocs(collection(bobDb, 'users', ALICE_UID, 'moduleGrants')));
    // Unrelated Charlie CANNOT list Alice's moduleGrants roster
    await assertFails(getDocs(collection(charlieDb, 'users', ALICE_UID, 'moduleGrants')));
    await assertFails(
      setDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-2'), makeExpense('exp-2', BOB_UID)),
    );

    // Alice upgrades Bob from viewer -> editor and updates the space display name
    const upgradeBatch = writeBatch(aliceDb);
    upgradeBatch.update(doc(aliceDb, 'users', ALICE_UID, 'moduleGrants', BOB_UID), {
      modules: { expenses: 'editor' },
      spaceNames: { expenses: 'Family Budget' },
      updatedAt: NOW,
    });
    upgradeBatch.update(doc(aliceDb, 'shareInvites', bobShareId), {
      role: 'editor',
      spaceName: 'Family Budget',
      updatedAt: NOW,
    });
    await assertSucceeds(upgradeBatch.commit());

    // Bob (editor) can now create and soft-delete, but cannot spoof createdByUid or hard-delete
    await assertSucceeds(
      setDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-2'), makeExpense('exp-2', BOB_UID)),
    );
    await assertSucceeds(
      updateDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-2'), {
        deletedAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertFails(
      setDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-spoof'), makeExpense('exp-spoof', ALICE_UID)),
    );
    await assertFails(deleteDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-2')));

    // Bob leaves the share atomically
    const leaveBatch = writeBatch(bobDb);
    leaveBatch.delete(doc(bobDb, 'users', ALICE_UID, 'moduleGrants', BOB_UID));
    leaveBatch.update(doc(bobDb, 'shareInvites', bobShareId), {
      status: 'revoked',
      updatedAt: NOW,
    });
    leaveBatch.update(doc(bobDb, 'members', BOB_UID), {
      sharedModules: {},
      updatedAt: NOW,
    });
    await assertSucceeds(leaveBatch.commit());

    // Bob can no longer read Alice's expenses, but still owns his own personal space
    await assertFails(getDoc(doc(bobDb, 'users', ALICE_UID, 'expenses', 'exp-1')));
    await assertSucceeds(
      setDoc(doc(bobDb, 'users', BOB_UID, 'expenses', 'exp-bob-1'), makeExpense('exp-bob-1', BOB_UID)),
    );
  });

  it('blocks revoked members everywhere even if stale grants exist and prevents self-unrevoke', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-1'), makeExpense('exp-1', OWNER_UID)),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', REVOKED_UID), makeMember(REVOKED_UID, REVOKED_EMAIL, 'revoked')),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'moduleGrants', REVOKED_UID), {
        granteeUid: REVOKED_UID,
        email: REVOKED_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    const revokedDb = authedDb(REVOKED_UID, REVOKED_EMAIL);

    // Cannot un-revoke self
    await assertFails(
      updateDoc(doc(revokedDb, 'members', REVOKED_UID), {
        status: 'active',
        updatedAt: NOW,
      }),
    );
    // Denied on owner expenses, own expenses, and creating share invites
    await assertFails(getDoc(doc(revokedDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertFails(
      setDoc(
        doc(revokedDb, 'users', REVOKED_UID, 'expenses', 'exp-rev-self'),
        makeExpense('exp-rev-self', REVOKED_UID),
      ),
    );
    await assertFails(
      setDoc(doc(revokedDb, 'shareInvites', shareInviteId(REVOKED_UID, 'expenses', ALICE_EMAIL)), {
        id: shareInviteId(REVOKED_UID, 'expenses', ALICE_EMAIL),
        fromUid: REVOKED_UID,
        fromEmail: REVOKED_EMAIL,
        fromDisplayName: 'Revoked',
        toEmailLower: ALICE_EMAIL,
        toUid: null,
        moduleKey: 'expenses',
        role: 'viewer',
        spaceName: null,
        status: 'pending',
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
  });

  it('enforces SPEC-02 payload validation & viewer/editor rules across all expense collections', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);
    await assertSucceeds(setDoc(doc(ownerDb, 'members', ALICE_UID), makeMember(ALICE_UID, ALICE_EMAIL)));
    await assertSucceeds(setDoc(doc(ownerDb, 'members', BOB_UID), makeMember(BOB_UID, BOB_EMAIL)));

    // Grant Alice viewer and Bob editor on owner's expenses space
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'moduleGrants', ALICE_UID), {
        granteeUid: ALICE_UID,
        email: ALICE_EMAIL,
        modules: { expenses: 'viewer' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'moduleGrants', BOB_UID), {
        granteeUid: BOB_UID,
        email: BOB_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    const aliceDb = authedDb(ALICE_UID, ALICE_EMAIL);
    const bobDb = authedDb(BOB_UID, BOB_EMAIL);

    // Owner rejects invalid expense payloads (negative amount, bad date, full card number)
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-neg'),
        makeExpense('exp-neg', OWNER_UID, { amountPaise: 0 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-date'),
        makeExpense('exp-date', OWNER_UID, { transactionDate: '06-12-2026' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-card'),
        makeExpense('exp-card', OWNER_UID, { cardLastFour: '4111111111111111' }),
      ),
    );

    // PaymentSource rejects full card numbers (>4 digits), allows valid 4-digit card
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'paymentSources', 'card-bad'), {
        id: 'card-bad',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        friendlyName: 'HDFC',
        institutionName: 'HDFC Bank',
        sourceType: 'credit_card',
        lastFourDigits: '45219999',
        isActive: true,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'paymentSources', 'card-4521'), {
        id: 'card-4521',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        friendlyName: 'HDFC Regalia',
        institutionName: 'HDFC Bank',
        sourceType: 'credit_card',
        lastFourDigits: '4521',
        isActive: true,
      }),
    );

    // Category, MerchantAlias, and BudgetConfig writes succeed for owner & editor, denied for viewer
    const validCat = {
      id: 'cat_pets',
      createdByUid: BOB_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      name: 'Pets',
      kind: 'expense',
      icon: 'heart-pulse',
      colorToken: 'teal',
      isActive: true,
    };
    await assertFails(
      setDoc(doc(aliceDb, 'users', OWNER_UID, 'expenseCategories', 'cat_pets'), {
        ...validCat,
        createdByUid: ALICE_UID,
      }),
    );
    await assertSucceeds(setDoc(doc(bobDb, 'users', OWNER_UID, 'expenseCategories', 'cat_pets'), validCat));
    await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID, 'expenseCategories', 'cat_pets')));

    await assertSucceeds(
      setDoc(doc(bobDb, 'users', OWNER_UID, 'merchantAliases', 'bb'), {
        id: 'bb',
        createdByUid: BOB_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        alias: 'BB',
        normalizedAlias: 'bb',
        merchantName: 'BigBasket',
        categoryId: 'cat_groceries',
        usageCount: 1,
      }),
    );
    await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID, 'merchantAliases', 'bb')));

    // BudgetConfig only allows docId == 'budgets' and valid warningThresholdPct (50..99)
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseConfig', 'other'), {
        id: 'other',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        monthlyLimitPaise: 5000000,
        warningThresholdPct: 80,
        categoryLimits: {},
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseConfig', 'budgets'), {
        id: 'budgets',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        monthlyLimitPaise: 10000000,
        warningThresholdPct: 80,
        categoryLimits: { cat_groceries: 1200000 },
      }),
    );
    await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID, 'expenseConfig', 'budgets')));
    await assertFails(
      updateDoc(doc(aliceDb, 'users', OWNER_UID, 'expenseConfig', 'budgets'), {
        warningThresholdPct: 90,
        updatedAt: NOW,
      }),
    );

    // Shared SMS Review Queue (ADR-0006):
    // - Viewer (Alice) can scan/create & update her OWN draft, and read all drafts,
    //   but CANNOT update another user's draft, CANNOT delete/approve, and CANNOT write dismissedSms.
    // - Owner & Editor (Bob) can read, create, update, and hard-delete drafts + write dismissedSms.
    const makeSmsDraft = (hash: string, uid: string) => ({
      id: hash,
      createdByUid: uid,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      amountPaise: 125000,
      type: 'expense',
      categoryId: 'cat_food',
      categoryName: 'Food & Dining',
      merchant: 'Swiggy',
      notes: 'Swiggy',
      transactionDate: '2026-12-07',
      paymentSourceId: 'card-4521',
      paymentSourceName: 'HDFC Regalia',
      sourceType: 'credit_card',
      cardLastFour: '4521',
      entryMethod: 'sms_auto',
      smsMessageHash: hash,
      sourceSms: 'Rs. 1,250 spent on HDFC Card 4521 at SWIGGY on 07-Dec-2026.',
      sender: 'VM-HDFCBK',
      receivedAt: NOW,
      rawCounterparty: 'SWIGGY',
      accountSuffix: '4521',
      transferDirectionLabel: null,
    });

    const aliceHash = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
    const ownerHash = 'f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3';

    // Alice (viewer) scans her own phone SMS into the shared queue
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users', OWNER_UID, 'smsDrafts', aliceHash), makeSmsDraft(aliceHash, ALICE_UID)),
    );
    // Owner creates their own draft
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'smsDrafts', ownerHash), makeSmsDraft(ownerHash, OWNER_UID)),
    );
    // Alice can read both drafts and update her own draft on re-scan
    await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID, 'smsDrafts', ownerHash)));
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'users', OWNER_UID, 'smsDrafts', aliceHash), {
        merchant: 'Swiggy Instamart',
        updatedAt: NOW,
      }),
    );
    // Alice CANNOT update owner's draft, CANNOT delete any draft, and CANNOT write dismissedSms
    await assertFails(
      updateDoc(doc(aliceDb, 'users', OWNER_UID, 'smsDrafts', ownerHash), {
        merchant: 'Tampered',
        updatedAt: NOW,
      }),
    );
    await assertFails(deleteDoc(doc(aliceDb, 'users', OWNER_UID, 'smsDrafts', aliceHash)));
    await assertFails(
      setDoc(doc(aliceDb, 'users', OWNER_UID, 'expenseConfig', 'dismissedSms'), {
        id: 'dismissedSms',
        createdByUid: ALICE_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        hashes: [aliceHash],
      }),
    );

    // Editor (Bob) CAN dismiss Alice's draft (write dismissedSms + delete smsDrafts/{aliceHash})
    const dismissBatch = writeBatch(bobDb);
    dismissBatch.set(doc(bobDb, 'users', OWNER_UID, 'expenseConfig', 'dismissedSms'), {
      id: 'dismissedSms',
      createdByUid: BOB_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      hashes: [aliceHash],
    });
    dismissBatch.delete(doc(bobDb, 'users', OWNER_UID, 'smsDrafts', aliceHash));
    await assertSucceeds(dismissBatch.commit());

    // Viewer (Alice) can read dismissedSms so her phone skips dismissed hashes on next scan
    await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID, 'expenseConfig', 'dismissedSms')));
  });

  it('validates BOW-10 Transaction union, description, and ReceivableDetails invariants', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);
    await assertSucceeds(setDoc(doc(ownerDb, 'members', BOB_UID), makeMember(BOB_UID, BOB_EMAIL)));
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'moduleGrants', BOB_UID), {
        granteeUid: BOB_UID,
        email: BOB_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
    const bobDb = authedDb(BOB_UID, BOB_EMAIL);

    // Valid description + investment type succeed
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-desc-1'),
        makeExpense('exp-desc-1', OWNER_UID, {
          description: 'Monthly groceries delivery',
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'inv-1'),
        makeExpense('inv-1', OWNER_UID, {
          type: 'investment',
          investmentDirection: 'out',
          categoryId: 'cat_mutual_funds',
          categoryName: 'Mutual Funds',
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'inv-redeem-1'),
        makeExpense('inv-redeem-1', OWNER_UID, {
          type: 'investment',
          investmentDirection: 'in',
          categoryId: 'cat_mutual_funds',
          categoryName: 'Mutual Funds',
        }),
      ),
    );

    // Invalid investmentDirection or investmentDirection on non-investment fails
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'inv-bad-dir'),
        makeExpense('inv-bad-dir', OWNER_UID, {
          type: 'investment',
          investmentDirection: 'sideways',
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-bad-inv-dir'),
        makeExpense('exp-bad-inv-dir', OWNER_UID, {
          type: 'expense',
          investmentDirection: 'out',
        }),
      ),
    );

    // sourceSms is rejected on expenses (create and update), while remaining valid on smsDrafts
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-with-sms'),
        makeExpense('exp-with-sms', OWNER_UID, {
          sourceSms: 'Rs. 250 spent at BigBasket',
        }),
      ),
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'users', OWNER_UID, 'expenses', 'exp-legacy-sms'),
        makeExpense('exp-legacy-sms', OWNER_UID, {
          sourceSms: 'Legacy raw SMS',
        }),
      );
    });
    // Soft-deleting a legacy expense strips sourceSms cleanly via deleteField()
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-legacy-sms'), {
        deletedAt: NOW,
        updatedAt: NOW,
        sourceSms: deleteField(),
      }),
    );

    // Description > 240 chars fails
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-desc-long'),
        makeExpense('exp-desc-long', OWNER_UID, {
          description: 'x'.repeat(241),
        }),
      ),
    );

    // Valid Advance (Given) + linked Advance (Received) succeed
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'adv-1'),
        makeExpense('adv-1', OWNER_UID, {
          type: 'advance',
          advanceDirection: 'given',
          amountPaise: 100000,
          receivable: {
            counterpartyName: 'Friend A',
            expectedAmountPaise: 100000,
            receivedAmountPaise: 0,
            writtenOffAmountPaise: 0,
            status: 'pending',
          },
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'adv-recv-1'),
        makeExpense('adv-recv-1', OWNER_UID, {
          type: 'advance',
          advanceDirection: 'received',
          amountPaise: 50000,
          linkedTransactionId: 'adv-1',
        }),
      ),
    );

    // Advance without advanceDirection or non-advance with advanceDirection fails
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'adv-bad-1'),
        makeExpense('adv-bad-1', OWNER_UID, { type: 'advance' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-bad-dir'),
        makeExpense('exp-bad-dir', OWNER_UID, { advanceDirection: 'given' }),
      ),
    );

    // Valid Shared Expense succeeds; expected >= amount fails
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'shared-1'),
        makeExpense('shared-1', OWNER_UID, {
          type: 'expense',
          amountPaise: 300000,
          receivable: {
            counterpartyName: 'Office Group',
            expectedAmountPaise: 200000,
            receivedAmountPaise: 0,
            writtenOffAmountPaise: 0,
            status: 'pending',
          },
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'shared-bad'),
        makeExpense('shared-bad', OWNER_UID, {
          type: 'expense',
          amountPaise: 100000,
          receivable: {
            counterpartyName: 'Office Group',
            expectedAmountPaise: 100000,
            receivedAmountPaise: 0,
            writtenOffAmountPaise: 0,
            status: 'pending',
          },
        }),
      ),
    );

    // Forged writtenOffByUid or missing writtenOffAt fails
    await assertFails(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'adv-1'), {
        updatedAt: NOW,
        receivable: {
          counterpartyName: 'Friend A',
          expectedAmountPaise: 100000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 100000,
          status: 'settled',
          writtenOffAt: NOW,
          writtenOffByUid: BOB_UID,
        },
      }),
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'adv-1'), {
        updatedAt: NOW,
        receivable: {
          counterpartyName: 'Friend A',
          expectedAmountPaise: 100000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 100000,
          status: 'settled',
          writtenOffByUid: OWNER_UID,
        },
      }),
    );

    // Valid write-off by owner succeeds, and editor can later update description preserving write-off audit
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'adv-1'), {
        updatedAt: NOW,
        receivable: {
          counterpartyName: 'Friend A',
          expectedAmountPaise: 100000,
          receivedAmountPaise: 0,
          writtenOffAmountPaise: 100000,
          status: 'settled',
          writtenOffAt: NOW,
          writtenOffByUid: OWNER_UID,
        },
      }),
    );
    await assertSucceeds(
      updateDoc(doc(bobDb, 'users', OWNER_UID, 'expenses', 'adv-1'), {
        description: 'Closed advance',
        updatedAt: NOW,
      }),
    );

    // Investment category kind + monthlyInvestmentTargetPaise budget validation
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseCategories', 'cat_inv_custom'), {
        id: 'cat_inv_custom',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        name: 'Index Funds',
        kind: 'investment',
        icon: 'trending-up',
        colorToken: 'emerald',
        isActive: true,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseConfig', 'budgets'), {
        id: 'budgets',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        monthlyLimitPaise: 10000000,
        monthlyInvestmentTargetPaise: 5000000,
        warningThresholdPct: 80,
        categoryLimits: {},
      }),
    );
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseConfig', 'budgets'), {
        monthlyInvestmentTargetPaise: null,
        updatedAt: NOW,
      }),
    );
    await assertFails(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseConfig', 'budgets'), {
        monthlyInvestmentTargetPaise: 0,
        updatedAt: NOW,
      }),
    );

    // Generic embedded subcategories on ExpenseCategory and subcategory on Expense
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseCategories', 'cat_one_time'), {
        id: 'cat_one_time',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        name: 'One-Time',
        kind: 'expense',
        icon: 'sparkles',
        colorToken: 'violet',
        subcategories: ['Trips', 'Gadgets', 'Weddings'],
        isActive: true,
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenseCategories', 'cat_too_many_subs'), {
        id: 'cat_too_many_subs',
        createdByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        name: 'Too Many Subs',
        kind: 'expense',
        icon: 'sparkles',
        colorToken: 'violet',
        subcategories: Array.from({ length: 31 }, (_, i) => `Sub ${i}`),
        isActive: true,
      }),
    );
    await assertSucceeds(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-sub-1'),
        makeExpense('exp-sub-1', OWNER_UID, {
          categoryId: 'cat_one_time',
          categoryName: 'One-Time',
          subcategory: 'Trips',
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-sub-bad'),
        makeExpense('exp-sub-bad', OWNER_UID, {
          categoryId: 'cat_one_time',
          categoryName: 'One-Time',
          subcategory: 's'.repeat(41),
        }),
      ),
    );
  });

  it('enforces BOW-12 self-only deviceTokens CRUD and server-only notificationQueue', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);
    await assertSucceeds(setDoc(doc(ownerDb, 'members', ALICE_UID), makeMember(ALICE_UID, ALICE_EMAIL)));
    await assertSucceeds(setDoc(doc(ownerDb, 'members', BOB_UID), makeMember(BOB_UID, BOB_EMAIL)));
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', REVOKED_UID), makeMember(REVOKED_UID, REVOKED_EMAIL, 'revoked')),
    );

    const aliceDb = authedDb(ALICE_UID, ALICE_EMAIL);
    const bobDb = authedDb(BOB_UID, BOB_EMAIL);
    const revokedDb = authedDb(REVOKED_UID, REVOKED_EMAIL);
    const uninvitedDb = authedDb(UNINVITED_UID, UNINVITED_EMAIL);
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // Grant Bob 'editor' on Alice's expenses space & seed a revoked token + server notificationQueue doc
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', ALICE_UID, 'moduleGrants', BOB_UID), {
        granteeUid: BOB_UID,
        email: BOB_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: ALICE_UID,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await setDoc(doc(db, 'users', REVOKED_UID, 'deviceTokens', 'dev-revoked-1'), {
        token: 'fcm-revoked-token-123456',
        platform: 'android',
        updatedAt: NOW,
      });
      await setDoc(doc(db, 'notificationQueue', 'notif-1'), {
        status: 'pending',
        moduleKey: 'expenses',
        eventType: 'sms_draft_created',
        createdAt: NOW,
      });
    });

    // 1. Self-CRUD (Owner & Active Member) — minimal and full optional payloads
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-1'), {
        token: 'fcm-owner-token-123456',
        platform: 'android',
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(getDoc(doc(ownerDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-1')));
    await assertSucceeds(getDocs(collection(ownerDb, 'users', OWNER_UID, 'deviceTokens')));
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-1'), {
        token: 'fcm-owner-token-refreshed-123456',
        updatedAt: '2026-12-14T11:00:00.000Z',
      }),
    );

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-1'), {
        deviceId: 'dev-alice-1',
        token: 'fcm-alice-token-123456',
        platform: 'android',
        createdAt: NOW,
        updatedAt: NOW,
        appVersion: '0.2.0',
      }),
    );
    await assertSucceeds(
      setDoc(doc(aliceDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-2'), {
        token: 'fcm-alice-token-2-123456',
        platform: 'ios',
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(getDoc(doc(aliceDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-1')));
    await assertSucceeds(getDocs(collection(aliceDb, 'users', ALICE_UID, 'deviceTokens')));
    await assertSucceeds(
      updateDoc(doc(aliceDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-1'), {
        token: 'fcm-alice-token-refreshed-123456',
        updatedAt: '2026-12-14T11:05:00.000Z',
      }),
    );
    await assertSucceeds(deleteDoc(doc(aliceDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-1')));
    await assertSucceeds(deleteDoc(doc(ownerDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-1')));

    // Re-create owner token so cross-user read/update/delete tests target an existing doc too
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-2'), {
        token: 'fcm-owner-token-2-123456',
        platform: 'android',
        updatedAt: NOW,
      }),
    );

    // 2. Cross-user deny (including space editor Bob and Super-Admin on Alice's tokens)
    for (const otherDb of [bobDb, ownerDb]) {
      await assertFails(getDoc(doc(otherDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-2')));
      await assertFails(getDocs(collection(otherDb, 'users', ALICE_UID, 'deviceTokens')));
      await assertFails(
        setDoc(doc(otherDb, 'users', ALICE_UID, 'deviceTokens', 'dev-cross'), {
          token: 'fcm-cross-token-123456',
          platform: 'android',
          updatedAt: NOW,
        }),
      );
      await assertFails(
        updateDoc(doc(otherDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-2'), {
          token: 'fcm-cross-updated-123456',
          updatedAt: NOW,
        }),
      );
      await assertFails(deleteDoc(doc(otherDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-2')));
    }

    await assertFails(getDoc(doc(aliceDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-2')));
    await assertFails(getDocs(collection(aliceDb, 'users', OWNER_UID, 'deviceTokens')));
    await assertFails(
      setDoc(doc(aliceDb, 'users', OWNER_UID, 'deviceTokens', 'dev-cross'), {
        token: 'fcm-cross-token-123456',
        platform: 'android',
        updatedAt: NOW,
      }),
    );
    await assertFails(
      updateDoc(doc(aliceDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-2'), {
        token: 'fcm-cross-updated-123456',
        updatedAt: NOW,
      }),
    );
    await assertFails(deleteDoc(doc(aliceDb, 'users', OWNER_UID, 'deviceTokens', 'dev-owner-2')));

    // 3. Uninvited, revoked & unauthenticated deny
    await assertFails(getDoc(doc(uninvitedDb, 'users', UNINVITED_UID, 'deviceTokens', 'dev-1')));
    await assertFails(
      setDoc(doc(uninvitedDb, 'users', UNINVITED_UID, 'deviceTokens', 'dev-1'), {
        token: 'fcm-stranger-token-123456',
        platform: 'android',
        updatedAt: NOW,
      }),
    );

    await assertFails(getDoc(doc(revokedDb, 'users', REVOKED_UID, 'deviceTokens', 'dev-revoked-1')));
    await assertFails(
      setDoc(doc(revokedDb, 'users', REVOKED_UID, 'deviceTokens', 'dev-revoked-2'), {
        token: 'fcm-revoked-token-2-123456',
        platform: 'android',
        updatedAt: NOW,
      }),
    );
    await assertFails(
      updateDoc(doc(revokedDb, 'users', REVOKED_UID, 'deviceTokens', 'dev-revoked-1'), {
        token: 'fcm-revoked-token-new-123456',
        updatedAt: NOW,
      }),
    );
    await assertFails(deleteDoc(doc(revokedDb, 'users', REVOKED_UID, 'deviceTokens', 'dev-revoked-1')));

    await assertFails(getDoc(doc(anonDb, 'users', ALICE_UID, 'deviceTokens', 'dev-alice-2')));
    await assertFails(
      setDoc(doc(anonDb, 'users', ALICE_UID, 'deviceTokens', 'dev-anon'), {
        token: 'fcm-anon-token-123456',
        platform: 'android',
        updatedAt: NOW,
      }),
    );

    // 4. Invalid schema deny
    const badPayloads: Record<string, unknown>[] = [
      { platform: 'android', updatedAt: NOW }, // missing token
      { token: 'fcm-valid-token-123456', updatedAt: NOW }, // missing platform
      { token: 'fcm-valid-token-123456', platform: 'android' }, // missing updatedAt
      { token: '', platform: 'android', updatedAt: NOW }, // empty token
      { token: 'short', platform: 'android', updatedAt: NOW }, // too-short token
      { token: 1234567890, platform: 'android', updatedAt: NOW }, // non-string token
      { token: 'fcm-valid-token-123456', platform: 'windows', updatedAt: NOW }, // invalid platform
      { token: 'fcm-valid-token-123456', platform: 'android', updatedAt: 'bad' }, // invalid updatedAt
      { token: 'fcm-valid-token-123456', platform: 'android', updatedAt: 1700000000 }, // non-string updatedAt
      {
        deviceId: 'other-dev',
        token: 'fcm-valid-token-123456',
        platform: 'android',
        updatedAt: NOW,
      }, // mismatched deviceId
      {
        token: 'fcm-valid-token-123456',
        platform: 'android',
        updatedAt: NOW,
        email: ALICE_EMAIL,
      }, // unexpected extra field
    ];
    for (let i = 0; i < badPayloads.length; i++) {
      await assertFails(
        setDoc(doc(aliceDb, 'users', ALICE_UID, 'deviceTokens', 'dev-1'), badPayloads[i]),
      );
    }

    // 5. Server-only /notificationQueue/{notificationId} deny for all clients
    for (const clientDb of [ownerDb, aliceDb, uninvitedDb, anonDb]) {
      await assertFails(getDoc(doc(clientDb, 'notificationQueue', 'notif-1')));
      await assertFails(getDocs(collection(clientDb, 'notificationQueue')));
      await assertFails(
        setDoc(doc(clientDb, 'notificationQueue', 'notif-new'), {
          status: 'pending',
          moduleKey: 'expenses',
          eventType: 'sms_draft_created',
          createdAt: NOW,
        }),
      );
      await assertFails(
        updateDoc(doc(clientDb, 'notificationQueue', 'notif-1'), {
          status: 'sent',
        }),
      );
      await assertFails(deleteDoc(doc(clientDb, 'notificationQueue', 'notif-1')));
    }
  });

  it('enforces BOW-14 paymentSources.creditLimitPaise, allocationBuckets, and monthlySnapshots rules', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);
    await assertSucceeds(setDoc(doc(ownerDb, 'members', ALICE_UID), makeMember(ALICE_UID, ALICE_EMAIL)));
    await assertSucceeds(setDoc(doc(ownerDb, 'members', BOB_UID), makeMember(BOB_UID, BOB_EMAIL)));
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', REVOKED_UID), makeMember(REVOKED_UID, REVOKED_EMAIL, 'revoked')),
    );

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', OWNER_UID, 'moduleGrants', ALICE_UID), {
        granteeUid: ALICE_UID,
        email: ALICE_EMAIL,
        modules: { expenses: 'viewer' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await setDoc(doc(db, 'users', OWNER_UID, 'moduleGrants', BOB_UID), {
        granteeUid: BOB_UID,
        email: BOB_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    const viewerDb = authedDb(ALICE_UID, ALICE_EMAIL);
    const editorDb = authedDb(BOB_UID, BOB_EMAIL);
    const revokedDb = authedDb(REVOKED_UID, REVOKED_EMAIL);
    const uninvitedDb = authedDb(UNINVITED_UID, UNINVITED_EMAIL);
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // 1. paymentSources.creditLimitPaise validation
    const baseSource = {
      id: 'card_1',
      createdByUid: OWNER_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      friendlyName: 'Example Credit Card',
      institutionName: 'HDFC Bank',
      sourceType: 'credit_card',
      lastFourDigits: '4521',
      isActive: true,
    };
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'paymentSources', 'card_1'), {
        ...baseSource,
        creditLimitPaise: 25000000,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'paymentSources', 'card_1'), {
        creditLimitPaise: null,
        updatedAt: '2026-12-20T11:00:00.000Z',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'paymentSources', 'card_zero'), {
        ...baseSource,
        id: 'card_zero',
        creditLimitPaise: 0,
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'paymentSources', 'card_neg'), {
        ...baseSource,
        id: 'card_neg',
        creditLimitPaise: -100,
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'paymentSources', 'bank_limit'), {
        ...baseSource,
        id: 'bank_limit',
        sourceType: 'bank_account',
        creditLimitPaise: 1000000,
      }),
    );

    // 2. allocationBuckets access & validation
    const bucketDoc = {
      id: 'bucket_groceries',
      createdByUid: OWNER_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      name: 'Groceries Fund',
      kind: 'category',
      linkedCategoryId: 'cat_groceries',
      defaultMonthlyAllocationPaise: 1500000,
      icon: 'shopping-cart',
      colorToken: 'emerald',
      isActive: true,
      sortOrder: 0,
    };
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_groceries'), bucketDoc),
    );
    await assertSucceeds(
      getDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_groceries')),
    );
    await assertSucceeds(
      setDoc(doc(editorDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_buffer'), {
        ...bucketDoc,
        id: 'bucket_buffer',
        createdByUid: BOB_UID,
        name: 'Buffer Savings',
        kind: 'standalone',
        linkedCategoryId: null,
        defaultMonthlyAllocationPaise: null,
        sortOrder: 1,
      }),
    );
    // Viewer cannot create, update, or delete buckets
    await assertFails(
      setDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_v'), {
        ...bucketDoc,
        id: 'bucket_v',
        createdByUid: ALICE_UID,
      }),
    );
    await assertFails(
      updateDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_groceries'), {
        name: 'Tampered',
        updatedAt: '2026-12-20T11:00:00.000Z',
      }),
    );
    await assertFails(
      deleteDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_groceries')),
    );
    // Editor cannot hard-delete buckets; only owner can
    await assertFails(
      deleteDoc(doc(editorDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_buffer')),
    );
    // Immutable createdByUid tampering fails on update
    await assertFails(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_groceries'), {
        createdByUid: BOB_UID,
        updatedAt: '2026-12-20T11:00:00.000Z',
      }),
    );
    // Malformed bucket payloads fail
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_bad_cat'), {
        ...bucketDoc,
        id: 'bucket_bad_cat',
        kind: 'category',
        linkedCategoryId: null,
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_bad_standalone'), {
        ...bucketDoc,
        id: 'bucket_bad_standalone',
        kind: 'standalone',
        linkedCategoryId: 'cat_groceries',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_neg_default'), {
        ...bucketDoc,
        id: 'bucket_neg_default',
        kind: 'standalone',
        linkedCategoryId: null,
        defaultMonthlyAllocationPaise: -1,
      }),
    );
    // Multi-category + investments bucket succeeds
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_multi'), {
        ...bucketDoc,
        id: 'bucket_multi',
        kind: 'category',
        linkedCategoryId: 'cat_groceries',
        linkedCategoryIds: ['cat_groceries', 'cat_dining'],
        includesInvestments: true,
      }),
    );
    // Standalone with linkedCategoryIds or includesInvestments fails
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_standalone_cats'), {
        ...bucketDoc,
        id: 'bucket_standalone_cats',
        kind: 'standalone',
        linkedCategoryId: null,
        linkedCategoryIds: ['cat_groceries'],
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_standalone_inv'), {
        ...bucketDoc,
        id: 'bucket_standalone_inv',
        kind: 'standalone',
        linkedCategoryId: null,
        includesInvestments: true,
      }),
    );
    // Category bucket exceeding 50 linkedCategoryIds fails
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_too_many_cats'), {
        ...bucketDoc,
        id: 'bucket_too_many_cats',
        kind: 'category',
        linkedCategoryId: 'cat_0',
        linkedCategoryIds: Array.from({ length: 51 }, (_, i) => `cat_${i}`),
      }),
    );

    // 3. monthlySnapshots access, validation & atomic carry-forward batch
    const decOpen = {
      id: '2026-12',
      createdByUid: OWNER_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      monthKey: '2026-12',
      accountOpeningsPaise: { bank_1: 5000000, card_1: -500000 },
      allocationOpeningsPaise: { bucket_groceries: 200000 },
      allocationContributionOverridesPaise: { bucket_groceries: 1000000 },
      allocationAdjustmentsPaise: { bucket_groceries: -50000 },
      closedAt: null,
      closedByUid: null,
    };
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12'), decOpen),
    );
    await assertSucceeds(
      getDoc(doc(viewerDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12')),
    );
    await assertFails(
      setDoc(doc(viewerDb, 'users', OWNER_UID, 'monthlySnapshots', '2027-01'), {
        ...decOpen,
        id: '2027-01',
        monthKey: '2027-01',
        createdByUid: ALICE_UID,
      }),
    );

    // Forged closedByUid denied
    await assertFails(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12'), {
        closedAt: '2026-12-20T12:00:00.000Z',
        closedByUid: OWNER_UID,
        updatedAt: '2026-12-20T12:00:00.000Z',
      }),
    );
    // Partial close audit denied
    await assertFails(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12'), {
        closedAt: '2026-12-20T12:00:00.000Z',
        closedByUid: null,
        updatedAt: '2026-12-20T12:00:00.000Z',
      }),
    );
    // Invalid monthKey denied
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-13'), {
        ...decOpen,
        id: '2026-13',
        monthKey: '2026-13',
      }),
    );
    // monthKey mismatch denied
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-11'), {
        ...decOpen,
        id: '2026-11',
        monthKey: '2026-12',
      }),
    );

    // Atomic carry-forward batch by editor succeeds (Dec closed + Jan created)
    const carryBatch = writeBatch(editorDb);
    carryBatch.set(doc(editorDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12'), {
      ...decOpen,
      closedAt: '2026-12-20T12:00:00.000Z',
      closedByUid: BOB_UID,
      updatedAt: '2026-12-20T12:00:00.000Z',
    });
    carryBatch.set(doc(editorDb, 'users', OWNER_UID, 'monthlySnapshots', '2027-01'), {
      id: '2027-01',
      createdByUid: BOB_UID,
      createdAt: '2026-12-20T12:00:00.000Z',
      updatedAt: '2026-12-20T12:00:00.000Z',
      deletedAt: null,
      schemaVersion: 1,
      monthKey: '2027-01',
      accountOpeningsPaise: { bank_1: 6000000 },
      allocationOpeningsPaise: { bucket_groceries: 400000 },
      allocationContributionOverridesPaise: {},
      allocationAdjustmentsPaise: {},
      closedAt: null,
      closedByUid: null,
    });
    await assertSucceeds(carryBatch.commit());

    // Owner can later update openings while preserving editor's closedAt/closedByUid audit
    await assertSucceeds(
      updateDoc(doc(ownerDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12'), {
        accountOpeningsPaise: { bank_1: 5050000, card_1: -500000 },
        updatedAt: '2026-12-20T13:00:00.000Z',
      }),
    );
    // Editor cannot hard-delete snapshot; owner can delete bucket & snapshot
    await assertFails(
      deleteDoc(doc(editorDb, 'users', OWNER_UID, 'monthlySnapshots', '2027-01')),
    );
    await assertSucceeds(
      deleteDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_buffer')),
    );
    await assertSucceeds(
      deleteDoc(doc(ownerDb, 'users', OWNER_UID, 'monthlySnapshots', '2027-01')),
    );

    // Uninvited, revoked & unauthenticated users denied everywhere
    for (const deniedDb of [uninvitedDb, revokedDb, anonDb]) {
      await assertFails(
        getDoc(doc(deniedDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_groceries')),
      );
      await assertFails(
        getDoc(doc(deniedDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-12')),
      );
      await assertFails(
        setDoc(doc(deniedDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_x'), bucketDoc),
      );
      await assertFails(
        setDoc(doc(deniedDb, 'users', OWNER_UID, 'monthlySnapshots', '2026-10'), {
          ...decOpen,
          id: '2026-10',
          monthKey: '2026-10',
        }),
      );
    }
  });

  it('enforces BOW-15 allocationBuckets.monthEndPolicy and allocationEntries rules', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);
    await assertSucceeds(setDoc(doc(ownerDb, 'members', ALICE_UID), makeMember(ALICE_UID, ALICE_EMAIL)));
    await assertSucceeds(setDoc(doc(ownerDb, 'members', BOB_UID), makeMember(BOB_UID, BOB_EMAIL)));
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', REVOKED_UID), makeMember(REVOKED_UID, REVOKED_EMAIL, 'revoked')),
    );

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', OWNER_UID, 'moduleGrants', ALICE_UID), {
        granteeUid: ALICE_UID,
        email: ALICE_EMAIL,
        modules: { expenses: 'viewer' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await setDoc(doc(db, 'users', OWNER_UID, 'moduleGrants', BOB_UID), {
        granteeUid: BOB_UID,
        email: BOB_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    const viewerDb = authedDb(ALICE_UID, ALICE_EMAIL);
    const editorDb = authedDb(BOB_UID, BOB_EMAIL);
    const revokedDb = authedDb(REVOKED_UID, REVOKED_EMAIL);
    const uninvitedDb = authedDb(UNINVITED_UID, UNINVITED_EMAIL);
    const anonDb = testEnv.unauthenticatedContext().firestore();

    // 1. allocationBuckets.monthEndPolicy validation
    const baseBucket = {
      id: 'bucket_food_policy',
      createdByUid: OWNER_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      name: 'Food',
      kind: 'category',
      linkedCategoryId: 'cat_food',
      defaultMonthlyAllocationPaise: 1000000,
      icon: 'utensils',
      colorToken: 'emerald',
      isActive: true,
      sortOrder: 0,
    };
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_food_policy'), {
        ...baseBucket,
        monthEndPolicy: 'sweep_to_buffer',
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_buffer_policy'), {
        ...baseBucket,
        id: 'bucket_buffer_policy',
        name: 'Buffer',
        kind: 'standalone',
        linkedCategoryId: null,
        monthEndPolicy: 'rollover',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_standalone_sweep'), {
        ...baseBucket,
        id: 'bucket_standalone_sweep',
        name: 'Buffer Bad',
        kind: 'standalone',
        linkedCategoryId: null,
        monthEndPolicy: 'sweep_to_buffer',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationBuckets', 'bucket_bad_policy'), {
        ...baseBucket,
        id: 'bucket_bad_policy',
        monthEndPolicy: 'reset',
      }),
    );

    // 2. Atomic paired transfer creation by owner
    const outLeg = {
      id: 'tx_out_1',
      createdByUid: OWNER_UID,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      schemaVersion: 1,
      bucketId: 'bucket_buffer_policy',
      monthKey: '2026-12',
      entryDate: '2026-12-21',
      entryKind: 'transfer_out',
      amountPaise: -200000,
      transferGroupId: 'grp_1',
      counterpartyBucketId: 'bucket_food_policy',
      counterpartyBucketName: 'Food',
      note: 'Refill overspent bucket',
    };
    const inLeg = {
      ...outLeg,
      id: 'tx_in_1',
      bucketId: 'bucket_food_policy',
      entryKind: 'transfer_in',
      amountPaise: 200000,
      counterpartyBucketId: 'bucket_buffer_policy',
      counterpartyBucketName: 'Buffer',
    };
    const txBatch = writeBatch(ownerDb);
    txBatch.set(doc(ownerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1'), outLeg);
    txBatch.set(doc(ownerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_in_1'), inLeg);
    await assertSucceeds(txBatch.commit());

    // Viewer can read, cannot create/update/delete
    await assertSucceeds(getDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1')));
    await assertFails(
      setDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationEntries', 'adj_viewer'), {
        ...outLeg,
        id: 'adj_viewer',
        createdByUid: ALICE_UID,
        entryKind: 'adjustment',
        amountPaise: 5000,
        transferGroupId: null,
        counterpartyBucketId: null,
        counterpartyBucketName: null,
      }),
    );
    await assertFails(
      updateDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1'), {
        note: 'Tampered',
        updatedAt: '2026-12-21T11:00:00.000Z',
      }),
    );
    await assertFails(
      deleteDoc(doc(viewerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1')),
    );

    // Editor can update preserving createdByUid/createdAt and cannot hard-delete
    await assertSucceeds(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1'), {
        note: 'Editor note',
        updatedAt: '2026-12-21T11:00:00.000Z',
      }),
    );
    await assertFails(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1'), {
        createdByUid: BOB_UID,
        updatedAt: '2026-12-21T11:00:00.000Z',
      }),
    );
    await assertFails(
      deleteDoc(doc(editorDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1')),
    );

    // Editor can post system monthly_closing & adjustment entries
    await assertSucceeds(
      setDoc(doc(editorDb, 'users', OWNER_UID, 'allocationEntries', 'sys_close_2026-12_b1'), {
        id: 'sys_close_2026-12_b1',
        createdByUid: BOB_UID,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        schemaVersion: 1,
        bucketId: 'bucket_food_policy',
        monthKey: '2026-12',
        entryDate: '2026-12-31',
        entryKind: 'monthly_closing',
        amountPaise: -50000,
        transferGroupId: null,
        counterpartyBucketId: null,
        counterpartyBucketName: null,
        note: 'Dec monthly closing',
      }),
    );

    // Owner can create entry with optional entryAt and description
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_with_meta'), {
        ...outLeg,
        id: 'tx_with_meta',
        entryAt: '2026-12-21T14:30:00.000Z',
        description: 'Top-up before month end',
      }),
    );

    // Invalid payloads denied
    const badEntries = [
      { ...outLeg, id: 'bad_zero', amountPaise: 0 },
      { ...outLeg, id: 'bad_out_pos', amountPaise: 1000 },
      { ...inLeg, id: 'bad_in_neg', amountPaise: -1000 },
      { ...outLeg, id: 'bad_self', counterpartyBucketId: outLeg.bucketId },
      { ...outLeg, id: 'bad_month_mismatch', entryDate: '2026-11-30' },
      {
        ...outLeg,
        id: 'bad_adj_group',
        entryKind: 'adjustment',
        amountPaise: 1000,
      },
      { ...outLeg, id: 'bad_kind', entryKind: 'unknown_kind' },
      { ...outLeg, id: 'bad_note', note: 'n'.repeat(241) },
      { ...outLeg, id: 'bad_desc', description: 'd'.repeat(241) },
      { ...outLeg, id: 'bad_entry_at', entryAt: '2026-12' },
    ];
    for (const bad of badEntries) {
      await assertFails(setDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationEntries', bad.id), bad));
    }

    // Owner can hard-delete
    await assertSucceeds(deleteDoc(doc(ownerDb, 'users', OWNER_UID, 'allocationEntries', 'tx_out_1')));

    // Uninvited, revoked & unauthenticated denied
    for (const deniedDb of [uninvitedDb, revokedDb, anonDb]) {
      await assertFails(
        getDoc(doc(deniedDb, 'users', OWNER_UID, 'allocationEntries', 'tx_in_1')),
      );
      await assertFails(
        setDoc(doc(deniedDb, 'users', OWNER_UID, 'allocationEntries', 'denied_1'), {
          ...inLeg,
          id: 'denied_1',
        }),
      );
    }
  });
});
