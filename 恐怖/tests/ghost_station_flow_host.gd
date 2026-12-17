extends SceneTree
## Replaces the pre-integration host adapter; the mixed keyboard/mouse walk
## now uses the unmodified application. This is a geometry/rules probe only:
## no avatar movement, simulated archive unlock, menu or campaign state.
const Flow := preload("res://scripts/ghost_station_flow.gd")
const Site := preload("res://assets/world/ghost_station.gd")
const Kit := preload("res://scripts/world.gd")
const Missing := [1,3,0,2]
var checks := 0
var errors := 0
var samples := 0
var orders := 0


func _ok(value: bool, why: String) -> bool:
	checks += 1
	if not value:
		errors += 1
		printerr("GHOST_RULE_FAIL ",why)
	return value


func _orders(visit, pool: Dictionary, prefix: Array, right: int) -> void:
	if prefix.size()<4:
		for id in Site.SITES:
			if not prefix.has(id):
				_orders(visit,pool,prefix+[id],right)
		return
	orders+=1
	visit._readings.clear()
	for step in 4:
		_ok(visit._answer().is_empty(),"no early bearing "+str(prefix))
		_ok(not visit._target().is_empty() and not visit._readings.has(visit._target()),"only unmeasured markers")
		visit._readings[prefix[step]]=pool[prefix[step]].duplicate(true)
	_ok(visit._answer()==Site.BEARINGS[right],"answer must follow the physical readings")
	_ok(visit.status().target==Site.HUB_TARGET,"neutral guidance")
	visit._hub=true
	_ok(visit.status().target.is_empty(),"not a solution marker")
	visit._hub=false
	# Returned HUD data cannot supply or rewrite optical measurements.
	var display: Dictionary=visit.status()
	display.readings.clear()
	_ok(visit._readings==pool and visit._answer()==Site.BEARINGS[right],"isolated display copy")


func _sheet(index: int) -> void:
	var kit:=Kit.new()
	root.add_child(kit)
	var test:=Flow.new()
	test.attach(null,Flow.LANES[index])
	var level:=test.build_world(kit,test.spec(0))
	if not _ok(not level.is_empty(),"world present"):
		kit.free()
		test.free()
		return
	await physics_frame
	await physics_frame
	_ok(level.stations.size()==10 and not level.stations.has(Site.HUB_TARGET),"10 solid controls; no hub interaction")
	_ok(level.targets.has(Site.HUB_TARGET) and test.room.at_hub(level.probes[Site.HUB_TARGET]),"neutral guide inside hub")
	var pool:={}
	for id in Site.SITES:
		var measurement: Dictionary=test.room.survey(kit,id)
		if not _ok(Flow.valid_reading(measurement),"22 optical tests "+id):
			continue
		pool[id]=measurement
		samples+=1
		_ok(test.room.near(id,level.probes[id]) and not test.room.near(id,Site.HUB_POINT),"usable extent "+id)
	if pool.size()==4:
		var right: int=Missing[index]
		# Deliberately mismatch the local watch after rendering. The answer
		# still has to be calculated from the optical readings, not the seed.
		test.watch=(index+2)%4
		_orders(test,pool,[],right)
		var source: String=Site.SITES[right]
		var ordinary: String=Site.SITES[(right+1)%4]
		test._readings[ordinary]=pool[source]
		_ok(test._answer().is_empty(),"reject double anomaly")
		test._readings[ordinary]=pool[ordinary]
		test._readings[source]=pool[ordinary]
		_ok(test._answer().is_empty(),"reject no anomaly")
		_ok(test.result.is_empty() and test.snapshot().is_empty(),"never a save or ending")
		_ok(test.room.survey(kit,Site.HUB_TARGET).is_empty(),"no virtual read")
		_ok(test.build_world(kit,{}).is_empty(),"room cannot be built twice")
	test.release()
	test.release()
	_ok(test._readings.is_empty(),"disposal clears readings")
	test.free()
	kit.free()
	await process_frame


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if DisplayServer.get_name()!="headless":
		quit(3)
		return
	var bad:=Flow.new()
	bad.attach(null,"ghost_hub")
	_ok(bad.build_world(null,{}).is_empty(),"unknown shift rejected")
	bad.free()
	for sample in [{},{"direct":[],"reflection":[]},{"direct":Flow.MARKS,"reflection":["主灯","主灯"]},
			{"direct":Flow.MARKS,"reflection":["主灯","雾环"]},{"direct":Flow.MARKS,"reflection":["螺钉","双叉"]},
			{"direct":Flow.MARKS,"reflection":["双叉"]},{"direct":Flow.MARKS,"reflection":Flow.MARKS,"caption":"tampered"}]:
		_ok(not Flow.valid_reading(sample),"malformed register")
	for i in 4:
		await _sheet(i)
	print("GHOST_FLOW_RULES checks=",checks," physical_readings=",samples," orders=",orders," errors=",errors)
	quit(0 if errors==0 and samples==16 and orders==96 else 2)
