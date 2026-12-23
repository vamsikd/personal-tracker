# Slice 1.3 — `PersonalTracker.Core.Web`, `ApiControllerBase` & RFC 7807 `ProblemDetails`

- **Feature / Story:** `BOW-17` ([#133](https://github.com/vamsikd/personal-tracker/issues/133)) · Story 1 ([#134](https://github.com/vamsikd/personal-tracker/issues/134))
- **Branch:** `feat/bow-17-solution-and-shared-kernel`
- **Related ADR:** [ADR-0009: Generic .NET 10 Modular Monolith Architecture](../../adr/0009-dotnet-modular-monolith-architecture.md)

---

## 1. Purpose & Intent (*The Why*)

Every module's `*.Api` controller needs two small HTTP conveniences:

1. **Identity extraction:** Read `sub` (with `user_id` fallback) and `email_verified` consistently from the validated Firebase JWT `ClaimsPrincipal`.
2. **Uniform error mapping:** Translate `Result` / `Result<T>` errors into RFC 7807 `application/problem+json` responses without repeating `switch` statements in every controller.

Why does this live in its own tiny **`PersonalTracker.Core.Web`** assembly instead of `Core` or `Infrastructure`?
- Putting it in **`PersonalTracker.Core`** would pull `Microsoft.AspNetCore.App` into every pure `Domain` and `Application` project.
- Putting it in **`PersonalTracker.Infrastructure`** would leak `Google.Cloud.Firestore` and `FirebaseAdmin` transitively into every module's `*.Api` project.
- Giving it one `<FrameworkReference Include="Microsoft.AspNetCore.App" />` line inside `PersonalTracker.Core.Web` solves both problems with **zero NuGet packages**.

---

## 2. Files Built in Slice 1.3

| File | Purpose |
| :--- | :--- |
| [PersonalTracker.Core.Web.csproj](../../../apps/api/src/PersonalTracker.Core.Web/PersonalTracker.Core.Web.csproj) | ASP.NET Core Shared Framework class library referencing `Core` and `Auth.Abstractions` only. |
| [ClaimsPrincipalExtensions.cs](../../../apps/api/src/PersonalTracker.Core.Web/ClaimsPrincipalExtensions.cs) | `GetUserId()` (`sub` → `user_id` fallback), `IsEmailVerified()`, and `ToCallerContext()`. |
| [ApiControllerBase.cs](../../../apps/api/src/PersonalTracker.Core.Web/ApiControllerBase.cs) | `[ApiController]` base class exposing `CurrentCaller` and `ToActionResult(...)` mapping `Result` → `204`/`200` and all 6 `ErrorType` values → RFC 7807 `ProblemDetails` / `ValidationProblemDetails`. |
| [PersonalTracker.Core.Tests.csproj](../../../apps/api/tests/PersonalTracker.Core.Tests/PersonalTracker.Core.Tests.csproj) | CPM-managed xUnit test project (no `Version` attributes). |
| [ResultTests.cs](../../../apps/api/tests/PersonalTracker.Core.Tests/ResultTests.cs) | Unit tests for `Result`, `Result<T>`, implicit conversions, `Error.Validation`, and `AuditableEntity`. |
| [ApiControllerBaseTests.cs](../../../apps/api/tests/PersonalTracker.Core.Tests/ApiControllerBaseTests.cs) | Pure unit tests for `ToActionResult` across `204`/`200` and all 6 HTTP error mappings (`400`/`401`/`403`/`404`/`409`/`500`) plus `ClaimsPrincipalExtensions`. |

---

## 3. Control Flow: `Result<T>` → RFC 7807 HTTP Response

```mermaid
flowchart LR
  App["Application Service returns Result or Result&lt;T&gt;"]
  Ctrl["Module Controller inherits ApiControllerBase"]
  Check{"result.IsSuccess?"}
  Ok["200 Ok(value) / 204 NoContent()"]
  Val{"error.Type == Validation?"}
  VP["400 ValidationProblemDetails (application/problem+json + extensions.code)"]
  PD["401 / 403 / 404 / 409 / 500 ProblemDetails (application/problem+json + extensions.code)"]

  App --> Ctrl --> Check
  Check -->|Yes| Ok
  Check -->|No| Val
  Val -->|Yes| VP
  Val -->|No| PD
```

### Why Build `ProblemDetails` Directly Instead of `ControllerBase.Problem(...)`?
Calling `ControllerBase.Problem(...)` delegates to `HttpContext.RequestServices.GetService<ProblemDetailsFactory>()`, which throws `NullReferenceException` in pure unit tests unless you mock DI services. Returning `new ObjectResult(details) { StatusCode = ..., ContentTypes = { "application/problem+json" } }` behaves identically inside Kestrel **and** keeps controller unit tests fast and dependency-free.

---

## 4. Enterprise & Interview Scale-Up Lens

- **Trace Correlation (`traceId`) in Production:** At enterprise scale, `Host` hooks `CustomizeProblemDetails` to attach `instance` (request path) and `traceId` (`Activity.Current?.Id` from OpenTelemetry / W3C Trace Context). Support engineers can paste a client-reported `traceId` straight into Grafana Tempo or Application Insights without ever exposing stack traces or PII.
- **Stable Machine-Readable Error Codes:**
  - *Q: Why include `extensions["code"]` alongside `title` and `detail`?*
  - *A:* Clients (mobile/web) should branch UI behavior on stable codes like `"space_forbidden"` or `"invalid_module"`, never fragile English prose in `detail` that may be localized or reworded.
- **Fast Unit Tests vs. `WebApplicationFactory<Program>`:**
  - Keep unit tests for pure logic (`Result`, `ApiControllerBase`, domain rules, validators) so they run in milliseconds.
  - Reserve `WebApplicationFactory<Program>` integration tests (added in Stories 3 and 5) strictly for middleware ordering, JWT/JWKS auth policies, routing, and JSON serialization.
