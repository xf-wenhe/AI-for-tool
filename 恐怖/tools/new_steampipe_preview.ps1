[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[1-9][0-9]{0,9}$')][string]$AppId,
  [Parameter(Mandatory=$true)][ValidatePattern('^[1-9][0-9]{0,9}$')][string]$WindowsDepotId,
  [Parameter(Mandatory=$true)][string]$Package
)
$ErrorActionPreference = 'Stop'
if ($AppId -eq $WindowsDepotId) { throw 'App and depot IDs must be distinct.' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$release = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Package).Path)
$allowed = [IO.Path]::GetFullPath((Join-Path $root 'build\releases')) + [IO.Path]::DirectorySeparatorChar
if (-not $release.StartsWith($allowed,[StringComparison]::OrdinalIgnoreCase)) {
  throw 'Choose a Windows release from this project''s build\releases directory.'
}
# Place the script and preview-only logs outside the installation content.
# Verify the exact bytes before generating the depot mapping.
$m = Get-Content -LiteralPath (Join-Path $release 'build-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($m.architecture -cne 'Windows x86_64') { throw 'Unexpected package architecture.' }
foreach($name in @('StillwaterSignal.exe', 'StillwaterSignal.pck')) {
  $actual = Get-FileHash -LiteralPath (Join-Path $release $name) -Algorithm SHA256
  $record = @($m.files | Where-Object { $_.name -ceq $name })
  if ($record.Count -ne 1 -or $actual.Hash -cne $record[0].sha256) { throw "Missing or changed file: $name" }
}
$licenseDir = Join-Path $release 'licenses'
if (-not (Test-Path -LiteralPath $licenseDir -PathType Container)) { throw 'Missing licenses directory.' }
$notices = @(Get-ChildItem -LiteralPath $licenseDir -File)
if (-not $notices.Count) { throw 'Missing third-party license notices.' }
foreach($l in $notices) {
  if ($l.Name -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*\.(txt|md)$') {
    throw "Unexpected notice filename: $($l.Name)"
  }
}
# Forward slashes avoid quoting an escape sequence in Valve KeyValues parsing.
$source = $release.Replace('\','/')
$preview = Join-Path $root ('build\steampipe-preview-' + [Guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($preview)
$output = (Join-Path $preview 'preview-logs').Replace('\','/')
$doc = @'
"AppBuild"
{
    "AppID" "{0}"
    "Desc" "Stillwater Signal Windows package mapping PREVIEW"
    "Preview" "1"
    "ContentRoot" "{1}"
    "BuildOutput" "{2}"
    "Depots"
    {
        "{3}"
        {
            "FileMapping" {{ "LocalPath" "StillwaterSignal.exe" "DepotPath" "." }}
            "FileMapping" {{ "LocalPath" "StillwaterSignal.pck" "DepotPath" "." }}
            "FileMapping" {{ "LocalPath" "build-manifest.json" "DepotPath" "." }}
{4}
        }
    }
}
'@
$fields = @($notices | ForEach-Object {
    '            "FileMapping" { "LocalPath" "licenses/' + $_.Name + '" "DepotPath" "licenses" }'
})
if (Test-Path -LiteralPath (Join-Path $release 'README.md') -PathType Leaf) {
  $fields += '            "FileMapping" { "LocalPath" "README.md" "DepotPath" "." }'
}
# Escape only the structural braces before supplying numbered placeholders.
$doc = $doc -replace '(?m)^(\s*)\{(\r?)$','$1{{$2' -replace '(?m)^(\s*)\}(\r?)$','$1}}$2'
$vdf = Join-Path $preview 'app_build_preview.vdf'
[IO.File]::WriteAllText($vdf,($doc -f $AppId,$source,$output,$WindowsDepotId,($fields -join [Environment]::NewLine)),[Text.UTF8Encoding]::new($false))
Write-Output "STEAMPIPE_PREVIEW_SCRIPT=$vdf"
Write-Output 'Created only a local preview manifest. No Steam command, login, upload or branch change was run.'
