extends Node
## Self-contained archive visit. Owns only a temporary options copy, circuit,
## room projection and optional extra voices, never a checkpoint or recording.
const Circuit := preload("res://scripts/blindwell_circuit.gd")
const Room := preload("res://scripts/blindwell_space.gd")
const Resonance := preload("res://scripts/blindwell_sound.gd")
const START := "blindwell_start"
const RADIO := "LISTENING SHAFT   /   07"
const TITLE := "盲井回路"
const INTRO := """听音井封了三年。岸上来问，第七声为什么总替别人报平安。

井口有两根收声缆，井底有两只回流阀。哪一条线送上岸，哪一条只留在纸上，由你接。

每一级都要分流。通电的一侧会开坡闸，接对的出口会开门。调查两层的中央图纸柜，可以读图和翻看留在井里的纸。

井影只在并线时靠近，不计时。不必听清声音或分辨颜色。可随时回头改线，出口另有确认。此次下井不改写主线、档案或设置。"""
var game
var relay := Circuit.new()
var room := Room.new()
var sound := Resonance.new()
var _prior := {}
var _retired := false
var _upper := true
var _offer := ""
var _confirming := ""


static func open(app) -> void:
	if app.mode!=app.RECORDS or not app.archive.unlocked() or app.session:
		return
	app._set_mode(app.WELL_CARD)
	app.ui.details(RADIO,TITLE,INTRO,true,[[START,"接通井口"],["archive","返回潮汐档案"]])


func _init(app) -> void:
	game=app
	add_child(sound)
	process_physics_priority=1


func spec(_index: int) -> Dictionary:
	return {"title":TITLE,"intro":"先看中央图纸柜，再为两条声缆选择不同的下行井。"}


func begin(_index: int, _saved: Dictionary) -> void:
	_prior=game.options
	game.options=_prior.duplicate(true)
	relay.begin()
	relay.set_paused(true)
	sound.prepare(game.audio)


func build_world(w, info: Dictionary) -> Dictionary:
	return room.build(w,info)


func snapshot() -> Dictionary:
	return {}


func _exit_tree() -> void:
	release()


func release() -> void:
	if _retired:
		return
	_retired=true
	relay.release()
	sound.release()
	if not _prior.is_empty():
		game.options=_prior
		_prior={}
	for key in ["forward","back","left","right","look_left","look_right","look_up","look_down","sprint","crouch","use","log","light"]:
		var action:="sw_"+str(key)
		if InputMap.has_action(action) and Input.is_action_pressed(action):
			Input.action_release(action)
	_offer=""
	_confirming=""


func set_paused(value: bool) -> void:
	relay.set_paused(value)
	if not value:
		_offer=""
		_confirming=""


func sync() -> void:
	if _retired or not game.player or not game.world:
		return
	_upper=game.player.global_position.y>=Room.HEIGHT*.5
	var state:=relay.status(_upper)
	var still: bool=game.options.get("reduced_motion",false)
	room.sync(game.world,state,still)
	sound.configure(game.options.get("night_mode",false))
	game.mission_status=state
	game.ui.gauge.chapter="盲井  /  井影 %d · 2" % state.pressure
	game.ui.gauge.objective=state.objective
	# No chasing enemy in this room. The gauge is pressure, not a deadline.
	game.tension=.4*state.pressure


func sync_audio() -> void:
	if not _retired:
		sound.play("bed")


func _physics_process(_delta: float) -> void:
	if _retired or game.mode!=game.PLAY or game.mission!=self:
		return
	if (game.player.global_position.y>=Room.HEIGHT*.5)!=_upper:
		sync()


func use(id: String) -> void:
	if _retired or game.mode!=game.PLAY or game.mission!=self or id.is_empty():
		return
	if id!=game.player.target_id or not room.near(id,game.player.global_position):
		return
	var reply:=relay.interact(id)
	sync()
	if reply.get("review",false):
		_offer=id
		game._details(RADIO,reply.title,reply.message,game.PLAY,
			[["back","先不接通"],["blindwell_confirm","确认送出"]])
		return
	if reply.get("memo",false):
		game._details(RADIO,reply.title,reply.message,game.PLAY)
		return
	if reply.changed:
		var cue:="cable" if reply.event=="alarm" else "tap"
		if sound.play(cue,game.mission_status.pressure,game.level.targets[id]):
			game.ui.subtitle("〔"+str(Resonance.WORDS[cue])+"〕")
		else:
			game._sound(reply.event)
	else:
		game._sound("locked")
	game.ui.notice(reply.message,5.3)


func _settle() -> void:
	if _offer=="" or game.mode!=game.DETAILS or game._return_to!=game.PLAY:
		return
	var id:=_offer
	_offer=""
	var reply:=relay.confirm(id)
	if not reply.get("finished",false):
		game._resume()
		return
	sync()
	game._set_mode(game.END)
	var cue:="shore" if id==Circuit.SIX else "relief"
	var words: String=reply.message
	if sound.play(cue):
		if game.options.get("subtitles",true):
			words+="\n\n〔"+str(Resonance.WORDS[cue])+"〕"
	else:
		game._sound("end")
	words+="\n\n本次回路已断开，主线和潮汐档案未改变。"
	game.ui.details(RADIO,reply.title,words,false,[["archive","返回潮汐档案"],["blindwell_retry","重新下井"]])


func pause_menu() -> void:
	_offer=""
	_confirming=""
	game.ui.menu(RADIO,"暂停下井",game.mission_status.objective,
		[["resume","继续下井"],["journal","回路图与日志"],["options","设置与辅助功能"],
			["reload","重新下井"],["return","返回潮汐档案"]],false,"并线才会招来井影。停下来读图不会加重。")


func recovery() -> void:
	game._set_mode(game.CAUGHT)
	game.ui.menu(RADIO,"井口断线","可以重新接通，主线记录不会改变。",
		[["blindwell_retry","重新下井"],["archive","返回潮汐档案"]])


func confirm(action: String) -> void:
	if _retired or not action in ["quit","blindwell_retry","archive"]:
		return
	_offer=""
	_confirming=action
	var title: String={"quit":"退出游戏","blindwell_retry":"重新下井","archive":"返回潮汐档案"}[action]
	var back: String=game.CAUGHT if game.mode==game.CAUGHT else game.PAUSE
	game._details(RADIO,title+"？","本次接线、查阅的纸页与临时设置将被放弃。主线和档案不会改变。",back,
		[["back","取消"],[action,title]])


func handle(action: String) -> bool:
	if _retired:
		return true
	match action:
		"blindwell_confirm": _settle()
		"reload","return":
			if game.mode==game.PAUSE:
				confirm("archive" if action=="return" else "blindwell_retry")
		"archive","blindwell_retry":
			if game.mode in [game.END,game.CAUGHT] or (game.mode==game.DETAILS and _confirming==action):
				var app=game
				app._archive_menu()
				if action=="blindwell_retry":
					open(app)
		"quit": return game.mode!=game.DETAILS or _confirming!="quit"
		"back": return false
		"resume","journal","options": return game.mode!=game.PAUSE
		_: return true
	return true
