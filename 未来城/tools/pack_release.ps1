[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]{0,40}$')][string]$Version)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = @('index.html','README.md','START_GAME.cmd','vendor/THREE-LICENSE.txt')
$index = Get-Content -LiteralPath (Join-Path $root 'index.html') -Raw -Encoding UTF8
# Only bundle explicitly linked, local application assets. Refuse external URLs,
# queries, source directories, profile files or traversal outside the project.
$links = [regex]::Matches($index,'(?i)<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["'']([^"'']+)["'']')
foreach($link in $links) {
  $rel = $link.Groups[1].Value
  if($rel -notmatch '^(?:vendor/)?[A-Za-z0-9_.-]+\.(?:js|css|svg)$' -or $rel -match '\.\.') {
    throw "Unrecognized or non-local runtime asset: $rel"
  }
  $runtime += $rel
}
$runtime = @($runtime | Sort-Object -Unique)
if($runtime -notcontains 'vendor/three.min.js' -or $runtime -notcontains 'game.js' -or $runtime -notcontains 'style.css') {
  throw 'Runtime links do not include the browser engine, entry point and stylesheet.'
}
$files = foreach($name in $runtime) {
  $path = Join-Path $root $name
  $item = Get-Item -LiteralPath $path
  if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -le 0) {
    throw "Unexpected runtime file: $name"
  }
  [pscustomobject]@{name=$name;bytes=$item.Length;sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash}
}
$manifest = [pscustomobject]@{ title='NEON//DRIFT'; version=$Version; offline=$true; architecture='Browser WebGL'; files=@($files) }
$out = Join-Path $root 'build\releases'
$null = [IO.Directory]::CreateDirectory($out)
$target = Join-Path $out "NEON-DRIFT-Windows-$Version.zip"
$partial = Join-Path $out ('stage-' + [Guid]::NewGuid().ToString('N') + '.zip')
if(Test-Path -LiteralPath $target) { throw "Existing package not overwritten: $target" }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach($record in $files) {
    $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $root $record.name),$record.name,[IO.Compression.CompressionLevel]::Optimal)
  }
  $entry = $zip.CreateEntry('release-manifest.json')
  $dest=$entry.Open()
  try {
    $body = [Text.UTF8Encoding]::new($false).GetBytes(($manifest | ConvertTo-Json -Depth 5))
    $dest.Write($body,0,$body.Length)
  } finally {$dest.Dispose()}
} finally {$zip.Dispose()}
$verify = [IO.Compression.ZipFile]::OpenRead($partial)
$sha = [System.Security.Cryptography.SHA256]::Create()
try {
  if($verify.Entries.Count -ne $files.Count + 1 -or $null -eq $verify.GetEntry('release-manifest.json')){
    throw 'ZIP entry count does not match the release manifest'
  }
  foreach($record in $files) {
    $entry = $verify.GetEntry($record.name)
    if($null -eq $entry -or $entry.Length -ne $record.bytes) { throw "Missing or changed ZIP entry: $($record.name)" }
    $stream=$entry.Open()
    try { $actual = ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','') } finally {$stream.Dispose()}
    if($actual -cne $record.sha256) { throw "SHA256 mismatch while reading ZIP entry: $($record.name)" }
  }
} finally { $sha.Dispose();$verify.Dispose() }
Move-Item -LiteralPath $partial -Destination $target
Write-Output "RELEASE_ARCHIVE=$target"
Write-Output "FILES=$($files.Count) SHA256=$((Get-FileHash -LiteralPath $target).Hash)"
