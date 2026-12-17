extends "res://scripts/world.gd"
## Standalone staging adapter. Once wired, the tests use the production
## paths and refuse silent creation of a duplicate module.
const Candidate := preload("res://assets/world/tower_afterimage.gd")
const E := Vector3(17.59,0.,12.76)
const N := Vector3(12.03,6.2,-16.64)
const R := Vector3(17.59,0.,6.24)
const STOPS := [E,N,R]
const LOOK := [Vector3(23.51,-4.02,11.61),Vector3(15.48,-4.04,-26.47),Vector3(22.96,-3.91,7.41)]
var ward: Candidate
var native := false


func rig() -> Dictionary:
	var level := build(4,{})
	ward = get_node_or_null("OffshoreWard")
	native = ward != null
	if not native:
		ward = Candidate.new(signal_optics[0])
		add_child(ward)
	return level


func apply(options: Dictionary, snap: Dictionary) -> void:
	configure(options)
	sync_state(snap)
	if not native:
		ward.configure(options.get("reduced_motion",false))
		ward.sync(snap)


func signatures() -> Dictionary:
	var physics := []
	var interaction := []
	var routes := []
	for shape: CollisionShape3D in find_children("*","CollisionShape3D",true,false):
		var body: CollisionObject3D = shape.get_parent()
		physics.append([shape.global_transform,shape.shape.get_debug_mesh().get_aabb(),shape.shape.get_class(),
			shape.disabled,body.get_class(),body.collision_mask,body.collision_layer,body.get_meta("id","")])
	for id in stations:
		var part: Node = stations[id]
		interaction.append([id,part.get_meta("label",""),targets[id],probes[id]])
	for foot in [E,N,R,Vector3(13,6.2,-13.5),Vector3(0.,0.,13.5),Vector3(-13,12.4,-17.5),Vector3(-13,37.2,13.5)]:
		for id in targets:
			routes.append([foot,id,waypoint_for(foot,id)])
	return {"colliders":physics.size(),"stations":interaction.size(),"arrows":routes.size(),
		"collision":JSON.stringify(physics).sha256_text(),"metadata":JSON.stringify(interaction).sha256_text(),
		"course":JSON.stringify([walks,locations,course.anchors,course.edges,routes]).sha256_text()}
