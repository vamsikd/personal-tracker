# Notification Service AI Constitution (`apps/services/notification-service`)

This file extends the repository root `AGENTS.md` and [02-dotnet-api-guidelines.md](../../../docs/arch/02-dotnet-api-guidelines.md) for the standalone `.NET 10` Notification Service (`BOW-12`, `ADR-0007`).

## 1. Isolation & Boundaries

- **Standalone service:** Strictly decoupled from `pnpm-workspace.yaml` and future `apps/api` Neon Postgres workloads. Only accesses Firebase Auth (via Google JWKS), Cloud Firestore, and Firebase Cloud Messaging (FCM).
- **Clean Architecture dependencies:** `Domain` (BCL only) ← `Application` ← `Infrastructure` ← `Api` (composition root). Never reference Infrastructure SDKs (`Google.Cloud.Firestore`, `FirebaseAdmin`, `JwtBearer`) from `Domain` or `Application`.

## 2. Security & Public-Repo Rules

- Never commit service account JSONs, `.env`, FCM tokens, or personal emails. Document required env keys in `.env.example` with empty placeholders.
- Authenticate `/api/v1/*` exclusively with Firebase JWTs via Google JWKS (`https://securetoken.google.com/<firebase-project-id>`) and require `email_verified == true` + active membership (`OWNER_UID` or `members/{uid}.status == "active"`).
- Derive caller identity solely from the verified JWT `sub` claim—never trust caller UIDs in request bodies.
- Never log JWTs, FCM device tokens, personal emails, raw SMS bodies, or card/account digits.

## 3. Cloud Run Always Free Budget (₹0)

- Deployed in the **separate billed GCP project** (`us-central1`, `--max-instances=1`, budget alerts enabled, Artifact Registry keep-2 cleanup).
- Keep container image `<= 80 MB` (`aspnet:10.0-noble-chiseled`, non-root `$APP_UID`, `PORT` default `8080`, zero-I/O `/healthz`).

## 4. Verification

```powershell
dotnet restore apps/services/notification-service/NotificationService.sln
dotnet build apps/services/notification-service/NotificationService.sln --configuration Release --no-restore
dotnet test apps/services/notification-service/NotificationService.sln --configuration Release --no-build
```
