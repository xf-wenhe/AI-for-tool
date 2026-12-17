# Source-only, private Godot/WinForms viewport; verify two fixed views, one reference + three treatments.
# This records engine counters only. It never accesses the desktop, holds focus or plays sound.
[CmdletBinding()]
param(
    [ValidateSet('1280x720','1920x1080')]
    [string[]]$Size = @('1280x720','1920x1080')
)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$exe = Join-Path $project '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe'
if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {throw 'Missing project editor'}
if ($Size.Count -ne @($Size | Select-Object -Unique).Count) {throw 'Duplicate size'}
$report = Join-Path $project ('build\qa-ghost-perf-ab-' + [Guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($report)
Write-Output "GHOST_PROFILE_DIR=$report"
Add-Type -AssemblyName System.Windows.Forms
$check = @('tests/ghost_station_performance_ab.gd','tests/ghost_station_performance.gd','scripts/game.gd','scripts/player.gd','scripts/world.gd','scripts/ghost_station_flow.gd','scripts/ghost_station_sound.gd','assets/world/ghost_station.gd','assets/world/ghost_station_optics.gd','assets/world/ghost_station_piers.gd','assets/world/ghost_station_frame.gd','assets/world/ghost_station_sheds.gd')
$check = @($check | ForEach-Object {Join-Path $project $_})
$original = @(Get-FileHash -Algorithm SHA256 -LiteralPath $check)
$original | Select-Object Path,Hash | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $report 'input.json') -Encoding UTF8
$cameraReference = $null
$deadline = [Diagnostics.Stopwatch]::StartNew()
foreach ($dim in $Size) {
    if ($deadline.Elapsed.TotalSeconds -gt 50) {throw "Profile deadline: $report"}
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
                  '--script','res://tests/ghost_station_performance_ab.gd','--log-file',('"' + $log + '"'),
                  '--quit-after','2200','--','--profile-ghost')
        $job = Start-Process -FilePath $exe -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList $argv
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (!$job.HasExited -and $timer.Elapsed.TotalSeconds -lt 43 -and $deadline.Elapsed.TotalSeconds -lt 60) {
            [Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 16
        }
        if (!$job.HasExited) {
            $job.Kill()
            throw "Timed out: $log"
        }
        $details = Get-Content -LiteralPath $log -Raw -Encoding UTF8
        ($details -split '\r?\n' | Where-Object {$_ -match '^(GHOST_AB_|GHOST_PERF_FAIL|ERROR|WARNING|SCRIPT ERROR|STILLWATER_QA_DIR=)'})
        $expected = if ($dim -eq '1280x720') { 'groups=2 blocks=4 shots=2 measured=240' } else { 'groups=6 blocks=12 shots=6 measured=720' }
        if ($job.ExitCode -ne 0 -or $details -notmatch ('(?m)^GHOST_AB_OK '+$expected+' ') -or
            $details -match '(?m)^(SCRIPT ERROR|ERROR:|WARNING:|GHOST_PERF_FAIL|GHOST_AB_REFUSED)') {
            throw "A/B profile failed. See $log"
        }
        $match = [regex]::Match($details, '(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
        if (!$match.Success) { throw 'Missing isolated QA path' }
        $samples = [IO.Path]::GetFullPath($match.Groups[1].Value)
        $folder = Join-Path $profile 'StillwaterSignal\qa'
        if (!$samples.StartsWith($folder + '\',[StringComparison]::OrdinalIgnoreCase) -or
            $samples -notmatch ('\\qa\\session_' + $job.Id + '_[0-9]+\\?$')) {throw 'Unexpected session'}
        $data = Get-Content -LiteralPath (Join-Path $samples 'ghost_ab.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        $exact = '(' + $pixels[0] + ', ' + $pixels[1] + ')'
        if ($data.samples -ne 60 -or $data.warm -ne 20 -or $data.window -ne $exact) {throw 'Invalid data'}
        $poses = @()
        foreach ($scene in @('missing','relay')) {
            $modes = if ($dim -eq '1280x720') {@('default')} else {@('default','performance','scale85')}
            foreach ($mode in $modes) {
                $tag = $scene + '-' + $mode
                $shot = $data.screens.$tag
                if ($shot.file -ne ($tag+'.png') -or $shot.lit -lt 160 -or $shot.bright -lt 2) {throw "Bad screenshot: $tag"}
                if ((Get-FileHash -LiteralPath (Join-Path (Join-Path $profile 'viewport') $shot.file)).Hash -ne $shot.sha) {throw "Screenshot hash differs: $tag"}
                $rows = @($data.blocks | Where-Object {$_.id -eq $tag})
                if ($rows.Count -ne 2 -or $rows[0].pass -ne 0 -or $rows[1].pass -ne 1) {throw "Incomplete counterbalance: $tag"}
                foreach ($row in $rows) {
                    if ($row.economy -ne ($mode -eq 'performance') -or $row.shadow -eq $row.economy) {throw "Setting mismatch: $tag"}
                    foreach ($key in @('frame_ms','render_cpu_ms','setup_cpu_ms','render_gpu_ms','visible','visible_prim','shadow','total','total_prim')) {
                        if ($row.raw.$key.Count -ne $data.samples) {throw "Incomplete counters: $key"}
                    }
                    if ($row.eye -ne $rows[0].eye -or $row.target -ne $rows[0].target) {throw "Pose drift $tag"}
                }
                if ($mode -eq 'default') { $poses += ($scene+','+$rows[0].eye+','+$rows[0].target) }
                elseif (($scene+','+$rows[0].eye+','+$rows[0].target) -ne $poses[-1]) {throw "Arm drift: $tag"}
            }
        }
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
Write-Output "VERIFIED_GHOST_AB=$report"

