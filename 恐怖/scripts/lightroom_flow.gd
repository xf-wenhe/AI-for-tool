extends Node
## One visit to the light table. The host owns time, the Keeper, settings
## controls and the shared audio mix. Nothing here owns a profile or save key.
const Glass := preload("res://scripts/lightroom_glass.gd")
const ROOM := "res://assets/world/lightroom.gd"
const TITLE := "留灯房"
const HEADING := "AFTERLIGHT   /   鞋底的海"
const KNOBS := ["light_plate_0", "light_plate_1", "light_plate_2"]
const HANDLE := "light_handle"
const DECISIONS := {"shore":"light_open_shore", "coat":"light_open_coat"}
const RETRY := "light_retry"

var game
var work := Glass.new()
var room
var _prior := {}
var _paused := true
var _closed := false
var _leaving := ""


func attach(host, choice: String) -> void:
	game = host
	work.suspended = true
	_closed = choice != game.LIGHT_VISIT


func spec(_index: int) -> Dictionary:
	return {"title":TITLE, "intro":"沿短线走到左手的三只手轮前。值班日志里有刻纹和逐行读数。"}


func begin(_index: int, _saved: Dictionary) -> void:
	if _closed or not _prior.is_empty():
		return
	_prior = game.options.duplicate(true)
	game.options = _prior.duplicate(true)


func build_world(world, _info: Dictionary) -> Dictionary:
	if _closed or room or _prior.is_empty():
		return {}
	room = game._module(ROOM)
	if not room:
		return {}
	world.add_child(room)
	var plan: Dictionary = room.build(world, work)
	if not plan.get("spawn") is Vector3:
		return {}
	for id in KNOBS + [HANDLE]:
		if not plan.get("stations", {}).has(id) or not plan.get("targets", {}).has(id) or not plan.get("probes", {}).has(id):
			return {}
	return plan


func snapshot() -> Dictionary:
	# In particular, a local finale is not a tower transmission.
	return {}


func _exit_tree() -> void:
	if _closed:
		return
	_closed = true
	work.suspended = true
	if not _prior.is_empty():
		game.options = _prior
		_prior = {}
		# Drop game actions, not the user's bindings or system input state.
		for action in game.Player.KEYS:
			var key := StringName("sw_" + str(action))
			if key not in [&"sw_pause", &"sw_fullscreen"] and Input.is_action_pressed(key):
				Input.action_release(key)


func set_paused(value: bool) -> void:
	if _closed:
		return
	_paused = value
	work.suspended = value
	if not value:
		_leaving = ""
		# Escape, B, the log key and the first preview button all resume here.
		if work.cancel():
			sync()
			game.ui.notice(work.last, 3.2)


func status() -> Dictionary:
	var path: String = work.projection().path
	var objective := "三片都让入口与同一扇门透光"
	var target := ""
	if not path.is_empty():
		target = HANDLE
		objective = "查看把手前的脚印  /  " + ("岸门" if path=="shore" else "衣柜")
	else:
		for n in KNOBS.size():
			var pins := Glass.pins(work.sheet(n))
			if not pins[0] or not (pins[1] or pins[2]):
				target = KNOBS[n]
				break
		if target.is_empty():
			objective = "出口不一致，三片对准同一扇门"
	return {"objective":objective, "target":target, "journal":work.transcript(),
		"preview":work.preview, "result":work.result, "turns":work.turns.duplicate(),
		"paused":_paused, "last":work.last}


func sync() -> void:
	if _closed or not game.player or not room:
		return
	room.sync(work, game.options)
	game.mission_status = status()
	game.ui.gauge.chapter = TITLE + "   /   鞋底的海"
	game.ui.gauge.objective = game.mission_status.objective
	game.tension = 0.


func use(id: String) -> void:
	if _closed or _paused or game.mode!=game.PLAY or game.mission!=self or not work.result.is_empty():
		return
	if id.is_empty() or id!=game.player.target_id or id not in game.level.stations:
		return
	# A mouse turn since the last physics frame may have left a stale prompt.
	game.player.scan()
	if id!=game.player.target_id:
		return
	if id in KNOBS:
		if work.rotate_plate(KNOBS.find(id)):
			sync()
			game._sound("switch" if work.projection().path.is_empty() else "chime")
			game.ui.notice(work.last, 4.2)
	elif id==HANDLE:
		if not work.try_door():
			sync()
			game._sound("locked")
			game.ui.notice(work.last, 4.2)
			return
		sync()
		var opening: Array = Glass.PREVIEW[work.preview]
		game._sound("inspect")
		game._details(HEADING, opening[0], opening[1] + "\n\n松手仍能改转玻璃。确认开门后，本次留灯结束。",
			game.PLAY, [["back","先不决定"], [DECISIONS[work.preview],"确认开门"]])


func _finish(action: String) -> void:
	if game.mode!=game.DETAILS or game._return_to!=game.PLAY or not _paused or not _leaving.is_empty():
		return
	if game.player.target_id!=HANDLE or DECISIONS.get(work.preview,"")!=action:
		return
	# Only the explicitly selected modal action may commit a preview. The host
	# stays paused throughout; confirm rechecks the live glass projection.
	work.suspended = false
	var opened := work.confirm()
	work.suspended = true
	if not opened:
		return
	sync()
	game._set_mode(game.END)
	var text: Array = Glass.ENDINGS[work.result]
	game.ui.details(HEADING, text[0], text[1]+"\n\n留灯房在你身后合拢。主线与潮汐档案未改变。",
		false, [["archive","返回潮汐档案"], [RETRY,"再走一次"]])


func pause_menu() -> void:
	_leaving = ""
	game.ui.menu(HEADING, "暂停留灯", game.mission_status.objective,
		[["resume","继续留灯"], ["journal","读数与日志"], ["options","设置与辅助功能"],
		["reload","重新入室"], ["return","返回潮汐档案"]], false,
		"值班日志列出每片玻璃和每行亮格。无需辨色或听声。")


func recovery() -> void:
	_leaving = ""
	game._set_mode(game.CAUGHT)
	game.ui.menu(HEADING, "灯房熄灭", "重新入室会重置三块玻璃。主线与档案未改变。",
		[[RETRY,"重新入室"], ["archive","返回潮汐档案"]])


func confirm(action: String) -> void:
	if _closed or action not in [RETRY,"archive","quit"]:
		return
	# A window close can replace a door preview. Cancelling that close must
	# never resurrect a pending door, nor leave the handle stuck in preview.
	if not work.preview.is_empty():
		work.suspended = false
		work.cancel()
		work.suspended = _paused
		sync()
	_leaving = action
	var name_: String = {RETRY:"重新入室", "archive":"返回潮汐档案", "quit":"退出游戏"}[action]
	var previous: String = game.CAUGHT if game.mode==game.CAUGHT else game.PAUSE
	game._details(HEADING, name_ + "？", "本次玻璃位置和临时设置将会丢弃。主线和档案不会改写。",
		previous, [["back","取消"], [action,name_]])


func handle(action: String) -> bool:
	if _closed:
		return true
	if action in DECISIONS.values():
		_finish(action)
		return true
	match action:
		"reload","return":
			if game.mode==game.PAUSE:
				confirm(RETRY if action=="reload" else "archive")
		"archive",RETRY:
			if game.mode in [game.END, game.CAUGHT] or (game.mode==game.DETAILS and _leaving==action):
				var host = game
				host._archive_menu()
				if action==RETRY:
					host._decide("lightroom")
		"quit": return game.mode!=game.DETAILS or _leaving!="quit"
		"resume","journal","options": return game.mode!=game.PAUSE
		"back": return false
	return true
