<#
.SYNOPSIS
    Runs .NET Release build/tests and submits the notification-service container to Cloud Build / Artifact Registry.
.DESCRIPTION
    Assumes you have already authenticated once with 'gcloud auth login'.
    Never logs in, stores credentials, or hardcodes GCP Project IDs.
.EXAMPLE
    .\scripts\push-notification-service-image.ps1 -ProjectId "<YOUR_PROJECT_B_ID>"
#>
[CmdletBinding()]
param(
    [string]$ProjectId = "",
    [string]$Region = "asia-south1",
    [string]$Repository = "notification-service",
    [string]$ImageName = "notification-service",
    [string]$Version = "0.1.0",
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

function Require-Command {
    param([Parameter(Mandatory)][string]$Name, [string]$Hint = "")
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        $suffix = if ($Hint) { " $Hint" } else { "" }
        throw "Required command '$Name' was not found on PATH.$suffix"
    }
}

Require-Command -Name "gcloud" -Hint "Install via 'winget install -e --id Google.CloudSDK', then close and reopen PowerShell."
Require-Command -Name "git"
if (-not $SkipTests) {
    Require-Command -Name "dotnet"
}

$activeAccount = (gcloud auth list --filter="status:ACTIVE" --format="value(account)") | Select-Object -First 1
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($activeAccount)) {
    throw "No active gcloud account found. Run 'gcloud auth login' first."
}

if ([string]::IsNullOrWhiteSpace($ProjectId)) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $configuredProject = (gcloud config get-value project 2>$null) | Select-Object -First 1
    $ErrorActionPreference = $prevEap

    if ($null -ne $configuredProject) {
        $ProjectId = $configuredProject.Trim()
    }
}

if ([string]::IsNullOrWhiteSpace($ProjectId) -or $ProjectId -eq "(unset)") {
    throw "No GCP project configured. Pass -ProjectId <YOUR_PROJECT_B_ID> or run 'gcloud config set project <YOUR_PROJECT_B_ID>'."
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ServiceDir = Join-Path $RepoRoot "apps/services/notification-service"
$SolutionPath = Join-Path $ServiceDir "NotificationService.sln"

if (-not (Test-Path $ServiceDir)) {
    throw "Notification service directory not found at '$ServiceDir'."
}
if (-not (Test-Path $SolutionPath)) {
    throw "Solution file not found at '$SolutionPath'."
}

$GitSha = (git -C $RepoRoot rev-parse --short HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($GitSha)) {
    throw "Failed to determine git short SHA from '$RepoRoot'."
}

$Image = "$Region-docker.pkg.dev/$ProjectId/$Repository/${ImageName}:$Version-$GitSha"

Write-Host "Project : $ProjectId"
Write-Host "Region  : $Region"
Write-Host "Image   : $Image"

if (-not $SkipTests) {
    Write-Host "`nRunning Release restore, build, and tests..."
    dotnet restore $SolutionPath
    if ($LASTEXITCODE -ne 0) { throw "dotnet restore failed with exit code $LASTEXITCODE." }

    dotnet build $SolutionPath --configuration Release --no-restore
    if ($LASTEXITCODE -ne 0) { throw "dotnet build failed with exit code $LASTEXITCODE." }

    dotnet test $SolutionPath --configuration Release --no-build
    if ($LASTEXITCODE -ne 0) { throw "dotnet test failed with exit code $LASTEXITCODE." }
}

Write-Host "`nSubmitting container build to Cloud Build ($Region)..."
gcloud builds submit $ServiceDir `
    --region=$Region `
    --tag=$Image `
    --project=$ProjectId

if ($LASTEXITCODE -ne 0) {
    throw "gcloud builds submit failed with exit code $LASTEXITCODE."
}

Write-Host "`nSuccessfully built and pushed immutable image:"
Write-Host "  $Image"
