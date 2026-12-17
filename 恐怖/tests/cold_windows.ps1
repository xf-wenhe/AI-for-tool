[CmdletBinding()]
param([ValidateSet('dock','clinic','archive','pumps','tower','ferry')][string[]]$Scenes = @('dock','clinic','archive','pumps','tower','ferry'), [switch]$CompareCache,[switch]$TicketShot,[switch]$SweepAB)
if ($SweepAB -and ($CompareCache -or $TicketShot)) { throw 'Choose only one comparison.' }
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$exe = Join-Path $project '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Godot GUI executable not present.' }
$report = Join-Path $project ('build\qa-cold-' + [Guid]::NewGuid().ToString('N').Substring(0,10))
$null = [IO.Directory]::CreateDirectory($report)
Add-Type -AssemblyName System.Windows.Forms
$size = '1280x720'
$reports = @()
# Alternate the first setting across cases. Every run gets a new process and
# directory, but the system and hardware shader caches are never deliberately cleared.
$iteration = 0
foreach ($scene in $Scenes) {
  $order = if ($iteration % 2) { 'economy','default' } else { 'default','economy' }
  $iteration += 1
  if ($CompareCache) { $order = @('fresh','cached') }
  elseif ($SweepAB) { $order = @('fixed','sweep') }
  elseif ($TicketShot) { $order = @('default') }
  foreach ($trial in $order) {
    $setting = if ($CompareCache -or $SweepAB) { 'default' } else { $trial }
    $pixels = $size.Split('x')
    $profile = Join-Path $report ($scene + "-" + $trial)
    $null = [IO.Directory]::CreateDirectory($profile)
    if ($trial -eq 'cached') {
      # The only supported cache source is our own just-finished sibling run.
      $from = Join-Path $report ($scene + '-fresh\StillwaterSignal\shader_cache')
      $to = Join-Path $profile 'StillwaterSignal\shader_cache'
      $null = [IO.Directory]::CreateDirectory($to)
      $proof = @()
      foreach ($item in Get-ChildItem -LiteralPath $from -File -Recurse) {
        $suffix = $item.FullName.Substring($from.Length+1)
        if ($suffix -cnotmatch '^[A-Za-z0-9_]+\\[a-f0-9]{64}\\[a-f0-9]{40}\.cache$' -or
            ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            ($item.Directory.Parent.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            ($item.Directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected shader artifact.' }
        $target = Join-Path $to $suffix
        $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        Copy-Item -LiteralPath $item.FullName -Destination $target
        $hash = (Get-FileHash -LiteralPath $item.FullName).Hash
        if ((Get-FileHash -LiteralPath $target).Hash -cne $hash) { throw 'Shader cache copy mismatch.' }
        $proof += ($hash + ' ' + $suffix)
      }
      if ($proof.Count -eq 0) { throw 'No QA shader cache to compare.' }
      $proof | Set-Content -LiteralPath (Join-Path $profile 'cache-proof.txt') -Encoding utf8
      Write-Output ("CACHE_PROOF=" + $proof.Count)
    }
    $log = Join-Path $profile 'cold.log'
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
                  '--script','res://tests/cold_profile.gd','--log-file',('"' + $log + '"'),
                  '--quit-after','1400','--','--cold-gl',('--scene=' + $scene))
        if ($setting -eq 'economy') { $argv += '--economy' }
        if ($trial -eq 'sweep') { $argv += '--sample-render' }
        if ($TicketShot) { $argv += '--ticket-shot' }
        $job = Start-Process -FilePath $exe -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList $argv
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (-not $job.HasExited -and $timer.Elapsed.TotalSeconds -lt 55) {
            [Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 16
        }
        if (-not $job.HasExited) {
            $job.Kill()
            throw "Timed out during isolated profile. See $log"
        }
        $details = Get-Content -LiteralPath $log -Raw -Encoding UTF8
        if ($job.ExitCode -ne 0 -or $details -notmatch ('STILLWATER_COLD ' + $scene + '/' + $setting + ' errors=0') -or
            $details -match '(?m)^(SCRIPT ERROR|ERROR:|WARNING:|COLD_FAIL)') {
            throw "The profile reported a failure. See $log"
        }
        $match = [regex]::Match($details, '(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
        if (-not $match.Success) { throw 'The app did not report its isolated QA path.' }
        $sampleDir = [IO.Path]::GetFullPath($match.Groups[1].Value)
        if (-not $sampleDir.StartsWith($profile + '\',[StringComparison]::OrdinalIgnoreCase) -or
            $sampleDir -notmatch '\\qa\\session_[0-9]+_[0-9]+\\?$') { throw 'Unexpected profile directory.' }
        $data = Get-Content -LiteralPath (Join-Path $sampleDir 'cold.json') -Raw -Encoding utf8 | ConvertFrom-Json
        if ($data.sample -ne ($trial -eq 'sweep') -or $data.case -ne ($scene + '/' + $setting) -or $data.window_ms -lt 2000 -or
            $data.n -ne $data.frame_us.Count -or $data.draws.Count -ne $data.n + 1 -or
            $data.ticks.Count -ne $data.n + 1 -or $data.n -lt 9 -or
            $sampleDir -notmatch ('\\qa\\session_' + $job.Id + '_[0-9]+\\?$')) {
            throw "Missing frames or mismatched process. See $log"
        }
        $metrics = $data | Select-Object -Property * -ExcludeProperty frame_us,ticks,draws
        $metrics | Add-Member -NotePropertyName trial -NotePropertyValue $trial
        $reports += $metrics
        Write-Output ("{0}: setup={1:N1} first={2:N1} move={3:N1} p50={4:N1} p95={5:N1} max={6:N1} stalls={7}" -f
          $data.case,$data.setup_ms,$data.to_first_ms,$data.launch_to_motion_ms,$data.p50_ms,
          $data.p95_ms,$data.largest_ms,$data.stalls_50ms)
        $reports | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $report 'metrics.json')
    } finally {
        $env:APPDATA = $originalApp
        $env:LOCALAPPDATA = $originalLocal
        $hostSurface.Dispose()
    }
  }
}
Write-Output "VERIFIED_COLD=$report"




