param([switch]$SmokeTest)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$web = Join-Path $root 'web_app'
$python = Join-Path $root '.venv\Scripts\python.exe'
$vite = Join-Path $web 'node_modules\vite\bin\vite.js'
$apiProcess = $null
$webProcess = $null
$apiUrl = 'http://127.0.0.1:8765/health/ready'
$webUrl = 'http://127.0.0.1:5173/'

function Assert-PortFree([int]$port) {
    $listener = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), $port
    $listener.ExclusiveAddressUse = $true
    try { $listener.Start() }
    catch { throw "Port $port is already in use or unavailable. Close the previous BidMotive session or free the port, then retry." }
    finally { $listener.Stop() }
}

function Wait-Ready([string]$url, [Diagnostics.Process]$process, [string]$log) {
    $deadline = [DateTime]::UtcNow.AddSeconds(35)
    $lastError = 'No successful response.'
    do {
        if ($process.HasExited) { throw "A BidMotive service exited before startup. See $log." }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2
            if ($response.StatusCode -eq 200 -and -not $process.HasExited) { return }
        } catch { $lastError = $_.Exception.Message }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for $url. $lastError See $log."
}

try {
    if (!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath $vite)) {
        throw 'Project dependencies are missing. Run setup.cmd first.'
    }
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$node) { throw 'Node.js was not found on PATH. Install Node.js, reopen the terminal and run setup.cmd.' }
    Assert-PortFree 8765
    Assert-PortFree 5173
    if (!$env:LIGHTNINGBID_LOG_DIR) { $env:LIGHTNINGBID_LOG_DIR = Join-Path $root 'logs' }
    [void](New-Item -ItemType Directory -Force -Path $env:LIGHTNINGBID_LOG_DIR)
    $apiLog = Join-Path $env:LIGHTNINGBID_LOG_DIR 'launcher-api.stderr.log'
    $webLog = Join-Path $env:LIGHTNINGBID_LOG_DIR 'launcher-web.stderr.log'
    $api = Join-Path $root 'api_local\run_api.py'
    $apiProcess = Start-Process -FilePath $python -ArgumentList ('"{0}"' -f $api) -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardError $apiLog
    Wait-Ready $apiUrl $apiProcess $apiLog
    $webProcess = Start-Process -FilePath $node.Source -ArgumentList ('"{0}" --host 127.0.0.1 --port 5173 --strictPort' -f $vite) -WorkingDirectory $web -WindowStyle Hidden -PassThru -RedirectStandardError $webLog
    Wait-Ready $webUrl $webProcess $webLog
    if ($SmokeTest) { Write-Host "API and website readiness checks passed."; return }

    Write-Host "BidMotive is ready: $webUrl (press Ctrl+C here to stop)"
    $chrome = @($env:ProgramFiles, [Environment]::GetEnvironmentVariable('ProgramFiles(x86)'), $env:LocalAppData) |
        Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Google\Chrome\Application\chrome.exe' } |
        Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($chrome) { Start-Process -FilePath $chrome -ArgumentList '--new-tab', $webUrl }
    else { Write-Host "Chrome not found. Open $webUrl in your browser." }

    while (!$apiProcess.HasExited -and !$webProcess.HasExited) { Start-Sleep -Milliseconds 500 }
    throw "A BidMotive service stopped. See $apiLog and $webLog."
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    foreach ($process in @($webProcess, $apiProcess)) {
        if ($process -and !$process.HasExited) { $process.Kill(); $process.WaitForExit() }
    }
}
