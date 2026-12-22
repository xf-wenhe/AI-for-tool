# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-18
# @fileName: screen.py
# @description: 展示真实搓招进度、出招反馈和双人模式选项。
"""Add only local, opt-in teaching surfaces to the immutable S4 scene."""
from generate_afterlight_dojo import active_mode, both, either, eq, ge, get, gt, ne, neg, pick, plus, st

INK = "#0A1621"
PANEL = "#14283A"
LINE = "#315067"
TEXT = "#F0F8F6"
MUTED = "#B0C8D2"
JADE = "#69E7C6"
GOLD = "#F9D380"
STYLES = (("quick", "快捷"), ("simple", "简化"), ("classic", "经典"))


def _label(text, ident=None, size=16, color=TEXT, **flags):
    node = dict(type="label", text=text, align="center", color=color, size=size, **flags)
    if ident is not None:
        node["id"] = ident
    return node


def _column(*children, gap=3, **flags):
    return dict(type="column", align="center", children=list(children), gap=gap, **flags)


def _row(*children, **flags):
    return dict(type="grid", columns=len(children), minWidth=0, gap=5, children=list(children), **flags)


def _button(ident, text, action, **flags):
    return dict(type="button", id=ident, text=text, action=action, compact=True, bold=True,
                size=16, radius=6, background=PANEL, color=TEXT, borderColor=LINE,
                selectedBackground=JADE, selectedBorderColor=JADE, selectedColor=INK, **flags)


def _key(side, index):
    return get(st("keyLabels"), get(st(f"p{side}Keys"), index))


def _toward(side):
    return pick(eq(get(st(f"p{side}"), "face"), 1), _key(side, 1), _key(side, 0))


def _mode(side):
    return st(f"techMode{side}")


def _manual(side):
    return ne(_mode(side), "quick")


def _quarter(side):
    d, fwd = _key(side, 3), _toward(side)
    return plus(d, " › ", d, "+", fwd, " › ", fwd, "（松", d, "）")


def _recipe(side, super_=False):
    d, fwd, light = _key(side, 3), _toward(side), _key(side, 4)
    klassic = plus(_quarter(side), " ×2 + ", light) if super_ else plus(_quarter(side), " + ", light)
    simplified = plus(d, " › ", fwd, " + ", _key(side, 5) if super_ else light)
    return pick(eq(_mode(side), "classic"), klassic, simplified)


def _menu():
    rows = []
    for side in (1, 2):
        rows.append(_row(
            _label(f"{side}P", color=JADE if side == 1 else GOLD, bold=True),
            *(_button(f"tech-{side}-{style}", text, "selectTechnique",
                      args={"side": side, "style": style}, selected=eq(_mode(side), style))
              for style, text in STYLES),
        ))
    return _column(
        _button("tech-open", pick(st("techPanel"), "收起出招方式", "出招方式"), "toggleTechnique"),
        _column(*rows,
                _label("快捷保留原键法 · 简化和经典为本次打开单独配置", size=15, color=MUTED),
                _label("经典超必杀：转完第一段先松前，再转第二段", size=15, color=MUTED),
                visible=st("techPanel")),
        visible=active_mode("ready"), id="tech-selection",
    )


def _summary(side):
    p = st(f"p{side}")
    m = st(f"tech{side}")
    note = get(m, "note")
    values = (
        ("down", "已收下方向"),
        ("diagonal", "对角到位 · 松下"),
        ("forward", "已收第一段 · 可折脉"),
        ("double", "已收第二段 · 可超必杀"),
        ("released", "前键松开 · 可接下一段"),
        ("late", "超时 · 从下方向重来"),
        ("order", "顺序不符 · 从下方向重来"),
        ("opposite", "反向或相反方向冲突"),
        ("manual", "此模式不使用单键招式"),
        ("overflow", "这一包输入过多 · 请重输"),
        ("unsynced", "按键状态已校正 · 请重输"),
        ("meter", "超必杀需要 65 气"),
        ("air", "落地后才能释放"),
        ("accepted", "命令已识别 · 等待招式"),
    )
    result = "等待方向输入"
    for code, value in reversed(values):
        result = pick(eq(note, code), value, result)
    return pick(eq(get(p, "move"), 4), "超必杀已执行",
                pick(eq(get(p, "move"), 3), "折脉已执行", result))


def _active(side, is_local):
    mode = st("mode")
    visible = both(_manual(side), pick(eq(mode, "live"), True, eq(mode, "paused")), is_local)
    return _column(
        _label(plus(f"{side}P    ", _summary(side)), f"tech-live-{side}", color=GOLD, bold=True),
        _label(plus("折脉  ", _recipe(side)), f"tech-motion-{side}", 15),
        _label(plus("超必杀 / 65 气  ", _recipe(side, True)), f"tech-super-{side}", 15,
               pick(ge(st(f"p{side}Meter"), 65), JADE, MUTED)),
        visible=visible,
    )


def _walk(node):
    yield node
    for child in node.get("children", []):
        yield from _walk(child)
    if "child" in node:
        yield from _walk(node["child"])


def _prompt(original):
    drill = st("drill")
    super_text = plus(pick(ge(st("p1Meter"), 65), "落地 · ", "先补到 65 气 · "), _recipe(1, True))
    finish_text = plus(_key(1, 4), " 命中接 ", _key(1, 5), " · 手动折脉见出招卡")
    return pick(both(_manual(1), eq(drill, 1)), _recipe(1),
                pick(both(_manual(1), eq(drill, 2)), super_text,
                     pick(both(_manual(1), eq(drill, 3)), finish_text, original)))


def apply(layout):
    page = layout["root"]["children"][0]
    if page.get("type") != "split":
        raise ValueError("S4 page seam changed")
    sidebar = page["children"][1]["child"]["children"]
    sidebar.append(_menu())
    sidebar.append(_active(1, True))
    sidebar.append(_active(2, eq(st("play"), "local")))
    for node in _walk(page):
        if node.get("id") == "drill-prompt":
            node["text"] = _prompt(node["text"])
            continue
        value = node.get("text")
        if not isinstance(value, list):
            continue
        ident = node.get("id")
        for side in (1, 2):
            if ident == f"bindings-live-{side}":
                # Sample pairs 6/9 are the single-key techniques only.
                parts = [part for i, part in enumerate(value[2:]) if i // 2 not in (6, 9)]
                node["text"] = pick(_manual(side), plus(f"{side}P", *parts), value)
            elif value[:2] == ["+", f"{side}P   "] and ident is None:
                node["text"] = pick(_manual(side), plus(f"{side}P  ", _recipe(side)), value)
        if ident is None and "地面按 " in str(value) and "爆发 · 65 气" in str(value):
            any_hand = pick(eq(st("play"), "local"), either(_manual(1), _manual(2)), _manual(1))
            node["text"] = pick(any_hand, "手动超必杀 · 见出招卡 · 65 气", value)
    # Defaults should not gain stale new text outside the explicit menu.
    layout["title"] = "潮灯道场 · 出招实验室"

