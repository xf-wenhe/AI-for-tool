extends "res://scripts/walk_campaign.gd"
## QA only: --headless --fixed-fps 60 -- --walk-campaign --field-case [--air]
## Use the actual keyboard, gameplay rays and pause journals.
## No setters for the avatar, world, mission, preferences or saved data.
const PARTS := ["badge_hook","badge_cuff","badge_rim","badge_die"]
const L := "badge_left"
const P := "badge_press"
const R := "badge_right"
const NOTE := "空工牌　/　私记"
const INK := "林岚已归"
const LOCATIONS := [
	[Vector3(0,0,13),Vector3(10.6,0,13)],
	[Vector3(-17,0,14),Vector3(-17,0,0)],
	[Vector3(10.57,0,0),Vector3(44.5,0,0)],
	[Vector3(0,0,31),Vector3(30,0,32),Vector3(30,0,28),Vector3(30,6.6,8),Vector3(30,6.6,2)]
]
const TERMS := ["吊场的空钩","横廊的腕带","井栏的拓纸","高架的验印窗"]
const SURVEY := [
	[P,"吊绳",true], [P,"卡住",false], [L,"缺口在左",false], [L,"缺口在上",false],
	[P,"纸却还是白",false], [R,"凸钉朝纸",false], [P,INK,true],
	[L,"留位",false], [R,"退牌",false], [R,"收回手",false], [P,"未落印",false],
	[L,"留位",false], [P,"挂回待归钩",true], [R,"退牌",false], [P,"见人再交班",true],
	[R,"取回",false], [P,"空牌已取回",true]
]
var _touched := {}
var _chapters := {}
var _case_actions := 0
var _case_saves := 0
var _no_writes := 0
var _readbacks := 0
var _sealed := false
var _device_count := {}
var _snapshots := {}
var _chosen := ""
var _trial := false
var _surfaces := 0
var _captions: Array[String] = []


func _menu(label: String) -> bool:
	for i in 22:
		await get_tree().process_frame
		var item := get_viewport().gui_get_focus_owner()
		if item is Button and item.is_visible_in_tree() and item.text.contains(label) and not item.disabled:
			await _tap(KEY_ENTER)
			return true
		await _tap(KEY_DOWN)
	return _fail("menu option missing: "+label)


func _prepare() -> bool:
	var dir: String = game.storage.directory
	if not game.isolated or not dir.begins_with("user://qa/session_%d_"%OS.get_process_id()) or not DirAccess.get_files_at(dir).is_empty() or not game.checkpoint.is_empty():
		return _fail("field case requires an isolated unused profile")
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(dir))
	await get_tree().process_frame
	if game.mode!="home" or not await _menu("设置与辅助功能") or game.mode!="settings":
		return _fail("not on settings")
	if not get_viewport().gui_get_focus_owner() is HSlider:
		return _fail("volume slider not focused")
	for i in 100:
		if game.options.volume<=0.:
			break
		await _tap(KEY_LEFT)
	if not normal and not await _menu("剧情模式"):
		return false
	await _tap(KEY_ESCAPE)
	var prefs: Dictionary = game.storage.preferences()
	var bus := AudioServer.get_bus_index(game.audio._bus)
	if prefs.volume!=0. or not prefs.subtitles or prefs.deep_watch or prefs.story_mode==normal or bus<=0 or not AudioServer.is_bus_mute(bus):
		return _fail("in-game mute or difficulty mismatch")
	game.audio.caption.connect(_hear)
	_phase("field_begin",{"ordinary":normal,"volume":prefs.volume,"caption":prefs.subtitles})
	if not await _menu("开始新故事"):
		return false
	await _wait_for_playable_arrival()
	for i in 8:
		await get_tree().physics_frame
	return game.mode=="play" and game.chapter==0 and not game.practice


func _hear(words: String) -> void:
	_captions.append(words)


func _files() -> Dictionary:
	var found := {}
	var path: String = game.storage.directory
	for name in DirAccess.get_files_at(path):
		found[name] = FileAccess.get_sha256(path+name)
	return found


func _page() -> String:
	var box = game.ui._navigation._scroll
	if not is_instance_valid(box):
		return ""
	return box.get_child(0).text


func _read(tag: String) -> bool:
	var before := _files()
	var objective: String = game.mission_status.objective
	var position: Vector3 = game.player.global_position
	await _tap(KEY_J)
	await get_tree().process_frame
	var body := _page()
	if game.mode!="details" or body.is_empty() or objective not in body:
		return _fail("journal inaccessible at "+tag)
	if body.count(NOTE)!=int(not _touched.is_empty()):
		return _fail("missing or unsolicited case heading "+tag)
	for i in 4:
		if (TERMS[i] in body)!=_touched.has(PARTS[i]):
			return _fail("incorrect evidence in journal "+PARTS[i])
	if (INK in body)!=_sealed:
		return _fail("premature or missing stamp")
	if tag=="badge_press" and _sealed and "柜子里伸出来" not in body:
		return _fail("missing joint discovery")
	var scroll: ScrollContainer = game.ui._navigation._scroll
	var overflow: int = ceili(scroll.get_v_scroll_bar().max_value-scroll.get_v_scroll_bar().page)
	if overflow>2:
		await _tap(KEY_END)
		if scroll.scroll_vertical<overflow-3:
			return _fail("cannot reach private note")
		await _tap(KEY_HOME)
	if tag in ["badge_cuff","badge_die"] or (tag==R and _sealed):
		var time: float = game.playing_time
		for i in 180:
			await get_tree().physics_frame
		if game.playing_time!=time or game.player.global_position.distance_to(position)>.01:
			return _fail("reading private note advanced the pursuit")
	await _tap(KEY_ESCAPE)
	if game.mode!="play":
		return _fail("interrupted on resuming journal: "+game.mode)
	if before!=_files():
		return _fail("journal wrote profile")
	_readbacks+=1
	return true


func _coast() -> void:
	_release()
	for i in 22:
		await get_tree().physics_frame
		if failed or game.mode!="play" or game.player.velocity.length()<.05:
			return


func _walk_to(point: Vector3) -> bool:
	var past: Vector3 = game.player.global_position
	for i in LIMIT_PER_LEG:
		await get_tree().physics_frame
		if failed or game.mode!="play":
			return _fail("field detour interrupted: "+_action)
		var here: Vector3 = game.player.global_position
		var offset := point-here
		var speed: float = game.player.velocity.length()
		if absf(offset.y)<.5 and Vector2(offset.x,offset.z).length()<.24+speed*speed/54.:
			await _coast()
			if game.mode!="play":
				return _fail("interrupted during stop")
			if game.player.global_position.distance_to(point)<.7:
				return true
			continue
		if i>0 and i%360==0:
			if past.distance_to(here)<.4:
				return _fail("detour blocked: %s at %s -> %s"%[_action,here,point])
			past=here
		_steer(offset,true)
	return _fail("time limit walking to "+str(point))


func _ray(id: String) -> bool:
	_action = id
	var area := game.world.find_child(id,true,false) as Area3D
	if not area or area.get_parent().get_meta("id","")!=id:
		return _fail("authored contact not found "+id)
	var anchor := area.global_position-Vector3.UP*1.35+area.global_basis.z*1.93
	if not await _walk_to(anchor):
		return false
	for i in 255:
		await get_tree().physics_frame
		if failed or game.mode!="play":
			return _fail("lost control while aiming "+id)
		var toward: Vector3 = area.global_position-game.player.camera.global_position
		if game.player.target_id==id and game.player.velocity.length()<.08:
			await _coast()
			if game.mode=="play" and game.player.target_id==id:
				_phase("field_aim",{"contact":id,"label":game.player.target_label,"distance":toward.length()})
				return true
		_steer(toward,false)
	return _fail("cannot aim at "+id+" got "+game.player.target_id)


func _main(snapshot: Dictionary) -> Dictionary:
	var data := snapshot.duplicate(true)
	data.erase("field_case")
	return data


func _surface(id: String, note: Dictionary) -> bool:
	# Scene-graph visibility and mounted text only, NOT a GPU inspection.
	var facts := {}
	if id in PARTS:
		var detail: String = ["Trace","Photo","Lifted","Inside"][PARTS.find(id)]
		facts[id]= {detail: id in note.get("seen",[])}
	else:
		var written: bool = note.get("phase")=="printed"
		var stamp: String = note.get("stamp","")
		facts[P]={"Receipt":written,"Imprint":written,"Returned":written and stamp==""}
		facts[L]={"LeftSlot":written,"Hanging":written and stamp=="keep"}
		facts[R]={"RightSlot":written,"Relief":written and stamp=="retire"}
	for panel in facts:
		var surface := game.world.find_child("Case_"+panel,true,false) as Node3D
		if not surface:
			return _fail("no permanent field fixture "+panel)
		for mark in facts[panel]:
			var piece := surface.find_child(mark,true,false) as Node3D
			if not piece or piece.is_visible_in_tree()!=facts[panel][mark]:
				return _fail("physical tableau mismatch: "+panel+"/"+mark)
			_surfaces+=1
		if panel==P:
			var ink := surface.find_child("Ink_carbon",true,false) as Label3D
			if not ink or (INK in ink.text)!=(note.get("phase")=="printed"):
				return _fail("receipt imprint mismatch")
	return true


func _press(id: String, token: String, save: bool) -> bool:
	if not await _ray(id):
		return false
	while Time.get_ticks_msec() - _last_e<210:
		OS.delay_msec(2)
		await get_tree().process_frame
	if game.mode!="play" or game.player.target_id!=id:
		return _fail("missing true E ray "+id)
	var before: Dictionary = game.mission.snapshot()
	if not _surface(id,before.get("field_case",{})):
		return false
	var target: String = game.mission_status.target
	var goal: String = game.mission_status.objective
	var prior := _files()
	var serial: int = game.storage._latest("checkpoint").serial
	var input_tick: int = game._last_input
	_captions.clear()
	_last_e=Time.get_ticks_msec()
	await _tap(KEY_E)
	_actions+=1
	_case_actions+=1
	var caption: String = game.ui._caption.text if game.ui._caption_timer>0. else ""
	var text: String = game.ui._message.text
	if game.mode=="details":
		text=_page()
		await _tap(KEY_ESCAPE)
	if game.mode!="play" or input_tick>=game._last_input or token not in text:
		return _fail("visible result mismatch %s expected %s got %s"%[id,token,text])
	for word in _captions:
		if "门闩" in word or "继电器" in word:
			return _fail("unrelated door or relay caption at "+id)
	var snapshot: Dictionary = game.mission.snapshot()
	if target!=game.mission_status.target or goal!=game.mission_status.objective or _main(before)!=_main(snapshot):
		return _fail("side control changed main facts "+id)
	var after: int = game.storage._latest("checkpoint").serial
	if save:
		if after!=serial+1 or game.storage.checkpoint(5).mission!=JSON.parse_string(JSON.stringify(snapshot)):
			return _fail("expected committed save "+id)
		_case_saves+=1
	else:
		if after!=serial or prior!=_files():
			return _fail("unexpected preview save "+id)
		_no_writes+=1
	_touched[id]=true
	_device_count[id]=int(_device_count.get(id,0))+1
	var note: Dictionary = snapshot.get("field_case",{})
	if not _surface(id,note):
		return false
	if note.get("phase")=="printed":
		_sealed=true
	var stamp: String = note.get("stamp","")
	if stamp!=_chosen:
		if not save or id!=P:
			return _fail("non-central choice altered decision")
		_snapshots[stamp]=true
		_chosen=stamp
	_phase("field_hit",{"contact":id,"read":text,"audio":_captions,"caption":caption,"serial":after,"save":save,"stamp":stamp})
	return await _read(id)


func _visit(c: int) -> bool:
	var lead: String = _action
	var id: String = PARTS[c]
	_action=id
	var sweep: Array = LOCATIONS[c].duplicate()
	if c==1 and normal:
		# Return along the tiled cross aisle after opening the north gate.
		sweep=[Vector3(-4,0,-23),Vector3(-4,0,0)]
	if c==2 and not normal:
		sweep.push_front(Vector3(10.57,0,25))
		sweep.push_front(Vector3(0,0,25))
	for point in sweep:
		if not await _walk_to(point):
			return false
	var words: String = ["铁钩","腕带","拓纸","封条"][c]
	if not await _press(id,words,true) or not await _press(id,words,false):
		return false
	_action=lead
	return true


func _printing() -> bool:
	var lead: String = _action
	if normal:
		if not await _take_cover("hide_lamp"):
			return false
		_run_until=0 # Take the quiet route to the press, no sprint.
	elif not await super._approach("hide_lamp"):
		return false
	if not await _walk_to(Vector3(-5.71,31.,6.79)):
		return false
	for action in SURVEY:
		if not await _press(action[0],action[1],action[2]):
			return false
	if not await _press(L if normal else R,"留位" if normal else "退牌",false):
		return false
	if not await _press(P,"挂回待归钩" if normal else "见人再交班",true):
		return false
	_action=lead
	_trial=true
	return true


func _approach(id: String) -> bool:
	var c: int = game.chapter
	if not _chapters.has(c):
		if not game.stalker or game.stalker.status().story==normal or game.mission_status.target.begins_with("badge_"):
			return _fail("incorrect difficulty or unsolicited marker")
		if not await _read("arrival"):
			return false
		_chapters[c]=true
	if c==0 and not _touched.has("badge_hook"):
		if not await _visit(c):
			return false
	elif c==1 and id==("clinic_exit" if normal else "clinic_b") and not _touched.has("badge_cuff"):
		if not await _visit(c):
			return false
	elif c==2 and id==("archive_a" if normal else "archive_b") and not _touched.has("badge_rim"):
		if not await _visit(c):
			return false
	elif c==3 and not _touched.has("badge_die"):
		if not await _visit(c):
			return false
	elif c==4 and id=="tower_exit" and not _trial:
		if not await _printing():
			return false
	return await super._approach(id)


func _air_route() -> bool:
	return OS.get_cmdline_user_args().has("--air")


func run(application) -> void:
	game=application
	process_mode=Node.PROCESS_MODE_ALWAYS
	process_physics_priority=100
	air=_air_route()
	normal=not air
	_start_ms=Time.get_ticks_msec()
	var ok := await _play()
	_release()
	if ok and not failed:
		var expected := "keep" if normal else "retire"
		var current: Dictionary = game.storage.checkpoint(5)
		if not current.mission.has("field_case") or current.mission.field_case.stamp!=expected or current.mission.field_case.seen!=PARTS:
			ok=_fail("official checkpoint missing last chosen stamp")
		if _touched.size()!=7 or _snapshots.size()!=3 or _case_actions!=27 or _case_saves!=10 or _no_writes!=17 or _readbacks!=32:
			ok=_fail("missing declared coverage")
		if not game.archive.unlocked() or game.archive.chapter(5).is_empty() or game.archive.chapter(5).mission.field_case.stamp!=expected:
			ok=_fail("last pre-confirm shelf bookmark mismatch")
		if NOTE in game.archive.summary() or INK in game.mission_status.ending_text:
			ok=_fail("private diary leaked publicly")
		_phase("field_result",{"ordinary":normal,"stamp":_chosen,"counts":_device_count,
			"scene_checks":_surfaces,"case_saves":_case_saves,"previews":_no_writes,"journals":_readbacks})
	await game._drain_audio()
	if ok and not failed:
		print("STILLWATER_FIELD_CASE_OK difficulty=","normal" if normal else "story"," stamp=",_chosen,
			" chapters=",_chapters.size()," contacts=",_touched.size()," field_actions=",_case_actions,
			" surfaces=",_surfaces," saved=",_case_saves," no_write=",_no_writes," journals=",_readbacks,
			" metres=",snappedf(_distance,.01)," max_step=",snappedf(_peak,.0001))
		print("STILLWATER_WALK_OK route=", "guide" if normal else "air", " difficulty=", "normal" if normal else "story")
	get_tree().quit(0 if ok and not failed else 2)
