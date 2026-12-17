# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-17
# @fileName: screen.py
# @description: 组织本地键位工作台和诊断，并让战斗招式提示读取已应用映射。
"""Compose purely declarative controls over the frozen S3 layout."""
from generate_afterlight_dojo import active_mode, both, eq, ge, get, ne, neg, pick, plus, st
from source.bindings import ACTIONS, KEYS, LABELS

DARK = "#0A1621"
PANEL = "#14283A"
LINE = "#315067"
TEXT = "#F0F8F6"
MUTED = "#B0C8D2"
JADE = "#69E7C6"
GOLD = "#F9D380"

OPEN = st("bindView")
PROBE = st("bindProbe")
PENDING = ne(st("bindPending"), "")
ACTIVE_SIDE = st("bindSide")
INDEX = st("bindIndex")


def _column(*children, gap=6, **flags):
    return dict(type="column", align="center", gap=gap, children=list(children), **flags)


def _grid(columns, *children, gap=5, **flags):
    return dict(type="grid", columns=columns, gap=gap, minWidth=0, children=list(children), **flags)


def _label(text, size=17, color=TEXT, bold=False, **flags):
    return dict(type="label", text=text, align="center", size=size, color=color, bold=bold, **flags)


def _button(ident, text, action, *, primary=False, **flags):
    return dict(type="button", id=ident, text=text, action=action, compact=not primary,
                bold=True, size=17, radius=6, borderColor=JADE if primary else LINE,
                background=JADE if primary else PANEL, color=DARK if primary else TEXT,
                selectedBackground=JADE, selectedBorderColor=JADE, selectedColor=DARK, **flags)


def _panel(child, padding=9, **flags):
    return dict(type="panel", child=child, background=DARK, padding=padding,
                borderColor=LINE, radius=10, **flags)


def _draft_buttons():
    bank = pick(eq(ACTIVE_SIDE, 1), st("bindDraft1"), st("bindDraft2"))
    buttons = [_button(
        f"bind-slot-{i}", plus(label, "  ", get(st("keyLabels"), get(bank, i))),
        "bindSelect", args={"index": i}, selected=eq(INDEX, i),
    ) for i, label in enumerate(ACTIONS)]
    return _panel(_column(
        _label("选动作", 18, GOLD, True),
        _grid(2, *buttons),
    ))


def _keyboard():
    keys = [_button(f"bind-key-{key.lower()}", LABELS[key], "bindKey", args={"key": key}) for key in KEYS]
    target = get(st("bindActions"), INDEX)
    return _panel(_column(
        _label(plus("改为  ·  ", target), 18, GOLD, True, id="bind-key-title"),
        _grid(6, *keys),
        _label("物理键位 · ←→仅在对局和测试中作为按键", 15, MUTED),
    ))


def _apply_footer():
    dirty = st("bindDirty")
    idle = both(neg(dirty), neg(PENDING))
    return _column(
        _label(pick(eq(st("bindNote"), ""), pick(dirty, "草稿未应用", "已显示当前应用的键位"), st("bindNote")),
               16, GOLD, True, id="bind-note"),
        _grid(
            3,
            _button("bind-test", "测试草稿", "bindProbeStart"),
            _button("bind-apply", "应用草稿", "bindApply", primary=True, enabled=both(dirty, neg(PENDING))),
            _button("bind-swap", "确认同侧交换", "bindSwap", visible=PENDING),
        ),
        _grid(
            3,
            _button("bind-defaults", "默认（草稿）", "bindDefaults"),
            _button("bind-undo", "撤销上次应用", "bindUndo", enabled=both(idle, st("bindHasUndo"))),
            _button("bind-cancel", pick(dirty, "返回 · 丢弃草稿", "完成 · 返回"), "bindCancel"),
        ),
        gap=4,
    )


def _editor():
    return _column(
        _label("对战键位", 28, JADE, True, id="bind-editor-title"),
        _label("只管本次打开 · 关闭重新打开恢复默认 · 不改向日葵快捷键", 16, MUTED),
        _grid(2,
              _button("bind-side-1", "1P 阵营", "bindSide", args={"side": 1}, selected=eq(ACTIVE_SIDE, 1)),
              _button("bind-side-2", "2P 阵营", "bindSide", args={"side": 2}, selected=eq(ACTIVE_SIDE, 2))),
        _grid(2, _draft_buttons(), _keyboard(), gap=9),
        _apply_footer(),
        visible=neg(PROBE),
    )


def _value(field):
    return pick(eq(st(field), ""), "—", st(field))


def _diagnostics():
    return _column(
        _label("草稿按键检测", 26, JADE, True, id="bind-probe-title"),
        _label("按住或松开几个键，看双方实际收到的动作。不会出招、不计比赛时间。", 17, TEXT),
        _grid(2,
              _panel(_column(_label("1P  当前动作", 18, GOLD, True), _label(_value("bindHeld1"), 18, id="bind-held-1"))),
              _panel(_column(_label("2P  当前动作", 18, GOLD, True), _label(_value("bindHeld2"), 18, id="bind-held-2")))),
        _grid(2, _label(plus("按下  ", _value("bindDown")), id="bind-down"),
              _label(plus("松开  ", _value("bindUp")), id="bind-up")),
        _panel(_column(_label("最近一包  ·  最后 12 条有序边沿", 16, GOLD, True),
                       _label(_value("bindEdges"), 17, id="bind-edges"))),
        _label("只能显示收到的键，不等于键盘硬件一定能同时发出这些键。", 16, MUTED),
        _button("bind-stop", "停止检测  /  Esc", "bindProbeStop", primary=True),
        id="bind-probe", visible=PROBE,
    )


def key(side, index):
    return get(st("keyLabels"), get(st(f"p{side}Keys"), index))


def _towards(side):
    return pick(eq(get(st(f"p{side}"), "face"), 1), key(side, 1), key(side, 0))


def _shortcuts(side):
    short = ("←", "→", "跳", "蹲", "轻", "重", "技", "防", "冲", "爆")
    pairs = [plus(key(side, i), glyph) for i, glyph in enumerate(short)]
    values = []
    for label in pairs:
        values.extend(("  ", label))
    return plus(f"{side}P", *values)


def _motion(side):
    return plus(key(side, 3), " › ", _towards(side), " › ", key(side, 4), "   或   ", key(side, 6))


def _drill():
    value = st("drill")
    walk_jump = plus(_towards(1), " + ", key(1, 2), " + ", key(1, 4))
    burst = pick(ge(st("p1Meter"), 65), plus("落地按 ", key(1, 9)), plus("先补气，再按 ", key(1, 9)))
    chain = plus(key(1, 4), " 命中接 ", key(1, 5), " › ", key(1, 6))
    return pick(eq(value, 0), walk_jump, pick(eq(value, 1), _motion(1), pick(eq(value, 2), burst, chain)))


def _walk(node):
    yield node
    for child in node.get("children", []):
        yield from _walk(child)
    if "child" in node:
        yield from _walk(node["child"])


def _live_text(root):
    controls = {
        "1P    A D 移动   W 跳   S 蹲   J 轻   K 重   L 技   I 防   U 冲   O 爆": _shortcuts(1),
        "2P    ← → 移动   ↑ 跳   ↓ 蹲   小键盘 1 轻   2 重   3 技   4 防   5 冲   6 爆": _shortcuts(2),
    }
    found = set()
    for node in _walk(root):
        if node.get("type") != "label":
            continue
        value = node.get("text")
        if isinstance(value, str) and value in controls:
            node["text"] = controls[value]
            node["id"] = "bindings-live-1" if value.startswith("1P") else "bindings-live-2"
            found.add(value)
        elif node.get("id") == "drill-prompt":
            node["text"] = _drill()
        elif isinstance(value, list) and value[:2] == ["+", "1P    "] and node.get("id") is None:
            node["text"] = plus("1P   ", _motion(1))
        elif isinstance(value, list) and value[:2] == ["+", "2P    ↓ › "]:
            node["text"] = plus("2P   ", _motion(2))
        elif isinstance(value, list) and "地面按 O" in str(value) and "爆发   O" in str(value):
            node["text"] = pick(eq(st("play"), "local"), plus("爆发 ", key(1, 9), " / ", key(2, 9), " · 65 气"),
                                plus("地面按 ", key(1, 9), " 爆发 · 65 气"))
    if len(found) != 2:
        raise ValueError("S3 fixed control labels changed")


def _boss_key_cue(script):
    expected = ["set", "bossCue", "潮闸将开 · 离开标线 / W 跳 / I 防"]
    warn = script["functions"]["gateClock"]["body"][4][2]
    index = warn.index(expected)
    warn[index] = ["set", "bossCue", plus("潮闸将开 · 离开标线 / ", key(1, 2), " 跳 / ", key(1, 7), " 防")]


def apply(layout, script):
    root = layout["root"]
    _live_text(root)
    _boss_key_cue(script)
    panel = root["children"][1]["child"]["children"]
    pane = _button("controls-open", "键位设置", "bindOpen", visible=active_mode("ready"))
    panel.append(pane)  # Preserve Start as the initial Enter target.
    root["visible"] = neg(OPEN)
    editor = _panel(_column(_editor(), _diagnostics()), visible=OPEN, id="binding-workspace")
    layout["root"] = _column(root, editor, gap=0)
    layout["title"] = "潮灯道场 · 街机控制版"

