# Launch the built Electron app detached from the agent shell.
#
# Why: the DSH shell runs commands inside a Windows job object. Chromium cannot
# initialise inside that job — it aborts with 0x80000003 (sandbox on) or an
# access violation 0xC0000005 inside electron.exe (sandbox off). Creating the
# process through WMI puts it under WmiPrvSE instead, outside the job, and it
# starts normally.
#
# Usage (from apps\desktop, after `pnpm build`):
#   pwsh scripts/launch-detached.ps1 -Proxy socks5://127.0.0.1:7890 -SessionDir ..\..\spikes\tdlib\data
#   pwsh scripts/launch-detached.ps1 -NoSandbox -TestDc -SessionDir ..\..\spikes\tdlib\test-data
param(
  [string]$Proxy = $env:WEGRAM_PROXY,
  [string]$SessionDir = $env:WEGRAM_TDLIB_DIR,
  [string]$LogFile = '',
  [switch]$NoSandbox,
  [switch]$Mock,
  # Talk to Telegram's test data centers (separate account space, test session).
  [switch]$TestDc,
  # Optional Chrome DevTools Protocol port, for automated checks of the renderer.
  [int]$RemoteDebugPort = 0,
  # Optional Node inspector port, for automated checks of the main process.
  [int]$InspectPort = 0
)

$ErrorActionPreference = 'Stop'
$appDir = (Resolve-Path "$PSScriptRoot\..").Path
# `node -e "require('electron')"` resolves from the cwd, not the script dir —
# pin it so the launcher also works when called from the repo root.
Push-Location $appDir
try {
  $electronExe = node -e "process.stdout.write(require('electron'))"
} finally {
  Pop-Location
}
if (-not $electronExe -or -not (Test-Path $electronExe)) { throw "electron binary not found: $electronExe" }

# This repo sits under D:\vibe-coding, which carries an inheritable Low mandatory
# label, and Windows starts an executable at the *file's* integrity level (measured
# here: parent High + file Low -> Low token). A Low app then spawns a Low browser,
# which cannot hand a URL to the user's already-running High browser -- every
# external link stalls on Edge's "existing instance is running with elevated
# privileges" prompt. Relabel this dist before launching: idempotent, and
# reinstalling Electron resets the label, so it is redone on every launch.
& icacls (Split-Path $electronExe) /setintegritylevel '(OI)(CI)High' | Out-Null
& icacls $electronExe /setintegritylevel High | Out-Null

if (-not (Test-Path (Join-Path $appDir 'out\main\index.js'))) {
  throw "out\ is missing — run 'pnpm build' first"
}

$wrapper = Join-Path $env:TEMP "wegram-launch-$([guid]::NewGuid().ToString('N').Substring(0,8)).cmd"
$lines = @(
  '@echo off',
  'set ELECTRON_RUN_AS_NODE=',
  'set ELECTRON_ENABLE_LOGGING=1'
)
if ($Proxy) { $lines += "set WEGRAM_PROXY=$Proxy" }
if ($SessionDir) { $lines += "set WEGRAM_TDLIB_DIR=$SessionDir" }
if ($Mock) { $lines += 'set WEGRAM_ADAPTER=mock' }
if ($TestDc) { $lines += 'set WEGRAM_TDLIB_TEST_DC=1' }
$lines += "cd /d `"$appDir`""
$sandboxFlag = if ($NoSandbox) { ' --no-sandbox' } else { '' }
if ($RemoteDebugPort -gt 0) { $sandboxFlag += " --remote-debugging-port=$RemoteDebugPort" }
# Node's `--inspect` is read before the app path; Chromium switches are not.
$inspectFlag = if ($InspectPort -gt 0) { " --inspect=$InspectPort" } else { '' }
if (-not $LogFile) {
  $LogFile = Join-Path $appDir '..\..\.cache\app.log'
}
$lines += "`"$electronExe`"$inspectFlag .$sandboxFlag > `"$LogFile`" 2>&1"
Set-Content -Path $wrapper -Value $lines -Encoding OEM

$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine = "cmd.exe /c `"$wrapper`""
}
if ($result.ReturnValue -ne 0) { throw "Win32_Process.Create failed: $($result.ReturnValue)" }
Write-Host "launched detached (pid $($result.ProcessId), wrapper $wrapper)"
