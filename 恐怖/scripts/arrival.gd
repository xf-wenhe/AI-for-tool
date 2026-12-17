extends Control
## Drawn cover, not a progress gauge. The game polls next_step; it never waits
## indefinitely on an OS window that has stopped presenting. The cover is
## opaque, while the actual world behind it enters the normal renderer.
enum Step { WAIT, BUILD, ADMIT }
const WARM_DRAWS := 6
const NO_DRAW_MS := 1800
const INK := Color("#06151c")
const PAPER := Color("#f4f1e1")
const SKY := Color("#99c3c4")
const AMBER := Color("#ffba77")
const STEEL := Color("#34565f")
var chapter: int
var saved: Dictionary
var practice: bool
var ferry: bool
var advanced: bool
var darkroom := ""
var pause_on_arrival := false
var warming := false
var submitted := 0
var title: String
var font: Font
var _last_draw := 0


func prepare(index: int, snapshot: Dictionary, drill: bool, boat: bool, gateway: bool, choice := "") -> void:
	chapter = index
	saved = snapshot
	practice = drill
	ferry = boat
	advanced = gateway
	darkroom = choice
	title = "第 %02d 章" % (index + 1)
	if drill:
		title = "岸检站演练"
	elif boat:
		title = "背潮渡船"
	elif darkroom.begins_with("ghost_"):
		title = "空站群"
	elif darkroom == "blindwell_start":
		title = "盲井回路"
	elif darkroom == "lightroom_start":
		title = "留灯房"
	elif not darkroom.is_empty():
		title = "退影室"
	elif saved.has("pose"):
		title += "     /     恢复记录点"


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	z_index = 60
	mouse_filter = Control.MOUSE_FILTER_STOP
	_last_draw = Time.get_ticks_msec()
	RenderingServer.frame_post_draw.connect(_submitted)


func _minimized() -> bool:
	return get_window().mode == Window.MODE_MINIMIZED


func _submitted() -> void:
	if is_visible_in_tree() and not _minimized():
		submitted += 1
		_last_draw = Time.get_ticks_msec()


func next_step() -> Step:
	# Six submissions cover first-view variants observed through frame five.
	# Never advance the player to simulate these frames. When no surface is
	# presenting, fail safely to the pause screen without capturing the mouse.
	if _minimized() or Time.get_ticks_msec() - _last_draw >= NO_DRAW_MS:
		pause_on_arrival = true
		return Step.ADMIT if warming else Step.BUILD
	if not warming and submitted >= 1:
		return Step.BUILD
	if warming and submitted >= WARM_DRAWS:
		return Step.ADMIT
	return Step.WAIT


func begin_warmup() -> void:
	warming = true
	submitted = 0
	_last_draw = Time.get_ticks_msec()
	queue_redraw()


func _line(at: Vector2, value: String, pixels: int, tint: Color) -> void:
	draw_string(font, at, value, HORIZONTAL_ALIGNMENT_LEFT, -1, pixels, tint)


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO,size),INK)
	var fit := minf(1., minf(size.x / 1000., size.y / 560.))
	draw_set_transform(size * .5,0.,Vector2.ONE*fit)
	# A sounding tape carried over from the title screen frequency. The
	# orange mark identifies the station, not an estimated completion time.
	draw_line(Vector2(-375,-121),Vector2(375,-121),STEEL,1.)
	draw_line(Vector2(-375,120),Vector2(375,120),STEEL,1.)
	_line(Vector2(-375,-142),"STILLWATER    /    SIGNAL",17,SKY)
	_line(Vector2(218,-142),"87.4  MHz    /    07",17,AMBER)
	for n in 39:
		var x := -373. + n * 4.
		var h := 6. + (1. + sin(n * 3.9)) * 17. + 45. * pow(maxf(.0,1. - absf(n - 19.) * .13),2.)
		draw_line(Vector2(x,-h), Vector2(x,h),AMBER if n == 19 else STEEL,2.)
	draw_circle(Vector2(-297,-78),4.,AMBER,true,-1.,true)
	_line(Vector2(-158,-47),title,20,AMBER)
	_line(Vector2(-160,16),"正在接通信号",40,PAPER)
	_line(Vector2(-158,67),"首次进入时，画面可能会短暂停留。",19,SKY)
