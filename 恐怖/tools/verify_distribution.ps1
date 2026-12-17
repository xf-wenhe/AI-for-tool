[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$Archive,
  [Parameter(Mandatory=$true)][ValidatePattern('^[A-Fa-f0-9]{64}$')][string]$Sha256
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$distribution = [IO.Path]::GetFullPath((Join-Path $root 'build\distribution')).TrimEnd('\') + '\'
$zipPath = (Resolve-Path -LiteralPath $Archive).Path
if (-not $zipPath.StartsWith($distribution,[StringComparison]::OrdinalIgnoreCase) -or
    (Split-Path -Leaf $zipPath) -cnotmatch '^StillwaterSignal-Windows-x64-\d{8}-\d{6}-[0-9a-f]{5}\.zip$') {
  throw 'Choose a generated Windows ZIP under build\distribution.'
}
$sha256 = $Sha256.ToUpperInvariant()
$archiveHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
if ($archiveHash -cne $sha256) { throw 'The verified distribution fingerprint does not match.' }

$known = @('StillwaterSignal.exe','StillwaterSignal.pck','README.md','build-manifest.json',
  'licenses/Godot-COPYRIGHT.txt','licenses/Godot-LICENSE.txt','licenses/Noto-CJK-NOTICE.txt','licenses/Noto-CJK-OFL.txt')
$temp = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName.TrimEnd('\')
$key = [Guid]::NewGuid().ToString('N')
$runName = 'Stillwater distribution QA ' + $key
$run = Join-Path $temp $runName
if (Test-Path -LiteralPath $run) { throw 'Unexpected pre-existing run folder.' }
$null = [IO.Directory]::CreateDirectory($run)
# Deliberate non-ASCII + spaces in all process-facing paths. No dependency on
# PowerShell 5 choosing a UTF-8 source encoding when reading this script.
$prefix = -join @([char]0x6F6E,[char]0x6C50)
$install = Join-Path $run ($prefix + ' Install [Offline]')
$working = Join-Path $run ($prefix + ' Separate Start')
$profile = Join-Path $run ($prefix + ' Profile')
$log = Join-Path $run ($prefix + ' Native log.txt')
$oldRoaming = $env:APPDATA
$oldLocal = $env:LOCALAPPDATA
$report = $null
try {
  foreach($dir in @($install,$working,$profile,(Join-Path $install 'licenses'))) {
    $null = [IO.Directory]::CreateDirectory($dir)
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    if ($zip.Entries.Count -ne $known.Count) { throw 'Unexpected archive inventory.' }
    foreach($name in $known) {
      $entries = @($zip.Entries|Where-Object FullName -CEQ $name)
      if ($entries.Count -ne 1 -or $entries[0].Length -lt 1 -or $entries[0].Length -gt 160MB) {
        throw "Missing, duplicate or unexpected ZIP member: $name"
      }
      # Extract only these constant output paths, never a supplied path.
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entries[0],(Join-Path $install ($name.Replace('/','\'))),$false)
    }
  } finally { $zip.Dispose() }
  $manifest = Get-Content -LiteralPath (Join-Path $install 'build-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($manifest.architecture -cne 'Windows x86_64' -or @($manifest.files).Count -ne 2 -or
      (Split-Path -Leaf $zipPath) -cne ('StillwaterSignal-Windows-x64-' + $manifest.build + '.zip')) {
    throw 'Wrong identity or manifest in extracted distribution.'
  }
  function Confirm-Extracted {
    foreach ($name in @('StillwaterSignal.exe','StillwaterSignal.pck')) {
      $file = Join-Path $install $name
      $records = @($manifest.files | Where-Object name -CEQ $name)
      if ($records.Count -ne 1 -or (Get-Item -LiteralPath $file).Length -ne $records[0].bytes -or
          (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -cne $records[0].sha256) {
        throw "Extracted release fingerprint mismatch for $name."
      }
    }
  }
  Confirm-Extracted
  $exe = Join-Path $install 'StillwaterSignal.exe'
  $metadata = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
  if ($metadata.ProductName -cne 'Stillwater Signal' -or
      $metadata.ProductVersion -cnotmatch '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' -or
      $metadata.FileDescription -cnotmatch '^.{4} . Stillwater Signal$') {
    throw 'Release executable product properties missing.'
  }
  $env:APPDATA = $profile
  $env:LOCALAPPDATA = $profile
  $argsForGame = @('--headless','--audio-driver','Dummy','--log-file',('"' + $log + '"'),
    '--','--check-install','--walk-practice')
  $process = Start-Process -FilePath $exe -WorkingDirectory $working -ArgumentList $argsForGame -WindowStyle Hidden -PassThru
  if (-not $process.WaitForExit(120000)) {
    Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
    $process.WaitForExit()
    throw 'Extracted EXE did not complete its isolated install checks.'
  }
  if ($process.ExitCode -ne 0) { throw "Extracted EXE exited with code $($process.ExitCode)." }
  $trace = Get-Content -LiteralPath $log -Raw -Encoding UTF8
  $practice = [regex]::Match($trace,'(?m)^STILLWATER_WALK_OK metres=([0-9.]+) ticks=([0-9]+)\r?$')
  $data = [regex]::Match($trace,'(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
  if ($trace -cnotmatch '(?m)^STILLWATER_INSTALL_OK\r?$' -or
      $trace -match '(?m)^(SCRIPT ERROR|ERROR:|Parse Error|WARNING: ObjectDB instances leaked)' -or
      -not $practice.Success -or -not $data.Success) {
    throw 'Install, practice or isolated saves were not confirmed.'
  }
  $session = Get-Item -LiteralPath $data.Groups[1].Value
  if (-not $session.PSIsContainer -or $session.Name -cnotmatch ('^session_' + $process.Id + '_[0-9]+$') -or
      $session.Parent.FullName -ine (Join-Path $profile 'StillwaterSignal\qa')) {
    throw 'Game QA files were not confined to the redirected profile.'
  }
  if (@(Get-ChildItem -LiteralPath $working -Force).Count -ne 0) { throw 'Game wrote into its starting directory.' }
  Confirm-Extracted
  if ((Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash -cne $archiveHash) {
    throw 'Distribution archive changed during checking.'
  }
  $report = [ordered]@{
    build=$manifest.build; windowsArchiveSHA256=$archiveHash; windowsSource='ZIP, UTF-16 local path';
    appVersion=$metadata.ProductVersion; unpackedMembers=$known.Count; isolatedProfile=$true; separateWorkingDirectory=$true;
    practiceMetres=$practice.Groups[1].Value; practiceTicks=[int]$practice.Groups[2].Value; testedUtc=[DateTime]::UtcNow.ToString('o')
  }
} finally {
  $env:APPDATA = $oldRoaming
  $env:LOCALAPPDATA = $oldLocal
  if ($report) {
    # Only delete this exact new, verified temporary tree; leave failures intact.
    $current = Get-Item -LiteralPath $run
    if ($current.Parent.FullName.TrimEnd('\') -ieq $temp -and $current.Name -ceq $runName -and
        -not ($current.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
        -not (Get-ChildItem -LiteralPath $current.FullName -Force -Recurse |
           Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1)) {
      Remove-Item -LiteralPath $current.FullName -Force -Recurse
    }
  } else { Write-Warning "Isolated distribution diagnostics retained in $run." }
}
$reportDir = Join-Path $root 'build\qa-reports'
$null = [IO.Directory]::CreateDirectory($reportDir)
$reportPath = Join-Path $reportDir ('portable-dist-' + $report.build + '-' + $key.Substring(0,8) + '.json')
[IO.File]::WriteAllText($reportPath,($report|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
Write-Output "PORTABLE_DISTRIBUTION_OK report=$reportPath"
