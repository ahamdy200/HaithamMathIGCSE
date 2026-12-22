$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

Write-Host "1. Running TypeScript check and tests..." -ForegroundColor Cyan
& npm.cmd run lint
if ($LASTEXITCODE -ne 0) { throw "TypeScript lint failed." }

& npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "Tests failed." }

Write-Host "2. Building production frontend..." -ForegroundColor Cyan
$env:VITE_API_BASE_URL = "https://br-fragrant-tree-bguvddvo-api.compute.c-9.eu-central-1.aws.neon.tech"
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }

Write-Host "3. Deploying frontend to Cloudflare Pages (haitham-math)..." -ForegroundColor Cyan
& node node_modules/wrangler/bin/wrangler.js pages deploy dist --project-name=haitham-math --branch=main
if ($LASTEXITCODE -ne 0) { throw "Cloudflare Pages deploy failed." }

Write-Host "4. Deploying backend API to Neon Functions..." -ForegroundColor Cyan
$neonCmd = Join-Path $env:APPDATA "npm\neon.cmd"
if (-not (Test-Path $neonCmd)) { $neonCmd = "neon.cmd" }
& $neonCmd deploy --env .env

Write-Host "5. Verifying live endpoints..." -ForegroundColor Cyan
$siteStatus = (Invoke-WebRequest -Uri "https://mr-haithamhussein.com" -UseBasicParsing).StatusCode
$apiStatus = (Invoke-WebRequest -Uri "https://br-fragrant-tree-bguvddvo-api.compute.c-9.eu-central-1.aws.neon.tech/api/health" -UseBasicParsing).StatusCode
Write-Host "Live Site (mr-haithamhussein.com): HTTP $siteStatus" -ForegroundColor Green
Write-Host "Live API (Neon Functions): HTTP $apiStatus" -ForegroundColor Green
