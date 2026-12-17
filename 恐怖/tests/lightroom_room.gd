extends SceneTree
## Optical geometry and label placement only. The unseeded route is in
## scripts/lightroom_after_clear.gd.
const Bench := preload("res://assets/world/lightroom.gd")
const Film := preload("res://scripts/lightroom_glass.gd")
var checks := 0
var issues := 0
var optics := 0
var visual := 0
const World := preload("res://scripts/world.gd")
const Player := preload("res://scripts/player.gd")
var world: World
var player: Player
var film := Film.new()
var stations := 0
var ground := 0
var settings := 0
var sight := 0
var bench: Bench


func _initialize() -> void:
	call_deferred("_run")


func check(ok:bool,tag:String) -> void:
	checks+=1
	if not ok:
		if issues<7:
			printerr("FAIL ",tag)
		issues+=1


func _rays(from:Vector3,to:Vector3,layer:int) -> Dictionary:
	var request := PhysicsRayQueryParameters3D.create(from,to,layer)
	return bench.get_world_3d().direct_space_state.intersect_ray(request)


func _surfaces() -> Array:
	var obstacles := []
	for mesh:MeshInstance3D in bench.find_children("*","MeshInstance3D",true,false):
		if not mesh.is_visible_in_tree():
			continue
		var tr := mesh.global_transform
		var local := mesh.mesh.get_aabb()
		var broad := tr*local
		if broad.position.x>0 or broad.end.x< -3.19 or broad.end.z< -5.51 or broad.position.z>4.83:
			continue
		obstacles.append([broad,local,tr.affine_inverse(),tr.origin,bench.pivots.find(mesh.get_parent())])
	return obstacles


func _visible(index:int,from:Vector3,to:Vector3,geometry:Array) -> bool:
	var shadow := false
	for item in geometry:
		var broad:AABB=item[0]
		if broad.intersects_segment(from,to)==null:
			continue
		var tr:Transform3D=item[2]
		var local:AABB=item[1]
		if local.intersects_segment(tr*from,tr*to)!=null:
			check(item[4]>=0,"prop shadows cell %d at %s" % [index,item[3]])
			shadow=true
	visual+=1
	return not shadow


func _look(p:Vector3,at:Vector3) -> void:
	player.place(p,0.)
	var delta := at-player.camera.global_position
	player.rotation.y=atan2(-delta.x,-delta.z)
	player.camera.rotation.x=asin(delta.normalized().y)
	player.scan()


func _probes(level:Dictionary) -> void:
	check(level.spawn==Bench.SPAWN and level.patrol==[] and level.yaw==0.,"no campaign cast")
	check(level.stations.keys()==Bench.ACTIONS and level.probes.keys()==Bench.ACTIONS and level.targets.keys()==Bench.ACTIONS,"all station names")
	for id in Bench.ACTIONS:
		var marker:Area3D=level.stations[id]
		check(marker.get_meta("id")==id and marker.get_meta("label",null)!=null and marker.collision_layer==2,"live physical owner")
		for dx in [-.16,0.,.16]:
			for dz in [-.21,0.,.21]:
				var position:Vector3=level.probes[id]+Vector3(dx,0.,dz)
				for low in [false,true]:
					player.place(position,0.)
					player.camera.position.y=Player.LOW_EYE if low else Player.EYE
					var delta:Vector3=level.targets[id]-player.camera.global_position
					player.rotation.y=atan2(-delta.x,-delta.z)
					player.camera.rotation.x=asin(delta.normalized().y)
					player.scan()
					check(player.target_id==id and player.target_label==marker.get_meta("label"),"real eye "+id+" "+str(position))
					check(delta.length()<Player.REACH,"reach")
					stations+=1
				check(not _rays(position+Vector3.UP*.2,position-Vector3.UP*.3,1).is_empty(),"walkable floor")
				ground+=1
		var spot:Vector3=level.probes[id]
		var back:=(spot-Vector3(level.targets[id])).normalized()
		back.y=0.
		back=back.normalized()
		var distant:=spot+back*(2.7 if id!="light_handle" else 3.6)
		_look(distant,level.targets[id])
		check(player.target_id!=id,"out of reach "+id)
		var near:Vector3=Vector3(1.05,.035,spot.z) if id!="light_handle" else Vector3(spot.x,.035,-5.135)
		_look(near,level.targets[id])
		check(player.target_id==id,"cannot move inside sensor "+id)
	# Through the lamp table itself, reaching from the wrong side must fail.
	for point in [Vector3(-1.61,.035,2.38),Vector3(-.24,.035,5.85)]:
		_look(point,level.targets.light_plate_0)
		check(player.target_id!="light_plate_0","no touch through opaque baffle")


func _sight() -> void:
	player.place(Bench.VIEW,deg_to_rad(48.))
	player.camera.position.y=Player.EYE
	for fov in [65.,76.,100.]:
		player.camera.fov=fov
		for slot in 25:
			var p := bench.cell(slot)
			var hit := _rays(player.camera.global_position,p,1)
			check(hit.is_empty() or absf(hit.position.z-Bench.WALL.z)<.19,"board visible")
			var pixel := player.camera.unproject_position(p)
			check(pixel.y>94. and pixel.y<595. and pixel.x>150 and pixel.x<1100,"board centre "+str(pixel))
			sight+=1


# Real native viewport HUD bounds at 800 x 450, 125% text. The caption
# bands are not persistent; the task, compass and action have priority.
const TOPS := [Rect2(18,26,263,64),Rect2(291,16,218,59),Rect2(594,24,186,25)]
const PROMPT := Rect2(333,256,134,37)
var entry_views:=0
var entry_front:=INF
var entry_grid:=INF
var entry_ink:=INF
var entry_corners:=0
var views := 0
var read_width := 0.
var stamp_width := 0.
var chart_clear := 0.
var fits := 0
var wheel_min := INF
var min_gap := INF


func _margins() -> void:
	# Test all live readings, not only the first idle engraving. The new
	# sign has two fields separated by a thin, raised line at z +.54 m.
	for n in 3:
		var face:Label3D=bench.dials[n]
		var span:=face.get_aabb()
		var z:float=face.position.z-float(Bench.GLASS_Z[n])
		check(z-span.end.x>-.95 and z-span.position.x<.53 and span.size.y<.224,"live dial board fit")
		read_width=maxf(read_width,span.size.x)
		fits+=1
	var title:=bench.threshold.get_aabb().size
	check(title.x<.716 and title.y<.185,"above handle "+str(title))
	check(bench.threshold.text in ["未接通","去岸门","去衣柜"],"single handle state label")
	stamp_width=maxf(stamp_width,title.x)
	fits+=1


func _project(label:Label3D) -> Rect2:
	var factor:=Vector2(800.,450.)/player.camera.get_viewport().get_visible_rect().size
	var volume:=label.get_aabb()
	var area:=Rect2(player.camera.unproject_position(label.to_global(volume.position))*factor,Vector2.ZERO)
	for n in 8:
		var p:=label.to_global(volume.get_endpoint(n))
		area=area.expand(player.camera.unproject_position(p)*factor)
	return area


func _view(p:Vector3,yaw:float,pitch:float,angle:float,eye:float) -> void:
	player.place(p,yaw,pitch)
	player.camera.position.y=eye
	player.camera.fov=angle
	player.scan()


func _clear_area(box:Rect2,tag:String) -> void:
	check(box.has_area() and Rect2(0,0,800,450).encloses(box),tag+" frame "+str(box))
	for obstacle:Rect2 in TOPS+[PROMPT]:
		check(not obstacle.grow(3.).intersects(box),tag+" clipped by "+str(obstacle)+" at "+str(box))


func _gate_mark() -> void:
	# The last crank has a raised enamel sign, not a solid collider. A physics
	# ray alone cannot prove either glyph is visible from the brass shoes.
	var inlet:Label3D
	var backing:MeshInstance3D
	var face:MeshInstance3D
	for word:Label3D in bench.find_children("*","Label3D",true,false):
		if word.text.replace("\n","")=="入口":
			inlet=word
	for part:MeshInstance3D in bench.find_children("*","MeshInstance3D",true,false):
		var bounds:=part.global_transform*part.mesh.get_aabb()
		if bounds.has_point(Bench.WALL-Vector3(1.664,0.,-.078)) and bounds.size.x<.40:
			backing=part
		if bounds.has_point(Vector3(.85,1.8,Bench.GLASS_Z[2])) and bounds.size.z>1.9:
			face=part
	check(inlet!=null and face!=null and backing!=null,"inlet sign and foreground casing")
	if inlet==null or face==null or backing==null:
		return
	var factor:=Vector2(800.,450.)/player.camera.get_viewport().get_visible_rect().size
	for foot:Vector3 in [Bench.VIEW,Vector3(3.35,.0,-1.39)]:
		for low in [false,true]:
			var height:=Player.LOW_EYE if low else Player.EYE
			var aim:=Bench.WALL-foot-Vector3.UP*height
			for fov in [76.,62.,100.]:
				_view(Vector3(foot.x,0.,foot.z),atan2(-aim.x,-aim.z),atan2(aim.y,Vector2(aim.x,aim.z).length()),fov,height)
				var words:=_project(inlet)
				var panel:=Rect2()
				for k in 8:
					var point:=face.to_global(face.mesh.get_aabb().get_endpoint(k))
					var xy:=player.camera.unproject_position(point)*factor
					panel=Rect2(xy,Vector2.ZERO) if k==0 else panel.expand(xy)
				var nearest:=INF
				for tile in bench.pixels:
					for k in 8:
						var p:=tile.to_global(tile.mesh.get_aabb().get_endpoint(k))
						var xy:=player.camera.unproject_position(p)*factor
						var obstruction=backing.mesh.get_aabb().intersects_segment(backing.to_local(player.camera.global_position),backing.to_local(p))
						check(obstruction==null,"rim does not shade any aperture")
						entry_corners+=1
						nearest=minf(nearest,xy.x)
				var front_gap:=words.position.x-panel.end.x
				var grid_gap:=nearest-words.end.x
				entry_front=minf(entry_front,front_gap)
				entry_grid=minf(entry_grid,grid_gap)
				entry_ink=minf(entry_ink,words.size.x)
				check(not panel.intersects(words) and front_gap>.90,"foreground clips entry "+str(front_gap))
				check(grid_gap>.65,"entry touches a lit cell "+str(grid_gap))
				check(Rect2(0,90,800,210).encloses(words),"outside readable strip")
				if foot==Bench.VIEW and fov==76. and not low:
					print("LIGHTROOM_INLET ",words," wheel_right=",panel.end.x," grid_left=",nearest)
				entry_views+=1


func _framing(level:Dictionary) -> void:
	var names:=[]
	var lower:Label3D
	var upper:Label3D
	for label:Label3D in bench.find_children("*","Label3D",true,false):
		if label.text in Film.NAMES:
			names.append(label)
		if label.text=="岸\n门":
			upper=label
		if label.text=="衣\n柜" and label.global_position.y<1.:
			lower=label
	check(names.size()==3 and lower!=null and upper!=null,"find faceplates and low outlet")
	if names.size()!=3 or lower==null or upper==null:
		return
	for n in 3:
		var title:Label3D=names[n]
		var extent:=title.get_aabb()
		var z:float=title.position.z-float(Bench.GLASS_Z[n])
		check(z-extent.end.x>.55 and z-extent.position.x<.955 and extent.size.y<.226,"title inside enamel")
	for edge:Label3D in [lower,upper]:
		var size:=edge.get_aabb().size
		check(size.x<.334 and size.y<.709,"outlet vertical bounds "+str(size))
	for fov in [76.,62.,100.]:
		for low in [false,true]:
			var height:=Player.LOW_EYE if low else 1.620148
			var wheel_pitch:=atan2(1.48-height,1.346) if low else -.12928958
			for n in 3:
				var id:String=Bench.ACTIONS[n]
				var eye:Vector3=level.probes[id]
				eye.y=0.
				_view(eye,PI*.5,wheel_pitch,fov,height)
				check(player.target_id==id,"framing still on nearest dial")
				var screen:=_project(bench.dials[n])
				var name_box:=_project(names[n])
				var tag:="dial %d fov%d low%d "%[n,int(fov),int(low)]
				_clear_area(screen,tag)
				_clear_area(name_box,tag+"name ")
				check(not screen.grow(2.).intersects(name_box),"name separation "+str(name_box))
				wheel_min=minf(wheel_min,screen.size.y*.8)
				views+=1
				if n==0 and not low:
					print("LIGHTROOM_PLATE ",fov," ",screen," ",name_box)
			var gate:Vector3=level.probes.light_handle
			gate.y=0.
			var gate_pitch:=atan2(Bench.GATE.y-height,1.37) if low else -.1698796
			_view(gate,0.,gate_pitch,fov,Player.LOW_EYE if low else 1.620469)
			var sign:=_project(bench.threshold)
			var edge:=_project(lower)
			check(player.target_id=="light_handle","framing still on handle")
			_clear_area(sign,"threshold "+str(fov))
			check(not edge.intersects(sign) and not PROMPT.grow(3.).intersects(edge),"lower exit "+str(edge))
			min_gap=minf(min_gap,PROMPT.position.y-sign.end.y)
			if not low:
				print("LIGHTROOM_HANDLE ",fov," ",sign," ",edge)
			views+=1
	# At the brass shoe marks the outlets must be readable beside the
	# drawing and must never occupy a pin or footprint centre.
	var direction:=Bench.WALL-Bench.VIEW-Vector3.UP*Player.EYE
	_view(Bench.VIEW,atan2(-direction.x,-direction.z),atan2(direction.y,Vector2(direction.x,direction.z).length()),76.,Player.EYE-Bench.VIEW.y)
	var factor:=Vector2(800.,450.)/player.camera.get_viewport().get_visible_rect().size
	var top:=_project(upper)
	var bottom:=_project(lower)
	var stamp:=_project(bench.threshold)
	check(not top.intersects(stamp) and not bottom.intersects(stamp) and not top.intersects(bottom),"distinct door and outlet labels from marked shoes")
	chart_clear=INF
	for spot in 25:
		var pixel:=player.camera.unproject_position(bench.cell(spot))*factor
		var clear:=minf(top.position.x,bottom.position.x)-pixel.x
		chart_clear=minf(chart_clear,clear)
		check(clear>2.,"no foot or pin obscured at marked eye")
	print("LIGHTROOM_CHART upper=",top," lower=",bottom," destination=",stamp)
	check(wheel_min>=12 and min_gap>=15,"physical-size and action clearance floor")


func _run() -> void:
	root.size=Vector2i(1280,720)
	world=World.new()
	root.add_child(world)
	bench=Bench.new()
	world.add_child(bench)
	var level := bench.build(world,film)
	player=Player.new()
	world.add_child(player)
	player.set_physics_process(false)
	await physics_frame
	await physics_frame
	_probes(level)
	_sight()
	player.place(Bench.SPAWN,0.)
	for index in 64:
		for plate in 3:
			var target := (index>>(plate*2))%4
			for turn in (target-film.turns[plate]+4)%4:
				film.rotate_plate(plate)
		bench.sync(film,{})
		await physics_frame
		await physics_frame
		_margins()
		var geometry := _surfaces()
		var model := film.projection()
		for slot in 25:
			var eye := Bench.LAMP
			var spot := bench.cell(slot)
			var open:bool=bool(model.light&(1<<slot))
			for n in 3:
				var hit := _rays(eye,spot,4<<n)
				var allowed := bool(film.sheet(n)&(1<<slot))
				check(hit.is_empty()==allowed,"individual shadow %s %s %s" % [index,slot,n])
				if not allowed and not hit.is_empty():
					check(hit.collider.get_parent()==bench.pivots[n],"physical owner")
				optics+=1
			check(_rays(eye,spot,28).is_empty()==open,"combined optical ray")
			optics+=1
			check(_visible(slot,eye,spot.lerp(eye,.014),geometry)==open,"actual geometry "+str(slot))
			check(bench.soles[slot].visible==open and bench.pixels[slot].material_override==bench._material(Bench.KEYCAP if open else Bench.OFF,true),"painted footprint")
		for edge in bench.pairs:
			check(edge[2].visible==(bench.soles[edge[0]].visible and bench.soles[edge[1]].visible),"bridge stroke")
		for n in 3:
			var reading: String=Film.marks(Film.pins(film.sheet(n)))
			check(bench.dials[n].text==reading and film.reading(n).contains(reading),"dial and note")
			var size:Vector3=bench.dials[n].get_aabb().size
			check(size.x<1.85 and size.y<.37,"dial width")
		check(bench.brass.size()==6 and bench.soles.size()==25,"board hardware")
		var state: Dictionary = film.projection()
		for k in 2:
			check(bench.jambs[k].visible==(state.path==Film.SIDES[k+1]) and bench.smudges[k].visible==bench.jambs[k].visible,"threshold and shoe course")
		for strong in [true,false]:
			for still in [true,false]:
				bench.sync(film,{"high_contrast":strong,"reduced_motion":still})
				check(film.projection()==state,"presentation cannot change puzzle")
				check(bench.dials[1].modulate.is_equal_approx(Color.WHITE if strong else Color(Bench.KEYCAP)),"contrast selected")
				check(absf(bench.arms[0].rotation.z)<.2 if still else true,"reduced motion")
				settings+=1
		if film.try_door():
			bench.sync(film,{})
			check(bench.doors[0].visible and bench.doors[1].visible,"preview does not open")
			check(film.cancel(),"can undo")
			var duplicate := Film.new()
			duplicate.turns=film.turns.duplicate()
			check(duplicate.try_door() and duplicate.confirm(),"commit")
			bench.sync(duplicate,{})
			check(bench.doors[0].visible==(state.path!="shore") and bench.doors[1].visible==(state.path!="coat"),"chosen door")
			bench.sync(film,{})
			check(bench.doors[0].visible and bench.doors[1].visible,"original room retained")
	await physics_frame
	_framing(level)
	_gate_mark()
	check(visual==1600 and optics==6400,"all optical states")
	print("STILLWATER_LIGHTROOM_ROOM ",JSON.stringify({"checks":checks,"issues":issues,"optics":optics,"visual_bounds":visual,"placement":stations,"ground":ground,"access":settings,"sight":sight,"views":views,"wheel_min":wheel_min,"action_gap":min_gap,"dial_width":read_width,"stamp_width":stamp_width,"chart_clear":chart_clear,"live_fits":fits,"inlet_views":entry_views,"foreground_gap":entry_front,"grid_gap":entry_grid,"inlet_width":entry_ink,"free_corners":entry_corners}))
	quit(int(issues>0))
