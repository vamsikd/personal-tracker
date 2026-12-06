# ADR-0004: Decoupled App Invites & Peer-to-Peer Opt-In Module Sharing

- **Status:** Accepted
- **Date:** 2026-12-06
- **Scope:** Repo-wide
- **Related BoW:** [07-decouple-invites-and-module-sharing.md](../../apps/mobile/docs/bow/07-decouple-invites-and-module-sharing.md)
- **Supersedes / Superseded By:** Partially supersedes [ADR-0003](0003-invite-only-onboarding-and-module-sharing.md) (decouples onboarding invites from module sharing, removes `isolatedSpace`, and generalizes sharing to peer-to-peer)

## Context

`ADR-0003` combined two distinct responsibilities inside a single flow and Firestore document (`invites/{emailLower}`):
1. **App-level onboarding allowlist** (controlling which Gmail accounts are allowed to enter the private app on the ₹0 Firebase Spark free tier).
2. **Module-level family sharing** (granting `viewer`/`editor` access to `OWNER_UID`'s modules).

During design review before `BOW-02`, four structural issues surfaced with that coupled model:
- **Stale invite drift:** `invites/{emailLower}` remained in Firestore after first login with only the initial modules, drifting out of sync with `members/{uid}` and `moduleGrants/{uid}` as permissions evolved, and causing repeat invites for already-onboarded emails to silently no-op.
- **No clean independent-user onboarding:** Every UI invite passed `targetOwnerUid = OWNER_UID` (`isolatedSpace: false`), making it impossible from the UI to onboard a friend or family member into their own private space without sharing the Owner's modules.
- **Confusing `isolatedSpace` flag & mixed-module gap:** Storing `isolatedSpace: false` on the Owner and family members prevented a family member from sharing one module (e.g., Expense Tracker) while using unshared future modules independently in their own space.
- **Owner-only sharing bottleneck:** Only `OWNER_UID` could share modules—two other onboarded users (e.g., another couple using the app independently) could not share a module with each other.

We need a streamlined architecture that cleanly separates **Super-Admin App Onboarding** from **Peer-to-Peer Opt-In Module Sharing**, preserves strict **₹0 Firebase Spark** execution (no Cloud Functions), commits **zero PII** to Git, and maps 1-to-1 to Phase 2 `.NET` + Neon Postgres.

## Decision

Decouple **App Onboarding (`Invites`)** from **Module Sharing (`Module Sharing`)** across Firestore collections, security rules, app layers, and Settings UI:

1. **Super-Admin-Only One-Time App Invites (`/invites/{emailLower}`):**
   - `/invites/{emailLower}` becomes a pure app allowlist: `{ emailLower, invitedByUid, createdAt }` — **no `modules` and no `targetOwnerUid`**.
   - Only Super-Admin (`OWNER_UID`) can create, list, or delete invites via **Settings → Invites & Members** (hidden from all non-admin users).
   - Uninvited Google accounts remain hard-blocked on the `Not Onboarded` screen with zero access to any other Firestore collection.
   - On an invited user's first Google Sign-In, their phone executes an atomic `writeBatch` creating `/members/{uid}` (`status: 'active'`, copying `invitedByUid` and `invitedAt` from the invite doc for a complete onboarding audit trail alongside `onboardedAt`) and **deleting `/invites/{emailLower}`**. `firestore.rules` verifies `invitedByUid`/`invitedAt` match the invite doc verbatim, makes them immutable on self-update, and allows self-deletion of `/invites/{callerEmailLower()}` **only** when `existsAfter(.../members/$(request.auth.uid))` is true. **Pending Invites** therefore reflects strictly unactivated invites with zero drift and zero audit loss.

2. **Independent Personal Space by Default (Remove `isolatedSpace`):**
   - Remove `isolatedSpace` from `MemberDoc`, `accessRepository`, and `firestore.rules`.
   - Every active member (`members/{uid}.status == 'active'`) automatically owns their own isolated data paths under `/users/{uid}/<module>/*` and can manage their own `/users/{uid}/moduleGrants/*`.
   - Any module that is *not* actively shared with a user operates independently in their own `/users/{theirUid}/<module>/*` space.

3. **Peer-to-Peer Opt-In Module Sharing (`/shareInvites/{shareId}` + `/users/{ownerUid}/moduleGrants/{granteeUid}`):**
   - Any active member can open **Settings → Module Sharing** (visible to all active users) and offer to share one of *their own* modules (`viewer` or `editor`) with another onboarded user by entering their Gmail address.
   - Offers live in top-level `/shareInvites/{shareId}` using deterministic ID `${fromUid}__${moduleKey}__${toEmailLower}` with `{ id, fromUid, fromEmail, fromDisplayName, toEmailLower, toUid, moduleKey, role, status: 'pending' | 'accepted' | 'declined' | 'revoked', createdAt, updatedAt }`.
   - **Privacy without directory enumeration:** Regular users cannot list `/members`. Senders write an offer addressed to `toEmailLower`; recipients only read/query `/shareInvites` where `toEmailLower == callerEmailLower()`.
   - **Explicit Recipient Acceptance:** When the recipient taps **Accept**, their phone runs an atomic `writeBatch`:
     1. Updates `/shareInvites/{shareId}` (`status: 'accepted'`, `toUid: callerUid`) — rules enforce all other fields remain immutable so roles cannot be forged.
     2. Creates/updates `/users/{fromUid}/moduleGrants/{callerUid}` granting the exact `moduleKey: role` from the pending `/shareInvites/{shareId}` doc (verified server-side by `firestore.rules`).
     3. Records the active space pointer in their own `/members/{callerUid}.sharedModules[moduleKey] = { ownerUid: fromUid, role, shareInviteId }` (authoritative access checks always read `moduleGrants`, never `members.sharedModules`).
   - **One active shared space per module:** A recipient can hold at most one active shared space per `moduleKey` at a time and must tap **Leave Share** before accepting a different owner's share for that same module. Leaving deletes their `/users/{ownerUid}/moduleGrants/{callerUid}` doc, updates `/shareInvites/{shareId}` to `'revoked'`, removes the pointer from their `members/{uid}.sharedModules`, and returns the module cleanly to their personal `/users/{callerUid}/<module>/*` space (personal data is never deleted).
   - **Sharer Role Changes & Revocation (No Cross-User Writes to `/members`):** The sharer updates or deletes `/users/{fromUid}/moduleGrants/{granteeUid}` and updates `/shareInvites/{shareId}` directly. On launch and foreground resume, the recipient's `AccessProvider` verifies each active pointer against `/users/{ownerUid}/moduleGrants/{callerUid}` (1 read per active share) and checks pending incoming `/shareInvites`, refreshing local state, clearing TanStack Query cache, and displaying an accept/decline or sharing-updated dialog.

4. **Single Source of Truth for Static Module Catalog & Minimal UI Labels:**
   - Consolidate static module keys, titles, and subtitles into one core catalog (`src/core/modules/`) referenced by both `src/core/access/` and `src/components/shell/moduleRegistry.ts` (verified by Jest).
   - Split Settings into two clear rows: **Invites & Members** (Super-Admin `OWNER_UID` only) and **Module Sharing** (all active users).
   - Keep top-bar workspace labels minimal: `Personal` for unshared/own modules, and `Shared · Editor` / `Shared · Read-only` when viewing another member's shared module.

5. **Phase 2 (`.NET` Web API + Neon Postgres) Parity:**
   - Mirror the decoupled model in Neon Postgres with four clean tables:
     - `invites (email_lower PK, invited_by_uid, created_at)` — deleted transactionally on activation
     - `members (uid PK, email, display_name, status, onboarded_at, updated_at)`
     - `share_invites (id PK, from_uid, to_email_lower, to_uid, module_key, role, status, created_at, updated_at)`
     - `module_grants (owner_uid, grantee_uid, module_key, role CHECK (role IN ('viewer', 'editor')), PRIMARY KEY (owner_uid, grantee_uid, module_key))`

## Alternatives Considered

### Option A: Keep Coupled `invites` + `isolatedSpace` and Add an Invite Mode Toggle in UI
- **Pros:** Minimal code and Firestore rules diff; rules already support `targetOwnerUid: null` (`isolatedSpace: true`).
- **Cons / Why Rejected:** Keeps onboarding and sharing conceptually tangled; `invites/{email}` still lingers and drifts unless separately cleaned up; users remain strictly *either* independent *or* shared (cannot share Expenses while keeping future modules private); and only `OWNER_UID` can ever share modules.

### Option B: Expose `/members` Email Lookup to All Active Users (Skip `/shareInvites`)
- **Pros:** One fewer Firestore collection; sharer could write directly into `/users/{fromUid}/moduleGrants/{granteeUid}` after looking up `granteeUid` by email.
- **Cons / Why Rejected:** Leaks all onboarded users' emails and UIDs to non-admin members (violating least-privilege privacy), forces immediate unilateral workspace switches without recipient consent, and requires either cross-user writes to another member's `/members/{uid}` doc or collection-group scans on every launch.

### Option C: Server-Side Share Activation via Firebase Cloud Functions
- **Pros:** Single server transaction handles email lookup, notifications, and grant synchronization automatically.
- **Cons / Why Rejected:** Requires upgrading Firebase from Spark to the paid **Blaze** plan, violating `AGENTS.md` §1 and `ADR-0001`'s strict ₹0 infrastructure budget.

## Consequences

### Positive
- Clean separation of concerns: **Invites** = Super-Admin app gate; **Module Sharing** = ongoing peer-to-peer feature sharing.
- Zero discrepancy between `invites` and `members` because invites are atomically consumed on first sign-in.
- Eliminates the confusing `isolatedSpace` flag—every active user naturally gets independent modules by default and opts into shared modules individually.
- Preserves strict privacy (no member-list enumeration for regular users) and ₹0 Firebase Spark cost (zero Cloud Functions, zero native rebuilds).

### Negative / Trade-offs
- Adds one additional top-level collection (`/shareInvites`) and requires a composite index or simple single-field equality queries (`toEmailLower` / `fromUid`) in Firestore.
- Any user onboarded by Super-Admin can store personal module data under their own `users/{theirUid}/*` path within the shared Spark free tier (acceptable for a trusted private invite-only group; Super-Admin retains full app-level revoke power).
- Accepting a share requires an explicit tap from the recipient (1 extra step compared to silent auto-sharing, though safer and clearer for users who already have personal data).

### Guardrails & Follow-ups
- Author comprehensive `@firebase/rules-unit-testing` coverage in `apps/mobile/tests/rules/firestore.rules.test.ts` for admin-only invites, atomic invite self-delete, independent member isolation, peer-to-peer share offer/accept/decline/leave/revoke, and role-tampering rejection.
- Mark `ADR-0003` as partially superseded once `ADR-0004` is accepted.
- Ensure `BOW-02` (Expense Tracker) builds directly against the decoupled `ResolvedModuleAccess` contract and never references `isolatedSpace`.
