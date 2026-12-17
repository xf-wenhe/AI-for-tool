extends RefCounted
## Static light table. Door coordinates are left to right, then top to
## bottom. Dots let the source through. Ink, not a target code, stops it.
const SHEETS := [
	["...##","...##","##...","##..#","#..##"],
	[".###.","#.##.","#....","#..#.","....#"],
	["##.#.","#....",".#...","##...","#..#."]
]
const NAMES := ["灯片","中片","门片"]
const BOLTS := [[10,11],[3,4],[23,24]]
const MOUTHS := ["入口","岸门","衣柜"]
const FACES := ["上","右","下","左"]
const SIDES := ["","shore","coat"]
const RULES := [
	"三块玻璃叠在一束光里。只要有一块挡住，门上那一格就暗。",
	"左边正中两颗钉是入口。右上两颗通岸门，右下两颗通衣柜。",
	"选一扇门。逐片检查：入口和你所选那一对，都要透光。",
	"亮格要连成一条路，只走横竖，不能有分叉或散点。"
]
const PREVIEW := {
	"shore":["送它上岸？","湿脚印停在岸门前。一双小手从门底伸来，把你松开的鞋带重新系好。"],
	"coat":["让它替班？","衣柜里挂着一件空雨衣。影纹接上的时候，它把胸前的工牌翻了过来。上面是你的名字。"]
}
const ENDINGS := {
	"shore":["退潮以前","门外，两行脚印并排走向岸上，一行大，一行小。晾鞋架上只剩一张湿纸条：\n\n「妈，这回不用背我了。」"],
	"coat":["有人替班","通往岸边的路暗了。空雨衣自己扣上纽扣，提着那双胶靴走进柜子。\n\n从里面递出来的交班单上，你已经连续休了十七年假。"]
}
var turns := [0,0,0]
var preview := ""
var result := ""
var suspended := false
var last := "我把鞋脱在门外。两只鞋底的水印，却一直跟到了灯箱前。"


func sheet(index: int) -> int:
	if index<0 or index>=3:
		return 0
	var mask := 0
	for row in 5:
		for column in 5:
			if SHEETS[index][row][column] != ".":
				continue
			var p := Vector2i(column,row)
			for step in turns[index]:
				p = Vector2i(4-p.y,p.x)
			mask |= 1<<(p.y*5+p.x)
	return mask


static func pins(mask: int) -> Array:
	var present := []
	for pair in BOLTS:
		var bits: int = (1<<pair[0])|(1<<pair[1])
		present.append((mask&bits)==bits)
	return present


static func points(mask: int) -> Array:
	var lit := []
	for i in 25:
		if mask & (1<<i):
			lit.append(i)
	return lit


static func around(i: int, mask: int) -> Array:
	var adjacent := []
	for j in [i-5,i+5,i-1,i+1]:
		if j>=0 and j<25 and absi((i%5)-(j%5))<=1 and (mask & (1<<j)):
			adjacent.append(j)
	return adjacent


static func inspect(mask: int) -> Dictionary:
	var lit := points(mask)
	var joined := pins(mask)
	var entry: int = BOLTS[0][0]
	var step := [entry] if lit.has(entry) else []
	var seen := []
	var ends := []
	var fork := false
	while not step.is_empty():
		var cell: int = step.pop_back()
		if seen.has(cell):
			continue
		seen.append(cell)
		var neighbours := around(cell,mask)
		if neighbours.size()==1:
			ends.append(cell)
		if neighbours.size()>2:
			fork = true
		step.append_array(neighbours)
	var ports := int(joined[1])+int(joined[2])
	var destination := ""
	var hint: String
	if not joined[0]:
		hint = "入口缺光。检查每只手轮上方的「入口」读数。"
	elif ports==0:
		hint = "门口还暗着。岸门、衣柜，选一对铜钉看。"
	elif ports>1:
		hint = "两扇门不能同时走。留下一对亮的出口钉。"
	elif fork:
		hint = "脚印分岔了。每一步都只该有一条去路。"
	elif seen.size()!=lit.size():
		hint = "还有散落的脚印。斜角碰到不算相连。"
	elif ends.size()!=2 or not ends.has(entry) or not ends.has(4 if joined[1] else 24):
		hint = "影纹要从入口起步，在所选的门口结束。"
	else:
		destination = SIDES[1 if joined[1] else 2]
		hint = "影纹通往%s。去门右侧的把手前查看；仍能改转玻璃。" % ("岸门" if joined[1] else "衣柜")
	return {"light":mask,"pins":joined,"walk":seen,"loose":lit.size()-seen.size(),
		"fork":fork,"path":destination,"hint":hint}


func projection() -> Dictionary:
	return inspect(sheet(0)&sheet(1)&sheet(2))


static func marks(pairs: Array) -> String:
	var names := []
	for k in 3:
		names.append(MOUTHS[k]+("通" if pairs[k] else "挡"))
	return "  ".join(names)


func reading(index: int) -> String:
	return "%s  刻缺朝%s   %s" % [NAMES[index],FACES[turns[index]],marks(pins(sheet(index)))]


func rows() -> Array:
	var lit := points(projection().light)
	var list := []
	for row in 5:
		var columns := []
		for col in 5:
			if lit.has(row*5+col):
				columns.append(str(col+1))
		var detail := "无亮格" if columns.is_empty() else "第"+"、".join(columns)+"列亮"
		list.append("第%d行：%s" % [row+1,detail])
	return list


func rotate_plate(index: int) -> bool:
	if index<0 or index>=3 or suspended or not result.is_empty():
		return false
	preview = ""
	turns[index] = (turns[index]+1)%4
	var state := projection()
	last = reading(index)
	if not state.path.is_empty():
		last = "鞋架上的胶靴只剩一只。另一只正从门里的水印中拔起。"
	elif state.pins[0]:
		last += "。门板里响起第二个人的脚步。"
	return true


func try_door() -> bool:
	if suspended or not result.is_empty() or not preview.is_empty():
		return false
	var state := projection()
	last = state.hint
	preview = state.path
	return not preview.is_empty()


func cancel() -> bool:
	if suspended or preview.is_empty() or not result.is_empty():
		return false
	preview = ""
	last = "我松开了手。门里那人也松开了手。"
	return true


func confirm() -> bool:
	if suspended or not result.is_empty() or preview.is_empty() or preview!=projection().path:
		return false
	result = preview
	preview = ""
	last = ENDINGS[result][1]
	return true


func transcript() -> String:
	# Read-only alternative to the brass pins and the projected upper/lower
	# exits. This deliberately has no target code, time, or sound requirement.
	var note: Array = [
		"值班员的刻纹簿  /  留灯房",
		"沿地上的短线走。左手三轮，从近到远是灯片、中片、门片。",
		"门片手轮对面的铜鞋印能看清整扇门。门板右侧是把手。",
		"",
	]
	note.append_array(RULES)
	note.append("\n铜钉读数  /  「通」表示这对钉全亮。手轮每次转四分之一圈。")
	for index in 3:
		note.append(reading(index))
	var state := projection()
	note.append("\n门上脚印  /  从上往下数行，从左往右数列。")
	note.append_array(rows())
	note.append(marks(state.pins))
	note.append("从入口连出 %d 格，%s；未接上的脚印 %d 格。" % [
		state.walk.size(),"有岔路" if state.fork else "没有岔路",state.loose,
	])
	note.append(state.hint)
	if last!=state.hint:
		note.append("\n"+last)
	return "\n".join(note)
