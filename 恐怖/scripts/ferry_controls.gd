extends RefCounted
## A one-session story launched from a completed-case shelf. This controller
## never writes a save, an archive entry, a tide preference or a campaign flag.
## Menu actions return true when handled so no main-story fallback can run.
const Mission := preload("res://scripts/ferry_mission.gd")
const CROSSING := "番外  /  背潮渡船"
var game
var _prior_options := {}


func _init(application) -> void:
	game = application


func begin() -> Node:
	_prior_options = game.options
	game.options = _prior_options.duplicate(true)
	return Mission.new()


func ambience(enabled: bool) -> void:
	if game.audio and game.audio.has_method("set_ferry"):
		game.audio.set_ferry(enabled)


func disembark() -> void:
	ambience(false)
	if not _prior_options.is_empty():
		game.options = _prior_options
		_prior_options = {}
		game._apply()


func title(state: Dictionary) -> String:
	if not state.phone:
		return CROSSING
	var wet := "西舷有水" if state.tide == "west" else "东舷有水"
	if state.warning:
		wet = "即将换舷"
	elif state.hold:
		wet = "固定 · " + wet
	return CROSSING + "   /   " + wet


func tick(delta: float) -> void:
	var zone: String = game.world.tide_zone(game.player.global_position)
	var change: Dictionary = game.mission.tick(delta, zone)
	if not change.get("changed",false):
		return
	game._sync()
	if not change.get("event","").is_empty():
		game._sound(change.event)
	if not change.get("message","").is_empty():
		game.ui.notice(change.message, 4.5)


func pause_menu() -> void:
	var hold: bool = game.mission_status.tide_hold
	var options := [["resume","继续登船"],["journal","值班日志"],["help","操作说明"],["options","设置与辅助功能"],
		["tide", "恢复潮汐" if hold else "固定当前潮向"],["reload","重开渡船"],["return","返回潮汐档案"]]
	var footer := "潮向已固定" if hold else "潮水每二十四秒换舷"
	game.ui.menu("PAUSE   /   背潮渡船", "船上暂停", game.mission_status.objective, options, false,
		footer + "。番外进度与设置仅本次有效。")


func confirm(next: String) -> void:
	var choices := {"quit":"退出游戏", "ferry_reset":"重开渡船", "archive":"返回潮汐档案"}
	var back: String = game.CAUGHT if game.mode == game.CAUGHT else game.PAUSE
	game._details("FERRY   /   07", choices[next] + "？", "本次登船的进度和临时设置将被放弃。主线、章节书签和档案都不会改变。",
		back, [["back","取消"],[next,choices[next]]])


func finish(response: Dictionary) -> void:
	game._set_mode(game.END)
	var story: String = response.ending_text
	if game.options.subtitles and game.audio and game.audio.has_method("ending_caption"):
		var transcript: String = game.audio.ending_caption()
		if not transcript.is_empty():
			story += "\n\n" + transcript
	story += "\n\n番外   /   这次航行不会写入主线或档案。"
	game.ui.details("FERRY   /   背潮渡船", response.ending, story, false,
		[["archive","返回潮汐档案"],["ferry_reset","重开渡船"]])


func recovery() -> void:
	game._set_mode(game.CAUGHT)
	game.ui.menu("FERRY   /   07", "航路中断", "可从船尾重新登船，不影响主线。",
		[["ferry_reset","重开渡船"],["archive","返回潮汐档案"]])


func handle(action: String) -> bool:
	if action == "ferry":
		if game.mode == game.RECORDS and game.archive.unlocked() and not game.session:
			game._start(0, {}, false, true)
		return true
	if not game.ferry:
		return false
	match action:
		"help":
			game._details("FERRY   /   07", "渡船操作",
				"W A S D 或左摇杆移动，鼠标或右摇杆转向。按 E 调查，按 F 控制手电。J 或手柄 View 查日志，Esc 或 Menu 打开暂停。\n\n接听船尾电话后，海水会在两侧甲板交替上涨。你可以从暂停菜单固定潮向，也可绕行不涉水的中桥。\n\n换舷前四秒抬头看左上角的提示。暂停、日志和阅读长记录时，潮水不会继续涨落。\n\n设置只对这次登船生效。主线和潮汐档案不会改变。",
				game.PAUSE)
		"tide":
			if game.mode == game.PAUSE:
				game.mission.set_tide_hold(not game.mission_status.tide_hold)
				game._sync()
				game._pause()
		"reload": confirm("ferry_reset")
		"return": confirm("archive")
		"ferry_reset":
			if game.mode in [game.END,game.DETAILS,game.CAUGHT]:
				game._start(0, {}, false, true)
		"archive":
			if game.mode in [game.END,game.DETAILS,game.CAUGHT]:
				game._archive_menu()
		"quit","back","resume","journal","options":
			return false
		_:
			# A stale story/record/revisit button must not select a main slot.
			return true
	return true
