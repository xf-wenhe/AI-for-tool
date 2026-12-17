extends SceneTree
## godot --headless --path . --script res://tests/ferry_mission_test.gd
## No scene startup, timers, storage directory or player save. Every state below
## is reached by public actions from begin(), never by editing mission internals.

const Ferry := preload("res://scripts/ferry_mission.gd")
const PHONE := "ferry_phone"
const BRIDGE := "ferry_bridge"
const WHEEL := "ferry_wheel"
const HORN := "ferry_horn"
const SOUNDER := "ferry_sounder"
const VOICE := "ferry_voice"
const SILENT := "ferry_silent"
const ACTIONS := [PHONE, BRIDGE, WHEEL, HORN, SOUNDER, VOICE, SILENT]
const EVENTS := ["inspect", "locked", "switch", "radio", "machinery", "hull", "latch", "knock", "clue", "end"]
var ferry := Ferry.new()
var checks := 0
var failures := 0
var edges := 0
var nodes := 0


func _initialize() -> void:
	_isolation()
	_tides()
	_inference()
	_outcomes()
	_graph()
	ferry.free()
	print("FERRY_MISSION_TEST states=%d transitions=%d checks=%d errors=%d" % [nodes, edges, checks, failures])
	quit(1 if failures else 0)


func _check(condition: bool, reason: String) -> void:
	checks += 1
	if not condition:
		failures += 1
		if failures <= 15:
			push_error(reason)


func _act(id: String) -> Dictionary:
	var reply := ferry.interact(id)
	_check(not reply.checkpoint, "checkpoint request " + id)
	_check(reply.event in EVENTS, "unknown event " + str(reply))
	_check(not reply.message.is_empty() and reply.message.length() <= 85, "caption length " + reply.message)
	return reply


func _follow(actions: Array) -> void:
	ferry.begin()
	for id in actions:
		ferry.interact(id)


func _isolation() -> void:
	var seed := {"chapter": 4, "route": "direct", "completed": ["tower_exit"], "wet": true,
			"ending": "air", "echoes": {"samples": ["dock", "clinic"]}, "preview": "voice"}
	var original := seed.duplicate(true)
	var peer := Ferry.new()
	peer.begin()
	ferry.begin(4, seed)
	_check(ferry.snapshot() == peer.snapshot(), "inherited prior checkpoint")
	_check(ferry.spec().ids == ACTIONS and ferry.spec().title.length() < 12, "anchors or title changed")
	var leaked := ferry.spec()
	leaked.ids.clear()
	_check(ferry.spec().ids == ACTIONS, "external mutation of mission IDs")
	_check(ferry.status().target == PHONE, "arrival not pointing to phone")
	_check(not ferry.status().journal.contains(Ferry.REVEAL), "spoiler on arrival")
	for id in ["tower_exit", "archive_echo", "save", "hide", "", "ferry_exit", "ferry_HORN"]:
		var before := ferry.status()
		_check(_act(id).event == "locked", "accepted foreign input")
		_check(ferry.status() == before, "foreign input changed state")
	for id in [BRIDGE, WHEEL, HORN, SOUNDER, VOICE, SILENT]:
		_check(_act(id).event == "locked" and ferry.snapshot() == peer.snapshot(), "phone skipped")
	_act(PHONE)
	_check(ferry.status().journal.contains(Ferry.CALL) and ferry.status().journal.contains("不影响主线"), "missing first clue or disclaimer")
	for id in [HORN, SOUNDER, VOICE, SILENT]:
		_check(_act(id).event == "locked" and ferry.snapshot().completed == [PHONE], "gate skipped")
	_act(WHEEL)
	_act(BRIDGE)
	ferry.tick(1.0, "west")
	ferry.set_tide_hold(true)
	var projection := ferry.snapshot()
	projection.completed.clear()
	projection.active.append("tower_exit")
	_check(not ferry.snapshot().completed.is_empty() and "tower_exit" not in ferry.snapshot().active, "mutable projection alias")
	_check(peer.snapshot().completed.is_empty() and not peer.snapshot().wet, "state leaked between instances")
	_check(seed == original, "mutated external checkpoint")
	ferry.begin(0, projection)
	_check(ferry.snapshot() == peer.snapshot() and ferry.status() == peer.status(), "restart inherited previous run")
	peer.free()


func _tides() -> void:
	ferry.begin()
	_check(ferry.tick(24.0, "west").is_empty(), "tide starts before phone")
	_act(PHONE)
	_check(ferry.snapshot().tide == "west" and not ferry.snapshot().warning, "wrong initial tide")
	for dt in [0.0, -1.0, NAN, INF, -INF]:
		_check(ferry.tick(dt, "east").is_empty(), "invalid delta changed mission")
	_check(ferry.status().target == BRIDGE, "invalid delta changed target")
	_check(ferry.tick(19.99, "east").changed and ferry.status().target == WHEEL, "dry route compass")
	_check(not ferry.snapshot().wet and not ferry.snapshot().warning, "warning too early")
	var warning := ferry.tick(.01, "east")
	_check(warning.event == "chime" and warning.message.contains("即将换舷"), "warning not readable")
	_check(ferry.snapshot().warning and ferry.status().journal.contains("即将换舷"), "warning missing from journal")
	ferry.set_tide_hold(true)
	_check(ferry.status().tide_hold and ferry.snapshot().hold and not ferry.snapshot().warning, "hold not exposed")
	_check(ferry.tick(480.0, "east").is_empty(), "held tide changed side")
	_check(not ferry.snapshot().wet and ferry.status().journal.contains("已固定"), "held dry side flooded")
	ferry.set_tide_hold(false)
	_check(ferry.snapshot().warning, "resume dropped warning")
	_check(ferry.tick(3.99, "east").is_empty() and not ferry.snapshot().wet, "wave reached early")
	var splash := ferry.tick(.01, "east")
	_check(ferry.snapshot().wet and ferry.snapshot().tide == "east" and not ferry.snapshot().warning, "wave not recorded")
	_check(splash.event == "hull" and splash.message.contains("仍可走"), "missing wet-foot cue")
	_check(ferry.tick(1.0, "east").is_empty(), "repeated splash spam")
	_check(ferry.tick(1.0, "stern").changed and ferry.status().target == BRIDGE, "return-to-cabin route")
	_check(ferry.tick(18.0, "stern").event == "" and ferry.snapshot().warning, "warning in cabin must not interrupt dialogue")
	_check(ferry.tick(4.0, "stern").changed and ferry.snapshot().tide == "west", "second tide not wrapped")
	for fps in [24, 30, 60, 120, 144]:
		_follow([PHONE])
		for frame in fps * 48:
			ferry.tick(1.0 / fps)
			if frame + 1 == fps * 20 or frame + 1 == fps * 44:
				_check(ferry.snapshot().warning, "missed warning at %d" % fps)
			if frame + 1 == fps * 24:
				_check(ferry.snapshot().tide == "east", "missed first swap at %d" % fps)
		_check(ferry.snapshot().tide == "west" and not ferry.snapshot().warning, "cycle drift at %d" % fps)
	_follow([PHONE])
	ferry.tick(96.0, "east")
	_check(ferry.snapshot().wet and ferry.snapshot().tide == "west", "long frame skipped whole flood")
	_follow([PHONE])
	ferry.set_tide_hold(true)
	ferry.tick(96.0, "west")
	_check(ferry.snapshot().wet and ferry.snapshot().tide == "west", "hold disabled wet-zone behavior")
	_follow([PHONE])
	for zone in ["", "stern", "center", "WEST", "vessel", "shortcut"]:
		ferry.tick(48., zone)
		_check(not ferry.snapshot().wet, "false splash away from wet lanes")


func _inference() -> void:
	for first in [BRIDGE, WHEEL]:
		var other := WHEEL if first == BRIDGE else BRIDGE
		_follow([PHONE])
		_check(_act(first).event == ("latch" if first == WHEEL else "machinery"), "wrong door audio")
		var route: String = ferry.snapshot().route
		_check(_act(first).event == "inspect", "door cannot be closed again")
		_check(_act(other).event == ("latch" if other == WHEEL else "machinery"), "second gate audio")
		_check(ferry.snapshot().route == route and ferry.snapshot().bridge and ferry.snapshot().wheel, "second gate changed signature")
		for id in [VOICE, SILENT]:
			_check(_act(id).event == "locked", "premature helm")
		_check(_act(HORN).event == "knock", "missing sonar")
		_check(ferry.snapshot().seen_sounder and not ferry.snapshot().seen_horn, "wrong evidence: sounder only")
		_check(ferry.status().journal.contains(Ferry.SOUNDER_ONLY), "first printed clue missing")
		_check(not ferry.status().journal.contains(Ferry.HORN_ONLY) and not ferry.status().journal.contains(Ferry.REVEAL), "second clue leaked")
		_act(SOUNDER)
		_check(not ferry.snapshot().horn and not ferry.snapshot().sounder and not ferry.snapshot().verified, "both-off solved early")
		_check(_act(VOICE).event == "locked", "one clue bypassed puzzle")
		_act(SOUNDER)
		_act(HORN)
		_check(ferry.snapshot().horn and ferry.snapshot().sounder and not ferry.snapshot().verified, "both-on solved early")
		var solved := _act(SOUNDER)
		_check(solved.event == "clue" and solved.message.contains(Ferry.REVEAL), "reveal absent on second sample")
		_check(ferry.status().journal.contains(Ferry.HORN_ONLY) and ferry.status().journal.contains(Ferry.REVEAL), "final clue missing")
		_act(VOICE)
		_act(HORN)
		_check(ferry.snapshot().preview.is_empty() and ferry.snapshot().verified, "line change retained preview or lost trace")
		_check(not _act(VOICE).advance and not _act(SILENT).advance and not _act(VOICE).advance, "switching preview committed early")
		_check(_act(VOICE).advance and ferry.snapshot().ending == "voice", "confirmation failed")


func _outcomes() -> void:
	var variants := {}
	for gate in [BRIDGE, WHEEL]:
		for helm in [VOICE, SILENT]:
			for wet in [true, false]:
				var reference := ""
				for first in [HORN, SOUNDER]:
					_follow([PHONE])
					ferry.set_tide_hold(true)
					if wet:
						ferry.tick(.1, "west")
					_act(gate)
					_act(first)
					_act(first)
					_act(SOUNDER if first == HORN else HORN)
					_check(ferry.snapshot().verified, "reverse proof order failed")
					_check(not _act(helm).advance and ferry.status().target == helm, "missing preview")
					var result := _act(helm)
					_check(result.advance and result.event == "end" and result.ending_text.length() > 65, "missing short ending")
					_check(ferry.status().ending_text == result.ending_text and ferry.status().ending == result.ending, "epilogue/UI mismatch")
					_check(result.ending_text.contains("脱在舵台") == wet, "wet-foot variant mismatch")
					_check(result.ending_text.contains("中桥") == (gate == BRIDGE), "first door forgotten")
					if reference.is_empty():
						reference = result.ending_text
					_check(reference == result.ending_text, "order-dependent ending")
					var at_end := ferry.snapshot()
					for id in ACTIONS:
						_check(not _act(id).advance, "terminal action repeated")
					ferry.set_tide_hold(false)
					_check(ferry.tick(24.0, "west").is_empty() and ferry.snapshot() == at_end, "terminal state mutated")
				variants[reference] = true
	_check(variants.size() == 8, "expected distinct gate/helm/wet epilogues")


func _key() -> String:
	# Does not include last prose, which does not affect future transitions.
	return JSON.stringify([ferry.snapshot(), ferry.status().target])


func _graph() -> void:
	# Exhaust every reachable action-order state without ticking any timer.
	# Then prove each nonterminal state's visible compass reaches a valid finish.
	var queue := [[]]
	var visited := {}
	var cursor := 0
	while cursor < queue.size():
		var path: Array = queue[cursor]
		cursor += 1
		_follow(path)
		var key := _key()
		if visited.has(key):
			continue
		visited[key] = true
		nodes += 1
		var state := ferry.snapshot()
		var view := ferry.status()
		_check(view.objective.length() <= 24 and not view.objective.is_empty(), "bad objective " + str(view.objective))
		_check(state.verified == (state.seen_horn and state.seen_sounder), "premature proof")
		_check((state.route != "") == (state.bridge or state.wheel), "signature without door")
		if state.ending != "":
			_check(view.target == "" and state.verified and state.preview == state.ending, "invalid terminal")
			continue
		for id in ACTIONS:
			_follow(path)
			var result := _act(id)
			edges += 1
			var next := ferry.snapshot()
			_check(result.advance == (id in [VOICE, SILENT] and "ferry_" + state.preview == id and state.verified), "invalid final edge")
			_check(not state.bridge or next.bridge, "bridge trapped player")
			_check(not state.wheel or next.wheel, "wheel trapped player")
			_check(not state.verified or next.verified, "lost inference")
			if not visited.has(_key()):
				queue.append(path + [id])
		for choice in [VOICE, SILENT]:
			_follow(path)
			for i in 9:
				var target: String = ferry.status().target
				_check(target in ACTIONS, "unreachable compass target")
				if ferry.snapshot().verified:
					target = choice
				if ferry.interact(target).advance:
					break
			_check(ferry.snapshot().ending != "" and "ferry_" + ferry.snapshot().ending == choice, "softlock " + str(path))
	_check(nodes > 60 and edges > 300, "insufficient action coverage")
