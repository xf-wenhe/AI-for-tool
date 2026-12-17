extends "res://scripts/world.gd"
## QA-only adapter: identify the exact transforms before the production batch;
## optionally omit them to recreate the reference without changing any script.
const Polish := preload("res://assets/world/landmark_polish.gd")
const STOPS := {
	1:[Vector3(-10.686,0,13.994),Vector3.LEFT,"clinic_a",Vector3(-22.501,4.04,18.89)],
	2:[Vector3(-16.933,0,24.964),Vector3.LEFT,"archive_b",Vector3(-30.39,4.77,24.94)],
	3:[Vector3(0,0,27.317),Vector3.FORWARD,"pump_a",Vector3(-9.9,5.78,17.73)]
}
var dress := true
var added := []
var group_delta := 0
var rejected := []
var extent := AABB()
var is_first := true
var registered := 0
var expected := 0


func _batch(parent: Node3D = null) -> void:
	if is_first and parent==null:
		is_first=false
		# Generate a dry signature, then identify exactly matching instances.
		# This keeps independent A/B comparisons valid both before and after
		# the host chapter is wired, without any production-only QA switch.
		var raw := _parts
		_parts={}
		var before := get_child_count()
		Polish.dress(self,chapter)
		var art := _parts
		_parts=raw
		if get_child_count()!=before:
			rejected.append("not static")
		var seen := 0
		for label in art:
			for t: Transform3D in art[label]:
				if _parts.has(label) and _parts[label].has(t):
					_parts[label].erase(t)
					if _parts[label].is_empty():
						_parts.erase(label)
					seen+=1
		var count := 0
		for label in art:
			count+=art[label].size()
		registered=seen
		expected=count
		if seen!=0 and seen!=count:
			rejected.append("partial/double application")
		if dress:
			var groups := _parts.size()
			for label in art:
				if not _parts.has(label):
					_parts[label]=[]
				for t: Transform3D in art[label]:
					if _parts[label].has(t):
						rejected.append("duplicate transformation")
					_parts[label].append(t)
					var size := t.basis.get_scale()
					var key: String = label.split(":")[1]
					if not label.begins_with("box:") or PALETTE[key][1]<0. or not t.is_finite() or minf(minf(size.x,size.y),size.z)<.005:
						rejected.append(str(label))
					var local := AABB(-Vector3.ONE*.5,Vector3.ONE)
					var bounds: AABB = t*local
					extent=bounds if added.is_empty() else extent.merge(bounds)
					added.append([t.affine_inverse(),local,bounds,key])
			group_delta=_parts.size()-groups
	super(parent)


func obstructs(a: Vector3,b: Vector3) -> bool:
	var segment := AABB(a,Vector3.ZERO).expand(b).grow(.001)
	for item in added:
		var world_bounds: AABB = item[2]
		if not world_bounds.intersects(segment):
			continue
		var invert: Transform3D = item[0]
		var local: AABB = item[1]
		if local.intersects_segment(invert*a,invert*b)!=null:
			return true
	return false


func signature() -> Dictionary:
	var result := {"targets":targets.duplicate(true),"probes":probes.duplicate(true),
		"stations":stations.keys(),"gates":gates.keys(),"beams":_fixtures.size(),
		"labels":[],"physics":[],"locations":locations.duplicate(true),
		"walks":walks.duplicate(true),"course":course.anchors.duplicate(),"edges":course.edges.duplicate()}
	for item: Label3D in find_children("*","Label3D",true,false):
		result.labels.append([item.text,item.global_transform,item.pixel_size])
	for item: CollisionShape3D in find_children("*","CollisionShape3D",true,false):
		var owner_body: CollisionObject3D = item.get_parent()
		var shape_data: Variant = item.shape.size if item.shape is BoxShape3D else item.shape.get_debug_mesh().get_aabb()
		result.physics.append([item.global_transform,owner_body.get_class(),owner_body.get_meta("id",""),
			owner_body.collision_layer,owner_body.collision_mask,item.disabled,item.shape.get_class(),shape_data])
	return result
