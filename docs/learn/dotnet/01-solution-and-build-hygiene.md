# Slice 1.1 — Solution & Build Hygiene (`apps/api`)

- **Feature / Story:** `BOW-17` ([#133](https://github.com/vamsikd/personal-tracker/issues/133)) · Story 1 ([#134](https://github.com/vamsikd/personal-tracker/issues/134))
- **Branch:** `feat/bow-17-solution-and-shared-kernel`
- **Related ADR:** [ADR-0009: Generic .NET 10 Modular Monolith Architecture](../../adr/0009-dotnet-modular-monolith-architecture.md)

---

## 1. Holistic Picture & Intent (*The Why*)

`personal-tracker` is transitioning from standalone microservice folders (`apps/services/notification-service/`) to a **single generic `.NET 10` Modular Monolith under `apps/api/`** (`personal-tracker-api` on Cloud Run):

- **₹0 budget & Always Free limits:** GCP Artifact Registry caps free storage at **0.5 GB**. One deployable container avoids duplicated base layers, extra cold starts, and redundant CI/CD pipelines.
- **No unnecessary distributed tax:** Modules like `EmailIngestion` (`BOW-13`) and `Notifications` can call each other **in-process** through shared contracts instead of making HTTP roundtrips with service-to-service auth.
- **No Big Ball of Mud:** Strict inward-only Clean Architecture boundaries prevent modules from reaching into each other's persistence internals.

Before writing a single entity, Firestore query, or controller, Slice 1.1 sets the **solution-level rules of gravity** so every future project (`10+` `.csproj` files across modules) inherits identical SDK versions, compiler strictness, and NuGet versions automatically.

```mermaid
flowchart TB
  Host["PersonalTracker.Host (Sdk.Web - Composition Root)"]
  Api["Modules.M.Api (Controllers only)"]
  InfraMod["Modules.M.Infrastructure (Firestore / FCM adapters)"]
  CoreWeb["PersonalTracker.Core.Web (ASP.NET Shared Framework only)"]
  App["Modules.M.Application (Use Cases)"]
  InfraShared["PersonalTracker.Infrastructure (Shared Auth & Firestore)"]
  Domain["Modules.M.Domain (Pure BCL Entities & Ports)"]
  Core["PersonalTracker.Core (Pure BCL Shared Kernel)"]

  Host --> Api
  Host --> InfraMod
  Api --> CoreWeb
  Api --> App
  InfraMod --> App
  InfraMod --> InfraShared
  App --> Domain
  CoreWeb --> Core
  Domain --> Core
  InfraShared --> Core
```

---

## 2. Files Built in Slice 1.1

| File | Role |
| :--- | :--- |
| [PersonalTracker.Api.slnx](../../../apps/api/PersonalTracker.Api.slnx) | Modern XML solution file (GUID-free) for `apps/api`. |
| [global.json](../../../apps/api/global.json) | Pins minimum `.NET 10.0.100` SDK baseline across local machines and CI. |
| [Directory.Build.props](../../../apps/api/Directory.Build.props) | Inherited MSBuild compiler rules (`net10.0`, `Nullable`, `ImplicitUsings`, `TreatWarningsAsErrors`). |
| [Directory.Packages.props](../../../apps/api/Directory.Packages.props) | Central Package Management (CPM) pinning all runtime and test NuGet versions in one place. |
| [apps/api/AGENTS.md](../../../apps/api/AGENTS.md) | App-level constitution locking in layering, Controllers-only rule, security, ₹0 budget, and `dotnet` commands. |
| [docs/book-of-work.md](../../book-of-work.md) | Flipped `BOW-17` from `Planned` to `In Progress`. |

*(Note: `apps/services/notification-service/` stays completely untouched through Stories 1–5 until parallel Cloud Run validation passes in Story 6.)*

---

## 3. Deep Dive — Concepts & Q&A Covered in Slice 1.1

### 3.1 Modern `.slnx` vs. Legacy `.sln`
We initially passed `--format sln`, then switched to modern **`.slnx`**, which is supported by the `.NET 10` CLI, Visual Studio 2022 17.13+/VS 2026, Rider, and VS Code C# Dev Kit:

```powershell
Remove-Item -Path 'apps/api/PersonalTracker.Api.sln' -Force
dotnet new sln -n PersonalTracker.Api -o apps/api --format slnx
```

The generated file is minimal, human-readable XML with **zero GUIDs** (drastically cleaner PR diffs and fewer merge conflicts):

```xml
<Solution>
</Solution>
```

Projects are registered incrementally using `dotnet sln apps/api/PersonalTracker.Api.slnx add <path.csproj>`.

### 3.2 Role of `global.json`
`global.json` is the `.NET` equivalent of `.nvmrc` or `"engines"` in Node's `package.json`:

```json
{
  "sdk": {
    "version": "10.0.100",
    "rollForward": "latestFeature",
    "allowPrerelease": false
  }
}
```

- **`version: "10.0.100"`:** Sets the minimum `.NET 10` SDK baseline.
- **`rollForward: "latestFeature"`:** Accepts newer `10.0.x` feature/patch releases (e.g., local `10.0.405` and CI `10.0.x`) without forcing every machine to match one exact patch build.
- **`allowPrerelease: false`:** Stops a `.NET 11 Preview` SDK installed on a dev workstation from silently taking over builds and changing analyzer/compiler behavior.

### 3.3 `Directory.Build.props` & Central Package Management (`Directory.Packages.props`)
When MSBuild compiles **any** project inside `apps/api/`, it automatically walks upward through parent directories and imports the nearest:

1. **`Directory.Build.props`:** Applies `<TargetFramework>net10.0</TargetFramework>`, `<Nullable>enable</Nullable>`, `<ImplicitUsings>enable</ImplicitUsings>`, and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` uniformly to every project without copy-pasting properties into every `.csproj`.
2. **`Directory.Packages.props` (`ManagePackageVersionsCentrally=true`):** Pins exact NuGet versions once at the solution root. Individual `.csproj` files declare only `<PackageReference Include="xunit" />` with **no** `Version` attribute.

### 3.4 Shared Frameworks vs. NuGet Packages (`Microsoft.NETCore.App` & `Microsoft.AspNetCore.App`)
Why isn't "ASP.NET Core" listed inside `Directory.Packages.props`?

Because since `.NET Core 3.0+`, ASP.NET Core is a **built-in Shared Framework** installed directly with the `.NET 10 SDK` and the Docker runtime image (`C:\Program Files\dotnet\shared\` on Windows), **not** a NuGet package:

- **`Microsoft.NETCore.App`:** Base BCL (`System.*`, LINQ, `Task`, `System.Text.Json`, `HttpClient`). Available to every `.NET` project.
- **`Microsoft.AspNetCore.App`:** Kestrel, Middleware, Routing, `ControllerBase`, `[ApiController]`, `ProblemDetails`, DI, Configuration, Logging.

Only **optional middleware** (`Microsoft.AspNetCore.Authentication.JwtBearer`) and **third-party SDKs** (`FirebaseAdmin`, `Google.Cloud.Firestore`, `Microsoft.Bcl.Cryptography`) come from NuGet.

#### How Each `.csproj` Declares Its Type (`Directory.Build.props` Does Not!)
| Project Type | `.csproj` Header | Output | Sees ASP.NET Core? | Where Used in `apps/api` |
| :--- | :--- | :--- | :--- | :--- |
| **Pure Class Library** | `<Project Sdk="Microsoft.NET.Sdk">` | `.dll` (library) | **No** (BCL only) | `PersonalTracker.Core`, `*.Domain`, `*.Application` |
| **Web Class Library** | `<Project Sdk="Microsoft.NET.Sdk">` + `<FrameworkReference Include="Microsoft.AspNetCore.App" />` | `.dll` (no `Program.cs`) | **Yes** | `PersonalTracker.Core.Web`, `PersonalTracker.Infrastructure`, `*.Api` |
| **Runnable Web API** | `<Project Sdk="Microsoft.NET.Sdk.Web">` | Runnable host (`.dll`/`.exe`) | **Yes** *(automatic)* | `PersonalTracker.Host` **only** |
| **Console App** | `<Project Sdk="Microsoft.NET.Sdk">` + `<OutputType>Exe</OutputType>` | Runnable CLI | **No** | CLI tools / migrators |

**Why this matters for Clean Architecture:** Leaving `<FrameworkReference Include="Microsoft.AspNetCore.App" />` out of `PersonalTracker.Core` and `*.Domain` makes the compiler physically reject accidental `Microsoft.AspNetCore.Mvc` or `HttpContext` imports in inner layers — zero extra NuGet packages, zero runtime bloat.

#### Where Web API vs. MVC vs. Minimal API Is Chosen
Not in the `.csproj` — all three share `Microsoft.AspNetCore.App`. You choose in **`Program.cs`** by what services you register:
- `builder.Services.AddControllers()` → **Web API Controllers only** (routing, model binding, `[ApiController]`, `ProblemDetails` — no Razor view engine).
- `builder.Services.AddControllersWithViews()` → Full MVC with Razor HTML views.
- Neither (`app.MapGet(...)`) → Minimal APIs.

### 3.5 Why 4 Test Packages Are Pinned in `Directory.Packages.props`
`Directory.Packages.props` only **pins versions** — production projects never download or bundle test packages into Docker. Those 4 packages are the standard bare-minimum xUnit + ASP.NET Core integration test stack:

| Package | Single Responsibility |
| :--- | :--- |
| `Microsoft.NET.Test.Sdk` | Execution host/harness for `dotnet test` (without it, tests cannot run). |
| `xunit` | Test framework API (`[Fact]`, `[Theory]`, `Assert.*`). |
| `xunit.runner.visualstudio` | Adapter allowing `dotnet test`, Visual Studio, and Rider to *discover* xUnit tests. |
| `Microsoft.AspNetCore.Mvc.Testing` | Provides `WebApplicationFactory<Program>` to boot the real ASP.NET Core pipeline in-memory (middleware, auth, routing, controllers) without real sockets or Docker. |

### 3.6 Why Building an Empty Solution Emits a NuGet Warning
Running `dotnet build apps/api/PersonalTracker.Api.slnx --configuration Release` right after Slice 1.1 prints:

```text
warning : Unable to find a project to restore!
```

This is expected solely because `PersonalTracker.Api.slnx` has **zero `.csproj` files registered in it yet** — NuGet has nothing to restore. It is emitted by NuGet at solution restore time (outside C# compilation, so `TreatWarningsAsErrors` does not turn it into an error) and disappears automatically in Slice 1.2 as soon as `PersonalTracker.Core.csproj` is added.

---

## 4. Enterprise & Interview Scale-Up Lens

- **CPM vs. Per-`.csproj` Versions:** In a large modular monolith (30+ projects), letting modules independently bump `Microsoft.Extensions.*` or `Google.Protobuf` causes **diamond-dependency runtime failures** (e.g., `MissingMethodException`) even after clean compilation. CPM guarantees one coherent dependency graph across the solution (and pairs with `packages.lock.json` + Renovate/Dependabot in enterprise CI).
- **Legitimate Microservice Extraction Signal:**
  - *Q: If two modules genuinely require incompatible major versions of a shared library, can they stay in one modular monolith with CPM?*
  - *A:* Only temporarily via `VersionOverride` — both assemblies still share a single runtime/AppDomain by default. Persistent incompatible runtime dependencies are one of the real engineering signals to extract a module into its own service.
- **Day-1 Compiler Strictness:**
  - *Q: Why turn on `TreatWarningsAsErrors=true` before any code exists?*
  - *A:* Retrofitting it onto a mature codebase with hundreds of warnings creates a noisy cleanup project nobody wants to fund. Enabling it on Day 1 keeps every warning a cheap fix inside the PR that introduced it.
- **`.slnx` Adoption Trade-off:**
  - Clean XML and zero GUID conflicts make `.slnx` the clear choice for `.NET 10` greenfield teams on modern IDEs (VS 2022 17.13+/VS 2026, Rider, VS Code). Only stick with legacy `.sln` when constrained by older IDE versions or legacy build tooling that cannot parse `.slnx`.
