extends SceneTree
## Actual isolated campaign observer. Draw only the game's own framebuffer at
## representative poses; never access the desktop, change input or move cameras.
const Main:=preload("res://Main.tscn")
var app
var output:=""
var seen:={}
var _drawing:=false


func _initialize() -> void:
	call_deferred("_start")


func _start() -> void:
	var scratch:=OS.get_environment("BLINDWELL_SHOTS")
	var args:=OS.get_cmdline_user_args()
	if not scratch.is_absolute_path() or scratch!=OS.get_environment("APPDATA") or scratch!=OS.get_environment("LOCALAPPDATA") or not args.has("--walk-campaign") or not args.has("--blindwell-after-clear") or DisplayServer.get_name()=="headless":
		quit(2)
		return
	output=scratch.path_join("frames")
	if DirAccess.dir_exists_absolute(output) or DirAccess.make_dir_recursive_absolute(output)!=OK:
		quit(3)
		return
	RenderingServer.set_render_loop_enabled(false)
	app=Main.instantiate()
	root.add_child(app)
	if not app.isolated:
		quit(4)
		return
	process_frame.connect(_observe)


func _observe() -> void:
	if _drawing or not is_instance_valid(app):
		return
	if app.mode==app.LOADING:
		RenderingServer.force_draw(false)
		return
	if app.mode==app.RECORDS:
		_capture("archive")
		return
	if not app.blindwell or not is_instance_valid(app.player):
		return
	if app.mode==app.END:
		_capture("ending-"+str(app.mission_status.ending))
		return
	if app.mode!=app.PLAY:
		return
	var p: Vector3=app.player.global_position
	var f: Vector3=-app.player.camera.global_basis.z
	var id: String=app.player.target_id
	if p.z>14.65 and f.z<-.93:
		_capture("south")
	elif p.y>5.3 and id=="bw_register":
		_capture("diagram")
	elif p.z < -11. and absf(p.x)<1.9 and f.z>.964:
		_capture("north")
	elif p.z < -18.8 and p.z > -20.5 and f.z<-.95:
		_capture("bell" if p.x<0 else "paper")
	elif absf(p.x)>8.2 and absf(p.z)<.8 and f.z<-.9:
		_capture("slope")
	elif id=="bw_west":
		_capture("valve")
	elif app.mission_status.pressure==2 and absf(p.x)<1.5 and f.z<-.9:
		_capture("overload")


func _capture(tag: String) -> void:
	if seen.has(tag):
		return
	seen[tag]=true
	_drawing=true
	RenderingServer.force_draw(false)
	RenderingServer.force_sync()
	var snap:=root.get_texture().get_image()
	if not snap or snap.is_empty() or snap.save_png(output.path_join(tag+".png"))!=OK:
		push_error("Blind Well capture failure: "+tag)
		quit(5)
		return
	print("BLINDWELL_SHOT ",tag," ",snap.get_size()," ",RenderingServer.get_video_adapter_name())
	_drawing=false
