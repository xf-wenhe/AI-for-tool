extends RefCounted
## 盲井回路 / A two-stage physical crossbar. State advances only on discrete
## interactions. Never samples audio, wall time, a player's path or profile.
##
## A B = six voices / the seventh. 1 or 2 routes to west or east.
## C D = west / east return valves. 1 or 2 routes to shore or paper.
## 0 means disconnected, only at the beginning. Once a ramp has opened,
## switching feeds can move it, but can never strand someone downstairs.
const A := "bw_six"
const B := "bw_seven"
const C := "bw_west"
const D := "bw_east"
const INDEX := "bw_register"
const TRACE := "bw_trace"
const SIX := "bw_send_six"
const SEVEN := "bw_send_seven"
const WEST := "bw_down_w"
const EAST := "bw_down_e"
const BELL := "bw_bell"
const INK := "bw_ink"
const CONTROLS := [A,B,C,D]
const DESKS := [INDEX,TRACE]
const TERMINALS := [SIX,SEVEN]
const PLATES := ["A 六人","B 第七声","C 西阀","D 东阀"]
const SIDES := ["断开","西井","东井"]
const OUTLETS := ["关闭","岸铃","纸筒"]
const GRID := """井口：A 六人、B 第七声，各走一口井。西井接井底 C 阀，东井接 D 阀。
井底：一阀通岸铃，另一阀入纸筒。岸铃会把声音送上岸，纸筒只留下字迹。
轻按调查切换，不必按住。并到同一条线上会招来井影；上下同时并线时，调查本层图纸柜即可复位。停留不会加重。"""
const CARDS := [
	"""值班册的每个名字下面都有一道极细的蓝线。最后一行没有名字，只有一条直达纸边的划痕。

「船上六人，排到一起报平安。岸上那位，不在船票里。不要让她替别人喊到。」""",
	"""复写纸上有六枚带盐的手印。翻过来，背面还有一枚，摸上去是干的。

「这头一直有人接。她每次说‘收到’，纸筒里的名字就少一个。让她说完自己的那一句。」"""
]
const END_TITLES := ["六声上岸","替班的人"]
const ENDINGS := [
	"""六个人轮流报了名字。岸上每答应一声，井里悬着的铜筒就轻轻转过一个刻度。

最后一只铜筒没有转。你割下薄纸，对着光才认出压痕：「收到。可以换班了。」

楼梯传来有人下井的声音。你正在往上走。""",
	"""岸铃只响了一声。
「船上六人。岸上，还有我。」

六个人的名字从纸筒里一行行吐出来，墨迹总比你的指尖慢一点。离开前你把值班牌翻到背面。

交接栏里写着林岚。落款的字，是从纸背朝你写的。"""
]
var _ports := [0,0,0,0]
var _memos := 0
var _last := -1
var _offered := ""
var _finished := ""
var _active := false
var _paused := true


func begin() -> void:
	release()
	_active = true
	_paused = false


func release() -> void:
	_active = false
	_paused = true
	_ports = [0,0,0,0]
	_memos = 0
	_last = -1
	_offered = ""
	_finished = ""


func set_paused(value: bool) -> void:
	_paused = value or not _active
	if not value:
		_offered = ""


func _joined(pair: int) -> bool:
	return _ports[pair] != 0 and _ports[pair] == _ports[pair + 1]


func _pressure() -> int:
	return int(_joined(0)) + int(_joined(2))


func _terminal() -> String:
	if _ports.has(0) or _pressure():
		return ""
	# Follow A into either the west or the east valve. The other voice must
	# reach the complement because both stages have been proved one-to-one.
	return SIX if _ports[1 + int(_ports[0])] == 1 else SEVEN


func _target(upper: bool) -> String:
	if not _active or not _finished.is_empty():
		return ""
	if _pressure() == 2:
		return INDEX if upper else TRACE
	if _ports[0] == 0:
		return A
	if _ports[1] == 0 or _joined(0):
		return B
	if _ports[2] == 0:
		return C
	if _ports[3] == 0 or _joined(2):
		return D
	return _terminal()


func _instruction(id: String) -> String:
	match id:
		A: return "井口  /  A 选择六人的下行线"
		B:
			if _joined(0):
				return "井口并线  /  切换 A 或 B，让两缆分走两井"
			return "井口  /  B 接另一口井；两处坡闸都应打开"
		C: return "沿坡下井  /  调整 C 西阀、D 东阀"
		D:
			if _joined(2):
				return "井底并线  /  切换 C 或 D，分送岸铃与纸筒"
			return "井底  /  D 东阀另选一路"
		INDEX,TRACE: return "两级并线  /  调查本层中央图纸柜复位"
		SIX: return "西室已开  /  六人上岸，或改接两阀"
		SEVEN: return "东室已开  /  第七声上岸，或改接两阀"
	return ""


func _board() -> String:
	return "A 六人 → %s      B 第七声 → %s\nC 西阀 → %s      D 东阀 → %s" % [
		SIDES[_ports[0]], SIDES[_ports[1]], OUTLETS[_ports[2]], OUTLETS[_ports[3]]]


func _risk() -> String:
	match _pressure():
		2: return "井影贴门。两级保护已扣下，图纸柜可把最后一处切到空线。"
		1: return "井影正在靠近。再并一处将锁住拨柄，去本层图纸柜可复位。"
	return "井影沉在水下。每对各走一路，井里就会安静。"


func _result(id: String) -> String:
	if id == SIX:
		return "六人的原声传到岸铃。第七声只会印在纸筒上。"
	return "第七声传到岸铃。六人的原声只会印在纸筒上。"


func _journal() -> String:
	var text := _board() + "\n" + _risk() + "\n\n" + GRID
	var exit := _terminal()
	if exit != "":
		text += "\n\n" + _result(exit) + "若要交换，分别切换两只阀。只有在室内确认后才会收束。"
	for i in 2:
		if _memos & (1 << i):
			text += "\n\n" + ("值班册" if i == 0 else "复写纸") + "  /  " + CARDS[i]
	return text


func status(upper := true) -> Dictionary:
	var target := _target(upper)
	var gates := []
	for i in [0,1]:
		var side: int = _ports[i]
		if side != 0 and not gates.has(WEST if side == 1 else EAST):
			gates.append(WEST if side == 1 else EAST)
	var terminal := _terminal()
	if terminal != "":
		gates.append(BELL if terminal == SIX else INK)
	return {"ports":_ports.duplicate(),"gates":gates,"terminal":terminal,"target":target,
		"pressure":_pressure(),"memos":_memos,"active":_active,"paused":_paused,
		"objective":_instruction(target),"journal":_journal(),"ending":_finished}


func _reply(text: String, event := "switch", changed := true) -> Dictionary:
	return {"message":text,"event":event,"changed":changed}


func interact(id: String) -> Dictionary:
	if not _active or _paused or _finished != "":
		return _reply("当前不能操作回路。","",false)
	_offered = ""
	if id in DESKS:
		if _pressure() == 2:
			# Reverse only the most recent collision. The other three ports,
			# and therefore a route back up the well, always remain intact.
			_ports[_last] = 3 - int(_ports[_last])
			return _reply("保护复位。%s 已切到空线，另一处仍须分开。" % PLATES[_last],"repair")
		var index := DESKS.find(id)
		_memos |= 1 << index
		return {"message":_board() + "\n\n" + GRID + "\n\n" + CARDS[index],
			"title":"值班册" if index == 0 else "复写纸","event":"inspect","changed":true,"memo":true}
	if id in TERMINALS:
		if _terminal() != id:
			return _reply("这间室没有接通。查阅值班日志核对线路。","locked",false)
		_offered = id
		return {"message":_result(id) + "\n\n可以先离开柜台，改接两只阀。确认后本次回路将关闭。",
			"title":"接通岸铃？","event":"inspect","changed":false,"review":true}
	var index := CONTROLS.find(id)
	if index < 0:
		return _reply("这里没有可调节的线路。","",false)
	if _pressure() == 2:
		return _reply("两级保护已扣下。先调查本层中央图纸柜。","locked",false)
	var before := _pressure()
	_ports[index] = 2 if _ports[index] == 1 else 1
	_last = index
	var name: String = SIDES[_ports[index]] if index < 2 else OUTLETS[_ports[index]]
	var text := "%s → %s。" % [PLATES[index],name]
	if _pressure() > before:
		return _reply(text + _risk(),"alarm")
	if _terminal() != "":
		return _reply(text + _result(_terminal()),"advance")
	if _pressure() < before:
		return _reply(text + "井影退回水下。","repair")
	if _pressure() > 0:
		text += "另一级仍有并线。"
	return _reply(text)


func confirm(id: String) -> Dictionary:
	# Confirmation must come from the specific terminal that produced the
	# paused preview. Cancelling it or changing any switch voids the offer.
	if not _active or not _paused or _finished != "" or id == "" or id != _offered or id != _terminal():
		return _reply("先到已接通的室内核对线路。","",false)
	_finished = id
	_offered = ""
	var branch := TERMINALS.find(id)
	var text: String = ENDINGS[branch]
	if _memos == 3:
		text += "\n\n你把值班册垫在复写纸下面。那道划痕正好穿过第七枚手印。"
	return {"message":text,"title":END_TITLES[branch],"finished":true,"changed":true,"event":"end"}
