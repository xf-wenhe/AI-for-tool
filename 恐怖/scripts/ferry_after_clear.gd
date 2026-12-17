extends "res://scripts/walk_campaign.gd"

## Opt-in QA only. The caller must already have walked to a real main-story
## ending, in an isolated directory, using --walk-campaign --ferry-after-clear.
## This script never builds a checkpoint, moves an avatar directly, changes a
## setting by assignment, or calls a gameplay action on the player's behalf.
## The menu override navigates with arrow keys instead of changing button focus.
const PHONE := "ferry_phone"
const BRIDGE := "ferry_bridge"
const WHEEL := "ferry_wheel"
const HORN := "ferry_horn"
const SOUNDER := "ferry_sounder"
const VOICE := "ferry_voice"
const SILENT := "ferry_silent"

var _vessel := 0
var _generation := 0
var _zones := {}
var _records := {}
var _primary := {}
var _archive_seed := {}
var _endings := []
var _lane := "all"
var _visited := {}
var _tide_changes := 0
var _before_tide := ""
var _mesa := 0.

func _physics_process(_delta: float) -> void:
	if failed or not is_instance_valid(game) or game.mode != "play" or not game.get("ferry"):
		return
	var p: Vector3 = game.player.global_position
	if _vessel != game.player.get_instance_id():
		if game.level.spawn.distance_to(p) > .36:
			_fail("unexpected ferry spawn")
			return
		_vessel = game.player.get_instance_id()
		_generation += 1
		_before_tide = ""
		_prior = p
		_zones.clear()
		_mesa = p.y
		game.player.footstep.connect(_footstep)
	var stride := _prior.distance_to(p)
	_prior = p
	_distance += stride
	_peak = maxf(_peak, stride)
	_mesa = maxf(_mesa, p.y)
	_steps += 1
	if stride > .32:
		_fail("walking discontinuity %.4f" % stride)
		return
	var zone: String = game.world.tide_zone(p)
	if not zone.is_empty():
		_zones[zone] = true
	var side: String = game.mission.snapshot().tide
	if not _before_tide.is_empty() and _before_tide != side:
		_tide_changes += 1
	_before_tide = side

func _fingerprints() -> Dictionary:
	var folder: String = game.storage.directory
	if not game.isolated or not folder.begins_with("user://qa/session_%d_" % OS.get_process_id()):
		_fail("non-QA directory")
		return {}
	var hashes := {}
	for name in DirAccess.get_files_at(folder):
		hashes[name] = FileAccess.get_sha256(folder + name)
	return hashes

func _unchanged(note: String) -> bool:
	if _records != _fingerprints() or game.checkpoint != _primary or game.archive.chapter(5) != _archive_seed:
		return _fail("archive or main save changed " + note)
	if game.replaying or not game.replay_checkpoint.is_empty():
		return _fail("unexpected replay " + note)
	_checks += 1
	return true

func _visible(fragment: String) -> bool:
	for button in game.ui.find_children("*", "Button", true, false):
		if button.is_visible_in_tree() and not button.disabled and button.text.contains(fragment):
			return true
	return false


func _menu(label: String) -> bool:
	await get_tree().process_frame
	if not _visible(label):
		return _fail("menu entry unavailable: " + label)
	# Every panel starts on the first entry. Follow *real* visible neighbors,
	# including horizontal alert buttons below scrollable text.
	for i in 12:
		var owner := get_viewport().gui_get_focus_owner()
		if not owner is Button or not owner.is_visible_in_tree() or owner.disabled:
			return _fail("no usable focused button while seeking " + label)
		if owner.text.contains(label):
			await _tap(KEY_ENTER)
			return true
		await _tap(KEY_RIGHT if owner.get_parent() is HBoxContainer else KEY_DOWN)
	return _fail("keyboard could not reach " + label)


func _seal() -> bool:
	_records = _fingerprints()
	_primary = game.checkpoint.duplicate(true)
	_archive_seed = game.archive.chapter(5)
	if _records.size() < 2 or _archive_seed.is_empty() or _primary.is_empty():
		return _fail("missing existing records")
	_phase("ferry_baseline", {"hashes": _records, "lane": _lane})
	return _unchanged("isolation setup")


func _from_credits() -> bool:
	if not game.isolated or not game.storage.directory.begins_with("user://qa/session_%d_" % OS.get_process_id()):
		return _fail("post-credits test requires a process-scoped profile")
	if game.mode != "ending" or game.chapter != 4 or game.practice or game.replaying or game.get("ferry"):
		return _fail("not a main-story ending")
	if "tower_exit" not in game.mission.snapshot().completed or not game.archive.unlocked():
		return _fail("ending did not unlock the archive")
	for flag in OS.get_cmdline_user_args():
		if flag.begins_with("--ferry-lane="):
			_lane = flag.trim_prefix("--ferry-lane=")
	if _lane not in ["all", "bridge", "west", "east"]:
		return _fail("unknown ferry lane " + _lane)
	if not _seal():
		return false
	if _primary.get("chapter") != 4 or _primary.mission != _archive_seed.mission or "tower_exit" in _primary.mission.completed:
		return _fail("expected matching main and archive bookmarks before the last choice")
	if not await _menu("返回主菜单") or game.mode != "home":
		return _fail("exit from main ending")
	if not await _menu("潮汐档案") or game.mode != "archive":
		return _fail("archive missing from title menu")
	return await _verify_routes()


func verify(application) -> bool:
	game = application
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_physics_priority = 100
	_start_ms = Time.get_ticks_msec()
	var ok := await _from_credits()
	_release()
	set_physics_process(false)
	if ok and not failed:
		_phase("ferry_return", {"hashes": _fingerprints(), "seconds": snappedf(_steps / 60.0, .01),
			"footfalls": _footfalls, "physics_ticks": _steps, "key_downs": _downs, "checks": _checks})
		print("STILLWATER_FERRY_AFTER_CLEAR_OK lane=%s metres=%.2f max_step=%.4f actions=%d steps=%d tides=%d variants=%d integrity=%d" %
			[_lane, _distance, _peak, _actions, _footfalls, _tide_changes, _endings.size(), _checks])
	return ok and not failed


func _enter() -> bool:
	if game.mode != "archive" or not await _menu("背潮渡船"):
		return _fail("vignette missing from earned archive")
	return await _fresh()


func _fresh() -> bool:
	for tick in 6:
		await get_tree().physics_frame
	if game.mode != "play" or not game.get("ferry") or game.practice or game.replaying or game.stalker:
		return _fail("ferry session not isolated")
	if game.mission_status.target != PHONE or not game.mission.snapshot().completed.is_empty():
		return _fail("prior progress inherited")
	if game.mission_status.tide_hold or game.mission.snapshot().wet:
		return _fail("prior tide inherited")
	for id in [PHONE, BRIDGE, WHEEL, HORN, SOUNDER, VOICE, SILENT]:
		if id not in game.level.probes or id not in game.level.targets:
			return _fail("missing physical station " + id)
	return _unchanged("fresh session")


func _use_station(id: String, blocked := false) -> bool:
	_action = id
	if not await _approach(id):
		return false
	while Time.get_ticks_msec() - _last_e < 210:
		OS.delay_msec(2)
		await get_tree().process_frame
	if game.mode != "play" or game.player.target_id != id:
		return _fail("lost physical ray to " + id)
	var before: Dictionary = game.mission.snapshot()
	var prior_text: String = game.mission_status.last
	_last_e = Time.get_ticks_msec()
	await _tap(KEY_E)
	_actions += 1
	if game.mode == "details":
		await _tap(KEY_ESCAPE)
	if game.mode not in ["play", "ending"]:
		return _fail("unexpected state on E: " + game.mode)
	var after: Dictionary = game.mission.snapshot()
	if blocked:
		if prior_text == game.mission_status.last or before.completed != after.completed or not after.preview.is_empty():
			return _fail("early station did not reject input")
	elif before.completed == after.completed and before.active == after.active:
		return _fail("no interaction effect: " + id)
	_visited[id] = true
	_phase("ferry_use", {"id": id, "route": after.route, "wet": after.wet, "preview": after.preview,
		"held": after.hold, "verified": after.verified, "ending": after.ending})
	return _unchanged(id)


func _via(point: Vector3) -> bool:
	for tick in 1500:
		await get_tree().physics_frame
		if failed or game.mode != "play":
			return _fail("cannot walk to " + str(point))
		var gap: Vector3 = point - game.player.global_position
		if gap.length() < .75:
			_release()
			for coast in 10:
				await get_tree().physics_frame
			return true
		_steer(gap, true)
	return _fail("blocked before lane at " + str(point))


func _toggle_hold(enabled: bool) -> bool:
	await _tap(KEY_ESCAPE)
	if game.mode != "pause" or not await _menu("固定当前潮向" if enabled else "恢复潮汐"):
		return _fail("missing tide controls")
	if game.mode == "pause":
		await _tap(KEY_ESCAPE)
	if game.mode != "play" or game.mission_status.tide_hold != enabled or game.mission.snapshot().hold != enabled:
		return _fail("tide control out of sync")
	return _unchanged("tide control")


func _abort_and_restart() -> bool:
	if not await _enter() or not await _use_station(BRIDGE, true) or not await _use_station(PHONE):
		return false
	await _tap(KEY_J)
	if game.mode != "details":
		return _fail("journal missing")
	var prior := float(game.playing_time)
	var state: Dictionary = game.mission.snapshot()
	for frame in 1470: # longer than a tide at the documented fixed 60 FPS
		await get_tree().process_frame
	if prior != game.playing_time or game.mission.snapshot() != state:
		return _fail("simulation advanced in the journal")
	await _tap(KEY_ESCAPE)
	if not await _toggle_hold(true):
		return false
	await _tap(KEY_ESCAPE)
	if not await _menu("重开渡船") or game.mode != "details":
		return _fail("restart did not confirm")
	await _tap(KEY_ESCAPE)
	if game.mode != "pause" or not game.mission.snapshot().phone:
		return _fail("cancelled restart lost session")
	if not await _menu("重开渡船") or game.mode != "details":
		return false
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	if not await _fresh():
		return false
	if not await _use_station(PHONE) or not await _use_station(SILENT, true):
		return false
	await _tap(KEY_ESCAPE)
	if not await _menu("返回潮汐档案") or game.mode != "details":
		return _fail("return did not confirm")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	if game.mode != "archive" or game.get("ferry") or is_instance_valid(game.player):
		return _fail("abandoned session still active")
	return _unchanged("return from incomplete ferry")


func _voyage(lane: String, choice: String) -> bool:
	if not await _enter():
		return false
	var distance := _distance
	var swaps := _tide_changes
	if not await _use_station(PHONE):
		return false
	if lane == "bridge":
		if not await _toggle_hold(true) or not await _toggle_hold(false) or not await _use_station(BRIDGE):
			return false
	else:
		if not await _toggle_hold(true):
			return false
		var side := -11.0 if lane == "west" else 11.0
		for point in [Vector3(0, 0, 34.19), Vector3(0, 0, 14), Vector3(side, 0, 14), Vector3(side, 0, 9)]:
			if not await _via(point):
				return false
		if game.mission_status.target != WHEEL or not _zones.has(lane):
			return _fail("outer crossing not detected " + lane)
		if not await _use_station(WHEEL):
			return false
		if game.mission.snapshot().wet != (lane == "west"):
			return _fail("wrong lane footprint")
	if game.mission.snapshot().route != ("bridge" if lane == "bridge" else "wheel"):
		return _fail("wrong initial gate")
	var switches := [HORN, SOUNDER, HORN] if lane != "east" else [SOUNDER, SOUNDER, HORN]
	for id in switches:
		if not await _use_station(id):
			return false
	if not game.mission.snapshot().verified or _mesa < 4.0:
		return _fail("bow not reached, or circuit isolation failed")
	var alternate := SILENT if choice == VOICE else VOICE
	if not await _use_station(alternate) or not await _use_station(choice):
		return false
	if game.mode != "play" or "ferry_" + game.mission.snapshot().preview != choice:
		return _fail("changing a preview ended the story")
	if not await _use_station(choice) or game.mode != "ending":
		return _fail("second confirmation did not end vignette")
	if "ferry_" + game.mission.snapshot().ending != choice or game.mission_status.ending_text.is_empty():
		return _fail("wrong ending or absent text")
	if game.mission.snapshot().wet != (lane == "west"):
		return _fail("unexpected return-route footprint")
	if lane == "bridge" and (_tide_changes == swaps or "east" in _zones or "west" in _zones):
		return _fail("safe lane or automatic tide did not work")
	if lane != "bridge" and _tide_changes != swaps:
		return _fail("paused tide switched")
	var story: String = game.mission_status.ending_text
	if story in _endings or not _visible("返回潮汐档案") or _visible("收录本次结局"):
		return _fail("epilogue duplication or incorrect archive menu")
	_endings.append(story)
	_phase("ferry_end", {"gate": lane, "metres": snappedf(_distance - distance, .01),
		"wet": game.mission.snapshot().wet, "tides": _tide_changes - swaps, "ending": game.mission_status.ending})
	if lane == "east":
		await _tap(KEY_ESCAPE)
	elif not await _menu("返回潮汐档案"):
		return false
	if game.mode != "archive" or game.get("ferry"):
		return _fail("ending did not return to archive")
	return _unchanged("ending " + lane)


func _verify_routes() -> bool:
	if not await _abort_and_restart():
		return false
	for pair in [["bridge", SILENT], ["west", VOICE], ["east", SILENT]]:
		if _lane != "all" and _lane != pair[0]:
			continue
		if not await _voyage(pair[0], pair[1]):
			return false
	await _tap(KEY_ESCAPE)
	if game.mode != "home" or not _visible("继续值班") or not _unchanged("home"):
		return _fail("lost original title menu")
	if not await _menu("继续值班"):
		return false
	if game.mode != "play" or game.get("ferry") or game.chapter != _primary.chapter or game.mission.snapshot() != _primary.mission:
		return _fail("main continue did not restore original story")
	var count := 3 if _lane == "all" else 1
	var expected := 6 if _lane == "bridge" else 7
	if _visited.size() != expected or _generation != count + 2 or _endings.size() != count or _actions != 4 + 8 * count:
		return _fail("missing crossing or station")
	if _distance < 165. * count or _footfalls < 75 * count or _peak > .32:
		return _fail("insufficient walking coverage")
	return _unchanged("continued original campaign")
