extends SceneTree
## No live profiles. Drive the four dock facts through all permutations,
## then project the same JSON-restored state to catch accidental reversal
## when the repair book is read after an already loud radio call.
const World := preload("res://scripts/world.gd")
const Mission := preload("res://scripts/missions.gd")
const OPTIONS := ["dock_power","dock_log","dock_key","dock_radio"]
var left
var right
var checks := 0
var failed := 0
var quiet := 0
var loud := 0
var calls := 0
var trials := 0

func _initialize() -> void:
	call_deferred("_run")


func _check(truth: bool,note: String) -> void:
	checks+=1
	if not truth:
		if failed<6:
			printerr("CALL BOARD FAIL ",note)
		failed+=1


func _matrix(order: Array) -> void:
	if order.size()<4:
		for id in OPTIONS:
			if not order.has(id):
				_matrix(order+[id])
		return
	var mission:=Mission.new()
	mission.begin(0)
	var before: Array=[]
	var called:=false
	var expected:=""
	_apply(mission,before,expected)
	# Always place one call after the facts; failed early calls cannot count.
	for id in order+["dock_radio","dock_log","dock_radio"]:
		var result:=mission.interact(id)
		if id=="dock_radio" and not called:
			if before.has("dock_power") and before.has("dock_key"):
				called=true
				expected="内线" if before.has("dock_log") else "外放"
				_check(result.event==("radio" if expected=="内线" else "alarm"),"event")
				if expected=="内线":
					quiet+=1
				else:
					loud+=1
			else:
				_check(result.event=="locked","pre-power or key should be locked")
		before.append(id)
		_apply(mission,before,expected)
	mission.free()
	trials+=1


func _apply(m: Node,before: Array,expected: String) -> void:
	var snapshot: Dictionary=m.snapshot()
	var restore:=Mission.new()
	restore.begin(0,JSON.parse_string(JSON.stringify(snapshot)))
	left.sync_state(snapshot)
	right.sync_state(restore.snapshot())
	restore.free()
	var plugged:=before.has("dock_power")
	var card:=before.has("dock_key")
	for board in [left,right]:
		var call=board.call_board
		if call==null:
			_check(false,"missing board")
			continue
		_check(call.screens.size()==6,"crew count")
		for j in 6:
			var panel: Label3D=call.screens[j]
			_check(panel.is_visible_in_tree()==plugged,"monitor power")
			_check(panel.text.contains("%02d"%(j+1)),"numbering")
		_check(call.thread.is_visible_in_tree()==(plugged and card),"thread")
		_check(call.route.is_visible_in_tree()==(not expected.is_empty()),"post-call display")
		if expected!="":
			_check(call.route.text.contains(expected),"route")
		_check(call.grille.is_visible_in_tree()==(expected=="外放"),"speaker")
		_check(call.handset.rotation.z>0.1 if expected=="内线" else absf(call.handset.rotation.z)<.001,"phone")
	_check(snapshot==m.snapshot(),"state mutated")
	calls+=1


func _run() -> void:
	left=World.new()
	right=World.new()
	for board in [left,right]:
		root.add_child(board)
		board.build(0,{})
	right.configure({"performance":true,"reduced_motion":true})
	await physics_frame
	_matrix([])
	left.free()
	right.free()
	print("CALL BOARD trials=",trials," quiet=",quiet," loud=",loud," paired=",calls," checks=",checks," errors=",failed)
	quit(1 if failed else 0)
