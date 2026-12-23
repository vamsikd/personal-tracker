# ADR-0009: Generic .NET 10 Modular Monolith Architecture (`apps/api`)

- **Status:** Accepted
- **Date:** 2026-12-23
- **Scope:** Repo-wide
- **Related BoW:** [Master Book of Work](../book-of-work.md) (`BOW-17`)
- **Supersedes / Superseded By:** Amends [ADR-0001](0001-phased-zero-cost-architecture.md), [ADR-0007](0007-background-sms-sync-and-generic-notification-service.md), and [ADR-0008](0008-gmail-apps-script-email-ingestion-and-cross-channel-dedupe.md)

## Context

`personal-tracker` originally placed its first backend capability (`BOW-12`) in a standalone microservice folder (`apps/services/notification-service/`) while keeping `apps/api/` reserved for future Phase 2 Postgres workloads (`BOW-03`).

That split immediately created friction once a second backend capability arrived in [ADR-0008](0008-gmail-apps-script-email-ingestion-and-cross-channel-dedupe.md) (`BOW-13`):

1. **₹0 budget & Always Free Artifact Registry limit:** GCP Artifact Registry's free tier is capped at **0.5 GB**. Separate microservice containers multiply stored image layers, cold starts, CI jobs, and Cloud Run deployment pipelines.
2. **Unnecessary distributed-system overhead:** A personal/family app does not need microservice boundaries, service-to-service HTTP auth, or network hops between capabilities like `EmailIngestion` and `Notifications`—they can communicate cleanly in-process.
3. **Naming & structural mismatch:** Piggybacking `EmailIngestion` inside a folder named `apps/services/notification-service/` blurs module ownership and makes future Phase 2 modules (`Expenses`, `MutualFunds`, `Gmail`/`Calendar`) harder to place cleanly.
4. **Inconsistent endpoint style:** Standard ASP.NET Core Controllers provide familiar, uniform attribute-based routing, authorization, and `ProblemDetails` handling across a multi-module codebase without mixing Minimal APIs and Controllers.

## Decision

Consolidate all `.NET 10` backend capabilities into a **single generic Modular Monolith under `apps/api/`** (`PersonalTracker.Api.sln`), deployed as one Cloud Run service (`personal-tracker-api`) in GCP Project B while keeping Firebase Project A unbilled on Spark:

1. **Generic Solution & Shared Platform Layout (`apps/api/`):**
   - `Directory.Build.props` (`net10.0`, `<Nullable>enable</Nullable>`, `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>`) and `Directory.Packages.props` (Central Package Management).
   - `PersonalTracker.Core` *(pure BCL only)*: shared `Result`/`Result<T>`, typed `Error`, `AuditableEntity` (aligned with cross-phase base fields), `CallerContext`, `MemberRecord`/`ModuleGrantRecord`, `IMembershipStore`, `IMembershipAuthorizationService`, `PolicyNames`, shared auth options, and cross-module contracts (starting with `INotificationDispatcher`).
   - `PersonalTracker.Core.Web` *(ASP.NET Core only, zero Infra SDKs)*: shared `ApiControllerBase` mapping `Result` to RFC 7807 `ProblemDetails`/`ValidationProblemDetails` and `ClaimsPrincipal` helpers.
   - `PersonalTracker.Infrastructure` *(shared platform adapters)*: `FirestoreOptions`, `FirestoreDbFactory` (singleton), `FirestoreMembershipStore`, `MembershipAuthorizationService`, Firebase JWT/JWKS authentication, `ActiveMemberAuthorizationHandler`, `InternalSweepAuthorizationHandler`, default-deny `FallbackPolicy`, and `AddPlatformInfrastructure()`.
   - `PersonalTracker.Host` *(thin composition root)*: `Program.cs` using `AddControllers()` + `AddApplicationPart(...)` per module (no Minimal APIs), `HealthController` (`GET /healthz`), `MeController` (`GET /api/v1/me`), and multi-stage `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled` `Dockerfile` (`<= 80 MB`, non-root `$APP_UID`, `PORT` default `8080`).

2. **Uniform 4-Project Clean Architecture per Module (`src/Modules/<ModuleName>/`):**
   - `*.Domain`: pure entities, state transitions, and outbound port interfaces (refs BCL + `PersonalTracker.Core` only).
   - `*.Application`: use-case services, validators, authorization, and `Result<T>` contracts (refs own `*.Domain` + `PersonalTracker.Core` only).
   - `*.Infrastructure`: module-private SDK/persistence adapters (refs own `*.Domain`, own `*.Application`, and shared `PersonalTracker.Infrastructure`).
   - `*.Api`: standard `[ApiController]` controllers only (refs own `*.Application`, `PersonalTracker.Core`, and `PersonalTracker.Core.Web`—never any `*.Infrastructure`).
   - First module migrated: **`Modules/Notifications/`** preserving the **exact same 4 ports, 4 adapters, 4 runtime NuGet packages**, Firestore collections (`members`, `moduleGrants`, `deviceTokens`, `notificationQueue`), HTTP routes, and env vars.
   - Next modules (`EmailIngestion` in `BOW-13`, relational modules in `BOW-03`+) follow the exact same folder and project shape.

3. **No Tactical DDD Ceremony Yet:**
   - Keep application services explicit and straightforward—skip MediatR, `IDomainEvent` buses, and generic `IRepository<T>` until a concrete requirement justifies them.

4. **Mechanical Boundary Enforcement & Safe Parallel Cutover:**
   - Add `tests/PersonalTracker.Architecture.Tests/` (pure reflection tests) verifying inward-only Clean Architecture dependencies and zero cross-module internal references on every `dotnet test`.
   - Keep `apps/services/notification-service/` and the live Cloud Run service untouched until `personal-tracker-api` is deployed in parallel, smoke-tested live (`401`/`403`/`200` + FCM push parity), and validated before retiring the old service, scripts, runbook, and CI job.

## Alternatives Considered

### Option A: Keep Separate Microservices Under `apps/services/*`
- **Pros:** Independent process scaling and deployments per capability.
- **Cons / Why Rejected:** Multiplies Artifact Registry storage (risking the 0.5 GB Always Free cap), adds cold starts, doubles CI/deploy plumbing, and forces HTTP roundtrips + service-to-service auth for simple in-process calls like `EmailIngestion -> Notifications`.

### Option B: Flat Single-Project Monolith or Lean 3-Project Minimal API Modules
- **Pros:** Fewer `.csproj` files and slightly faster initial scaffolding for thin modules like `Notifications`.
- **Cons / Why Rejected:** A flat project quickly erodes module boundaries as `EmailIngestion`, `Expenses`, and `MutualFunds` arrive. Using 3 projects + Minimal APIs deviates from the repo's chosen Controllers-only standard and sacrifices compile-time `Domain` vs. `Application` separation that richer modules (`EmailIngestion`, `Expenses`) immediately benefit from.

## Consequences

### Positive
- One generic deployable container (`personal-tracker-api`) stays comfortably within GCP Always Free Cloud Run and Artifact Registry limits (₹0 budget).
- In-process cross-module calls via `PersonalTracker.Core` contracts (e.g., `EmailIngestion` invoking `INotificationDispatcher`) eliminate extra network hops and auth boilerplate.
- Uniform Controllers-only + 4-project Clean Architecture template makes adding new modules predictable and interview/enterprise-aligned.
- 100% route and env-var parity ensures zero changes or native rebuilds are required in `apps/mobile` during `BOW-17`.
- Parallel Cloud Run cutover guarantees zero downtime and instant rollback during migration.

### Negative / Trade-offs
- More `.csproj` files per module (especially for thin modules like `Notifications`, whose `Domain` project is intentionally small).
- Shared `PersonalTracker.Infrastructure` and `PersonalTracker.Core` require discipline (enforced via `Architecture.Tests`) to avoid becoming bloated dumping grounds.
- `apps/mobile` continues using `EXPO_PUBLIC_NOTIFICATION_SERVICE_URL` until `BOW-13` introduces an optional `EXPO_PUBLIC_API_URL` fallback.

### Guardrails & Follow-ups
- Keep `pnpm-workspace.yaml` strictly isolated from `apps/api/`.
- Run `PersonalTracker.Architecture.Tests` inside the `verify-api` GitHub Actions job on every PR.
- Keep `apps/services/notification-service/` intact until `personal-tracker-api` passes live parallel Cloud Run validation in `BOW-17` Story 6.
- Sync [00-system-overview.md](../arch/00-system-overview.md), [01-security-model.md](../arch/01-security-model.md), [02-dotnet-api-guidelines.md](../arch/02-dotnet-api-guidelines.md), runbooks, `README.md`, and `BOW-13` (`#77`, `#79`, `#80`) references during `BOW-17` Story 6.
