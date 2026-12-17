extends SceneTree
## Reproduce real interactions and project a clean JSON-restored mission into
## a second scene. Compare actual mesh transforms and ticket labels rather
## than trusting the input dictionary or private numeric helper fields.
const World := preload("res://scripts/world.gd")
const Missions := preload("res://scripts/missions.gd")
const VALVES := ["pump_a","pump_b","pump_c","pump_cool"]
const WEIGHTS := [4,3,2,2]
const PLANES := [PI/2,-PI/2,0.]
const DIRECTIONS := ["回铃","潮尺","报号"]
var failed := 0
var checks := 0
var pairs := 0
var models := []
var live
var m


func _initialize() -> void:
	call_deferred("_run")


func _check(truth: bool, case: String) -> bool:
	checks+=1
	if not truth:
		failed+=1
		if failed<=6:
			printerr("INSTRUMENT FAIL ",case)
	return truth


func _build(chapter: int) -> void:
	m=Missions.new()
	m.begin(chapter)
	models=[]
	for i in 2:
		var board=World.new()
		root.add_child(board)
		board.build(chapter,{})
		board.configure({"performance":i==1,"reduced_motion":i==1})
		models.append(board)
	live=models[0]


func _close() -> void:
	m.free()
	for board in models:
		board.free()
	models.clear()


func _pair() -> void:
	var now: Dictionary=m.snapshot()
	var before:=JSON.stringify(now)
	live.sync_state(now)
	_check(before==JSON.stringify(now),"source snapshot mutated")
	var restored=Missions.new()
	restored.begin(now.chapter,JSON.parse_string(before))
	models[1].sync_state(restored.snapshot())
	restored.free()
	_check(m.snapshot()==now,"mission state mutated")
	pairs+=1


func _archive(id: String, tape: String, broken: bool) -> void:
	if not id.is_empty():
		m.interact("archive_"+id)
	_pair()
	for board in models:
		var reader=board.instruments
		if not _check(reader!=null and reader.tickets.size()==3 and reader.pointers.is_empty(),"three ticket bays"):
			continue
		_check(reader.flag.text==("卡带  !" if broken else "接带顺序"),id+" jam flag")
		for i in 3:
			var bay: Array=reader.tickets[i]
			var expected: String=DIRECTIONS[tape.unicode_at(i)-97] if i<tape.length() else ""
			for piece in bay:
				_check(piece.is_visible_in_tree()==(i<tape.length()),id+" bay "+str(i))
			_check(bay[1].text==expected,id+" ticket "+str(i)+"/"+expected)
		for label in board._gauges:
			_check(label.text.contains("复 位")==broken,id+" readout")


func _pump(head: int) -> void:
	_pair()
	for board in models:
		var dial=board.instruments
		if not _check(dial!=null and dial.tickets.is_empty() and dial.pointers.size()==3,"three pointers"):
			continue
		for i in 3:
			var holder: Node3D=dial.pointers[i][0]
			var tip: Node3D=holder.get_child(1)
			var tip_dir:=holder.global_position.direction_to(tip.global_position)
			var needle:=Basis(Vector3.UP,-float(PLANES[i]))*tip_dir
			var expected:=2.16-4.32*head/11.0
			_check(absf(atan2(-needle.x,needle.y)-expected)<.001,"needle "+str(i)+" at "+str(head))
			_check(tip.is_visible_in_tree() and holder.get_child_count()==2,"pointer not visible")
		for label in board._gauges:
			_check(label.text.ends_with("%d / 7"%head) and label.text.begins_with("过载")==bool(head>7),"readout "+str(head))


func _run() -> void:
	_build(2)
	_archive("","",false)
	_archive("a","",true)
	_archive("deck","",false)
	_archive("b","b",false)
	_archive("a","b",true)
	_archive("b","b",true)
	_archive("deck","b",false)
	_archive("a","b",true)
	_archive("c","bc",false)
	_archive("a","bca",false)
	_archive("deck","bca",false)
	m.begin(2)
	_archive("log","",false)
	_archive("a","a",false)
	_archive("b","a",true)
	_archive("c","ac",false)
	_archive("b","acb",false)
	_archive("deck","acb",false)
	m.begin(2,{"chapter":2,"completed":["archive_c","archive_b","archive_deck"]})
	_archive("","b",false)
	_close()
	await process_frame
	_build(3)
	var last:=0
	var values: Array[int]=[]
	for i in 16:
		# Gray order deliberately passes through insufficient, safe, overload,
		# direct-7 and cooled-7 configurations by one genuine toggle at a time.
		var mask:=i^(i>>1)
		var head:=0
		for v in 4:
			if (mask^last)&(1<<v):
				m.interact(VALVES[v])
			if mask&(1<<v):
				head+=WEIGHTS[v]
		_pump(head)
		if not head in values:
			values.append(head)
		last=mask
	values.sort()
	_check(values==[0,2,3,4,5,6,7,8,9,11],"reachable values")
	m.begin(3,{"chapter":3,"pressure":99,"active":["pump_c","pump_c","not_a_valve"]})
	_pump(2)
	_close()
	print("INSTRUMENT checks=",checks," paired=",pairs," masks=16 heads=",values," errors=",failed)
	quit(1 if failed else 0)
