[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$Archive,
  [Parameter(Mandatory=$true)][ValidatePattern('^[A-Fa-f0-9]{64}$')][string]$Sha256,
  [switch]$Campaign
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$build = (Resolve-Path -LiteralPath (Join-Path $root 'build')).Path
$source = (Resolve-Path -LiteralPath $Archive).Path
if ((Split-Path -Parent $source) -ine $build -or (Split-Path -Leaf $source) -cnotmatch '^stillwater-source-[a-zA-Z0-9.-]{3,44}\.zip$') {
  throw 'Choose a generated source ZIP from build.'
}
$hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
if ($hash -cne $Sha256.ToUpperInvariant()) { throw 'Source ZIP hash disagrees with the independent expected hash.' }
$key = [Guid]::NewGuid().ToString('N')
$clone = Join-Path $build ('source-restore-qa-' + $key)
if (Test-Path -LiteralPath $clone) { throw 'Unexpected restore fixture already exists.' }
$null = [IO.Directory]::CreateDirectory($clone)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($source)
try {
  $manifestEntries = @($zip.Entries|Where-Object FullName -CEQ 'source-manifest.json')
  if ($manifestEntries.Count -ne 1 -or $manifestEntries[0].Length -gt 2MB) { throw 'Invalid archived source manifest.' }
  $reader = [IO.StreamReader]::new($manifestEntries[0].Open(),[Text.Encoding]::UTF8)
  try { $manifest = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
  if ($manifest.title -cne 'Stillwater Signal' -or $manifest.private_source_snapshot -ne $true -or
      @($manifest.files).Count + 1 -ne $zip.Entries.Count) { throw 'Bad archived source inventory.' }
  $paths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach($record in $manifest.files) {
    $name = $record.path
    if ($name -cnotmatch '^(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*/)*(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*|\.gdignore)$' -or
        -not $paths.Add($name) -or $record.sha256 -cnotmatch '^[0-9A-F]{64}$') { throw "Invalid source member: $name" }
    $entries = @($zip.Entries|Where-Object FullName -CEQ $name)
    if ($entries.Count -ne 1 -or $entries[0].Length -ne $record.bytes -or $entries[0].Length -gt 100MB) {
      throw "Invalid member lengths: $name"
    }
    $file = Join-Path $clone ($name.Replace('/','\'))
    if (-not $file.StartsWith($clone + '\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Member escaped restore fixture.' }
    $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $file))
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entries[0],$file,$false)
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -cne $record.sha256) { throw "Restored source differs: $name" }
  }
  foreach($required in @('project.godot','Main.tscn','tools/build_windows.ps1','tools/verify_package.ps1',
    'assets/core/tide.gdshader','assets/core/visor.gdshader','assets/world/ferry_wash.gdshader','assets/world/storm.gdshader',
    'assets/world/tide.gdshader','assets/world/weathered.gdshader')) {
    if (-not $paths.Contains($required)) { throw "Incomplete runtime sources: $required" }
  }
  if (Test-Path -LiteralPath (Join-Path $clone '.godot')) { throw 'Restore unexpectedly contains the importer cache.' }
} finally { $zip.Dispose() }

$toolFolder = '.tools\godot-4.5.1'
$null = [IO.Directory]::CreateDirectory((Join-Path $clone $toolFolder))
foreach($exe in @('Godot_v4.5.1-stable_win64_console.exe','Godot_v4.5.1-stable_win64.exe','windows_release_x86_64.exe')) {
  Copy-Item -LiteralPath (Join-Path (Join-Path $root $toolFolder) $exe) -Destination (Join-Path (Join-Path $clone $toolFolder) $exe)
}
$output = @( & (Join-Path $clone 'tools\build_windows.ps1') -Smoke )
if ($output -match '(?m)^(ERROR:|SCRIPT ERROR|Parse Error)') { throw 'Restored project emitted an engine or import error.' }
$once = @($output|Where-Object {$_ -cmatch '^WINDOWS_RELEASE='})
if ($once.Count -ne 1) { throw 'A clean rebuild did not produce an identified Windows release.' }
$release = $once[0].Substring('WINDOWS_RELEASE='.Length)
if (-not $release.StartsWith((Join-Path $clone 'build\releases') + '\',[StringComparison]::OrdinalIgnoreCase)) {
  throw 'Unexpected rebuilt release location.'
}
if ($Campaign) {
  & (Join-Path $clone 'tools\verify_package.ps1') -Package $release -Campaign guide -TimeoutSeconds 240 | Out-Host
}
$record = [ordered]@{
  sourceZipSHA256=$hash; sourceVersion=$manifest.version; restoredMembers=$paths.Count; cleanImport=$true;
  nativeBoot=$true; nativeCampaign=[bool]$Campaign; minimalToolchain='Godot 4.5.1 editor and Windows x64 template'
}
$reports = Join-Path $build 'qa-reports'
$null = [IO.Directory]::CreateDirectory($reports)
$report = Join-Path $reports ('source-restore-' + $manifest.version + '-' + $key.Substring(0,8) + '.json')
[IO.File]::WriteAllText($report,($record|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
Write-Output "SOURCE_RESTORE_OK report=$report"
Write-Output "SOURCE_RESTORE_FIXTURE=$clone"
