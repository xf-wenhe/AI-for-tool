[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$exe = Join-Path $project '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Godot GUI executable not present.' }
$report = Join-Path $project ('build\qa-perf-' + [Guid]::NewGuid().ToString('N').Substring(0,10))
$null = [IO.Directory]::CreateDirectory($report)
Add-Type -AssemblyName System.Windows.Forms
foreach ($size in @('1280x720')) {
    $pixels = $size.Split('x')
    $profile = Join-Path $report $size
    $null = [IO.Directory]::CreateDirectory($profile)
    $log = Join-Path $profile 'profile.log'
    $originalApp = $env:APPDATA
    $originalLocal = $env:LOCALAPPDATA
    # Never show the host. Game only, no desktop capture or changes to machine settings.
    $hostSurface = [System.Windows.Forms.Form]::new()
    try {
        $hostSurface.ShowInTaskbar = $false
        $hostSurface.StartPosition = 'Manual'
        $hostSurface.Location = [Drawing.Point]::new(23040, 23040)
        $hostSurface.ClientSize = [Drawing.Size]::new([int]$pixels[0], [int]$pixels[1])
        $windowId = $hostSurface.Handle.ToInt64().ToString()
        $env:APPDATA = $profile
        $env:LOCALAPPDATA = $profile
        $argv = @('--wid',$windowId,'--single-window','--windowed','--resolution',$size,
                  '--position','23040,23040','--audio-driver','Dummy','--disable-vsync',
                  '--script','res://tests/frame_profile.gd','--log-file',('"' + $log + '"'),
                  '--quit-after','2300','--','--profile-gl')
        $job = Start-Process -FilePath $exe -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList $argv
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (-not $job.HasExited -and $timer.Elapsed.TotalSeconds -lt 175) {
            [Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 16
        }
        if (-not $job.HasExited) {
            $job.Kill()
            throw "Timed out during isolated profile. See $log"
        }
        $details = Get-Content -LiteralPath $log -Raw -Encoding UTF8
        $details
        if ($job.ExitCode -ne 0 -or $details -notmatch 'STILLWATER_PROFILE cases=10 errors=0' -or
            $details -match '(?m)^(SCRIPT ERROR|ERROR:|WARNING:|PROFILE_FAIL)') {
            throw "The profile reported a failure. See $log"
        }
        $match = [regex]::Match($details, '(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
        if (-not $match.Success) { throw 'The app did not report its isolated QA path.' }
        $sampleDir = [IO.Path]::GetFullPath($match.Groups[1].Value)
        if (-not $sampleDir.StartsWith($profile + '\',[StringComparison]::OrdinalIgnoreCase) -or
            $sampleDir -notmatch '\\qa\\session_[0-9]+_[0-9]+\\?$') { throw 'Unexpected profile directory.' }
        $data = Get-Content -LiteralPath (Join-Path $sampleDir 'profile.json') -Raw -Encoding utf8 | ConvertFrom-Json
        if ($data.cases.Count -ne 10 -or $data.samples -lt 100) { throw 'Invalid profile sample count.' }
        foreach ($row in $data.cases) {
            if ($row.warm_us.Count -ne $data.warm -or $row.setup_us -lt 1 -or
                $row.frame_us.Count -ne $data.samples -or $row.draws.Count -ne $data.samples -or
                $row.primitives.Count -ne $data.samples) { throw 'Incomplete frame counters.' }
        }
    } finally {
        $env:APPDATA = $originalApp
        $env:LOCALAPPDATA = $originalLocal
        $hostSurface.Dispose()
    }
}
Write-Output "VERIFIED_PERF=$report"


