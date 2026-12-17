extends RefCounted
## Optional wayfinding graph. Anchors are authored floor points on the safe side
## of every door/ramp. Never aims straight through a locked shutter or a floor.
## No navigation bake, physics queries, or per-frame A* search is required.
const EYE_MARK := Vector3(0,1.12,0)
var anchors := PackedVector3Array()
var edges: Array[Vector2i] = []
var locks := {}
var _neighbors: Array = []
var _index := {}
var _goal_nodes := {}
var _targets: Dictionary
var _probes: Dictionary
var _closed := {}
var _goal := ""
var _cost := PackedFloat32Array()
var _next := PackedInt32Array()
var _sample := Vector3.INF
var _aim := Vector3.ZERO


func _init(chapter: int, targets: Dictionary, probes: Dictionary, custom_paths: Array = []) -> void:
	_targets = targets
	_probes = probes
	match chapter:
		0: _dock()
		1: _clinic()
		2: _archive()
		3: _pumps()
		4: _tower()
		_:
			for path in custom_paths:
				_link(path[0],path[1] if path.size()>1 else "")
	_cost.resize(anchors.size())
	_next.resize(anchors.size())
	for id in locks.values():
		_closed[id] = true


func _put(token: Variant) -> int:
	var location: Vector3
	if token is String:
		location = _probes[token] - Vector3.UP * 0.035
	elif token is Vector2:
		location = Vector3(token.x,0,token.y)
	else:
		location = token
	location = location.snapped(Vector3.ONE * 0.005)
	if not _index.has(location):
		_index[location] = anchors.size()
		anchors.append(location)
		_neighbors.append([])
	var index: int = _index[location]
	if token is String:
		_goal_nodes[token] = index
	return index


func _link(path: Array, lock := "") -> void:
	var last := -1
	for token in path:
		var current := _put(token)
		if last >= 0 and last != current:
			if not lock.is_empty():
				locks[edges.size()] = lock
			_neighbors[last].append(Vector2i(current,edges.size()))
			_neighbors[current].append(Vector2i(last,edges.size()))
			edges.append(Vector2i(last,current))
		last = current


func sync_state(done: Array) -> void:
	for id in _closed:
		var locked := not done.has(id)
		if _closed[id] != locked:
			_closed[id] = locked
			_goal = ""


func _blocked(edge: int) -> bool:
	return locks.has(edge) and bool(_closed[locks[edge]])


func _route_to(id: String) -> void:
	# Reverse shortest-path tree. Rebuilt only on mission or gate changes.
	_goal = id
	_sample = Vector3.INF
	_next.fill(-1)
	_cost.fill(INF)
	var destination: int = _goal_nodes[id]
	_cost[destination] = 0
	var queue: Array[int] = [destination]
	while not queue.is_empty():
		var node: int = queue.pop_front()
		for neighbor: Vector2i in _neighbors[node]:
			if _blocked(neighbor.y):
				continue
			var length := anchors[node].distance_to(anchors[neighbor.x])
			var alt := _cost[node]+length
			if alt+0.0001 < _cost[neighbor.x]:
				_cost[neighbor.x] = alt
				_next[neighbor.x] = node
				queue.append(neighbor.x)


func waypoint(p: Vector3, id: String) -> Vector3:
	var target: Vector3 = _targets.get(id,p)
	if not _goal_nodes.has(id):
		return target
	if _goal != id:
		_route_to(id)
	if p.distance_squared_to(_sample) < 0.0484:
		return _aim
	_sample = p
	_aim = _approach(p,id,target)
	return _aim


func _approach(p: Vector3, id: String, target: Vector3) -> Vector3:
	var closest := INF
	var endpoint := -1
	var on_path := p
	for i in edges.size():
		var edge := edges[i]
		if _blocked(i) or not is_finite(_cost[edge.x]):
			continue
		var foot := Geometry3D.get_closest_point_to_segment(p,anchors[edge.x],anchors[edge.y])
		var offset := foot - p
		# Floor separation wins over horizontal distance to the pier above.
		var score := offset.length_squared() + 14.0*offset.y*offset.y
		if score < closest:
			closest = score
			on_path = foot
			endpoint = edge.x if _cost[edge.x] < _cost[edge.y] else edge.y
	if endpoint < 0:
		return target
	if closest > 7.5:
		return on_path + EYE_MARK
	if p.distance_squared_to(anchors[endpoint]) < 0.85 and _next[endpoint] >= 0:
		endpoint = _next[endpoint]
	if endpoint == _goal_nodes[id] and p.distance_squared_to(anchors[endpoint]) <= 0.64:
		return target
	return anchors[endpoint]+EYE_MARK


func _dock() -> void:
	_link([Vector2(0,39),Vector2(0,33),Vector2(0,24),Vector2(0,13),
		Vector2(0,0),Vector2(0,-6),Vector2(0,-12),Vector2(0,-25),"dock_radio"])
	_link(["save",Vector2(0,33)])
	_link(["hide",Vector2(0,24)])
	_link(["hide_radio",Vector2(0,-25)])
	_link([Vector2(0,13),Vector2(-12,13),Vector2(-12,6),Vector2(-9,6),
		Vector2(-9,-6),Vector2(-9,-8.23),"dock_power","hide_shed"])
	_link([Vector2(-12,6),Vector2(-16,5.8),"dock_log"])
	# A crouching reader can round the parcel stack along the rear wall.
	_link(["dock_log",Vector2(-19.28,9.158),Vector2(-15.19,9.158)])
	_link([Vector2(-9,-6),Vector2(0,-6)])
	_link([Vector2(0,0),Vector2(10.6,0),Vector2(19,0),Vector2(19,-12),Vector2(16,-12)])
	_link([Vector2(0,13),Vector2(10.6,13),Vector2(10.6,5.13),Vector2(10.6,0)])
	_link([Vector2(10.6,5.13),"dock_key",Vector2(19,5.13),Vector2(19,0)])
	_link(["hide_load",Vector2(19,5.13)])
	_link([Vector2(0,-12),Vector2(16,-12),Vector2(16,-16),Vector3(16,3.5,-29),"dock_exit"])


func _clinic() -> void:
	_link(["save",Vector2(0,26),"hide"])
	_link([Vector2(0,26),Vector2(0,14),"clinic_sign"])
	for side: int in [-1,1]:
		_link([Vector2(0,14),Vector2(side*4,14),Vector2(side*9,14),Vector2(side*17,14),
			"clinic_a" if side<0 else "clinic_b"])
		_link([Vector2(side*4,14),Vector2(side*4,0),Vector2(side*4,-14),Vector2(side*4,-23)])
		_link([Vector2(side*17,14),Vector2(side*17,0),Vector2(side*17,-14),Vector2(side*17,-23)])
		_link([Vector2(side*4,0),Vector2(side*17,0)])
		_link([Vector2(side*4,-14),Vector2(side*9,-14),Vector2(side*17,-14),
			"clinic_help" if side<0 else "clinic_c"])
		_link([Vector2(side*17,-23),Vector2(side*4,-23),Vector2(0,-23)])
		_link([Vector2(side*9,14),"hide_clinic_a" if side<0 else "hide_clinic_b"])
		_link([Vector2(side*9,-14),"hide_quarantine" if side<0 else "hide_clinic_c"])
	# Each outer bed has a second free lane against the tiled wall. A
	# wanderer there must rejoin the ward before crossing toward the hall.
	_link(["clinic_a",Vector2(-23.93,4.85)])
	_link(["clinic_b",Vector2(23.93,4.85)])
	_link(["clinic_c",Vector2(23.93,-4.85)])
	_link([Vector2(-4,0),Vector2(4,0)])
	_link([Vector2(-4,-14),Vector2(4,-14)])
	_link([Vector2(4,-23),"clinic_gate",Vector2(0,-23)])
	_link([Vector2(0,-23),Vector2(0,-30)],"clinic_gate")
	_link([Vector2(0,-30),Vector2(0,-34),Vector3(0,4.8,-44),"clinic_exit"])


func _archive() -> void:
	_link(["save",Vector2(0,29),"hide"])
	_link([Vector2(0,29),Vector2(0,25)])
	for side: int in [-1,1]:
		_link([Vector2(0,25),Vector2(side*10.57,25),Vector2(side*24,25),Vector2(side*24,22),
			Vector3(side*24,5,6),Vector3(side*24,5,-2),Vector3(side*15,5,-2)])
		_link([Vector3(side*24,5,6),"hide_upper_%d" % (side+1),Vector3(side*24,5,-2)])
		_link([Vector3(side*15,5,-2),"archive_b" if side<0 else "archive_c",Vector3(side*15,5,-17.5)])
		_link([Vector2(side*10.57,25),"hide_dry" if side<0 else "hide_wet",
			Vector2(side*10.57,0),"archive_a" if side<0 else "archive_log",Vector2(side*10.57,-21.65)])
	_link([Vector2(10.57,0),Vector2(30,0),Vector2(44.5,0),Vector2(48.4,0)])
	for side: int in [-1,1]:
		_link([Vector2(44.5,0),Vector2(44.5,11*side),Vector2(47,11*side),Vector3(65,-4.8,11*side),
			Vector3(68,-4.8,11*side),Vector3(68,-4.8,0)])
	_link([Vector3(68,-4.8,0),"archive_echo"])
	_link([Vector3(-15,5,-2),Vector3(15,5,-2)])
	_link([Vector3(-15,5,-17.5),Vector3(15,5,-17.5)])
	_link([Vector2(10.57,-21.65),Vector2(-4.3,-21.65),Vector2(-10.57,-21.65)])
	_link([Vector2(-4.3,-21.65),"archive_deck",Vector2(0,-25.7)])
	_link(["archive_deck",Vector2(-21.5,-24.3),Vector2(-21.5,-32),Vector2(0,-32),"archive_exit"])
	_link([Vector2(0,-25.7),Vector2(0,-32)],"archive_log")


func _pumps() -> void:
	_link(["save",Vector2(0,37),"hide"])
	_link([Vector2(0,37),Vector2(0,31),Vector2(0,5.3),Vector2(0,-16)])
	for side: int in [-1,1]:
		_link([Vector2(0,31),Vector2(side*14,32),Vector2(side*30,32),Vector2(side*30,28),
			Vector3(side*30,6.6,8),Vector3(side*30,6.6,2),Vector3(side*30,6.6,-17)])
		if side<0:
			_link([Vector2(-14,32),"pump_a",Vector2(-14.655,1.5),"hide_engine",Vector2(-14,-16)])
			_link([Vector2(-14.655,1.5),Vector2(-18.62,1.5),Vector2(-24.5,1.5),
				Vector2(-29.5,1.5),Vector2(-34.46,1.5),"pump_trace"])
			_link([Vector2(-24.5,1.5),"hide_reprise"])
		else:
			_link([Vector2(14,32),"pump_b","hide_pipe",Vector2(14,-16)])
		_link([Vector2(side*14,-16),Vector2(side*5,-16),Vector2(0,-16)])
		_link(["pump_a" if side<0 else "pump_b",Vector2(0,5.3)])
		# Stay below the two bottom rail posts before turning inward.
		_link([Vector2(side*5,-16),Vector2(side*5,-37),Vector2(side*3.21,-37.35),Vector2(0,-37)])
		_link([Vector3(side*30,6.6,2),"hide_gantry_%d" % (side+1),Vector3(side*30,6.6,-17)])
	_link([Vector3(30,6.6,2),"pump_link"])
	# The interlock sits at x=25.87. The rest of the 60 m bridge is
	# physically accessible from the west even with the shutter closed.
	_link([Vector3(30,6.6,2),Vector3(26.73,6.6,2)])
	_link([Vector3(26.73,6.6,2),Vector3(25.07,6.6,2)],"pump_link")
	_link([Vector3(25.07,6.6,2),Vector3(-30,6.6,2)])
	_link([Vector3(-30,6.6,-17),Vector3(-4.45,6.6,-17),Vector3(0,6.6,-17),Vector3(30,6.6,-17)])
	_link([Vector3(-4.45,6.6,-17),"pump_c"])
	_link([Vector3(0,6.6,-17),Vector3(0,6.6,-22),Vector2(0,-36),Vector2(0,-37),"pump_exit"])
	_link([Vector2(-14,-16),Vector2(-19,-16),Vector2(-19,-31.5),"pump_cool"])
	_link([Vector2(-19,-31.5),Vector2(-19,-37),Vector2(-5,-37)])


func _tower() -> void:
	_link(["save",Vector2(0,18),"hide"])
	_link([Vector2(0,21.47),Vector2(0,18),Vector2(0,13.5),"tower_lens"])
	_link([Vector2(0,13.5),Vector2(13,13.5),Vector2(13,10),Vector3(13,6.2,-10),
		Vector3(13,6.2,-13.5),Vector3(9,6.2,-13.5),Vector3(-9,12.4,-13.5),Vector3(-13,12.4,-13.5),
		Vector3(-13,12.4,-10),Vector3(-13,18.6,10),Vector3(-13,18.6,13.5),Vector3(-9,18.6,13.5),
		Vector3(9,24.8,13.5),Vector3(13,24.8,13.5),Vector3(13,24.8,10),Vector3(13,31,-10),Vector3(13,31,-13.5),
		Vector3(6,31,-13.5),Vector3(-6,31,-13.5),Vector3(-13,31,-13.5),Vector3(-13,31,-10),
		Vector3(-13,37.2,10),Vector3(-13,37.2,13.5),"tower_exit"])
	_link([Vector3(-13,12.4,-13.5),Vector3(-13,12.4,-19),Vector3(-13,12.4,-26.96),"tower_relay",
		"hide_relay",Vector3(-13,12.4,-19)])
	_link([Vector3(6,31,-13.5),"tower_signal","tower_log",Vector3(-6,31,-13.5)])
	_link(["tower_log","hide_lamp"])
	_link([Vector3(13,6.2,-13.5),"hide_tower_1"])
	_link([Vector3(-13,12.4,-13.5),"hide_tower_2"])
	_link([Vector3(-13,18.6,13.5),"hide_tower_3"])
	_link([Vector3(13,24.8,13.5),"hide_tower_4"])

