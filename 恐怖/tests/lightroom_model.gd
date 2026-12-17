extends SceneTree
const Film := preload("res://scripts/lightroom_glass.gd")
var checks := 0
var issues := 0


func verify(value: bool,label: String) -> void:
	checks += 1
	if not value:
		if issues<5:
			printerr("FAIL ",label)
		issues += 1


func _initialize() -> void:
	call_deferred("_test")


func _from_text(words: Array) -> int:
	var mask := 0
	for row in words.size():
		var value: String = words[row]
		for col in range(1,6):
			if value.contains("："+"第") and value.get_slice("：",1).contains(str(col)):
				mask |= 1<<(row*5+col-1)
	return mask


func _test() -> void:
	var seen := {}
	var finishes := []
	var longest := 0
	var transitions := 0
	var grids := []
	for i in 64:
		var game := Film.new()
		var turns := [i%4,(i>>2)%4,(i>>4)%4]
		for n in 3:
			for _step in turns[n]:
				game.rotate_plate(n)
		var grid := game.projection()
		var stamp := game.turns.duplicate()
		grids.append(grid.light)
		verify(not seen.has(grid.light),"duplicate")
		seen[grid.light] = true
		verify(_from_text(game.rows())==grid.light,"row transcript")
		var note := game.transcript()
		for line in Film.RULES+game.rows()+[grid.hint,Film.marks(grid.pins)]:
			verify(note.contains(line),"note has "+line)
		for n in 3:
			verify(note.contains(game.reading(n)),"live dial transcript")
		verify(note==game.transcript() and game.turns==stamp and game.preview=="" and game.result=="","reading without progress")
		for key in Film.ENDINGS:
			verify(not note.contains(Film.ENDINGS[key][0]) and not note.contains(Film.PREVIEW[key][0]),"no spoiler")
		verify(not game.rotate_plate(3) and not game.rotate_plate(-1),"bounds")
		verify(not game.confirm(),"no blind confirmation")
		for p in 3:
			var old: int = game.sheet(p)
			for k in 4:
				verify(game.rotate_plate(p),"turn")
				verify((k==3)==(game.projection().light==grid.light),"period")
			verify(game.sheet(p)==old and game.turns==stamp,"rotation identity")
		game.suspended = true
		verify(not game.rotate_plate(2) and not game.try_door() and game.turns==stamp,"pause")
		game.suspended = false
		# Derive a route by checking each sheet separately against only two
		# pairs of brass pins, never by querying a solution tuple.
		for wanted in [1,2]:
			var clue := Film.new()
			clue.turns=stamp.duplicate()
			var total := 0
			for n in 3:
				var compatible := 0
				var target := -1
				var snap := clue.turns.duplicate()
				for step in 4:
					var check := Film.pins(clue.sheet(n))
					if check[0] and check[wanted]:
						compatible += 1
						target = step
					clue.rotate_plate(n)
				verify(compatible==1 and clue.turns==snap,"one local match")
				for _step in target:
					clue.rotate_plate(n)
					total += 1
			longest = maxi(longest,total)
			verify(clue.projection().path==Film.SIDES[wanted],"visible pins sufficient")
			verify(clue.try_door() and clue.cancel() and not clue.confirm(),"cancel")
			verify(clue.try_door() and clue.rotate_plate(1) and not clue.confirm(),"stale preview")
			for _step in 3:
				clue.rotate_plate(1)
			verify(clue.try_door(),"re-enter")
			clue.suspended=true
			verify(not clue.confirm() and not clue.cancel(),"frozen preview")
			clue.suspended=false
			verify(clue.confirm() and clue.result==Film.SIDES[wanted],"agreement")
			verify(not clue.try_door() and not clue.confirm() and not clue.rotate_plate(0),"terminal")
			transitions+=1
		if game.try_door():
			finishes.append([game.turns,game.preview,grid.walk])
			verify(grid.walk.size()==7 and grid.loose==0 and not grid.fork,"single footprint")
		else:
			verify(not game.confirm() and game.turns==stamp and game.result.is_empty(),"rejected no mutation")
	verify(seen.size()==64 and finishes.size()==2 and transitions==128,"coverage")
	# Synthetic traces cut across possible masks so topology isn't a code test.
	var by_mask := {0:"入口",3072:"门口",3072+24+25165824:"两扇",3072+24:"散落"}
	for mask in by_mask:
		verify(Film.inspect(mask).hint.contains(by_mask[mask]),"interpretation")
	var good: int = 0
	for cell in [10,11,12,13,8,3,4]:
		good|=1<<cell
	verify(Film.inspect(good).path=="shore","synthetic full")
	verify(Film.inspect(good|(1<<17)).fork and Film.inspect(good|(1<<17)).path.is_empty(),"reject fork")
	verify(Film.inspect(good|(1<<22)).loose==1 and Film.inspect(good|(1<<22)).path.is_empty(),"reject stray")
	print("STILLWATER_LIGHTROOM_MODEL ",JSON.stringify({"checks":checks,"issues":issues,"patterns":grids.size(),"distinct":seen.size(),"solutions":finishes,"reachable":transitions,"max_turns":longest}))
	quit(int(issues>0))
