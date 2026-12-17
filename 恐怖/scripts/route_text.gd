extends RefCounted
## A pause-only, current-floor-plan transcript. No save, hint, input or
## navigation state: this is the same paper a worker would carry all shift.
const NOTE := "只记方向和地标，不含谜题答案。"
const PAGES := [
	["在码头入口面朝北，左边是配电工棚，右边是货吊。",
	 "从值班室去北闸，先出南门，再往东找坡口。"],
	["沿值班台两侧的走廊向北，尽头是净区门。",
	 "面对净区门，核验台在右手边；过桥后沿楼梯上行。"],
	["上层的两座阅览桥只通往对岸，不能下楼。",
	 "沿书架往南走，两侧的斜坡都通往下层借阅台。"],
	["在西侧上层面朝东，维护桥的闸门在对岸。",
	 "若闸门关闭，向左走过检修柜，从北廊绕到对岸。"],
	["灯室两头的平台都标着「05」。",
	 "从灯室西门出去后左转，沿外梯上天台。"]
]


static func page(chapter: int) -> String:
	if chapter < 0 or chapter >= PAGES.size():
		return ""
	return NOTE + "\n\n" + PAGES[chapter][0] + "\n\n" + PAGES[chapter][1]
