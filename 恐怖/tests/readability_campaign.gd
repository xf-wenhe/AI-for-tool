extends SceneTree
## Text evidence only; no screenshots, system volume changes or shipped scripts.
## godot --headless --fixed-fps 60 --script res://tests/readability_campaign.gd
## Repeat with -- --story-detours for a second, deliberately imperfect run.
const Main := preload("res://scripts/game.gd")


func _initialize() -> void:
	call_deferred("_launch")


func _launch() -> void:
	var args := OS.get_cmdline_user_args()
	if DisplayServer.get_name() != "headless" or (not args.is_empty() and args != PackedStringArray(["--story-detours"])):
		quit(2)
		return
	var app := Main.new()
	app.isolated = true
	root.add_child(app)
	var driver := Reader.new()
	driver.process_mode = Node.PROCESS_MODE_ALWAYS
	driver.process_physics_priority = 100
	root.add_child(driver)
	await driver.exercise(app, args.is_empty())


class Reader:
	extends "res://scripts/walk_campaign.gd"

	# A curious beginner: early attempts, wrong bed, rescues without a
	# signature, reversed wet tapes and a jam, changes mind about the pumps.
	const DETOURS := [
		["dock_radio","dock_key","dock_power","dock_radio","dock_radio","dock_power",
			"dock_radio","dock_exit"],
		["clinic_a","clinic_c","clinic_gate","clinic_b","clinic_gate","clinic_a",
			"clinic_help","clinic_gate","clinic_exit"],
		["archive_log","archive_a","archive_b","archive_deck","archive_c",
			"archive_deck","archive_b","archive_deck","archive_exit"],
		["pump_cool","pump_b","pump_c","pump_a","pump_c","pump_cool","pump_exit"],
		["tower_lens","tower_relay","tower_signal","tower_log","tower_signal","tower_signal","tower_exit"]
	]
	var _read := 0
	var _first := -1
	var _scrolls := 0
	var _hold := 0
	var _event_caption := ""
	var _memory_cues: Array[String] = []
	var _seen: Dictionary = {}


	func _clues(tag: String, card: String, subtitle: String, body: String, hud: String) -> bool:
		var n: int = game.chapter
		if body.count("到站交班") != n+1 or "检修员林岚" not in body:
			return _fail("missing current/previous briefing or future spoiler: " + tag)
		if tag in ["intro","intro_expired"]:
			if card.is_empty() or card not in body:
				return _fail("cannot recover briefing " + str(n))
			_seen["brief"+str(n)] = true
		if tag == "intro_expired":
			if game.ui._timer > 0.:
				return _fail("expiry case did not elapse")
			_seen.expired = true
		if tag == "clinic_b" and "02:09" in card:
			if "沙沙声" not in subtitle or "重复" in subtitle:
				return _fail("unique voice miscaptioned: " + subtitle)
			_seen.unique = true
		if normal:
			if tag == "tower_signal":
				if "前章" not in body or "只差灯室黑匣" in body:
					return _fail("missing earlier evidence not explained")
				_seen.earlier = true
			return true
		if tag == "clinic_gate" and "收听东南" in hud:
			if "2/3" not in card or "呼叫器已能接通" not in body or "已核实身份" in body:
				return _fail("door inventory and receiver eligibility disagree")
			_seen.inventory = true
		if tag == "clinic_gate" and "重听" in hud:
			if "还没复核" not in card or "呼叫器已能接通" not in body:
				return _fail("gate verification not distinguished from rescue")
			_seen.verification = true
		if tag == "archive_deck" and "接入原带" in hud:
			if "倒接中" not in card or "从右往左" not in card or "倒接 · 从右往左" not in body:
				return _fail("reversed order not conveyed")
			if "1/3" in hud and "复位" in card:
				_seen.repaired = true
			if "2/3" in hud:
				_seen.direction = true
		if tag.begins_with("pump_") and "已达七格" in hud:
			if "过北门时生效" not in card or "原件已保全" in card:
				return _fail("reversible pressure reported as committed")
			_seen["dry" if "冷却排水" in card else "wet"] = true
		if tag == "tower_signal" and "天台执行「封存」" in hud:
			if "只差灯室黑匣" not in body or "另一次值班" in body:
				return _fail("reachable evidence sounds locked")
			_seen.local = true
		if tag == "tower_signal" and "公开时码" in hud:
			if "针孔时码" not in card or "只传原始纸带" in card:
				return _fail("wet source and transmitted data contradict")
			_seen.data = true
		return true


	func _menu(label: String) -> bool:
		for i in 20:
			await get_tree().process_frame
			var item := get_viewport().gui_get_focus_owner()
			if item is Button and item.is_visible_in_tree() and item.text.contains(label) and not item.disabled:
				await _tap(KEY_ENTER)
				return true
			await _tap(KEY_DOWN)
		return _fail("menu inaccessible: " + label)


	func _prepare() -> bool:
		var dir: String = game.storage.directory
		if not game.isolated or not dir.begins_with("user://qa/session_%d_" % OS.get_process_id()) or not DirAccess.get_files_at(dir).is_empty():
			return _fail("must be a brand-new QA session")
		print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(dir))
		await get_tree().process_frame
		if game.mode != "home" or not await _menu("设置与辅助功能") or game.mode != "settings":
			return _fail("home and settings")
		if not get_viewport().gui_get_focus_owner() is HSlider:
			return _fail("not on volume")
		# Only the app's own volume slider, through native keyboard events.
		for i in 100:
			if game.options.volume <= 0.:
				break
			await _tap(KEY_LEFT)
		if not normal and not await _menu("剧情模式"):
			return false
		await _tap(KEY_ESCAPE)
		var prefs: Dictionary = game.storage.preferences()
		var bus: int = AudioServer.get_bus_index(game.audio._bus)
		if prefs.volume != 0. or not prefs.subtitles or prefs.story_mode == normal or prefs.deep_watch or bus <= 0 or not AudioServer.is_bus_mute(bus):
			return _fail("not the requested mute or difficulty")
		_phase("muted",{"volume":prefs.volume,"subtitles":prefs.subtitles,"story":prefs.story_mode,"deep":prefs.deep_watch})
		game.audio.caption.connect(_hear_caption)
		if not await _menu("开始新故事"):
			return false
		for i in 8:
			await get_tree().physics_frame
		return game.mode == "play" and game.chapter == 0 and not game.practice


	func _hear_caption(words: String) -> void:
		_event_caption = words
		if "重脚步" in words or "柜外" in words or "回声 ·" in words:
			_memory_cues.append(words)
			_phase("muted_cue",{"caption":words,"locker":game.player.hidden_from_enemy})


	func _page() -> String:
		if not is_instance_valid(game.ui._navigation._scroll):
			return ""
		return game.ui._navigation._scroll.get_child(0).text


	func _journal(tag: String) -> bool:
		if game.mode != "play":
			return _fail("no journal in " + game.mode)
		var chapter: int = game.chapter
		var hud = game.ui
		var card: String = hud._message.text
		var timer: float = hud._timer
		var subtitle: String = hud._caption.text if hud._caption_timer > 0. else ""
		var objective: String = hud.gauge.objective
		var at: Vector3 = game.player.global_position
		var checkpoint: Dictionary = game.storage.checkpoint(5)
		await _tap(KEY_J)
		await get_tree().process_frame
		var body := _page()
		if game.mode != "details" or body.is_empty() or objective not in body:
			return _fail("J does not expose objective " + tag)
		if tag == "intro" or tag in ["clinic_gate","archive_deck","pump_c","tower_signal"]:
			# A long dwell should neither resume the stalker nor expire the card.
			var frozen: float = hud._timer
			var seconds: float = game.playing_time
			for i in 600:
				await get_tree().physics_frame
			if hud._timer != frozen or game.playing_time != seconds or game.player.global_position.distance_to(at) > .01:
				return _fail("reading advanced gameplay " + tag)
			_hold += 1
		var scroll: ScrollContainer = hud._navigation._scroll
		var overflow: int = ceili(scroll.get_v_scroll_bar().max_value-scroll.get_v_scroll_bar().page)
		if overflow > 2:
			await _tap(KEY_END)
			if scroll.scroll_vertical < overflow-3:
				return _fail("cannot reach end of journal " + tag)
			_scrolls += 1
			await _tap(KEY_HOME)
		if not _clues(tag,card,subtitle,body,objective):
			return false
		# Capture what the player can actually see, not mission internals.
		var part := body.split("\n\n0",true,1)[0]
		print("READABILITY ", JSON.stringify({"chapter":chapter+1,"after":tag,"card":card,
			"left":snappedf(timer,.01),"hud":objective,"journal":part,"intro_in_log":card in body,
			"role_in_log":"检修员林岚" in body,"caption":subtitle,"last_event":_event_caption,"chars":body.length(),"scroll":overflow}))
		await _tap(KEY_ESCAPE)
		if game.mode != "play" or game.chapter != chapter or checkpoint != game.storage.checkpoint(5):
			return _fail("journal changed checkpoint")
		_read += 1
		return true


	func _approach(id: String) -> bool:
		if game.chapter != _first:
			if game.chapter != _first+1 or not game.stalker or game.stalker.status().story == normal:
				return _fail("staged or unexpected chapter")
			_first = game.chapter
			if not await _journal("intro"):
				return false
			if game.chapter == 0:
				for i in 525:
					await get_tree().physics_frame
				_phase("late_reader",{"opacity":game.ui._message.modulate.a,"seconds":game.playing_time})
				if not await _journal("intro_expired"):
					return false
		return await super._approach(id)


	func _activate(id: String) -> bool:
		if normal:
			if not await super._activate(id):
				return false
			return true if id.ends_with("_exit") else await _journal(id)
		var old: int = game.chapter
		while Time.get_ticks_msec() - _last_e < 210:
			OS.delay_msec(2)
			await get_tree().process_frame
		if game.mode != "play" or game.player.target_id != id:
			return _fail("no physical target " + id)
		_event_caption = ""
		_last_e = Time.get_ticks_msec()
		await _tap(KEY_E)
		_actions += 1
		if game.mode == "details":
			_phase("long_read",{"text":_page()})
			await _tap(KEY_ESCAPE)
		if id == "tower_exit":
			return game.mode == "ending"
		if id.ends_with("_exit"):
			return game.mode == "play" and game.chapter == old + 1
		if game.mode != "play" or game.chapter != old:
			return _fail("wrong chapter while inspecting " + id)
		return await _journal(id)


	func _detours() -> bool:
		if not await _prepare():
			return false
		for c in 5:
			if game.chapter != c:
				return _fail("missing stage")
			if game.player.light_on:
				await _tap(KEY_F)
			for id in DETOURS[c]:
				_action = id
				if not await _approach(id) or not await _activate(id):
					return _fail("missing optional or wrong-choice action " + id)
		return game.mode == "ending" and game.mission_status.ending == "第七个名字" and game.mission.snapshot().route == "direct"


	func exercise(app, ordinary: bool) -> void:
		game = app
		normal = ordinary
		_start_ms = Time.get_ticks_msec()
		var ok := await _play() if normal else await _detours()
		_release()
		if ok and not failed:
			var body := _page()
			var required := ["brief0","brief1","brief2","brief3","brief4","expired","unique"]
			required.append_array(["earlier"] if normal else ["inventory","verification","repaired","direction","dry","wet","local","data"])
			for key in required:
				if not _seen.has(key):
					ok = _fail("case did not run: " + key)
			print("READABILITY_PROOF ", JSON.stringify(_seen))
			print("READABILITY_END ",JSON.stringify({"body":body,"captions":_memory_cues}))
			if game.mode != "ending" or body.is_empty() or _first != 4 or _hold < 6 or _read < 21 or _scrolls < 3:
				ok = _fail("coverage or ending")
		await game._drain_audio()
		if ok and not failed:
			print("STILLWATER_READABILITY_OK ordinary=",normal," walks=",snappedf(_distance,.01),
				" actions=",_actions," journals=",_read," holds=",_hold," scrolls=",_scrolls)
		get_tree().quit(0 if ok and not failed else 2)
