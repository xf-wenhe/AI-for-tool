[CmdletBinding()]
param([ValidateSet("route","pilot","take")][string]$Phase="route")
$ErrorActionPreference="Stop"
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$exe=Join-Path $root ".tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe"
if(-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw "Local Godot 4.5.1 missing." }
$out=Join-Path $root ("build\trailer-"+$Phase+"-"+[DateTime]::UtcNow.ToString("yyyyMMddTHHmmssZ")+"-"+[Guid]::NewGuid().ToString("N").Substring(0,7))
if($Phase -ne "route" -and [IO.DriveInfo]::new([IO.Path]::GetPathRoot($root)).AvailableFreeSpace -lt 5GB){throw "Requires 5 GiB scratch headroom."}
$null=[IO.Directory]::CreateDirectory($out)
$log=Join-Path $out 'capture.log'
$old=@($env:APPDATA,$env:LOCALAPPDATA,$env:STILLWATER_TRAILER_ROOT,$env:STILLWATER_TRAILER_PHASE)
$surface=$null
try {
  $args2=@()
  if($Phase -eq "route"){
    $args2=@("--headless")
  } else {
    Add-Type -AssemblyName System.Windows.Forms
    $surface=[System.Windows.Forms.Form]::new()
    $surface.ShowInTaskbar=$false
    $surface.StartPosition="Manual"
    $surface.Location=[Drawing.Point]::new(23040,23040)
    $surface.ClientSize=[Drawing.Size]::new(1920,1080)
    $args2=@("--wid",$surface.Handle.ToInt64().ToString(),"--single-window","--windowed","--resolution","1920x1080",
      "--position","23040,23040","--rendering-method","gl_compatibility")
  }
  $env:APPDATA=$out; $env:LOCALAPPDATA=$out; $env:STILLWATER_TRAILER_ROOT=$out; $env:STILLWATER_TRAILER_PHASE=$Phase
  $args2+=@("--audio-driver","Dummy","--fixed-fps","60","--disable-render-loop","--script","res://tests/trailer_capture.gd",
    "--log-file",('"'+$log+'"'))
  Write-Output "TRAILER_ROOT=$out"
  $child=Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru -ArgumentList $args2
  $timer=[Diagnostics.Stopwatch]::StartNew()
  $cap=@{route=120;pilot=75;take=390}[$Phase]
  while(-not $child.HasExited -and $timer.Elapsed.TotalSeconds -lt $cap) {
    if($surface){[Windows.Forms.Application]::DoEvents()}
    Start-Sleep -Milliseconds 15
  }
  if(-not $child.HasExited) {
    $child.Kill()
    throw "Scoped trailer process timed out."
  }
  $body=Get-Content -LiteralPath $log -Encoding UTF8 -Raw
  $marker="STILLWATER_WALK_OK route=guide difficulty=story"
  if($child.ExitCode -ne 0 -or $body -notmatch $marker -or $body -match "(?m)^(SCRIPT ERROR|ERROR:|WARNING:|STILLWATER_WALK_FAIL)") {
    Get-Content -LiteralPath $log -Encoding UTF8 -Tail 15
    throw "Rejected run: $log"
  }
  $file=Join-Path $out 'trace.json'
  $result=Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json
  $count=$result.observations.Count
  $actual=@(Get-ChildItem -LiteralPath (Join-Path $out "frames") -File -Filter "*.png").Count
  if($Phase -ne $result.phase -or $count -lt 30 -or ($Phase -ne "route" -and $actual -ne $count) -or ($Phase -eq "route" -and $actual)){throw "Frame count mismatch."}
  $summary=[ordered]@{phase=$Phase;count=$count;png=$actual;bytes=$result.bytes;drawMs=$result.draw_ms;
    elapsedMs=$timer.ElapsedMilliseconds;traceHash=(Get-FileHash $file).Hash;
    gameDriver=(Get-FileHash (Join-Path $root "scripts\walk_campaign.gd")).Hash;
    camera=(Get-FileHash (Join-Path $PSScriptRoot "trailer_capture.gd")).Hash;
    proof=(Get-FileHash $log).Hash; marker=$marker}
  [IO.File]::WriteAllText((Join-Path $out "capture.json"),($summary|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  $summary|ConvertTo-Json
} finally {
  $env:APPDATA=$old[0]; $env:LOCALAPPDATA=$old[1]; $env:STILLWATER_TRAILER_ROOT=$old[2]; $env:STILLWATER_TRAILER_PHASE=$old[3]
  if($surface){$surface.Dispose()}
}
