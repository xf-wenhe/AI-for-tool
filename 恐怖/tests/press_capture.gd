extends SceneTree
## Store screenshot observer only. Playthrough owns every input and progress write.
## No camera changes/slowdown, teleport, UI filtering, edits or desktop capture.
const MAIN := preload("res://Main.tscn")
const SIZE := Vector2i(1920, 1080)
const TICKS := [5, 75, 210, 410, 680, 1050]
const TARGETS := [
	["dock_key", "dock_power", "dock_radio"],
	["clinic_a", "clinic_help", "clinic_gate"],
	["archive_echo", "archive_c", "archive_deck"],
	["pump_link", "pump_cool", "pump_b"],
	["tower_lens", "tower_relay", "tower_signal"],
]
const NAMES := ["dock", "clinic", "archive", "pumps", "tower"]
var game
var folder := ""
var chapter := -1
var admitted_at := 0
var seen := {}
var _drawing := false
var _failed := false


func _initialize() -> void:
	call_deferred("_start")


func _start() -> void:
	var safe := OS.get_environment("STILLWATER_PRESS_ROOT")
	if safe.is_empty() or not safe.is_absolute_path() or safe != OS.get_environment("APPDATA") or safe != OS.get_environment("LOCALAPPDATA") or not OS.get_cmdline_user_args().has("--walk-campaign") or DisplayServer.get_name() == "headless":
		push_error("PRESS graphics capture requires a dedicated hidden walk and scratch AppData")
		quit(3)
		return
	RenderingServer.set_render_loop_enabled(false)
	folder = safe.path_join("frames")
	if DirAccess.dir_exists_absolute(folder) or DirAccess.make_dir_recursive_absolute(folder) != OK:
		push_error("PRESS output must be a new frame directory")
		quit(3)
		return
	game = MAIN.instantiate()
	root.add_child(game)
	if not game.isolated:
		push_error("PRESS walk never started in the isolated profile")
		quit(3)
		return
	process_frame.connect(_observe)


func _observe() -> void:
	if _drawing or _failed or not is_instance_valid(game):
		return
	if game.mode == game.LOADING:
		# The real loading cover counts submissions before releasing the player.
		RenderingServer.force_draw(false)
		return
	if game.mode != game.PLAY or not is_instance_valid(game.player):
		return
	if chapter != game.chapter:
		chapter = game.chapter
		admitted_at = Engine.get_physics_frames()
		seen.clear()
	var tick := Engine.get_physics_frames() - admitted_at
	var name := ""
	if TICKS.has(tick):
		name = "walk-%04d" % tick
	var aimed: String = game.player.target_id
	if TARGETS[chapter].has(aimed) and tick >= 3 and not seen.has(aimed):
		name = aimed.replace("_", "-")
	if name.is_empty() or seen.has(name):
		return
	seen[name] = true
	seen[aimed] = true
	_drawing = true
	RenderingServer.force_draw(false)
	RenderingServer.force_sync()
	var image := root.get_texture().get_image()
	if not image or image.is_empty() or image.get_size() != SIZE:
		push_error("PRESS expected a native 1920x1080 game image")
		_failed = true
		quit(4)
		return
	var file := "%02d-%s-%s.png" % [chapter + 1, NAMES[chapter], name]
	if image.save_png(folder.path_join(file)) != OK:
		push_error("PRESS could not write the render target image")
		_failed = true
		quit(4)
		return
	var p: Vector3 = game.player.global_position
	print("STILLWATER_PRESS ", JSON.stringify({"file":file,"tick":tick,"target":aimed,"position":[p.x,p.y,p.z],"chapter":chapter,"renderer":RenderingServer.get_video_adapter_name()}))
	_drawing = false
