[CmdletBinding()]
param([ValidateSet('800x450','1366x768')][string[]]$Sizes = @('800x450','1366x768'))
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$exe = Join-Path $project '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Godot GUI executable not present.' }
$report = Join-Path $project ('build\qa-ui-' + [Guid]::NewGuid().ToString('N').Substring(0,10))
$null = [IO.Directory]::CreateDirectory($report)
Add-Type -AssemblyName System.Windows.Forms
foreach ($size in $Sizes) {
    $pixels = $size.Split('x')
    $profile = Join-Path $report $size
    $null = [IO.Directory]::CreateDirectory($profile)
    $log = Join-Path $profile 'viewport.log'
    $originalApp = $env:APPDATA
    $originalLocal = $env:LOCALAPPDATA
    # Never show the host. Godot reads back its own viewport, not a screen capture.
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
                  '--script','res://tests/layout.gd','--log-file',('"' + $log + '"'),
                  '--quit-after','900','--','--capture-ui')
        $job = Start-Process -FilePath $exe -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList $argv
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (-not $job.HasExited -and $timer.Elapsed.TotalSeconds -lt 65) {
            [Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 16
        }
        if (-not $job.HasExited) {
            $job.Kill()
            throw "Timed out during isolated layout check. See $log"
        }
        $details = Get-Content -LiteralPath $log -Raw -Encoding UTF8
        $details
        if ($job.ExitCode -ne 0 -or $details -notmatch 'STILLWATER_LAYOUT checks=[0-9]+ errors=0' -or
            $details -match '(?m)^(SCRIPT ERROR|ERROR:|WARNING:|LAYOUT_FAIL)') {
            throw "The layout check reported a failure. See $log"
        }
        $match = [regex]::Match($details, '(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
        if (-not $match.Success) { throw 'The app did not report its isolated QA path.' }
        $imageDir = [IO.Path]::GetFullPath($match.Groups[1].Value)
        if (-not $imageDir.StartsWith($profile + '\',[StringComparison]::OrdinalIgnoreCase) -or
            $imageDir -notmatch '\\qa\\session_[0-9]+_[0-9]+\\?$') { throw 'Unexpected image directory.' }
        foreach ($name in @('home', 'options', 'pause', 'journal', 'ending', 'last-line')) {
            $png = Join-Path $imageDir ($name + '.png')
            $image = [Drawing.Image]::FromFile($png)
            try {
                if ($image.Width -ne [int]$pixels[0] -or $image.Height -ne [int]$pixels[1]) {
                    throw "Image dimensions differ from $size in $name"
                }
            } finally { $image.Dispose() }
        }
    } finally {
        $env:APPDATA = $originalApp
        $env:LOCALAPPDATA = $originalLocal
        $hostSurface.Dispose()
    }
}
Write-Output "VERIFIED_VIEWPORTS=$report"
