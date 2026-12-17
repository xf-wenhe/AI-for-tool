extends SceneTree
const World := preload("res://scripts/world.gd")
const Space := preload("res://assets/world/ghost_station.gd")
const Player := preload("res://scripts/player.gd")
var escaped := 0
var tested := 0
var nearest := 99.
var keeper


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	Player.install_inputs()
	var world := World.new()
	root.add_child(world)
	var current := Space.new()
	current.build(world)
	keeper = Player.new()
	root.add_child(keeper)
	keeper.set_physics_process(false)
	await physics_frame
	await physics_frame
	for low in [false,true]:
		keeper._change_height(low)
		for side in 4:
			var f := Basis(Vector3.UP,side*PI*.5)
			for lateral in [-2.13,-1.61,-.68,0.,.7,1.37,2.1]:
				for offset in [-.25,0.,.25]:
					challenge(f*Vector3(lateral,.025,64.31),f*Vector3.FORWARD,offset,1.82,low)
			for outer in [false,true]:
				for x in [11.51,41.8,43.]:
					if x>41.8 and not outer:
						continue
					challenge(f*Vector3(x,.025,68.),f*Vector3.BACK*(1. if outer else -1.),0.,3.09,low)
			var diag := Basis(Vector3.UP,side*PI*.5+PI*.25)
			for r in [5.,13.,15.]:
				for s in [-1.,1.]:
					challenge(diag*Vector3(s*r,.025,Space.Pier.C),diag*Vector3.FORWARD,0.,3.09,low)
					challenge(diag*Vector3(s*r,.025,Space.Pier.C),diag*Vector3.BACK,0.,3.09,low)
	keeper.free()
	world.free()
	print("GHOST RAILS tested=",tested," failed=",escaped," min_reserve=",snappedf(nearest,.001))
	quit(0 if escaped==0 else 1)


func challenge(start: Vector3,n: Vector3,offset: float,limit: float,low: bool) -> void:
	keeper.place(start,0.)
	var speed: float = Player.SNEAK if low else Player.RUN
	for tick in ceili((limit+1.07)*60./speed):
		keeper.velocity = n.rotated(Vector3.UP,offset)*speed-Vector3.UP*.32
		keeper.move_and_slide()
		var margin := limit - n.dot(keeper.position-start)
		nearest = minf(nearest,margin)
		if margin<.025 or keeper.position.y<-.075:
			escaped+=1
			if escaped<6:
				printerr("GHOST FAILED ",start," → ",keeper.position," low=",low," allowance=",limit)
			break
	tested += 1
