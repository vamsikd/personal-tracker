# ADR-0003: Invite-Only Onboarding & Module-Level Family Sharing

- **Status:** Accepted
- **Date:** 2026-12-04
- **Scope:** Repo-wide
- **Related BoW:** [01-mobile-app-architecture-and-scaffold.md](../../apps/mobile/docs/bow/01-mobile-app-architecture-and-scaffold.md)
- **Supersedes / Superseded By:** Partially superseded by [ADR-0004](0004-decoupled-invites-and-peer-module-sharing.md) (decoupled invites & peer-to-peer sharing)

## Context

`personal-tracker` originally assumed a strict single-user model pinned solely to one `OWNER_UID` (`ADR-0001`). However, real household usage introduces two requirements before Phase 1 Firestore paths and security rules are written:

1. **Invite-Only Onboarding Gate:** Anyone who installs the APK and signs in with Google must be blocked unless explicitly onboarded first by the Owner (Admin), showing a friendly locked screen (*"This is a private app—please reach out to me to get onboarded first"*) and holding **zero** Firestore read/write access (protecting Spark free-tier quotas).
2. **Google-Doc-Style Family Sharing (Per-Module `viewer` / `editor`):** The Owner should be able to share an entire feature module (e.g., Expense Tracker) with a family member (e.g., spouse logging in with their own personal Gmail) so they see the exact same UI and data—either **read-only (`viewer`)** or **read + write (`editor`)**—while keeping other modules (e.g., future Gmail/Calendar) strictly private unless explicitly granted.

All of this must operate on **₹0 Firebase Spark** (no Cloud Functions / Blaze tier) and commit **zero personal email addresses** into this public GitHub repository.

## Decision

Extend the single-owner model to an **invite-only, module-level sharing model** anchored to the existing `users/{ownerUid}/...` path hierarchy:

1. **Admin Pin & Runtime-Only Allowlist (Zero PII in Git):**
   - Only the single opaque **`OWNER_UID`** is pinned as Admin in `firestore.rules` (and Phase 2 `.NET` config). Personal Gmail addresses are stored **strictly inside Firestore documents at runtime**, never in tracked source code or rule files.
   - Admin onboards or revokes users via **Settings → Access & Family** (visible only to `OWNER_UID`) or the Firebase Console.
2. **Invite-Only Onboarding Flow (`invites/{emailLower}` → `members/{uid}`):**
   - Admin writes `invites/{emailLower}` containing `{ targetOwnerUid, modules: { expenses: 'editor' | 'viewer' }, invitedByUid, createdAt }`.
   - On Google Sign-In:
     - If `members/{uid}` exists and is active, the user enters the app.
     - Otherwise, the client reads `invites/{request.auth.token.email.lower()}` (Firestore rules permit reading **only** a user's own verified email doc—listing/enumerating invites is denied).
     - If no invite exists, the app renders the locked **Not Onboarded** screen; all other Firestore paths remain hard-denied.
     - If an invite exists, first sign-in activates `members/{uid}` and copies initial module grants into `users/{targetOwnerUid}/moduleGrants/{uid}` (enforced atomically by `firestore.rules`).
3. **Google-Doc-Style Module Sharing (`users/{ownerUid}/moduleGrants/{granteeUid}`):**
   - All module data stays under `users/{ownerUid}/<collection>/{id}` (no separate household path migration needed).
   - Each module grant stores a permission per module key: `'viewer'` (read-only), `'editor'` (add, edit, soft-delete), or omitted (no access).
   - **Owner (`OWNER_UID`)** retains exclusive rights to manage invites, change `viewer`/`editor` grants, revoke members, and administer settings.
   - **UI & Server Parity:** Shared modules hide `+ Add` / `Edit` / `Delete` controls when permission is `'viewer'`, while `firestore.rules` (Phase 1) and `.NET` authorization policies (Phase 2) enforce `read` (`viewer | editor | owner`) and `write` (`editor | owner`) server-side.
   - **Attribution:** Add `createdByUid: string` to `BaseEntity` so shared modules display who added each record without row-level permission complexity.
4. **Mid-Flight Sharing UX & Zero Data Loss (Single-Read Detection):**
   - Whenever Admin (`OWNER_UID`) grants, changes (`editor` ↔ `viewer`), or revokes a module share for an already-onboarded member, the client updates both `users/{ownerUid}/moduleGrants/{memberUid}` (enforced by rules) and a `sharedModules` pointer map on `members/{memberUid}` (writable only by `OWNER_UID`).
   - On app launch and foreground resume, `src/core/access/` reads `members/{uid}` (1 read, zero scanning) and compares it to the last-acknowledged local access state.
   - If a share was added, changed, or revoked, the app displays an **in-app alert dialog** (no Cloud Function / FCM required on Phase 1 Spark; optional FCM push can be layered in Phase 2 via `.NET`), invalidates TanStack Query caches, and reloads the UI with a subtle **`Shared · Editor`** or **`Shared · Read-only`** header badge.
   - Any prior personal entries under `users/{memberUid}/<collection>` are **never deleted**; if the member already had `> 0` personal entries before joining a shared module, the dialog preserves them safely (still exportable) and offers a one-time option to copy them into the shared module with `createdByUid` intact.
5. **Non-Family Onboarded Users (Optional Future Isolation):**
   - If the Owner onboards someone without granting access to `OWNER_UID`'s modules (`targetOwnerUid: null`), they operate in their own isolated `users/{theirUid}/...` space without seeing the Owner's family data.
6. **Phase 2 (`.NET` Web API + Neon Postgres) Parity:**
   - Mirror the same model with two small tables: `members (uid, email, status)` and `module_grants (owner_uid, grantee_uid, module_key, role CHECK (role IN ('viewer', 'editor')))`.
   - `.NET` validates the Firebase JWT via Google JWKS, verifies active membership in `members`, and authorizes every module endpoint against `owner_uid == caller_uid` or `module_grants`.

## Alternatives Considered

### Option A: Separate `households/{householdId}/...` Collection Hierarchy
- **Pros:** Clean abstraction if many multi-person families share the app independently.
- **Cons / Why Rejected:** Adds unnecessary path indirection for a personal/family app and makes per-module sharing (sharing Expense Tracker while keeping Gmail private) require splitting collections across two root hierarchies anyway. Keeping `users/{ownerUid}/...` with `moduleGrants` is simpler and supports both shared and private modules uniformly.

### Option B: Per-Expense Row-Level Sharing Flags (`isShared: boolean`)
- **Pros:** Lets a user mix private and shared expenses inside one list.
- **Cons / Why Rejected:** High UX friction (easy to accidentally mark a shared expense private or vice versa), complex Firestore query & rules predicates, and does not match the intuitive "Google Doc share" mental model where an entire module is shared with a clear `viewer` or `editor` role.

### Option C: Firebase Auth Blocking Functions (`beforeUserCreated`) on Blaze Plan
- **Pros:** Rejects uninvited sign-ups inside Firebase Auth before a UID is even issued.
- **Cons / Why Rejected:** Requires upgrading the Firebase project to the paid **Blaze** plan (Identity Platform + Cloud Functions), violating `AGENTS.md` §1 and `ADR-0001`'s strict Spark-only guardrail.

## Consequences

### Positive
- Supports wife/family access with personal Gmail sign-in and crisp `viewer` vs. `editor` control while staying strictly **₹0 on Firebase Spark**.
- Zero personal email addresses ever enter Git, tracked rules, or build artifacts.
- Uninvited Google sign-ins cannot read or write any data or burn Spark storage/write quotas.
- Existing `users/{ownerUid}/...` paths remain unchanged, and Phase 2 `.NET` + Neon Postgres translates directly into two tiny tables.

### Negative / Trade-offs
- Uninvited users technically create an idle Firebase Auth record on Google Sign-In before hitting the Firestore allowlist gate (harmless: zero Firestore access, zero cost, and cannot enumerate other users).
- Firestore rules perform 1 `get()`/`exists()` check against `moduleGrants` for non-owner reads/writes (negligible within Spark's 50k reads/day limit for a family).
- Revoking a user from `editor` to `viewer` while their phone is offline takes effect on reconnect, when Firestore rejects any queued writes and TanStack Query rolls back cleanly.

### Guardrails & Follow-ups
- Add `createdByUid: string` to `BaseEntity` and introduce `src/core/access/` (`ModulePermission`, onboarding gate, grant resolution) in `apps/mobile/docs/arch/00-mobile-architecture.md`.
- Cover all access paths in `@firebase/rules-unit-testing` during `BOW-01` Phase 3: uninvited deny, invited activation, owner full access, editor read/write, viewer read-only (write deny), non-granted module deny, and revoked user deny.
- Keep **Settings → Access & Family** minimal in `BOW-01` Phase 3 (add Gmail invite, pick `viewer`/`editor` per module, revoke access).
