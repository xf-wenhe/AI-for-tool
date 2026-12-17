extends SceneTree
## The kit deliberately leaves decorative supports nonphysical. Inspect every
## batched instance before it enters the Dummy renderer, then push a real
## segment through its oriented mesh bounds. Structural boxes are exact;
## curved details use the more conservative enclosing OBB. No scene edits.
const Map := preload("res://assets/world/ghost_station.gd")
const Player := preload("res://scripts/player.gd")
const EYE := Map.Eye
const WIDTH := 96
const UP := Vector3.UP
var issues := 0
var inspected := 0


class AuditWorld:
	extends "res://scripts/world.gd"
	var pieces := []
	func _batch(parent: Node3D = null) -> void:
		for group in _parts:
			var aabb: AABB = _primitive(group.split(":")[0]).get_aabb()
			for t: Transform3D in _parts[group]:
				pieces.append([t*aabb,t.affine_inverse(),aabb,t.origin,group])
		super(parent)


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var world := AuditWorld.new()
	root.add_child(world)
	var station := Map.new()
	var level := station.build(world,{"omission":1})
	for side in 4:
		var f := Basis(UP,PI*.5*side)
		for light: float in [Player.EYE,Player.LOW_EYE]:
			var eye: Vector3 = level.probes[Map.SITES[side]]+UP*(light-.035)
			for s: float in [-1.,1.]:
				var centre := f*Vector3(-6.6,EYE.WATERLINE+16.4*s,EYE.FACE)
				var region := AABB(centre-Vector3.ONE*3.,Vector3.ONE*6.).expand(eye)
				var sets := []
				for item: Array in world.pieces:
					if item[0].intersects(region):
						sets.append(item)
				var count := 0
				var sources := {}
				for k in WIDTH:
					var turn := TAU*k/WIDTH
					var target := centre + f*Vector3(cos(turn),sin(turn),0)*2.7
					# Stop 0.55m short to exclude the target's own copper lens.
					var end := target+.55*(eye-target).normalized()
					var box := AABB(eye,Vector3.ZERO).expand(end).grow(.002)
					for item in sets:
						if not item[0].intersects(box):
							continue
						var local: Transform3D = item[1]
						var bounds: AABB = item[2]
						if bounds.intersects_segment(local*eye,local*end)!=null:
							count += 1
							sources[str(item[3])+" "+str(item[4])]=true
							break
					inspected += 1
				if count:
					issues += count
					print("GHOST CONTOUR side=",side," eye=",light," profile=",s," clipped=",count," blockers=",sources.keys())
	var total := world.pieces.size()
	world.free()
	print("GHOST CONTOUR inspected=",inspected," components=",total," obstructions=",issues)
	quit(1 if issues or inspected!=WIDTH*16 else 0)
