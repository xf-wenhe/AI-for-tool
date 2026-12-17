extends Node
## Stillwater Signal / campaign state. Only permanent facts enter completed.
## Temporary switch positions live in active. All other fields are reproducible
## from those facts except voice verification, the tape fault and preview channel.

const Echoes := preload("res://scripts/mission_echoes.gd")
const FieldCase := preload("res://scripts/field_case_model.gd")
const BOOK := preload("res://scripts/mission_book.gd")
const BEDS := ["clinic_a", "clinic_b", "clinic_c"]
const FORWARD := ["archive_b", "archive_c", "archive_a"]
const BACKWARD := ["archive_a", "archive_c", "archive_b"]
const REEL := {
	"archive_a": "甲 · 回铃", "archive_b": "乙 · 潮尺", "archive_c": "丙 · 报号"
}
const VALVES := {
	"pump_a": ["西阀", 4], "pump_b": ["东阀", 3],
	"pump_c": ["上层阀", 2], "pump_cool": ["冷却塔", 2]
}
const DIRECT := ["pump_a", "pump_b"]
const COOLED := ["pump_cool", "pump_c", "pump_b"]
const EXITS := ["dock_exit", "clinic_exit", "archive_exit", "pump_exit", "tower_exit"]

var _echoes := Echoes.new()
var _field := FieldCase.new()
var _receiver: AudioStreamPlayer
var _patterns := {}
var _chapter := 0
var _done: Array = []
var _on: Array = []
var _verified := false
var _fault := false
var _channel := ""
var _last := ""


func chapter_count() -> int:
	return BOOK.CHAPTERS.size()


func spec(chapter: int) -> Dictionary:
	return BOOK.CHAPTERS[clampi(chapter, 0, chapter_count() - 1)].duplicate(true)


func begin(chapter: int, saved: Dictionary = {}) -> void:
	_chapter = clampi(chapter, 0, chapter_count() - 1)
	_echoes = Echoes.new()
	_done.clear()
	_on.clear()
	_verified = false
	_fault = false
	_channel = ""
	_last = ""
	var old = saved.get("chapter", _chapter)
	if not (old is int or old is float) or old < 0 or old > _chapter or old != int(old):
		_echoes.restore(_chapter, {}, _done, false)
		_field.restore(_chapter)
		return
	_field.restore(_chapter, saved)
	var permitted: Array = []
	for n in range(int(old) + 1):
		permitted.append_array(BOOK.CHAPTERS[n].ids)
	var prior = saved.get("completed", [])
	if prior is Array:
		for id in prior:
			if id is String and id in permitted and id not in VALVES and id not in _done:
				_done.append(id)
	if int(old) >= 3:
		var valves = saved.get("active", [])
		if valves is Array:
			for id in VALVES:
				if id in valves:
					_on.append(id)
	var recordings = saved.get("echoes", {})
	if recordings is Dictionary:
		_echoes.restore(_chapter, recordings, _done, int(old) == _chapter)
	else:
		_echoes.restore(_chapter, {}, _done, false)
	# A chapter handoff keeps documents, rescue and route outcomes, not the previous clue.
	if int(old) != _chapter:
		return
	if _chapter == 1:
		_verified = saved.get("verified") is bool and saved.verified and _all(BEDS)
	if _chapter == 2:
		_repair_reel_order()
		_fault = saved.get("archive_fault") is bool and saved.archive_fault and not _all(FORWARD)
	if _chapter == 4 and "tower_signal" in _done:
		var mode = saved.get("channel", "")
		_channel = mode if mode in _channels() else "seal"
	if saved.get("last") is String:
		_last = saved.last.left(100)


func _all(ids: Array) -> bool:
	for id in ids:
		if id not in _done:
			return false
	return true


func _quiet() -> bool:
	return "dock_log" in _done and (
		"dock_radio" not in _done or _done.find("dock_log") < _done.find("dock_radio")
	)


func _proof() -> bool:
	return _all(["clinic_help", "archive_log", "tower_log"])


func _channels() -> Array:
	return ["seal", "air", "proof"] if _proof() else ["seal", "air"]


func _route() -> String:
	if "pump_exit" not in _done:
		return ""
	return "cooled" if "pump_cool" in _on else "direct"


func snapshot() -> Dictionary:
	var active := _on.duplicate()
	if "pump_link" in _done:
		active.append("pump_link")
	var pressure := _pressure()
	var state := {
		"chapter": _chapter, "completed": _done.duplicate(), "active": active,
		"echoes": _echoes.snapshot(),
		"verified": _verified, "quiet_dock": _quiet(), "rescued": "clinic_help" in _done,
		"archive_fault": _fault, "pressure": pressure, "cooled": "pump_cool" in _on,
		"machinery": _chapter == 3 and pressure > 0 and pressure <= 7,
		"route": _route(), "evidence": _proof(), "channel": _channel, "last": _last
	}
	var note := _field.snapshot()
	if not note.is_empty():
		state[FieldCase.KEY] = note
	return state


func _reply(text: String, event := "inspect", save := false, advance := false) -> Dictionary:
	return {
		"message": text, "event": event, "checkpoint": save, "advance": advance,
		"ending": "", "ending_text": ""
	}


func _record(id: String, event := "clue", prefix := "") -> Dictionary:
	var fresh := id not in _done
	if fresh:
		_done.append(id)
	var notice := _echoes.invitation(id) if fresh else ""
	return _reply(prefix + str(BOOK.RECORDS[id][1]) + notice, event if fresh else "inspect", fresh)


func _exit(id: String) -> Dictionary:
	if id not in _done:
		_done.append(id)
	return _reply("前往" + str(BOOK.CHAPTERS[_chapter + 1].title), "exit", false, true)


func interact(id: String) -> Dictionary:
	if EXITS[_chapter] in _done:
		return _reply("这次值班已在此处交接。", "locked")
	# Field objects are not chapter devices. Do not consume an armed
	# receiver, a checklist slot, or the player's last mainline clue.
	var side := _field.interact(id)
	if not side.is_empty():
		return side
	if id not in BOOK.CHAPTERS[_chapter].ids:
		return _reply("这里没有可操作的设备。", "locked")
	var result := _echoes.listen(id, _done, _on)
	if not result.is_empty():
		_last = result.message
		return result
	match _chapter:
		0: result = _dock(id)
		1: result = _clinic(id)
		2: result = _archive(id)
		3: result = _pump(id)
		_: result = _tower(id)
	_last = result.message
	return result


func _dock(id: String) -> Dictionary:
	match id:
		"dock_exit":
			if "dock_radio" in _done:
				return _exit(id)
			return _reply("潮闸在等北值班室的信号。先接通广播。", "locked")
		"dock_radio":
			if "dock_power" not in _done:
				return _reply("值班室没电。西侧工具棚有配电箱。", "locked")
			if "dock_key" not in _done:
				return _reply("卡槽还是空的。东边吊机挂着一只黄手套。", "locked")
			if "dock_radio" in _done:
				return _record(id)
			if _quiet():
				return _record(id, "radio", "切至听筒，喇叭没有响。")
			return _record(id, "alarm", "喇叭突然啸叫！关灯躲起来。")
		"dock_log":
			return _record(id)
		_:
			return _record(id, "switch")


func _can_rescue() -> bool:
	return _all(["clinic_a", "clinic_c"]) or _all(["clinic_sign", "clinic_b"])


func _identity() -> bool:
	return _verified or "clinic_help" in _done or "clinic_sign" in _done


func _clinic(id: String) -> Dictionary:
	match id:
		"clinic_exit":
			if "clinic_gate" in _done:
				return _exit(id)
			return _reply("备用楼梯前的负压门还锁着。", "locked")
		"clinic_gate":
			if not _all(BEDS):
				var count := 0
				for bed in BEDS:
					if bed in _done:
						count += 1
				return _reply("负压门已收到 %d/3 段录音。收齐甲、乙、丙的床头录音后再复核。" % count, "locked")
			if not _identity():
				return _reply("三段录音已收齐，声纹还没复核。重听没有重复的那段，或查中央值班台。", "locked")
			return _record(id, "chime")
		"clinic_help":
			if not _can_rescue():
				return _reply("呼叫器还缺核对凭据。比对甲、丙两段回声，或把乙床录音与中央签字核对。", "locked")
			return _record(id, "rescue")
		"clinic_sign":
			return _record(id)
		_:
			if _all(BEDS) and not _identity():
				if id == "clinic_b":
					_verified = true
					return _reply("这条声纹只出现过一次。乙床通过复核。西北隔离室仍有人等你。", "chime", true)
				return _reply("搪瓷杯又响了一遍。甲和丙是同一句话。重听不在其中的那一段。", "locked")
			return _record(id, "radio")


func _reels() -> Array:
	var selected: Array = []
	for id in _done:
		if id in FORWARD:
			selected.append(id)
	return selected


func _reverse() -> bool:
	return "archive_log" in _done and "archive_a" in _done and (
		"archive_b" not in _done or _done.find("archive_a") < _done.find("archive_b")
	)


func _sequence() -> Array:
	return BACKWARD if _reverse() else FORWARD


func _repair_reel_order() -> void:
	# Salvage the valid prefix if an older checkpoint contains a non-sequential selection.
	var order := _sequence()
	var accepted := 0
	for id in _reels():
		if id == order[accepted]:
			accepted += 1
		else:
			_done.erase(id)
	if accepted < FORWARD.size():
		_done.erase("archive_deck")


func _archive(id: String) -> Dictionary:
	match id:
		"archive_log":
			return _record(id)
		"archive_echo":
			return _record(id, "well")
		"archive_exit":
			if "archive_deck" in _done:
				return _exit(id)
			return _reply("货梯仍在读带。请将三段原带接好，回北侧磁带机播放。", "locked")
		"archive_deck":
			if not _all(FORWARD):
				var reset := _fault
				_fault = false
				var lead := "灯丝已复位，已接好的部分保留。" if reset else ""
				var direction := "倒接中，机身刻字从右往左读。" if _reverse() else "正接时，机身刻字从左往右读。"
				if "archive_log" in _done and _reels().is_empty():
					direction = "可按刻字正接或倒接，第一段决定方向。"
				return _reply(lead + direction, "switch" if reset else "inspect", reset)
			return _record(id, "radio")
	if id in _done:
		return _record(id)
	var count := _reels().size()
	var next: String = _sequence()[count]
	if id != next and not (count == 0 and "archive_log" in _done and id == BACKWARD[0]):
		var already := _fault
		_fault = true
		return _reply("卡带，灯丝断了！已接好的部分仍在。送入「%s」可恢复。" % REEL[next],
			"locked" if already else "alarm")
	_fault = false
	return _record(id, "clue", "接带 %s/3　" % (count + 1))


func _pressure() -> int:
	var value := 0
	for id in _on:
		value += int(VALVES[id][1])
	return value


func _pump(id: String) -> Dictionary:
	# The world checks a real three-plate crossing before dispatching this E.
	# Reading the recorder is not a pressure switch or a rhythm candidate.
	if id == "pump_trace":
		return _record(id, "radio")
	if id == "pump_link":
		return _record(id, "switch")
	if id == "pump_exit":
		if _pressure() == 7:
			return _exit(id)
		return _reply("刻度 %d / 7。必须恰好七格。可重复操作阀门关闭它。" % _pressure(), "locked")
	var was_over := _pressure() > 7
	var opened := id not in _on
	if opened:
		_on.append(id)
		_on.sort()
	else:
		_on.erase(id)
	var pressure := _pressure()
	var change := "%s%s。当前 %d / 7。" % [VALVES[id][0], "开启" if opened else "关闭", pressure]
	if pressure > 7:
		return _reply(change + "过载！关掉多余的阀门，别在原地停留。", "locked" if was_over else "alarm")
	if pressure == 7:
		var route := "冷却排水可保全原件。" if "pump_cool" in _on else "主泵直排会淹湿防潮柜。"
		return _reply(change + route + "过北门时生效，出门前仍可调阀。", "chime", true)
	return _reply(change + "西四、东三、上二、冷却二。", "machinery", true)


func _tower(id: String) -> Dictionary:
	match id:
		"tower_exit":
			if _channel.is_empty():
				return _reply("先在灯室广播台试听一个预案。天台只执行你选中的那一个。", "locked")
			_done.append(id)
			var end := _ending()
			var result := _reply(end.title, "ending", false, true)
			result.ending = end.title
			result.ending_text = end.text
			return result
		"tower_signal":
			if not _all(["tower_lens", "tower_relay"]):
				return _reply("装好基座透镜和中层继电器，再测试广播台。", "locked")
			var choices := _channels()
			if id not in _done:
				_done.append(id)
			_channel = choices[(choices.find(_channel) + 1) % choices.size()]
			var card: Array = BOOK.CHANNELS[_channel]
			return _reply("试听「%s」%s 再按切换；上天台执行。" % [card[0], card[1]], "radio", true)
		"tower_log":
			return _record(id, "clue")
		_:
			return _record(id, "switch")


func _ending() -> Dictionary:
	var title := ""
	var text := ""
	var rescued := "clinic_help" in _done
	match _channel:
		"proof":
			title = "第七个名字"
			text = "针尖在纸带上落了七次。对岸的报务员把第七行从纸背翻出来，念给身边的人听，没碰话筒。\n\n清晨六点，唐汀带着两只颜色略有不同的黄手套，来找我一起签字。她划掉了「六人到齐」，写下七。"
		"air":
			title = "所有船只请回答"
			text = "我按下全频广播，第一艘船立刻回头了。天亮前，整片海都亮起灯来。\n\n十七分钟后，岸上每一部关机的收音机都开始用我的声音报出船名。那天以后，夜里再也没有船敢靠岸。"
			text += "\n\n" + ("唐汀坐在救生舱里，捂住了我的嘴。电台仍然在说话。" if rescued else "空船舱里多了一只右手套。它从雾里带回的只有这一样。")
		_:
			title = "没有回音的海"
			text = "我合上封存闸。潮水退到桥桩下面，台长终于说完了那句「收梯」。整座站第一次像一间空屋。"
			text += "\n\n" + ("唐汀从撤离廊追上来，和我并排等天亮。岸上的册子还是六行。我们决定明天亲自去补第七行。" if rescued else "岸上的册子还是六行。我睡着以后，站里还有一只呼叫灯在闪。七下，停一停，再七下。")
	if _route() == "cooled":
		text += "\n\n冷却柜里的原始纸带还在。潮退后，有人来领走了它。"
	elif _route() == "direct":
		text += "\n\n主泵灌湿防潮柜。墨迹退去，纸上只剩一排小孔。"
	if "pump_link" in _done and rescued:
		text += " 唐汀说，走维护桥时有人在下面托了她一把。"
	return {"title": title, "text": text + _echoes.epilogue()}

# Return a genuine, reachable world ID. Every legal transition moves the
# recommendation closer to one solution even after arbitrary switch toggles.
func _pump_goal() -> Array:
	var pressure := _pressure()
	if pressure == 7:
		return ["pump_exit", "已达七格 · 通过北侧排水门"]
	var route: Array = COOLED if "pump_c" in _on or "pump_cool" in _on else DIRECT
	for id in _on:
		if id not in route:
			return [id, "刻度 %d/7 · 关闭多余的阀" % pressure]
	for id in route:
		if id not in _on:
			return [id, "刻度 %d/7 · 调至七格" % pressure]
	return ["pump_exit", "检查北侧排水门"]


func _goal() -> Array:
	match _chapter:
		0:
			if "dock_power" not in _done:
				return ["dock_power", "在西侧工具棚复位配电箱"]
			if "dock_key" not in _done:
				return ["dock_key", "取回东侧吊机的绝缘卡"]
			if "dock_radio" not in _done:
				return ["dock_radio", "在北值班室接通北塔"]
			return ["dock_exit", "沿东北坡道通过潮闸"]
		1:
			if "clinic_a" not in _done:
				return ["clinic_a", "收听西南甲床录音"]
			if "clinic_b" not in _done:
				return ["clinic_b", "收听东南乙床录音"]
			if "clinic_c" not in _done:
				return ["clinic_c", "收听东北丙床录音"]
			if not _identity():
				return ["clinic_b", "重听没有重复的那条声纹"]
			if "clinic_gate" not in _done:
				return ["clinic_gate", "复核北侧负压门"]
			return ["clinic_exit", "过净区连接桥，沿楼梯上行"]
		2:
			var n := _reels().size()
			if n < 3:
				var next: String = _sequence()[n]
				var verb := "修复卡带" if _fault else "接入原带"
				return [next, "%s %d/3 · %s" % [verb, n, REEL[next]]]
			if "archive_deck" not in _done:
				return ["archive_deck", "在北侧磁带机还原录音"]
			return ["archive_exit", "搭乘北侧货梯离开"]
		3:
			return _pump_goal()
		_:
			if "tower_lens" not in _done:
				return ["tower_lens", "装回基座透镜"]
			if "tower_relay" not in _done:
				return ["tower_relay", "装回中层继电器"]
			if _channel.is_empty():
				return ["tower_signal", "在灯室广播台试听预案"]
			return ["tower_exit", "天台执行「%s」· 广播台可改" % BOOK.CHANNELS[_channel][0]]


func _side_tasks() -> Array:
	var tasks: Array = []
	match _chapter:
		0:
			if "dock_log" not in _done:
				tasks.append("工棚维修簿：可找到关闭广播喇叭的办法。" if "dock_radio" not in _done else "回工棚取回遗漏的维修簿。")
			elif _quiet():
				tasks.append("已切至听筒。码头喇叭保持静默。")
		1:
			if "clinic_sign" not in _done:
				tasks.append("到中央值班台查看第七行签名。")
			if "clinic_help" not in _done:
				if _can_rescue():
					tasks.append("西北隔离室的呼叫器已能接通。离开前可去救出唐汀。")
				else:
					tasks.append("救援：比对甲、丙两条录音，或拿乙床录音核对值班台签名，再去西北隔离室。")
			else:
				tasks.append("已远程开门。唐汀正在独立撤离廊里。")
		2:
			if "archive_echo" not in _done:
				tasks.append("低层东廊通往第七回铃井。在井底拾听不在名册上的留言。")
			if "archive_log" not in _done:
				tasks.append("东侧低层湿档：回收时码纸，可开放货梯侧道并查到另一种接带法。")
			else:
				tasks.append("货梯侧道已开。第一段决定走带方向，复位不会改变方向。")
		3:
			if "pump_trace" not in _done:
				tasks.append("西阀北边的借声栈道：从东岸白线蹲过三块铜板，或趁机声响时走，到西岸记录器拾听回放。")
			if "pump_link" not in _done:
				tasks.append("去东上层放下维护桥，打通捷径。")
			if "pump_cool" not in _on:
				tasks.append("启动西北冷却塔并换用副机，可保全防潮柜。")
			else:
				tasks.append("冷却塔占两格。用副机排水，过北门时保持七格可保全原件。")
		4:
			if _proof():
				tasks.append("第三预案已开放：公开时码。在灯室广播台反复试听即可选中。")
			else:
				var missing: Array = []
				if "clinic_help" not in _done:
					missing.append("门诊救援回执")
				if "archive_log" not in _done:
					missing.append("湿档原始时码")
				if missing.is_empty():
					tasks.append("公开时码只差灯室黑匣。本次仍能补齐，查完再回广播台试听。")
				else:
					if "tower_log" not in _done:
						tasks.append("灯室黑匣还在运作。里面也许有不用话筒的办法。")
					tasks.append("公开时码尚缺前章的" + "、".join(missing) + "。可在另一次值班补齐。")
	return tasks


func _readout() -> String:
	if _chapter == 2:
		var spliced: Array = []
		for id in _reels():
			spliced.append(REEL[id])
		var reason := "（灯丝故障，送入正确段即可恢复）" if _fault else ""
		if spliced.is_empty():
			return "尚未接带" + reason
		var order := "倒接 · 从右往左" if _reverse() else "正接 · 从左往右"
		return "%s%s：%s" % [order, reason, " → ".join(spliced)]
	if _chapter == 3:
		var meters: Array = []
		for id in VALVES:
			meters.append("%s %s" % [VALVES[id][0], "开" if id in _on else "关"])
		return "压力 %d / 7　%s" % [_pressure(), "　".join(meters)]
	if _chapter == 4 and not _channel.is_empty():
		return "已选「%s」：%s" % BOOK.CHANNELS[_channel]
	if _chapter == 1 and _identity() and _all(BEDS):
		return "声纹复核：乙床是真人，甲、丙相隔十七分钟。"
	return ""


func _journal_notice() -> String:
	# Some schema-1 saves carry a retired on-screen prompt. Render only these
	# exact cases from the current facts; keep the original _last for snapshots.
	if _chapter == 1 and _last == "门上留着三个空声槽。听完甲、乙、丙三段录音再回来。" and not _all(BEDS):
		var received := 0
		for bed in BEDS:
			if bed in _done:
				received += 1
		return "负压门已收到 %d/3 段录音。收齐甲、乙、丙的床头录音后再复核。" % received
	if _chapter == 2 and _reverse() and _last in [
			"重新接好灯丝。潮尺 → 报号 → 回铃。先到对应档架接带。", "机身上刻着：潮尺 → 报号 → 回铃。先到对应档架接带。"]:
		return "机台保留倒接方向，机身刻字从右往左读。"
	if _chapter == 3 and "pump_cool" in _on and _pressure() == 7:
		for id in VALVES:
			var action := "%s%s。当前 7 / 7。" % [VALVES[id][0], "开启" if id in _on else "关闭"]
			if _last == action + "冷却回路稳定，原件已保全。北门可通行。":
				return action + "冷却排水可保全原件。过北门时生效，出门前仍可调阀。"
	if _chapter == 4 and _channel == "proof" and _last == "试听「公开时码」只传原始纸带与第七人的回执。没有人声可供它复述。 再按切换；上天台执行。":
		return "试听「公开时码」" + BOOK.CHANNELS.proof[1] + " 再按切换；上天台执行。"
	return _last


func _journal(tasks: Array) -> String:
	var notes: Array = [BOOK.CHAPTERS[_chapter].brief]
	if not _last.is_empty():
		notes.append("刚才　/　" + _journal_notice())
	var panel := _readout()
	if not panel.is_empty():
		notes.append(panel)
	if not tasks.is_empty():
		notes.append("支线　/　" + "\n　　　　".join(tasks))
	notes.append(_echoes.journal(_done, _on))
	var field_note := _field.journal()
	if not field_note.is_empty():
		notes.append(field_note)
	for index in range(_chapter, -1, -1):
		var pages: Array = []
		# Recover the arrival notice without a new save field or future spoilers.
		if index == _chapter or EXITS[index] in _done:
			pages.append("到站交班　/　" + BOOK.CHAPTERS[index].intro)
		for id in BOOK.CHAPTERS[index].ids:
			if id in _done and id in BOOK.RECORDS:
				var record: Array = BOOK.RECORDS[id]
				pages.append("✓　%s\n%s\n%s" % record)
		if index == 3 and _route() != "":
			pages.append("✓　排水门　/　" + ("冷却排水，原件获保全。" if _route() == "cooled" else "主泵直排，防潮柜进水。"))
		if not pages.is_empty():
			notes.append("%02d　/　%s\n\n%s" % [index + 1, BOOK.CHAPTERS[index].title, "\n\n".join(pages)])
	return "\n\n".join(notes)


func status() -> Dictionary:
	var goal := _goal()
	var tasks := _side_tasks()
	var outcome := _ending() if "tower_exit" in _done else {"title": "", "text": ""}
	return {
		"target": goal[0], "objective": goal[1], "journal": _journal(tasks),
		"optional": tasks, "last": _last, "ending": outcome.title, "ending_text": outcome.text
	}


func play_pattern(pattern: String, audio) -> void:
	if not is_inside_tree() or not is_instance_valid(audio):
		return
	if audio.has_method("play_pattern"):
		audio.play_pattern(pattern)
		return
	if not _patterns.has(pattern):
		var clip := Echoes.render(pattern, audio._assets.get("clue"))
		if clip == null:
			return
		_patterns[pattern] = clip
	if _receiver == null:
		_receiver = AudioStreamPlayer.new()
		_receiver.name = "FieldReceiver"
		_receiver.bus = audio._bus
		_receiver.volume_db = -6.
		add_child(_receiver)
	_receiver.stop()
	_receiver.stream = _patterns[pattern]
	_receiver.play()
