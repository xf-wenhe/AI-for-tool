# Source-only, private Godot/WinForms viewport; verify three like-for-like native scenes.
# This records engine counters only. It never accesses the desktop, holds focus or plays sound.
[CmdletBinding()]
param(
    [ValidateSet('800x450','1280x720','1920x1080')]
    [string[]]$Size = @('800x450','1280x720','1920x1080')
)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$exe = Join-Path $project '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe'
if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {throw 'Missing project editor'}
if ($Size.Count -ne @($Size | Select-Object -Unique).Count) {throw 'Duplicate size'}
$report = Join-Path $project ('build\qa-ghost-perf-' + [Guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($report)
Write-Output "GHOST_PROFILE_DIR=$report"
Add-Type -AssemblyName System.Windows.Forms
$check = @('tests/ghost_station_performance.gd','scripts/game.gd','scripts/player.gd','scripts/world.gd','scripts/ghost_station_flow.gd','scripts/ghost_station_sound.gd','assets/world/ghost_station.gd','assets/world/ghost_station_optics.gd','assets/world/ghost_station_piers.gd','assets/world/ghost_station_frame.gd','assets/world/ghost_station_sheds.gd')
$check = @($check | ForEach-Object {Join-Path $project $_})
$original = @(Get-FileHash -Algorithm SHA256 -LiteralPath $check)
$original | Select-Object Path,Hash | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $report 'input.json') -Encoding UTF8
$cameraReference = $null
$deadline = [Diagnostics.Stopwatch]::StartNew()
foreach ($dim in $Size) {
    if ($deadline.Elapsed.TotalSeconds -gt 85) {throw "Profile deadline: $report"}
    $pixels = $dim.Split('x')
    $profile = Join-Path $report $dim
    $null = [IO.Directory]::CreateDirectory($profile)
    $log = Join-Path $profile 'profile.log'
    $roaming = $env:APPDATA
    $local = $env:LOCALAPPDATA
    $priorHost = $env:STILLWATER_GHOST_TEST_HOST
    $surface = [System.Windows.Forms.Form]::new()
    try {
        $surface.ShowInTaskbar = $false
        $surface.StartPosition = 'Manual'
        $surface.Location = [Drawing.Point]::new(23040, 23040)
        $surface.ClientSize = [Drawing.Size]::new([int]$pixels[0],[int]$pixels[1])
        $windowId = $surface.Handle.ToInt64().ToString()
        $env:STILLWATER_GHOST_TEST_HOST = $windowId
        $env:APPDATA = $profile
        $env:LOCALAPPDATA = $profile
        $argv = @('--wid',$windowId,'--single-window','--windowed','--resolution',$dim,
                  '--position','23040,23040','--audio-driver','Dummy','--disable-vsync',
                  '--script','res://tests/ghost_station_performance.gd','--log-file',('"' + $log + '"'),
                  '--quit-after','2200','--','--profile-ghost')
        $job = Start-Process -FilePath $exe -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList $argv
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (!$job.HasExited -and $timer.Elapsed.TotalSeconds -lt 43 -and $deadline.Elapsed.TotalSeconds -lt 90) {
            [Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 16
        }
        if (!$job.HasExited) {
            $job.Kill()
            throw "Timed out: $log"
        }
        $details = Get-Content -LiteralPath $log -Raw -Encoding UTF8
        $details
        if ($job.ExitCode -ne 0 -or $details -notmatch '(?m)^GHOST_PERF_OK cases=7 captured=420 ' -or
            $details -match '(?m)^(SCRIPT ERROR|ERROR:|WARNING:|GHOST_PERF_FAIL|GHOST_PERF_REFUSED)') {
            throw "Profile failed. See $log"
        }
        $match = [regex]::Match($details, '(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
        if (!$match.Success) { throw 'Missing isolated QA path' }
        $samples = [IO.Path]::GetFullPath($match.Groups[1].Value)
        $folder = Join-Path $profile 'StillwaterSignal\qa'
        if (!$samples.StartsWith($folder + '\',[StringComparison]::OrdinalIgnoreCase) -or
            $samples -notmatch ('\\qa\\session_' + $job.Id + '_[0-9]+\\?$')) {throw 'Unexpected session'}
        $data = Get-Content -LiteralPath (Join-Path $samples 'ghost_frames.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        $exact = '(' + $pixels[0] + ', ' + $pixels[1] + ')'
        if ($data.views.Count -ne 7 -or $data.samples -ne 60 -or $data.warm -ne 20 -or
            $data.window -ne $exact -or $data.low -ne ($dim -eq '800x450')) {throw 'Invalid geometry or sample count'}
        $poses = @(foreach ($row in $data.views) {
            foreach ($key in @('frame_ms','render_cpu_ms','setup_cpu_ms','render_gpu_ms','visible','visible_prim','shadow','total','total_prim')) {
                if ($row.raw.$key.Count -ne $data.samples) {throw "Incomplete counters: $key"}
            }
            $row.id + ',' + $row.eye + ',' + $row.target
        })
        if ($null -eq $cameraReference) {$cameraReference = $poses}
        if (($cameraReference -join '|') -cne ($poses -join '|')) {throw 'Poses changed between resolutions'}
    } finally {
        $env:STILLWATER_GHOST_TEST_HOST = $priorHost
        $env:APPDATA = $roaming
        $env:LOCALAPPDATA = $local
        $surface.Dispose()
    }
}
$now = @(Get-FileHash -Algorithm SHA256 -LiteralPath $check)
if (($now.Hash -join '|') -cne ($original.Hash -join '|')) {throw 'Source changed during profile'}
Write-Output "VERIFIED_GHOST_PERF=$report"
