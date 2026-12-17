[CmdletBinding()]
param([ValidateSet('modules','runtime','full')][string]$Mode='runtime',[string]$Archive)
$ErrorActionPreference = 'Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$testSet=@(
  'districts_test.cjs','city-contracts_test.cjs','city-exhibits_test.cjs',
  'city-ride_test.cjs','city-trials_test.cjs','city-street-life_test.cjs',
  'city-guidance_test.cjs','city-photo_test.cjs','city-save-io_test.cjs','city-afterglow_test.cjs'
)
$previous=$env:PYTHONIOENCODING
$env:PYTHONIOENCODING='utf-8'
Push-Location -LiteralPath $root
try {
  & node --expose-gc --test @testSet
  if($LASTEXITCODE -ne 0){throw 'Core city module regression failed.'}
  if($Mode -ne 'modules'){
    $cases=@(
      @{file='ambience_test.py';options=@()},
      @{file='display_qa.py';options=@('--tools','--compact','--narrow')},
      @{file='webgl_recovery_qa.py';options=@()},
      @{file='city-photo_qa.py';options=@()},
      @{file='save_io_qa.py';options=@()},
      @{file='save_conflict_qa.py';options=@()},
      @{file='guidance_qa.py';options=@()}
    )
    if($Mode -eq 'full'){
      $cases += @(
        @{file='camera_qa.py';options=@()},
        @{file='campaign_qa.py';options=@()},
        @{file='trials_qa.py';options=@()},
        @{file='continuity_qa.py';options=@('--extended')}
      )
    }
    foreach($case in $cases){
      Write-Output "CITY_QA_CASE=$($case.file)"
      $argv=@('-B',$case.file)+$case.options
      & python @argv
      if($LASTEXITCODE -ne 0){throw "Runtime regression failed: $($case.file)"}
    }
  }
  if($Archive){
    $p=(Resolve-Path -LiteralPath $Archive).Path
    $argv=@('-B','tools/verify_release.py',$p)
    if($Mode -eq 'modules'){$argv+='--verify-only'}
    elseif($Mode -eq 'full'){$argv+='--extended'}
    & python @argv
    if($LASTEXITCODE -ne 0){throw 'Relocated release did not pass verification.'}
  }
  "CITY_QA_MATRIX_OK=$Mode"
}finally{
  Pop-Location
  $env:PYTHONIOENCODING=$previous
}
