# SPEC-NN: [Feature / Module Name]

- **Scope:** apps/mobile | apps/api
- **BoW:** <!-- Relative link to the BoW implementing this spec -->
- **Related ADRs:** <!-- Relative links, or None -->
- **Status:** Draft | Approved
- **Last Updated:** YYYY-MM-DD

## Problem & Goal

<!-- 2–4 sentences: what personal problem this solves and what "useful" looks like. -->

## User Stories

<!-- Single-user stories: "As the owner, I want ... so that ...". Keep to the MVP. -->

- As the owner, I want [capability] so that [outcome].

## Scope

### In Scope (MVP)
- <!-- Concrete capability -->

### Out of Scope
- <!-- Explicitly deferred items -->

## Domain Model

<!-- Entities extend BaseEntity (id, createdByUid, createdAt, updatedAt, deletedAt, schemaVersion). Money in integer paise, dates as ISO 8601. -->

| Entity | Field | Type | Rules / Validation |
| :----- | :---- | :--- | :----------------- |
| [Entity] | `amountPaise` | `int` | `> 0` |

## Repository Interface

<!-- Promise-based methods; all may reject with RepositoryError. No realtime subscriptions. -->

```ts
export interface [Module]Repository {
  list(params?: {}): Promise<[Entity][]>;
}
```

## Screens & UX States

<!-- For each screen: purpose, primary action, and Loading / Empty / Error-Offline / Confirm behaviour. -->

| Screen | Purpose | Primary Action | Empty State Copy |
| :----- | :------ | :------------- | :--------------- |

## Security & Data

- **Firestore path(s):** `users/{ownerUid}/[collection]/{id}`
- **Sharing & Permissions:** <!-- Shareable via `moduleGrants` (`viewer` read-only / `editor` read+write) or Owner-only private -->
- **Rule validations:** <!-- Required keys, types, immutable fields (`id`, `createdByUid`, `createdAt`) -->
- **Export:** <!-- How this module's data is included in the JSON/CSV export -->

## Acceptance Criteria

- [ ] <!-- Testable criterion -->
- [ ] Read-only (`viewer`) hides write actions and `editor` allows add/edit/soft-delete (if shareable)
- [ ] Repository contract tests pass for the active adapter
- [ ] Rules tests cover owner allow + editor allow + viewer read-only (write deny) + non-granted/uninvited deny + invalid payload deny
- [ ] Verified on a physical device (online and airplane mode)

## Open Questions

- <!-- None, or specific question -->
