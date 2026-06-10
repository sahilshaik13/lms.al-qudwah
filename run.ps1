# Start lms.al-qudwah in two terminals: REST API + Frontend.
#
# Usage:
#   .\run.ps1                  # frees LMS ports (3000, 8000) then starts both
#   .\run.ps1 -KillExisting    # also stops all node.exe / python.exe processes first
#   .\run.ps1 -NoBrowser       # skip opening the frontend in the browser
#   .\run.ps1 -SkipPortCleanup # do not free ports before start

param(
    [switch]$KillExisting,
    [switch]$NoBrowser,
    [switch]$SkipPortCleanup
)

$Root = $PSScriptRoot
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

$LmsPorts = @(3000, 8000)

function Get-ListenerPidsOnPort {
    param([int]$Port)

    $pids = [System.Collections.Generic.HashSet[int]]::new()
    $pattern = ":\s*$Port\s+.*LISTENING\s+(\d+)"

    try {
        Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
            ForEach-Object { if ($_.OwningProcess -gt 0) { [void]$pids.Add($_.OwningProcess) } }
    } catch {
        # fall through to netstat
    }

    netstat -ano | Select-String "LISTENING" | Select-String ":$Port\s" | ForEach-Object {
        if ($_.Line -match $pattern) {
            [void]$pids.Add([int]$Matches[1])
        }
    }

    return @($pids)
}

function Stop-ListenersOnPort {
    param([int]$Port)

    foreach ($procId in (Get-ListenerPidsOnPort -Port $Port)) {
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if (-not $proc) { continue }

        Write-Host "  Stopping $($proc.ProcessName) (PID $procId) on port $Port..."
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    }
}

function Clear-LmsPorts {
    Write-Host "Freeing LMS dev ports ($($LmsPorts -join ', '))..."
    foreach ($round in 1..2) {
        foreach ($port in $LmsPorts) {
            Stop-ListenersOnPort -Port $port
        }
        Start-Sleep -Seconds 1
    }
}

function Wait-ForBackend {
    param(
        [string]$Url = "http://127.0.0.1:8000/health",
        [int]$TimeoutSeconds = 90,
        [int]$IntervalSeconds = 1
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    Write-Host "Waiting for backend ($Url)..."

    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -eq 200) {
                try {
                    $openapi = Invoke-RestMethod -Uri "http://127.0.0.1:8000/openapi.json" -TimeoutSec 5
                    $hasNotifications = $openapi.paths.PSObject.Properties.Name |
                        Where-Object { $_ -match 'notifications' }
                    if (-not $hasNotifications) {
                        Write-Host "  ... backend up but missing /notifications routes (stale code?)"
                        Start-Sleep -Seconds $IntervalSeconds
                        continue
                    }
                } catch {
                    Start-Sleep -Seconds $IntervalSeconds
                    continue
                }
                Write-Host "Backend is ready." -ForegroundColor Green
                return $true
            }
        } catch {
            # not listening yet
        }

        $remaining = [math]::Max(0, [int]($deadline - (Get-Date)).TotalSeconds)
        Write-Host "  ... backend not up yet (${remaining}s remaining)"
        Start-Sleep -Seconds $IntervalSeconds
    }

    Write-Host "Backend did not respond within ${TimeoutSeconds}s." -ForegroundColor Red
    return $false
}

function Start-ExternalTerminal {
    param(
        [string]$Title,
        [string]$WorkingDirectory,
        [string]$Command
    )

    $launch = @"
`$Host.UI.RawUI.WindowTitle = '$Title'
Set-Location -LiteralPath '$WorkingDirectory'
Write-Host '>>> $Title' -ForegroundColor Cyan
$Command
"@

    Start-Process -FilePath "powershell.exe" -ArgumentList "-NoExit", "-Command", $launch
}

Write-Host "==========================================="
Write-Host "  Starting lms.al-qudwah (2 terminals)"
Write-Host "==========================================="
Write-Host ""

if ($KillExisting) {
    Write-Host "Stopping all node.exe and python.exe processes..."
    Get-Process -Name "node", "python" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

if (-not $SkipPortCleanup) {
    Clear-LmsPorts
}

$venvPython = Join-Path $BackendDir "venv\Scripts\python.exe"
$python = if (Test-Path $venvPython) { "& '$venvPython'" } else { "python" }

Write-Host "1/2 Opening REST API terminal (browser -> :8000)..."
$restCommand = @"
$python run.py
"@
Start-ExternalTerminal -Title "LMS REST API (:8000)" -WorkingDirectory $BackendDir -Command $restCommand

if (-not (Wait-ForBackend)) {
    Write-Host ""
    Write-Host "Frontend was not started - fix the REST API terminal and re-run .\run.ps1" -ForegroundColor Yellow
    exit 1
}

Write-Host ""
Write-Host "2/2 Opening frontend terminal (http://localhost:3000)..."
Start-ExternalTerminal -Title "LMS Frontend (:3000)" -WorkingDirectory $FrontendDir -Command "npm run dev"

if (-not $NoBrowser) {
    Start-Sleep -Seconds 4
    Write-Host "Opening frontend in browser..."
    Start-Process "http://localhost:3000"
}

Write-Host ''
Write-Host '==========================================='
Write-Host '  REST-only dev stack'
Write-Host '==========================================='
Write-Host ''
Write-Host '  [LMS REST API :8000]  All API traffic - watch [lms.rest] logs here'
Write-Host '  [LMS Frontend :3000]  Next.js proxy /api/v1 -> :8000'
Write-Host ''
Write-Host '  Frontend:  http://localhost:3000'
Write-Host '  REST API:  http://localhost:8000'
Write-Host '  API Docs:  http://localhost:8000/docs'
Write-Host ''
Write-Host '  Re-run .\run.ps1 -KillExisting if create-course returns 500'
Write-Host '  (stale python listeners on :8000 cause old-code 500 errors).'
Write-Host '==========================================='
Write-Host ''
