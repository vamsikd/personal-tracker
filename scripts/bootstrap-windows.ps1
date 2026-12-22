<#
.SYNOPSIS
    Bootstraps or verifies a Windows development machine for personal-tracker.
.DESCRIPTION
    In default (install) mode, installs missing base tools via WinGet and global
    CLIs (eas-cli, firebase-tools) via pnpm. Never logs into accounts or writes
    secrets.
    In -Check (doctor) mode, performs read-only verification of required tools,
    minimum versions, Git noreply email rule, and local git-ignored config files.
.EXAMPLE
    .\scripts\bootstrap-windows.ps1
.EXAMPLE
    .\scripts\bootstrap-windows.ps1 -Check
.EXAMPLE
    .\scripts\bootstrap-windows.ps1 -SkipCloudCli
#>
[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$SkipCloudCli,
    [switch]$SkipGlobalNpm
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot

$WingetPackages = @(
    @{
        Name        = "Git"
        Command     = "git"
        WingetId    = "Git.Git"
        VersionArgs = @("--version")
        MinMajor    = $null
        Required    = $true
    },
    @{
        Name        = "Node.js"
        Command     = "node"
        WingetId    = "OpenJS.NodeJS"
        VersionArgs = @("-v")
        MinMajor    = 26
        Required    = $true
    },
    @{
        Name        = "pnpm"
        Command     = "pnpm"
        WingetId    = "pnpm.pnpm"
        VersionArgs = @("-v")
        MinMajor    = 11
        Required    = $true
    },
    @{
        Name        = ".NET 10 SDK"
        Command     = "dotnet"
        WingetId    = "Microsoft.DotNet.SDK.10"
        VersionArgs = @("--version")
        MinMajor    = 10
        Required    = $true
    },
    @{
        Name        = "OpenJDK 21"
        Command     = "java"
        WingetId    = "Microsoft.OpenJDK.21"
        VersionArgs = @("-version")
        MinMajor    = 21
        Required    = $true
    },
    @{
        Name        = "GitHub CLI"
        Command     = "gh"
        WingetId    = "GitHub.cli"
        VersionArgs = @("--version")
        MinMajor    = $null
        Required    = $true
    },
    @{
        Name        = "Gitleaks"
        Command     = "gitleaks"
        WingetId    = "Gitleaks.Gitleaks"
        VersionArgs = @("version")
        MinMajor    = $null
        Required    = $true
    },
    @{
        Name        = "Android Platform-Tools (adb)"
        Command     = "adb"
        WingetId    = "Google.PlatformTools"
        VersionArgs = @("--version")
        MinMajor    = $null
        Required    = $true
    }
)

if (-not $SkipCloudCli) {
    $WingetPackages += @{
        Name        = "Google Cloud CLI"
        Command     = "gcloud"
        WingetId    = "Google.CloudSDK"
        VersionArgs = @("--version")
        MinMajor    = $null
        Required    = $true
    }
}

$GlobalNodeTools = @(
    @{
        Name        = "eas-cli"
        Command     = "eas"
        VersionArgs = @("--version")
        MinMajor    = 15
    },
    @{
        Name        = "firebase-tools"
        Command     = "firebase"
        VersionArgs = @("--version")
        MinMajor    = $null
    }
)

function Invoke-NativeCapture {
    param(
        [Parameter(Mandatory)][string]$FilePath,
        [string[]]$Arguments = @()
    )

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $raw = & $FilePath @Arguments 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevEap
    }

    $text = ($raw | ForEach-Object { $_.ToString() }) -join "`n"
    return [pscustomobject]@{
        Output   = $text
        ExitCode = $exitCode
    }
}

function Resolve-ToolCommand {
    param([Parameter(Mandatory)][string]$Command)

    $found = Get-Command $Command -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) {
        return $found.Source
    }

    # Mirror scripts/gitleaks.mjs WinGet fallback discovery on Windows.
    if ($Command -eq "gitleaks" -and $env:LOCALAPPDATA) {
        $wingetLink = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\gitleaks.exe"
        if (Test-Path $wingetLink) {
            return $wingetLink
        }

        $wingetPackagesDir = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
        if (Test-Path $wingetPackagesDir) {
            $match = Get-ChildItem -Path $wingetPackagesDir -Directory -Filter "Gitleaks.Gitleaks*" -ErrorAction SilentlyContinue |
                Select-Object -First 1
            if ($match) {
                $candidate = Join-Path $match.FullName "gitleaks.exe"
                if (Test-Path $candidate) {
                    return $candidate
                }
            }
        }
    }

    # Mirror scripts/run-rules-tests.mjs JDK fallback discovery on Windows.
    if ($Command -eq "java") {
        if ($env:JAVA_HOME) {
            $fromHome = Join-Path $env:JAVA_HOME "bin\java.exe"
            if (Test-Path $fromHome) {
                return $fromHome
            }
        }

        $baseDirs = @(
            $env:ProgramFiles,
            "C:\Program Files",
            "C:\Program Files\Microsoft",
            "C:\Program Files\Eclipse Adoptium",
            "C:\Program Files\Java"
        ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

        foreach ($baseDir in $baseDirs) {
            $jdkDirs = Get-ChildItem -Path $baseDir -Directory -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -match "^(jdk|jre|microsoft-jdk|temurin)" }
            foreach ($dir in $jdkDirs) {
                $candidate = Join-Path $dir.FullName "bin\java.exe"
                if (Test-Path $candidate) {
                    return $candidate
                }
            }
        }
    }

    return $null
}

function Parse-ToolVersion {
    param(
        [Parameter(Mandatory)][string]$Command,
        [Parameter(Mandatory)][string]$RawOutput
    )

    $cleaned = ($RawOutput -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ })

    switch ($Command) {
        "eas" {
            foreach ($line in $cleaned) {
                if ($line -match "eas-cli/(\d+\.\d+\.\d+)") {
                    return $Matches[1]
                }
            }
        }
        "java" {
            foreach ($line in $cleaned) {
                if ($line -match 'version\s+"(\d+(?:\.\d+)*)') {
                    return $Matches[1]
                }
            }
        }
        "gcloud" {
            foreach ($line in $cleaned) {
                if ($line -match "Google Cloud SDK\s+(\d+(?:\.\d+)*)") {
                    return $Matches[1]
                }
            }
        }
        "adb" {
            foreach ($line in $cleaned) {
                if ($line -match "version\s+(\d+(?:\.\d+)*)") {
                    return $Matches[1]
                }
            }
        }
        default {
            foreach ($line in $cleaned) {
                if ($line -match "(\d+\.\d+\.\d+)") {
                    return $Matches[1]
                }
            }
        }
    }

    foreach ($line in $cleaned) {
        if ($line -match "(\d+\.\d+(?:\.\d+)?)") {
            return $Matches[1]
        }
    }

    return ($cleaned | Select-Object -First 1)
}

function Get-MajorVersion {
    param([string]$VersionText)

    if ($VersionText -and $VersionText -match "^(\d+)") {
        return [int]$Matches[1]
    }
    return $null
}

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @($machinePath, $userPath) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    $env:PATH = $parts -join ";"
}

function Test-ToolCheck {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$Command,
        [string[]]$VersionArgs = @("--version"),
        [Nullable[int]]$MinMajor = $null
    )

    $resolved = Resolve-ToolCommand -Command $Command
    if (-not $resolved) {
        Write-Host ("[FAIL] {0,-30} not found on PATH" -f $Name) -ForegroundColor Red
        return $false
    }

    $probe = Invoke-NativeCapture -FilePath $resolved -Arguments $VersionArgs
    if ($probe.ExitCode -ne 0 -and [string]::IsNullOrWhiteSpace($probe.Output)) {
        Write-Host ("[FAIL] {0,-30} failed to report version (exit {1})" -f $Name, $probe.ExitCode) -ForegroundColor Red
        return $false
    }

    $version = Parse-ToolVersion -Command $Command -RawOutput $probe.Output
    if ($null -ne $MinMajor) {
        $major = Get-MajorVersion -VersionText $version
        if ($null -eq $major -or $major -lt $MinMajor) {
            Write-Host ("[FAIL] {0,-30} {1} (requires >= {2})" -f $Name, $version, $MinMajor) -ForegroundColor Red
            return $false
        }
        Write-Host ("[PASS] {0,-30} {1} (>= {2})" -f $Name, $version, $MinMajor) -ForegroundColor Green
        return $true
    }

    Write-Host ("[PASS] {0,-30} {1}" -f $Name, $version) -ForegroundColor Green
    return $true
}

if ($Check) {
    Write-Host "=== personal-tracker Windows Environment Check ===" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Required Tools:"

    $passCount = 0
    $failCount = 0
    $warnCount = 0

    foreach ($pkg in $WingetPackages) {
        if (Test-ToolCheck -Name $pkg.Name -Command $pkg.Command -VersionArgs $pkg.VersionArgs -MinMajor $pkg.MinMajor) {
            $passCount++
        }
        else {
            $failCount++
        }
    }

    foreach ($tool in $GlobalNodeTools) {
        if (Test-ToolCheck -Name $tool.Name -Command $tool.Command -VersionArgs $tool.VersionArgs -MinMajor $tool.MinMajor) {
            $passCount++
        }
        else {
            $failCount++
        }
    }

    Write-Host ""
    Write-Host "Repo Configuration Checks (warnings do not fail exit code):"

    $gitPath = Resolve-ToolCommand -Command "git"
    if ($gitPath) {
        $emailProbe = Invoke-NativeCapture -FilePath $gitPath -Arguments @("-C", $RepoRoot, "config", "user.email")
        # Security: never print or echo the configured email address.
        if ($emailProbe.ExitCode -eq 0 -and $emailProbe.Output.Trim() -like "*@users.noreply.github.com") {
            Write-Host "[PASS] Git user.email uses GitHub noreply" -ForegroundColor Green
            $passCount++
        }
        else {
            Write-Host "[WARN] Git user.email is not set to a GitHub noreply address (required for public repo)" -ForegroundColor Yellow
            $warnCount++
        }
    }
    else {
        Write-Host "[WARN] Skipping Git user.email check (git not found)" -ForegroundColor Yellow
        $warnCount++
    }

    $localSecretFiles = @(
        "apps/mobile/.env",
        "apps/mobile/google-services.json"
    )
    foreach ($relPath in $localSecretFiles) {
        $fullPath = Join-Path $RepoRoot $relPath
        if (Test-Path $fullPath) {
            Write-Host "[PASS] Present (git-ignored): $relPath" -ForegroundColor Green
            $passCount++
        }
        else {
            Write-Host "[WARN] Missing (git-ignored): $relPath" -ForegroundColor Yellow
            $warnCount++
        }
    }

    Write-Host ""
    Write-Host ("Summary: {0} passed, {1} warned, {2} failed" -f $passCount, $warnCount, $failCount)

    if ($failCount -gt 0) {
        Write-Host "Run '.\scripts\bootstrap-windows.ps1' (without -Check) to install missing tools." -ForegroundColor Yellow
        exit 1
    }

    exit 0
}

# --- Install Mode ---
Write-Host "=== personal-tracker Windows Bootstrap ===" -ForegroundColor Cyan

if (-not (Get-Command "winget" -ErrorAction SilentlyContinue)) {
    throw "winget is not available on PATH. Install 'App Installer' from the Microsoft Store first."
}

foreach ($pkg in $WingetPackages) {
    $existing = Resolve-ToolCommand -Command $pkg.Command
    if ($existing) {
        Write-Host ("[SKIP] {0,-30} already installed ({1})" -f $pkg.Name, $existing) -ForegroundColor DarkGray
        continue
    }

    Write-Host ("[INST] Installing {0} ({1})..." -f $pkg.Name, $pkg.WingetId) -ForegroundColor Yellow
    & winget install -e --id $pkg.WingetId --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
        throw "winget failed to install '$($pkg.WingetId)' with exit code $LASTEXITCODE."
    }
}

Refresh-SessionPath

if (-not $SkipGlobalNpm) {
    $easPath = Resolve-ToolCommand -Command "eas"
    $firebasePath = Resolve-ToolCommand -Command "firebase"

    if ($easPath -and $firebasePath) {
        Write-Host "[SKIP] Global CLIs (eas-cli, firebase-tools) already installed." -ForegroundColor DarkGray
    }
    else {
        $pnpmPath = Resolve-ToolCommand -Command "pnpm"
        if ($pnpmPath) {
            Write-Host "[INST] Configuring pnpm global bin (pnpm setup)..." -ForegroundColor Yellow
            & $pnpmPath setup
            if ($LASTEXITCODE -ne 0) {
                throw "pnpm setup failed with exit code $LASTEXITCODE."
            }

            Refresh-SessionPath
            $pnpmPath = Resolve-ToolCommand -Command "pnpm"
            if (-not $pnpmPath) {
                Write-Host "[NOTE] Close and reopen PowerShell, then run: pnpm add -g eas-cli firebase-tools" -ForegroundColor Yellow
            }
            else {
                $toInstall = @()
                if (-not $easPath) { $toInstall += "eas-cli" }
                if (-not $firebasePath) { $toInstall += "firebase-tools" }

                Write-Host ("[INST] Installing global CLIs via pnpm: {0}" -f ($toInstall -join ", ")) -ForegroundColor Yellow
                & $pnpmPath add -g @toInstall
                if ($LASTEXITCODE -ne 0) {
                    Write-Host "[NOTE] If pnpm's global bin directory was just added to PATH, reopen PowerShell and run: pnpm add -g $($toInstall -join ' ')" -ForegroundColor Yellow
                }
            }
        }
        else {
            Write-Host "[NOTE] pnpm is not yet visible in this shell. Close and reopen PowerShell, then run:" -ForegroundColor Yellow
            Write-Host "       pnpm setup"
            Write-Host "       pnpm add -g eas-cli firebase-tools"
        }
    }
}

Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Close and reopen PowerShell so updated PATH entries take effect."
Write-Host "  2. Configure Git with your GitHub noreply email:"
Write-Host '       git config --global user.name "<Your Name>"'
Write-Host '       git config --global user.email "<id>+<username>@users.noreply.github.com"'
Write-Host "  3. Sign in to your existing accounts:"
Write-Host "       gh auth login"
Write-Host "       eas login"
Write-Host "       firebase login"
if (-not $SkipCloudCli) {
    Write-Host "       gcloud auth login"
    Write-Host "       gcloud config set project <YOUR_CLOUD_RUN_PROJECT_B_ID>"
}
Write-Host "  4. Restore git-ignored local files (never commit):"
Write-Host "       apps/mobile/.env  (copy from apps/mobile/.env.example)"
Write-Host "       apps/mobile/google-services.json"
Write-Host "  5. Verify environment and repository gates:"
Write-Host "       .\scripts\bootstrap-windows.ps1 -Check"
Write-Host "       pnpm install && pnpm verify"
