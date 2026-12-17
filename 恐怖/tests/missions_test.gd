extends SceneTree
## Deterministic campaign regression test. No player save files or scene startup.
## Run: godot --headless --path . --script res://tests/missions_test.gd

const Campaign := preload("res://scripts/missions.gd")
const Echoes := preload("res://scripts/mission_echoes.gd")
const RECORDINGS := [
	["dock_log", "dock_key", "dock_power", "dock_radio", "dock_radio", "dock_key", "dock_radio", "dock_exit"],
	["clinic_b", "clinic_sign", "clinic_help", "clinic_c", "clinic_a", "clinic_gate", "clinic_gate", "clinic_a", "clinic_gate", "clinic_exit"],
	["archive_log", "archive_a", "archive_c", "archive_b", "archive_deck", "archive_deck", "archive_c", "archive_deck", "archive_exit"],
	["pump_link", "pump_link", "pump_a", "pump_c", "pump_link", "pump_a", "pump_cool", "pump_b", "pump_exit"],
	["tower_lens", "tower_relay", "tower_log", "tower_log", "tower_signal", "tower_exit"]
]
const NORMAL := [
	["dock_power", "dock_key", "dock_radio", "dock_exit"],
	["clinic_a", "clinic_b", "clinic_c", "clinic_b", "clinic_gate", "clinic_exit"],
	["archive_b", "archive_c", "archive_a", "archive_deck", "archive_exit"],
	["pump_a", "pump_b", "pump_exit"],
	["tower_lens", "tower_relay", "tower_signal", "tower_exit"]
]
const WITNESS := [
	["dock_log", "dock_key", "dock_power", "dock_radio", "dock_exit"],
	["clinic_b", "clinic_sign", "clinic_help", "clinic_c", "clinic_a", "clinic_gate", "clinic_exit"],
	["archive_log", "archive_a", "archive_c", "archive_b", "archive_deck", "archive_exit"],
	["pump_cool", "pump_link", "pump_c", "pump_b", "pump_exit"],
	["tower_relay", "tower_lens", "tower_log", "tower_signal", "tower_signal", "tower_signal", "tower_exit"]
]

var game := Campaign.new()
var restored := Campaign.new()
var checks := 0
var errors := 0
var transitions := 0


func _initialize() -> void:
	_routes()
	_mistakes()
	_samples()
	_tones()
	_load_defences()
	_graph()
	game.free()
	restored.free()
	print("MISSION_TEST checks=%d transitions=%d errors=%d" % [checks, transitions, errors])
	quit(1 if errors else 0)


func _check(value: bool, context: String) -> void:
	checks += 1
	if not value:
		errors += 1
		if errors <= 12:
			push_error(context)


func _wire(state: Dictionary) -> Dictionary:
	return JSON.parse_string(JSON.stringify(state))


func _restore(chapter: int, state: Dictionary, note: String) -> void:
	restored.begin(chapter, _wire(state))
	_check(restored.snapshot() == state, "Changed in JSON roundtrip: %s %s -> %s" % [note, state, restored.snapshot()])
	_check(game.status() == restored.status(), "UI changed on reload: " + note)


func _act(id: String) -> Dictionary:
	var result := game.interact(id)
	var s := game.snapshot()
	_check(result.message.length() > 0 and result.message.length() <= 85, "subtitle length: " + id)
	_check(result.event != "", "event missing: " + id)
	_check(result.advance == id.ends_with("_exit") or not result.advance, "false exit: " + id)
	_restore(s.chapter, s, id)
	return result


func _through(route: Array) -> Dictionary:
	var carry := {}
	var outcome := {}
	for c in range(game.chapter_count()):
		game.begin(c, _wire(carry))
		for i in range(route[c].size()):
			outcome = _act(route[c][i])
			_check(outcome.advance == (i == route[c].size() - 1), "wrong exit timing: %s/%s" % [c, i])
			if not outcome.advance:
				_check(outcome.checkpoint, "expected valid step to save: " + route[c][i])
		carry = game.snapshot()
	_check(outcome.ending_text.length() > 65, "missing ending text")
	_check(not outcome.checkpoint, "final save would lock the ending")
	return outcome


func _routes() -> void:
	_check(game.chapter_count() == NORMAL.size(), "expected five chapters")
	var standard := _through(NORMAL)
	_check(standard.ending == "没有回音的海", "wrong regular ending")
	_check(not game.snapshot().rescued and not game.snapshot().evidence, "invented rescue")
	_check(game.snapshot().route == "direct", "direct route")
	var air := NORMAL.duplicate(true)
	air[4].insert(3, "tower_signal")
	var broadcast := _through(air)
	_check(broadcast.ending == "所有船只请回答", "wrong broadcast")
	_check(standard.ending_text != broadcast.ending_text, "ending text repeated")
	var good := _through(WITNESS)
	_check(good.ending == "第七个名字", "witness not available")
	_check(game.snapshot().route == "cooled" and game.snapshot().quiet_dock, "lost optional branch")
	_check(game.snapshot().rescued and game.snapshot().evidence, "lost witness")
	_check(game.status().journal.contains("喇叭留给海鸥"), "previous chapter journal lost")
	_check(game.status().journal.contains("维护桥"), "bridge missing in journal")
	var choice := WITNESS.duplicate(true)
	choice[4].insert(6, "tower_signal")
	var cycled := _through(choice)
	_check(cycled.ending == standard.ending and cycled.ending_text != standard.ending_text, "rescue epilogue")
	var no_rescue := NORMAL.duplicate(true)
	no_rescue[4].insert(3, "tower_signal")
	no_rescue[4].insert(3, "tower_signal")
	_check(_through(no_rescue).ending == standard.ending, "leaked locked choice")


func _mistakes() -> void:
	game.begin(0, {})
	_check(_act("dock_radio").event == "locked", "unpowered")
	_act("dock_key")
	_act("dock_power")
	_check(_act("dock_radio").event == "alarm", "loud dock did not alert")
	_act("dock_log")
	_check(not game.snapshot().quiet_dock, "log retroactively quiet")
	_check(_act("dock_radio").event == "pattern", "duplicate alarm")
	game.begin(0)
	_act("dock_log")
	_act("dock_power")
	_act("dock_key")
	_check(_act("dock_radio").event == "radio", "quiet approach")
	game.begin(1)
	_check(_act("clinic_help").event == "locked", "unverified rescue")
	_act("clinic_c")
	_act("clinic_a")
	_check(_act("clinic_help").event == "rescue" and game.snapshot().rescued, "matching timestamps")
	_check(_act("clinic_gate").event == "locked", "unheard third recording bypassed")
	_act("clinic_b")
	_check(_act("clinic_gate").event == "chime", "lost rescue identity")
	game.begin(1)
	for id in ["clinic_b", "clinic_c", "clinic_a"]:
		_act(id)
	_check(_act("clinic_c").event == "locked", "wrong recording")
	_check(not _act("clinic_exit").advance, "gate bypass")
	_act("clinic_b")
	_check(_act("clinic_gate").event == "chime", "correct recording still blocked")
	game.begin(2)
	_check(_act("archive_a").event == "alarm" and game.snapshot().archive_fault, "wrong tape")
	_check(_act("archive_deck").checkpoint and not game.snapshot().archive_fault, "reset failed")
	_act("archive_b")
	var target: String = game.status().target
	var prior: Dictionary = game.snapshot().echoes
	_check(_act("archive_echo").checkpoint and game.status().journal.contains("失名的留言"), "optional bell record")
	_check(game.status().target == target and game.snapshot().echoes == prior and not game.snapshot().archive_fault, "bell altered recorder or reel")
	_act("archive_a")
	_check(game.snapshot().archive_fault and "archive_b" in game.snapshot().completed, "lost correct prefix")
	_act("archive_c")
	_check(not game.snapshot().archive_fault, "failed reel repair")
	_act("archive_a")
	_act("archive_deck")
	_check(_act("archive_exit").advance, "archive softlock")
	game.begin(3)
	_act("pump_a")
	_act("pump_b")
	_check(game.snapshot().machinery and game.snapshot().pressure == 7, "pressure")
	# This direct state test assumes the world's three-plate guard accepted E.
	# The engine-level integration also verifies that aiming alone is insufficient.
	var held: Dictionary = game.snapshot()
	var goal: String = game.status().target
	_check(_act("pump_trace").checkpoint and game.status().journal.contains("湿鞋回放"), "missing optional recorder")
	_check(held.active == game.snapshot().active and held.echoes == game.snapshot().echoes, "recorder toggled pump or samples")
	_check(goal == game.status().target and game.snapshot().pressure == 7, "recorder altered active route")
	_check(not _act("pump_trace").checkpoint, "duplicate recorder credited")
	_check(_act("pump_cool").event == "alarm" and not game.snapshot().machinery, "overload")
	_check(not _act("pump_exit").advance, "overpressure exit")
	_act("pump_a")
	_act("pump_c")
	_check(_act("pump_exit").advance and game.snapshot().route == "cooled", "recover overload")
	game.begin(4)
	_check(not _act("tower_exit").advance and _act("tower_signal").event == "locked", "unselected ending")
	_act("tower_lens")
	_act("tower_relay")
	_act("tower_signal")
	var saved := game.snapshot()
	_check(_act("tower_exit").ending == "没有回音的海", "sealed ending")
	game.begin(4, _wire(saved))
	_act("tower_signal")
	_check(_act("tower_exit").ending == "所有船只请回答", "replay other ending from signal checkpoint")


func _samples() -> void:
	var special := _through(RECORDINGS)
	_check(special.ending == "没有回音的海" and special.ending_text.contains("第八下"), "special epilogue")
	_check(game.snapshot().echoes.samples.size() == 4 and game.snapshot().echoes.mixed, "lost samples")
	var with_proof := RECORDINGS.duplicate(true)
	with_proof[4].insert(5, "tower_signal")
	with_proof[4].insert(5, "tower_signal")
	var proof := _through(with_proof)
	_check(proof.ending == "第七个名字" and proof.ending_text.contains("第八下"), "proof ending with samples")
	var missing := RECORDINGS.duplicate(true)
	missing[4].remove_at(3)
	var only_four := _through(missing)
	_check(not only_four.ending_text.contains("第八下"), "no mix should mean no epilogue")
	missing[1] = WITNESS[1].duplicate()
	var only_three := _through(missing)
	_check(not only_three.ending_text.contains("第八下") and game.snapshot().echoes.samples.size() == 3, "missing episode")
	game.begin(0)
	for id in ["dock_key", "dock_power", "dock_radio"]:
		_act(id)
	var legacy := game.snapshot()
	legacy.erase("echoes")
	game.begin(0, _wire(legacy))
	_check(_act("dock_radio").pattern == "lss", "older checkpoint sampling")
	_check(_act("dock_power").pattern == "sls", "wrong candidate sound")
	var wrong := _act("dock_radio")
	_check(wrong.pattern == "lss" and game.snapshot().echoes.samples.is_empty(), "wrong candidate accepted")
	_check(game.status().journal.contains("无名指"), "original evidence overwritten")
	_check(_act("dock_key").pattern == "ssl" and game.status().journal.contains("暂存"), "candidate subtitle")
	game.begin(0, _wire(game.snapshot()))
	_check(_act("dock_radio").event == "chime" and game.snapshot().echoes.samples.size() == 1, "candidate resume")
	_act("dock_radio")
	_check(game.snapshot().echoes.samples.size() == 1, "duplicate recording")
	game.begin(3)
	_act("pump_link")
	_check(_act("pump_link").pattern == "lsl", "valve rhythm")
	_act("pump_a")
	_check(_act("pump_link").pattern == "lsl" and game.snapshot().echoes.samples.is_empty(), "wrong valves")
	_act("pump_c")
	var before: Array = game.snapshot().active
	_check(_act("pump_link").event == "chime" and game.snapshot().active == before, "recording changed valve states")
	game.begin(4, {"chapter": 4, "completed": ["tower_log"], "echoes": {"samples": ["fake", "fake", 1, []], "mixed": true}})
	_check(not game.snapshot().echoes.mixed and game.snapshot().echoes.samples.is_empty(), "forged samples accepted")


func _tones() -> void:
	var sound_path := "res://assets/audio/clue.wav"
	var source: AudioStreamWAV = load(sound_path) if ResourceLoader.exists(sound_path) else AudioStreamWAV.load_from_file(sound_path)
	_check(source != null, "receiver bell missing")
	var original := source.data
	for pattern in ["lss", "sls", "ssl", "sll", "lsl"]:
		var wave := Echoes.render(pattern, source)
		_check(wave != null and wave.get_length() > 1.65 and wave.get_length() < 1.7, "duration " + pattern)
		var data := wave.data
		var stride := roundi(wave.mix_rate * Echoes.SLOT)
		for i in 3:
			var onset := 0
			var sustained := 0
			var gap := 0
			for j in stride:
				var sample := absi(data.decode_s16((i * stride + j) * 2))
				if j < wave.mix_rate * .1:
					onset += sample
				elif j > wave.mix_rate * .16 and j < wave.mix_rate * .34:
					sustained += sample
				elif j > wave.mix_rate * .43:
					gap += sample
			_check(onset > 100000 and gap == 0, "undetectable or smeared bell " + pattern)
			_check((sustained > 100000) == (pattern.substr(i, 1) == "l"), "wrong long/short PCM " + pattern)
	_check(source.data == original and Echoes.render("foo", source) == null, "source bell was mutated")


func _load_defences() -> void:
	game.begin(0, {"chapter": 3, "completed": ["dock_radio"]})
	_check(game.snapshot().completed.is_empty(), "future carry contaminated new game")
	game.begin(3, {"completed": [null, 4, 3.5, "fake", "pump_b", "tower_signal", "pump_link", "pump_link"],
		"active": ["pump_c", "pump_c", true, "dock_power", null], "last": ["bad"]})
	_check(game.snapshot().completed == ["pump_link"], "invalid saved ids")
	_check(game.snapshot().pressure == 2 and game.status().last == "", "invalid toggle or subtitle data")
	game.begin(2, {"completed": ["archive_c", "archive_a", "archive_deck"], "archive_fault": "true"})
	_check(game.status().target == "archive_b", "impossible tape order not salvaged")
	game.begin(4, {"completed": ["tower_signal", "tower_relay", "tower_lens"], "channel": "proof"})
	_check(game.snapshot().channel == "seal", "invalid proof state")
	var state := game.snapshot()
	var chapter := game.spec(4)
	state.completed.clear()
	chapter.ids.clear()
	_check(not game.snapshot().completed.is_empty() and not game.spec(4).ids.is_empty(), "mutable alias")
	var before := game.snapshot()
	_check(game.interact("clinic_gate").event == "locked" and game.snapshot() == before, "cross-chapter mutation")
	game.begin(1, {"completed": "invalid", "chapter": "bad"})
	_check(game.snapshot().completed.is_empty(), "malformed save")


func _key(state: Dictionary) -> String:
	var ids: Array = state.completed.duplicate()
	ids.sort()
	var active: Array = state.active.duplicate()
	active.sort()
	return JSON.stringify([ids, active, state.quiet_dock, state.verified, state.archive_fault, state.channel, state.echoes])


func _graph() -> void:
	# Enumerate every legal state per chapter up to equivalent visitation order.
	# Check each possible interaction, then ensure following the HUD from *any*
	# state reaches a legitimate exit within a finite number of actions.
	for c in range(game.chapter_count()):
		var def := game.spec(c)
		_check(def.intro.length() <= 60 and def.title.length() <= 12, "title/intro length")
		var queue: Array = [{}]
		if c == 4:
			queue.append({"chapter": 3, "completed": ["clinic_help", "archive_log"]})
		var visited := {}
		while not queue.is_empty():
			var source: Dictionary = queue.pop_back()
			game.begin(c, source)
			var s := game.snapshot()
			var fingerprint := _key(s)
			if visited.has(fingerprint):
				continue
			visited[fingerprint] = true
			var status := game.status()
			_check(status.target in def.ids, "bad target %s" % status)
			_check(status.objective.length() <= 24 and status.journal.length() > 20, "bad HUD")
			var reachable := false
			for i in range(12):
				var change := game.interact(game.status().target)
				if change.advance:
					reachable = true
					break
			_check(reachable, "HUD loop from %s" % s)
			for id in def.ids:
				game.begin(c, s)
				var result := _act(id)
				transitions += 1
				if not result.advance:
					queue.append(game.snapshot())
		print("MISSION_GRAPH chapter=%d states=%d" % [c, visited.size()])
