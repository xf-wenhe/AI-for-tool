extends SceneTree
## Source-only. Place inspection eyes on production walk nodes and test both
## faces of the return route, not a human legibility claim. No profile or game
## boot. The dummy renderer has no pixels; use the actual collision world,
## pre-upload mesh transforms, type metrics and a conservative projection.
const Player := preload("res://scripts/player.gd")
const UP := Vector3.UP
const SOUTH := Vector3.BACK
const SHUT := "维护桥  东闸关闭时左绕北廊"
const LANDING := "天台   ／   出门左转"
const MODES := [62.,76.,100.]
var checks := 0
var issues := 0
var plates := 0
var casts := 0
var views := 0
const LOW_SCALE := .80
var solid_candidates := 0
var nearby_boxes := 0
var control_hits := 0
var naturally_framed := 0
var hud_cases := 0
var regressions := 0
var extreme_corners := 0

class AuditMap:
	extends "res://scripts/world.gd"
	var bounds := []
	func _batch(parent: Node3D = null) -> void:
		var host := self if parent == null else parent
		for group: String in _parts:
			var box: AABB = _primitive(group.split(":")[0]).get_aabb()
			for transform_: Transform3D in _parts[group]:
				bounds.append([host,transform_,box,group])
		super(parent)

func _check(ok: bool, message: String) -> void:
	checks += 1
	if not ok:
		if issues < 12:
			printerr("PLATE ISSUE ",message)
		issues += 1

func _initialize() -> void:
	call_deferred("_test")

func _hit(world: AuditMap, start: Vector3, finish: Vector3) -> Dictionary:
	return world.get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(start,finish))

func _project(eye: Vector3, forward: Vector3, point: Vector3, fov: float) -> Vector2:
	var basis := Basis.looking_at(forward,UP)
	var local := basis.transposed() * (point-eye)
	if local.z >= 0.:
		return Vector2.INF
	var factor := -225.0/(local.z*tan(deg_to_rad(fov)*0.5))
	return Vector2(400,225)+Vector2(local.x,-local.y)*factor

func _nearby_geometry(world: AuditMap, box: AABB) -> Array:
	var result := []
	for item: Array in world.bounds:
		var host: Node3D = item[0]
		if not host.is_visible_in_tree():
			continue
		var tr: Transform3D = host.global_transform * item[1]
		var broad: AABB = tr*item[2]
		if broad.intersects(box):
			result.append([broad,tr.affine_inverse(),item[2],item[3],tr.origin])
	# Include physical shutters and free-standing meshes (not just batches).
	for node: MeshInstance3D in world.find_children("*","MeshInstance3D",true,false):
		if node.mesh == null or not node.is_visible_in_tree():
			continue
		var mesh_box := node.mesh.get_aabb()
		var tr: Transform3D = node.global_transform
		var broad: AABB = tr*mesh_box
		if broad.intersects(box):
			result.append([broad,tr.affine_inverse(),mesh_box,node.name,tr.origin])
	return result

func _unblocked(world: AuditMap, geometry: Array, start: Vector3, finish: Vector3, name_: String) -> void:
	casts += 1
	_check(_hit(world,start,finish).is_empty(),name_+" collision")
	for item: Array in geometry:
		var outer: AABB = item[0]
		if outer.intersects_segment(start,finish)==null:
			continue
		var local: Transform3D = item[1]
		var box: AABB = item[2]
		solid_candidates += 1
		if box.intersects_segment(local*start,local*finish)!=null:
			_check(false,"%s visual %s at %s" % [name_,item[3],item[4]])
			break

# The camera frustum alone is not a reading surface. Instrument.gd reserves
# title, compass, distance, controls and centre crosshair at 1440 x 810.
# Use the text bounds plus the outline, even with the translucent HUD.
func _hud_bounds(eye: Vector3, forward: Vector3, fov: float, p: Vector3, right: Vector3,
		half_x: float, half_y: float) -> Rect2:
	var area := Rect2(_project(eye,forward,p,fov),Vector2.ZERO)
	for x: float in [-1.,1.]:
		for y: float in [-1.,1.]:
			area = area.expand(_project(eye,forward,p+right*x*half_x+UP*y*half_y,fov))
	return area


func _obstructed(area: Rect2) -> String:
	var scaled := Rect2(area.position*1.8,area.size*1.8)
	var zones := {
		"goal": Rect2(44,39,480,89), "bearing": Rect2(564,24,312,65),
		"metres": Rect2(656,83,128,29), "controls": Rect2(1068,36,325,29),
		"reticle": Rect2(709,394,22,22)
	}
	for key in zones:
		if scaled.intersects(zones[key]):
			return key
	return ""


func _plate(world: AuditMap, words: String, expected: Vector3, normal: Vector3,
		feet: Vector3, span: float, tilt: float) -> void:
	var signpost: Label3D
	for node: Label3D in world.find_children("*","Label3D",true,false):
		if node.text == words and expected.distance_to(node.global_position) < 0.004:
			signpost = node
			break
	_check(signpost != null,words+" missing at "+str(expected))
	if signpost == null:
		return
	var p := signpost.global_position
	var right := signpost.global_basis.x
	var front := signpost.global_basis.z
	var cap := signpost.font_size*signpost.pixel_size
	# Font shaping yields a wider/taller rectangle than the ink. Grow the
	# actual Label3D AABB by another outline stroke on every side.
	var box := signpost.get_aabb().grow(signpost.outline_size*signpost.pixel_size)
	var glyph_x := maxf(absf(box.position.x),absf(box.end.x))
	var glyph_y := maxf(absf(box.position.y),absf(box.end.y))
	_check(glyph_x>cap and glyph_y>cap*.5,words+" invalid shaped bounds")
	var width := signpost.font.get_string_size(words,HORIZONTAL_ALIGNMENT_LEFT,-1,signpost.font_size).x * signpost.pixel_size
	_check(front.dot(normal)>0.999 and not signpost.double_sided,words+" facing")
	_check(signpost.is_visible_in_tree() and not signpost.shaded and signpost.outline_size>=4,words+" lamp-independent text")
	_check(width>0.5 and width+cap*0.42<span,words+" type width "+str(width))
	_check(p.y-feet.y-cap*0.86>Player.HEIGHT+0.75,words+" clearance")
	_check(front.dot(feet-p)>1.0 and p.distance_to(feet)<signpost.visibility_range_end,words+" approach")
	var floor_hit := _hit(world,feet+UP*0.31,feet-UP*0.31)
	_check(not floor_hit.is_empty() and absf(float(floor_hit.position.y)-feet.y)<0.07,words+" floor")
	var lamps := 0
	for source: OmniLight3D in world._fixtures:
		if source.is_visible_in_tree() and source.light_energy>0 and source.omni_range>p.distance_to(source.global_position) and source.distance_fade_begin>feet.distance_to(source.global_position):
			lamps += 1
	_check(lamps>0,words+" no local light envelope")
	var geometry := _nearby_geometry(world,AABB(feet,Vector3.ZERO).expand(p).grow(span*0.55))
	# Positive control: a ray 61 mm behind the letters must hit its own
	# backing. This also catches missing batches and floating route labels.
	nearby_boxes += geometry.size()
	var negative := p-front*.061
	var backed := false
	var margin := Vector2.ZERO
	var board := Vector2.ZERO
	for item: Array in geometry:
		var frame: Transform3D = item[1]
		var local_bounds: AABB = item[2]
		if local_bounds.intersects_segment(frame*p,frame*negative)!=null:
			var broad: AABB = item[0]
			board = Vector2(broad.size.dot(right.abs()),broad.size.y)
			# The amber rail occupies the first 0.195 em of the panel.
			margin = board*.5-Vector2(glyph_x+.195*cap,glyph_y)
			_check(absf(board.x-span)<.005 and margin.x>.01 and margin.y>.01,words+" ink clips "+str(margin))
			control_hits += 1
			backed = true
			break
	_check(backed,words+" backing absent")
	# First look: horizontal camera with the aisle, no automatic up-tilt.
	var natural := Rect2(8,5,784,440)
	var real_eye := feet+UP*Player.EYE
	var band := _hud_bounds(real_eye,-front,76.,p,right,glyph_x,glyph_y)
	var cover := _obstructed(band)
	_check(cover.is_empty(),words+" overlaps "+cover)
	hud_cases += 1
	if words=="下楼走南坡" or world.chapter==3:
		# The same eyes must still reproduce all four cdc6d overlaps before
		# the new placement can pass. No accidental "fix" via fewer pixels.
		var side := signf(feet.x)
		var old := Vector3(side*16.8,8.16,-6.871) if world.chapter==2 else Vector3(side*26.061,10.35,2)
		var old_band := _hud_bounds(real_eye,-front,76.,old,right,glyph_x,glyph_y)
		var old_zone := _obstructed(old_band)
		_check(not old_zone.is_empty() and cap>=.3999,"missing original overlap or smaller type")
		regressions += 1
		_check(band.position.y>80. and band.end.y<200.,"natural band "+str(band))
		print("ROUTE_HUD ",words," before=",old_band," ",old_zone," after=",band)
	if world.chapter!=4:
		var extreme := _hud_bounds(feet+UP*Player.LOW_EYE,-front,100.,p,right,glyph_x,glyph_y)
		_check(_obstructed(extreme).is_empty(),words+" level crouched 100")
		hud_cases += 1
		# At the original return viewpoints test the narrowest natural
		# standing view too. On approach, the other face is read at a tilt.
		if words=="下楼走南坡" or world.chapter==3:
			var narrow := _hud_bounds(real_eye,-front,62.,p,right,glyph_x,glyph_y)
			_check(_obstructed(narrow).is_empty(),words+" 62 level "+str(narrow))
			hud_cases += 1
	var complete := true
	for x: float in [-.5,.5]:
		for y: float in [-.55,.55]:
			var pixel := _project(real_eye,-front,p+right*signf(x)*glyph_x+UP*signf(y)*glyph_y,76.)
			if not natural.has_point(pixel):
				complete = false
	if complete:
		naturally_framed += 1
	_check(complete,words+" first horizontal stand-up view cropped")
	var small := INF
	var slope := 0.
	var low_wide := INF
	var board_clip := INF
	for height: float in [Player.EYE,Player.LOW_EYE]:
		var eye := feet+UP*height
		var forward := (p-eye).slide(UP).normalized()
		forward = (forward+UP*tan(deg_to_rad(tilt))).normalized()
		slope = maxf(slope,rad_to_deg(asin((p-eye).normalized().y)))
		for fov: float in MODES:
			views += 1
			if world.chapter!=4 or fov>=76.:
				var aimed := _hud_bounds(eye,forward,fov,p,right,glyph_x,glyph_y)
				_check(_obstructed(aimed).is_empty(),words+" tilted "+str(fov)+" "+str(aimed)+" "+_obstructed(aimed))
				hud_cases += 1
			for side: float in [-1.,1.]:
				var centre := p+right*glyph_x*side
				var a := _project(eye,forward,centre+UP*glyph_y,fov)
				var b := _project(eye,forward,centre-UP*glyph_y,fov)
				var safe := Rect2(15,12,770,426)
				_check(safe.has_point(a) and safe.has_point(b),"%s eye %.2f fov %.0f outside [%s,%s]" % [words,height,fov,a,b])
				var bottom := _project(eye,forward,centre-UP*cap*.5,fov)
				var top := _project(eye,forward,centre+UP*cap*.5,fov)
				small = minf(small,bottom.y-top.y)
				if fov==100. and height==Player.LOW_EYE:
					low_wide = minf(low_wide,(bottom.y-top.y)*LOW_SCALE)
					for edge: float in [-1.,1.]:
						var corner := p-front*.011+right*(side*board.x*.5)+UP*(edge*board.y*.5)
						var q := _project(eye,forward,corner,fov)*LOW_SCALE
						var clearance := minf(minf(q.x,640.-q.x),minf(q.y,360.-q.y))
						board_clip = minf(board_clip,clearance)
						_check(clearance>1.,words+" board edge outside "+str(q))
						extreme_corners += 1
		# Trace 51 samples per eye across the actual label, not just its origin.
		for column in range(17):
			for row: float in [-1.,0.,1.]:
				var to := p+right*(glyph_x*(column/8.-1.))+UP*glyph_y*row+front*.001
				_unblocked(world,geometry,eye,to,words)
	_check(small*LOW_SCALE>=12.0,words+" insufficient projected em "+str(small))
	plates += 1
	print("ROUTE_PLATE ",JSON.stringify({"plate":words,"feet":str(feet),"label":str(p),"pitch":tilt,"max_centre":snappedf(slope,.1),"lamps":lamps,"margin_mm":str((margin*1000.).round()),"board_clip_360":snappedf(board_clip,.1),"crouch100_360":snappedf(low_wide,.01),"low_em_360":snappedf(small*LOW_SCALE,.01),"min_em_450":snappedf(small,.1),"text_m":snappedf(width,.01),"width":span}))

func _test() -> void:
	root.scaling_3d_scale = LOW_SCALE
	root.msaa_3d = Viewport.MSAA_DISABLED
	_check(is_equal_approx(root.scaling_3d_scale,LOW_SCALE) and root.msaa_3d==Viewport.MSAA_DISABLED,"internal 80 percent scale")
	for chapter in [2,3,4]:
		var world := AuditMap.new()
		root.add_child(world)
		world.build(chapter,{})
		world.configure({"performance":true,"reduced_motion":true})
		world.sync_state({"completed":[]})
		await physics_frame
		await physics_frame
		_check(world._economy and not world._motion and not world._moon.shadow_enabled,"low preset")
		if chapter==2:
			for side: float in [-1.,1.]:
				_plate(world,"下楼走南坡",Vector3(side*15,7.94,-5.521),Vector3.FORWARD,Vector3(side*15,5,-9.43),4.8,10.)
				_plate(world,"乙   潮尺" if side<0 else "丙   报号",Vector3(side*15,7.94,-5.399),SOUTH,Vector3(side*15,5,-2),4.8,14.)
				_plate(world,"南坡   ／   借阅台",Vector3(side*24,8.16,2.939),Vector3.FORWARD,Vector3(side*24,5,-2),4.8,6.)
				var point := Vector3(side*24,5,6)
				var next := world.waypoint_for(point,"archive_deck")
				_check(next.y<point.y-3. and next.z>point.z+14.,"return slope is south")
		elif chapter==3:
			var left := Vector3(-30,6.6,2)
			var right := Vector3(30,6.6,2)
			_plate(world,SHUT,Vector3(-26.121,9.52,2),Vector3.LEFT,left,5.46,11.)
			_plate(world,"维护桥   ／   东闸联锁",Vector3(26.121,9.52,2),Vector3.RIGHT,right,5.46,11.)
			var shutter := _hit(world,left+UP,right+UP)
			_check(not shutter.is_empty() and shutter.collider == world.gates.pump_link and shutter.position.x>25.6,"east shutter")
			var bypass := world.waypoint_for(left,"pump_link")
			_check(bypass.z<left.z-4 and absf(bypass.x-left.x)<4.,"turn left facing east")
			_check(_hit(world,left+UP,Vector3(-30,7.6,-17)).is_empty() and _hit(world,Vector3(-30,7.6,-17),Vector3(30,7.6,-17)).is_empty(),"north bypass")
			world.sync_state({"completed":["pump_link"]})
			await physics_frame
			_check(_hit(world,left+UP,right+UP).is_empty(),"bridge after unlock")
		else:
			_plate(world,LANDING,Vector3(-8.549,34.88,-13.5),Vector3.RIGHT,Vector3(-3.5,31,-13.5),5.68,9.)
			var point := Vector3(-13,31,-13.5)
			var corner := world.waypoint_for(point,"tower_exit")
			var ramp := world.waypoint_for(Vector3(-13,31,-10),"tower_exit")
			_check((corner-point).dot(SOUTH)>3. and absf(corner.x-point.x)<.02,"left after west door")
			_check(ramp.z>=10 and ramp.y>37.2,"rises to roof")
		world.queue_free()
		await process_frame
	_check(plates==9 and views==54 and casts==918 and control_hits==9 and naturally_framed==9 and extreme_corners==36 and regressions==4 and hud_cases==73,"coverage")
	print("ROUTE_PLATES ", "PASS" if not issues else "FAIL", " checks=",checks," issues=",issues," signs=",plates," views=",views," sightlines=",casts," blocked_candidates=",solid_candidates," obbs=",nearby_boxes," backing=",control_hits," horizontal_default=",naturally_framed," board_corners=",extreme_corners," hud_cases=",hud_cases," reproduced=",regressions)
	quit(1 if issues else 0)
