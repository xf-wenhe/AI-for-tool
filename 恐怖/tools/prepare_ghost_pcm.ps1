
[CmdletBinding()]
param([switch]$Apply)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not (Test-Path -LiteralPath (Join-Path $root 'project.godot') -PathType Leaf)) { throw 'Not a local Stillwater project.' }
$expected=[ordered]@{
  bed='7D74EA0B157AED330BF0D494816802AAF0626EC6539CBDE1332C6CA3CF0DCDCA'
  south='9E7365AB7D8ED31A12584C7F223102FD1EDDE50F93192A5AC812283E68D5239A'
  east='B159ADA1AD56DAEC36EADA03EB7A4A9E03B08BA43FF1FC9595D625247E8005E6'
  north='616343068591522FCAF231163A255607C7E31E7CD7A348C51839D67794CB6C66'
  west='520CA743B9C31EF7531BF56F4CEEB070096E4276149A9844CB70E93C438207F1'
  keep='B12B43114C84FA7D8D0CBD48A9E9042218DC5313C16037E980DD734BC49535A3'
  shade='621D58F1B5455070FC4EE422312DCF09A23597FD006A109602DEB3F594E7EEB0'
}
$assets=Join-Path $root 'assets\audio'
$exe=Join-Path $root '.tools\godot-4.5.1\Godot_v4.5.1-stable_win64_console.exe'
$utf=[Text.UTF8Encoding]::new($false)
$stage=Join-Path $root ('build\qa-ghost-pcm-'+[Guid]::NewGuid().ToString('N').Substring(0,10))
$first=Join-Path $stage 'initial importer metadata'
$clean=Join-Path $stage 'clean PCM import'
function Approve-Waves {
  foreach($cue in $expected.Keys){
    $name='ghost_station_'+$cue+'.wav'
    $src=Get-Item -LiteralPath (Join-Path $assets $name)
    if($src.PSIsContainer -or ($src.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $src.Directory.FullName -ine $assets -or
       $src.Length -gt 4000000 -or $src.Length -lt 44 -or (Get-FileHash -LiteralPath $src.FullName).Hash -cne $expected[$cue]){
      throw "Unexpected independent source waveform: $name"
    }
  }
}
function New-MiniProject([string]$folder){
  $child=Join-Path $folder 'assets\audio'
  [void][IO.Directory]::CreateDirectory($child)
  [void][IO.Directory]::CreateDirectory((Join-Path $folder 'QA Profile'))
  $env:APPDATA=Join-Path $folder 'QA Profile'
  $env:LOCALAPPDATA=$env:APPDATA
  $meta='config_version=5'+[char]10+'[application]'+[char]10+'config/name="Stillwater Ghost Station PCM check"'+[char]10
  [IO.File]::WriteAllText((Join-Path $folder 'project.godot'),$meta,$utf)
  foreach($cue in $expected.Keys){
    $name='ghost_station_'+$cue+'.wav'
    Copy-Item -LiteralPath (Join-Path $assets $name) -Destination $child
  }
}
function Import-Mini([string]$folder) {
  $log=Join-Path $folder 'headless-import.log'
  & $exe --headless --audio-driver Dummy --path $folder --editor --import *> $log
  if($LASTEXITCODE -ne 0 -or (Select-String -LiteralPath $log -Pattern 'SCRIPT ERROR|Parse Error|ERROR:' -Quiet)){
    throw "Isolated resource import failed: $log"
  }
}
function Get-PCMFile([string]$path, [string]$name) {
  $s=[IO.File]::ReadAllText($path,$utf)
  if(-not $s.Contains(('source_file="res://assets/audio/' + $name + '"')) -or
     ([regex]::Matches($s,'(?m)^compress/mode=[02]\r?$')).Count -ne 1){
    throw "Unexpected .import metadata for $name"
  }
  return $s.Replace('compress/mode=2','compress/mode=0')
}
Approve-Waves
$oldApp=$env:APPDATA; $oldLocal=$env:LOCALAPPDATA
try{
  New-MiniProject $first
  Import-Mini $first
  New-MiniProject $clean
  foreach($cue in $expected.Keys){
    $name='ghost_station_'+$cue+'.wav'
    $origin=Join-Path $first ('assets\audio\'+$name+'.import')
    $ready=Join-Path $clean ('assets\audio\'+$name+'.import')
    [IO.File]::WriteAllText($ready,(Get-PCMFile $origin $name),$utf)
  }
  Import-Mini $clean
  $checker=Join-Path $clean 'sample_check.gd'
  $body=@"
extends SceneTree

func _initialize() -> void:
	var tested := 0
	for cue in ["bed", "south", "east", "north", "west", "keep", "shade"]:
		var wav := "res://assets/audio/ghost_station_%s.wav" % cue
		var original := AudioStreamWAV.load_from_file(wav, {"compress/mode": 0})
		var loaded := load(wav) as AudioStreamWAV
		if original == null or loaded == null or loaded.format != AudioStreamWAV.FORMAT_16_BITS or loaded.mix_rate != 24000 or loaded.stereo != (cue in ["bed","keep","shade"]) or loaded.loop_mode != AudioStreamWAV.LOOP_DISABLED or loaded.data != original.data:
			push_error("GHOST PCM byte mismatch: " + cue)
			quit(2)
			return
		var digest := HashingContext.new()
		digest.start(HashingContext.HASH_SHA256)
		digest.update(loaded.data)
		print("GHOST_PCM ",cue," ",loaded.data.size()," ",digest.finish().hex_encode())
		tested += 1
	print("GHOST_PCM_VERIFIED=",tested)
	quit(0)
"@
  [IO.File]::WriteAllText($checker,$body,$utf)
  & $exe --headless --audio-driver Dummy --path $clean --script res://sample_check.gd
  if($LASTEXITCODE -ne 0){throw 'Clean PCM comparison failed; no live project metadata written.'}
  Approve-Waves
  if($Apply){
    $newFiles=@{}
    foreach($cue in $expected.Keys){
      $name='ghost_station_'+$cue+'.wav'
      $dst=Join-Path $assets ($name+'.import')
      $origin=Join-Path $clean ('assets\audio\'+$name+'.import')
      if(Test-Path -LiteralPath $dst -PathType Leaf){
        $target=Get-Item -LiteralPath $dst
        if($target.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Not touching a linked import file'}
        $newFiles[$dst]=Get-PCMFile $dst $name
      }elseif(Test-Path -LiteralPath $dst){throw "Bad destination $dst"}else{
        $newFiles[$dst]=Get-PCMFile $origin $name
      }
    }
    foreach($p in $newFiles.Keys){[IO.File]::WriteAllText($p,$newFiles[$p],$utf)}
    "GHOST_PCM_MAIN_METADATA_WRITTEN=$($newFiles.Keys.Count)"
  }
  "GHOST_PCM_EVIDENCE=$stage"
}finally{
  $env:APPDATA=$oldApp; $env:LOCALAPPDATA=$oldLocal
}
