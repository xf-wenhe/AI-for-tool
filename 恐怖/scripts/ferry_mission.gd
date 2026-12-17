extends Node
## 背潮渡船 is a one-session vignette, not a chapter. No file IO, profile reads,
## scene lookup, timers or input polling here; the controller supplies play time.
## A snapshot is a read-only projection for scene lamps, shutters and HUD, never
## a resumable save. Only the launcher's already-cleared archive unlocks entry.

const IDS := ["ferry_phone", "ferry_bridge", "ferry_wheel", "ferry_horn",
		"ferry_sounder", "ferry_voice", "ferry_silent"]
const HALF_TIDE := 24.0
const WARNING_TIME := 4.0
const CYCLE := 2.0 * HALF_TIDE
const EPSILON := 0.000001
const CALL := "「林岚，先别靠岸。」来电显示：船首甲板。可窗外连一把撑开的伞都没有。"
const HORN_ONLY := "仅扬声器：指针没动。只有空白纸带擦过出纸口。"
const SOUNDER_ONLY := "仅水听器：纸带又打出「林岚，先别靠岸」。船底有人朝上敲了两下。"
const REVEAL := "叠起纸带，针孔拼出我的工号。船底传来的是我十七分钟前录的声音。那时，我还没上船。"
const HOLD_NOTE := "可从暂停菜单固定当前潮向；换舷前四秒会有预告。"
const HELM_NOTE := "回船尾舵台。先试听，再碰同一块牌才会离船。换到另一块可改选。"
const TITLES := {"voice": "岸上有两个我", "silent": "不靠岸"}
const PREVIEWS := {
	"voice": "留声靠岸：报出自己的名字，换一盏引航灯。再次操作才靠岸，或去另一块牌改选。",
	"silent": "静默漂流：拔掉话筒，让渡船随潮水走。再次操作才离开，或去另一块牌改选。"
}

var _phone := false
var _bridge := false
var _wheel := false
var _route := ""
var _outer := false
var _horn := true
var _sounder := true
var _seen_horn := false
var _seen_sounder := false
var _elapsed := 0.0
var _hold := false
var _wet := false
var _preview := ""
var _ending := ""
var _last := ""


func spec(_index: int = 0) -> Dictionary:
	return {
		"title": "背潮渡船",
		"intro": "船上只有我。船首的电话却打到了船尾。接起值班线，查出谁在空甲板上叫我。",
		"ids": IDS.duplicate()
	}


func begin(_index: int = 0, _ignored: Dictionary = {}) -> void:
	# Even a main-story checkpoint mistakenly supplied here must not be read.
	_phone = false
	_bridge = false
	_wheel = false
	_route = ""
	_outer = false
	_horn = true
	_sounder = true
	_seen_horn = false
	_seen_sounder = false
	_elapsed = 0.0
	_hold = false
	_wet = false
	_preview = ""
	_ending = ""
	_last = ""


func _verified() -> bool:
	return _seen_horn and _seen_sounder


func _flooded() -> String:
	return "west" if _elapsed < HALF_TIDE else "east"


func _warning() -> bool:
	return _phone and not _hold and _ending.is_empty() and fposmod(_elapsed, HALF_TIDE) >= HALF_TIDE - WARNING_TIME


func _tide_note() -> String:
	var sides := "西舷有水，东舷干燥" if _flooded() == "west" else "东舷有水，西舷干燥"
	if _hold:
		return sides + "。潮向已固定。"
	if _warning():
		return sides + "。即将换舷！"
	return sides + "。"


func set_tide_hold(value: bool) -> void:
	# Freezing the tide doesn't disable the wet zone or block a route.
	if _ending.is_empty():
		_hold = value


func tick(delta: float, zone: String = "") -> Dictionary:
	# Only called while playing, never from a pause/journal screen or wall clock.
	# Silent updates still return changed=true when the world must resynchronise.
	if not _phone or not _ending.is_empty() or not is_finite(delta) or delta <= 0.0:
		return {}
	var before := _flooded()
	var warning_before := _warning()
	var outer_before := _outer
	var on_lane := zone == "west" or zone == "east"
	if _route.is_empty():
		if on_lane:
			_outer = true
		elif zone == "stern":
			_outer = false
	if not _hold:
		_elapsed = fposmod(_elapsed + delta, CYCLE)
		# Keep exact boundary behavior independent of common frame rates.
		for edge in [HALF_TIDE - WARNING_TIME, HALF_TIDE, CYCLE - WARNING_TIME, CYCLE]:
			if absf(_elapsed - float(edge)) < EPSILON:
				_elapsed = fposmod(float(edge), CYCLE)
				break
	var switched := before != _flooded()
	var warned := _warning() != warning_before
	# A long frame can cross a full cycle with the same side wet at both ends.
	if on_lane and not _wet and (zone == before or zone == _flooded() or (not _hold and delta >= HALF_TIDE)):
		_wet = true
		return _change("水贴住鞋底。船底还在替我走，慢了半步。通道仍可走。", "hull")
	if switched or warned or outer_before != _outer:
		if on_lane and (switched or warned):
			return _change(_tide_note(), "chime")
		return _change("", "")
	return {}


func _change(words: String, cue: String) -> Dictionary:
	return {"changed": true, "message": words, "event": cue}


func snapshot() -> Dictionary:
	var done := []
	var active := []
	if _phone:
		done.append("ferry_phone")
	if _bridge:
		done.append("ferry_bridge")
	if _wheel:
		done.append("ferry_wheel")
	if _seen_horn:
		done.append("ferry_horn")
	if _seen_sounder:
		done.append("ferry_sounder")
	if not _ending.is_empty():
		done.append("ferry_" + _ending)
	if _horn:
		active.append("ferry_horn")
	if _sounder:
		active.append("ferry_sounder")
	if not _preview.is_empty():
		active.append("ferry_" + _preview)
	return {
		"completed": done, "active": active, "phone": _phone,
		"bridge": _bridge, "wheel": _wheel, "route": _route,
		"horn": _horn, "sounder": _sounder, "seen_horn": _seen_horn,
		"seen_sounder": _seen_sounder, "verified": _verified(),
		"tide": _flooded(), "warning": _warning(), "hold": _hold, "wet": _wet,
		"preview": _preview, "ending": _ending
	}


func _reply(words: String, cue: String = "locked") -> Dictionary:
	return {"message": words, "event": cue, "advance": false, "checkpoint": false}


func interact(id: String) -> Dictionary:
	if not _ending.is_empty():
		return _reply("船已离开。")
	if id not in IDS:
		return _reply("这不是渡船上的值班设备。")
	var result := _act(id)
	_last = result.message
	return result


func _act(id: String) -> Dictionary:
	if id == "ferry_phone":
		if not _phone:
			_phone = true
			return _reply(CALL + "\n\n舱内电闸能放下明亮的中桥。也可走外舷，到另一头转动手轮。第一道门只认一次声纹。", "radio")
		return _reply(CALL + "\n" + _tide_note(), "radio")
	if not _phone:
		return _reply("船尾值班线一直在响。先去接听。")
	if id == "ferry_bridge" or id == "ferry_wheel":
		return _open(id)
	if _route.is_empty():
		return _reply("先在船尾放下中桥，或穿过外舷转动手轮。")
	if id == "ferry_horn" or id == "ferry_sounder":
		return _test_line(id)
	if not _verified():
		return _reply("还不能离船。去船首，把扬声器、水听器各自单独接通一次。")
	return _choose("voice" if id == "ferry_voice" else "silent")


func _open(id: String) -> Dictionary:
	if id == "ferry_bridge":
		if _bridge:
			return _reply("中桥已放下，灯会一直亮着。", "inspect")
		_bridge = true
		if _route.is_empty():
			_route = "bridge"
			return _reply("中桥亮了。门把我接电话时的呼吸录了下来，用我的声音说「请进」。船首隔舱已开。", "machinery")
		return _reply("中桥亮了。第一道门的签名栏已封，不再录音。", "machinery")
	if _wheel:
		return _reply("侧门已固定，内侧通道不受潮水影响。", "inspect")
	_wheel = true
	if _route.is_empty():
		_route = "wheel"
		return _reply("手轮没有话筒。签名栏只印下半圈锈。船首隔舱和内侧捷径都开了。", "latch")
	return _reply("侧门已开，走内侧捷径可避开潮水。第一道门的签名仍在。", "latch")


func _test_line(id: String) -> Dictionary:
	# This is a differential test, not a sequence puzzle: observe each circuit
	# alone, in either order. No toggling ever erases a physical paper trace.
	_preview = ""
	var was_known := _verified()
	if id == "ferry_horn":
		_horn = not _horn
	else:
		_sounder = not _sounder
	if _horn and _sounder:
		return _reply("两路都通着，来电又响了。关掉其中一路，才能判断哪一边在说话。", "radio")
	if not _horn and not _sounder:
		return _reply("两路都断了，纸带停住。任意接回一路，已有的记录还在。", "switch")
	var note := HORN_ONLY if _horn else SOUNDER_ONLY
	_seen_horn = _seen_horn or _horn
	_seen_sounder = _seen_sounder or _sounder
	if _verified() and not was_known:
		return _reply(note + "\n\n" + REVEAL, "clue")
	return _reply(note, "inspect" if _horn else "knock")


func _choose(choice: String) -> Dictionary:
	if _preview != choice:
		_preview = choice
		return _reply(PREVIEWS[choice], "radio" if choice == "voice" else "switch")
	_ending = choice
	return {"message": "渡船离开了北堤。", "event": "end", "advance": true, "checkpoint": false,
		"ending": TITLES[choice], "ending_text": _epilogue()}


func _epilogue() -> String:
	if _ending.is_empty():
		return ""
	var heard := _route == "bridge"
	var paragraphs := PackedStringArray()
	if _ending == "voice":
		paragraphs.append("我向岸边报了名字。引航灯亮了两次。码头上站着一个跟我穿同样雨衣的人，朝我递来一张反方向的船票。")
		if heard:
			paragraphs.append("她用中桥那声「请进」招呼我。她甚至学会了我接电话前清嗓子的声音。")
		else:
			paragraphs.append("我从侧门绕过了录音。她没学到我说过的话，只把手腕一圈圈拧成手轮的形状。")
	else:
		paragraphs.append("我拔下话筒。渡船贴着堤岸漂过去，岸上的人却还在为一艘看不见的船收梯。")
		if heard:
			paragraphs.append("明亮的中桥替我开口说了声「请进」。一个湿漉漉的人影走上码头，接替我值下一班。")
		else:
			paragraphs.append("侧门只记住了那半圈铁锈。岸上的电话等了一夜，始终没学会叫我的名字。")
	if _wet:
		paragraphs.append("我把鞋脱在舵台下。那双鞋独自走完了剩下的路。")
	else:
		paragraphs.append("甲板上只有一双干鞋印，停在最后一块铁板前。")
	return "\n\n".join(paragraphs)


func _next() -> Array:
	if not _ending.is_empty():
		return ["", "渡船已经离开"]
	if not _phone:
		return ["ferry_phone", "接听船尾舱的值班线"]
	if _route.is_empty():
		if _outer:
			return ["ferry_wheel", "走外舷转动手轮，或回舱放中桥"]
		return ["ferry_bridge", "舱内放中桥，或走外舷开手轮"]
	if not _verified():
		if not _seen_horn and not _seen_sounder:
			return ["ferry_horn", "到船首，分别单独接通两条声路"]
		if not _seen_horn:
			return ["ferry_sounder" if _sounder else "ferry_horn", "只接通扬声器，核对纸带"]
		return ["ferry_horn" if _horn else "ferry_sounder", "只接通水听器，核对纸带"]
	if _preview.is_empty():
		return ["ferry_silent", "回舵台选择：留声靠岸或静默漂流"]
	return ["ferry_" + _preview, "再次操作确认，或改选另一块牌"]


func status() -> Dictionary:
	var next := _next()
	var log := PackedStringArray(["仅限本次登船。可随时退出，不影响主线或档案。"])
	if not _phone:
		log.append("船尾舱的值班线在响。船上只有你一个人。")
	else:
		log.append("值班线\n" + CALL)
		log.append("潮向\n" + _tide_note() + "潮水每二十四秒换边。湿舷会留下鞋底的回声，但不会阻断通行。" + HOLD_NOTE)
		if _wet:
			log.append("我停下了脚步，船底还在替我走。")
		log.append("船首通道\n船尾电闸放下中桥；也可走任意外舷，在另一头用手轮开侧门。中桥和内侧捷径始终干燥。先开的门决定签名，后开的门不再记录。")
		if not _route.is_empty():
			log.append("第一道门\n" + ("中桥录下了我接电话时的呼吸。" if _route == "bridge" else "手轮只在签名栏留下半圈锈。"))
			log.append("船首试音\n两条声路各自单独接通一次，比较出纸口的记录。重复操作可以接回或断开，不会清除纸带。\n扬声器：%s　水听器：%s" % ["接通" if _horn else "断开", "接通" if _sounder else "断开"])
		if _seen_horn:
			log.append(HORN_ONLY)
		if _seen_sounder:
			log.append(SOUNDER_ONLY)
		if _verified():
			log.append(REVEAL)
			if _ending.is_empty():
				log.append(HELM_NOTE)
				if not _preview.is_empty():
					log.append(PREVIEWS[_preview])
			else:
				log.append(_epilogue())
	return {"target": next[0], "objective": next[1], "journal": "\n\n".join(log),
		"tide_hold": _hold, "last": _last, "ending": TITLES.get(_ending, ""), "ending_text": _epilogue()}
