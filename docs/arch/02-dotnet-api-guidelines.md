# .NET API & Service Guidelines (`apps/api`, `apps/services/*`)

Practical engineering standards for `.NET 10` LTS Minimal APIs and standalone backend services in `personal-tracker`. System topology and billing isolation live in [00-system-overview.md](./00-system-overview.md), [ADR-0001](../adr/0001-phased-zero-cost-architecture.md), and [ADR-0007](../adr/0007-background-sms-sync-and-generic-notification-service.md); security boundaries live in [01-security-model.md](./01-security-model.md).

---

## 1. Solution & Clean Architecture Layering

Every `.NET` app or service follows strict inward-only dependencies and stays polyglot-isolated from `pnpm-workspace.yaml` (which includes `apps/mobile` and `packages/*` only):

| Layer | Location | Owns | Allowed Dependencies |
| :--- | :--- | :--- | :--- |
| **1. Domain** | `*.Domain` | Pure entities, value objects, domain invariants, port interfaces (no SDK/HTTP/DB refs) | BCL only |
| **2. Application** | `*.Application` | Use-case handlers, space/role authorization, validation, orchestration contracts | `Domain` |
| **3. Infrastructure** | `*.Infrastructure` | Firebase Admin / Firestore / FCM / Postgres (Npgsql/EF) adapters, OIDC/JWKS wiring | `Domain`, `Application` |
| **4. Host / API** | `*.Api` (`Program.cs`) | Minimal API route groups, DI composition, auth policies, `ProblemDetails`, `Dockerfile` | `Application`, `Infrastructure` (composition root only) |

- **Standalone per service:** Each service under `apps/api/` or `apps/services/<name>/` owns its own solution (`.slnx`/`.sln`), `Dockerfile`, `.env.example`, and local `AGENTS.md`. Never couple standalone services (`notification-service`) to Phase 2 Postgres (`apps/api`) or Node/pnpm tooling.

---

## 2. Minimal API, Validation & Error Contract

- **Route grouping & versioning:** Group public endpoints under `app.MapGroup("/api/v1/...")` and Cloud Scheduler / internal endpoints under `app.MapGroup("/internal/...")`.
- **Typed results & immutable DTOs:** Define request/response contracts as `sealed record` types with camelCase JSON (`System.Text.Json`), and return `TypedResults` (`Results<Ok<...>, ProblemHttpResult, ...>`) for OpenAPI clarity and compile-time safety.
- **Explicit validation & RFC 7807 errors:** Validate inbound DTOs explicitly at the endpoint/application boundary (required fields, bounds, allowed enums) and return `TypedResults.ValidationProblem(...)` / `ProblemDetails` (`400`/`403`/`404`/`500`)—never leak stack traces, internal exceptions, or PII in HTTP responses.
- **Cancellation propagation:** Accept and forward `CancellationToken` on every endpoint, Application handler, and Infrastructure I/O call.

---

## 3. Auth, Authorization & Public-Repo Security

- **Secret-free Firebase JWT verification:** Authenticate `/api/v1/*` requests via `JwtBearer` against Google's public JWKS (`https://securetoken.google.com/<firebase-project-id>`), validating signature, expiry, `iss`, `aud`, and `email_verified == true`.
- **Default-deny authorization:** Register a global `FallbackPolicy` requiring an authenticated user everywhere except explicit zero-I/O `GET /healthz` and `/internal/*` (which must enforce a dedicated Cloud Scheduler OIDC / internal-auth policy).
- **Derive identity from JWT, never request body:** Read caller `uid` exclusively from validated `sub` claims; never trust client-supplied caller UIDs or role claims. Verify active membership and module/space access (`owner`/`editor`/`viewer`) in the Application layer before dispatching or mutating state.
- **Zero secrets & zero PII in Git or logs:** Load credentials (e.g., GCP Secret Manager Firebase service account JSON, connection strings) strictly via environment variables / Secret Manager; document empty keys in `.env.example`. Never log raw JWTs, FCM tokens, emails, raw SMS bodies, or card/account digits.

---

## 4. Cloud Run Always Free & Container Discipline (₹0 Budget)

- **Billing isolation:** Deploy Cloud Run exclusively in the **separate billed GCP project** (`us-central1` Tier-1 Always Free, `--max-instances=1`, budget alerts configured, Artifact Registry keep-2-images cleanup policy). Keep the Firebase Spark project unbilled.
- **Slim non-root container (`<= 80 MB`):** Use multi-stage builds targeting `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled` (or Alpine), run as non-root (`APP_UID`), bind `PORT` (default `8080`), and keep `GET /healthz` zero-I/O.
- **Stateless scale-to-zero:** Never run background polling `BackgroundService` loops that prevent Cloud Run from scaling to zero—trigger periodic work (such as `/internal/notifications/sweep`) via Cloud Scheduler. Bound all outbound HTTP/SDK calls with explicit timeouts.

---

## 5. Testing & Authoring Checklist

Before marking any `.NET` API or service PR complete:
1. `<Nullable>enable</Nullable>` and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` are enabled across all projects.
2. Unit tests (xUnit) cover Application handlers, validation, authorization, idempotency, and fallback logic with mocked Infrastructure ports; `WebApplicationFactory<Program>` tests verify HTTP status codes (`401`, `403`, `400`, `200`) and auth policies.
3. `dotnet build` and `dotnet test` pass cleanly with zero warnings, and `pnpm secrets:scan` finds zero leaks.
4. `pnpm-workspace.yaml` remains isolated from `apps/api` and `apps/services/*`, and container image size stays `<= 80 MB`.
