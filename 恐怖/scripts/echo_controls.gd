extends Node
## 退影室: an independent archive puzzle. No access to profile files, campaign
## progression, input history, hardware cameras, microphones or network.
const Print := preload("res://scripts/echo_relay.gd")
const LANES := ["echo_timed","echo_assist","echo_manual"]
const TITLE := "退影室"
const RADIO := "DARKROOM   /   17"
const INTRO := """独自一人，怎样同时按下相隔两条走廊的闸？

到中央退影机按 E 开始，走到一侧扣闸。让刚才的自己替你留在那里，再走到另一侧合闸。完成后从中央离开。

十七秒留影：计时挑战。辅助留影：不限录制时间，循环保留最后十七秒，回声会停在终帧。
两种留影只在内存中暂存角色在游戏内的脚步位置和扣闸时刻，不录音、不录像、不使用设备摄像头。合闸或离开即清空。

机械锁存：不留轨迹，也不计时。两侧依次扣闸，出口和结局相同。三种玩法都不写入主线、设置或档案。"""
var game
var relay := Print.new()
var entry := ""
var _prior := {}
var _released := false


static func open(app) -> void:
	if app.mode != app.RECORDS or not app.archive.unlocked() or app.session:
		return
	app._set_mode(app.DARKROOM)
	app.ui.details(RADIO, TITLE, INTRO, true, [
		["echo_timed","十七秒留影"],["echo_assist","辅助留影"],
		["echo_manual","机械锁存 · 无轨迹"],["archive","返回档案"]])


func _init(app, choice: String) -> void:
	game = app
	entry = choice
	process_physics_priority = 1


func spec(_index: int) -> Dictionary:
	return {"title":TITLE,"intro":"按 E 启动中央退影机，到任意一侧扣闸。详情见日志。"}


func begin(_index: int, _saved: Dictionary) -> void:
	_prior = game.options
	game.options = _prior.duplicate(true)
	relay.begin(entry == "echo_assist", entry != "echo_manual")
	relay.set_paused(true)


func release() -> void:
	if _released:
		return
	_released = true
	relay.release()
	if not _prior.is_empty():
		game.options = _prior
		_prior = {}


func _exit_tree() -> void:
	release()


func snapshot() -> Dictionary:
	# No sampled positions, chapter or campaign information in the sound bus.
	return {}


func sync() -> void:
	if _released:
		return
	var state := relay.status()
	# The model latches manual mechanics on first E; label the initial console
	# with the already chosen no-path mode even before this first interaction.
	if not state.record_path:
		state.manual = true
	game.world.sync_echo(state,relay.projection(game.options.reduced_motion))
	# While making a take, both sides are legal. Guide the player along the
	# chosen corridor instead of suggesting that only the west station works.
	if state.phase == "take" and not state.target.is_empty() and game.player.global_position.x > .2:
		state.target = Print.EAST
	game.mission_status = state
	game.ui.gauge.chapter = state.timer if not state.timer.is_empty() else "实验  /  退影室"
	game.ui.gauge.objective = state.objective


func _physics_process(delta: float) -> void:
	if _released or game.mode != game.PLAY or game.mission != self:
		return
	var at: Vector3 = game.player.global_position
	var event := relay.tick(delta,at,game.world.echo_zone(at))
	sync()
	if not event.is_empty():
		_feedback(event)


func use(id: String) -> void:
	if _released or game.mode != game.PLAY or id.is_empty():
		return
	var at: Vector3 = game.player.global_position
	relay.tick(0.,at,game.world.echo_zone(at))
	var reply := relay.interact(id)
	sync()
	_feedback(reply)


func sync_audio() -> void:
	# Mixer receives event state only. No coordinates or sample buffers.
	if game.audio and game.audio.has_method("sync_echo"):
		var state: Dictionary = game.mission_status
		game.audio.sync_echo({"phase":state.phase, "manual":state.manual, "source":state.source, "pressed":state.pressed})


func _feedback(reply: Dictionary) -> void:
	sync_audio()
	game._sound(reply.get("event",""))
	if reply.get("finished",false):
		game._set_mode(game.END)
		var line: String = reply.message + "\n\n门在背后合上。两边的闸都扣着。\n\n本次退影已清空，主线和潮汐档案未改变。"
		game.ui.details(RADIO,"门外的人",line,false,[["archive","返回潮汐档案"],["echo_restart","换一种玩法"]])
	elif not reply.get("message","").is_empty():
		game.ui.notice(reply.message,4.35)


func pause_menu() -> void:
	var state := relay.status()
	var rows := [["resume","继续退影"],["journal","操作与日志"],["options","设置与辅助功能"]]
	if not state.gate_open:
		if not state.manual and state.record_path:
			rows.append(["echo_slow","关闭不限时辅助" if state.assist else "开启不限时辅助"])
		if state.record_path:
			rows.append(["echo_erase","清空轨迹，改用机械锁存"])
	rows.append_array([["reload","重新选择玩法"],["return","返回潮汐档案"]])
	game.ui.menu(RADIO,"暂停退影",state.objective,rows,false,"暂停时不计时。设置仅本次有效，离开后清空轨迹。")


func recovery() -> void:
	game._set_mode(game.CAUGHT)
	game.ui.menu(RADIO,"影像中断","可以重新选择玩法。主线记录不会改变。",
		[["echo_restart","重新选择玩法"],["archive","返回潮汐档案"]])


func confirm(action: String) -> void:
	var titles := {"quit":"退出游戏","echo_restart":"重新选择玩法","archive":"返回潮汐档案","echo_mechanical":"改用机械锁存"}
	var back: String = game.CAUGHT if game.mode == game.CAUGHT else game.PAUSE
	var line := "本次轨迹、进度与临时设置将被放弃。主线和潮汐档案不会改变。"
	if action=="echo_mechanical":
		line = "清空本卷。已经扣下的闸仍会保持，接下来可不计时完成。重新选择玩法才能再次留影。"
	game._details(RADIO,titles[action]+"？",line,back,[["back","取消"],[action,titles[action]]])


func handle(action: String) -> bool:
	match action:
		"echo_slow":
			if game.mode == game.PAUSE:
				relay.set_assist(not relay.status().assist)
				sync()
				pause_menu()
		"echo_erase":
			if game.mode == game.PAUSE:
				confirm("echo_mechanical")
		"echo_mechanical":
			if game.mode == game.DETAILS:
				relay.set_record_path(false)
				sync()
				sync_audio()
				game._pause()
		"reload": confirm("echo_restart")
		"return": confirm("archive")
		"archive","echo_restart":
			if game.mode in [game.END,game.DETAILS,game.CAUGHT]:
				var app = game
				app._archive_menu()
				if action=="echo_restart":
					open(app)
		"quit","back","resume","journal","options":
			return false
		_:
			# Disallow stale main, replay and ferry actions during a print.
			return true
	return true

