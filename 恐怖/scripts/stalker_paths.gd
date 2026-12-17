extends RefCounted
## Capsule and floor tests are authoritative. The visibility graph only suggests a
## route; every actual step is rechecked (including after a gate changes state).
## All coordinates are global, measured at ground level.

const RADIUS := 0.33
const CENTER := Vector3(0.0, 1.045, 0.0)
const MAX_EDGE := 27.0
var _space: PhysicsDirectSpaceState3D
var _body := PhysicsShapeQueryParameters3D.new()
var _probe := PhysicsRayQueryParameters3D.new()
var _patrol := PackedVector3Array()
var _graph := AStar3D.new()


func _init(player: CharacterBody3D, points: PackedVector3Array) -> void:
	_space = player.get_world_3d().direct_space_state
	_patrol = points
	_probe.exclude = [player.get_rid()]
	_probe.collision_mask = 1
	_probe.hit_from_inside = true
	var capsule := CapsuleShape3D.new()
	capsule.radius = RADIUS
	capsule.height = 1.80
	_body.shape = capsule
	_body.collision_mask = 1
	_body.exclude = _probe.exclude
	_body.margin = 0.005


func invalidate() -> void:
	_graph.clear()


func sight(a: Vector3, b: Vector3) -> bool:
	_probe.from = a
	_probe.to = b
	return _space.intersect_ray(_probe).is_empty()


func floor_point(expected: Vector3, tolerance := 0.32) -> Vector3:
	_probe.from = expected + Vector3.UP * tolerance
	_probe.to = expected - Vector3.UP * tolerance
	var hit := _space.intersect_ray(_probe)
	if hit.is_empty() or hit.normal.y < 0.72:
		return Vector3.INF
	return hit.position


func clear_pose(foot: Vector3) -> bool:
	_body.transform = Transform3D(Basis.IDENTITY, foot + CENTER)
	_body.motion = Vector3.ZERO
	return _space.intersect_shape(_body, 1).is_empty()


func _sweep(a: Vector3, b: Vector3) -> bool:
	if a.is_equal_approx(b):
		return true
	_body.transform = Transform3D(Basis.IDENTITY, a + CENTER)
	_body.motion = b - a
	var result := _space.cast_motion(_body)
	return not result.is_empty() and result[0] >= 1.0


func step(start: Vector3, end: Vector3) -> Vector3:
	# Small steps only. Ground probes prevent a direct path across missing floor,
	# and a capsule cast prevents tunnelling through pillars, rails or shutters.
	var ground := floor_point(end, 0.16)
	if not ground.is_finite() or absf(ground.y - start.y) > 0.15:
		return start
	if not _sweep(start, ground) or not clear_pose(ground):
		return start
	return ground


func connected(a: Vector3, b: Vector3) -> bool:
	var span := a.distance_to(b)
	if absf(a.y - b.y) > span * 0.71 + 0.1 or not _sweep(a, b):
		return false
	var count := ceili(span / 0.72)
	for i in range(1, count):
		if not floor_point(a.lerp(b, float(i) / count), 0.22).is_finite():
			return false
	return true


func _bake() -> void:
	for i in _patrol.size():
		var p := _patrol[i]
		_graph.add_point(i, p)
		for j in i:
			var q := _patrol[j]
			if (j + 1 == i or p.distance_to(q) < MAX_EDGE) and connected(p, q):
				_graph.connect_points(i, j)


func _corner(a: Vector3, b: Vector3) -> Vector3:
	# Avoid a cart, desk or short partition without falling back to the full
	# circuit. Only consider shortcuts on a common landing.
	if absf(a.y - b.y) > 0.25 or a.distance_to(b) > 17.0:
		return Vector3.INF
	var choices := [Vector3(a.x, a.y, b.z), Vector3(b.x, b.y, a.z)]
	var normal := (b - a).cross(Vector3.UP).normalized()
	for d in [1.2, 2.7, 4.2]:
		for side in [-1, 1]:
			choices.append(a.lerp(b, 0.5) + normal * (d * side))
	for c: Vector3 in choices:
		var p := floor_point(c)
		if p.is_finite() and clear_pose(p) and connected(a, p) and connected(p, b):
			return p
	return Vector3.INF


func route(a: Vector3, b: Vector3) -> PackedVector3Array:
	var goal := floor_point(b)
	if goal.is_finite():
		b = goal
		if connected(a, b):
			return PackedVector3Array([b])
		var corner := _corner(a, b)
		if corner.is_finite():
			return PackedVector3Array([corner, b])
	if _graph.get_point_count() == 0:
		_bake()
	var start := _patrol.size()
	var finish := start + 1
	_graph.add_point(start, a)
	_graph.add_point(finish, b)
	for i in _patrol.size():
		var p := _patrol[i]
		if p.distance_to(a) < MAX_EDGE and connected(a, p):
			_graph.connect_points(start, i)
		if goal.is_finite() and p.distance_to(b) < MAX_EDGE and connected(p, b):
			_graph.connect_points(i, finish)
	var result := _graph.get_point_path(start, finish, true)
	_graph.remove_point(start)
	_graph.remove_point(finish)
	if not result.is_empty():
		result.remove_at(0)
	return result
