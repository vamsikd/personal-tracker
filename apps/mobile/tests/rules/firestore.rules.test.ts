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
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const RULES_PATH = path.resolve(__dirname, '../../firestore.rules');
const RULES_SOURCE = readFileSync(RULES_PATH, 'utf8');
const OWNER_UID_MATCH = /function ownerUid\(\)\s*\{\s*return '([^']+)';/.exec(RULES_SOURCE);
const OWNER_UID = OWNER_UID_MATCH?.[1] ?? 'REPLACE_WITH_OWNER_UID';

const OWNER_EMAIL = 'owner@example.test';
const EDITOR_UID = 'editor-uid-1';
const EDITOR_EMAIL = 'editor@example.test';
const VIEWER_UID = 'viewer-uid-1';
const VIEWER_EMAIL = 'viewer@example.test';
const ISOLATED_UID = 'isolated-uid-1';
const ISOLATED_EMAIL = 'isolated@example.test';
const REVOKED_UID = 'revoked-uid-1';
const REVOKED_EMAIL = 'revoked@example.test';
const UNINVITED_UID = 'stranger-uid-1';
const UNINVITED_EMAIL = 'stranger@example.test';

const NOW = '2026-12-05T10:00:00.000Z';

function makeExpense(id: string, createdByUid: string) {
  return {
    id,
    createdByUid,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    schemaVersion: 1,
    amountPaise: 25000,
    note: 'Groceries',
  };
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

describe('firestore.rules (ADR-0003 invite-only & module sharing)', () => {
  it('hard-denies unauthenticated and unverified users everywhere', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'invites', UNINVITED_EMAIL)));
    await assertFails(getDoc(doc(anonDb, 'users', OWNER_UID, 'expenses', 'exp-1')));

    const unverifiedDb = authedDb(OWNER_UID, OWNER_EMAIL, false);
    await assertFails(getDoc(doc(unverifiedDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
  });

  it('hard-denies uninvited users from listing invites, activating membership, or reading/writing data', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'invites', EDITOR_EMAIL), {
        emailLower: EDITOR_EMAIL,
        targetOwnerUid: OWNER_UID,
        modules: { expenses: 'editor' },
        invitedByUid: OWNER_UID,
        createdAt: NOW,
      });
      await setDoc(doc(db, 'users', OWNER_UID, 'expenses', 'exp-1'), makeExpense('exp-1', OWNER_UID));
    });

    const strangerDb = authedDb(UNINVITED_UID, UNINVITED_EMAIL);

    // Self invite check returns empty doc cleanly (get allowed only for own lowercase email)
    await assertSucceeds(getDoc(doc(strangerDb, 'invites', UNINVITED_EMAIL)));
    // Cannot read another user's invite or list invites
    await assertFails(getDoc(doc(strangerDb, 'invites', EDITOR_EMAIL)));
    await assertFails(getDocs(collection(strangerDb, 'invites')));

    // Cannot self-activate membership without invite
    await assertFails(
      setDoc(doc(strangerDb, 'members', UNINVITED_UID), {
        uid: UNINVITED_UID,
        email: UNINVITED_EMAIL,
        status: 'active',
        isolatedSpace: false,
        sharedModules: {},
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );

    // Cannot read or write owner's expenses or own un-onboarded space
    await assertFails(getDoc(doc(strangerDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertFails(
      setDoc(
        doc(strangerDb, 'users', OWNER_UID, 'expenses', 'exp-2'),
        makeExpense('exp-2', UNINVITED_UID),
      ),
    );
    await assertFails(
      setDoc(
        doc(strangerDb, 'users', UNINVITED_UID, 'expenses', 'exp-self'),
        makeExpense('exp-self', UNINVITED_UID),
      ),
    );
  });

  it('allows invited user first-login activation with exact role and blocks privilege escalation', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);

    await assertSucceeds(
      setDoc(doc(ownerDb, 'invites', VIEWER_EMAIL), {
        emailLower: VIEWER_EMAIL,
        targetOwnerUid: OWNER_UID,
        modules: { expenses: 'viewer' },
        invitedByUid: OWNER_UID,
        createdAt: NOW,
      }),
    );

    const viewerDb = authedDb(VIEWER_UID, VIEWER_EMAIL);

    // Attempting to escalate viewer -> editor during activation MUST fail
    await assertFails(
      setDoc(doc(viewerDb, 'members', VIEWER_UID), {
        uid: VIEWER_UID,
        email: VIEWER_EMAIL,
        status: 'active',
        isolatedSpace: false,
        sharedModules: { expenses: { ownerUid: OWNER_UID, role: 'editor' } },
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertFails(
      setDoc(doc(viewerDb, 'users', OWNER_UID, 'moduleGrants', VIEWER_UID), {
        granteeUid: VIEWER_UID,
        email: VIEWER_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    // Exact match to invite succeeds
    await assertSucceeds(
      setDoc(doc(viewerDb, 'members', VIEWER_UID), {
        uid: VIEWER_UID,
        email: VIEWER_EMAIL,
        status: 'active',
        isolatedSpace: false,
        sharedModules: { expenses: { ownerUid: OWNER_UID, role: 'viewer' } },
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(viewerDb, 'users', OWNER_UID, 'moduleGrants', VIEWER_UID), {
        granteeUid: VIEWER_UID,
        email: VIEWER_EMAIL,
        modules: { expenses: 'viewer' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
  });

  it('grants full access to Owner, read+write to Editor, read-only to Viewer, and denies non-granted collections', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);

    // Seed owner expense + editor & viewer grants
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-1'), makeExpense('exp-1', OWNER_UID)),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', EDITOR_UID), {
        uid: EDITOR_UID,
        email: EDITOR_EMAIL,
        status: 'active',
        isolatedSpace: false,
        sharedModules: { expenses: { ownerUid: OWNER_UID, role: 'editor' } },
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'moduleGrants', EDITOR_UID), {
        granteeUid: EDITOR_UID,
        email: EDITOR_EMAIL,
        modules: { expenses: 'editor' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', VIEWER_UID), {
        uid: VIEWER_UID,
        email: VIEWER_EMAIL,
        status: 'active',
        isolatedSpace: false,
        sharedModules: { expenses: { ownerUid: OWNER_UID, role: 'viewer' } },
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'moduleGrants', VIEWER_UID), {
        granteeUid: VIEWER_UID,
        email: VIEWER_EMAIL,
        modules: { expenses: 'viewer' },
        grantedByUid: OWNER_UID,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    const editorDb = authedDb(EDITOR_UID, EDITOR_EMAIL);
    const viewerDb = authedDb(VIEWER_UID, VIEWER_EMAIL);

    // Editor can read, create (with own createdByUid), and soft-delete/update
    await assertSucceeds(getDoc(doc(editorDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertSucceeds(
      setDoc(
        doc(editorDb, 'users', OWNER_UID, 'expenses', 'exp-2'),
        makeExpense('exp-2', EDITOR_UID),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(editorDb, 'users', OWNER_UID, 'expenses', 'exp-2'), {
        deletedAt: NOW,
        updatedAt: NOW,
      }),
    );
    // Editor cannot spoof createdByUid or hard-delete
    await assertFails(
      setDoc(
        doc(editorDb, 'users', OWNER_UID, 'expenses', 'exp-spoof'),
        makeExpense('exp-spoof', OWNER_UID),
      ),
    );
    await assertFails(deleteDoc(doc(editorDb, 'users', OWNER_UID, 'expenses', 'exp-2')));
    // Editor cannot access non-granted collections under owner space
    await assertFails(getDoc(doc(editorDb, 'users', OWNER_UID, 'privateNotes', 'n-1')));

    // Viewer can read granted module, cannot write
    await assertSucceeds(getDoc(doc(viewerDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertFails(
      setDoc(
        doc(viewerDb, 'users', OWNER_UID, 'expenses', 'exp-v'),
        makeExpense('exp-v', VIEWER_UID),
      ),
    );
    await assertFails(
      updateDoc(doc(viewerDb, 'users', OWNER_UID, 'expenses', 'exp-1'), {
        updatedAt: NOW,
      }),
    );
  });

  it('isolates non-family onboarded users to their own space and blocks revoked members everywhere', async () => {
    const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL);

    await assertSucceeds(
      setDoc(doc(ownerDb, 'users', OWNER_UID, 'expenses', 'exp-1'), makeExpense('exp-1', OWNER_UID)),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', ISOLATED_UID), {
        uid: ISOLATED_UID,
        email: ISOLATED_EMAIL,
        status: 'active',
        isolatedSpace: true,
        sharedModules: {},
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(ownerDb, 'members', REVOKED_UID), {
        uid: REVOKED_UID,
        email: REVOKED_EMAIL,
        status: 'revoked',
        isolatedSpace: false,
        sharedModules: {},
        onboardedAt: NOW,
        updatedAt: NOW,
      }),
    );
    // Even if a stale grant doc existed, status == 'revoked' MUST still deny access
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

    const isolatedDb = authedDb(ISOLATED_UID, ISOLATED_EMAIL);
    await assertSucceeds(
      setDoc(
        doc(isolatedDb, 'users', ISOLATED_UID, 'expenses', 'exp-iso'),
        makeExpense('exp-iso', ISOLATED_UID),
      ),
    );
    await assertFails(getDoc(doc(isolatedDb, 'users', OWNER_UID, 'expenses', 'exp-1')));

    const revokedDb = authedDb(REVOKED_UID, REVOKED_EMAIL);
    await assertFails(getDoc(doc(revokedDb, 'users', OWNER_UID, 'expenses', 'exp-1')));
    await assertFails(
      setDoc(
        doc(revokedDb, 'users', OWNER_UID, 'expenses', 'exp-rev'),
        makeExpense('exp-rev', REVOKED_UID),
      ),
    );
    await assertFails(
      setDoc(
        doc(revokedDb, 'users', REVOKED_UID, 'expenses', 'exp-rev-self'),
        makeExpense('exp-rev-self', REVOKED_UID),
      ),
    );
  });
});
