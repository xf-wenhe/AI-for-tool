extends SceneTree
## Source harness for the optional packaged check. The app is real, but the
## normal diagnostics dispatcher is replaced until the separate hook lands.
class Fixture:
	extends "res://scripts/game.gd"

	func _run_diagnostic() -> void:
		pass


func _initialize() -> void:
	call_deferred("_run")


func _phase(label: String) -> void:
	print("WATCH_SOURCE ",label)


func _run() -> void:
	var flags := OS.get_cmdline_user_args()
	if not "--check-install" in flags or not "--check-watch" in flags or DisplayServer.get_name() != "headless" or AudioServer.get_driver_name() != "Dummy":
		quit(2)
		return
	var game := Fixture.new()
	root.add_child(game)
	await process_frame
	var check = load("res://scripts/watch_install_check.gd")
	if not check or not check.can_instantiate():
		quit(2)
		return
	var book: Node = check.new()
	game.add_child(book)
	var result: bool = await book.run(game,_phase)
	book.queue_free()
	await game._drain_audio()
	game.queue_free()
	var finish := Time.get_ticks_msec()+310
	while Time.get_ticks_msec()<finish:
		OS.delay_msec(5)
		await process_frame
	print("WATCH_SOURCE exit ",result)
	quit(0 if result else 1)
