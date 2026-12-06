# BOW-07: Decouple App Invites & Peer-to-Peer Module Sharing

- **Scope:** apps/mobile
- **Status & Priority:** Tracked in [book-of-work.md](../../../../docs/book-of-work.md)
- **Spec:** N/A (access & sharing architecture refactor; governed by `ADR-0004`)
- **Related ADRs:** [ADR-0003](../../../../docs/adr/0003-invite-only-onboarding-and-module-sharing.md), [ADR-0004](../../../../docs/adr/0004-decoupled-invites-and-peer-module-sharing.md)
- **Created:** 2026-12-06
- **Last Updated:** 2026-12-06

## Session Handoff (Resume Here)

- **Last Completed:** Completed `BOW-07` end-to-end — accepted `ADR-0004`, decoupled Super-Admin app onboarding (`/invites` auto-deleted on activation with `invitedByUid`/`invitedAt` copied onto `members/{uid}`) from peer-to-peer opt-in module sharing (`/shareInvites` + `users/{ownerUid}/moduleGrants` + optional `spaceName` + sharer `Owner` mode), consolidated static module metadata in `src/core/modules/`, split Settings into **Invites & Members** (2 tabs) and **Module Sharing** (3 tabs + `Module Members` roster screen), added standard animated `TabBar` + `TabContent` and `InfoTip` UI primitives, unified compact `ScreenHeader` and card proportions, deployed `firestore.rules` to `personal-tracker-7ae26`, and verified on physical Android device.
- **Next Immediate Step:** Begin `BOW-02` (Expense Tracker + On-Device SMS Review Queue) via the `new-module` skill.
- **Open Blockers / Decisions:** None. Cut a fresh `preview` APK (`eas build --platform android --profile preview`) whenever ready to distribute standalone builds to family phones.

## Goal & Definition of Done

Cleanly separate **Super-Admin App Onboarding (`Invites`)** from **Ongoing Module Sharing (`Module Sharing`)** so that every invited user automatically operates in their own independent `users/{uid}/*` workspace by default (removing the `isolatedSpace` flag), while **any active user** can share individual modules (`viewer` / `editor`) with another active user via an opt-in accept flow—keeping unshared modules independent and strictly maintaining the ₹0 Firebase Spark budget.

- [x] `ADR-0004` authored and accepted; `docs/arch/01-security-model.md` and `apps/mobile/docs/arch/00-mobile-architecture.md` updated to match
- [x] `invites/{emailLower}` is strictly Super-Admin (`OWNER_UID`) app onboarding only (no `modules` field) and is atomically deleted when the user activates `members/{uid}` on first sign-in
- [x] `isolatedSpace` removed from `MemberDoc`, `accessRepository`, and `firestore.rules`; every active member owns `users/{theirUid}/*` by default
- [x] Peer-to-peer `/shareInvites/{shareId}` + `/users/{ownerUid}/moduleGrants/{granteeUid}` flow enforced in `firestore.rules` and covered by `@firebase/rules-unit-testing` (including non-admin invite denial, role-tampering rejection, accept/decline, role change, leave, and revoke)
- [x] Static module catalog consolidated into a single source of truth (no duplicate module labels across `core/access` and `components/shell`)
- [x] **Settings** shows two distinct rows: **Invites & Members** (visible to Super-Admin `OWNER_UID` only) and **Module Sharing** (visible to all active users)
- [x] `pnpm verify` and `pnpm --filter mobile test:rules` pass cleanly; updated `firestore.rules` deployed to Firebase Spark
- [x] `git status` verified clean with zero exposed secrets and commits authored with GitHub `noreply` email
- [x] Verified end-to-end on physical Android device (admin invite, independent user onboarding, peer-to-peer share + accept, role change/leave/revoke)

## Task Breakdown

### Phase 1: Architecture Decision & Docs Alignment

- [x] Author `docs/adr/0004-decoupled-invites-and-peer-module-sharing.md` via the `new-adr` skill (superseding the invite/sharing coupling in `ADR-0003`, documenting Phase 2 `.NET` + Neon parity for `share_invites` / `module_grants`)
- [x] Update `docs/arch/01-security-model.md` and `apps/mobile/docs/arch/00-mobile-architecture.md` to reflect decoupled `invites`, `members`, `shareInvites`, and `users/{ownerUid}/moduleGrants`
- [x] Review and accept `ADR-0004` before modifying code or rules

### Phase 2: Firestore Rules & Emulator Security Tests

- [x] Update `apps/mobile/firestore.rules`:
  - Restrict `/invites/{emailLower}` read/write strictly to `isOwner()`, allow self `get`, and allow self `delete` **only** when `existsAfter(/databases/$(database)/documents/members/$(request.auth.uid))`
  - Simplify `/members/{uid}` activation (drop `isolatedSpace` and invite-module matching; require `status == 'active'`)
  - Allow any active member (`request.auth.uid == targetOwnerUid && isActiveMember(targetOwnerUid)`) to manage their own `/users/{targetOwnerUid}/moduleGrants/{granteeUid}`, allow grantee `get` and self-`delete` (leave share), and allow grantee `create` only when validated against a matching pending `/shareInvites/{shareId}`
  - Add `/shareInvites/{shareId}` rules: active member can create/update/revoke offers where `fromUid == request.auth.uid`; recipient can query/read and accept/decline offers where `toEmailLower == callerEmailLower()` without forging role or owner
  - Ensure `/users/{targetOwnerUid}/expenses/{docId}` allows hard delete for `targetOwnerUid` (owner of that tenant space) and read/write per `moduleGrants`
- [x] Expand `apps/mobile/tests/rules/firestore.rules.test.ts` to cover:
  - Uninvited user hard-denied everywhere
  - Invited user atomic activation + invite auto-deletion
  - Non-admin blocked from creating/listing/deleting `/invites`
  - Independent member full read/write on own `users/{theirUid}/expenses` and denied on others
  - Peer-to-peer share offer create, recipient accept (valid + tampered role rejected), viewer write-deny, editor read/write, sharer role-change/revoke, and recipient leave-share

### Phase 3: Core Access Layer & Single Module Catalog

- [x] Consolidate static module keys and metadata (`expenses`, title, subtitle) into a single shared module catalog under `src/core/` (eliminating duplicated `MODULE_LABELS` vs `moduleRegistry.ts` titles) with a Jest consistency test
- [x] Split `src/core/access/` cleanly into:
  - `inviteRepository.ts` — Super-Admin onboarding allowlist (`listInvites`, `upsertInvite`, `deleteInvite`, `listMembers`, `revokeMember`) and first-login activation (`batch.set(memberRef)` + `batch.delete(inviteRef)`)
  - `sharingRepository.ts` — Peer-to-peer module sharing (`createShareInvite`, `listOutgoingShares`, `listIncomingShareInvites`, `acceptShareInvite`, `declineShareInvite`, `updateShareRole`, `revokeShare`, `leaveShare`)
- [x] Update `resolveModuleAccess`, `shareChangeDetector`, and `AccessProvider`:
  - Drop `isolatedSpace`; default every active member to `{ permission: 'owner', spaceOwnerUid: callerUid, isSharedSpace: false }` when a module is not shared
  - Enforce one active shared space per module per recipient (must leave existing shared space before accepting a new one for the same module)
  - On launch and foreground resume, check active grants + pending incoming `shareInvites`, clear TanStack Query cache on changes, and surface accept/decline or sharing-updated prompts
- [x] Update Jest unit tests for access resolution, share-change detection, and single-catalog consistency

### Phase 4: Settings & Management UI Split

- [x] Update `apps/mobile/app/settings.tsx` to show two distinct rows under **Family & Access** / **Account**:
  - **Invites & Members** (visible to `isOwner` / Super-Admin only) → `/admin-invites`
  - **Module Sharing** (visible to all active users) → `/module-sharing`
- [x] Create `apps/mobile/app/admin-invites.tsx` (Super-Admin only; pure Gmail allowlist without module pickers, Pending Invites list that auto-clears on onboarding, Onboarded Members list with app-level Revoke, and guard preventing re-inviting an already-active member)
- [x] Create `apps/mobile/app/module-sharing.tsx` (all active users; 2-tab layout — **Share** tab with Incoming Share Invites + Share a Module form with optional Family/shared name, and **Modules** tab listing all shared modules with chevron navigation to `app/module-members.tsx` showing Owner/member roster, live permission editing, Rename, Remove, and Leave Share)
- [x] Remove legacy `apps/mobile/app/access-family.tsx` (or redirect cleanly) and keep top bar workspace labels minimal (`Personal`, `Shared · Editor`, `Shared · Read-only`)
- [x] Update `app/_layout.tsx` modal handling for incoming share prompts and share-change alerts

### Phase 5: Verification, Rules Deploy & Device Check

- [x] Run `pnpm verify` (typecheck, ESLint + boundaries, Jest, gitleaks) and `pnpm --filter mobile test:rules`
- [x] Deploy updated `apps/mobile/firestore.rules` to Firebase Spark (`firebase deploy --only firestore:rules`)
- [x] Verify `git status` clean and no sensitive files tracked
- [x] Test end-to-end on physical Android device (Expo Dev Client reload — zero native module changes, so no EAS rebuild required!)

## Verification Log

| Date       | Check / Command | Result | Notes |
| :--------- | :-------------- | :----- | :---- |
| 2026-12-06 | BoW initialized | Pass   | Created via `new-bow` skill; queued at `P0` / `Planned` ahead of `BOW-02` so Expense Tracker builds on the decoupled sharing model from day 1. |
| 2026-12-06 | Phase 1 ADR & docs alignment | Pass   | Drafted `ADR-0004` (`Proposed`), synced `01-security-model.md` and `00-mobile-architecture.md`, verified relative links and `git status`. |
| 2026-12-06 | `pnpm verify` + `pnpm --filter mobile test:rules` (Phases 2–4) | Pass | `tsc --noEmit`, ESLint + boundaries, Jest 6/6 suites (25/25 tests), `gitleaks` 0 leaks, and Firestore emulator rules suite 5/5 tests all green. |
| 2026-12-06 | `firebase deploy --only firestore:rules --project personal-tracker-7ae26` | Pass | Compiled and released updated `ADR-0004` security rules to Cloud Firestore. |
| 2026-12-06 | Wrap-up (`spaceName`, 3-tab Sharing + `Module Members`, `TabBar`/`InfoTip`, audit fields, device check, `pnpm verify`, `test:rules`, rules deploy) | Pass | `tsc --noEmit`, ESLint + boundaries (0 warnings), Jest 6/6 suites (26/26 tests), `gitleaks` 0 leaks, emulator rules 5/5 tests, deployed updated `firestore.rules`, and verified UI + invite flow on physical Android phone via Expo Dev Client. |

## Key Decisions & Notes

- **Why `BOW-07` instead of renumbering `BOW-02`:** Per `docs/book-of-work.md` AI Maintenance Contract, `BOW-NN` IDs are strictly sequential and never reused or renumbered. Execution order is controlled by Priority (`P0`) and Status (`Planned` / `In Progress`), so `BOW-07` runs right before `BOW-02`.
- **Zero native rebuild needed:** This refactor touches only TypeScript code, UI screens, and `firestore.rules`—no new native modules are added, so testing works immediately on the existing Expo Dev Client APK.
- **Privacy without enumerating `/members`:** Peer-to-peer sharing uses `/shareInvites` keyed/addressed by `toEmailLower`, so regular users can send a share invite by email without being granted read access to other users' `/members` records.
- **Minimal top-bar labels + optional shared space name:** Unshared modules display `Personal`; shared modules display `<spaceName> · Owner` / `<spaceName> · Editor` / `<spaceName> · Read-only` (defaulting `<spaceName>` to `Shared`). App-level profile cards consistently display `Admin` / `Member`.
- **Audit trail without invite drift (Pattern 2):** On first sign-in, `invitedByUid` and `invitedAt` are atomically copied onto `members/{uid}` (verified & made immutable in `firestore.rules`) while deleting `/invites/{emailLower}` so **Pending Invites** stays strictly pending.
- **Reusable UI standards established:** Added `TabBar` + `TabContent` (bottom-bar `tabActive`/`tabInactive` icon + label + slim `1.5px` animated sliding underline + directional content motion), `InfoTip` (`SectionCard.infoTip` tap modal replacing inline helper paragraphs), and compact `ScreenHeader` / `GroupedSection` / `ListRow` / `SectionCard` proportions aligned with `AppTopBar`.
- **Module ownership transfer deferred to Phase 2:** Keeping `users/{ownerUid}/...` in Phase 1 avoids client-side document migration or `spaces/{spaceId}` indirection; ownership transfer can be added trivially in Phase 2 `.NET` + Neon Postgres if ever needed.
