# Runbook: Notification Service Cloud Run Deploy & Live Two-Device E2E (`BOW-12`)

Step-by-step **GCP Console UI** and **Windows PowerShell CLI** runbook for deploying the standalone `.NET 10` Notification Service (`apps/services/notification-service`) to **Google Cloud Run Always Free**, using your **existing unbilled Firebase Spark project** for Firestore/Auth/FCM and a **separate GCP project** for Cloud Run ([ADR-0001](../adr/0001-phased-zero-cost-architecture.md), [ADR-0007](../adr/0007-background-sms-sync-and-generic-notification-service.md), [01-security-model.md](../arch/01-security-model.md)).

---

## 1. Billing Isolation & Two-Project Architecture (Spark Stays Unbilled)

Because every Firebase project already exists in Google Cloud Console, you will see your existing Firebase project in the GCP project switcher—**do not link a billing account to it**:

- **Project A (Your Existing Firebase Spark Project — Unbilled):** Hosts Firebase Auth, Cloud Firestore, and FCM for `apps/mobile`. Keeping Cloud Billing **unlinked** guarantees Firebase Spark's hard free-tier cap (no surprise charges, ever). You **can** still create a Service Account and download its key inside Project A with zero billing.
- **Project B (Separate Billed GCP Project — Always Free Tier-1):** Hosts Cloud Run (`asia-south1`, Mumbai — Tier-1 Always Free region; `us-central1` is also an alternative Tier-1 region, `--max-instances=1`, scale-to-zero), Artifact Registry (keep-2-images cleanup within the 0.5 GB free tier), and Secret Manager (stores Project A's least-privilege service account JSON).

> **Why two projects instead of deploying Cloud Run inside Project A?** Enabling Cloud Run, Cloud Build, and Artifact Registry requires linking a billing account, which automatically upgrades a Firebase Spark project to **Blaze**. Splitting into Project B keeps Project A strictly on Spark.

---

## 2. Prerequisites & Deploy Updated Firestore Rules (Project A)

### Tools Required (Windows)
- Google Cloud Console access (browser) & `gcloud` CLI (`gcloud auth login`)
- `firebase-tools` (`firebase login`)
- `.NET 10` SDK (`dotnet --list-sdks` shows `10.0.x`)
- `eas-cli` (`eas login`) & `adb` (see [apk-build-sideload.md](./apk-build-sideload.md))

### Find Your Existing Project A ID & Deploy Rules First
> **Why deploy rules first?** Mobile clients write FCM registration tokens to `users/{uid}/deviceTokens/{deviceId}`. If you skip deploying the updated rules, mobile token registration fails with `PERMISSION_DENIED` and Cloud Run finds zero tokens.

1. **Locate Project A ID (UI):** Open **Firebase Console** → select your existing project → **Project Settings (gear icon) → General** → copy **Project ID** (`<YOUR_FIREBASE_PROJECT_A_ID>`).
2. **Deploy updated rules (CLI):**
   ```powershell
   cd apps/mobile
   firebase deploy --only firestore:rules --project <YOUR_FIREBASE_PROJECT_A_ID>
   cd ../..
   ```
3. **Verify in UI:** In Firebase Console → **Firestore Database → Rules**, confirm `match /deviceTokens/{deviceId}` and `match /notificationQueue/{notificationId}` are live.

---

## 3. Create Separate GCP Project B, Budget Alerts & Enable APIs

### Option A — GCP Console UI
1. Open [Google Cloud Console](https://console.cloud.google.com/) and click the **Project selector dropdown** (top-left next to Google Cloud logo) → **New Project** → name it (e.g. `personal-tracker-run`) → note its **Project ID** (`<YOUR_CLOUD_RUN_PROJECT_B_ID>`) → **Create**.
2. Switch the top project selector to **Project B** (`<YOUR_CLOUD_RUN_PROJECT_B_ID>`).
3. **Link Billing & Budget Caps (mandatory before first deploy):**
   - Go to **Billing** in the left menu → **Link a billing account** (to **Project B only**, never Project A).
   - **Check Billing → My projects right after creating a new Billing Account:** GCP can auto-link existing projects on billing account creation. If **Project A** appears under the billing account, click **⋮ → Disable billing** on **Project A** immediately so it stays strictly unbilled on Firebase Spark.
   - Go to **Billing → Budgets & caps → Create Budget** → scope to **Project B** → set target amount (e.g. `₹100` / `$1`) with alerts at **50%**, **90%**, and **100%** emailed to you.
   - *What fails if skipped:* No early email warning if Artifact Registry storage or egress ever exceeds Always Free limits.
4. **Enable APIs:** Go to **APIs & Services → Enable APIs and Services** (or **Library**) and enable:
   - **Cloud Run Admin API** (`run.googleapis.com`)
   - **Artifact Registry API** (`artifactregistry.googleapis.com`)
   - **Secret Manager API** (`secretmanager.googleapis.com`)
   - **Cloud Build API** (`cloudbuild.googleapis.com`)

### Option B — PowerShell CLI Variables & API Enablement
Set session variables in PowerShell (used across the CLI blocks below; never commit real IDs or emails):

```powershell
$PROJECT_A = "<YOUR_FIREBASE_PROJECT_A_ID>"      # Existing Firebase Spark project
$PROJECT_B = "<YOUR_CLOUD_RUN_PROJECT_B_ID>"     # Separate billed GCP project
$OWNER_UID = "<YOUR_OPAQUE_FIREBASE_OWNER_UID>"  # Same UID pinned in firestore.rules
$REGION    = "asia-south1"
$SERVICE   = "notification-service"
$REPO      = "notification-service"
$VERSION   = "0.1.0"
$GIT_SHA   = (git rev-parse --short HEAD).Trim()
$IMAGE_TAG = "$VERSION-$GIT_SHA"
$IMAGE     = "$REGION-docker.pkg.dev/$PROJECT_B/$REPO/${SERVICE}:$IMAGE_TAG"

gcloud config set project $PROJECT_B
gcloud services enable `
  run.googleapis.com `
  artifactregistry.googleapis.com `
  secretmanager.googleapis.com `
  cloudbuild.googleapis.com
```

> **Why `<semver>-<git-short-sha>` instead of `:latest`?** Immutable tags (e.g., `0.1.0-37e6d10`) tie every Cloud Run revision directly to an exact Git commit for instant rollbacks, prevent dangling untagged manifests in Artifact Registry (pairing cleanly with `keepCount: 2`), and keep backend service versions independent from mobile `mobile/vX.Y.Z` EAS release tags.

---

## 4. Artifact Registry & Keep-2-Images Cleanup Policy (Project B)

Artifact Registry's Always Free tier includes **0.5 GB** of storage per month. Without a cleanup policy, repeated builds accumulate layers and exceed 0.5 GB.

### Option A — GCP Console UI
1. Ensure Project selector is on **Project B**.
2. Go to **Artifact Registry → Repositories → Create Repository**:
   - **Name:** `notification-service`
   - **Format:** `Docker`
   - **Mode:** `Standard`
   - **Location type:** Region → **`asia-south1` (Mumbai)** *(match Cloud Run's region so image pulls stay in-region and free; `us-central1` is an alternative Tier-1 region)*
   - **Vulnerability scanning:** Keep **unchecked / off** (paid per-image scan).
   - **Labels (optional):** If adding labels, split `Key` and `Value` into separate fields without colons (e.g., Key `service`, Value `notification-service`).
   - Under **Cleanup policies**, choose **Delete artifacts**:
     - Policy 1: `keep-latest-two` → **Keep most recent versions** → **Keep count:** `2`
     - Policy 2: `delete-older-images` → **Delete** → Tag state: `Any tag state` *(enter **`1d`** in **Older than** if the Console UI requires a condition on Delete policies)*
   - Click **Create** (or configure cleanup policies afterward via **Edit Repository → Save**).

### Option B — PowerShell CLI
```powershell
gcloud artifacts repositories create $REPO `
  --repository-format=docker `
  --location=$REGION `
  --description="Notification Service containers (BOW-12)"

@'
[
  {
    "name": "keep-latest-two",
    "action": { "type": "Keep" },
    "mostRecentVersions": { "keepCount": 2 }
  },
  {
    "name": "delete-older-images",
    "action": { "type": "Delete" },
    "condition": { "tagState": "any" }
  }
]
'@ | Set-Content -Path "$env:TEMP\ar-cleanup-policy.json" -Encoding utf8

gcloud artifacts repositories set-cleanup-policies $REPO `
  --location=$REGION `
  --policy="$env:TEMP\ar-cleanup-policy.json"

Remove-Item "$env:TEMP\ar-cleanup-policy.json" -Force
```

---

## 5. Least-Privilege Service Account (Existing Project A) → Secret Manager (Project B)

> **Why cross-project IAM + Secret Manager?** The `.NET` service running in Project B needs to read `members`, `moduleGrants`, and `deviceTokens`, write `/notificationQueue`, and send FCM pushes in your existing **Project A**. Granting only **Cloud Datastore User** and **Firebase Cloud Messaging API Admin** prevents the service from modifying IAM, Auth users, or billing—and storing the key in Project B Secret Manager keeps credentials out of Git and container images.

### Option A — GCP Console UI

#### Part 1: Create Service Account & Key in Existing Project A (Spark — zero billing needed)
1. Switch the top GCP Console **Project selector** to **Project A** (`<YOUR_FIREBASE_PROJECT_A_ID>`).
2. Go to **IAM & Admin → Service Accounts → Create Service Account**:
   - **Service account name:** `notification-service-sa`
   - Click **Create and Continue**.
3. Under **Grant this service account access to project**, add **only** these two roles:
   - **Cloud Datastore User** (`roles/datastore.user`)
   - **Firebase Cloud Messaging API Admin** (`roles/firebasecloudmessaging.admin`)
   - Click **Continue → Done**.
4. Click the newly created `notification-service-sa@<PROJECT_A>.iam.gserviceaccount.com` → **Keys** tab → **Add Key → Create new key → JSON → Create**.
   - Save the downloaded `.json` outside the Git repo (e.g., `Downloads`). Never copy it into `personal-tracker`.

#### Part 2: Store Key in Project B Secret Manager & Grant Cloud Run Access
1. Switch the top GCP Console **Project selector** back to **Project B** (`<YOUR_CLOUD_RUN_PROJECT_B_ID>`).
2. Go to **Security → Secret Manager → Create Secret**:
   - **Name:** `firebase-notification-sa-json`
   - **Secret value:** Click **Upload file** and select the downloaded `.json` key (or paste its contents).
   - **Replication:** Automatic → **Create Secret**.
   - **Immediately delete the `.json` file from your PC** (and empty Recycle Bin).
3. Create a **dedicated least-privilege Cloud Run runtime Service Account** in **Project B** (avoid reusing the default `-compute@developer.gserviceaccount.com`, which often carries broad `Editor` rights):
   - Go to **IAM & Admin → Service Accounts → Create Service Account**:
     - **Service account name & ID:** `notification-service-run`
     - Leave **Permissions** (Step 2) and **Principals** (Step 3) blank (**zero** project-wide roles) → click **Done**.
   - Note its email: `notification-service-run@<YOUR_CLOUD_RUN_PROJECT_B_ID>.iam.gserviceaccount.com`.
4. Open secret `firebase-notification-sa-json` → **Permissions** tab → **Grant Access**:
   - **New principals:** `notification-service-run@<YOUR_CLOUD_RUN_PROJECT_B_ID>.iam.gserviceaccount.com`
   - **Role:** **Secret Manager Secret Accessor** (`roles/secretmanager.secretAccessor`) — *pick **Secret Accessor** (reads secret values), not **Secret Manager Viewer** (metadata only, fails at runtime).*
   - Click **Save**.

> **What fails if skipped?** Cloud Run deployment fails at startup with `Permission 'secretmanager.versions.access' denied` if the Cloud Run runtime service account lacks `Secret Manager Secret Accessor`.

### Option B — PowerShell CLI
```powershell
# 1. Create least-privilege Service Account in Project A
$SA_NAME  = "notification-service-sa"
$SA_EMAIL = "$SA_NAME@$PROJECT_A.iam.gserviceaccount.com"

gcloud iam service-accounts create $SA_NAME `
  --project=$PROJECT_A `
  --display-name="Personal Tracker Notification Service (BOW-12)"

gcloud projects add-iam-policy-binding $PROJECT_A `
  --member="serviceAccount:$SA_EMAIL" `
  --role="roles/datastore.user"

gcloud projects add-iam-policy-binding $PROJECT_A `
  --member="serviceAccount:$SA_EMAIL" `
  --role="roles/firebasecloudmessaging.admin"

# 2. Mint key in $env:TEMP, upload to Project B Secret Manager, and shred local file
$TMP_KEY = "$env:TEMP\firebase-notify-sa.json"

gcloud iam service-accounts keys create $TMP_KEY `
  --iam-account=$SA_EMAIL `
  --project=$PROJECT_A

gcloud secrets create firebase-notification-sa-json `
  --replication-policy="automatic" `
  --project=$PROJECT_B

gcloud secrets versions add firebase-notification-sa-json `
  --data-file=$TMP_KEY `
  --project=$PROJECT_B

Remove-Item $TMP_KEY -Force

# 3. Create dedicated Cloud Run runtime SA (zero project roles) and grant read access to the secret
$RUN_RUNTIME_SA_NAME = "notification-service-run"
$RUN_RUNTIME_SA      = "$RUN_RUNTIME_SA_NAME@$PROJECT_B.iam.gserviceaccount.com"

gcloud iam service-accounts create $RUN_RUNTIME_SA_NAME `
  --project=$PROJECT_B `
  --display-name="Cloud Run Notification Service Runtime SA"

gcloud secrets add-iam-policy-binding firebase-notification-sa-json `
  --project=$PROJECT_B `
  --member="serviceAccount:$RUN_RUNTIME_SA" `
  --role="roles/secretmanager.secretAccessor"
```

---

## 6. Build Immutable Container & Deploy to Cloud Run (Project B)

### Step 1: Pre-Deploy `.NET 10` Test Gate & Container Build
Cloud Run deploys a container image from Artifact Registry. You can run the helper script [scripts/push-notification-service-image.ps1](../../scripts/push-notification-service-image.ps1) (assumes `gcloud auth login` was already run):

```powershell
.\scripts\push-notification-service-image.ps1 -ProjectId "<YOUR_CLOUD_RUN_PROJECT_B_ID>"
```

Or run the `.NET` gate and regional Cloud Build submit manually:

```powershell
dotnet restore apps/services/notification-service/NotificationService.sln
dotnet build apps/services/notification-service/NotificationService.sln --configuration Release --no-restore
dotnet test apps/services/notification-service/NotificationService.sln --configuration Release --no-build

gcloud builds submit apps/services/notification-service `
  --region=$REGION `
  --tag=$IMAGE `
  --project=$PROJECT_B
```

### Step 2: Deploy to Cloud Run (`asia-south1`, `--max-instances=1`)

#### Option A — GCP Console UI
1. Ensure Project selector is on **Project B**.
2. Go to **Cloud Run → Deploy Container → Service**:
   - **Container image URL:** Click **Select** → pick `asia-south1-docker.pkg.dev/<PROJECT_B>/notification-service/notification-service:<VERSION>-<GIT_SHA>` (never `:latest`).
   - **Service name:** `notification-service`
   - **Region:** `asia-south1` (Mumbai — Tier-1 Always Free; `us-central1` is an alternative Tier-1 region)
   - **Authentication:** **Allow public access** *(or Allow unauthenticated invocations)*
     - *Why?* Mobile clients send **Firebase Auth ID tokens** (validated inside the `.NET` app via Google JWKS + active Firestore `members`), not GCP IAM tokens. Cloud Run stays open for HTTPS ingress while the `.NET` `FallbackPolicy` rejects unauthenticated/unverified/non-member requests (`401`/`403`).
   - **Billing:** **Request-based** (CPU is only allocated during request processing — scale-to-zero)
   - **Service scaling:** Minimum instances `0`, Maximum instances `1`
   - **Ingress:** **All**
3. Expand **Container(s), Volumes, Networking, Security**:
   - **Containers → Settings:** Container port `8080`, Memory `512 MiB` (default for 2nd-gen execution environment; `256 MiB` is also valid on 1st gen), CPU `1`, Request timeout `30` seconds, Maximum concurrent requests per instance `20`.
   - **Containers → Variables & Secrets → Environment Variables:**
     - `FIREBASE_PROJECT_ID` = `<YOUR_FIREBASE_PROJECT_A_ID>`
     - `OWNER_UID` = `<YOUR_OPAQUE_FIREBASE_OWNER_UID>`
   - **Containers → Variables & Secrets → Secrets exposed as environment variables (`Reference a secret`):**
     - **Name:** `FIREBASE_SERVICE_ACCOUNT_JSON`, **Secret:** `firebase-notification-sa-json`, **Version:** `latest`
   - **Security tab → Service account:** Select **`notification-service-run`** (`notification-service-run@<PROJECT_B>.iam.gserviceaccount.com`).
4. Click **Create** (or, when editing an existing service across tabs, click **View diff & redeploy** → **Redeploy**). Copy the resulting `https://notification-service-...run.app` **URL** at the top of the service page.

#### Option B — PowerShell CLI
```powershell
$RUN_RUNTIME_SA = "notification-service-run@$PROJECT_B.iam.gserviceaccount.com"

gcloud run deploy $SERVICE `
  --project=$PROJECT_B `
  --region=$REGION `
  --image=$IMAGE `
  --service-account=$RUN_RUNTIME_SA `
  --platform=managed `
  --allow-unauthenticated `
  --min-instances=0 `
  --max-instances=1 `
  --cpu=1 `
  --memory=512Mi `
  --concurrency=20 `
  --timeout=30 `
  --set-env-vars="FIREBASE_PROJECT_ID=$PROJECT_A,OWNER_UID=$OWNER_UID" `
  --set-secrets="FIREBASE_SERVICE_ACCOUNT_JSON=firebase-notification-sa-json:latest"
```

### Step 3: Smoke-Test Live Cloud Run Endpoint

> **Cloud Run `/healthz` reservation gotcha:** Google Front End (GFE) intercepts external requests to `/healthz` on `*.run.app` and returns a Google HTML `404` before reaching the container. Keep `/healthz` for internal container checks if desired, and use the default-deny API endpoints below to verify the live container externally.

```powershell
$SERVICE_URL = gcloud run services describe $SERVICE `
  --project=$PROJECT_B `
  --region=$REGION `
  --format="value(status.url)"
$SERVICE_URL

# Default-deny Firebase JWT check -> expects HTTP 401 Unauthorized (www-authenticate: Bearer)
curl.exe -i "$SERVICE_URL/api/v1/me"

# Internal Cloud Scheduler sweep check without OIDC/secret -> expects HTTP 401 Unauthorized
curl.exe -i -X POST -H "Content-Length: 0" "$SERVICE_URL/internal/notifications/sweep"
```

### Step 4: Subsequent Deploys & Instant Rollback
- **New release:** Bump `$VERSION` (e.g., `0.1.0` → `0.1.1`) and recompute `$GIT_SHA` / `$IMAGE`, then build and deploy the new immutable tag (or in UI: **Edit & Deploy New Revision** and select the new tagged image).
- **Rollback:**
  - **GCP Console UI:** Open Cloud Run `notification-service` → **Revisions** tab → click **⋮** on the previous healthy revision → **Manage Traffic → 100%**.
  - **PowerShell CLI:**
    ```powershell
    gcloud run revisions list --service=$SERVICE --project=$PROJECT_B --region=$REGION
    gcloud run services update-traffic $SERVICE --project=$PROJECT_B --region=$REGION --to-revisions=<PREVIOUS_REVISION>=100
    ```

---

## 7. Wire `EXPO_PUBLIC_NOTIFICATION_SERVICE_URL` into Mobile App

1. **Local Expo Dev Client (`apps/mobile/.env`, git-ignored):**
   ```env
   EXPO_PUBLIC_NOTIFICATION_SERVICE_URL=https://<your-cloud-run-url>
   ```
   Restart Metro (`pnpm --filter mobile start`) after editing `.env`.
2. **EAS Development & Preview APK builds (see [apk-build-sideload.md](./apk-build-sideload.md)):**
   ```powershell
   cd apps/mobile
   eas env:create --environment development --name EXPO_PUBLIC_NOTIFICATION_SERVICE_URL --value "$SERVICE_URL" --visibility plaintext --non-interactive
   eas env:create --environment preview --name EXPO_PUBLIC_NOTIFICATION_SERVICE_URL --value "$SERVICE_URL" --visibility plaintext --non-interactive
   cd ../..
   ```

---

## 8. Optional: 5-Minute Cloud Scheduler `/internal/notifications/sweep`

> **Deferred by default for `BOW-12`:** Immediate `/send` handles real-time pushes with zero polling. Enable this only when you want automated 5-minute retries for transient `pending` failures or future scheduled reminders.

### Option A — GCP Console UI (Project B)
1. Enable **Cloud Scheduler API** (`cloudscheduler.googleapis.com`) in Project B.
2. Under **IAM & Admin → Service Accounts**, create `notification-sweep-scheduler` (`notification-sweep-scheduler@<PROJECT_B>.iam.gserviceaccount.com`) with no project roles needed.
3. In **Cloud Run → `notification-service` → Edit & Deploy New Revision → Variables & Secrets**, add:
   - `INTERNAL_SWEEP_OIDC_AUDIENCE` = `https://<your-cloud-run-url>/internal/notifications/sweep`
   - `INTERNAL_SWEEP_SERVICE_ACCOUNT_EMAIL` = `notification-sweep-scheduler@<PROJECT_B>.iam.gserviceaccount.com`
4. Go to **Cloud Scheduler → Create Job**:
   - **Region:** `asia-south1`, **Frequency:** `*/5 * * * *`
   - **Target type:** `HTTP`, **URL:** `https://<your-cloud-run-url>/internal/notifications/sweep`, **HTTP method:** `POST`
   - **Auth header:** `Add OIDC token`, **Service account:** `notification-sweep-scheduler@<PROJECT_B>.iam.gserviceaccount.com`, **Audience:** `https://<your-cloud-run-url>/internal/notifications/sweep`.

### Option B — PowerShell CLI
```powershell
gcloud services enable cloudscheduler.googleapis.com --project=$PROJECT_B

$SCHEDULER_SA    = "notification-sweep-scheduler"
$SCHEDULER_EMAIL = "$SCHEDULER_SA@$PROJECT_B.iam.gserviceaccount.com"
$SWEEP_URL       = "$SERVICE_URL/internal/notifications/sweep"

gcloud iam service-accounts create $SCHEDULER_SA `
  --project=$PROJECT_B `
  --display-name="Notification Outbox Sweep Scheduler"

gcloud run services update $SERVICE `
  --project=$PROJECT_B `
  --region=$REGION `
  --update-env-vars="INTERNAL_SWEEP_OIDC_AUDIENCE=$SWEEP_URL,INTERNAL_SWEEP_SERVICE_ACCOUNT_EMAIL=$SCHEDULER_EMAIL"

gcloud scheduler jobs create http notification-outbox-sweep `
  --project=$PROJECT_B `
  --location=$REGION `
  --schedule="*/5 * * * *" `
  --uri="$SWEEP_URL" `
  --http-method=POST `
  --oidc-service-account-email="$SCHEDULER_EMAIL" `
  --oidc-token-audience="$SWEEP_URL"
```

---

## 9. Live Two-Device E2E Verification Checklist (`BOW-12` Sign-Off)

Verify on **two physical Android phones** sharing an Expense Space (`Phone A` = `owner` or `editor`/`viewer`; `Phone B` = `owner` or `editor`):

1. **Token registration:** Open the app on both Phone A and Phone B (after `EXPO_PUBLIC_NOTIFICATION_SERVICE_URL` is configured and notification permission is granted). Confirm in Firebase Console → Firestore that `users/{uid}/deviceTokens/{deviceId}` exists for both users (`platform: "android"`, non-empty `token`).
2. **Instant mode enabled on Phone A:** In **Expense Tracker → Settings → SMS Detection**, ensure `Instant` mode is active and `READ_SMS` + `RECEIVE_SMS` + Notifications are granted.
3. **Force-close Phone A (`app killed`):** Swipe Phone A's Personal Tracker app away from Recents so it is completely closed.
4. **Receive bank SMS on Phone A:** Send/receive a realistic bank debit SMS on Phone A.
   - Verify `users/{spaceOwnerUid}/smsDrafts/{smsMessageHash}` appears in Firestore (via `BOW-11` `SmsBackgroundSyncWorker`).
   - Verify `/notificationQueue/{id}` appears in Firestore with `status: "sent"`, `sentCount >= 1`, and zero raw SMS or card digits stored in the notification payload.
5. **FCM push on Phone B:** Confirm Phone B receives a push notification with a safe non-PII summary (e.g. *"New expense ₹450 at Swiggy to review"*).
   - Test **both** states on Phone B: **backgrounded** and **completely killed**.
6. **Deep-link routing:** Tap the push notification on Phone B → app opens directly to **Transactions → In Review** showing the reconciled draft.
7. **Idempotency / no duplicate push:** Open the app on Phone A and trigger foreground **Scan SMS** → confirm Phone B does **not** receive a duplicate push for the same SMS (`idempotencyKey = sms_draft:<spaceOwnerUid>:<hash>`).
8. **Sign-out token cleanup:** Sign out on Phone B → confirm `users/{phoneBUid}/deviceTokens/{deviceId}` is deleted in Firestore and subsequent SMS drafts on Phone A no longer notify Phone B.
