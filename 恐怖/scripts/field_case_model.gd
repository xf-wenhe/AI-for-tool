extends RefCounted
## 空工牌 · a local, optional observation and typesetting puzzle.
## No Node, mainline flags, receiver, input, timer, store or file operations.
## Read a campaign dictionary, write ONE optional field to its fresh snapshot.
## Absent in unvisited runs. Never feed these IDs into completed/active.

const KEY := "field_case"
const VERSION := 1
const PARTS := ["badge_hook", "badge_cuff", "badge_rim", "badge_die"]
const LEFT := "badge_left"
const RIGHT := "badge_right"
const PRESS := "badge_press"
const CONTROLS := [LEFT, PRESS, RIGHT]
const DIRECTIONS := ["下", "左", "上", "右"]
const NAMES := {"": "未落印", "keep": "留位", "retire": "退牌", "clear": "取回"}
const NOTES := [
	["吊场的空钩", "掀起铁钩。锈里有块没刻名字的工牌白影，缺口咬着一截吊绳。钩旁一行小字：「替班的，见到人再摘。」"],
	["横廊的腕带", "拉开两层腕带，夹着张合影。临班工都用缺口那头穿绳，工牌垂在胸前。照片背面有人替他们写了句「等我」。"],
	["井栏的拓纸", "我把两层拓纸揭开。贴过凸钉的那张，印着两行「已归」，相隔十七分钟。另一张纸还是白的。"],
	["高架的验印窗", "我推开铁皮窗。两枚凸钉还沾着湿纸屑。空柜里又吐出一张「已归」。柜门的封条连着，玻璃内侧却多了个手印。"]
]
const TRACES := [
	"收梯名单所在货柜的西面，铁钩还在。",
	"甲床往北，隔离室外横廊的北墙有个一样的缺角。",
	"回铃井上层，观铃台北边的护栏沾着纸浆。",
	"东高架，背对维护桥门，能看见一扇矮窗。",
	"灯室透镜背后，南墙有台旧压印机。"
]
const OPEN := "空工牌夹在台上。夹口上沿挂着半截吊绳，槽底压着一张白纸。左轮转动缺口，右柄翻面，中间试印。"
const PRINT := "纸上浮出四个字：「林岚已归」。我的手还按在杆上。杆的另一面，五根指头正隔着铁皮往回按。"
const AFTER := "左槽留位，右槽退牌。先看一边，再到中间落印。可改选，重选原槽可取回。"

var _chapter := 0
var _seen: Array = []
var _phase := "idle"
var _edge := 0
var _paper := false
var _stamp := ""
var _pending := ""
var _opaque := {}


func restore(index: int, saved: Dictionary = {}) -> void:
	_chapter = clampi(index,0,4)
	_seen.clear()
	_phase = "idle"
	_edge = 0
	_paper = false
	_stamp = ""
	_pending = ""
	_opaque.clear()
	var data = saved.get(KEY)
	if not data is Dictionary or data.is_empty():
		return
	# A later author can expand this field without this version rewriting
	# it as a v1 puzzle. Unknown data stays out of the presentation.
	var version = data.get("v")
	if not (version is int or version is float) or not is_finite(version):
		return
	if version > VERSION:
		_opaque = data.duplicate(true)
		return
	if version != VERSION:
		return
	for k in data:
		if k not in ["v","seen","phase","edge","paper","stamp"]:
			_opaque = data.duplicate(true)
			return
	# At a replay entry saved.chapter is deliberately rewound by one.
	# Discard later memories AND the entire press, even for chapter 5.
	var from = saved.get("chapter", _chapter)
	if not (from is int or from is float) or not is_finite(from) or from < 0 or from > _chapter or int(from) != from:
		return
	var observed = data.get("seen")
	if not observed is Array or observed.size() > PARTS.size():
		return
	for i in range(mini(int(from)+1,PARTS.size())):
		if PARTS[i] in observed:
			_seen.append(PARTS[i])
	# Known notes can be salvaged, but malformed evidence never authorizes
	# manufacturing a stamped plate. Every valid route visits in chapter order.
	if _chapter != 4 or from != 4 or _seen != observed:
		return
	var phase = data.get("phase")
	var edge = data.get("edge")
	var paper = data.get("paper")
	var stamp = data.get("stamp")
	if not phase is String or phase not in ["setting","printed"]:
		return
	if not (edge is int or edge is float) or not is_finite(edge) or edge < 0 or edge >= DIRECTIONS.size() or int(edge) != edge:
		return
	if not paper is bool or not stamp is String or stamp not in ["","keep","retire"]:
		return
	if phase == "printed" and not (edge == 2 and paper):
		return
	if phase == "setting" and stamp != "":
		return
	_phase = phase
	_edge = int(edge)
	_paper = paper
	_stamp = stamp


func snapshot() -> Dictionary:
	# Return just the value of KEY, not a campaign snapshot. Pending previews
	# are intentionally not a save fact, even at a manual safety light.
	if not _opaque.is_empty():
		return _opaque.duplicate(true)
	if _seen.is_empty() and _phase == "idle":
		return {}
	var data := {"v":VERSION,"seen":_seen.duplicate()}
	if _phase != "idle":
		data.merge({"phase":_phase,"edge":_edge,"paper":_paper,"stamp":_stamp})
	return data


func project() -> Dictionary:
	# Derived display for world meshes. Restore from a validated snapshot;
	# do not render an unconfirmed stamp or unknown future revision.
	return {"seen":_seen.duplicate(),"phase":_phase,"edge":_edge,"paper":_paper,"stamp":_stamp,
		"threads":_threads(),"whole":_seen.size() == PARTS.size(),"available":_opaque.is_empty()}


func _threads() -> String:
	var string_found := PARTS[0] in _seen or PARTS[1] in _seen
	var paper_found := PARTS[2] in _seen or PARTS[3] in _seen
	if string_found and paper_found:
		return "both"
	return "string" if string_found else ("paper" if paper_found else "")


func _reply(text: String, cue := "inspect", changed := false) -> Dictionary:
	return {"message":text,"event":cue,"checkpoint":changed,"advance":false,
		"ending":"","ending_text":""}


func cancel_preview() -> void:
	_pending = ""


func interact(id: String) -> Dictionary:
	# The campaign must still refuse all input after that chapter's exit.
	# A miss passes through unchanged to the normal receiver / mission.
	var here: bool = _chapter < PARTS.size() and id == PARTS[_chapter]
	if not here and not (_chapter == 4 and id in CONTROLS):
		cancel_preview()
		return {}
	if not _opaque.is_empty():
		return _reply("这枚工牌用了新版压印。原样保留，不影响本次值班。")
	if here:
		var fresh := id not in _seen
		if fresh:
			_seen.append(id)
		return _reply("空工牌　/　" + NOTES[_chapter][1], "clue" if fresh else "inspect", fresh)
	# Any handle first lifts the cover, never changes an unseen selector.
	if _phase == "idle":
		_phase = "setting"
		return _reply(OPEN + _reading(), "inspect", true)
	if _phase == "setting":
		return _adjust(id)
	return _decide(id)


func _reading() -> String:
	return "缺口在%s，凸钉朝%s。" % [DIRECTIONS[_edge],"纸" if _paper else "外"]


# The shared switch/latch subtitles describe a power relay and a door.
# Use neutral handling foley here: this press only moves paper and metal.
func _adjust(id: String) -> Dictionary:
	if id == LEFT:
		_edge = (_edge+1)%DIRECTIONS.size()
		return _reply("左轮转了四分之一圈。" + _reading())
	if id == RIGHT:
		_paper = not _paper
		return _reply("铜牌翻过来了。" + _reading())
	if _edge != 2:
		return _reply("夹口卡住了。那截吊绳找不到落脚的地方。" + _reading())
	if not _paper:
		return _reply("夹口合上，纸却还是白的。掌心多了两个小坑。" + _reading())
	_phase = "printed"
	return _reply(PRINT + AFTER, "clue", true)


func _preview() -> String:
	match _pending:
		"keep": return "留位　/　把空牌挂回待归钩。下班的人得亲自来取。"
		"retire": return "退牌　/　把空牌抽出印槽。下一班只能当面点人。"
		"clear": return "取回　/　将空牌放回压印台，撤下这次落印。"
	return ""


func _decide(id: String) -> Dictionary:
	# Two physically separate operations: look in either side slot, then stamp
	# at the centre. Neither opening nor closing a details page is approval.
	if id != PRESS:
		var request := "keep" if id == LEFT else "retire"
		if request == _stamp:
			request = "clear"
		if request == _pending:
			cancel_preview()
			return _reply("收回手，%s。左、右槽都可以再看。" % NAMES[_stamp])
		_pending = request
		return _reply(_preview() + "中间落印才生效，再看同槽可取消。不改变广播。")
	if _pending.is_empty():
		return _reply("当前：%s。%s" % [NAMES[_stamp],AFTER])
	_stamp = "" if _pending == "clear" else _pending
	cancel_preview()
	if _stamp == "":
		return _reply("空牌已取回。纸还在，两个槽都能重新选。","inspect",true)
	return _reply(private_note() + " 在天台确认广播前仍可改选。","clue",true)


func private_note() -> String:
	# A local note only. Do not couple the three radio endings, rescue,
	# playback reward, saved ending checksums or unlocks to this dilemma.
	match _stamp:
		"keep":
			return "留位　/　我把牌挂回待归钩。站里还会有人等我。钩子慢慢低下去，像另一头有人抓着那截绳。"
		"retire":
			return "退牌　/　我抽出空牌，写下「见人再交班」。铜牌还在我手里，柜里又慢慢鼓起一块同样的轮廓。"
	return ""


func _inference() -> String:
	if _seen.size() == PARTS.size():
		return "把照片压在两层拓纸下面，我看见举着空牌的那个人。她两只手都举着。替她按印的手，是从柜子里伸出来的。"
	match _threads():
		"both": return "挂上去，等一个没回来的同事。按下去，纸就能替人说「已归」。是谁先学会了第二件事？"
		"string": return "铁钩原本是替没回来的人留位置的。谁替我摘了牌？"
		"paper": return "印纸能说人已归，连柜门都不用开。要是没人肯信这张纸呢？"
	return ""


func journal() -> String:
	if _phase == "idle" and _seen.is_empty():
		return ""
	var lines: Array = ["空工牌　/　私记"]
	if _phase == "idle":
		if _chapter == 4 or PARTS[_chapter] not in _seen:
			lines.append(TRACES[_chapter])
		elif _chapter+1 < TRACES.size():
			lines.append("牌背压痕　/　" + TRACES[_chapter+1])
	elif _phase == "setting":
		lines.append(OPEN + _reading())
	else:
		lines.append(PRINT)
		if _threads() != "":
			lines.append(_inference())
		lines.append(private_note() if _stamp != "" else "尚未落印。")
		lines.append(AFTER + " 不改广播。")
		if _pending != "":
			lines.append("待选　/　" + _preview() + " 回中间确认；再看同槽取消。")
	for id in _seen:
		var item: Array = NOTES[PARTS.find(id)]
		lines.append("%s　/　%s" % [item[0],item[1]])
	return "\n".join(lines)
