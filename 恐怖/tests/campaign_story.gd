extends "res://tests/readability_legacy.gd"
## Godot --headless --fixed-fps 60 --script res://tests/campaign_story.gd
## Synthetic isolated profile. We jump to real ray probes for precise HUD timing;
## readability_campaign.gd independently walks both routes without repositioning.

const RADIO := "「六人到齐，收梯。」船早走了。我听见七下轻敲。门诊那路还有电。"
const DETAIL := "台长的声音。交班船已经离开十七分钟。频道下层，一个女人敲了七下。然后一声轻响，像有人把耳朵贴在了听筒的另一头。"
const INTRO := "台长真喊了两次「收梯」吗？撤离录音分藏三排湿档。北侧磁带机从左往右刻着：潮尺、报号、回铃。别跟着耳边的倒数走。"
const OLD_RADIO := "「六人到齐，收梯。」然后一声轻响，像有人把耳朵贴在了听筒的另一头。"
const OFF_AIR := "试听「封存」切断广播，不发射。抄声者留在站里，岸上那六行名字里还是没有唐汀。 再按切换；上天台执行。"
const ON_AIR := "试听「广播」全频求援。附近的船能听见你，抄声者也能跟着广播离开。 再按切换；上天台执行。"
const DATA := "试听「公开时码」我把门诊应答写进回执，替唐汀作证。只发回执和针孔时码，不传人声。 再按切换；上天台执行。"
const PRIOR_SEAL := "试听「封存」切断广播。把抄声者留在站里，岸上仍只会收到六个人的名单。 再按切换；上天台执行。"
const PRIOR_PROOF := "试听「公开时码」只传纸带上的针孔时码与第七人的回执。没有人声可供它复述。 再按切换；上天台执行。"
var prior: Array = []
var length_trace: Array = []


# Check the real play/details cut-off with a non-saving test response, not a
# text grep. This stub is removed synchronously before either story route.
class LimitProbe:
	extends "res://scripts/missions.gd"
	var width := 56

	func interact(_id: String) -> Dictionary:
		return _reply("雨".repeat(width))


func _run() -> void:
	if DisplayServer.get_name() != "headless" or not OS.get_cmdline_user_args().is_empty():
		quit(2)
		return
	app = Game.new()
	app.isolated = true
	root.add_child(app)
	await _settle()
	folder = app.storage.directory
	if not _check(folder.begins_with("user://qa/session_%d_" % OS.get_process_id()) and DirAccess.get_files_at(folder).is_empty(), "isolated empty fixture"):
		quit(2)
		return
	print("STILLWATER_QA_DIR=",ProjectSettings.globalize_path(folder))
	_matrix()
	for helped in [false,true]:
		await _route(helped)
		if errors > 0:
			break
		app._home()
		await _settle()
	if errors == 0:
		# _read uses isolated legacy no-pose saves, Enter then J, and checks
		# both physical generations of the checkpoint and archive, not just last.
		for fixture in prior:
			await _read(fixture[0],fixture[1],fixture[2],false)
			_check(app.mission_status.last == fixture[1],fixture[2]+"/verbatim historical last")
	_check(visits == 4 and stale == 0,"two old prefixes plus both old previews")
	_check(length_trace == [53,55,50,44,50,51,55,50,44,52],"full rendered text lengths")
	await app._drain_audio()
	print("STILLWATER_CAMPAIGN_STORY lengths=",length_trace," legacy=",visits,
		" rays=",rays," checks=",checks," errors=",errors)
	quit(0 if errors == 0 else 1)


func _matrix() -> void:
	# Missing any single witness still leaves only the original two choices.
	for mask in 8:
		var ids := ["tower_lens","tower_relay"]
		for i in 3:
			if mask & (1 << i):
				ids.append(["clinic_help","archive_log","tower_log"][i])
		var m := Story.new()
		m.begin(4,{"chapter":4,"completed":ids})
		var names := ["seal","air","proof"] if mask == 7 else ["seal","air"]
		for selected in names + ["seal"]:
			var response := m.interact("tower_signal")
			_check(response.event == "radio" and response.checkpoint and not response.advance and response.ending == "", "preview is reversible")
			_check(m.snapshot().channel == selected and m.status().target == "tower_exit","channel order %s/%s" % [mask,selected])
		m.free()


func _aim(id: String) -> bool:
	if not _check(app.mode == "play" and id in app.level.probes,"missing probe "+id):
		return false
	var at: Vector3 = app.level.probes[id]
	var delta: Vector3 = app.level.targets[id] - at - Vector3.UP * app.player.EYE
	app.player.place(at,atan2(-delta.x,-delta.z),asin(delta.normalized().y))
	app.player.scan()
	rays += 1
	return _check(app.player.target_id == id,"physical sightline "+id)


func _boundary() -> void:
	if not _aim("dock_power"):
		return
	var before := _hash("checkpoint")
	var original = app.mission
	var stub := LimitProbe.new()
	stub.begin(0,original.snapshot())
	app.mission = stub
	app._use()
	_check(app.mode == "play" and app.ui._message.text == "雨".repeat(56),"56 should remain inline")
	stub.width = 57
	app._use()
	_check(app.mode == "details","57 should open details")
	if app.mode == "details":
		_check(app.ui._navigation._scroll.get_child(0).text == "雨".repeat(57),"57 complete detail")
		app._back()
	app.mission = original
	stub.free()
	app._sync(false)
	_check(before == _hash("checkpoint") and app.mission.snapshot().completed.is_empty(),"limit probe has no progress")


func _card(text: String, width: int, target: String, intro := false) -> void:
	var actual: String = app.ui._message.text
	length_trace.append(actual.length())
	_check(app.mode == "play" and actual == text and actual.length() == width and width <= 56,"inline: "+text)
	var expected := 6.5 if intro else clampf(1.6 + width * .11,3.,8.5)
	_check(is_equal_approx(app.ui._timer,expected),"full reading interval")
	_check(app.mission_status.last == ("" if intro else actual),"last not replaced during handoff")
	_check(actual in app.mission_status.journal and app.mission_status.target == target,"journal and target "+target)
	_check(app.mission_status.ending == "" and app.mission_status.ending_text == "","no ending before execution")


func _route(helped: bool) -> void:
	app._start(0)
	await _settle()
	if not helped:
		_boundary()
	if helped:
		_use("dock_log")
	_use("dock_power")
	_use("dock_key")
	if not _aim("dock_radio"):
		return
	app._use()
	var lead := "切至听筒，喇叭没有响。" if helped else "喇叭突然啸叫！关灯躲起来。"
	var tail := " 再查此处可采样。"
	_card(lead + RADIO + tail,51 if helped else 53,"dock_exit")
	_check(app.mission.snapshot().quiet_dock == helped and RADIO+"\n"+DETAIL in app.mission_status.journal,"expanded record")
	prior.append([app.mission.snapshot(),lead+OLD_RADIO+tail,"receiver" if helped else "siren"])
	_use("dock_exit")
	await _settle()
	for id in ["clinic_a","clinic_b","clinic_c","clinic_b"]:
		_use(id)
	if helped:
		_use("clinic_help")
	_use("clinic_gate")
	_check(INTRO not in app.mission_status.journal,"no early archive question")
	_use("clinic_exit")
	_card(INTRO,55,"archive_b",true)
	_check(app.mission.snapshot().rescued == helped,"rescue carry")
	_check("台长只在两点" not in app.mission_status.journal,"no early archive answer")
	await _settle()
	if helped:
		_use("archive_log")
	var order := ["archive_a","archive_c","archive_b"] if helped else ["archive_b","archive_c","archive_a"]
	for reel in order:
		_use(reel)
	_use("archive_deck")
	_check("台长只在两点说过一次「收梯」" in app.mission_status.journal,"archive answer delivered")
	_use("archive_exit")
	await _settle()
	for id in ["pump_a","pump_b","pump_exit"]:
		_use(id)
	await _settle()
	for id in ["tower_lens","tower_relay","tower_log"]:
		_use(id)
	_check(app.mission.snapshot().route == "direct" and app.mission.snapshot().evidence == helped,"wet proof carry")
	for text in [OFF_AIR,ON_AIR,DATA if helped else OFF_AIR]:
		if not _aim("tower_signal"):
			return
		app._use()
		_card(text,52 if text == DATA else (50 if text == OFF_AIR else 44),"tower_exit")
	var channel := "proof" if helped else "seal"
	prior.append([app.mission.snapshot(),PRIOR_PROOF if helped else PRIOR_SEAL,"tower "+channel])
	_check(app.mission.snapshot().channel == channel,"pre-confirm selection")
	var receipt := _hash("checkpoint")
	_use("tower_exit")
	_check(app.mode == "ending" and app.mission_status.ending == ("第七个名字" if helped else "没有回音的海"),"only exit commits")
	_check(receipt == _hash("checkpoint") and app.storage.checkpoint(5).mission.channel == channel,"pre-confirm save remains selectable")
	print("CAMPAIGN_STORY_ROUTE helped=",helped," channel=",channel," checkpoint=",receipt)
