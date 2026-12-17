[CmdletBinding()]
param([switch]$SkipImport, [switch]$Smoke)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$tool = Join-Path $root '.tools\godot-4.5.1'
$editor = Join-Path $tool 'Godot_v4.5.1-stable_win64_console.exe'
$template = Join-Path $tool 'windows_release_x86_64.exe'
foreach ($file in @($editor, $template, (Join-Path $root 'project.godot'), (Join-Path $root 'export_presets.cfg'))) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing required local file: $file" }
}
if (-not $SkipImport) {
  & $editor --headless --path $root --editor --import
  if ($LASTEXITCODE -ne 0) { throw "Godot import failed: $LASTEXITCODE" }
}
$tag = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,5)
$out = Join-Path $root "build\releases\stillwater-$tag"
[void][IO.Directory]::CreateDirectory($out)
$exe = Join-Path $out 'StillwaterSignal.exe'
& $editor --headless --path $root --export-release 'Windows Desktop' $exe
if ($LASTEXITCODE -ne 0) { throw "Windows export failed: $LASTEXITCODE" }
$pack = Join-Path $out 'StillwaterSignal.pck'
foreach ($file in @($exe,$pack)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -le 0) { throw "Missing export output: $file" }
}
$licenses = Join-Path $root 'licenses'
if (Test-Path -LiteralPath $licenses -PathType Container) {
  Copy-Item -LiteralPath $licenses -Destination (Join-Path $out 'licenses') -Recurse
}
$readme = Join-Path $root 'README.md'
if (Test-Path -LiteralPath $readme -PathType Leaf) { Copy-Item -LiteralPath $readme -Destination $out }
$files = foreach ($file in @($exe,$pack)) {
  $result = Get-FileHash -LiteralPath $file -Algorithm SHA256
  [pscustomobject]@{ name=[IO.Path]::GetFileName($file); bytes=(Get-Item -LiteralPath $file).Length; sha256=$result.Hash }
}
$results = [pscustomobject]@{ build=$tag; engine='Godot 4.5.1 stable'; architecture='Windows x86_64'; files=@($files) }
[IO.File]::WriteAllText((Join-Path $out 'build-manifest.json'),($results | ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
if ($Smoke) {
  $isolated = Join-Path ([IO.Path]::GetTempPath()) ('stillwater-export-smoke-' + [Guid]::NewGuid().ToString('N'))
  [void][IO.Directory]::CreateDirectory($isolated)
  $oldData = $env:APPDATA; $oldLocal = $env:LOCALAPPDATA
  try {
    $env:APPDATA = $isolated
    $env:LOCALAPPDATA = $isolated
    $log = Join-Path $isolated 'install-check.log'
    $arguments = @('--headless','--log-file',('"' + $log + '"'),'--','--check-install')
    $process = Start-Process -FilePath $exe -WorkingDirectory $out -ArgumentList $arguments -WindowStyle Hidden -PassThru
    if (-not $process.WaitForExit(90000)) {
      $process.Kill()
      throw "The isolated exported-program check timed out. See $log"
    }
    if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $log) -or -not (Select-String -LiteralPath $log -SimpleMatch 'STILLWATER_INSTALL_OK' -Quiet)) {
      throw "The exported install check did not pass. See $log"
    }
    Write-Output "INSTALL_CHECK_LOG=$log"
  } finally {
    $env:APPDATA = $oldData; $env:LOCALAPPDATA = $oldLocal
  }
}
Write-Output "WINDOWS_RELEASE=$out"
