[CmdletBinding()]
param([ValidateSet('guide','witness')][string]$Route='guide')
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$exe=Join-Path $root '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64.exe'
if(-not (Test-Path -LiteralPath $exe -PathType Leaf)){throw 'Local Godot renderer missing.'}
$out=Join-Path $root ('build\press-capture-'+[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,7))
$null=[IO.Directory]::CreateDirectory($out)
$log=Join-Path $out 'walk-and-capture.log'
$oldApp=$env:APPDATA; $oldLocal=$env:LOCALAPPDATA; $oldPress=$env:STILLWATER_PRESS_ROOT
Add-Type -AssemblyName System.Windows.Forms
$surface=[System.Windows.Forms.Form]::new()
try{
  $surface.ShowInTaskbar=$false
  $surface.StartPosition='Manual'
  $surface.Location=[Drawing.Point]::new(23040,23040)
  $surface.ClientSize=[Drawing.Size]::new(1920,1080)
  $wid=$surface.Handle.ToInt64().ToString()
  $env:APPDATA=$out; $env:LOCALAPPDATA=$out; $env:STILLWATER_PRESS_ROOT=$out
  $argv=@('--wid',$wid,'--single-window','--windowed','--resolution','1920x1080','--position','23040,23040',
    '--audio-driver','Dummy','--fixed-fps','60','--disable-render-loop',
    '--script','res://tests/press_capture.gd','--log-file',('"' + $log + '"'),'--','--walk-campaign')
  if($Route -eq 'witness'){$argv+='--witness'}
  $child=Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru -ArgumentList $argv
  $timer=[Diagnostics.Stopwatch]::StartNew()
  while(-not $child.HasExited -and $timer.Elapsed.TotalSeconds -lt 280){
    [Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 15
  }
  if(-not $child.HasExited){
    $child.Kill()
    throw "Hidden in-game camera timed out. See $log"
  }
  $body=Get-Content -LiteralPath $log -Raw -Encoding UTF8
  if($child.ExitCode -ne 0 -or $body -notmatch 'STILLWATER_WALK_OK route=' -or $body -match '(?m)^(SCRIPT ERROR|ERROR:|WARNING:)'){
    Get-Content -LiteralPath $log -Tail 15 -Encoding UTF8
    throw "No completed physical playthrough capture. See $log"
  }
  $records=@(Select-String -LiteralPath $log -Pattern '^STILLWATER_PRESS ' | ForEach-Object { $_.Line.Substring(17)|ConvertFrom-Json })
  if(($records.chapter | Sort-Object -Unique).Count -ne 5 -or $records.Count -lt 10){throw 'Incomplete chapter images.'}
  Add-Type -AssemblyName System.Drawing
  foreach($frame in $records){
    if($frame.file -notmatch '^[0-9]{2}-[a-z0-9-]+\.png$'){throw 'Unexpected capture filename.'}
    $file=Join-Path $out ('frames\'+$frame.file)
    $bitmap=[Drawing.Image]::FromFile($file)
    try { if($bitmap.Width -ne 1920 -or $bitmap.Height -ne 1080){throw "Not raw 1080p: $file"} }
    finally {$bitmap.Dispose()}
    $hash=(Get-FileHash -LiteralPath $file).Hash
    $frame|Add-Member -NotePropertyName sha256 -NotePropertyValue $hash
  }
  [IO.File]::WriteAllText((Join-Path $out 'proof.json'),($records|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))
  Write-Output "PRESS_CAPTURE=$out COUNT=$($records.Count)"
} finally{
  $env:APPDATA=$oldApp; $env:LOCALAPPDATA=$oldLocal; $env:STILLWATER_PRESS_ROOT=$oldPress
  $surface.Dispose()
}
