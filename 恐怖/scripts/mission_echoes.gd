extends RefCounted
## Optional receiver puzzle. All four field recordings are independent of the
## three principal endings. Re-listening never consumes a source or toggles a
## puzzle on the player's behalf. Sound lengths are also transcribed in the log.

const CARDS := [
	{
		"source": "dock_radio", "place": "北值班室电台", "call": "lss",
		"rule": "把三拍倒过来。", "where": "配电箱、吊机或维修簿",
		"probes": {"dock_power": ["配电箱", "sls"], "dock_key": ["吊机", "ssl"], "dock_log": ["维修簿", "lss"]},
		"answer": "dock_key", "memory": "吊机的钢绳在唱。夹层里是唐汀的第一句话：「我忘了退卡。」"
	},
	{
		"source": "clinic_gate", "place": "负压门", "call": "sll",
		"rule": "长短互换，位置不变。", "where": "甲床、乙床或丙床",
		"probes": {"clinic_a": ["甲床", "lss"], "clinic_b": ["乙床", "ssl"], "clinic_c": ["丙床", "sls"]},
		"answer": "clinic_a", "memory": "甲床的杯子下面传来一句：「有人用我的工牌，打了两次下班。」"
	},
	{
		"source": "archive_deck", "place": "北侧磁带机", "call": "ssl",
		"rule": "把第一拍移到末尾。", "where": "甲、乙或丙档架",
		"probes": {"archive_a": ["甲架", "ssl"], "archive_b": ["乙架", "lsl"], "archive_c": ["丙架", "sls"]},
		"answer": "archive_c", "memory": "报号带的空隙里印着一小段笑声。「另一个我，连手套都戴反了。」"
	},
	{
		"source": "pump_link", "place": "东上层维护桥", "call": "lsl",
		"rule": "西、东、上层三阀依次代表三拍；长开，短关。冷却另算。",
		"where": "", "probes": {}, "answer": "", "memory": "铜管里涌出的最后一句是：「替我问问它，海那头冷不冷。」"
	}
]

const KEY := "tower_log"
const SLOT := .56
const SHORT := .125
const LONG := .415

var chapter := 0
var samples: Array = []
var armed := false
var probe := ""
var mixed := false


func restore(index: int, saved: Dictionary, done: Array, same_chapter: bool) -> void:
	chapter = index
	samples.clear()
	armed = false
	probe = ""
	mixed = false
	var found = saved.get("samples", [])
	if found is Array:
		for card in CARDS:
			if card.source in found and card.source in done and (card.answer == "" or card.answer in done):
				samples.append(card.source)
	if not same_chapter:
		return
	if chapter == CARDS.size():
		mixed = samples.size() == CARDS.size() and KEY in done and saved.get("mixed") is bool and saved.mixed
		return
	var card: Dictionary = CARDS[chapter]
	if card.source in done and card.source not in samples and saved.get("listening") is bool and saved.listening:
		armed = true
		var chosen = saved.get("probe")
		if chosen is String and chosen in card.probes and chosen in done:
			probe = chosen


func snapshot() -> Dictionary:
	return {"samples": samples.duplicate(), "listening": armed, "probe": probe, "mixed": mixed}


static func transcript(pattern: String) -> String:
	var words: Array = []
	for beat in pattern:
		words.append("长" if beat == "l" else "短")
	return "·".join(words)


func _tone(pattern: String, text: String, save: bool) -> Dictionary:
	return {"message": text, "event": "pattern", "pattern": pattern, "checkpoint": save,
		"advance": false, "ending": "", "ending_text": ""}


func _accept(text: String) -> Dictionary:
	armed = false
	probe = ""
	return {"message": text, "event": "chime", "checkpoint": true, "advance": false,
		"ending": "", "ending_text": ""}


func _valves(active: Array) -> String:
	var sound := ""
	for id in ["pump_a", "pump_b", "pump_c"]:
		sound += "l" if id in active else "s"
	return sound


func listen(id: String, done: Array, active: Array) -> Dictionary:
	if id not in done:
		return {}
	if chapter == CARDS.size():
		if id == KEY and samples.size() == CARDS.size() and not mixed:
			mixed = true
			return _accept("四段回声已合轨。黑匣还有第五道呼吸声。执行任一预案后，留意最后那一拍。")
		return {}
	var card: Dictionary = CARDS[chapter]
	if card.source not in done or card.source in samples:
		return {}
	if id == card.source:
		var pattern: String = card.call
		var prompt := "〔%s〕%s" % [transcript(pattern), card.rule]
		if not armed:
			armed = true
			return _tone(pattern, prompt + " 采样方法已记入日志。", true)
		if chapter == 3:
			if _valves(active) != pattern:
				return _tone(pattern, prompt + " 目前：" + transcript(_valves(active)), false)
		elif probe == "":
			return _tone(pattern, prompt + " 复查" + card.where + "后回这里核对。", false)
		elif probe != card.answer:
			probe = ""
			return _tone(pattern, "回声不符。原拍" + prompt + " 换一处复查再来。", true)
		samples.append(id)
		var message := "采样 %d/4　%s" % [samples.size(), card.memory]
		if chapter == 3:
			message += " 别忘将门压调回七格。"
		return _accept(message)
	if armed and id in card.probes:
		var response: Array = card.probes[id]
		var changed := id != probe
		probe = id
		return _tone(response[1], "%s〔%s〕已暂存。可换一处，或返回%s比对。" % [
			response[0], transcript(response[1]), card.place], changed)
	return {}


func invitation(id: String) -> String:
	if chapter < CARDS.size() and id == CARDS[chapter].source and id not in samples and not armed:
		return " 再查此处可采样。"
	if chapter == CARDS.size() and id == KEY and not mixed and samples.size() == CARDS.size():
		return " 再查黑匣可合轨。"
	return ""


func journal(done: Array, active: Array) -> String:
	var text := "回声采样　%d/4　" % samples.size()
	if chapter == CARDS.size():
		if mixed:
			text += "黑匣已经合轨。执行任一预案后会播放余音。"
		elif samples.size() == CARDS.size():
			text += "四段齐全。取证后再查灯室黑匣，把四段录音合轨。"
		else:
			text += "前四站各有一段。下次值班集齐后，在北塔复查黑匣能听见余音。"
	else:
		var card: Dictionary = CARDS[chapter]
		if card.source in samples:
			text += "本站已归档。四站齐全后在北塔复查灯室黑匣。"
		elif not armed:
			text += "复查%s可接收三拍暗号。每站一段，四段可在北塔合轨。" % card.place
			if card.source not in done:
				text += " 要先让设备正常运行。"
		else:
			text += "原拍〔%s〕%s\n" % [transcript(card.call), card.rule]
			if chapter == 3:
				text += "目前〔%s〕。按节拍调阀后返回维护桥比对。建议先关冷却塔；归档后再调回七格。" % transcript(_valves(active))
			else:
				text += "复查%s采集节拍，再到%s比对；最后一次采样为准。未读的物件先取证。" % [card.where, card.place]
				if probe != "":
					text += "\n暂存　%s〔%s〕" % [card.probes[probe][0], transcript(card.probes[probe][1])]
	if not samples.is_empty():
		for entry in CARDS:
			if entry.source in samples:
				text += "\n• " + entry.memory
	return text


func epilogue() -> String:
	if not mixed or samples.size() != CARDS.size():
		return ""
	return "\n\n余音　/　第八下\n四段录音合在一起时，多出一小截谁也没说过的话。\n「海那头不冷。把手套留给她吧。」\n黑匣响了第八下。那只一直朝海的麦克风，轻轻地吐了一口气。"


static func render(pattern: String, struck: AudioStreamWAV) -> AudioStreamWAV:
	# Re-envelope the station's own bell strike. Fixed PCM intervals do not
	# drift when a slow display misses a frame, and pause with the mission.
	if struck == null or struck.stereo or struck.format != AudioStreamWAV.FORMAT_16_BITS:
		return null
	if pattern.length() != 3:
		return null
	var source := struck.data
	var rate := struck.mix_rate
	var frames := roundi(rate * SLOT)
	var start := roundi(rate * .055)
	var tail := maxi(1, roundi(rate * .032))
	var total := PackedByteArray()
	total.resize(3 * frames * 2)
	total.fill(0)
	for i in range(3):
		var beat := pattern.substr(i, 1)
		if beat not in ["s", "l"]:
			return null
		var count := roundi(rate * (LONG if beat == "l" else SHORT))
		if (start + count) * 2 > source.size():
			return null
		var pos := i * frames * 2
		var part := source.slice(start * 2, (start + count) * 2)
		for j in range(tail):
			var rise := j * 2
			var fall := (count - 1 - j) * 2
			var fade := float(j) / tail
			part.encode_s16(rise, roundi(part.decode_s16(rise) * minf(1., fade * 5.)))
			part.encode_s16(fall, roundi(part.decode_s16(fall) * fade))
		for j in range(count):
			total.encode_s16(pos + 2 * j, part.decode_s16(2 * j))
	var result := AudioStreamWAV.new()
	result.format = AudioStreamWAV.FORMAT_16_BITS
	result.mix_rate = rate
	result.data = total
	return result
