# Personal Tracker API AI Constitution (`apps/api`)

This file extends the repository root `AGENTS.md`, [02-dotnet-api-guidelines.md](../../docs/arch/02-dotnet-api-guidelines.md), and [ADR-0009](../../docs/adr/0009-dotnet-modular-monolith-architecture.md) for the `.NET 10` Modular Monolith API (`BOW-17`).

## 1. Modular Monolith & Clean Architecture Boundaries

- **Polyglot isolation:** Strictly excluded from `pnpm-workspace.yaml`. Node/pnpm must never touch `apps/api/`.
- **Shared platform projects:**
  - `PersonalTracker.Core` — **pure BCL only** (generic primitives `Result`/`Error`/`AuditableEntity` + `IEventBus`/`IIntegrationEvent` contracts; zero module, ASP.NET, Firestore, or Firebase SDK references).
  - `PersonalTracker.Auth.Abstractions` — **pure BCL only** (standalone auth/membership contracts & `PolicyNames`, referenced only by modules that need auth).
  - `PersonalTracker.Core.Web` — **ASP.NET Core framework only** + `PersonalTracker.Core` + `PersonalTracker.Auth.Abstractions` (`ApiControllerBase`, claims helpers; zero Infrastructure SDK references).
  - `PersonalTracker.Infrastructure` — shared platform adapters (`FirestoreDbFactory`, `InProcessEventBus`, config helpers).
  - `PersonalTracker.Auth` — standalone auth implementation (Firebase JWT/JWKS, authorization handlers, `FirestoreMembershipStore`, auth options).
  - `PersonalTracker.Host` — thin composition root mounting modules via `AddApplicationPart(...)`.
- **Module layout (`src/Modules/<Name>/`):** Every module has inward-only Clean Architecture projects (`*.Domain`, `*.Application`, `*.Infrastructure`, `*.Api`, plus optional `*.Contracts` for cross-module DTOs / integration events / dispatch interfaces):
  - `*.Contracts` (optional) → pure BCL public contracts & integration events (safe for sibling modules to reference).
  - `*.Domain` → refs BCL + `PersonalTracker.Core` (and own `*.Contracts` if present).
  - `*.Application` → refs own `*.Domain` + `PersonalTracker.Core` (and `PersonalTracker.Auth.Abstractions` if auth is needed).
  - `*.Infrastructure` → refs own `*.Domain`, own `*.Application`, and shared `PersonalTracker.Infrastructure`.
  - `*.Api` → refs own `*.Application`, `PersonalTracker.Core`, `PersonalTracker.Core.Web`, and `PersonalTracker.Auth.Abstractions` if needed (**never** any `*.Infrastructure`).
- **No cross-module internal references:** Modules communicate in-process exclusively via public `*.Contracts` (sync contracts/facades) or `IEventBus` (`IIntegrationEvent` in `*.Contracts`), mechanically enforced by `PersonalTracker.Architecture.Tests`.
- **Controllers-only:** Use standard ASP.NET Core `[ApiController]` controllers inheriting `ApiControllerBase`—no Minimal API route mappings.
- **No speculative ceremony:** Keep package versions centrally pinned in `Directory.Packages.props`. Skip MediatR, `IDomainEvent` buses, generic `IRepository<T>`, or unapproved packages without an ADR.

## 2. Security & Public-Repo Rules

- Never commit service account JSONs, `.env`, FCM tokens, or personal emails. Document required env keys in `.env.example` with empty placeholders.
- Authenticate `/api/v1/*` with Firebase JWTs via Google JWKS (`https://securetoken.google.com/<firebase-project-id>`), enforce default-deny `FallbackPolicy`, require `email_verified == true`, and check active membership (`OWNER_UID` or `members/{uid}.status == "active"`).
- Derive caller identity solely from the verified JWT `sub` claim—never trust caller UIDs in request bodies.
- Never log JWTs, FCM device tokens, personal emails, raw SMS/email bodies, or card/account digits.

## 3. Cloud Run Always Free Budget (₹0)

- Deployed as one generic Cloud Run service (`personal-tracker-api`) in the **separate billed GCP project** (`--max-instances=1`, scale-to-zero, budget alerts enabled, Artifact Registry keep-2 cleanup within the 0.5 GB free tier). Firebase Project A stays unbilled on Spark.
- Keep container image `<= 80 MB` (`mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled`, non-root `$APP_UID`, `PORT` default `8080`, zero-I/O `GET /healthz`).

## 4. Verification

```powershell
dotnet restore apps/api/PersonalTracker.Api.slnx
dotnet build apps/api/PersonalTracker.Api.slnx --configuration Release --no-restore
dotnet test apps/api/PersonalTracker.Api.slnx --configuration Release --no-build
```
