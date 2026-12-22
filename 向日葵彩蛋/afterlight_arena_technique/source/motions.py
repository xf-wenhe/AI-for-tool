# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-18
# @fileName: motions.py
# @description: 在本地 V3 独立实现经典和简化搓招的逐事件识别。
"""Canonical, face-relative manual input over the unmodified S4 attack economy."""
from generate_afterlight_dojo import (
    active_mode, actor, arg, both, call, either, eq, fun, ge, get, gt,
    le, let, lt, ne, neg, obj, op, pick, plus, put, ret, set_, st, v, when,
)

MODES = ("quick", "classic", "simple")
DIRECTION = ("left", "right", "down")
POSITIONS = (0, 1, 3)
QUARTER = 18
CHAIN = 21
NEUTRAL_GAP = 3

def _state():
    return obj(left=False, right=False, down=False, face=0, phase=0, quarters=0,
               until=0, chain=0, neutral=0, note="")


def _bank(side):
    return pick(eq(side, 1), st("tech1"), st("tech2"))


def _setting(side):
    return pick(eq(side, 1), st("techMode1"), st("techMode2"))


def _a(key):
    return get(v("m"), key)


def _write(key, value):
    return put(v("m"), key, value)


def _clear(note=""):
    return [
        _write("phase", 0), _write("quarters", 0), _write("until", 0),
        _write("chain", 0), _write("neutral", 0), _write("note", note),
    ]


def _tick():
    return st("simTick")


def _down():
    return [
        _write("phase", 1), _write("until", plus(_tick(), QUARTER)),
        _write("note", "down"),
    ]


def _ready():
    return [
        _write("phase", 3),
        _write("quarters", pick(both(gt(_a("quarters"), 0), le(_tick(), _a("chain"))), 2, 1)),
        _write("chain", plus(_tick(), CHAIN)),
        _write("note", pick(eq(_a("quarters"), 2), "double", "forward")),
    ]


def _direction():
    return fun(
        "m",
        let("faceRight", eq(_a("face"), 1)),
        let("towards", pick(v("faceRight"), _a("right"), _a("left"))),
        let("back", pick(v("faceRight"), _a("left"), _a("right"))),
        when(v("back"), ret(4)),
        when(v("towards"), ret(pick(_a("down"), 2, 3))),
        ret(pick(_a("down"), 1, 0)),
    )


def _transition():
    state = _a("phase")
    direction = v("direction")
    simple = eq(v("style"), "simple")
    return fun(
        "m style startDown",
        let("direction", call("techDir", v("m"))),
        when(eq(direction, 4), *_clear("opposite"), ret()),
        when(both(eq(state, 0), eq(direction, 1), v("startDown")), *_down(), ret()),
        when(both(eq(state, 1), simple, either(eq(direction, 2), eq(direction, 3))), *_ready(), ret()),
        when(both(eq(state, 1), eq(direction, 2)),
             _write("phase", 2), _write("note", "diagonal"), ret()),
        when(both(eq(state, 2), eq(direction, 3)), *_ready(), ret()),
        when(both(eq(state, 1), simple, either(eq(direction, 0), eq(direction, 1))), ret()),
        when(both(eq(state, 3), simple, either(eq(direction, 2), eq(direction, 3))), ret()),
        when(both(eq(state, 3), eq(direction, 0)),
             _write("phase", 0), _write("until", 0), _write("neutral", plus(_tick(), NEUTRAL_GAP)),
             _write("note", "released"), ret()),
        when(ne(state, 0), *_clear("order")),
    )


def _event():
    # 1/2 left down/up, 3/4 right down/up, 5/6 down down/up.
    return fun(
        "m key on style",
        let("old", get(v("m"), v("key"))),
        when(eq(v("old"), v("on")), ret()),
        put(v("m"), v("key"), v("on")),
        call("techTransition", v("m"), v("style"), both(eq(v("key"), "down"), v("on"))),
    )


def _sync():
    return fun(
        "m held keys",
        *(put(v("m"), name, eq(get(v("held"), get(v("keys"), index)), True))
          for name, index in zip(DIRECTION, POSITIONS, strict=True)),
    )


def _owns_direction():
    return both(*(eq(_a(name), eq(get(v("held"), get(v("keys"), index)), True))
                  for name, index in zip(DIRECTION, POSITIONS, strict=True)))


def _button():
    state = _a("phase")
    simple = eq(v("style"), "simple")
    return fun(
        "m which style",
        when(eq(v("which"), "jump"), *_clear("jump"), ret(0)),
        when(eq(v("which"), "shortcut"), _write("note", "manual"), ret(0)),
        when(both(eq(state, 3), either(eq(v("which"), "light"), simple)),
             let("super", pick(simple, eq(v("which"), "heavy"), eq(_a("quarters"), 2))),
             *_clear("accepted"), ret(pick(v("super"), 4, 3))),
        when(either(ne(state, 0), gt(_a("quarters"), 0)), *_clear("order")),
        ret(0),
    )


def _decoder():
    return fun(
        "m style edges keys",
        let("command", 0),
        let("map", obj()),
        *(put(v("map"), plus(sign, get(v("keys"), pos)), 2 * i + onset)
          for i, pos in enumerate(POSITIONS) for sign, onset in zip(("+", "-"), (1, 2))),
        *(put(v("map"), plus("+", get(v("keys"), pos)), token)
          for pos, token in ((2, "jump"), (4, "light"), (5, "heavy"), (6, "shortcut"), (9, "shortcut"))),
        ["for", "i", 0, op("len", v("edges")), [
            let("event", get(v("map"), get(v("edges"), v("i")))),
            *(when(eq(v("event"), 2 * i + down),
                   call("techEdge", v("m"), key, down == 1, v("style")), ["continue"])
              for i, key in enumerate(DIRECTION) for down in (1, 2)),
            when(ne(v("event"), None),
                 let("requested", call("techStrike", v("m"), v("event"), v("style"))),
                 when(both(eq(v("command"), 0), gt(v("requested"), 0)), let("command", v("requested")))),
        ]],
        ret(v("command")),
    )


def _recognize():
    return fun(
        "p m style held edges keys",
        # Face is the already committed tick face; a crossover invalidates a
        # prefix before the opposite side can consume it.
        when(ne(_a("face"), actor("face")),
             _write("face", actor("face")), *_clear("face")),
        when(either(both(ne(_a("phase"), 0), gt(_tick(), _a("until")), ne(_a("phase"), 3)),
                    both(gt(_a("quarters"), 0), gt(_tick(), _a("chain")))),
             *_clear("late")),
        when(ge(op("len", v("edges")), 32), *_clear("overflow"),
             call("techSyncHeld", v("m"), v("held"), v("keys")), ret(0)),
        when(both(eq(_a("phase"), 0), gt(_a("quarters"), 0), gt(_tick(), _a("neutral"))),
             *_clear("late")),
        let("command", pick(eq(op("len", v("edges")), 0), 0,
                            call("techDecode", v("m"), v("style"), v("edges"), v("keys")))),
        when(neg(_owns_direction()), *_clear("unsynced"),
             call("techSyncHeld", v("m"), v("held"), v("keys")), ret(0)),
        ret(v("command")),
    )


def _recover_manual():
    f = v("flags")
    return fun(
        "p flags accepted m",
        # Ordinary attack priority and buffers are inherited. Legacy auto-
        # motion and one-key commands are unavailable only in manual mode.
        *(put(f, i, False) for i in (6, 9, 10)),
        when(gt(v("accepted"), 0),
             put(f, 4, False), put(f, 5, False),
             put(f, pick(eq(v("accepted"), 4), 9, 6), True),
             when(both(eq(v("accepted"), 4), lt(actor("meter"), 65)), _write("note", "meter")),
             when(either(gt(actor("y"), 0), gt(actor("vy"), 0), get(f, 2)), _write("note", "air"))),
        call("recover", v("p"), f),
    )


def _insert_input(functions):
    # Keep the S4 input body itself as the default. One guarded override at
    # recover() is the only alteration on the control path.
    input_ = functions["input"]
    input_["params"].append("side")
    body = input_["body"]
    section = body[3][2]
    recover = ["call", "recover", v("p"), v("keysDown")]
    if section[-1] != recover:
        raise ValueError("Frozen S4 input seam changed")
    mode = _setting(v("side"))
    m = _bank(v("side"))
    note = call("techRecognize", v("p"), m, mode, v("held"), v("edges"), v("keys"))
    # Include empty per-tick packets to drain expired/unsynchronised history.
    body.insert(3, let("accepted", 0))
    body.insert(4, when(both(v("first"), ne(mode, "quick")), let("accepted", note)))
    section[-1] = ["if", eq(mode, "quick"), [recover],
                   [call("techRecover", v("p"), v("keysDown"), v("accepted"), m)]]
    tick = functions["tick"]["body"]
    seen = 0
    def visit(node):
        nonlocal seen
        if isinstance(node, list):
            if node[:2] == ["call", "input"]:
                node.append(1 if node[2] == v("p") else 2)
                seen += 1
            for child in node:
                visit(child)
    visit(tick)
    if seen != 2:
        raise ValueError("S4 tick bridge changed")


def apply(script):
    state, functions, handlers = script["state"], script["functions"], script["handlers"]
    state.update(techMode1="quick", techMode2="quick", tech1={}, tech2={}, techPanel=False)
    functions.update(techDir=_direction(), techTransition=_transition(), techEdge=_event(), techSyncHeld=_sync(),
                     techStrike=_button(), techDecode=_decoder(), techRecognize=_recognize(), techRecover=_recover_manual())
    _insert_input(functions)
    zero = [set_("tech1", _state()), set_("tech2", _state())]
    functions["resetRound"]["body"].extend(zero)
    handlers["pause"].insert(1, when(active_mode("live"), *zero))
    ready = both(active_mode("ready"), neg(st("bindView")), neg(st("running")))
    handlers.update(
        toggleTechnique=[when(ready, set_("techPanel", neg(st("techPanel"))))],
        selectTechnique=[when(both(ready, either(*(eq(arg("style"), mode) for mode in MODES))),
                              *(when(eq(arg("side"), i), set_(f"techMode{i}", arg("style"))) for i in (1, 2)))],
    )

