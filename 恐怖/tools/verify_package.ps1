[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$Package,
  [switch]$WalkPractice,
  [switch]$CheckPad,
  [switch]$CheckWatch,
  [switch]$CheckSaveRecovery,
  [switch]$CheckBindings,
  [switch]$CheckMenuFocus,
  [switch]$DeepWatch,
  [ValidateSet('guide','witness','air')][string]$Campaign,
  [switch]$NormalWatch,
  [ValidateRange(15,900)][int]$TimeoutSeconds=120,
  [switch]$ReplayRoundtrip,
  [switch]$KeepInstall,
  [switch]$FerryAfterClear,
  [switch]$EchoAfterClear,
  [switch]$BlindwellAfterClear,
  [switch]$GhostAfterClear,
  [switch]$LightroomAfterClear,
  [switch]$FieldCase,
  [switch]$RenderCheck
)
$ErrorActionPreference = 'Stop'
if ($RenderCheck -and ($Campaign -or $CheckWatch -or $WalkPractice -or $CheckPad -or $CheckSaveRecovery -or $CheckBindings -or $CheckMenuFocus -or $DeepWatch)) {
  throw 'RenderCheck measures cold launches. Use it alone, without another route or check.'
}
if ($CheckBindings -and ($Campaign -or $WalkPractice -or $CheckPad -or $CheckWatch -or $CheckSaveRecovery -or $RenderCheck)) { throw 'CheckBindings requires its own install check.' }
if ($CheckMenuFocus -and ($Campaign -or $WalkPractice -or $CheckPad -or $CheckWatch -or $CheckSaveRecovery -or $CheckBindings -or $RenderCheck)) { throw 'CheckMenuFocus requires its own install check.' }
if ($FerryAfterClear -and -not $Campaign) { throw 'FerryAfterClear requires a campaign route.' }
if ($EchoAfterClear -and -not $Campaign) { throw 'EchoAfterClear requires a campaign route.' }
if ($FieldCase -and ($Campaign -notin @('guide','air') -or $NormalWatch -or $DeepWatch -or $ReplayRoundtrip -or $FerryAfterClear -or $EchoAfterClear -or $BlindwellAfterClear -or $RenderCheck)) { throw 'FieldCase requires guide or air without another mode.' }
if ($GhostAfterClear -and ($Campaign -ne 'guide' -or $NormalWatch -or $FieldCase -or $DeepWatch -or $RenderCheck)) { throw 'GhostAfterClear requires the guide campaign alone.' }
if ($BlindwellAfterClear -and $Campaign -ne 'guide') { throw 'BlindwellAfterClear requires the guide campaign.' }
if ($LightroomAfterClear -and ($Campaign -ne 'guide' -or $RenderCheck -or $NormalWatch -or $DeepWatch -or $FieldCase)) {
  throw 'LightroomAfterClear requires the unmodified guide campaign.'
}
if (([int]$EchoAfterClear.IsPresent + [int]$FerryAfterClear.IsPresent + [int]$ReplayRoundtrip.IsPresent + [int]$BlindwellAfterClear.IsPresent + [int]$GhostAfterClear.IsPresent + [int]$LightroomAfterClear.IsPresent) -gt 1) { throw 'Select one post-credits test per campaign.' }
if ($DeepWatch -and ($Campaign -ne 'guide' -or $NormalWatch -or $ReplayRoundtrip -or $FerryAfterClear -or $EchoAfterClear -or $BlindwellAfterClear)) {
  throw 'DeepWatch requires -Campaign guide with no other campaign variants.'
}
if ($Campaign -and ($WalkPractice -or $CheckPad -or $CheckWatch -or $CheckSaveRecovery)) { throw 'Choose a campaign route or an install check, not both.' }
if ($NormalWatch -and -not $Campaign) { throw 'NormalWatch requires a campaign route.' }
if ($ReplayRoundtrip -and -not $Campaign) { throw 'ReplayRoundtrip requires a campaign route.' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$release = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $Package).Path)
$allowed = [IO.Path]::GetFullPath((Join-Path $root 'build\releases')) + [IO.Path]::DirectorySeparatorChar
if (-not $release.StartsWith($allowed, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Choose a package produced under this checkout''s build\releases directory.'
}
$manifestPath = Join-Path $release 'build-manifest.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.architecture -cne 'Windows x86_64') { throw 'Unexpected package architecture.' }
$required = @('StillwaterSignal.exe', 'StillwaterSignal.pck')
if (@($manifest.files).Count -ne $required.Count) { throw 'Unexpected number of hashed files.' }
function Confirm-PackageFiles([string]$Directory) {
  foreach ($name in $required) {
    $records = @($manifest.files | Where-Object { $_.name -ceq $name })
    if ($records.Count -ne 1 -or $records[0].sha256 -cnotmatch '^[0-9A-F]{64}$') {
      throw "Invalid manifest record for $name"
    }
    $path = Join-Path $Directory $name
    $bytes = (Get-Item -LiteralPath $path).Length
    if ($bytes -le 0 -or $bytes -ne $records[0].bytes) { throw "Wrong size: $name" }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -cne $records[0].sha256) {
      throw "Hash mismatch: $name"
    }
  }
}
function Get-SyntheticHash([string]$Text) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Text))
    return [BitConverter]::ToString($digest).Replace('-','').ToLowerInvariant()
  } finally { $sha.Dispose() }
}
function Get-VerifiedRecord([string]$Text,[int]$Schema) {
  $envelope = ConvertFrom-Json -InputObject $Text
  if ($envelope.schema -ne $Schema -or $envelope.data -isnot [string] -or
      $envelope.checksum -cne (Get-SyntheticHash $envelope.data)) {
    throw 'Missing schema or bad SHA-256 in synthetic QA record.'
  }
  return (ConvertFrom-Json -InputObject $envelope.data)
}
function Confirm-RecoveryRun([string]$TraceText,[string]$DataFolder) {
  $proof = @([regex]::Matches($TraceText,'(?m)^STILLWATER_RECOVERY_PHASE (.+?)\r?$') |
    ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json })
  $stages = @([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$') |
    ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
    Where-Object { $_.stage -like 'recovery/*' })
  if ($TraceText -cnotmatch '(?m)^STILLWATER_RECOVERY_OK rollback=preserved future=readonly continue=keyboard baseline=restored\r?$' -or
      $TraceText -match 'RECOVERY_FAIL' -or ($proof.case -join ',') -cne 'rollback,future' -or
      ($stages.stage -join ',') -cne 'recovery/rollback,recovery/future,recovery/restored' -or
      ($stages.mode -join ',') -cne 'play,play,home' -or
      $stages[0].target -cne 'dock_key' -or $stages[1].target -cne 'dock_key') {
    throw 'Incomplete recovery, old checkpoint resume, or title restoration proof.'
  }
  $sessions = Join-Path $profile 'StillwaterSignal\qa'
  $primary = Get-Item -LiteralPath $DataFolder
  $pattern = '^session_' + $process.Id + '_[0-9]+$'
  if ($primary.Name -cnotmatch $pattern -or $primary.Parent.FullName -ine $sessions -or
      $proof[0].session -ceq $proof[1].session) { throw 'Unexpected install QA location.' }
  foreach ($row in $proof) {
    # Never accept a folder from a log; only a digits-only basename under this
    # process's newly created, redirected QA directory may name a fixture.
    if ($row.session -isnot [string] -or $row.session -cnotmatch $pattern -or
        $row.session -ceq $primary.Name) { throw 'Recovery fixture not a fresh sibling.' }
    $dir = Get-Item -LiteralPath (Join-Path $sessions $row.session)
    if ($dir.Parent.FullName -ine $sessions -or -not $dir.PSIsContainer -or
        ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected recovery directory.' }
    $children = @(Get-ChildItem -LiteralPath $dir.FullName -Force)
    if ((($children.Name | Sort-Object) -join ',') -cne 'checkpoint.0.json,checkpoint.1.json') {
      throw 'Unexpected side effect in recovery fixture.'
    }
    $future = $row.case -ceq 'future'
    $incoming = Get-VerifiedRecord $row.incoming (1 + [int]$future)
    if ((Get-SyntheticHash $row.incoming) -cne $row.before.'checkpoint.0.json' -or
        $incoming.serial -ne 2 -or $incoming.value.chapter -ne 0 -or
        $incoming.value.mission.chapter -ne [int](-not $future) -or
        ($incoming.value.mission.completed -join ',') -cne 'dock_key') {
      throw 'The incoming synthetic generation lacks the stated recoverable conflict.'
    }
    foreach ($file in $children) {
      $name = $file.Name
      $prior = $name -ceq 'checkpoint.1.json'
      if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
          $file.Length -gt 262144) { throw 'Unexpected recovery artifact.' }
      $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($hash -cne $row.after.$name -or $row.before.$name -cne $row.resumed.$name -or
          ($hash -ceq $row.before.$name) -ne ($prior -or $future)) {
        throw 'A previous generation, read-only record or on-disk hash diverged.'
      }
      if (-not $prior -and $future) { continue }
      $record = Get-VerifiedRecord (Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8) 1
      if (($record.value.mission.completed -join ',') -cne 'dock_power' -or $record.value.chapter -ne 0 -or
          ($prior -and ($record.serial -ne 1 -or $null -ne $record.value.pose)) -or
          (-not $prior -and ($record.serial -ne 2 -or $record.value.pose.Count -ne 5))) {
        throw 'Legacy content or expected real-save pose absent.'
      }
    }
  }
  Write-Output 'SAVE_RECOVERY_VERIFIED=2 keyboard resumes; legacy preserved; newer files read-only; install QA restored'
}
function Confirm-DeepRun([string]$TraceText,[string]$DataFolder) {
  $summary = [regex]::Match($TraceText,'(?m)^STILLWATER_DEEP_WATCH_OK chapters=5 journals=4 covers=(\d+) actions=24 metres=([0-9.]+) max_step=([0-9.]+) steps=(\d+) predictions=(\d+) looks=(\d+) notes=(\d+)\r?$')
  if (-not $summary.Success -or [int]$summary.Groups[1].Value -lt 1 -or
      [double]$summary.Groups[2].Value -lt 1160 -or [double]$summary.Groups[3].Value -le 0 -or
      [double]$summary.Groups[3].Value -gt .32 -or [int]$summary.Groups[4].Value -lt 630) {
    throw 'Deep Watch route lacks movement, lookout or counterplay coverage.'
  }
  $events = @([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$') |
    ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json })
  $story = @($events | Where-Object { $_.stage -in @('deep_opt_in','deep_chapter','deep_turn','deep_shade','chapter_pass','cover','exit_cover','ending') })
  $expected = 'deep_opt_in,deep_chapter,chapter_pass,deep_chapter,deep_turn,chapter_pass,deep_chapter,deep_shade,chapter_pass,deep_chapter,chapter_pass,deep_chapter,cover,exit_cover,chapter_pass,ending'
  $ending = $story[-1]
  if (($story.stage -join ',') -cne $expected -or $story[0].mode -cne 'home' -or
      $story[0].deep -ne $true -or $story[0].story -ne $false -or $story[0].mix -ne $false -or
      $story[4].chapter -ne 1 -or $story[4].steps -lt 3 -or $story[7].chapter -ne 2 -or
      $story[12].id -cne $story[13].id -or $story[13].frame -le $story[12].frame -or
      $ending.mode -cne 'ending' -or $ending.chapter -ne 4 -or $ending.channel -cne 'seal' -or
      $ending.ray -cne 'tower_exit' -or $ending.actions -ne 24 -or $ending.saved -ne 23 -or
      $ending.footfalls -ne [int]$summary.Groups[4].Value -or
      [Math]::Abs($ending.metres - [double]$summary.Groups[2].Value) -gt .011) {
    throw 'Deep Watch opt-in, journal, counterplay or final decision evidence missing.'
  }
  $journals = @($events | Where-Object { $_.stage -ceq 'deep_chapter' })
  $passes = @($events | Where-Object { $_.stage -ceq 'chapter_pass' })
  for ($i=0; $i -lt 5; $i++) {
    $entry = $journals[$i]
    if ($entry.deep -ne $true -or $entry.story -ne $false -or $entry.mode -cne 'details' -or
        $entry.chapter -ne $i -or $passes[$i].completed_chapter -ne $i -or
        $entry.frame -ge $passes[$i].frame -or [string]::IsNullOrWhiteSpace($entry.advice) -ne ($i -eq 0)) {
      throw "Deep Watch journal mismatch on chapter $i."
    }
  }
  # A field run need not trigger every perception state; only report real
  # occurrences. Isolated --check-watch separately exercises both behaviors.
  $seen = @('deep_projection','deep_second_look','deep_hint')
  for ($i=0; $i -lt $seen.Count; $i++) {
    $count = @($events | Where-Object { $_.stage -ceq $seen[$i] }).Count
    if ($count -ne [int]$summary.Groups[5+$i].Value) { throw 'Watch event counts disagree.' }
  }
  $session = Get-Item -LiteralPath $DataFolder
  if ($session.Parent.FullName -ine (Join-Path $profile 'StillwaterSignal\qa') -or
      $session.Name -cnotmatch ('^session_' + $process.Id + '_[0-9]+$') -or
      ($session.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected Deep Watch profile.' }
  $prefs = Get-Item -LiteralPath (Join-Path $session.FullName 'preferences.1.json')
  if ($prefs.Length -gt 65536 -or ($prefs.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Unexpected QA preferences record.'
  }
  $settings = Get-VerifiedRecord (Get-Content -LiteralPath $prefs.FullName -Raw -Encoding UTF8) 1
  if ($settings.serial -ne 1 -or $settings.value.deep_watch -ne $true -or
      $settings.value.story_mode -ne $false -or $settings.value.night_mode -ne $false) {
    throw 'Deep Watch was not persisted independently.'
  }
  Write-Output "DEEP_WATCH_VERIFIED=5 chapters; metres=$($summary.Groups[2].Value); predictions=$($summary.Groups[5].Value); second looks=$($summary.Groups[6].Value); hints=$($summary.Groups[7].Value)"
}
function Confirm-ReplayRun([string]$TraceText, [string]$DataFolder, [string]$RouteName) {
  $from = @{guide='seal';air='air';witness='proof'}[$RouteName]
  $to = if ($from -eq 'seal') { 'air' } else { 'seal' }
  $marker = '(?m)^STILLWATER_ROUNDTRIP_OK main=' + $from + ' collected=' + $to + '\r?$'
  if ($TraceText -cnotmatch $marker -or $TraceText -match 'STILLWATER_ROUNDTRIP_FAIL') {
    throw 'Revisit did not reach a new ending and safely return to the main checkpoint.'
  }
  $rows = @([regex]::Matches($TraceText,'(?m)^STILLWATER_ROUNDTRIP_PHASE (.+?)\r?$') |
    ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json })
  $stages = 'before,bookmarks,dock_save,discarded,bookmarks,pending,recorded,after'
  if (($rows.stage -join ',') -cne $stages -or $rows[2].chapter -ne 0 -or
      $rows[2].replay -ne $true -or $rows[5].replay -ne $true -or $rows[5].mode -cne 'ending' -or
      $rows[7].replay -ne $false -or $rows[7].mode -cne 'play' -or $rows[7].chapter -ne 4 -or
      $rows[7].collected -cne $to -or $rows[7].metres -le 12 -or $rows[7].max_step -gt 0.32) {
    throw 'Missing or inconsistent post-ending navigation, movement or checkpoint evidence.'
  }
  # Read actual bytes in this run only, never a player path embedded in the report.
  $primary = @()
  $shelf = @()
  foreach ($slot in 0,1) {
    $primary += (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $DataFolder "checkpoint.$slot.json")).Hash.ToLowerInvariant()
    $shelf += (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $DataFolder "case_archive.v1.$slot.json")).Hash.ToLowerInvariant()
  }
  if ($primary[0] -ceq $primary[1] -or $shelf[0] -ceq $shelf[1]) {
    throw 'Expected two distinct generations for each kind of record.'
  }
  for ($i=0; $i -lt $rows.Count; $i++) {
    $row = $rows[$i]
    $expectedShelf = if ($i -lt 6) { ',' + $shelf[1] } else { $shelf -join ',' }
    if (($row.checkpoint_sha256 -join ',') -cne ($primary -join ',') -or $row.main -cne $from -or
        ($row.archive_sha256 -join ',') -cne $expectedShelf) {
      throw "Generation hashes diverge from on-disk files at $($row.stage)."
    }
  }
  Write-Output "REPLAY_VERIFIED=$from -> $to; main SHA-256 unchanged in both slots"
}
function Confirm-FerryRun([string]$TraceText, [string]$DataFolder) {
  $result = [regex]::Match($TraceText, '(?m)^STILLWATER_FERRY_AFTER_CLEAR_OK lane=all metres=([0-9.]+) max_step=([0-9.]+) actions=(\d+) steps=(\d+) tides=(\d+) variants=(\d+) integrity=(\d+)\r?$')
  if (-not $result.Success -or [double]$result.Groups[1].Value -lt 495.0 -or
      [double]$result.Groups[2].Value -gt 0.32 -or [int]$result.Groups[3].Value -lt 28 -or
      [int]$result.Groups[4].Value -lt 225 -or [int]$result.Groups[5].Value -lt 1 -or
      [int]$result.Groups[6].Value -ne 3 -or [int]$result.Groups[7].Value -lt 28) {
    throw 'Ferry did not validate all three crossings after the campaign.'
  }
  $events = @([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$') |
    ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
    Where-Object { $_.stage -in @('ending','ferry_baseline','ferry_end','ferry_return') })
  if (($events.stage -join ',') -cne 'ending,ferry_baseline,ferry_end,ferry_end,ferry_end,ferry_return' -or
      $events[1].lane -cne 'all' -or $events[5].mode -cne 'play' -or $events[5].chapter -ne 4) {
    throw 'Expected a campaign ending, all three ferry epilogues and main continuation.'
  }
  $voyages = $events[2..4]
  if ((($voyages.gate | Sort-Object) -join ',') -cne 'bridge,east,west') { throw 'Missing ferry gate.' }
  foreach ($trip in $voyages) {
    if ($trip.wet -ne ($trip.gate -eq 'west') -or [string]::IsNullOrWhiteSpace($trip.ending)) {
      throw 'Ferry wet/dry footprint or ending missing.'
    }
  }
  $count = Confirm-IsolatedHashes $DataFolder $events[1].hashes $events[5].hashes
  Write-Output "FERRY_VERIFIED=3 routes; $count unchanged profile hashes"
}
function Confirm-EchoRun([string]$TraceText,[string]$DataFolder) {
  $proof = [regex]::Match($TraceText,'(?m)^STILLWATER_ECHO_AFTER_CLEAR_OK branches=7 metres=([0-9.]+) max_step=([0-9.]+) actions=(\d+) steps=(\d+) motion=(\d+) static=(\d+) integrity=(\d+)\r?$')
  if (-not $proof.Success -or [double]$proof.Groups[1].Value -lt 500.0 -or
      [double]$proof.Groups[2].Value -le 0 -or [double]$proof.Groups[2].Value -gt .32 -or
      [int]$proof.Groups[3].Value -lt 32 -or [int]$proof.Groups[4].Value -lt 290 -or
      [int]$proof.Groups[5].Value -lt 60 -or [int]$proof.Groups[6].Value -lt 60 -or
      [int]$proof.Groups[7].Value -lt 46) {
    throw 'Echo room movement, projection or integrity evidence incomplete.'
  }
  $events = @([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$') |
    ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
    Where-Object { $_.stage -in @('ending','echo_baseline','echo_end','echo_return') })
  $expected = 'ending,echo_baseline,' + ('echo_end,' * 7) + 'echo_return'
  if (($events.stage -join ',') -cne $expected -or $events[1].full -ne $true -or
      $events[1].mode -cne 'ending' -or $events[9].chapter -ne 4 -or
      $events[9].mode -cne 'play' -or $events[9].branches -ne 7 -or
      $events[9].actions -ne [int]$proof.Groups[3].Value -or
      $events[9].steps -ne [int]$proof.Groups[4].Value -or
      $events[9].metres -ne [double]$proof.Groups[1].Value -or
      $events[1].prefs_digest -cnotmatch '^[0-9a-f]{64}$' -or $events[1].prefs_digest -cne $events[9].prefs_digest) {
    throw 'Echo evidence requires a genuine main ending, all seven runs, unchanged preferences and main continuation.'
  }
  for ($i=0; $i -lt 7; $i++) {
    $trip = $events[2+$i]
    $choice = if ($i -eq 6) { 0 } else { [Math]::Floor($i / 2) }
    $first = if ($i -eq 6 -or ($i % 2)) { 'echo_east' } else { 'echo_west' }
    if ($trip.mode -cne 'ending' -or $trip.ray -cne 'echo_exit' -or $trip.walk -lt 70.0 -or
        $trip.choice -ne $choice -or $trip.first -cne $first -or $trip.aligned -ne ($i -eq 6) -or
        $trip.frame -le $events[1+$i].frame -or $trip.actions -lt ($events[1+$i].actions + 4) -or
        $trip.take -le 0 -or $trip.play -le 0 -or
        ($choice -eq 0 -and ($trip.take -ge 17 -or ($i -lt 6 -and $trip.play -ge 17))) -or
        ($choice -eq 1 -and ($trip.take -le 17 -or $trip.play -le 17)) -or
        ($i -eq 3 -and -not $trip.static) -or ($i -eq 6 -and $trip.play -le 17)) {
      throw "Echo trial $i missing route, recovery, contact, timing or exit."
    }
  }
  $count = Confirm-IsolatedHashes $DataFolder $events[1].hashes $events[9].hashes
  Write-Output "ECHO_VERIFIED=7 routes; $count unchanged profile hashes"
}
function Confirm-BlindwellRun([string]$TraceText,[string]$DataFolder) {
  $delimiter='(?m)^STILLWATER_PHASE (.+?)\r?$'
  $events=@([regex]::Matches($TraceText,$delimiter) | ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
    Where-Object { $_.stage -eq 'echo_baseline' -or $_.stage -like 'blindwell_*' })
  if ($TraceText -cnotmatch '(?m)^STILLWATER_BLINDWELL_AFTER_CLEAR_OK doors=2 distance=[0-9.]+ peak=[0-9.]+ E=[0-9]+ rays=[0-9]+ steps=[0-9]+ integrity=[0-9]+\r?$' -or
      ($events.stage -join ',') -cne 'echo_baseline,blindwell_end,blindwell_end,blindwell_return' -or
      $events[1].last -cne 'bw_send_six' -or $events[2].last -cne 'bw_send_seven' -or
      $events[1].mode -cne 'ending' -or $events[2].mode -cne 'ending' -or
      $events[1].metres -lt 150 -or $events[2].metres -lt 150 -or $events[2].rays -lt 80) {
    throw 'Blind Well did not physically reach and confirm both distinct endings.'
  }
  $back=$events[3]
  if ($back.branches -ne 2 -or $back.checks -lt 25 -or $back.rays -ne $events[2].rays -or
      $back.metres -lt 380 -or $back.steps -lt 200 -or $back.peak -lt .02 -or $back.peak -gt .12 -or
      $back.height.Count -ne 2 -or $back.height[0] -gt .25 -or $back.height[0] -lt -.5 -or
      $back.height[1] -lt 5.25 -or $back.height[1] -gt 5.65 -or $back.chapter -ne 4 -or $back.mode -cne 'play') {
    throw 'Blind Well did not walk both levels and return to the authentic main profile.'
  }
  $hashCount=Confirm-IsolatedHashes $DataFolder $events[0].hashes $back.hashes
  Write-Output "BLINDWELL_VERIFIED=2 routes; $($back.metres) m; $($back.rays) gate rays; $hashCount unchanged profile hashes"
}
function Confirm-GhostRun([string]$TraceText,[string]$DataFolder) {
  $fields='(?m)^STILLWATER_GHOST_AFTER_CLEAR_OK shifts=4 entries=5 returns=5 metres=([0-9.]+) max_step=([0-9.]+) actions=44 rays=42 silent=20 blocked=2 recoveries=4 cancelled=4 journals=13 steps=([0-9]+) integrity=85\r?$'
  $result=[regex]::Match($TraceText,$fields)
  $phase=@([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$')|ForEach-Object{$_.Groups[1].Value|ConvertFrom-Json}|Where-Object{$_.stage -like 'ghost_*'})
  $base=@($phase|Where-Object stage -ceq 'ghost_baseline')
  $entries=@($phase|Where-Object stage -ceq 'ghost_entry')
  $left=@($phase|Where-Object stage -ceq 'ghost_released')
  $return=@($phase|Where-Object stage -ceq 'ghost_return')
  $interactions=@($phase|Where-Object stage -ceq 'ghost_use')
  $miss=@($phase|Where-Object stage -ceq 'ghost_rejected')
  $ends=@($phase|Where-Object stage -ceq 'ghost_end')
  $reports=@($phase|Where-Object stage -ceq 'ghost_report')
  $journal=@($phase|Where-Object stage -ceq 'ghost_journal')
  if(-not $result.Success -or $base.Count -ne 1 -or $entries.Count -ne 5 -or $left.Count -ne 5 -or $return.Count -ne 1 -or
     $interactions.Count -ne 42 -or $miss.Count -ne 2 -or $ends.Count -ne 4 -or $reports.Count -ne 4 -or $journal.Count -ne 13 -or
     $base[0].mode -cne 'ending' -or $return[0].mode -cne 'play' -or $return[0].chapter -ne 4 -or $return[0].target -cne 'tower_exit' -or $return[0].checks -lt 85 -or
     ($left.mode -join ',') -cne 'archive,ghost_card,archive,ghost_card,archive' -or ($miss.case -join ',') -cne 'too_far,occluded' -or
     $miss[0].distance -lt 8 -or $miss[1].distance -gt 3.3 -or $miss[1].distance -lt 1 -or ($miss.ray -join '') -cne '' -or
     @($interactions|Where-Object low).Count -ne 20 -or @($journal|Where-Object timing_frozen).Count -ne 13){
    throw 'Ghost Station did not complete its real four-shift route, reading, rejection and safe return proof.'
  }
  $inv=[Globalization.CultureInfo]::InvariantCulture
  if([double]::Parse($result.Groups[1].Value,$inv) -lt 2250 -or
     [double]::Parse($result.Groups[2].Value,$inv) -gt .12 -or [int]$result.Groups[3].Value -lt 1500){
    throw 'Ghost Station actual walking distance, displacement or gait evidence not verified.'
  }
  foreach($row in $entries){ if($row.mode -cne 'play'){throw 'Ghost Station entered an unexpected menu or handed off to the main player.'} }
  foreach($row in $interactions){
    if($row.range -le 0 -or $row.range -gt 3.3 -or $row.ray -cne $row.contact -or
       $row.contact -cnotmatch '^ghost_(?:south|east|north|west|bearing_(?:south|east|north|west)|keep|shade)$'){
      throw 'Ghost Station action not backed by its real facing station ray.'
    }
  }
  $bearings=@('east','west','south','north')
  $outcomes=@('ghost_keep','ghost_shade','ghost_shade','ghost_keep')
  for($i=0;$i -lt 4;$i++){
    $finish=$ends[$i]; $correct='ghost_bearing_'+$bearings[$i]; $r=$reports[$i]
    $visit=if($i%2 -eq 0){'0,1,2,3'}else{'0,3,2,1'}
    if($finish.watch -ne $i -or $finish.correct -cne $correct -or -not $finish.first_cancelled -or ($finish.order -join ',') -cne $visit -or
       $finish.physical_keys -lt 10 -or [bool]$finish.quiet -ne ($i%2 -eq 1) -or $finish.result -cne $outcomes[$i] -or
       $finish.ray -cne $outcomes[$i] -or $finish.mode -cne 'ending' -or $finish.walk -lt 525 -or
       $r.watch -ne $i -or $r.correct -cne $correct -or $r.incorrect -ceq $correct -or $r.retained -ne 4){
      throw "Ghost Station shift $i did not use the observed clue, recover a wrong answer and confirm the distinct lamp outcome."
    }
  }
  $snapshots=@($phase|Where-Object{$_.stage -cin @('ghost_baseline','ghost_entry','ghost_released','ghost_return')})
  $baseHashes=$base[0].hashes|ConvertTo-Json -Depth 8 -Compress
  $prefs=$base[0].preferences|ConvertTo-Json -Depth 35 -Compress
  $bindings=$base[0].bindings|ConvertTo-Json -Depth 35 -Compress
  if($snapshots.Count -ne 12 -or $prefs -ceq 'null' -or $bindings -ceq 'null'){throw 'Incomplete protected profile evidence.'}
  foreach($snap in $snapshots){
    if(($snap.hashes|ConvertTo-Json -Depth 8 -Compress) -cne $baseHashes -or
       ($snap.preferences|ConvertTo-Json -Depth 35 -Compress) -cne $prefs -or
       ($snap.bindings|ConvertTo-Json -Depth 35 -Compress) -cne $bindings){
      throw "Ghost Station leaked state or changed bindings at $($snap.stage)."
    }
  }
  $count=Confirm-IsolatedHashes $DataFolder $base[0].hashes $return[0].hashes
  if($count -ne 4){throw 'Expected four unchanged main and preferences files.'}
  Write-Output "GHOST_VERIFIED=4 shifts; 2 blocked physical reads; 42 real interactions; $($result.Groups[1].Value) m; $count unchanged data files and same settings/bindings at 12 stages"
}
function Confirm-LightroomRun([string]$TraceText,[string]$DataFolder) {
  $pattern='(?m)^STILLWATER_LIGHTROOM_AFTER_CLEAR_OK routes=3 endings=2 metres=([0-9.]+) max_step=([0-9.]+) actions=([0-9]+) rays=([0-9]+) silent=([0-9]+) blocked=([0-9]+) cancelled=([0-9]+) journals=([0-9]+) steps=([0-9]+) integrity=([0-9]+)\r?$'
  $markers=@([regex]::Matches($TraceText,$pattern))
  $stages=@([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$')|
    ForEach-Object {$_.Groups[1].Value|ConvertFrom-Json}|
    Where-Object {$_.stage -like 'lightroom_*'})
  $before=@($stages|Where-Object stage -ceq 'lightroom_baseline')
  $entries=@($stages|Where-Object stage -ceq 'lightroom_entry')
  $returns=@($stages|Where-Object stage -ceq 'lightroom_return')
  $completed=@($stages|Where-Object stage -ceq 'lightroom_complete')
  $projection=@($stages|Where-Object stage -ceq 'lightroom_projection')
  $uses=@($stages|Where-Object stage -ceq 'lightroom_use')
  if ($markers.Count -ne 1 -or $before.Count -ne 1 -or $before[0].mode -cne 'ending' -or
      $entries.Count -ne 3 -or $returns.Count -ne 3 -or $completed.Count -ne 1 -or
      ($entries.visit -join ',') -cne '1,2,3' -or ($returns.visit -join ',') -cne '1,2,3' -or
      ($entries.mode -join ',') -cne 'play,play,play' -or ($returns.mode -join ',') -cne 'archive,archive,archive' -or
      ($returns.route -join ',') -cne 'abandon,shore,coat' -or ($projection.destination -join ',') -cne 'shore,shore,coat' -or
      $completed[0].mode -cne 'play' -or $completed[0].chapter -ne 4 -or $completed[0].route -cne 'tower') {
    throw 'Lightroom did not prove cancellation, both post-credits outcomes and the intact main route.'
  }
  $result=$markers[0]
  $inv=[Globalization.CultureInfo]::InvariantCulture
  if([double]::Parse($result.Groups[1].Value,$inv) -lt 50 -or
     [double]::Parse($result.Groups[2].Value,$inv) -gt .12 -or
     [int]$result.Groups[3].Value -lt 20 -or [int]$result.Groups[4].Value -ne $uses.Count -or
     $uses.Count -lt 20 -or [int]$result.Groups[5].Value -lt 12 -or [int]$result.Groups[6].Value -lt 2 -or
     [int]$result.Groups[7].Value -lt 2 -or [int]$result.Groups[8].Value -lt 10 -or
     [int]$result.Groups[9].Value -lt 24 -or [int]$result.Groups[10].Value -lt 60){
    throw 'Lightroom actual input, physical walking, rejection or journal evidence missed its acceptance floor.'
  }
  $endings=@($stages|Where-Object stage -ceq 'lightroom_ending')
  if($endings.Count -ne 2 -or ($endings.destination -join ',') -cne 'shore,coat' -or
     ($endings.visit -join ',') -cne '2,3' -or ($endings.ray -join ',') -cne 'light_handle,light_handle' -or
     ($endings.mode -join ',') -cne 'ending,ending') {
    throw 'Both independent Lightroom endings must be confirmed with the real handle.'
  }
  foreach($row in $projection){
    if($row.sight -ne 25 -or $row.apertures -ne 7){
      throw 'Lightroom did not prove the full projected footprint and open path.'
    }
  }
  foreach($use in $uses){
    if($use.range -le 0 -or $use.range -gt 3.30 -or $use.contact -cnotmatch '^light_(?:plate_[012]|handle)$'){
      throw 'Lightroom interaction not backed by an in-range plate or handle.'
    }
  }
  $base=$before[0]
  if(!$base.hashes -or $null -eq $base.preferences -or $null -eq $base.bindings){
    throw 'Missing Lightroom baseline for saves, settings or bindings.'
  }
  $settings=ConvertTo-Json -InputObject $base.preferences -Depth 35 -Compress
  $bindings=ConvertTo-Json -InputObject $base.bindings -Depth 35 -Compress
  foreach($snapshot in @($entries+$returns+$completed)){
    if(!$snapshot.hashes -or
       (ConvertTo-Json -InputObject $snapshot.preferences -Depth 35 -Compress) -cne $settings -or
       (ConvertTo-Json -InputObject $snapshot.bindings -Depth 35 -Compress) -cne $bindings){
      throw "Lightroom lost settings or bindings at $($snapshot.stage)."
    }
    $count=Confirm-IsolatedHashes $DataFolder $base.hashes $snapshot.hashes
    if($count -lt 4){throw 'Too few Lightroom profile files proved unchanged.'}
  }
  Write-Output "LIGHTROOM_VERIFIED=3 returns; $count unchanged profile files; $($result.Value.Trim())"
}

function Confirm-IsolatedHashes([string]$DataFolder,$before,$after) {
  $items = @(Get-ChildItem -LiteralPath $DataFolder -File -Force)
  $names = ($items.Name | Sort-Object) -join ','
  if ($names -cne (($before.PSObject.Properties.Name | Sort-Object) -join ',') -or
      $names -cne (($after.PSObject.Properties.Name | Sort-Object) -join ',') -or
      'checkpoint.0.json' -notin $items.Name -or 'checkpoint.1.json' -notin $items.Name -or
      'case_archive.v1.1.json' -notin $items.Name) {
    throw 'Unexpected profile change or missing save generation.'
  }
  foreach ($item in $items) {
    $name = $item.Name
    if ($name -cnotmatch '^(?:checkpoint|preferences|case_archive\.v1)\.[01]\.json$' -or
        ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected archive profile entry.' }
    $hash = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -cne $before.$name -or $hash -cne $after.$name) { throw "Changed during archive challenge: $name" }
  }
  return $items.Count
}
function Read-BindingsProof([string]$LogFile, [string]$ExpectedMode, [int]$ProcessId) {
  $body = Get-Content -LiteralPath $LogFile -Raw -Encoding UTF8
  if ($body -cnotmatch '(?m)^STILLWATER_INSTALL_OK\r?$' -or $body -match '(?m)^(SCRIPT ERROR|ERROR:|Parse Error|WARNING: ObjectDB instances leaked|STILLWATER_BINDINGS_FAIL)') {
    throw "Binding diagnostics did not finish successfully: $LogFile"
  }
  $pattern = '(?m)^STILLWATER_BINDINGS_OK mode=' + $ExpectedMode +
    ' session=(session_' + $ProcessId + '_[0-9]+) sha256=([0-9a-f]{64}) metres=([0-9]+\.[0-9]{2}) checks=([0-9]+)\r?$'
  $marker = [regex]::Match($body,$pattern)
  $stages = @([regex]::Matches($body,'(?m)^STILLWATER_PHASE (.+?)\r?$') |
              ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
              Where-Object { $_.stage -like 'bindings/*' })
  $firstStage = if ($ExpectedMode -eq 'edit') { 'edited' } else { 'restored' }
  if (-not $marker.Success -or
      (($stages.stage -join ',') -cne ('bindings/' + $firstStage + ',bindings/move,bindings/used,bindings/defaults')) -or
      $stages[1].ray -cne 'panel' -or $stages[2].mode -cne 'details' -or $stages[3].mode -cne 'home' -or
      [double]::Parse($marker.Groups[3].Value,[Globalization.CultureInfo]::InvariantCulture) -lt 0.1 -or
      [int]$marker.Groups[4].Value -lt 4) {
    throw "Incomplete keyboard-driven binding proof: $LogFile"
  }
  $sessions = Join-Path $profile 'StillwaterSignal\qa'
  $folder = Get-Item -LiteralPath (Join-Path $sessions $marker.Groups[1].Value)
  $pref = Get-Item -LiteralPath (Join-Path $folder.FullName 'preferences.1.json')
  if ($folder.Parent.FullName -ine $sessions -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      ($pref.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $pref.PSIsContainer -or $pref.Length -lt 20 -or $pref.Length -gt 3072 -or
      (Get-FileHash -LiteralPath $pref.FullName).Hash.ToLowerInvariant() -cne $marker.Groups[2].Value) {
    throw 'Unexpected isolated keyboard preference proof file.'
  }
  $raw = [IO.File]::ReadAllBytes($pref.FullName)
  $settings = Get-VerifiedRecord ([Text.Encoding]::UTF8.GetString($raw)) 1
  if ($null -eq $settings.value.bindings -or @($settings.value.bindings.PSObject.Properties).Count -ne 9) {
    throw 'Expected all nine checked primary bindings.'
  }
  return [pscustomobject]@{ Name=$folder.Name; Hash=$marker.Groups[2].Value; Encoded=[Convert]::ToBase64String($raw) }
}
function Confirm-BindingsLaunches {
  $first = Read-BindingsProof $log 'edit' $process.Id
  $secondLog = Join-Path $run 'native-bindings-restore.log'
  $env:STILLWATER_QA_BINDINGS = $first.Encoded
  $params = @('--headless','--fixed-fps','60','--log-file',('"' + $secondLog + '"'),'--','--check-install','--check-bindings')
  $second = Start-Process -FilePath (Join-Path $install 'StillwaterSignal.exe') -WorkingDirectory $working -ArgumentList $params -WindowStyle Hidden -PassThru
  if (-not $second.WaitForExit($TimeoutSeconds * 1000)) {
    $second.Kill()
    $null = $second.WaitForExit(10000)
    throw "Native binding restart timed out: $secondLog"
  }
  if ($second.ExitCode -ne 0 -or $second.Id -eq $process.Id) { throw "Native binding restart failed: $secondLog" }
  $restored = Read-BindingsProof $secondLog 'restore' $second.Id
  $firstAgain = Read-BindingsProof $log 'edit' $process.Id
  if ($first.Name -ceq $restored.Name -or $first.Hash -cne $restored.Hash -or $firstAgain.Hash -cne $first.Hash) {
    throw 'The fresh process did not restore the exact isolated preference, or changed the original.'
  }
  Write-Output 'BINDINGS_VERIFIED=2 native launches; rebound movement, interaction, defaults, and unchanged original preference'
  Write-Output "NATIVE_BINDINGS_RESTORE_LOG=$secondLog"
}
function Confirm-FieldCaseRun([string]$TraceText,[string]$DataFolder,[string]$FieldRoute) {
  $ordinary=$FieldRoute -eq 'guide'
  $difficulty=if($ordinary){'normal'}else{'story'}
  $pick=if($ordinary){'keep'}else{'retire'}
  $channel=if($ordinary){'seal'}else{'air'}
  $m=[regex]::Match($TraceText,('(?m)^STILLWATER_FIELD_CASE_OK difficulty='+$difficulty+' stamp='+$pick+
    ' chapters=5 contacts=7 field_actions=27 surfaces=([0-9]+) saved=10 no_write=17 journals=32 metres=([0-9.]+) max_step=([0-9.]+)\r?$'))
  $rows=@([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$') | ForEach-Object {$_.Groups[1].Value|ConvertFrom-Json})
  $intro=@($rows|Where-Object stage -ceq 'field_begin')
  $actual=@($rows|Where-Object stage -ceq 'field_hit')
  $result=@($rows|Where-Object stage -ceq 'field_result')
  $ending=@($rows|Where-Object stage -ceq 'ending')
  $chapters=@($rows|Where-Object stage -ceq 'chapter_pass')
  $physicalNames='badge_cuff,badge_die,badge_hook,badge_left,badge_press,badge_right,badge_rim'
  $edged='badge_hook,badge_cuff,badge_rim,badge_die'
  if(-not $m.Success -or $intro.Count -ne 1 -or $intro[0].volume -ne 0 -or -not $intro[0].caption -or
     [bool]$intro[0].ordinary -ne $ordinary -or $actual.Count -ne 27 -or
     (($actual.contact|Sort-Object -Unique)-join ',') -cne $physicalNames -or
     @($actual|Where-Object save).Count -ne 10 -or $actual[-1].stamp -cne $pick -or
     ($chapters.completed_chapter -join ',') -cne '0,1,2,3,4' -or
     $ending.Count -ne 1 -or $ending[0].channel -cne $channel -or $ending[0].metres -lt 1400 -or
     $ending[0].peak_metres_per_tick -gt .15 -or $result.Count -ne 1 -or $result[0].stamp -cne $pick -or
     [int]$m.Groups[1].Value -lt 260 -or $result[0].scene_checks -lt 260 -or
     $result[0].case_saves -ne 10 -or $result[0].previews -ne 17 -or $result[0].journals -ne 32) {
    throw 'Incomplete five-chapter evidence, controls, checkpoint, or distinct final stamp.'
  }
  $slots=@()
  foreach($i in 0,1) {
    $file=Join-Path $DataFolder ("checkpoint.$i.json")
    $item=Get-Item -LiteralPath $file
    if($item.PSIsContainer -or $item.Length -gt 131072 -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected Field Case checkpoint file.'}
    $slots+=Get-VerifiedRecord (Get-Content -LiteralPath $file -Raw -Encoding UTF8) 1
  }
  $current=($slots|Sort-Object serial -Descending | Select-Object -First 1).value
  $shelf=@(Get-ChildItem -LiteralPath $DataFolder -File | Where-Object Name -clike 'case_archive.v1.[01].json')
  if($shelf.Count -lt 1){throw 'No archive saved after physical finish.'}
  $cases=@()
  foreach($file in $shelf){
    if($file.Length -gt 131072 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected archive file.'}
    $cases+=Get-VerifiedRecord (Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8) 1
  }
  $record=($cases|Sort-Object serial -Descending|Select-Object -First 1).value
  if($current.chapter -ne 4 -or 'tower_exit' -in $current.mission.completed -or $current.mission.field_case.stamp -cne $pick -or
     ($current.mission.field_case.seen -join ',') -cne $edged -or $record.basis.mission.field_case.stamp -cne $pick -or
     ($record.basis.mission.field_case.seen -join ',') -cne $edged -or $record.endings.PSObject.Properties.Name -notcontains $channel){
    throw 'Saved main/slotted archive data disagrees with the verified field choices.'
  }
  Write-Output "FIELD_CASE_VERIFIED=$difficulty/$pick; five chapters, seven physical props, $($ending[0].metres) m"
}
function Confirm-MenuFocusRun([string]$TraceText,[string]$DataFolder,[int]$ProcessId) {
  $heading='(?m)^STILLWATER_MENU_FOCUS_OK checks=34 profile=unchanged pointer=unchanged session=(session_' + $ProcessId + '_[0-9]+)\r?$'
  $marker=[regex]::Match($TraceText,$heading)
  $stages=@([regex]::Matches($TraceText,'(?m)^STILLWATER_PHASE (.+?)\r?$') | ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
      Where-Object { $_.stage -like 'menu_focus/*' })
  $wanted='menu_focus/start,menu_focus/pad,menu_focus/stick,menu_focus/key,menu_focus/reconnect,menu_focus/shortcuts,menu_focus/scroll,menu_focus/handoff,menu_focus/restore'
  $scope=Get-Item -LiteralPath $DataFolder
  if (-not $marker.Success -or $scope.Name -cne $marker.Groups[1].Value -or
      $scope.Parent.FullName -ine (Join-Path $profile 'StillwaterSignal\qa') -or
      ($scope.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($stages.stage -join ',') -cne $wanted -or
      ($stages.mode -join ',') -cne 'home,settings,settings,settings,settings,settings,details,settings,home' -or $stages[7].chapter -ne -1) {
    throw 'Incomplete isolated native menu-focus diagnostic.'
  }
  Write-Output 'MENU_FOCUS_VERIFIED=34 checks; no leaked inputs, no pointer change, unchanged profile'
}
function Remove-VerifiedCopies {
  # Never accept paths or wildcards from a caller, manifest, game process, or
  # log. Only these two files copied in the current successful invocation.
  $runInfo = Get-Item -LiteralPath $run
  $installInfo = Get-Item -LiteralPath $install
  $temp = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName.TrimEnd('\')
  $runName = 'Stillwater relocation ' + $runToken
  if ($runInfo.Parent.FullName -ine $temp -or $runInfo.Name -cne $runName -or
      $runInfo.Name -cnotmatch '^Stillwater relocation [0-9a-f]{32}$' -or
      $installInfo.Parent.FullName -ine $runInfo.FullName -or $installInfo.Name -cne 'Fresh Install' -or
      ($runInfo.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      ($installInfo.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Not removing copies from an unexpected install directory.'
  }
  $exeCopy = [IO.Path]::GetFullPath((Join-Path $install 'StillwaterSignal.exe'))
  $packCopy = [IO.Path]::GetFullPath((Join-Path $install 'StillwaterSignal.pck'))
  foreach ($absolute in @($exeCopy,$packCopy)) {
    $item = Get-Item -LiteralPath $absolute
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $item.Directory.FullName -ine $installInfo.FullName -or
        (Resolve-Path -LiteralPath $absolute).ProviderPath -ine $absolute) {
      throw 'Not removing an unexpected verification artifact.'
    }
  }
  Confirm-PackageFiles $install
  $retained = @()
  foreach ($absolute in @($exeCopy,$packCopy)) {
    $deleted = $false
    for ($attempt=0; $attempt -lt 8; $attempt++) {
      try {
        [IO.File]::Delete($absolute)
        $deleted = $true
        break
      } catch [IO.IOException] {
        # A scanner can hold a relocated binary briefly even when the exact
        # game process has exited. Do not treat its handle as gameplay failure.
        if (($_.Exception.HResult -band 0xFFFF) -notin 32,33) { throw }
        Start-Sleep -Milliseconds 250
      }
    }
    if (-not $deleted) { $retained += Split-Path -Leaf $absolute }
  }
  return [string]($retained -join ',')
}
Confirm-PackageFiles $release
$runToken = [Guid]::NewGuid().ToString('N')
$run = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ('Stillwater relocation ' + $runToken)))
if (Test-Path -LiteralPath $run) { throw 'Fresh run directory already exists.' }
$install = Join-Path $run 'Fresh Install'
$working = Join-Path $run 'Unrelated Working Directory'
$profile = Join-Path $run 'Clean Profile'
$null = New-Item -ItemType Directory -Path $run
$null = [IO.Directory]::CreateDirectory($install)
$null = [IO.Directory]::CreateDirectory($working)
$null = [IO.Directory]::CreateDirectory($profile)
foreach ($name in $required) { Copy-Item -LiteralPath (Join-Path $release $name) -Destination $install }
Confirm-PackageFiles $install
$log = Join-Path $run 'native-check.log'
$arguments = @('--headless','--log-file',('"' + $log + '"'))
if ($Campaign) {
  $arguments += @('--fixed-fps','60','--','--walk-campaign')
  if ($Campaign -ne 'guide') { $arguments += '--' + $Campaign }
  if ($NormalWatch) { $arguments += '--normal-watch' }
  if ($DeepWatch) { $arguments += '--deep-watch' }
  if ($ReplayRoundtrip) { $arguments += '--replay-roundtrip' }
  if ($FerryAfterClear) { $arguments += '--ferry-after-clear' }
  if ($EchoAfterClear) { $arguments += '--echo-after-clear' }
  if ($BlindwellAfterClear) { $arguments += '--blindwell-after-clear' }
  if ($GhostAfterClear) { $arguments += '--ghost-after-clear' }
  if ($LightroomAfterClear) { $arguments += '--lightroom-after-clear' }
  if ($FieldCase) { $arguments += '--field-case' }
  $difficulty = if ($DeepWatch) { 'deep' } elseif ($NormalWatch -or ($FieldCase -and $Campaign -eq 'guide')) { 'normal' } else { 'story' }
  $successMarker = '(?m)^STILLWATER_WALK_OK route=' + $Campaign + ' difficulty=' + $difficulty + '\r?$'
} else {
  if ($CheckWatch -or $CheckSaveRecovery -or $CheckBindings -or $CheckMenuFocus) { $arguments += @('--fixed-fps','60') }
  $arguments += @('--','--check-install')
  if ($CheckWatch) { $arguments += '--check-watch' }
  if ($CheckSaveRecovery) { $arguments += '--check-save-recovery' }
  if ($CheckBindings) { $arguments += '--check-bindings' }
  if ($CheckMenuFocus) { $arguments += '--check-menu-focus' }
  if ($WalkPractice) { $arguments += '--walk-practice' }
  if ($CheckPad) { $arguments += '--check-pad' }
  $successMarker = '(?m)^STILLWATER_INSTALL_OK\r?$'
}
$surface = $null
$oldApp = $env:APPDATA
$oldLocal = $env:LOCALAPPDATA
$oldBindings = $env:STILLWATER_QA_BINDINGS
try {
  if ($CheckBindings) { $env:STILLWATER_QA_BINDINGS = $null }
  $env:APPDATA = $profile
  $env:LOCALAPPDATA = $profile
  if ($RenderCheck) {
    Add-Type -AssemblyName System.Windows.Forms
    # Never display or activate this form. The process only reads its own
    # viewport. No speaker playback, OS input events, or pointer capture.
    $surface = [Windows.Forms.Form]::new()
    $surface.ShowInTaskbar = $false
    $surface.StartPosition = 'Manual'
    $surface.Location = [Drawing.Point]::new(23040,23040)
    $surface.ClientSize = [Drawing.Size]::new(1280,720)
    $wid = $surface.Handle.ToInt64().ToString()
    $arguments = @('--wid',$wid,'--single-window','--windowed','--resolution','1280x720',
                   '--position','23040,23040','--audio-driver','Dummy','--disable-vsync',
                   '--log-file',('"' + $log + '"'),'--','--check-install')
  }
  $process = Start-Process -FilePath (Join-Path $install 'StillwaterSignal.exe') -WorkingDirectory $working -ArgumentList $arguments -WindowStyle Hidden -PassThru
  if ($RenderCheck) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (-not $process.HasExited -and $clock.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
      [Windows.Forms.Application]::DoEvents()
      Start-Sleep -Milliseconds 12
    }
    $returned = $process.HasExited
  } else {
    $returned = $process.WaitForExit($TimeoutSeconds * 1000)
  }
  if (-not $returned) {
    $process.Kill()
    $null = $process.WaitForExit(10000)
    throw "The isolated package check timed out. Log: $log"
  }
  if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $log -PathType Leaf)) {
    throw "The isolated package check did not exit cleanly ($($process.ExitCode)). Log: $log"
  }
  $trace = Get-Content -LiteralPath $log -Raw -Encoding UTF8
  if ($trace -notmatch $successMarker -or $trace -match '(?m)^(?:SCRIPT ERROR|ERROR:|Parse Error|WARNING: ObjectDB instances leaked)') {
    throw "Install marker missing or engine errors in log: $log"
  }
  $qa = [regex]::Match($trace, '(?m)^STILLWATER_QA_DIR=(.+?)\r?$')
  if (-not $qa.Success) { throw "Cannot verify save isolation. Log: $log" }
  $qaPath = [IO.Path]::GetFullPath($qa.Groups[1].Value.Replace('/',[IO.Path]::DirectorySeparatorChar))
  $isolatedPrefix = [IO.Path]::GetFullPath($profile) + [IO.Path]::DirectorySeparatorChar
  if (-not $qaPath.StartsWith($isolatedPrefix,[StringComparison]::OrdinalIgnoreCase) -or
      $qaPath -notmatch '[\\/]qa[\\/]session_[0-9]+_[0-9]+[\\/]?$') {
    throw "Native check wrote outside expected temporary QA profile. Log: $log"
  }
  if ($WalkPractice -and $trace -notmatch '(?m)^STILLWATER_WALK_OK metres=[0-9.]+ ticks=[0-9]+\r?$') {
    throw "Continuous key-driven practice marker missing. Log: $log"
  }
  if ($CheckPad -and $trace -notmatch '(?m)^STILLWATER_PAD_OK\r?$') {
    throw "Native synthetic controller marker missing. Log: $log"
  }
  if ($RenderCheck) {
    $frames = @([regex]::Matches($trace,'(?m)^STILLWATER_ARRIVAL_FRAME (.+?)\r?$') |
      ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json })
    $sessionDir = Get-Item -LiteralPath $qaPath
    if ($sessionDir.Parent.FullName -ine (Join-Path $profile 'StillwaterSignal\qa') -or
        $sessionDir.Name -notmatch ('^session_' + $process.Id + '_[0-9]+$') -or
        ($frames.scene -join ',') -cne 'practice,campaign,resume' -or
        $trace -notmatch 'OpenGL API.*Compatibility') {
      throw "No verified isolated OpenGL scene submissions. Log: $log"
    }
    foreach ($row in $frames) {
      if ($row.feedback_ms -le 0 -or $row.scene_ms -le $row.feedback_ms -or
          $row.ready_ms -le $row.scene_ms -or $row.draws -ne 6) {
        throw "Unexpected wait/scene progression. Log: $log"
      }
      Write-Output "ARRIVAL $($row.scene): feedback_ms=$($row.feedback_ms) ready_ms=$($row.ready_ms)"
    }
    $pngs = @('01-title','02-options','03-drill','04-log','05-dock','practice-card','campaign-card','resume-card')
    $signatures = @()
    foreach ($frame in $pngs) {
      $file = Join-Path $sessionDir.FullName ($frame + '.png')
      $fileInfo = Get-Item -LiteralPath $file
      if (($fileInfo.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $fileInfo.Length -lt 8000) {
        throw "Unexpected image for $frame"
      }
      $image = [Drawing.Image]::FromFile($file)
      try {
        if ($image.Width -ne 1280 -or $image.Height -ne 720) { throw "Unexpected size for $frame" }
      } finally { $image.Dispose() }
      $signatures += (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
    }
    if (@($signatures | Sort-Object -Unique).Count -ne 8) {
      throw "Captured duplicate frames. Log: $log"
    }
    Write-Output "RENDER_VERIFIED=$($sessionDir.FullName)"
  }
  if ($CheckWatch) {
    $stages = @([regex]::Matches($trace,'(?m)^STILLWATER_PHASE (.+?)\r?$') |
      ForEach-Object { $_.Groups[1].Value | ConvertFrom-Json } |
      Where-Object { $_.stage -like 'watch/*' })
    if ($trace -cnotmatch '(?m)^STILLWATER_WATCH_OK profile=isolated counterplays=2 story=override settings=restored\r?$' -or
        $trace -match 'STILLWATER_WATCH_FAIL' -or
        ($stages.stage -join ',') -cne 'watch/opt-in,watch/reverse,watch/live-disable,watch/lamp-off,watch/story,watch/defaults-restored' -or
        $stages[1].chapter -ne 1 -or $stages[3].chapter -ne 2 -or $stages[5].mode -ne 'home') {
      throw "Watch diagnostics missing, out of order, or not restored. Log: $log"
    }
    Write-Output 'WATCH_VERIFIED=2 counterplays; live disable, Story and settings restoration'
  }
  if ($CheckSaveRecovery) { Confirm-RecoveryRun $trace $qaPath }
  if ($CheckBindings) { Confirm-BindingsLaunches }
  if ($CheckMenuFocus) { Confirm-MenuFocusRun $trace $qaPath $process.Id }
  if ($FieldCase) { Confirm-FieldCaseRun $trace $qaPath $Campaign }
  if ($DeepWatch) { Confirm-DeepRun $trace $qaPath }
  if ($ReplayRoundtrip -or $FerryAfterClear -or $EchoAfterClear -or $BlindwellAfterClear -or $GhostAfterClear -or $LightroomAfterClear) {
    $sessions = Join-Path $profile 'StillwaterSignal\qa'
    $sessionDir = (Get-Item -LiteralPath $qaPath)
    if ($sessionDir.Parent.FullName -ine $sessions -or $sessionDir.Name -notmatch ('^session_' + $process.Id + '_[0-9]+$')) {
      throw "Replay evidence is not from the launched process. Log: $log"
    }
    if ($FerryAfterClear) { Confirm-FerryRun $trace $sessionDir.FullName }
    elseif ($EchoAfterClear) { Confirm-EchoRun $trace $sessionDir.FullName }
    elseif ($BlindwellAfterClear) { Confirm-BlindwellRun $trace $sessionDir.FullName }
    elseif ($GhostAfterClear) { Confirm-GhostRun $trace $sessionDir.FullName }
    elseif ($LightroomAfterClear) { Confirm-LightroomRun $trace $sessionDir.FullName }
    else { Confirm-ReplayRun $trace $sessionDir.FullName $Campaign }
  }
  Confirm-PackageFiles $release
  Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $run 'verified-manifest.json')
  if ($KeepInstall) {
    Confirm-PackageFiles $install
    Write-Output "RELOCATED_INSTALL=$install"
  } else {
    $held = Remove-VerifiedCopies
    if ($held) { Write-Output "RELOCATED_VERIFIED_COPIES_RETAINED=$held" }
    else { Write-Output 'RELOCATED_COPIES_REMOVED=StillwaterSignal.exe,StillwaterSignal.pck' }
  }
  Write-Output "VERIFIED_BUILD=$($manifest.build)"
  Write-Output "NATIVE_CHECK_LOG=$log"
} finally {
  if ($surface) { $surface.Dispose() }
  $env:APPDATA = $oldApp
  $env:LOCALAPPDATA = $oldLocal
  $env:STILLWATER_QA_BINDINGS = $oldBindings
}
