extends RefCounted
## A read-only collation of discovered records. Bookmarks describe the last
## main clear; the shelf has no per-item provenance or chronological order.
## Never interpolate save text. The only output words are authored here.

const Book := preload("res://scripts/mission_book.gd")
const Echoes := preload("res://scripts/mission_echoes.gd")

# Each topic needs every base record. Use the first corroborated reading;
# neither optional findings nor missed alternatives get blank placeholders.
const TOPICS := [
	{
		"name": "七下", "requires": ["dock_radio","clinic_b","archive_a"],
		"readings": [
			[["clinic_a","archive_log"],"01·02·03","收梯后第九分钟，纸上有人按铃。乙床的录音，恰好从 02:09 开始。"],
			[["archive_echo"],"01·02·03","铃井只剩一声闷响。没报工号的那个人，和乙床一样，都在说自己还在。"],
			[[],"01·02·03","值班室里七下，乙床边七下。船铃呢？第七下却只响了一半。"]
		]
	},
	{
		"name": "左手套", "requires": ["dock_key","clinic_b","tower_lens"],
		"readings": [
			[["clinic_help"],"01·02·05","毛玻璃上是她的右手。塔光扫过一整排床，只照出左手套。"],
			[["pump_link"],"01·02·04·05","桥那头也有只黄手套在挥。离得太远，看不清是哪只手。"],
			[[],"01·02·05","她问的是一只。北塔的光扫过去，海上的每只枕头上都有一只。"]
		]
	},
	{
		"name": "杯沿", "requires": ["clinic_a","clinic_c","archive_deck"],
		"readings": [
			[["echo:clinic_gate"],"02·03","收梯令响过两次。回声里，同一张工牌也打了两次下班。"],
			[["tower_log"],"02·03·05","两声收梯之间，钟走了十七分钟。黑匣最后一行，日期却已经是明天。"],
			[[],"02·03","两声收梯隔了十七分钟。重复得最像的，偏偏是杯沿那一声。"]
		]
	}
]


static func _evidence(records: Variant, samples: Variant) -> Dictionary:
	var found := {}
	if not records is Array or records.size() > 128:
		return found
	for id in records:
		if id is String and id.length() <= 32 and id in Book.RECORDS:
			found[id] = true
	if samples is Array and samples.size() <= 8:
		for id in samples:
			if not id is String or id.length() > 32 or id not in found:
				continue
			for card in Echoes.CARDS:
				if id == card.source and (card.answer.is_empty() or card.answer in found):
					found["echo:"+id] = true
	return found


static func _ordered(done: Array, wanted: Array) -> bool:
	var previous := -1
	for id in wanted:
		var at := done.find(id)
		if at <= previous or done.count(id) != 1:
			return false
		previous = at
	return true


static func _route(m: Dictionary, pool: Dictionary) -> String:
	# The route is *never* reconstructed from the union. Old saves without
	# one of these facts simply omit that leg rather than inventing a choice.
	var done: Array = m.completed
	var parts: Array[String] = []
	if "dock_radio" in pool and _ordered(done,["dock_radio","dock_exit"]):
		if "dock_log" not in done or _ordered(done,["dock_radio","dock_log","dock_exit"]):
			parts.append("01 喇叭响过")
		elif "dock_log" in pool and _ordered(done,["dock_log","dock_radio","dock_exit"]):
			parts.append("01 听筒")
	if pool.has_all(["archive_a","archive_b","archive_c","archive_deck"]):
		if _ordered(done,["archive_b","archive_c","archive_a","archive_deck","archive_exit"]):
			parts.append("03 正接")
		elif "archive_log" in pool and _ordered(done,["archive_log","archive_a","archive_c","archive_b","archive_deck","archive_exit"]):
			parts.append("03 倒接")
	var valves = m.get("active")
	if "pump_exit" in done and valves is Array and valves.size() <= 5:
		var count: int = valves.size() - valves.count("pump_link")
		if count == 2 and "pump_a" in valves and "pump_b" in valves:
			parts.append("04 主泵直排")
		elif count == 3 and "pump_cool" in valves and "pump_c" in valves and "pump_b" in valves:
			parts.append("04 冷却排水")
	return "" if parts.is_empty() else "最近主线　" + "　".join(parts)


static func compose(row: Dictionary, basis: Dictionary) -> Dictionary:
	# Both arguments must come from a single validated v1 read. basis is
	# Slots.playable_basis(row.basis), not a live checkpoint or a replay.
	# The original transcript and the leaf share the same filtered ID sets.
	var view := {"records":{},"samples":{},"leaf":""}
	var rev = row.get("revision")
	var m = basis.get("mission")
	var chapter = basis.get("chapter")
	if not row.get("kind") is String or row.kind != "stillwater.case" or not (rev is int or rev is float) or rev != 1:
		return view
	if not (chapter is int or chapter is float) or chapter != 4 or not m is Dictionary:
		return view
	if not m.get("completed") is Array or m.completed.size() > 128 or "tower_exit" in m.completed:
		return view
	for id in ["dock_exit","clinic_exit","archive_exit","pump_exit","tower_lens","tower_relay","tower_signal"]:
		if id not in m.completed:
			return view
	if not m.get("channel") is String or m.channel not in ["seal","air","proof"] or not row.get("endings") is Dictionary:
		return view
	if not row.get("samples") is Array or row.samples.size() > 8:
		return view
	var pool := _evidence(row.get("records"),row.samples)
	for id: String in pool:
		if id.begins_with("echo:"):
			view.samples[id.trim_prefix("echo:")] = true
		else:
			view.records[id] = true
	var ending = row.endings.get(m.channel)
	if ending is Dictionary and ending.get("main") is bool and ending.main:
		view.leaf = _fold(m,pool)
	return view


static func _fold(m: Dictionary, pool: Dictionary) -> String:
	var echoes = m.get("echoes")
	var book := _evidence(m.completed,echoes.get("samples") if echoes is Dictionary else [])
	var lines: Array[String] = []
	var merged := false
	for topic in TOPICS:
		if not pool.has_all(topic.requires):
			continue
		for reading in topic.readings:
			if not pool.has_all(reading[0]):
				continue
			var same := book.has_all(topic.requires) and book.has_all(reading[0])
			merged = merged or not same
			lines.append("%s　%s　%s\n%s" % ["书签" if same else "合卷",reading[1],topic.name,reading[2]])
			break
	if lines.is_empty():
		return ""
	var route := _route(m,pool)
	var head := "证物索引　/　卷尾对照"
	if not route.is_empty():
		head += "\n" + route
	head += "\n书签：最近主线书签有这些记录。"
	if merged:
		head += "合卷：还用了其他已收录的记录。"
	return head + "\n" + "\n".join(lines)
