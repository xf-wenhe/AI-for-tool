extends Node
## 空站群 / four unmanned gauges. A private archive excursion: no main
## mission instance, replay slot, uploaded recording or save file belongs here.
const Station := preload("res://assets/world/ghost_station.gd")
const SOUND := "res://scripts/ghost_station_sound.gd"
const TITLE := "空站群"
const RADIO := "UNMANNED   /   04"
const CARD := "ghost_card"
const START := "ghost_start"
const LANES := [START,"ghost_shift_2","ghost_shift_3","ghost_shift_4"]
const WATCHES := ["初更","二更","三更","四更"]
const SIDES := [1,3,0,2]
const MARKS := ["雾环","主灯","双叉"]
const DECISIONS := ["ghost_confirm_lamp","ghost_confirm_screen"]
const PLATES := [
	"南站的雾笛已经灌满了水。铜尺背后刻着一句话：不要数人。",
	"东站的雨量筒里压着半张值班单。墨水还没有干。",
	"北站系着一只瘪掉的气球。线的另一头，系在倒影里。",
	"西站的湿雨衣有两层袖口。里层沾着中塔的黑玻璃粉。"
]
const INTRO := """四个潮位站一夜之间都空了。值班单上却多出一栏，字是从纸背写进来的。

「看塔，也看水。替我查一查，是哪间屋子带走了一件东西。」

沿栈桥走访四座棚屋，瞄准窗前铜尺调查。对照上排塔身和下排倒影，找出少了一件的那一站。经斜桥上中塔，在方位盘报出它的方向，再看两座灯台。

每一更的倒影不同。不计时、不靠辨色或听声；读数会记在本次日志。离开即清空，不改写主线或档案。"""
const FINALS := [
	"我把灯留给下一班。天亮前，海面下的四扇门依次推开。有人走进我那一间，脱下湿外套，把灯又拧亮了一格。",
	"我把遮片放到底。海面暗下去的一刻，玻璃里的人先走了。等它的脚步走远，我才敢开门。门把手上搭着我的干外套。"
]
var game
var room := Station.new()
var acoustic
var watch := 0
var result := ""
var _prior := {}
var _retired := false
var _paused := true
var _hub := false
var _readings := {}
var _bearing := ""
var _offer := ""
var _confirming := ""


static func open(host) -> void:
	if host.mode!=host.RECORDS or host.session or host.replaying or not host.archive.unlocked():
		return
	var choices := []
	for i in LANES.size():
		choices.append([LANES[i],WATCHES[i]+"巡站"])
	choices.append(["archive","返回潮汐档案"])
	host._set_mode(CARD)
	host.ui.details(RADIO,TITLE,INTRO,true,choices)


func attach(host, choice: String) -> void:
	game = host
	watch = LANES.find(choice)
	process_physics_priority = 1


func spec(_index: int) -> Dictionary:
	return {"title":TITLE,"intro":"先在南站瞄准窗前铜尺调查。每座棚里都能看到塔，也能看到它的倒影。"}


func begin(_index: int, _saved: Dictionary) -> void:
	if _retired or not _prior.is_empty():
		return
	_prior = game.options.duplicate(true)
	game.options = _prior.duplicate(true)


func build_world(world, info: Dictionary) -> Dictionary:
	if _retired or watch<0 or watch>=SIDES.size():
		return {}
	var request := info.duplicate(true)
	request.omission = SIDES[watch]
	var plan: Dictionary = room.build(world,request)
	if plan.is_empty() or Station.HUB_TARGET in plan.stations or Station.HUB_TARGET not in plan.targets:
		return {}
	for id in Station.SITES+Station.BEARINGS+Station.ENDS:
		if not plan.stations.has(id) or not plan.targets.has(id) or not plan.probes.has(id):
			return {}
	return plan


func snapshot() -> Dictionary:
	# Not the campaign, never pass a location, answer or ending to its mixer.
	return {}


func sync_audio() -> void:
	if _retired or acoustic or not game.audio:
		return
	acoustic = game._module(SOUND)
	if acoustic:
		acoustic.attach(game,self,game.level.targets)


func set_paused(value: bool) -> void:
	if _retired:
		return
	_paused = value
	if acoustic:
		acoustic.scene_mode(game.mode)
	if not value:
		_confirming = ""
		if not _offer.is_empty():
			_offer = ""
			sync()


func _exit_tree() -> void:
	release()


func release() -> void:
	if _retired:
		return
	_retired = true
	if is_instance_valid(acoustic):
		acoustic.dispose()
	if not _prior.is_empty():
		game.options = _prior
		_prior = {}
		for name_ in ["forward","back","left","right","sprint","crouch","look_up","look_down","look_left","look_right","light","use","log"]:
			var action := StringName("sw_"+str(name_))
			if InputMap.has_action(action) and Input.is_action_pressed(action):
				Input.action_release(action)
	_offer = ""
	_confirming = ""
	_readings.clear()
	_bearing = ""
	result = ""


# A complete, ordered upper register and a lower register missing at most
# one mark. Neither the requested shift nor the world seed is an answer.
static func valid_reading(sample: Dictionary) -> bool:
	if sample.get("direct")!=MARKS or not sample.get("reflection") is Array:
		return false
	var lower: Array = sample.reflection
	if lower.size() not in [2,3]:
		return false
	var last := -1
	for mark in lower:
		var index := MARKS.find(mark)
		if index<=last:
			return false
		last = index
	return sample.get("caption","")=="塔上　%s\n倒影　%s"%[" · ".join(MARKS)," · ".join(lower)]


func _answer() -> String:
	if _readings.size()!=4:
		return ""
	var answer := ""
	for i in 4:
		var sample: Dictionary = _readings.get(Station.SITES[i],{})
		if not valid_reading(sample):
			return ""
		if sample.reflection.size()==2:
			if not answer.is_empty():
				return ""
			answer = Station.BEARINGS[i]
	return answer


func _objective() -> String:
	if _readings.size()<4:
		return "瞄准四站窗前铜尺，核对塔身与倒影   %d / 4"%_readings.size()
	if not _bearing.is_empty():
		return "到中塔两座灯台前，选择留灯或遮灯"
	if _hub:
		return "在方位盘报出倒影缺了一件的站"
	return "从角台斜桥上中塔，对照日志报位"


func _target() -> String:
	for id: String in Station.SITES:
		if not _readings.has(id):
			return id
	# Never point at the solution or favour one of the two lamp outcomes.
	return "" if _hub else Station.HUB_TARGET


func _journal() -> String:
	var rows := ["每站的塔身应有三件：雾环、主灯、双叉。哪一站的倒影只剩两件？"]
	for i in 4:
		var sample: Dictionary = _readings.get(Station.SITES[i],{})
		if sample.is_empty():
			rows.append(Station.SIDES[i]+"站   /   待测")
		else:
			rows.append(Station.SIDES[i]+"站\n"+sample.caption+"\n"+PLATES[i])
	if _bearing.is_empty():
		rows.append("四站均可重读。沿角台斜桥上中塔，环绕中央方位盘，调查对应站的铜鼓。报错方位可以重试。")
	else:
		rows.append("报位已核准   /   "+Station.SIDES[Station.BEARINGS.find(_bearing)]+"站\n中塔北侧有两座灯台。预览不会落定，确认前仍可改选。")
	return "\n\n".join(rows)


func status() -> Dictionary:
	return {"readings":_readings.duplicate(true),"bearing":_bearing,"preview":_offer,
		"paused":_paused,"target":_target(),"objective":_objective(),"journal":_journal()}


func sync() -> void:
	if _retired or not game.player or not game.world:
		return
	_hub = room.at_hub(game.player.global_position)
	var state := status()
	room.sync(game.world,state)
	if acoustic:
		acoustic.apply_options(game.options)
	game.mission_status = state
	game.ui.gauge.chapter = TITLE+"   /   "+WATCHES[watch]
	game.ui.gauge.objective = state.objective
	game.tension = 0.


func _physics_process(_delta: float) -> void:
	if _retired or _paused or game.mode!=game.PLAY or game.mission!=self:
		return
	if _readings.size()==4 and room.at_hub(game.player.global_position)!=_hub:
		sync()


func _locked(text: String) -> void:
	game._sound("locked")
	game.ui.notice(text,4.5)


func _read(id: String) -> void:
	var omit: Array[RID] = [game.player.get_rid()]
	# The station checks 18 optical targets and four interior gaps, only
	# on demand. If a ray is occluded, keep all previous readings intact.
	var sample: Dictionary = room.survey(game.world,id,omit)
	if not valid_reading(sample):
		_locked("铜尺上还有雾。请对准刻线再读一次，原读数未改。")
		return
	var previous: Dictionary = _readings.get(id,{})
	_readings[id] = sample.duplicate(true)
	if _readings.size()==4 and _answer().is_empty():
		if previous.is_empty():
			_readings.erase(id)
		else:
			_readings[id] = previous
		_locked("两排读数无法核对。请再看一次铜尺。")
		return
	sync()
	var caption: String = acoustic.cue(id) if acoustic else ""
	if not caption.is_empty() and game.options.subtitles:
		game.ui.subtitle("〔"+caption+"〕")
	game.ui.notice(Station.SIDES[Station.SITES.find(id)]+"站   /   "+sample.caption,5.6)


func _report(id: String) -> void:
	var answer := _answer()
	if answer.is_empty():
		_locked("四站的铜尺都要读过，方位盘才会接通。")
	elif id!=answer:
		_locked("这不是缺影的站。读数仍在日志里，可绕到另一侧重报。")
	else:
		_bearing = id
		sync()
		game._sound("switch")
		game.ui.notice("铜鼓应了一声。去中塔北侧，看看两座灯台。",4.8)


func use(id: String) -> void:
	if _retired or _paused or game.mode!=game.PLAY or game.mission!=self or not result.is_empty():
		return
	if id.is_empty() or id not in game.level.stations or id!=game.player.target_id:
		return
	if not room.near(id,game.player.global_position):
		return
	if id in Station.SITES:
		_read(id)
	elif id in Station.BEARINGS:
		_report(id)
	elif id in Station.ENDS:
		if _bearing.is_empty() or _bearing!=_answer():
			_locked("先读完四站铜尺，再到中塔方位盘报位。")
			return
		_offer = id
		sync()
		var index := Station.ENDS.find(id)
		var lamp := "留灯" if index==0 else "遮灯"
		var question := "把光留给下一班，哪怕他不从栈桥上来？" if index==0 else "合上遮片，让玻璃里的影子先走？"
		game._details(RADIO,lamp+"？",question+"\n\n确认后结束本次巡站。主线与档案不受影响。",game.PLAY,
			[["back","先不决定"],[DECISIONS[index],"确认"+lamp]])


func _finish(action: String) -> void:
	if _offer not in Station.ENDS or game.mode!=game.DETAILS or game._return_to!=game.PLAY:
		return
	var index := Station.ENDS.find(_offer)
	if action!=DECISIONS[index] or not result.is_empty() or not _paused or _bearing!=_answer():
		return
	if game.player.target_id!=_offer or not room.near(_offer,game.player.global_position):
		return
	result = _offer
	_offer = ""
	sync()
	game._set_mode(game.END)
	var words: String = FINALS[index]
	var caption: String = acoustic.cue(result) if acoustic else ""
	if not caption.is_empty() and game.options.subtitles:
		words+="\n\n〔"+caption+"〕"
	words+="\n\n本次巡站到此为止。读数只留在那一更，主线和档案未改变。"
	game.ui.details(RADIO,"留灯" if index==0 else "遮灯",words,false,[["archive","返回潮汐档案"],["ghost_retry","重选班次"]])


func pause_menu() -> void:
	_offer = ""
	_confirming = ""
	sync()
	game.ui.menu(RADIO,"暂停巡站",game.mission_status.objective,
		[["resume","继续巡站"],["journal","读数与日志"],["options","设置与辅助功能"],
		["reload","重选班次"],["return","返回潮汐档案"]],false,"日志保留本次读数。无需听清声音或分辨颜色。")


func recovery() -> void:
	game._set_mode(game.CAUGHT)
	game.ui.menu(RADIO,"栈桥中断","可以从南站重新出发。主线和档案未改变。",
		[["ghost_retry","重选班次"],["archive","返回潮汐档案"]])


func confirm(action: String) -> void:
	if _retired or action not in ["ghost_retry","archive","quit"]:
		return
	_offer = ""
	_confirming = action
	var title: String = {"ghost_retry":"重选班次","archive":"返回潮汐档案","quit":"退出游戏"}[action]
	var previous: String = game.CAUGHT if game.mode==game.CAUGHT else game.PAUSE
	game._details(RADIO,title+"？","将放弃本次读数和临时设置。主线、档案与原有设置不会改变。",previous,
		[["back","取消"],[action,title]])


func handle(action: String) -> bool:
	if _retired:
		return true
	match action:
		"ghost_confirm_lamp","ghost_confirm_screen": _finish(action)
		"reload","return":
			if game.mode==game.PAUSE:
				confirm("ghost_retry" if action=="reload" else "archive")
		"archive","ghost_retry":
			if game.mode in [game.END,game.CAUGHT] or (game.mode==game.DETAILS and _confirming==action):
				var app = game
				app._archive_menu()
				if action=="ghost_retry":
					open(app)
		"quit": return game.mode!=game.DETAILS or _confirming!="quit"
		"resume","journal","options": return game.mode!=game.PAUSE
		"back": return false
		_: return true
	return true
