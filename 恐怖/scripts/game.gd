extends Node

# A session owns one world and its entire simulation. UI, settings and audio survive
# chapter changes. No progression is written by the independent practice room.
const Player := preload("res://scripts/player.gd")
const Interface := preload("res://scripts/ui.gd")
const Keyboard := preload("res://scripts/input_binding_editor.gd")
const Keys := preload("res://scripts/input_bindings.gd")
const Arrival := preload("res://scripts/arrival.gd")
const Storage := preload("res://scripts/save_store.gd")
const CaseArchive := preload("res://scripts/case_archive.gd")
const FerryFlow := preload("res://scripts/ferry_controls.gd")
const PrintFlow := preload("res://scripts/echo_controls.gd")
const WellFlow := preload("res://scripts/blindwell_flow.gd")
const Rehearsal := preload("res://scripts/drill.gd")
const RouteText := preload("res://scripts/route_text.gd")
const WORLD := "res://scripts/world.gd"
const MISSION := "res://scripts/missions.gd"
const ENEMY := "res://scripts/stalker.gd"
const NIGHT_WATCH := "res://scripts/stalker_watch.gd"
const SOUND := "res://scripts/audio.gd"

const HELP := """W A S D   移动      鼠标 / 方向键   环视      E / 空格 / 鼠标左键   调查
按住 Shift   奔跑      按住 Ctrl / C   蹲行      F   开关手电
J / Tab   值班日志      Esc   暂停或返回      F11   切换全屏

手柄   /   左摇杆移动，右摇杆转向。A 调查，B 蹲行，LB 奔跑，Y 开关手电。
View 打开日志，Menu 暂停。菜单中用方向键选择，A 确认，B 返回，右摇杆滚动。

把准星对准物件，靠近后按调查键。开启罗盘时，橙针和米数指向下一段路的落点，并非全程。上下箭头提示前方高低。若门被锁，请在日志里找线索。转动错误的机关、脚步和灯光都可能惊动附近的东西。

靠近藏身处按调查键进入，再按调查键或移动离开。体力耗尽时先慢下来。调查记录器可主动保存，重要进展也会自动记录。暂停不会让它继续追你。

初次值班，建议先去岸检站演练。设置中可调节亮度、减少晃动，或开启剧情模式降低追逐压力。

夜间音效可减小音量落差。关闭「抄声者复诵」只会移除模仿脚步、手电和磁带的假回声，不影响剧情线索或追逐警示。

「深夜值守」让抄声者追查规律脚步或回看灯光。在下一次载入章节时开启，关闭立即生效。剧情模式优先。各章应对提示记在值班日志里。"""
const FOOTER := "本作含追逐、明暗变化和突发音效。设置可降低追逐压力与音量落差，但不能消除所有明暗变化。"
const RELEASE := "STILLWATER   /   SIGNAL                                     07"
const HOME := "home"
const PLAY := "play"
const LOADING := "loading"
const PAUSE := "pause"
const CAUGHT := "caught"
const DETAILS := "details"
# Return addresses within DETAILS; these are not new gameplay modes.
const PAUSED_HELP := "paused_help"
const ROUTE_NOTE := "route_note"
const OPTIONS := "settings"
const REBIND := "bindings"
const END := "ending"
const RECORDS := "archive"
const BOOKMARKS := "bookmarks"
const DARKROOM := "darkroom"
const WELL_CARD := "well_card"
const GHOST_CARD := "ghost_card"
const SHIFT_HINT := "本章一次。确认后继续值班，四秒后原地响起敲击声。它可能循声来查，但看见你时不会转头。"
const GROUNDED_BIAS := .015
const GHOST_FLOW := "res://scripts/ghost_station_flow.gd"
const LIGHT_FLOW := "res://scripts/lightroom_flow.gd"
const LIGHT_VISIT := "lightroom_start"

var isolated := false
var mode := ""
var ui
var storage
var options: Dictionary
var session: Node3D
var player
var world
var mission
var stalker
var audio
var chapter := 0
var level := {}
var chapter_info := {}
var mission_status := {}
var checkpoint := {}
var practice := false
var ferry := false
var echoing := false
var blindwell := false
var ghost_station := false
var lightroom := false
var _crossing := FerryFlow.new(self)
var _keyboard := Keyboard.new(self)
# A replay only has this in-memory checkpoint. Never borrow the main slot for it.
var archive: CaseArchive
var replaying := false
var replay_checkpoint := {}
var _pending_ending := {}
var playing_time := 0.0
var tension := 0.0
var _return_to := HOME
var _last_input := -1000
var _chapter_count := 5
var _close_pending := false
var _arrival: Arrival
var _save_error := false
var _pose_fallback := false
var _shift_offered := false
var _shift_line: Label
var _shift_feedback := 0.
var _diagnostic := false
var _walk_campaign := false
var _active_pad := -1
var _watch_active := false


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var args := OS.get_cmdline_user_args()
	_diagnostic = args.has("--check-install")
	_walk_campaign = args.has("--walk-campaign")
	# Standalone test modifiers must never fall through to an ordinary profile.
	var headless := DisplayServer.get_name() == "headless"
	var ghost_probe := false
	var light_probe := false
	for flag: String in args:
		var normalized := flag.to_lower().replace("_","-")
		ghost_probe = ghost_probe or normalized.begins_with("--ghost-after-clear")
		light_probe = light_probe or normalized.begins_with("--lightroom-after-clear")
	if (args.has("--blindwell-after-clear") and (not _walk_campaign or _diagnostic)) \
			or (args.has("--check-menu-focus") and (not headless or not _diagnostic or args.size() != 2)) \
			or (args.has("--check-bindings") and (not headless or not _diagnostic or args.size() != 2)) \
			or (args.has("--check-save-recovery") and (not headless or not _diagnostic or _walk_campaign)) \
			or (args.has("--field-case") and (not headless or not _walk_campaign or args.size() != 2 + int(args.has("--air")))) \
			or (ghost_probe and (not headless or args != PackedStringArray(["--walk-campaign","--ghost-after-clear"]))) \
			or (light_probe and (not headless or args != PackedStringArray(["--walk-campaign","--lightroom-after-clear"]))) \
			or (args.has("--deep-watch") and (not headless or not _walk_campaign or args.size() != 2)):
		printerr("STILLWATER_QA_REFUSED incompatible diagnostic flags")
		_close_pending = true
		get_tree().quit(2)
		return
	isolated = isolated or _diagnostic or _walk_campaign
	get_tree().auto_accept_quit = false
	Player.install_inputs()
	Input.joy_connection_changed.connect(_controller_changed)
	storage = Storage.new(isolated)
	archive = CaseArchive.new(storage.directory)
	options = storage.preferences()
	if not Keys.apply(options.get("bindings")):
		options.erase("bindings")
	checkpoint = storage.checkpoint(_chapter_count)
	ui = Interface.new()
	add_child(ui)
	ui.decision.connect(_decide)
	ui.option_changed.connect(_option_changed)
	audio = _module(SOUND)
	if audio:
		audio.process_mode = Node.PROCESS_MODE_PAUSABLE
		add_child(audio)
		if audio.has_signal("caption"):
			audio.caption.connect(_caption)
	_apply()
	_home()
	if _diagnostic or _walk_campaign:
		call_deferred("_run_diagnostic")


func _module(path: String):
	if not ResourceLoader.exists(path):
		return null
	var script = load(path)
	if script and script.can_instantiate():
		return script.new()
	return null


# These archive rooms own their interaction/ending and their own temporary
# options. Ferry shares their no-save policy but uses a different controller.
func _annex() -> bool:
	return echoing or blindwell or ghost_station or lightroom


func _transient() -> bool:
	return ferry or _annex()


func _notification(what: int) -> void:
	if not is_node_ready() or _close_pending:
		return
	if what in [NOTIFICATION_APPLICATION_FOCUS_IN, NOTIFICATION_APPLICATION_FOCUS_OUT] and is_instance_valid(ui) and ui._navigation:
		ui._navigation.application_focus(what == NOTIFICATION_APPLICATION_FOCUS_IN)
	if what == NOTIFICATION_WM_CLOSE_REQUEST:
		if mode == LOADING:
			_exit()
		elif _annex() and mode != END:
			mission.confirm("quit")
		elif ferry and mode != END:
			_crossing.confirm("quit")
		elif replaying:
			_confirm_discard(true)
		else:
			_exit()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT and not isolated:
		if mode == REBIND:
			_keyboard.lose_focus()
		elif mode == PLAY:
			_pause()
		elif mode == LOADING and _arrival:
			_arrival.pause_on_arrival = true


func _exit() -> void:
	_close_pending = true
	_clear_arrival()
	if mode in [OPTIONS, REBIND] and not _transient():
		storage.save_preferences(options)
	if not isolated:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_set_mode("exiting")
	if _annex():
		_destroy_session()
	await _drain_audio()
	get_tree().quit()


func _drain_audio() -> void:
	if not is_instance_valid(audio):
		return
	# Keep the bus alive while the native mixer retires its handles. Frame deltas can
	# include a long scene build, or run faster than the physical audio device.
	var retiring: Node = audio
	audio = null
	retiring.process_mode = Node.PROCESS_MODE_ALWAYS
	if retiring.has_method("shutdown"):
		retiring.shutdown()
	var deadline := Time.get_ticks_msec() + 330
	while Time.get_ticks_msec() < deadline:
		OS.delay_msec(3)
		await get_tree().process_frame
	retiring.queue_free()
	await get_tree().process_frame


func _set_mode(next: String) -> void:
	_shift_offered = false
	mode = next
	if _annex() and mission:
		if blindwell or ghost_station or lightroom:
			mission.set_paused(next != PLAY)
		else:
			mission.relay.set_paused(next != PLAY)
		mission_status["paused"] = next != PLAY
	var transition := mode in [END, CAUGHT, RECORDS, BOOKMARKS, DARKROOM, WELL_CARD, GHOST_CARD, "exiting"]
	if audio and transition:
		audio.process_mode = Node.PROCESS_MODE_ALWAYS
	get_tree().paused = mode != PLAY and mode != HOME
	if audio and not transition:
		audio.process_mode = Node.PROCESS_MODE_PAUSABLE
	if not isolated:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if mode == PLAY else Input.MOUSE_MODE_VISIBLE


func _destroy_session() -> void:
	_clear_shift_line()
	if session:
		remove_child(session)
		session.queue_free()
	session = null
	player = null
	world = null
	mission = null
	stalker = null
	_watch_active = false
	tension = 0.0
	level = {}
	chapter_info = {}
	mission_status = {}
	if audio:
		audio.set_threat(0.0)
	if _annex():
		if echoing and audio and audio.has_method("set_echo_room"):
			audio.set_echo_room(false)
		echoing = false
		blindwell = false
		ghost_station = false
		lightroom = false
		_apply()
	if ferry:
		ferry = false
		_crossing.disembark()


func _leave_session(next: String) -> void:
	_clear_arrival()
	_destroy_session()
	_set_mode(next)
	practice = false
	replaying = false
	replay_checkpoint = {}
	_pending_ending = {}
	if audio:
		audio.set_menu(true)


func _home() -> void:
	_leave_session(HOME)
	var entries := []
	if not checkpoint.is_empty():
		entries.append(["continue", "继续值班     /     第 %02d 章" % (1 + checkpoint.chapter)])
	if archive.unlocked():
		entries.append(["archive", "潮汐档案     /     重访章节"])
	entries.append_array([["new", "开始新故事"], ["drill", "岸检站演练"], ["help", "操作说明"],
		["options", "设置与辅助功能"], ["quit", "退出游戏"]])
	var notice := "无法写入本机记录，本次进度仅在运行期间保留。" if _save_error else FOOTER
	if storage.protected_keys.has("checkpoint"):
		notice = "检测到新版或无法读取的存档，主线只读。请使用新版或检查文件权限。"
	elif storage.damaged_checkpoint:
		notice = "未找到可恢复的进度，请先备份现有记录。" if checkpoint.is_empty() else "部分主线记录无法读取，已选用可恢复的进度。"
	elif storage.protected_keys.has("preferences"):
		notice = "检测到新版或无法读取的设置，设置变更仅本次有效。"
	ui.menu(RELEASE, "静 默 潮 汐", "北堤断讯十七分钟，空荡的电台又响了。\n船上只有六个人。是谁按响了第七声铃？", entries, true, notice)


func _archive_menu() -> void:
	if not archive.unlocked():
		_home()
		return
	_leave_session(RECORDS)
	ui.details("CASE   /   07", "潮汐档案", archive.summary(), true,
		[["bookmarks", "重访章节"], ["ferry", "背潮渡船"], ["echo", "退影室"],
		["blindwell", "盲井回路"], ["ghost_station", "空站群"], ["lightroom", "留灯房"], ["home", "主菜单"]])


func _bookmarks() -> void:
	if not archive.unlocked():
		_home()
		return
	_set_mode(BOOKMARKS)
	var entries := []
	for index in CaseArchive.CHOICE + 1:
		entries.append(["replay_%d" % index, archive.title(index)])
	entries.append(["archive", "返回潮汐档案"])
	ui.menu("REPLAY   /   07", "重 访 潮 汐", "书签沿用最近一次主线结局之前的决定。\n离开后，重访进度不会保留。", entries, true,
		"重访不覆盖主线。只有主动收录结局，才会将重访中的新发现写进档案。")


func _revisit(index: int) -> void:
	if mode != BOOKMARKS:
		return
	var seed := archive.chapter(index)
	if seed.is_empty():
		_details("CASE   /   07", "书签不可用", "无法恢复该章节。主线记录没有改变。", HOME)
		return
	replaying = true
	replay_checkpoint = seed
	_load_checkpoint()


func _record_replay() -> void:
	if mode != END or not replaying or _pending_ending.is_empty():
		return
	if archive.finish(replay_checkpoint, _pending_ending, playing_time, true):
		_archive_menu()
	else:
		ui.details("CASE   /   07", "未能写入档案", "请检查存储空间和目录权限。主线记录没有改变。", false,
			[["record_replay", "重试收录"], ["home", "放弃并返回主菜单"]])


func _confirm_discard(close: bool) -> void:
	var previous := PAUSE
	if mode in [END, CAUGHT]:
		previous = mode
	elif mode == DETAILS and _return_to in [END, CAUGHT]:
		previous = _return_to
	elif mode in [OPTIONS, REBIND] and not storage.save_preferences(options):
		_save_error = true
	var yes := ["quit", "放弃并退出游戏"] if close else ["discard", "放弃并返回主菜单"]
	var note := "本次重访的进度和新发现将被放弃。主线记录不会改变。"
	if previous == END:
		note = "本次重访的结局和新发现尚未收录。选择取消可返回结局页收录。主线记录不会改变。"
	_details("OFF DUTY   /   07", "结束本次重访？", note, previous, [["back", "取消"], yes])


func _pause() -> void:
	_set_mode(PAUSE)
	if _annex():
		mission.pause_menu()
		return
	if ferry:
		_crossing.pause_menu()
		return
	var entries := [["resume", "继续值班"], ["journal", "值班日志"], ["help", "操作说明"], ["options", "设置与辅助功能"]]
	entries.append(["reload", "重置演练" if practice else "回到最近的记录点"])
	entries.append(["return", "返回主菜单"])
	var footer := "演练不会改写剧情记录。" if practice else "回到记录点会放弃上次保存后的行动。"
	if replaying:
		footer = "重访记录点仅本次有效。返回主菜单后，主线仍在原处。"
	ui.menu("PAUSE   /   " + str(chapter_info.title), "暂停重访" if replaying else "暂停值班",
		mission_status.get("objective", ""), entries, false, footer)


func _resume() -> void:
	_set_mode(PLAY)
	ui.hud()


func _back() -> void:
	if mode == REBIND:
		_keyboard.cancel()
	elif mode == OPTIONS:
		if not _transient() and not storage.save_preferences(options):
			_save_error = true
		if _return_to == HOME:
			_home()
		else:
			_pause()
	elif mode == DETAILS:
		match _return_to:
			PLAY: _resume()
			PAUSE, PAUSED_HELP: _pause()
			ROUTE_NOTE: _orientation(PAUSE)
			END: _show_ending(_pending_ending)
			CAUGHT: _failure_screen()
			_: _home()
	elif mode == PAUSE:
		_resume()
	elif mode == PLAY:
		_pause()
	elif mode in [BOOKMARKS, DARKROOM, WELL_CARD, GHOST_CARD]:
		_archive_menu()
	elif mode == END and _transient():
		_archive_menu()
	elif mode == END and replaying:
		_confirm_discard(false)
	elif mode in [END, RECORDS]:
		_home()


func _details(heading: String, title: String, body: String, return_to: String, choices: Array = []) -> void:
	_return_to = return_to
	_set_mode(DETAILS)
	ui.details(heading, title, body, _return_to == HOME, choices)


func _route_available() -> bool:
	return is_instance_valid(session) and not practice and not _transient() and not RouteText.page(chapter).is_empty()


func _orientation(source: String) -> void:
	var more := "\n\n可选   /   在主线值班日志中留下回声。" + SHIFT_HINT if source == HOME or _can_use_shift_call() else ""
	var local := source == PAUSE and _route_available()
	var choices := [["back", "返回      [ Esc ]"], ["route_text", "当章路线 · 纯文字"]] if local else []
	_details("ORIENTATION   /   01", "操作说明", HELP + more, PAUSED_HELP if local else source, choices)


func _can_use_shift_call() -> bool:
	return not practice and not replaying and not _transient() and is_instance_valid(stalker)


func _start_shift_call() -> void:
	# Only the current journal can make this offer. A delayed button event,
	# a story page or an old session must not spend another chapter's turn.
	if not _shift_offered or mode != DETAILS or _return_to not in [PLAY, PAUSE]:
		return
	if not _can_use_shift_call() or not ui._navigation._focused or not stalker.arm_shift_call():
		return
	_resume()
	_shift_line = ui._text(ui._game, "", 18, Interface.ACCENT)
	_shift_line.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_shift_line.add_theme_stylebox_override("normal", ui._surface(Interface.DARK, Interface.ACCENT))
	ui._locate(_shift_line, 0., 0., 44., 136., 234., 38.)
	_update_shift_call(0.)


func _shift_sound(source: Vector3, owner_actor: Node) -> void:
	if mode != PLAY or owner_actor != stalker or not _can_use_shift_call():
		return
	_shift_feedback = 1.5
	if audio and audio.has_method("play_at"):
		audio.play_at("shift_call", source)


func _clear_shift_line() -> void:
	if _shift_line:
		_shift_line.hide()
		_shift_line.queue_free()
		_shift_line = null
	_shift_feedback = 0.


func _update_shift_call(delta: float) -> void:
	if not _shift_line:
		return
	if stalker.shift_call_left > 0.:
		_shift_line.text = "值班回声   /   %d 秒" % ceili(stalker.shift_call_left)
	elif _shift_feedback > 0.:
		_shift_line.text = "值班回声已响"
		_shift_feedback -= delta
	else:
		_clear_shift_line()


func _journal() -> void:
	var text := "当前任务   /   " + str(mission_status.get("objective", ""))
	var actions := []
	if _can_use_shift_call() and mode in [PLAY, PAUSE]:
		var block: String = stalker.shift_call_block()
		var reason := ""
		match block:
			"":
				reason = SHIFT_HINT
				actions = [["back","返回      [ Esc ]"], ["shift_call","留下值班回声   /   4 秒"]]
			"pending": reason = "还有 %d 秒，合上日志后继续倒数。" % ceili(stalker.shift_call_left)
			"spent": reason = "本章已经用过。"
			"cover": reason = "离开藏身处后才能使用。"
			"entry": reason = "先离开入口，稍后再试。"
			"floor": reason = "站稳后才能使用。"
			"busy": reason = "等周围安静后再试。"
		if not reason.is_empty():
			text += "\n\n值班回声   /   " + reason
	text += "\n\n" + str(mission_status.get("journal", ""))
	if replaying:
		text += "\n\n重访   /   记录点仅本次有效，不会改写主线。"
	if _watch_active and stalker:
		var hint: String = stalker.watch_hint()
		if not hint.is_empty():
			text += "\n\n深夜值守   /   " + hint
	var minutes := "%02d:%02d" % [int(playing_time) / 60, int(playing_time) % 60]
	_details("LOG   /   %s     ·     %s" % [chapter_info.title, minutes], "值班日志", text, mode, actions)
	_shift_offered = not actions.is_empty()


# Keep optional room assets out of startup. Validate the actual archive on
# entry and again before allocating a session; a stale card grants no access.
func _station_card(action: String) -> void:
	if mode == GHOST_CARD and action in ["back","archive"]:
		_archive_menu()
		return
	if session or replaying or not archive.unlocked():
		_home()
		return
	var flow = load(GHOST_FLOW) if ResourceLoader.exists(GHOST_FLOW) else null
	if not flow or not flow.can_instantiate():
		_details("CHECK   /   FILES","空站群无法加载","未能读取巡站记录。主线与档案不受影响。",HOME)
		return
	if mode == RECORDS and action == "ghost_station":
		flow.open(self)
	elif mode == GHOST_CARD and action in flow.LANES:
		_queue_session(0,{},false,false,false,action)


func _temporary_title() -> String:
	if lightroom:
		return "仅本次留灯"
	return "仅本次巡站" if ghost_station else ("仅本次下井" if blindwell else "")


func _decide(action: String) -> void:
	if _close_pending or mode == LOADING:
		return
	if mode == REBIND:
		_keyboard.choose(action)
		return
	if action == "shift_call":
		_start_shift_call()
		return
	if action == "keyboard":
		if mode == OPTIONS and not _transient():
			_keyboard.open()
		return
	if _annex() and mission.handle(action):
		return
	if action == "lightroom":
		_queue_session(0, {}, false, false, false, LIGHT_VISIT)
		return
	if mode == GHOST_CARD or (mode == RECORDS and action == "ghost_station"):
		_station_card(action)
		return
	if action == WellFlow.START:
		if mode == WELL_CARD and not session and archive.unlocked():
			_queue_session(0, {}, false, false, false, action)
		return
	if action in PrintFlow.LANES:
		if mode == DARKROOM and not session and archive.unlocked():
			_queue_session(0, {}, false, false, false, action)
		return
	if _crossing.handle(action):
		return
	match action:
		"echo": PrintFlow.open(self)
		"blindwell": WellFlow.open(self)
		"quit": _exit()
		"back": _back()
		"home":
			if replaying:
				_confirm_discard(false)
			else:
				_home()
		"discard": _home()
		"archive": _archive_menu()
		"bookmarks": _bookmarks()
		"record_replay": _record_replay()
		"replay_0", "replay_1", "replay_2", "replay_3", "replay_4", "replay_5":
			_revisit(int(action.right(1)))
		"new":
			if storage.protected_keys.has("checkpoint"):
				_details("ARCHIVE   /   01", "以只读模式开始？", "本机有新版或无法读取的记录，本次主线进度将不会保存。", HOME,
					[["back", "取消"], ["confirm_new", "仅本次游玩"]])
			elif checkpoint.is_empty() and storage.damaged_checkpoint:
				_details("ARCHIVE   /   01", "未找到可恢复的进度", "已有记录无法读取。开始新故事可能覆盖原文件，请先备份。", HOME,
					[["back", "取消"], ["confirm_new", "开始新故事"]])
			elif checkpoint.is_empty():
				_start(0)
			else:
				_details("ARCHIVE   /   01", "重新开始？", "开始新故事会覆盖之前的剧情记录。\n若只想熟悉操作，岸检站演练不会影响记录。",
					HOME, [["back", "保留记录"], ["confirm_new", "覆盖并开始"]])
		"confirm_new": _start(0)
		"drill": _start(0, {}, true)
		"continue": _load_checkpoint()
		"reload":
			if practice:
				_start(0, {}, true)
			else:
				_load_checkpoint()
		"return":
			var warning := "结束演练，返回主菜单。" if practice else "已保存的记录不会丢失。未保存的行动会被放弃。"
			if replaying:
				_confirm_discard(false)
				return
			_details("OFF DUTY   /   07", "结束本次值班？", warning,
				PAUSE, [["back", "取消"], ["home", "返回主菜单"]])
		"resume": _resume()
		"journal": _journal()
		"help":
			if mode in [HOME, PAUSE]:
				_orientation(mode)
		"route_text":
			if mode == DETAILS and _return_to == PAUSED_HELP and _route_available():
				_details("ROUTE   /   %02d     ·     %s" % [chapter + 1, chapter_info.title],
					"当章路线 · 纯文字", RouteText.page(chapter), ROUTE_NOTE, [["back", "返回操作说明"]])
		"options":
			_return_to = mode
			_set_mode(OPTIONS)
			ui.settings(options, _return_to == HOME, _transient(), _annex(), _temporary_title())


func _controller_changed(device: int, connected: bool) -> void:
	if not connected and _active_pad == device:
		_active_pad = -1
		ui.set_device(false)
		if mode == PLAY:
			_pause()
		elif mode == LOADING and _arrival:
			_arrival.pause_on_arrival = true


func _note_device(event: InputEvent) -> void:
	if (event is InputEventJoypadButton and event.pressed) or (event is InputEventJoypadMotion and absf(event.axis_value) > .37):
		_active_pad = event.device
		ui.set_device(true)
	elif (event is InputEventKey and event.pressed) or (event is InputEventMouseButton and event.pressed) or (event is InputEventMouseMotion and event.screen_relative.length_squared() > 9.):
		_active_pad = -1
		ui.set_device(false)


func _input(event: InputEvent) -> void:
	if _close_pending or not is_node_ready():
		return
	if mode == LOADING:
		if _arrival and event.is_action_pressed("sw_pause"):
			_arrival.pause_on_arrival = true
		get_viewport().set_input_as_handled()
		return
	if mode != PLAY and is_instance_valid(ui) and ui._navigation and ui._navigation.suppress(event):
		get_viewport().set_input_as_handled()
		return
	_note_device(event)
	if mode == REBIND and _keyboard.intercept(event):
		get_viewport().set_input_as_handled()
		return
	if mode != PLAY and event is InputEventJoypadButton and event.is_action_pressed("ui_cancel"):
		if player:
			# B also means crouch in-world. Its menu press must not move the camera.
			player.block_menu_crouch = true
		_back()
		get_viewport().set_input_as_handled()
		return
	if mode != PLAY and ui.menu_input(event):
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("sw_fullscreen"):
		if mode == GHOST_CARD:
			get_viewport().set_input_as_handled()
			return
		_option_changed("fullscreen", not options.fullscreen)
		if mode == OPTIONS:
			ui.settings(options, _return_to == HOME, _transient(), _annex(), _temporary_title())
		elif not _transient():
			storage.save_preferences(options)
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("sw_pause"):
		_back()
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("sw_log") and (mode == PLAY or (mode == DETAILS and _return_to == PLAY)):
		if mode == PLAY:
			_journal()
		else:
			_back()
		get_viewport().set_input_as_handled()
	elif mode == PLAY and event.is_action_pressed("sw_use"):
		var now := Time.get_ticks_msec()
		if now - _last_input > 190:
			_last_input = now
			_use()
		get_viewport().set_input_as_handled()


func _option_changed(key: String, value: Variant) -> void:
	options[key] = value
	_apply()


func _wants_watch() -> bool:
	return options.get("deep_watch", false) and not options.story_mode


func _configure_listener() -> void:
	# A watch can be retired here but must never start partway through a hunt.
	# Keep the preference for next load separate from this session's latch.
	_watch_active = _watch_active and _wants_watch()
	if not _watch_active and options.get("deep_watch", false):
		var ordinary := options.duplicate()
		ordinary.deep_watch = false
		stalker.configure(ordinary)
	else:
		stalker.configure(options)


func _apply() -> void:
	ui.configure(options)
	get_viewport().msaa_3d = Viewport.MSAA_DISABLED if options.performance else Viewport.MSAA_2X
	get_viewport().scaling_3d_scale = .8 if options.performance else 1.0
	if not isolated and DisplayServer.get_name() != "headless":
		var fullscreen := DisplayServer.window_get_mode() in [DisplayServer.WINDOW_MODE_FULLSCREEN, DisplayServer.WINDOW_MODE_EXCLUSIVE_FULLSCREEN]
		if bool(options.fullscreen) != fullscreen:
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN if options.fullscreen else DisplayServer.WINDOW_MODE_WINDOWED)
	if player:
		player.configure(options)
	if world and world.has_method("configure"):
		world.configure(options)
	if _annex() and mission and player:
		mission.sync()
	if stalker and stalker.has_method("configure"):
		_configure_listener()
	if audio:
		audio.set_volume(options.volume)
		audio.set_captions(options.subtitles)
		if audio.has_method("set_night_mode"):
			audio.set_night_mode(options.night_mode)


func _load_checkpoint() -> void:
	if _transient():
		return
	var saved: Dictionary = replay_checkpoint if replaying else checkpoint
	if saved.is_empty():
		_home()
		return
	_start(saved.chapter, saved)


func _start(index: int, saved: Dictionary = {}, tutorial := false, boarding := false, advanced := false) -> void:
	if mode == LOADING or _close_pending or _annex():
		return
	if boarding:
		if replaying or practice or not saved.is_empty() or tutorial or index != 0:
			return
		if not ferry and (mode != RECORDS or not archive.unlocked()):
			return
	elif ferry:
		return
	_queue_session(index, saved, tutorial, boarding, advanced)


func _queue_session(index: int, saved: Dictionary, tutorial: bool, boarding: bool, advanced: bool, print_choice := "") -> void:
	# Reject a stale button or a malformed visit before destroying any session.
	# This single-room annex never accepts a chapter, save, or replay bookmark.
	if print_choice.begins_with("lightroom") and (print_choice != LIGHT_VISIT or mode != RECORDS \
			or index != 0 or not saved.is_empty() or tutorial or boarding or advanced \
			or session or replaying or _close_pending or not archive.unlocked()):
		return
	_set_mode(LOADING)
	_destroy_session()
	_pending_ending = {}
	if DisplayServer.get_name() == "headless":
		# No surface to present or warm up. Build and commit the same session.
		_build_session(index, saved, tutorial, boarding, print_choice)
		if mode == LOADING:
			_admit(saved, advanced, false)
		return
	_arrival = Arrival.new()
	_arrival.prepare(index, saved, tutorial, boarding, advanced, print_choice)
	ui.cover(_arrival)


func _clear_arrival() -> void:
	if _arrival:
		_arrival.hide()
		_arrival.queue_free()
		_arrival = null


func _load_step() -> void:
	if not _arrival or _close_pending:
		return
	var ticket := _arrival
	match ticket.next_step():
		Arrival.Step.BUILD:
			_build_session(ticket.chapter, ticket.saved, ticket.practice, ticket.ferry, ticket.darkroom)
			if _arrival == ticket and mode == LOADING:
				ui.hud()
				ticket.begin_warmup()
		Arrival.Step.ADMIT:
			var pending_pause := ticket.pause_on_arrival or (not isolated and not DisplayServer.window_is_focused())
			_clear_arrival()
			_admit(ticket.saved, ticket.advanced, pending_pause)


func _build_session(index: int, saved: Dictionary, tutorial: bool, boarding: bool, print_choice := "") -> void:
	blindwell = print_choice == WellFlow.START
	ghost_station = print_choice.begins_with("ghost_")
	lightroom = print_choice == LIGHT_VISIT
	echoing = not blindwell and not ghost_station and not lightroom and not print_choice.is_empty()
	ferry = boarding
	practice = tutorial
	chapter = index
	playing_time = float(saved.get("seconds", 0.0))
	session = Node3D.new()
	session.name = "Watch"
	session.process_mode = Node.PROCESS_MODE_PAUSABLE
	add_child(session)
	if tutorial:
		world = Rehearsal.new()
		mission = world
	else:
		world = _module(WORLD)
		if ghost_station or lightroom:
			mission = _module(LIGHT_FLOW if lightroom else GHOST_FLOW)
			if mission:
				mission.attach(self,print_choice)
		elif blindwell:
			mission = WellFlow.new(self)
		elif echoing:
			mission = PrintFlow.new(self, print_choice)
		else:
			mission = _crossing.begin() if ferry else _module(MISSION)
	if world:
		session.add_child(world)
	if mission and mission != world:
		session.add_child(mission)
	if not world or not mission:
		_clear_arrival()
		_destroy_session()
		_details("CHECK   /   FILES", "章节无法加载", "未能读取场景或任务资源。请检查游戏文件是否完整。", HOME)
		return
	if not practice and not _transient():
		_chapter_count = mission.chapter_count()
	chapter_info = mission.spec(index)
	mission.begin(index, saved.get("mission", {}))
	if _annex():
		level = world.build_echo_relay(chapter_info) if echoing else mission.build_world(world, chapter_info)
		if level.is_empty():
			var nameplate: String = chapter_info.title
			_clear_arrival()
			_destroy_session()
			_details("CHECK   /   FILES", nameplate + "无法加载", "未能读取" + nameplate + "。主线与档案不受影响。", HOME)
			return
	else:
		level = world.build_ferry(chapter_info) if ferry else world.build(index, chapter_info)
	player = Player.new()
	player.name = "Keeper"
	session.add_child(player)
	player.footstep.connect(_footstep)
	player.switched_light.connect(_switch_light)
	player.left_cover.connect(_leave_cover)
	player.place(level.spawn, level.get("yaw", 0.))
	player.set_beam(bool(saved.get("lamp", true)), false)
	# Apply shutter state before any pose query. The Listener's initial
	# grace area and route must in turn be based on the final placement.
	_apply()
	_sync(false)
	_pose_fallback = saved.has("pose") and not _restore_pose(saved.pose)
	if not practice and not _transient():
		stalker = _module(NIGHT_WATCH) if _wants_watch() else null
		_watch_active = stalker != null
		if not stalker:
			stalker = _module(ENEMY)
		if stalker:
			session.add_child(stalker)
			stalker.threat.connect(_threat)
			stalker.caught.connect(_caught)
			if stalker.has_signal("cue"):
				stalker.cue.connect(_cue)
			if stalker.has_method("configure"):
				_configure_listener()
			stalker.setup(player, level.get("patrol", []), chapter)
			if _can_use_shift_call():
				var spent = saved.get("shift_call_spent", false)
				stalker.shift_call_spent = spent is bool and spent
				stalker.shift_call_at.connect(_shift_sound.bind(stalker))
			if stalker.has_method("sync_state"):
				stalker.sync_state(mission.snapshot())
	ui.update_hud(player, 0., null)


func _admit(saved: Dictionary, advanced: bool, pending_pause: bool) -> void:
	if audio:
		audio.set_menu(false)
		audio.set_chapter(3 if blindwell else (2 if echoing else chapter))
		if ferry:
			_crossing.ambience(true)
		if audio.has_method("sync_state"):
			audio.sync_state(mission.snapshot())
		if blindwell or ghost_station:
			mission.sync_audio()
		elif echoing and audio.has_method("set_echo_room"):
			audio.set_echo_room(true)
			mission.sync_audio()
	if pending_pause:
		_pause()
	else:
		_resume()
	ui.stamp("")
	ui.subtitle("")
	if _pose_fallback:
		ui.notice("位置记录异常，已从本章入口恢复任务。", 6.5)
	else:
		ui.notice("记录点已恢复   /   " + str(chapter_info.title) if saved.has("pose") else chapter_info.get("intro", ""), 6.5)
	if not practice and not _transient() and not saved.has("pose"):
		# A legacy checkpoint without a pose is a read, not a new chapter.
		if replaying or not saved.has("chapter"):
			_save(false)
	_sound("start")
	if advanced:
		_sound("advance")


func _pose_valid(pose: Variant) -> bool:
	if not pose is Array or pose.size() != 5:
		return false
	for number in pose:
		if not (number is int or number is float) or not is_finite(number) or absf(number) > 5000.0:
			return false
	# Never resume in the catch volume below all five chapter maps.
	return pose[1] >= -32.


func _resume_clear(feet: Vector3) -> bool:
	# Use the Keeper's own collision sweep first: a direct ray can still miss
	# newly registered solids on the same frame the chapter was assembled.
	var hit := KinematicCollision3D.new()
	if not player.test_move(Transform3D(Basis.IDENTITY, feet), Vector3.DOWN * player.floor_snap_length,
			hit, player.safe_margin) or hit.get_normal().y < cos(player.floor_max_angle):
		return false
	# A sweep may recover from inside a wall before it finds a floor. Check
	# the original position too, inset only by the movement contact margin.
	var shape := CapsuleShape3D.new()
	shape.radius = Player.RADIUS - player.safe_margin
	shape.height = Player.LOW_HEIGHT - 2. * player.safe_margin
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = shape
	query.transform = Transform3D(Basis.IDENTITY, feet + Vector3.UP * (Player.LOW_HEIGHT * .5))
	query.collision_mask = player.collision_mask
	query.exclude = [player.get_rid()]
	return player.get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty()


func _restore_pose(pose: Variant) -> bool:
	if not _pose_valid(pose):
		return false
	# The save does not encode stance. A low passage is valid: use the small
	# capsule and let the ordinary headroom check decide whether to stand.
	var feet := Vector3(pose[0], pose[1], pose[2])
	player._change_height(true)
	if not _resume_clear(feet):
		# Saving on the ground lifts feet slightly. Undo that lift only if
		# needed to fit under the ceiling; never search around a blocked gate.
		feet.y -= GROUNDED_BIAS
		if not _resume_clear(feet):
			player._change_height(false)
			return false
	player.place(feet, pose[3], pose[4])
	player._change_height(false)
	if player.crouched:
		player._eye = Player.LOW_EYE
		player.camera.position.y = Player.LOW_EYE
	return true


func _save(announce := true) -> void:
	if practice or _transient() or not session:
		return
	var p: Vector3 = player.global_position
	var pose := [p.x, p.y + GROUNDED_BIAS if player.is_on_floor() else p.y, p.z, player.rotation.y, player.camera.rotation.x]
	var snapshot := {
		"chapter": chapter, "mission": mission.snapshot().duplicate(true),
		"seconds": playing_time, "lamp": player.light_on, "pose": pose
	}
	if replaying:
		replay_checkpoint = snapshot
		if announce:
			ui.stamp("●   本次重访记录点已更新")
		return
	# No write on arming. Only a normal subsequent checkpoint remembers
	# consumption, never the gesture's location or a delayed sound.
	if _can_use_shift_call() and stalker.shift_call_spent:
		snapshot["shift_call_spent"] = true
	checkpoint = snapshot
	_save_error = not storage.save_checkpoint(checkpoint)
	if _save_error:
		var note := "记录只读   /   仅保留本次进度" if storage.protected_keys.has("checkpoint") else "写入失败   /   仅保留本次会话记录"
		ui.stamp(note, 6.)
	elif not archive.remember(checkpoint):
		ui.stamp("记录点已保存   /   档案未能更新", 5.)
	elif announce:
		ui.stamp("●   记录点已保存")


func _sync(with_audio := true) -> void:
	if _annex():
		mission.sync()
		return
	var state: Dictionary = mission.snapshot()
	if with_audio and audio and audio.has_method("sync_state"):
		audio.sync_state(state)
	if world.has_method("sync_state"):
		world.sync_state(state)
	if stalker and stalker.has_method("sync_state"):
		stalker.sync_state(state)
	mission_status = mission.status()
	var label := "演练" if practice else "第 %02d 章" % (chapter + 1)
	var heading := ("重访  " if replaying else "") + label + "     /     " + str(chapter_info.title)
	ui.gauge.chapter = _crossing.title(state) if ferry else heading
	ui.gauge.objective = str(mission_status.get("objective", ""))


func _use() -> void:
	if _annex():
		mission.use(player.target_id)
		return
	if player.hidden_from_enemy:
		player.set_cover(false)
		return
	var id: String = player.target_id
	if id.is_empty():
		return
	if id == "hide" or id.begins_with("hide_"):
		player.set_cover(true)
		ui.notice("屏住呼吸。按 E 或移动离开。", 2.8)
		_sound("hide")
		return
	if id == "save" or id.begins_with("save_"):
		_save()
		_sound("save")
		return
	if chapter == 3 and world.has_method("guard_use"):
		var refusal: String = world.guard_use(id)
		if not refusal.is_empty():
			ui.notice(refusal, 4.5)
			_sound("locked")
			return
	var response: Dictionary = mission.interact(id)
	_sync()
	var cue: String = response.get("event", "inspect")
	_sound(cue)
	if response.has("pattern") and mission.has_method("play_pattern") and audio:
		mission.play_pattern(response.pattern, audio)
	if cue == "alarm" and stalker and stalker.has_method("alert"):
		stalker.alert(player.global_position)
	if response.get("advance", false):
		_advance(response)
		return
	if response.get("checkpoint", false):
		_save()
	var message: String = response.get("message", "")
	if message.length() > 56:
		_details("RECEIVED   /   " + str(chapter_info.title), player.target_label, message, PLAY)
	elif not message.is_empty():
		ui.notice(message, clampf(1.6 + message.length() * .11, 3., 8.5))


func _advance(response: Dictionary) -> void:
	if ferry:
		_crossing.finish(response)
	elif practice:
		_set_mode(END)
		ui.details("DEBRIEF   /   00", "演练结束", "你已经能分辨回声的顺序。海边的电台正在呼叫你。\n\n演练不影响剧情记录。",
			false, [["home", "返回主菜单"]])
	elif chapter + 1 < _chapter_count:
		var carry := {"mission": mission.snapshot().duplicate(true), "seconds": playing_time}
		_start(chapter + 1, carry, false, false, true)
	else:
		# Preserve the last playable checkpoint so other choices remain reachable.
		_show_ending(response)
		_sound("end")


func _show_ending(response: Dictionary) -> void:
	_set_mode(END)
	var title: String = response.get("ending", "静默潮汐")
	var story: String = response.get("ending_text", response.get("message", ""))
	if response.get("event") == "ending" and options.subtitles and audio and audio.has_method("ending_caption"):
		var caption: String = audio.ending_caption()
		if not caption.is_empty():
			story += "\n\n" + caption
	var duration := "%02d:%02d" % [int(playing_time) / 60, int(playing_time) % 60]
	var entries := [["home", "返回主菜单"], ["reload", "重返最后记录点"]]
	if replaying:
		_pending_ending = response.duplicate(true)
		story += "\n\n重访时长   %s     /     收录将保存本次结局与新发现，不会改写主线。直接返回则不收录。" % duration
		entries.append(["record_replay", "收录本次结局"])
	else:
		story += "\n\n值班时长   %s     /     你可以从上次记录点重新选择。" % duration
		if response.get("event") == "ending":
			if storage.protected_keys.has("checkpoint"):
				story += "\n主线处于只读状态，本次结局未写入档案。"
			elif archive.finish(checkpoint, response, playing_time):
				story += "\n已收录至主菜单的「潮汐档案」，可从书签重访。"
			else:
				story += "\n未能写入潮汐档案。你仍可重返记录点。"
	ui.details("END   /   SIGNAL  07", title, story, false, entries)


func _caught() -> void:
	if mode != PLAY:
		return
	_failure_screen()
	_sound("caught")


func _failure_screen() -> void:
	if _annex():
		mission.recovery()
		return
	if ferry:
		_crossing.recovery()
		return
	_set_mode(CAUGHT)
	ui.menu("SIGNAL   /   LOST", "信号中断", "灯光会暴露位置。收起手电、缓步绕行，或寻找能藏身的器材柜。",
		[["reload", "回到最近的记录点"], ["home", "返回主菜单"]])


func _process(delta: float) -> void:
	if mode == LOADING:
		_load_step()
		return
	if mode != PLAY or not player:
		return
	_update_shift_call(delta)
	playing_time += delta
	if player.global_position.y < -32.:
		_caught()
		return
	if ferry:
		_crossing.tick(delta)
	elif chapter == 3 and world.has_method("challenge_tick"):
		_bridge_event(world.challenge_tick(delta, player.global_position))
	var waypoint = null
	if options.wayfinder:
		var target: String = mission_status.get("target", "")
		waypoint = level.get("targets", {}).get(target)
		if waypoint != null and world.has_method("waypoint_for"):
			waypoint = world.waypoint_for(player.global_position, target)
	ui.update_hud(player, tension, waypoint)


func _sound(event: String) -> void:
	if audio and not event.is_empty():
		audio.play_event(event)


func _caption(words: String) -> void:
	if mode == PLAY:
		ui.subtitle(words)


func _cue(event: String) -> void:
	if audio and audio.has_method("play_at") and stalker:
		audio.play_at(event, stalker.global_position)
	else:
		_sound(event)


func _bridge_event(event: Dictionary) -> void:
	if event.is_empty():
		return
	_sound(event.get("cue", ""))
	if not event.get("notice", "").is_empty():
		ui.notice(event.notice, 4.5)
	if event.get("alert", false) and stalker and stalker.has_method("alert"):
		stalker.alert(player.global_position)


func _footstep(weight: float) -> void:
	_sound("sprint" if weight > .6 else "sneak" if weight < .25 else "footstep")
	if mode == PLAY and chapter == 3 and world.has_method("challenge_step"):
		_bridge_event(world.challenge_step(player.global_position, weight))


func _leave_cover() -> void:
	ui.notice("已离开藏身处", 1.35)
	_sound("hide")


func _switch_light(_enabled: bool) -> void:
	_sound("lamp")


func _threat(amount: float) -> void:
	tension = clampf(amount, .0, 1.)
	if audio:
		audio.set_threat(tension)


func _run_diagnostic() -> void:
	var path := "res://scripts/walk_campaign.gd" if _walk_campaign else "res://scripts/install_check.gd"
	if _walk_campaign and OS.get_cmdline_user_args().has("--deep-watch"):
		path = "res://scripts/deep_walk.gd"
	elif _walk_campaign and OS.get_cmdline_user_args().has("--field-case"):
		path = "res://scripts/field_case_walk.gd"
	elif _walk_campaign and OS.get_cmdline_user_args().has("--ghost-after-clear"):
		path = "res://scripts/ghost_station_after_clear.gd"
	elif _walk_campaign and OS.get_cmdline_user_args().has("--lightroom-after-clear"):
		path = "res://scripts/lightroom_after_clear.gd"
	var test = _module(path)
	if not test:
		push_error("Installation diagnostic missing.")
		get_tree().quit(2)
		return
	test.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(test)
	test.run(self)
