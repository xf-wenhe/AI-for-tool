extends SceneTree
## Enumerate reachable wiring × physical elevation, including both overload
## directions. Every state must retain a real path to *either* ending.
const Rig := preload("res://scripts/blindwell_circuit.gd")
const STAIRS := "use_an_open_ramp"
var checks := 0
var errors := 0
var routes := {}
var graph := {}
var exits := {Rig.SIX:[],Rig.SEVEN:[]}
var overloads := {}
var paths := {}
var releases := 0


func _check(ok: bool, detail: String) -> void:
	checks += 1
	if not ok:
		errors += 1
		if errors < 16:
			push_error("BLINDWELL: " + detail)


func _key(ports: Array, upper: bool, last: String) -> String:
	var trip: bool = ports[0] > 0 and ports[0] == ports[1] and ports[2] > 0 and ports[2] == ports[3]
	return str(ports) + (" U" if upper else " L") + (last if trip else "")


func _recreate(seq: Array) -> Rig:
	var m := Rig.new()
	m.begin()
	for step in seq:
		if step != STAIRS:
			_check(m.interact(step).changed,"step rejected: " + str(seq))
	return m


func _terminals(m: Rig, south: String, idx: String) -> void:
	var st := m.status(false)
	var other := Rig.SIX if south == Rig.SEVEN else Rig.SEVEN
	_check(not m.interact(other).get("review",false),"wrong exit on "+idx)
	_check(m.status(false)==st,"wrong exit changed state")
	if south.is_empty():
		_check(not m.interact(Rig.SEVEN).get("review",false),"early second terminal")
		return
	exits[south].append(idx)
	_check(m.interact(south).get("review",false),"preview unavailable")
	_check(not m.confirm(south).get("finished",false),"unpaused accidental ending")
	m.set_paused(true)
	_check(not m.confirm(other).get("finished",false),"opposite terminal confirmed")
	m.set_paused(false)
	m.set_paused(true)
	_check(not m.confirm(south).get("finished",false),"stale confirmation")
	m.set_paused(false)
	_check(m.interact(south).get("review",false),"cancelled exit disappeared")
	m.set_paused(true)
	var ending := m.confirm(south)
	_check(ending.get("finished",false) and ending.title==Rig.END_TITLES[Rig.TERMINALS.find(south)],"wrong closure")
	_check(not m.confirm(south).get("finished",false),"double ending")
	m.set_paused(false)
	_check(m.status().ending==south and m.status().target=="" and not m.interact(Rig.A).changed,"changed after ending")


func _visit(node: Array, queue: Array) -> void:
	var key: String=node[0]
	var upper: bool=node[1]
	var last: String=node[2]
	var seq: Array=routes[key]
	var m := _recreate(seq)
	var state := m.status(upper)
	var p: Array=state.ports
	_check(p.size()==4 and m.status(upper).journal.contains("C 西阀") and m.status(upper).objective!="","guidance missing")
	var west: bool = p[0]==1 or p[1]==1
	var east: bool = p[0]==2 or p[1]==2
	_check(state.gates.has(Rig.WEST)==west and state.gates.has(Rig.EAST)==east,"wrong slope")
	_check(upper or west or east,"stranded under shaft")
	var expected := ""
	if p[0]+p[1]==3 and p[2]+p[3]==3:
		expected=Rig.SIX if p[0]==p[2] else Rig.SEVEN
	_check(state.terminal==expected and state.gates.has(Rig.BELL)==(expected==Rig.SIX)
		and state.gates.has(Rig.INK)==(expected==Rig.SEVEN),"exit mismatch "+key)
	_check(not m.interact("save").changed and m.status(upper)==state,"campaign key accepted")
	m.set_paused(true)
	var frozen := m.status(upper)
	for id in Rig.CONTROLS+Rig.DESKS+Rig.TERMINALS:
		_check(not m.interact(id).changed and m.status(upper)==frozen,"mutated while paused")
	m.set_paused(false)
	var actions := [Rig.A,Rig.B] if upper else [Rig.C,Rig.D]
	if state.pressure==2:
		overloads[last]=true
		for id in actions:
			_check(not m.interact(id).changed,"bypassed thermal latch")
		actions=[Rig.INDEX if upper else Rig.TRACE]
		_check(state.target==actions[0],"relief sent to wrong storey")
	if west or east:
		actions.append(STAIRS)
	graph[key]=[]
	for move in actions:
		var other := _recreate(seq)
		var next_upper := upper
		var latest := last
		if move==STAIRS:
			next_upper=not upper
		else:
			var reply := other.interact(move)
			_check(reply.changed and reply.message.length()<=66,"station tap "+key)
			if move in Rig.CONTROLS:
				latest=move
			if other.status().pressure > state.pressure:
				_check(reply.event=="alarm" and reply.message.contains("图纸柜"),"no escalation forecast")
			if state.pressure==2:
				var after := other.status()
				_check(after.pressure==1 and after.ports[Rig.CONTROLS.find(last)]!=p[Rig.CONTROLS.find(last)],"bad relief")
				releases+=1
		var new_key := _key(other.status().ports,next_upper,latest)
		graph[key].append(new_key)
		if not routes.has(new_key):
			routes[new_key]=seq+[move]
			queue.append([new_key,next_upper,latest])
	if not upper:
		_terminals(m,expected,key)
	m.release()
	_check(not m.status().active and m.status().gates.is_empty() and m.status().ending=="","session retained")


func _reachable(terminal: String) -> int:
	var steps := {}
	for key in exits[terminal]:
		steps[key]=0
	var longest := 0
	for i in graph.size():
		var wave := []
		for key in graph:
			if steps.has(key):
				continue
			for neighbor in graph[key]:
				if steps.has(neighbor):
					wave.append(key)
					break
		if wave.is_empty():
			break
		longest+=1
		for key in wave:
			steps[key]=longest
	_check(steps.size()==graph.size(),"unrecoverable state for "+terminal)
	return longest


func _initialize() -> void:
	var start := _key([0,0,0,0],true,"")
	routes[start]=[]
	var queue := [[start,true,""]]
	while not queue.is_empty():
		_visit(queue.pop_front(),queue)
	for exit in Rig.TERMINALS:
		_check(exits[exit].size()==2,"not two symmetric routings")
		paths[exit]=_reachable(exit)
	var m := _recreate([Rig.INDEX,Rig.A,Rig.B,Rig.B,Rig.TRACE,Rig.C,Rig.D,Rig.D])
	var snapshot := m.status()
	snapshot.ports[0]=77
	snapshot.gates.clear()
	_check(m.status().terminal==Rig.SIX and m.status().memos==3 and m.status().gates.size()==3,"aliased state or lost notes")
	m.interact(Rig.SIX)
	m.set_paused(true)
	_check(m.confirm(Rig.SIX).message.contains("划痕"),"missing note coda")
	m.begin()
	_check(m.status().memos==0 and m.status().pressure==0 and m.status().ending=="","restart leaked state")
	_check(overloads.size()==4 and releases>0 and graph.size()>100,"coverage")
	print("BLINDWELL_CIRCUIT states=",graph.size()," overloads=",releases," longest_paths=",paths," checks=",checks," errors=",errors)
	quit(0 if errors==0 else 1)
