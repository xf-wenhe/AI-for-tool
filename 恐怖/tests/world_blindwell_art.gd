extends SceneTree
## Standalone kit audit: no load of the playable archive, no save or controls.
## Every part is checked against conservative transformed unit boxes, including
## the empty N-S sight channel and the four-metre-wide northern walking lanes.
const World:=preload("res://scripts/world.gd")
const Dress:=preload("res://scripts/blindwell_world_art.gd")
const ROOM:=AABB(Vector3(.15,2.,-26),Vector3(7.25,3.3,9))
const WELL:=AABB(Vector3(1.5,-9,-7.6),Vector3(5.3,20.6,15.2))
const EPS:=.008
var failed:=0

func _check(ok:bool,note:String) -> void:
	if not ok:
		failed+=1
		if failed<9:
			printerr("WELL ART ",note)


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var w:=World.new()
	root.add_child(w)
	w.prepare_kit()
	var before:=w.find_children("*","",true,false).size()
	Dress.dress(w)
	_check(before==w.find_children("*","",true,false).size(),"created nodes")
	_check(w.stations.is_empty() and w.gates.is_empty(),"created triggers")
	var count:=0
	var surfaces:=0
	var inside:=0
	var outside:=0
	for key:String in w._parts:
		var fields:=key.split(":")
		var palette:String=fields[1]
		_check(w.PALETTE.has(palette) and w.PALETTE[palette][1]>=0,"invalid or luminous surface "+key)
		for pose:Transform3D in w._parts[key]:
			_check(pose.is_finite() and pose.basis.determinant()>.0000001,"bad transform "+key)
			var bound:=pose*AABB(Vector3(-.5,-.5,-.5),Vector3(1,1,1))
			if pose.origin.x<0.:
				bound.position.x=-bound.end.x
			if pose.origin.z< -16.99:
				outside+=1
				_check(ROOM.grow(EPS).encloses(bound),"room "+key+" "+str(bound))
				_check(bound.end.x<2. or bound.position.x>6.,"lane "+key+" "+str(bound))
			else:
				inside+=1
				_check(WELL.grow(EPS).encloses(bound),"well "+key+" "+str(bound))
			surfaces+=12 if fields[0]=="box" else (168 if fields[0]=="silo" else 60)
			count+=1
	var groups:=w._parts.size()
	_check(groups<=65 and count<980 and inside>0 and outside>0,"piece budget")
	w._batch()
	_check(w.find_children("*","MultiMeshInstance3D",false,false).size()==groups,"unexpected batches")
	_check(w.find_children("*","Light3D",true,false).is_empty(),"lights")
	_check(w.find_children("*","CollisionShape3D",true,false).is_empty(),"collisions")
	_check(w.find_children("*","Label3D",true,false).is_empty(),"labels")
	print("WELL ART well=",inside," rooms=",outside," total=",count," groups=",groups," triangles_est=",surfaces," errors=",failed)
	w.free()
	quit(0 if failed==0 else 1)
