extends "res://tests/replay.gd"
## This suite intentionally stages camera probes for modal/settings/erase branches.
## It does not replace the independent continuous-input crossing run.
var originals := {}
var prefs := {}
var closing := false
var last_reel


func _bytes() -> Dictionary:
	var values := {}
	for name in DirAccess.get_files_at(folder):
		values[name] = FileAccess.get_sha256(folder + name)
	return values


func _clean(where: String) -> void:
	_check(_bytes() == originals, where + "/disk")
	_check(app.checkpoint == baseline and not app.replaying and app.replay_checkpoint.is_empty(), where + "/slots")


func _down(count: int) -> void:
	for _n in count:
		await _tap(KEY_DOWN)


func _confirm() -> void:
	_check(app.mode == "details" and _focus()=="取消", "cancel first")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)


func _select() -> bool:
	if app.mode=="home":
		await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
	if app.mode=="archive":
		await _tap(KEY_RIGHT)
		await _tap(KEY_RIGHT)
		_check(_focus().contains("退影室"),"selection focus")
		await _tap(KEY_ENTER)
	_layout("three lanes",4)
	if not _check(app.mode=="darkroom" and _focus()=="十七秒留影" and not app.session,"intro"):
		return false
	var help: String = app.ui._navigation._scroll.get_child(0).text
	_check(help.contains("不录音") and help.contains("不录像") and help.contains("机械锁存"),"choices disclosed")
	_clean("intro")
	return true


func _enter(lane: int) -> bool:
	if not await _select():
		return false
	for _n in lane:
		await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	await _settle()
	if not _check(app.echoing and app.mode=="play" and not app.ferry and not app.stalker and not app.practice,"isolated room"):
		return false
	_check(app.mission_status.phase=="idle" and app.mission_status.assist==(lane==1) and app.mission_status.record_path==(lane!=2),"lane flags")
	_check(app.mission_status.retained_capacity==0 and app.audio._chapter==2,"fresh start")
	_check(app.world.echo_room._spool.text.contains("机械") == (lane==2),"first sign correct")
	last_reel = app.mission.relay
	_clean("entry")
	return true


func _released() -> void:
	_check(last_reel.status().phase=="off" and last_reel.status().retained_capacity==0,"abandoned samples")
	_check(not app.echoing and not app.session and app.options==prefs, "no options leaked")
	_clean("departure")


func _abandon() -> void:
	if not await _enter(0):
		return
	app._save()
	app._load_checkpoint()
	for action in ["ferry","echo_manual","new","confirm_new","replay_2","record_replay","home"]:
		app._decide(action)
	_check(app.echoing and app.mode=="play", "stale choices rejected")
	_clean("stale")
	_use("echo_west")
	_check(app.mission_status.phase=="idle","latch locked")
	_use("echo_spool")
	await _settle(15)
	_check(app.mission_status.retained_capacity==341 and app.mission_status.timer.contains("剩余"),"time window")
	await _tap(KEY_J)
	var when: String = last_reel.status().timer
	await _settle(24)
	_check(last_reel.status().timer==when and last_reel.status().paused and app.mission_status.paused and app.mode=="details","journal stops timing")
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	_layout("timed pause",7)
	var stamp: String = last_reel.status().timer
	_check(last_reel.status().paused, "pause freezes")
	await _down(2)
	await _tap(KEY_ENTER)
	_layout("room settings",9)
	_check(app.mode=="settings", "temporary controls")
	await _tap(KEY_F11)
	await _tap(KEY_LEFT)
	await _down(5)
	_check(_focus().contains("减少镜头"),"accessibility focus")
	await _tap(KEY_ENTER)
	_check(app.options.reduced_motion and app.options.fullscreen and app.options.volume<prefs.volume,"temporary choices")
	_check(last_reel.status().timer==stamp,"settings stop timing")
	_clean("settings")
	app._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
	await _settle()
	_check(app.mode=="details" and _focus()=="取消" and not app._close_pending,"close request")
	await _tap(KEY_ESCAPE)
	_check(app.mode=="pause","close cancelled")
	await _down(3)
	await _tap(KEY_ENTER)
	_check(app.mode=="pause" and last_reel.status().assist and last_reel.status().timer.contains("不限时"),"unlimited granted")
	await _tap(KEY_ESCAPE)
	_use("echo_east")
	_check(last_reel.status().phase=="play" and app.world.echo_room.ghost.visible and not last_reel.status().pressed, "visible prediction")
	_check(app.world.echo_room.ghost_label.text.contains("尚未"), "static preview not mistaken for pressure")
	await _tap(KEY_ESCAPE)
	await _down(4)
	await _tap(KEY_ENTER)
	await _tap(KEY_ESCAPE)
	_check(app.mode=="pause" and last_reel.status().retained_capacity==341, "declined erase")
	await _down(4)
	await _tap(KEY_ENTER)
	await _confirm()
	_check(app.mode=="pause" and last_reel.status().retained_capacity==0 and last_reel.status().manual and last_reel.status().pressed,"erase retains contact only")
	_check(not app.world.echo_room.ghost.visible and last_reel.status().source=="echo_east","no ghost")
	_layout("mechanical pause",5)
	await _down(4)
	await _tap(KEY_ENTER)
	await _confirm()
	_check(app.mode=="archive", "exit room")
	_released()


func _solve(lane: int) -> void:
	if not await _enter(lane):
		return
	_use("echo_spool")
	await _settle(11)
	var first := "echo_east" if lane==1 else "echo_west"
	var other := "echo_west" if lane==1 else "echo_east"
	if lane==2:
		_check(last_reel.status().retained_capacity==0 and last_reel.status().manual,"no buffer on manual")
		_check(app.mission_status.timer.contains("机械"), "manual timer")
	_use(first)
	if lane==2:
		_check(not app.world.echo_room.ghost.visible and last_reel.status().retained_capacity==0,"no ghost or samples")
	else:
		_check(app.world.echo_room.ghost.visible and app.mission_status.phase=="play","projection displayed")
		_use(other)
		_check(app.mission_status.aligned and app.mission_status.phase=="held" and not app.mission_status.gate_open,"freeze, not automatic completion")
	_use(other)
	_check(app.mission_status.gate_open and last_reel.status().retained_capacity==0 and not app.world.echo_room.ghost.visible,"gate open and samples released")
	_use("echo_exit")
	await _settle()
	_layout("end",2)
	_check(app.mode=="ending" and _focus()=="返回潮汐档案" and app.mission_status.finished,"exit")
	_clean("completed")
	if lane==0:
		await _tap(KEY_RIGHT)
		await _tap(KEY_ENTER)
		_check(app.mode=="darkroom", "retry selection")
	else:
		await _tap(KEY_ESCAPE)
		_check(app.mode=="archive","exit to archive")
	_released()


func _lifecycle() -> void:
	if not await _enter(1):
		return
	_use("echo_spool")
	await _tap(KEY_ESCAPE)
	await _down(5)
	await _tap(KEY_ENTER)
	await _confirm()
	_check(app.mode=="darkroom","restart in selector")
	_released()
	if not await _enter(2):
		return
	app._caught()
	await _settle()
	_check(app.mode=="caught" and _focus()=="重新选择玩法","abnormal recovery")
	await _tap(KEY_ENTER)
	_released()
	await _tap(KEY_ESCAPE)
	await _tap(KEY_ESCAPE)
	_check(app.mode=="home","back through archive")
	await _tap(KEY_ENTER)
	_check(app.mode=="play" and app.chapter==4 and not app.echoing,"native continue main")
	_clean("continued")
	app._home()
	await _settle()
	if not await _enter(0):
		return
	_use("echo_spool")
	await _settle()
	_check(app.mission_status.retained_capacity==341,"live samples before exit")
	app._notification(Node.NOTIFICATION_WM_CLOSE_REQUEST)
	await _settle()
	await _confirm()
	_check(app.mode=="exiting" and app._close_pending, "confirmed close")
	_released()
	closing = errors==0


func _run() -> void:
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_%d_" % OS.get_process_id()) and DirAccess.get_files_at(folder).is_empty(),"fresh, local profile"):
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(folder))
	for action in ["echo","echo_timed","echo_assist","echo_manual"]:
		app._decide(action)
		_check(app.mode=="home" and not app.session,"locked "+action)
	await _campaign()
	prefs = app.options.duplicate(true)
	_check(app.storage.save_preferences(prefs),"seed prefs")
	originals = _bytes()
	if errors==0:
		await _abandon()
	for lane in 3:
		if errors==0:
			await _solve(lane)
	if errors==0:
		await _lifecycle()
	if not closing:
		await app._drain_audio()
		print("ECHO_SESSION_FAIL checks=",checks," issues=",errors)
		quit(1)


func _finalize() -> void:
	if closing:
		_check(_bytes()==originals,"after app exit")
		print("STILLWATER_ECHO_SESSION checks=",checks," rays=",rays," errors=",errors)

