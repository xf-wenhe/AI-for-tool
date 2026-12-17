# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-17
# @fileName: probe.py
# @description: 用前台规范帧检查草稿键映射，不推进比赛或保存键盘输入。
"""A read-only playfield phase: inspect bounded canonical input without combat."""
from generate_afterlight_dojo import arg, call, eq, fun, get, let, mask, op, plus, ret, set_, st, v, when, xs
from source.bindings import ACTIONS, EDIT, KEYS, LABELS

FIELDS = ("bindHeld1", "bindHeld2", "bindDown", "bindUp", "bindEdges")


def _clear():
    return [set_(field, "") for field in FIELDS]


def _actions():
    return fun(
        "bank held",
        let("text", ""),
        ["for", "i", 0, len(ACTIONS), [
            let("key", get(v("bank"), v("i"))),
            when(eq(get(v("held"), v("key")), True),
                 let("text", plus(v("text"), get(st("bindActions"), v("i")), " · "))),
        ]],
        ret(v("text")),
    )


def _signals():
    return fun(
        "mask",
        let("text", ""),
        *(when(eq(get(v("mask"), key), True), let("text", plus(v("text"), LABELS[key], " "))) for key in KEYS),
        ret(v("text")),
    )


def _edges():
    # Compare rather than stringify a raw input item. The label is always
    # selected from a closed declaration, and we never keep a growing history.
    return fun(
        "edges",
        let("text", ""),
        let("count", op("min", 32, op("len", v("edges")))),
        let("start", op("max", 0, op("-", v("count"), 12))),
        ["for", "i", v("start"), v("count"), [
            let("signal", get(v("edges"), v("i"))),
            let("name", call("knownBindingEdge", v("signal"))),
            let("text", plus(v("text"), v("name"))),
        ]],
        ret(v("text")),
    )


def _edge_name():
    return fun(
        "edge",
        *(when(eq(v("edge"), sign + key), ret(sign + LABELS[key] + " "))
          for key in KEYS for sign in ("+", "-")),
        ret(""),
    )


def _capture():
    return fun(
        "held pressed released edges",
        set_("bindHeld1", call("probeBindingActions", st("bindDraft1"), v("held"))),
        set_("bindHeld2", call("probeBindingActions", st("bindDraft2"), v("held"))),
        set_("bindDown", call("probeBindingSignals", v("pressed"))),
        set_("bindUp", call("probeBindingSignals", v("released"))),
        set_("bindEdges", call("probeBindingEdges", v("edges"))),
    )


def _stop():
    return fun("",
        set_("bindProbe", False), set_("mode", "ready"), set_("running", False), *_clear())


def apply(script):
    state, functions, handlers = script["state"], script["functions"], script["handlers"]
    state.update({field: "" for field in FIELDS}, bindProbe=False)
    functions.update(
        probeBindingActions=_actions(), probeBindingSignals=_signals(), probeBindingEdges=_edges(),
        knownBindingEdge=_edge_name(), inspectBindingPacket=_capture(), closeBindingProbe=_stop(),
    )
    handlers["bindProbeStart"] = [
        when(EDIT, *_clear(), set_("bindProbe", True), set_("mode", "key-test"), set_("running", True)),
    ]
    handlers["bindProbeStop"] = [when(st("bindProbe"), call("closeBindingProbe"))]
    handlers["pause"].insert(0, when(st("bindProbe"), call("closeBindingProbe"), ret()))
    edges = op("if", eq(arg("edges"), None), xs(), arg("edges"))
    handlers["frame"].insert(0, when(st("bindProbe"),
                                    call("inspectBindingPacket", mask(arg("held")), mask(arg("pressed")),
                                         mask(arg("released")), edges), ret()))

