# Repair a DSH desktop profile whose dependency list breaks every install.
#
# Symptom: ANY plugin install fails with
#   [ERR_PNPM_FETCH_404] GET https://github.com/<owner>/<repo>/main/index.json
#   @deepseek-ai/dsh-subagent-codex is not in the npm registry...
# because `pnpm add` re-resolves the whole profile tree, so one bad entry fails
# every install, including offline .tgz installs.
#
# What it does:
#   1. backs up package.json and pnpm-lock.yaml (timestamped, next to them)
#   2. removes dependencies whose spec looks like a GitHub *web* path
#      (anything ending in index.json, e.g. github.com/o/r/main/index.json)
#   3. removes @deepseek-ai/dsh-subagent-codex unless -KeepSubagentCodex is given
#   4. drops the removed names from dsh.profile.bundles
#   5. deletes pnpm-lock.yaml so the next install re-resolves cleanly
#
# Usage (close DSH Desktop first):
#   powershell -ExecutionPolicy Bypass -File repair-profile.ps1
#   powershell -ExecutionPolicy Bypass -File repair-profile.ps1 -KeepSubagentCodex
#   powershell -ExecutionPolicy Bypass -File repair-profile.ps1 -Dir D:\tmp\fake -WhatIf

[CmdletBinding()]
param(
  [string]$Dir = (Join-Path $env:USERPROFILE '.dsh\profiles\desktop'),
  [string]$ProfileName = 'desktop',
  [switch]$KeepSubagentCodex,
  [switch]$WhatIf
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$pkgPath = Join-Path $Dir 'package.json'
$lockPath = Join-Path $Dir 'pnpm-lock.yaml'

if (-not (Test-Path $pkgPath)) { throw "profile not found: $pkgPath" }

$raw = [System.IO.File]::ReadAllText($pkgPath)
$json = $raw | ConvertFrom-Json
$deps = $json.dependencies
if ($null -eq $deps) { throw "$pkgPath has no dependencies object" }

$remove = New-Object System.Collections.Generic.List[string]
$reasons = @{}

foreach ($prop in @($deps.PSObject.Properties)) {
  $name = $prop.Name
  $value = [string]$prop.Value
  if ($value -match 'index\.json') {
    $remove.Add($name); $reasons[$name] = "spec points at a GitHub web path: $value"
  }
  elseif (-not $KeepSubagentCodex -and $name -match 'subagent-codex') {
    $remove.Add($name); $reasons[$name] = 'package is not resolvable from the configured registry'
  }
}

if ($remove.Count -eq 0) {
  Write-Host "Nothing to repair in $pkgPath" -ForegroundColor Yellow
  Write-Host 'If installs still fail, paste the output of:' -ForegroundColor Yellow
  Write-Host "  (Get-Content '$pkgPath' -Raw | ConvertFrom-Json).dependencies"
  exit 0
}

Write-Host "Profile: $pkgPath"
foreach ($name in $remove) { Write-Host ("  remove  {0}`n          {1}" -f $name, $reasons[$name]) }

if ($WhatIf) { Write-Host 'WhatIf: nothing written'; exit 0 }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item $pkgPath "$pkgPath.bak-$stamp" -Force
if (Test-Path $lockPath) { Copy-Item $lockPath "$lockPath.bak-$stamp" -Force }

foreach ($name in $remove) { $deps.PSObject.Properties.Remove($name) }

if ($json.dsh -and $json.dsh.profile -and $json.dsh.profile.bundles) {
  $kept = @($json.dsh.profile.bundles | Where-Object { $remove -notcontains $_ })
  if ($kept.Count -ne @($json.dsh.profile.bundles).Count) {
    Write-Host ("  bundles {0} -> {1}" -f @($json.dsh.profile.bundles).Count, $kept.Count)
  }
  $json.dsh.profile.bundles = $kept
}

# UTF-8 without BOM: JSON.parse and pnpm both reject a leading BOM.
$out = $json | ConvertTo-Json -Depth 32
[System.IO.File]::WriteAllText($pkgPath, $out, (New-Object System.Text.UTF8Encoding($false)))

if (Test-Path $lockPath) {
  Remove-Item $lockPath -Force
  Write-Host 'Removed pnpm-lock.yaml (rebuilt on the next install)'
}

Write-Host ''
Write-Host "Done. Backups: $pkgPath.bak-$stamp" -ForegroundColor Green
Write-Host 'Restart DSH Desktop, then install the plugin again.' -ForegroundColor Green
