extends "res://tests/replay.gd"
## Schema-1 no-pose fixtures. Prior Chinese notices copied from the
## pre-change muted wrong-turn trace; no personal records are requested.
const Story := preload("res://scripts/missions.gd")
const OLD_GATE := "门上留着三个空声槽。听完甲、乙、丙三段录音再回来。"
const OLD_RESET := "重新接好灯丝。潮尺 → 报号 → 回铃。先到对应档架接带。"
const OLD_DECK := "机身上刻着：潮尺 → 报号 → 回铃。先到对应档架接带。"
const OLD_COOL := "上层阀开启。当前 7 / 7。冷却回路稳定，原件已保全。北门可通行。"
const OLD_PROOF := "试听「公开时码」只传原始纸带与第七人的回执。没有人声可供它复述。 再按切换；上天台执行。"
var visits := 0
var stale := 0


func _run() -> void:
	if DisplayServer.get_name() != "headless" or not OS.get_cmdline_user_args().is_empty():
		quit(2)
		return
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_%d_" % OS.get_process_id()) and DirAccess.get_files_at(folder).is_empty(), "isolated test fixture"):
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(folder))
	var game := Story.new()
	game.begin(0)
	game.interact("dock_power")
	await _read(game.snapshot(),game.status().last,"dock control",false)
	for id in ["dock_key","dock_radio","dock_exit"]:
		game.interact(id)
	game.begin(1,game.snapshot())
	for id in ["clinic_a","clinic_c","clinic_gate"]:
		game.interact(id)
	await _read(game.snapshot(),OLD_GATE,"two beds")
	for id in ["clinic_b","clinic_help","clinic_gate","clinic_exit"]:
		game.interact(id)
	game.begin(2,game.snapshot())
	for id in ["archive_log","archive_a","archive_b","archive_deck"]:
		game.interact(id)
	await _read(game.snapshot(),OLD_RESET,"reverse after reset")
	game.interact("archive_c")
	game.interact("archive_deck")
	await _read(game.snapshot(),OLD_DECK,"reverse after two")
	await _read(game.snapshot(),"手写便条：潮尺 → 报号 → 回铃。","similar unrelated note",false)
	for id in ["archive_b","archive_deck","archive_exit"]:
		game.interact(id)
	game.begin(3,game.snapshot())
	for id in ["pump_cool","pump_b","pump_c"]:
		game.interact(id)
	await _read(game.snapshot(),OLD_COOL,"cold preview")
	for id in ["pump_a","pump_c","pump_cool","pump_exit"]:
		game.interact(id)
	game.begin(4,game.snapshot())
	for id in ["tower_lens","tower_relay","tower_log","tower_signal","tower_signal","tower_signal"]:
		game.interact(id)
	await _read(game.snapshot(),OLD_PROOF,"needle proof after direct")
	game.free()
	await app._drain_audio()
	print("STILLWATER_READING_LEGACY visits=",visits," stale=",stale," checks=",checks," errors=",errors)
	quit(0 if visits == 7 and errors == 0 and stale == 0 else 1)


func _read(seed: Dictionary, old: String, label: String, retired := true) -> void:
	seed.last = old
	# Only the fixture setup changes the temporary checkpoint. Enter and J
	# must read it without replacing either generation or applying migrations.
	if not _check(app.storage.save_checkpoint({"chapter":seed.chapter,"mission":seed}),label+" fixture"):
		return
	app.checkpoint = app.storage.checkpoint(5)
	baseline = app.checkpoint.duplicate(true)
	main_signature = _hash("checkpoint")
	shelf_signature = _hash("case_archive.v1")
	app._home()
	await _settle()
	if not _check(_focus().begins_with("继续值班"),label+" Continue focus"):
		return
	await _tap(KEY_ENTER)
	if not _check(app.mode == "play" and app.chapter == seed.chapter,label+" resume"):
		return
	await _tap(KEY_J)
	if not _check(app.mode == "details",label+" J"):
		return
	var text: String = app.ui._navigation._scroll.get_child(0).text
	var shown := old in text
	print("READABILITY_LEGACY ",JSON.stringify({"case":label,"displayed":shown,"retired":retired,
		"objective":app.ui.gauge.objective,"last":old,"same":main_signature==_hash("checkpoint")}))
	if retired and shown:
		stale += 1
	if retired:
		var required := {
			OLD_GATE:"2/3", OLD_RESET:"从右往左", OLD_DECK:"从右往左",
			OLD_COOL:"过北门时生效", OLD_PROOF:"针孔时码"
		}
		var row := text.get_slice("刚才　/　",1).get_slice("\n",0)
		_check(required[old] in row,label+" revised text")
	if not retired:
		_check(shown,label+" unrelated note was hidden")
	_check(app.mission.snapshot().last == old and app.mission.snapshot() == seed,label+" no mutation or migration")
	_check(text.count("到站交班") == seed.chapter+1,label+" handoff count")
	_check(_hash("preferences").is_empty() and not app.options.deep_watch and not app.options.story_mode,label+" default settings")
	await _tap(KEY_ESCAPE)
	_intact(label+" no rewrite")
	visits += 1
