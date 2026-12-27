# NIGHTSHIFT visual QA runner: capture (Playwright) + metrics & contact sheets (Pillow).
#
# Examples (from anywhere; run from the repo root or pass -Repo):
#   & ".\qa\car_showcase\harness\run-qa.ps1" -OutDir "C:\temp\nightshift-baseline"
#   & ".\qa\car_showcase\harness\run-qa.ps1" -OutDir "C:\temp\nightshift-after"
#   & ".\qa\car_showcase\harness\run-qa.ps1" -OutDir "C:\temp\nightshift-smoke" -Quick      # 2 cars, 1 free-roam
#   & ".\qa\car_showcase\harness\run-qa.ps1" -OutDir "C:\temp\nightshift-showroom" -SkipRace -SkipTheme
#
# The capture script starts `bun run --bun preview` itself if http://127.0.0.1:4317/ is down.
# Requires Node with Playwright installed in the repo (bun install), bun on PATH (or set $env:BUN),
# and Python with Pillow + numpy for the sheets step (pass -Python if it is not `python`).
param(
  [Parameter(Mandatory = $true)][string]$OutDir,
  [string]$Base = "http://127.0.0.1:4317/",
  [string]$Repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path,
  [string]$Python = "python",
  [switch]$Quick,
  [switch]$SkipRace,
  [switch]$SkipTheme
)

$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = $Python

$nodeArgs = @((Join-Path $here "visual-qa.mjs"), $OutDir, $Base, "--repo", $Repo)
if ($Quick) { $nodeArgs += "--quick" }
if ($SkipRace) { $nodeArgs += "--skip-race" }
if ($SkipTheme) { $nodeArgs += "--skip-theme" }

Write-Host "[run-qa] capture: node $($nodeArgs -join ' ')"
& node @nodeArgs
$captureCode = $LASTEXITCODE

Write-Host "[run-qa] sheets: $python $(Join-Path $here 'sheets.py') $OutDir"
& $python (Join-Path $here "sheets.py") $OutDir
$sheetsCode = $LASTEXITCODE

if ($captureCode -ne 0) { exit $captureCode }
exit $sheetsCode
