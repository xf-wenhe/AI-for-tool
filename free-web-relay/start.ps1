$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$relayNode = (Get-Command node -ErrorAction Stop).Source
$env:Path = (Split-Path -Parent $relayNode) + ';' + $env:Path
$relayVersion = & $relayNode -p 'process.versions.node'
if ([version]$relayVersion -lt [version]'22.19.0') { throw 'Node.js 22.19.0 or newer is required.' }
if (!(Test-Path -LiteralPath 'node_modules/wrangler/bin/wrangler.js')) {
  & npm install
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
}
Write-Host 'Open https://localhost:8787 in your browser. Keep this terminal open.'
Write-Host 'Local HTTPS uses a self-signed certificate. Trust it only for localhost.'
Write-Host 'The local mode generates a temporary session key and needs no password. It downloads public HTTP proxy lists, verifies HTTPS access, and stops when no exit passes.'
Write-Host 'Use only public pages. Do not enter passwords, payment details, or other sensitive data.'
$env:WRANGLER_SEND_METRICS = 'false'
& $relayNode scripts/local.mjs
