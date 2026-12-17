extends "res://tests/replay.gd"
## Isolated real menu/J/End/Home/stick test with five-chapter camera probes.
## No desktop, private profiles, hardware controller or personal files.
## godot --headless --fixed-fps 60 --script res://tests/field_index_read.gd
const Store := preload("res://scripts/save_store.gd")
const Guard := preload("res://scripts/recovery_check.gd")
const Paths := preload("res://tests/case_archive_test.gd")
const HEAD := "证物索引　/　卷尾对照"
const HINT := "卷尾有证物索引。"
var guard := Guard.new()
var pages := 0
var journals := 0
var signatures := 0
var original := {}
var disk_baseline := {}


func _run() -> void:
	if DisplayServer.get_name() != "headless" or not OS.get_cmdline_user_args().is_empty():
		quit(2)
		return
	root.size = Vector2i(800,450)
	root.content_scale_factor = 1.25
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	app.add_child(guard)
	await _settle()
	if not _check(guard._fresh(app.storage),"strict PID / fresh folder"):
		quit(2)
		return
	folder = app.storage.directory
	_check(HEAD not in app.archive.summary() and HINT not in app.archive.summary(),"locked first play")
	_check(app.storage.save_preferences(app.options) and app.storage.save_preferences(app.options),"preference sentinels")
	await _campaign()
	if not errors:
		original = app.archive._read()
		disk_baseline = app.storage.checkpoint(5).duplicate(true)
		await _page("main","book")
	if not errors:
		await _discard_probe()
	if not errors:
		await _accept_probe()
	if not errors:
		for kind in ["legacy","empty","orphan","missing_pair","revision","schema","damaged"]:
			await _prior(kind)
			if errors:
				break
	_check(pages == 10 and journals == 4,"exercised all menu cases")
	app._home()
	await app._drain_audio()
	print("FIELD_INDEX_READ pages=",pages," journals=",journals," rays=",rays,
		" comparisons=",signatures," checks=",checks," errors=",errors)
	quit(0 if not errors else 1)


func _same(before: Dictionary, label: String) -> void:
	signatures += 1
	_check(guard._bytes(app.storage) == before,label+"/disk SHA incl absent slots")
	_check(app.checkpoint == baseline,label+"/primary in memory")
	_check(app.storage.checkpoint(5) == disk_baseline,label+"/serialized checkpoint")


func _page(label: String, kind: String, entered := false) -> void:
	var before := guard._bytes(app.storage)
	if not entered:
		if not _check(app.mode == "home" and _focus().begins_with("继续值班"),label+"/resume default"):
			return
		await _tap(KEY_DOWN)
		await _tap(KEY_ENTER)
	if not _check(app.mode == "archive" and _focus() == "重访章节" and not app.session and not app.replaying,label+"/read only"):
		return
	_layout("archive",6)
	var sc: ScrollContainer = app.ui._navigation._scroll
	var content: Label = sc.get_child(0)
	var body := content.text
	_check(body == app.ui._binding_text(app.archive.summary()),label+"/actual page")
	var shown := kind != "empty"
	var older := body.get_slice("\n\n"+HEAD,0).replace(HINT,"")
	print("FIELD_INDEX_OLD ",label," sha=",older.sha256_text()," header=",older.get_slice("\n",0))
	if kind in ["orphan","missing_pair"]:
		var keep := int(kind == "missing_pair")
		var leaked := "有人用我的工牌，打了两次下班" in body
		print("FIELD_INDEX_ORPHAN ",kind," leaked=",leaked," kept=",body.count("回声　/　"))
		_check(not leaked and "现场记录 12/21" in body,kind+"/record/suppression")
		_check("回声采样 %d/4" % keep in body and body.count("回声　/　") == keep,kind+"/deduplicate sample")
		_check(("我忘了退卡" in body) == bool(keep),kind+"/preserve valid pair")
	_check(body.count(HEAD) == int(shown) and body.count(HINT) == int(shown),label+"/notice")
	var leaf := body.substr(body.find(HEAD)) if shown and HEAD in body else ""
	if shown:
		_check("喇叭响过　03 正接　04 主泵直排" in leaf and "倒接" not in leaf,label+"/last main route")
		if kind == "union":
			_check(leaf.count("合卷　") == 3 and "重访" not in leaf and "毛玻璃" in leaf and "两次下班" in leaf and "02:09" in leaf,label+"/collected pool")
		else:
			_check(leaf.count("书签　") == (2 if kind == "missing_pair" else 3) and "合卷" not in leaf and "毛玻璃" not in leaf and "两次下班" not in leaf,label+"/bookmark only")
		var font: Font = content.get_theme_font("font")
		var size := content.get_theme_font_size("font_size")
		for line in leaf.split("\n"):
			_check(font.get_string_size(line,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x <= content.size.x-2.,label+"/fits: "+line)
		var rows := leaf.count("\n")+1
		_check(rows * (font.get_height(size)+content.get_theme_constant("line_spacing")) <= sc.size.y,label+"/whole fold fits")
	await _tap(KEY_END)
	var bar := sc.get_v_scroll_bar()
	_check(sc.scroll_vertical > 0 and sc.scroll_vertical >= bar.max_value-bar.page-2. and _focus() == "重访章节",label+"/End")
	var extent := sc.scroll_vertical
	await _tap(KEY_HOME)
	_check(sc.scroll_vertical == 0,label+"/Home")
	for axis in [1.,0.]:
		var event := InputEventJoypadMotion.new()
		event.device = 11
		event.axis = JOY_AXIS_RIGHT_Y
		event.axis_value = axis
		Input.parse_input_event(event)
		Input.flush_buffered_events()
		await _settle(10)
	_check(sc.scroll_vertical >= mini(20,extent) and _focus() == "重访章节",label+"/right stick")
	await _pad(JOY_BUTTON_DPAD_RIGHT)
	_check(_focus() == "背潮渡船",label+"/right")
	await _pad(JOY_BUTTON_DPAD_LEFT)
	await _pad(JOY_BUTTON_A)
	_check(app.mode == "bookmarks" and _focus().begins_with("01"),label+"/bookmarks")
	await _pad(JOY_BUTTON_B)
	_check(app.mode == "archive" and _focus() == "重访章节" and app.ui._navigation._scroll.scroll_vertical == 0,label+"/bookmarks back, top")
	await _tap(KEY_ESCAPE)
	_check(app.mode == "home" and not app.session and not app.replaying,label+"/back")
	_same(before,label)
	pages += 1
	print("FIELD_INDEX_PAGE ",label," scroll=",extent," slots=",before.size()," folded=",leaf.length()," hash=",leaf.sha256_text())


func _journal(label: String, helped: bool) -> void:
	var before := guard._bytes(app.storage)
	await _tap(KEY_J)
	if not _check(app.mode == "details",label+"/J"):
		return
	var page: String = app.ui._navigation._scroll.get_child(0).text
	_check(HEAD not in page and HINT not in page and "合卷" not in page,label+"/no shelf in campaign")
	_check(("唐汀把右手按在毛玻璃上" in page) == helped,label+"/local evidence only")
	await _tap(KEY_END)
	await _tap(KEY_HOME)
	await _tap(KEY_ESCAPE)
	_check(app.mode == "play",label+"/journal closed")
	_same(before,label)
	journals += 1


func _discard_probe() -> void:
	var before := guard._bytes(app.storage)
	if not await _open(0):
		return
	_use("dock_log")
	await _journal("discarded visit",false)
	await _tap(KEY_ESCAPE)
	for n in 5:
		await _tap(KEY_DOWN)
	if not _check(_focus() == "返回主菜单","discard option"):
		return
	await _tap(KEY_ENTER)
	_check(app.mode == "details" and _focus() == "取消","discard cancel first")
	await _tap(KEY_RIGHT)
	await _tap(KEY_ENTER)
	_same(before,"no undisclosed credit")
	await _page("abandoned","book")


func _accept_probe() -> void:
	var before := guard._bytes(app.storage)
	if not await _open(0):
		return
	for index in 5:
		for id in Paths.COMPLETE[index]:
			if not _use(id):
				return
			if id == "clinic_help" or id == "tower_relay":
				await _journal(id,true)
		await _settle()
		if errors:
			return
	_check(app.mode == "ending" and app.mission_status.ending == "第七个名字","optional path")
	_same(before,"before explicit consent")
	await _tap(KEY_RIGHT)
	await _tap(KEY_RIGHT)
	if not _check(_focus() == "收录本次结局","consent only"):
		return
	await _tap(KEY_ENTER)
	var collected := guard._bytes(app.storage)
	_check(collected.size() == 6 and collected.size() == before.size()+1,"one new shelf generation")
	for id in before:
		_check(collected.get(id) == before[id],"existing bytes untouched "+id)
	_check(app.archive.chapter(5).mission.channel == "seal","no replay decision leak")
	await _page("accepted","union",true)
	await _tap(KEY_ENTER)
	_check(app.mode == "play" and app.chapter == 4 and not app.replaying,"ordinary continue")
	await _journal("after opt-in",false)
	_same(collected,"normal continue untouched")
	app._home()
	await _settle()


func _prior(kind: String) -> void:
	var slot := Store.new(true)
	if not _check(guard._fresh(slot),"fresh "+kind):
		return
	folder = slot.directory
	app.storage = slot
	app.archive = Archive.new(folder)
	for i in 2:
		_check(slot.save_checkpoint(baseline) and slot.save_preferences(app.options),kind+"/sentinels")
	app.checkpoint = slot.checkpoint(5)
	baseline = app.checkpoint.duplicate(true)
	disk_baseline = app.storage.checkpoint(5).duplicate(true)
	var row := original.duplicate(true)
	row.basis.erase("pose")
	row.basis.mission.erase("chapter")
	if kind == "empty":
		row.records = []
	if kind in ["orphan","missing_pair"]:
		row.records.erase("clinic_gate" if kind == "orphan" else "clinic_a")
		row.records.append_array(["dock_key",null,{},"unknown_badge",44])
		row.samples = ["clinic_gate","clinic_gate",null,"unknown_signal",{}]
		if kind == "missing_pair":
			row.samples.append_array(["dock_radio","dock_radio"])
	if not _check(app.archive._slots._write("case_archive",row),kind+"/old valid slot"):
		return
	if kind == "revision":
		_check(app.archive._slots._write("case_archive",{"revision":90}),kind+"/future inner")
	elif kind == "schema":
		_check(guard._fixture(app.archive._slots,row,2.,2),kind+"/future outer")
	elif kind == "damaged":
		var bad := row.duplicate(true)
		bad.basis.mission.chapter = 2
		_check(app.archive._slots._write("case_archive",bad),kind+"/bad basis")
	var before := guard._bytes(slot)
	app._home()
	await _settle()
	if kind == "revision":
		_check(app.archive._blocked,kind+"/protected")
	if kind == "schema":
		_check(app.archive._slots.protected_keys.has("case_archive"),kind+"/protected")
	await _page(kind,kind)
	_same(before,kind+"/no implicit migration")
