# Slice 1.2 — Pure-BCL `PersonalTracker.Core`, `Auth.Abstractions` & Integration Events

- **Feature / Story:** `BOW-17` ([#133](https://github.com/vamsikd/personal-tracker/issues/133)) · Story 1 ([#134](https://github.com/vamsikd/personal-tracker/issues/134))
- **Branch:** `feat/bow-17-solution-and-shared-kernel`
- **Related ADR:** [ADR-0009: Generic .NET 10 Modular Monolith Architecture](../../adr/0009-dotnet-modular-monolith-architecture.md)

---

## 1. Purpose & Intent (*The Why*)

During Slice 1.2 we caught and fixed **two subtle architectural leaks** right away:

1. **Notifications DTOs & `INotificationDispatcher` do not belong in `Core`:** Putting module-specific contracts inside `PersonalTracker.Core` makes the shared kernel aware of `Notifications`. They belong inside `src/Modules/Notifications/PersonalTracker.Modules.Notifications.Contracts` (Story 4).
2. **Auth contracts should be their own standalone boundary:** Mixing Firebase/invite-only auth (`IMembershipStore`, `PolicyNames`) into `Core` blurs generic building blocks with app-specific auth. Extracting `PersonalTracker.Auth.Abstractions` lets only modules that need auth reference it — while Firebase options and handlers stay in Story 2 (`PersonalTracker.Auth`).

Result: **`PersonalTracker.Core`** stays 100% generic and reusable in *any* `.NET` project (zero module awareness, zero NuGet packages, zero ASP.NET Core reference).

---

## 2. Files Built in Slice 1.2

| Project / File | Layer | Purpose |
| :--- | :--- | :--- |
| [PersonalTracker.Core.csproj](../../../apps/api/src/PersonalTracker.Core/PersonalTracker.Core.csproj) | Pure BCL | Shared kernel (zero NuGet, zero `<FrameworkReference>`). |
| [Error.cs](../../../apps/api/src/PersonalTracker.Core/Primitives/Error.cs) | `Core.Primitives` | `ErrorType` enum (`Validation`, `Unauthorized`, `Forbidden`, `NotFound`, `Conflict`, `Failure`), `Error` record, `Error.None`, factory helpers. |
| [Result.cs](../../../apps/api/src/PersonalTracker.Core/Primitives/Result.cs) | `Core.Primitives` | `Result` and `Result<TValue>` enforcing strict success/failure invariants + implicit conversions. |
| [AuditableEntity.cs](../../../apps/api/src/PersonalTracker.Core/Primitives/AuditableEntity.cs) | `Core.Primitives` | Base record aligned with cross-phase fields (`Id`, `CreatedByUid`, `CreatedAt`, `UpdatedAt`, `DeletedAt`, `SchemaVersion`). |
| [IntegrationEventContracts.cs](../../../apps/api/src/PersonalTracker.Core/Events/IntegrationEventContracts.cs) | `Core.Events` | Generic `IIntegrationEvent`, `IEventBus`, and `IIntegrationEventHandler<TEvent>` abstractions (~25 lines, pure BCL). |
| [PersonalTracker.Auth.Abstractions.csproj](../../../apps/api/src/PersonalTracker.Auth.Abstractions/PersonalTracker.Auth.Abstractions.csproj) | Pure BCL | Standalone auth abstractions assembly referenced only by modules that need auth. |
| [MembershipContracts.cs](../../../apps/api/src/PersonalTracker.Auth.Abstractions/MembershipContracts.cs) | `Auth.Abstractions` | `CallerContext`, `MemberStatus`, `MemberRecord`, `ModuleGrantRecord`, `IMembershipStore`, `IMembershipAuthorizationService`. |
| [PolicyNames.cs](../../../apps/api/src/PersonalTracker.Auth.Abstractions/PolicyNames.cs) | `Auth.Abstractions` | Policy/scheme/header constants (`ActiveMember`, `InternalOidcScheme`, `InternalSweep`, `X-Internal-Auth`). |

*(Deferred to their true owners: `FirebaseAuthOptions` / `InternalAuthOptions` / Auth handlers → Story 2 `PersonalTracker.Auth`; `InProcessEventBus` → Story 2 `PersonalTracker.Infrastructure`; Notification DTOs / `INotificationDispatcher` → Story 4 `Modules/Notifications/PersonalTracker.Modules.Notifications.Contracts`.)*

---

## 3. Deep Dive — Inter-Module Communication & Events

### 3.1 The 3 Clean Patterns Between Modules
| Pattern | When to Use | Pros | Watch Out For |
| :--- | :--- | :--- | :--- |
| **Direct Contract via DI** (`Notifications.Contracts`) | Caller needs a **synchronous return value** (e.g., `SendNotificationResult`). | Simple, F12-traceable, easy to swap for HTTP later. | One-way compile-time ref to `*.Contracts`. |
| **Facade / Port Inversion** (own port + thin adapter) | Strict isolation where neither module references the other's `Contracts`. | 100% decoupled modules; orchestration rules stay out of `Host`. | Keep `Host` a thin composition root — never dump business `if/else` into `Host`. |
| **Integration Events (`IEventBus`)** | **1-to-many "something happened"** milestones (e.g., `EmailDraftCreatedIntegrationEvent`). | True fan-out (`Notifications` + `Audit` + `Analytics`); clean swap to RabbitMQ / Service Bus / Kafka. | Eventual consistency + indirection; overkill for simple request/response calls. |

### 3.2 Domain Events vs. Integration Events
A common point of confusion is whether Domain Events and Integration Events are the same thing. They are **not**:

- **Domain Event:** Raised *and consumed* **inside one module** (often inside the same DB transaction). Can carry rich internal domain objects. Never put Domain Events in `Core` or broadcast them to other modules.
- **Integration Event:** Public, flat, immutable, JSON-serializable, versioned fact (`EventId`, `OccurredAtUtc`, `SchemaVersion`) placed in the publishing module's `*.Contracts` project. Safe to send in-process today and over a message broker tomorrow.

```mermaid
flowchart LR
  Entity["Module A Entity (e.g., EmailIngestion / Expenses)"]
  DE["Private Domain Event (intra-module, same transaction)"]
  HandlerA["Module A Internal Handler (updates Module A state)"]
  IE["Flat Integration Event (in Module A *.Contracts)"]
  Bus["IEventBus (Today: InProcessEventBus / Tomorrow: RabbitMQ or Service Bus)"]
  HandlerB["Module B Handler (e.g., Notifications - idempotent via idempotencyKey)"]

  Entity --> DE --> HandlerA --> IE --> Bus --> HandlerB
```

### 3.3 Why This Splits Cleanly into Microservices Tomorrow
1. **Swap the broker in one DI line:** Replace `InProcessEventBus` with `ServiceBusEventBus` / `RabbitMqEventBus` (plus Transactional Outbox) and invoke the **exact same `IIntegrationEventHandler<TEvent>`** classes. Publishers and handlers stay untouched.
2. **Extract a module cleanly:** Move `Modules/Notifications/*` into its own Host container subscribing to the broker topic. At-least-once delivery is already safe because `Notifications` deduplicates via `idempotencyKey` (`TryClaimAsync`).

*(Cloud Run note: In-process handlers run inside the current HTTP request scope rather than a background `Channel<T>` queue because Cloud Run scales to zero and can terminate work after the HTTP response finishes.)*

---

## 4. Enterprise & Interview Scale-Up Lens

- **Result Pattern vs. Exceptions:**
  - *Expected outcomes* (`400` validation, `403` forbidden, `404` not found, `409` conflict) belong in `Result<T>` so failure paths are explicit in signatures and skip stack-trace allocation overhead.
  - *Unexpected faults* (dropped DB socket, corrupt config) still throw exceptions and flow through `UseExceptionHandler` → RFC 7807 `500` with zero leaked internals.
- **Preventing a Bloated Shared Kernel:**
  - *Q: What breaks if every module adds its DTOs and interfaces to `PersonalTracker.Core`?*
  - *A:* `Core` becomes a coupling hotspot where every module recompiles on any contract tweak. Keep `Core` limited to generic, domain-agnostic primitives; split domain contracts into `*.Contracts` and cross-cutting capabilities like `Auth.Abstractions` into focused assemblies.
- **`abstract record` vs. EF Core Entities (Ahead of `BOW-03`):**
  - Immutable `record` types excel for Firestore documents, DTOs, and pure domain snapshots (`this with { ... }`). When EF Core + Neon Postgres arrives in `BOW-03`, keep EF persistence models as mutable `class` entities (private setters) mapped to/from pure domain records rather than forcing `AuditableEntity` to serve as an EF-tracked entity.
