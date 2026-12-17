extends SceneTree
## Ensure the archive-only visual module stays out of all standard builds until
## explicitly opened. Re-entry attempts on active sessions must be no-ops.
const World := preload("res://scripts/world.gd")
const FILE := "res://assets/world/echo_room.gd"
var faults := 0

func _initialize() -> void:
	call_deferred("_test")


func _check(value: bool,note: String) -> void:
	if not value:
		faults+=1
		printerr("ECHO ISOLATION: ",note)


func _test() -> void:
	var previous := ResourceLoader.has_cached(FILE)
	for i in 6:
		var map := World.new()
		root.add_child(map)
		var plan: Dictionary = map.build(i,{}) if i<5 else map.build_ferry({})
		var nodes := map.get_child_count()
		var n := map.targets.size()
		var spawn: Vector3 = plan.spawn
		_check(map.build_echo_relay().is_empty(),"re-enrolled active world")
		_check(map.echo_room==null and map.get_child_count()==nodes and map.targets.size()==n,"modified live world")
		_check(map.echo_zone(spawn).is_empty(),"zone leaked")
		_check(ResourceLoader.has_cached(FILE)==previous,"premature optional load")
		map.free()
		await process_frame
	var active := World.new()
	root.add_child(active)
	var chapter: Dictionary = active.build_echo_relay()
	_check(chapter.has("spawn") and chapter.get("targets",{}).size()==4,"did not open")
	_check(ResourceLoader.has_cached(FILE) and active.echo_room!=null,"resource not attached")
	_check(active.build_echo_relay().is_empty(),"cloned archive world")
	active.free()
	await process_frame
	print("ECHO ISOLATION six ordinary maps; cached_before=",previous," errors=",faults)
	quit(0 if faults==0 else 1)

