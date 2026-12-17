# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-17
# @fileName: bindings.py
# @description: 在独立游戏 VM 中校验、暂存和撤销两位选手的规范物理键映射。
"""Session-only transaction over the existing 23 canonical V3 key positions."""
from generate_afterlight_dojo import (
    active_mode, arg, both, call, either, eq, fun, ge, get, let, ne, neg,
    obj, pick, plus, put, ret, set_, st, v, when, xs,
)

DEFAULT1 = ("A", "D", "W", "S", "J", "K", "L", "I", "U", "O")
DEFAULT2 = ("ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown",
            "Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6")
KEYS = ("A", "D", "W", "S", "J", "K", "L", "I", "U", "O", "X", "Space", "Shift", *DEFAULT2)
ACTIONS = ("向左", "向右", "跳跃", "下蹲", "轻击", "重击", "折脉", "格挡", "闪步", "爆发")
LABELS = {key: key for key in KEYS}
LABELS.update(Space="空格", ArrowLeft="←", ArrowRight="→", ArrowUp="↑", ArrowDown="↓")
LABELS.update({f"Numpad{i}": f"小{i}" for i in range(1, 7)})
TRACE = dict(LABELS)
TRACE.update({f"Numpad{i}": str(i) for i in range(1, 7)})

OPEN = st("bindView")
READY = active_mode("ready")
EDIT = both(OPEN, READY, neg(st("running")))
SIDE = st("bindSide")
INDEX = st("bindIndex")
PENDING = st("bindPending")


def _copy(values):
    return xs(*(get(values, i) for i in range(len(ACTIONS))))


def _draft(side):
    return st(f"bindDraft{side}")


def _bank(side):
    return st(f"p{side}Keys")


def _selected():
    return pick(eq(SIDE, 1), _draft(1), _draft(2))


def _clear_pending():
    return [set_("bindPending", ""), set_("bindSwapIndex", -1)]


def _edit_side():
    return fun("side",
        set_("bindSide", v("side")), set_("bindIndex", 0), *_clear_pending(), set_("bindNote", ""))


def _found():
    return fun(
        "list key",
        ["for", "i", 0, len(ACTIONS), [
            when(eq(get(v("list"), v("i")), v("key")), ret(v("i"))),
        ]],
        ret(-1),
    )


def _dirty():
    return fun(
        "",
        set_("bindDirty", False),
        ["for", "i", 0, len(ACTIONS), [
            when(either(ne(get(_bank(1), v("i")), get(_draft(1), v("i"))),
                        ne(get(_bank(2), v("i")), get(_draft(2), v("i")))),
                 set_("bindDirty", True), ret()),
        ]],
    )


def _reset_draft():
    return fun("",
        set_("bindDraft1", _copy(_bank(1))),
        set_("bindDraft2", _copy(_bank(2))),
        set_("bindDirty", False), *_clear_pending(), set_("bindNote", ""))


def _key():
    allowed = either(*(eq(v("key"), name) for name in KEYS))
    return fun("key",
        *_clear_pending(),
        when(neg(allowed), set_("bindNote", "该按键不在可绑定范围内"), ret()),
        let("other", pick(eq(SIDE, 1), _draft(2), _draft(1))),
        let("conflict", call("keyIndex", v("other"), v("key"))),
        when(ge(v("conflict"), 0),
             set_("bindNote", plus("已被 ", pick(eq(SIDE, 1), "2P ", "1P "),
                                   get(st("bindActions"), v("conflict")), " 使用")), ret()),
        let("keys", _selected()),
        let("slot", call("keyIndex", v("keys"), v("key"))),
        when(eq(v("slot"), INDEX), set_("bindNote", "这个动作已经使用该键"), ret()),
        when(ge(v("slot"), 0),
             set_("bindPending", v("key")), set_("bindSwapIndex", v("slot")),
             set_("bindNote", plus("同侧 ", get(st("bindActions"), v("slot")), " 已占用，可确认交换")), ret()),
        put(v("keys"), INDEX, v("key")),
        set_("bindNote", "草稿已改，点击应用才会生效"),
        call("checkBindingDirty"),
    )


def _swap():
    return fun("",
        let("keys", _selected()),
        put(v("keys"), st("bindSwapIndex"), get(v("keys"), INDEX)),
        put(v("keys"), INDEX, PENDING),
        *_clear_pending(),
        set_("bindNote", "草稿已交换，尚未应用"), call("checkBindingDirty"),
    )


def _activate():
    return fun(
        "one two",
        set_("p1Keys", _copy(v("one"))), set_("p2Keys", _copy(v("two"))),
        *(set_(f"traceMap{side}", obj()) for side in (1, 2)),
        ["for", "i", 0, len(ACTIONS), [
            *(put(st(f"traceMap{side}"), plus("+", get(_bank(side), v("i"))),
                   get(st("traceKeyLabels"), get(_bank(side), v("i")))) for side in (1, 2)),
        ]],
        *(set_(f"trail{side}", xs("", "", "", "", "", "")) for side in (1, 2)),
        set_("keys1", ""), set_("keys2", ""), call("resetBindingDraft"),
    )


def _handlers():
    return {
        "bindOpen": [when(both(READY, neg(st("running")), neg(OPEN)),
                          set_("bindView", True), call("editBindingSide", 1), call("resetBindingDraft"))],
        "bindSide": [when(both(EDIT, either(eq(arg("side"), 1), eq(arg("side"), 2))),
                          call("editBindingSide", arg("side")))],
        "bindSelect": [when(both(EDIT, either(*(eq(arg("index"), i) for i in range(len(ACTIONS))))),
                            set_("bindIndex", arg("index")), *_clear_pending(), set_("bindNote", ""))],
        "bindKey": [when(EDIT, call("draftKey", arg("key")))],
        "bindSwap": [when(both(EDIT, ne(PENDING, ""), ge(st("bindSwapIndex"), 0)), call("swapDraftKeys"))],
        "bindDefaults": [when(EDIT,
                              set_("bindDraft1", xs(*DEFAULT1)), set_("bindDraft2", xs(*DEFAULT2)),
                              *_clear_pending(), call("checkBindingDirty"),
                              set_("bindNote", "已恢复默认草稿，应用后生效"))],
        "bindApply": [when(both(EDIT, st("bindDirty"), eq(PENDING, "")),
                           set_("bindUndo1", _copy(_bank(1))), set_("bindUndo2", _copy(_bank(2))),
                           set_("bindHasUndo", True), call("installBinding", _draft(1), _draft(2)),
                           set_("bindNote", "已应用至本次打开"))],
        "bindUndo": [when(both(EDIT, st("bindHasUndo"), neg(st("bindDirty")), eq(PENDING, "")),
                          call("installBinding", st("bindUndo1"), st("bindUndo2")),
                          set_("bindHasUndo", False), set_("bindNote", "已撤销上次应用"))],
        "bindCancel": [when(EDIT, call("resetBindingDraft"), set_("bindView", False))],
    }


def apply(script):
    """Write only the template for the new isolated S4 module."""
    state, functions, handlers = script["state"], script["functions"], script["handlers"]
    if tuple(state["p1Keys"]) != DEFAULT1 or tuple(state["p2Keys"]) != DEFAULT2:
        raise ValueError("Default bank has changed; re-review allowed keys")
    state.update(
        bindView=False, bindSide=1, bindIndex=0, bindPending="", bindSwapIndex=-1, bindNote="",
        bindDraft1=list(DEFAULT1), bindDraft2=list(DEFAULT2), bindHasUndo=False, bindDirty=False,
        bindUndo1=list(DEFAULT1), bindUndo2=list(DEFAULT2),
        keyLabels=LABELS, traceKeyLabels=TRACE, bindActions=list(ACTIONS),
    )
    functions.update(
        keyIndex=_found(), editBindingSide=_edit_side(), checkBindingDirty=_dirty(),
        resetBindingDraft=_reset_draft(), draftKey=_key(), swapDraftKeys=_swap(), installBinding=_activate(),
    )
    handlers.update(_handlers())
    # Keep background scene and all outer navigation idle while drafting.
    for action in ("start", "selectMode", "selectArcade", "selectFormat", "selectFighter", "selectSlot",
                   "adjustLevel", "selectDifficulty", "editDraft", "home", "trainingReset"):
        handlers[action].insert(0, when(OPEN, ret()))

