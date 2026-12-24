param([switch]$Public)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the QuickShare virtual environment.' }
    & $python -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the QuickShare dependencies.' }
}

$env:QUICKSHARE_BIND_HOST = '127.0.0.1'
Write-Host 'Local QuickEvent URL http://localhost:5000/quickevent'
if (-not $Public) {
    & $python -B app.py
    if ($LASTEXITCODE -ne 0) { throw 'QuickShare stopped with an error.' }
    return
}

$check = Join-Path $PSScriptRoot 'scripts\check_google_login.py'
$publicUrl = & $python -B $check --public-origin
if ($LASTEXITCODE -ne 0 -or -not $publicUrl) {
    throw 'Check QUICKEVENT_PUBLIC_URL and GOOGLE_PUBLIC_REDIRECT_URI in .env. Both must use the same HTTPS domain.'
}
# WinGet's standalone copy can precede the Microsoft Store app on PATH.
$storeAlias = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\ngrok.exe'
if (Test-Path -LiteralPath $storeAlias -PathType Leaf) {
    $ngrok = $storeAlias
} else {
    $ngrok = (Get-Command ngrok.exe -CommandType Application -ErrorAction SilentlyContinue).Source
    if (-not $ngrok) {
        throw 'ngrok is missing. Install the Microsoft Store app from https://ngrok.com/download/windows and run this launcher again.'
    }
}
$env:QUICKSHARE_TUNNEL_HOST = ([uri]$publicUrl).Host
$env:QUICKSHARE_PUBLIC_URL = $publicUrl
$env:QUICKEVENT_PUBLIC_URL = $publicUrl
$env:GOOGLE_PUBLIC_REDIRECT_URI = "$publicUrl/quickevent/google/callback"

# Only reuse this project's own loopback server. Never expose an arbitrary port 5000 service.
$listener = Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue
$existing = $null
if ($listener) {
    if (@($listener).Count -ne 1 -or $listener.LocalAddress -ne '127.0.0.1') {
        throw 'Port 5000 must belong only to the local QuickShare server.'
    }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    $parent = Get-Process -Id $process.ParentProcessId -ErrorAction SilentlyContinue
    if (($process.ExecutablePath -ne $python -and $parent.Path -ne $python) -or
        $process.CommandLine -notmatch '(\s|[\\/])app\.py[" ]?$') {
        throw 'Another program owns port 5000. No tunnel was started.'
    }
    & $python -B $check --check-server
    if ($LASTEXITCODE -ne 0) {
        throw 'The running server failed the secure transfer or Google login check. Stop it and run Start_Public_QuickShare.bat again.'
    }
    $existing = Get-Process -Id $listener.OwningProcess
    Write-Host 'Found the running QuickShare server.'
}

$tunnel = $null
$agentLog = [IO.Path]::GetTempFileName()
try {
    try {
        $tunnel = Start-Process -FilePath $ngrok -ArgumentList @(
            'http', 'http://127.0.0.1:5000', "--url=$publicUrl", '--inspect=false',
            '--log=stderr', '--log-format=json'
        ) -WindowStyle Hidden -PassThru -RedirectStandardError $agentLog
    } catch {
        $cause = $_.Exception.GetBaseException()
        if ($cause.NativeErrorCode -in 225, 226) {
            throw 'Windows Security blocked ngrok. The public link is offline. Review Protection History and check the official Microsoft Store installation at https://ngrok.com/download/windows.'
        }
        throw
    }
    $online = $false
    for ($i = 0; $i -lt 15 -and -not $tunnel.HasExited; $i++) {
        Start-Sleep -Seconds 1
        try {
            $info = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/endpoints' -TimeoutSec 2
            $online = $info.endpoints | Where-Object {
                $_.url.TrimEnd('/') -eq $publicUrl -and $_.upstream.url.TrimEnd('/') -eq 'http://127.0.0.1:5000'
            }
            if ($online) { break }
        } catch { continue }
    }
    if ($tunnel.HasExited -or -not $online) {
        if ($tunnel.HasExited) { $tunnel.WaitForExit() }
        # Only display error codes. Agent messages may contain account details.
        $codes = Select-String -LiteralPath $agentLog -Pattern 'ERR_NGROK_\d+' -AllMatches |
            ForEach-Object { $_.Matches.Value } | Sort-Object -Unique
        if ($codes) { throw "ngrok startup failed ($($codes -join ', '))." }
        if ($tunnel.HasExited) { throw "ngrok exited before startup (exit code $($tunnel.ExitCode))." }
        throw "ngrok started but its local API on port 4040 did not confirm $publicUrl within 15 seconds."
    }
    Write-Host "Public QuickShare URL $publicUrl"
    Write-Host "Public QuickEvent URL $publicUrl/quickevent"
    Write-Host 'Keep this window open. Press Ctrl+C to stop public access.'
    if ($existing) {
        while (-not $existing.HasExited -and -not $tunnel.HasExited) { Start-Sleep -Seconds 2 }
        if ($tunnel.HasExited) { throw 'ngrok stopped. The public link is offline.' }
    } else {
        & $python -B app.py
        if ($LASTEXITCODE -ne 0) { throw 'QuickShare stopped with an error.' }
    }
}
finally {
    if ($tunnel -and -not $tunnel.HasExited) {
        Stop-Process -Id $tunnel.Id -ErrorAction SilentlyContinue
        $tunnel.WaitForExit()
    }
    Remove-Item -LiteralPath $agentLog -ErrorAction SilentlyContinue
}
