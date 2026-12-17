[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Package,[switch]$DryRun)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$release = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Package).Path)
$allowed = [IO.Path]::GetFullPath((Join-Path $root 'build\releases')) + [IO.Path]::DirectorySeparatorChar
if (-not $release.StartsWith($allowed,[StringComparison]::OrdinalIgnoreCase)) {
  throw 'Choose a package under the project build\releases directory.'
}
$manifest = Get-Content -LiteralPath (Join-Path $release 'build-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.architecture -cne 'Windows x86_64' -or $manifest.build -notmatch '^[0-9]{8}-[0-9]{6}-[0-9a-f]{5}$') {
  throw 'The Windows release metadata is invalid.'
}
$known = @('StillwaterSignal.exe','StillwaterSignal.pck')
$names = @($known + 'README.md' + 'build-manifest.json')
$notices = @(Get-ChildItem -LiteralPath (Join-Path $release 'licenses') -File -ErrorAction Stop)
if ($notices.Count -lt 2) { throw 'Release is missing license notices.' }
foreach ($notice in $notices) {
  if ($notice.Name -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*\.(txt|md)$') { throw "Unexpected notice name: $($notice.Name)" }
  $names += 'licenses/' + $notice.Name
}
$records = foreach ($name in $names) {
  $file = Join-Path $release $name
  $entry = Get-Item -LiteralPath $file
  if ($entry.PSIsContainer -or $entry.Length -lt 1 -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw "Invalid release member: $name"
  }
  $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
  if ($name -in $known) {
    $expected = @($manifest.files | Where-Object { $_.name -ceq $name })
    if ($expected.Count -ne 1 -or $hash -cne $expected[0].sha256 -or $entry.Length -ne $expected[0].bytes) { throw "Manifest mismatch: $name" }
  }
  [pscustomobject]@{name=$name;path=$file;bytes=$entry.Length;sha256=$hash}
}
if ($DryRun) {
  $records | Select-Object name,bytes,sha256
  return
}
$out = Join-Path $root 'build\distribution'
$null = [IO.Directory]::CreateDirectory($out)
$target = Join-Path $out "StillwaterSignal-Windows-x64-$($manifest.build).zip"
if (Test-Path -LiteralPath $target) { throw 'Refusing to overwrite an existing distribution archive.' }
$partial = Join-Path $out ('staging-' + [Guid]::NewGuid().ToString('N') + '.zip')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [IO.Compression.ZipFile]::Open($partial,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($record in $records) {
    $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$record.path,$record.name,[IO.Compression.CompressionLevel]::Optimal)
  }
} finally { $z.Dispose() }
$verify = [IO.Compression.ZipFile]::OpenRead($partial)
$sha = [System.Security.Cryptography.SHA256]::Create()
try {
  if ($verify.Entries.Count -ne $records.Count) { throw 'Archive has unexpected entries.' }
  foreach ($record in $records) {
    $entry = $verify.GetEntry($record.name)
    if ($null -eq $entry -or $entry.Length -ne $record.bytes) { throw "ZIP length mismatch: $($record.name)" }
    $input = $entry.Open()
    try { $actual = ([BitConverter]::ToString($sha.ComputeHash($input))).Replace('-','') } finally { $input.Dispose() }
    if ($actual -cne $record.sha256) { throw "ZIP hash mismatch: $($record.name)" }
  }
} finally { $verify.Dispose();$sha.Dispose() }
Move-Item -LiteralPath $partial -Destination $target
Write-Output "VERIFIED_WINDOWS_ARCHIVE=$target"
Write-Output "SHA256=$((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash)"
