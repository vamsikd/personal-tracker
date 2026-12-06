# BOW-07: Decouple App Invites & Peer-to-Peer Module Sharing

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A (access & sharing architecture refactor; governed by `ADR-0004`)
- **Related ADRs:** [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md), [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md)
- **Created:** 2026-12-06
- **Last Updated:** 2026-12-06

## Session Handoff (Resume Here)

- **Last Completed:** Completed Phase 1 — `ADR-0004` accepted (`ADR-0003` marked partially superseded) and synced `docs/arch/01-security-model.md` and `apps/mobile/docs/arch/00-mobile-architecture.md`.
- **Next Immediate Step:** Execute Phase 2 (`firestore.rules` + emulator rules test suite).
- **Open Blockers / Decisions:** None.

## Goal & Definition of Done

Cleanly separate **Super-Admin App Onboarding (`Invites`)** from **Ongoing Module Sharing (`Module Sharing`)** so that every invited user automatically operates in their own independent `users/{uid}/*` workspace by default (removing the `isolatedSpace` flag), while **any active user** can share individual modules (`viewer` / `editor`) with another active user via an opt-in accept flow—keeping unshared modules independent and strictly maintaining the ₹0 Firebase Spark budget.

- [x] `ADR-0004` authored and accepted; `docs/arch/01-security-model.md` and `apps/mobile/docs/arch/00-mobile-architecture.md` updated to match
- [ ] `invites/{emailLower}` is strictly Super-Admin (`OWNER_UID`) app onboarding only (no `modules` field) and is atomically deleted when the user activates `members/{uid}` on first sign-in
- [ ] `isolatedSpace` removed from `MemberDoc`, `accessRepository`, and `firestore.rules`; every active member owns `users/{theirUid}/*` by default
- [ ] Peer-to-peer `/shareInvites/{shareId}` + `/users/{ownerUid}/moduleGrants/{granteeUid}` flow enforced in `firestore.rules` and covered by `@firebase/rules-unit-testing` (including non-admin invite denial, role-tampering rejection, accept/decline, role change, leave, and revoke)
- [ ] Static module catalog consolidated into a single source of truth (no duplicate module labels across `core/access` and `components/shell`)
- [ ] **Settings** shows two distinct rows: **Invites & Members** (visible to Super-Admin `OWNER_UID` only) and **Module Sharing** (visible to all active users)
- [ ] `pnpm verify` and `pnpm --filter mobile test:rules` pass cleanly; updated `firestore.rules` deployed to Firebase Spark
- [ ] `git status` verified clean with zero exposed secrets and commits authored with GitHub `noreply` email
- [ ] Verified end-to-end on physical Android device (admin invite, independent user onboarding, peer-to-peer share + accept, role change/leave/revoke)

## Task Breakdown

### Phase 1: Architecture Decision & Docs Alignment

- [x] Author `docs/adr/0004-decoupled-invites-and-peer-module-sharing.md` via the `new-adr` skill (superseding the invite/sharing coupling in `ADR-0003`, documenting Phase 2 `.NET` + Neon parity for `share_invites` / `module_grants`)
- [x] Update `docs/arch/01-security-model.md` and `apps/mobile/docs/arch/00-mobile-architecture.md` to reflect decoupled `invites`, `members`, `shareInvites`, and `users/{ownerUid}/moduleGrants`
- [x] Review and accept `ADR-0004` before modifying code or rules

### Phase 2: Firestore Rules & Emulator Security Tests

- [ ] Update `apps/mobile/firestore.rules`:
  - Restrict `/invites/{emailLower}` read/write strictly to `isOwner()`, allow self `get`, and allow self `delete` **only** when `existsAfter(/databases/$(database)/documents/members/$(request.auth.uid))`
  - Simplify `/members/{uid}` activation (drop `isolatedSpace` and invite-module matching; require `status == 'active'`)
  - Allow any active member (`request.auth.uid == targetOwnerUid && isActiveMember(targetOwnerUid)`) to manage their own `/users/{targetOwnerUid}/moduleGrants/{granteeUid}`, allow grantee `get` and self-`delete` (leave share), and allow grantee `create` only when validated against a matching pending `/shareInvites/{shareId}`
  - Add `/shareInvites/{shareId}` rules: active member can create/update/revoke offers where `fromUid == request.auth.uid`; recipient can query/read and accept/decline offers where `toEmailLower == callerEmailLower()` without forging role or owner
  - Ensure `/users/{targetOwnerUid}/expenses/{docId}` allows hard delete for `targetOwnerUid` (owner of that tenant space) and read/write per `moduleGrants`
- [ ] Expand `apps/mobile/tests/rules/firestore.rules.test.ts` to cover:
  - Uninvited user hard-denied everywhere
  - Invited user atomic activation + invite auto-deletion
  - Non-admin blocked from creating/listing/deleting `/invites`
  - Independent member full read/write on own `users/{theirUid}/expenses` and denied on others
  - Peer-to-peer share offer create, recipient accept (valid + tampered role rejected), viewer write-deny, editor read/write, sharer role-change/revoke, and recipient leave-share

### Phase 3: Core Access Layer & Single Module Catalog

- [ ] Consolidate static module keys and metadata (`expenses`, title, subtitle) into a single shared module catalog under `src/core/` (eliminating duplicated `MODULE_LABELS` vs `moduleRegistry.ts` titles) with a Jest consistency test
- [ ] Split `src/core/access/` cleanly into:
  - `inviteRepository.ts` — Super-Admin onboarding allowlist (`listInvites`, `upsertInvite`, `deleteInvite`, `listMembers`, `revokeMember`) and first-login activation (`batch.set(memberRef)` + `batch.delete(inviteRef)`)
  - `sharingRepository.ts` — Peer-to-peer module sharing (`createShareInvite`, `listOutgoingShares`, `listIncomingShareInvites`, `acceptShareInvite`, `declineShareInvite`, `updateShareRole`, `revokeShare`, `leaveShare`)
- [ ] Update `resolveModuleAccess`, `shareChangeDetector`, and `AccessProvider`:
  - Drop `isolatedSpace`; default every active member to `{ permission: 'owner', spaceOwnerUid: callerUid, isSharedSpace: false }` when a module is not shared
  - Enforce one active shared space per module per recipient (must leave existing shared space before accepting a new one for the same module)
  - On launch and foreground resume, check active grants + pending incoming `shareInvites`, clear TanStack Query cache on changes, and surface accept/decline or sharing-updated prompts
- [ ] Update Jest unit tests for access resolution, share-change detection, and single-catalog consistency

### Phase 4: Settings & Management UI Split

- [ ] Update `apps/mobile/app/settings.tsx` to show two distinct rows under **Family & Access** / **Account**:
  - **Invites & Members** (visible to `isOwner` / Super-Admin only) → `/admin-invites`
  - **Module Sharing** (visible to all active users) → `/module-sharing`
- [ ] Create `apps/mobile/app/admin-invites.tsx` (Super-Admin only; pure Gmail allowlist without module pickers, Pending Invites list that auto-clears on onboarding, Onboarded Members list with app-level Revoke, and guard preventing re-inviting an already-active member)
- [ ] Create `apps/mobile/app/module-sharing.tsx` (all active users; Incoming Share Invites with Accept/Decline, Share a Module form with email + module + Viewer/Editor selector, Shared By Me list with role switch & Revoke, and Shared With Me list with Leave Share)
- [ ] Remove legacy `apps/mobile/app/access-family.tsx` (or redirect cleanly) and keep top bar workspace labels minimal (`Personal`, `Shared · Editor`, `Shared · Read-only`)
- [ ] Update `app/_layout.tsx` modal handling for incoming share prompts and share-change alerts

### Phase 5: Verification, Rules Deploy & Device Check

- [ ] Run `pnpm verify` (typecheck, ESLint + boundaries, Jest, gitleaks) and `pnpm --filter mobile test:rules`
- [ ] Deploy updated `apps/mobile/firestore.rules` to Firebase Spark (`firebase deploy --only firestore:rules`)
- [ ] Verify `git status` clean and no sensitive files tracked
- [ ] Test end-to-end on physical Android device (Expo Dev Client reload — zero native module changes, so no EAS rebuild required!)

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-06 | BoW initialized | Pass   | Created via `new-bow` skill; queued at `P0` / `Planned` ahead of `BOW-02` so Expense Tracker builds on the decoupled sharing model from day 1. |
| 2026-12-06 | Phase 1 ADR & docs alignment | Pass   | Drafted `ADR-0004` (`Proposed`), synced `01-security-model.md` and `00-mobile-architecture.md`, verified relative links and `git status`. |

## Key Decisions & Notes

- **Why `BOW-07` instead of renumbering `BOW-02`:** Per `docs/book-of-work.md` AI Maintenance Contract, `BOW-NN` IDs are strictly sequential and never reused or renumbered. Execution order is controlled by Priority (`P0`) and Status (`Planned` / `In Progress`), so `BOW-07` runs right before `BOW-02`.
- **Zero native rebuild needed:** This refactor touches only TypeScript code, UI screens, and `firestore.rules`—no new native modules are added, so testing works immediately on the existing Expo Dev Client APK.
- **Privacy without enumerating `/members`:** Peer-to-peer sharing uses `/shareInvites` keyed/addressed by `toEmailLower`, so regular users can send a share invite by email without being granted read access to other users' `/members` records.
- **Minimal top-bar labels:** Keep regular non-shared views clean without extra role badges; show subtle shared indicators (`Shared · Editor` / `Shared · Read-only`) only when viewing a module shared by someone else.
