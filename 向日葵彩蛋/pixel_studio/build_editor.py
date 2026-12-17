#!/usr/bin/env python3
# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-17
# @fileName: build_editor.py
# @description: 生成像素工坊的受限 VM 工具、原创画布和工作区布局。
"""Compile original Pixel Studio gameplay/UI into the checked-in V3 JSON."""

import json
from pathlib import Path

HERE = Path(__file__).parent
P = ["#102237", "#29475F", "#416584", "#74A0BA", "#B8DCDD", "#F4EFDF",
     "#FFE491", "#FFB86D", "#EF766A", "#AE4F74", "#725B9E", "#5696A4",
     "#61CDA2", "#CBE978", "#D4ABB8"]
KIT = [P, ["#1E293B", "#364C66", "#54748C", "#8DADA8", "#D1E2D1", "#FBF2D5",
          "#DEAE7C", "#C87657", "#B54953", "#785368", "#40466F", "#495F62",
          "#77A18B", "#AED6A6", "#E8BCAA"],
       ["#0D1734", "#152256", "#263996", "#5076CB", "#7DD8E1", "#FFFFFF",
        "#FFD866", "#FC9B64", "#F45474", "#E245B6", "#8046C9", "#447FFA",
        "#5DE4A0", "#DBF87F", "#C5AEFB"]]
DEMO = [
    "................", "................", "..5.........4...", "..........5.....",
    ".....223322.....", "....23455432....", "....26777632....", "....26787632....",
    "....26777632....", "....23455432....", ".....233332.....", ".......22.......",
    "...4........5...", ".............4..", "................", "................",
]

def op(name, *args): return [name, *args]
def S(name): return op("state", name)
def V(name): return op("var", name)
def A(name): return op("arg", name)
def get(src, key): return op("get", src, key)
def text(value): return op("str", value)
def L(*args): return op("list", *args)
def M(**fields): return op("map", *(x for kv in fields.items() for x in kv))
def let(k, x): return op("let", k, x)
def put(t, k, v): return op("put", t, k, v)
def set_(k, x): return op("set", k, x)
def C(name, *args): return op("call", name, *args)
def RET(x): return op("return", x)
def IF(cond, *yes): return op("if", cond, list(yes))
def BOTH(cond, yes, no): return op("if", cond, yes, no)
def EACH(name, end, *body): return op("for", name, 0, end, list(body))
def Len(x): return op("len", x)
def eq(a,b): return op("==", a,b)
def ne(a,b): return op("!=", a,b)
def add(*args): return op("+", *args)
def sub(a,b): return op("-", a,b)
def mul(*args): return op("*", *args)
def div(a,b): return op("/", a,b)
def rem(a,b): return op("%", a,b)
def lt(a,b): return op("<", a,b)
def le(a,b): return op("<=", a,b)
def ge(a,b): return op(">=", a,b)
def YES(*args): return op("&&", *args)
def OR(*args): return op("||", *args)
def NOT(a): return op("!", a)
def Max(a,b): return op("max", a,b)
def Min(a,b): return op("min", a,b)
def floor(a): return op("floor", a)
def rnd(a): return op("round", a)
def choose(a,b,c): return op("if", a,b,c)
def clamp(x,a,b): return Min(b,Max(a,x))
def push(target,value): return op("push", target,value)
def pop(value): return op("pop",value)

proj=S("project")
frames=get(proj,"frames")
layers=get(proj,"layers")
pal=get(proj,"palette")
w,h=get(proj,"width"),get(proj,"height")
current=get(frames,S("frameIndex"))
planes=get(current,"planes")
plane=get(planes,S("layerIndex"))
cap=1500
words=floor(div(add(mul(w,h),6),7))
fns={}
handlers={}
def fn(name, params, *body): fns[name]={"params":params.split(),"body":list(body)}
def H(name, *body): handlers[name]=list(body)

def seed_project(side=16, demo=True):
    values=[int(a) if a.isdigit() else 0 for row in DEMO for a in row] if demo else [0]*(side*side)
    packed=[sum(v << (4*j) for j,v in enumerate(values[i:i+7])) for i in range(0,len(values),7)]
    return dict(format="sunlogin-pixel-project", version=1, width=side, height=side, palette=P,
                layers=[dict(name="墨迹", opacity=255, visible=True)], frames=[dict(durationMs=160, planes=[packed])])

def compile_logic():
    fn("cloneList","src",let("out",L()),EACH("i",Len(V("src")),push(V("out"),get(V("src"),V("i")))),RET(V("out")))
    fn("without","src skip",let("out",L()),EACH("i",Len(V("src")),
       IF(ne(V("i"),V("skip")),push(V("out"),get(V("src"),V("i"))))),RET(V("out")))
    fn("cloneFrame","frame",let("out",L()),let("planes",get(V("frame"),"planes")),
       EACH("i",Len(V("planes")),push(V("out"),C("cloneList",get(V("planes"),V("i"))))),
       RET(M(durationMs=get(V("frame"),"durationMs"),planes=V("out"))))
    fn("snapshot","",let("ls",L()),let("fs",L()),
       EACH("i",Len(layers),let("v",get(layers,V("i"))),push(V("ls"),M(
           name=get(V("v"),"name"),opacity=get(V("v"),"opacity"),visible=get(V("v"),"visible")))),
       EACH("i",Len(frames),push(V("fs"),C("cloneFrame",get(frames,V("i"))))),
       RET(M(format="sunlogin-pixel-project",version=1,width=w,height=h,palette=C("cloneList",pal),
           layers=V("ls"),frames=V("fs"))))
    fn("remember","list proj",IF(ge(Len(V("list")),5),
       EACH("i",4,put(V("list"),V("i"),get(V("list"),add(V("i"),1))))),
       BOTH(ge(Len(V("list")),5),[put(V("list"),4,V("proj"))],[push(V("list"),V("proj"))]))
    fn("checkpoint","",C("remember",S("undo"),C("snapshot")),set_("redo",L()))
    fn("read","plane index",let("slot",floor(div(V("index"),7))),
       RET(rem(floor(div(get(V("plane"),V("slot")),get(S("pow"),rem(V("index"),7)))),16)))
    fn("write","plane index color",let("slot",floor(div(V("index"),7))),
       let("p",get(S("pow"),rem(V("index"),7))),let("word",get(V("plane"),V("slot"))),
       let("was",rem(floor(div(V("word"),V("p"))),16)),
       IF(ne(V("was"),V("color")),put(V("plane"),V("slot"),add(V("word"),mul(sub(V("color"),V("was")),V("p"))))))
    fn("paintLayerOrder","",let("out",L()),let("count",Len(layers)),
       EACH("n",V("count"),let("idx",sub(sub(V("count"),1),V("n"))),let("layer",get(layers,V("idx"))),
         IF(YES(eq(get(V("layer"),"visible"),True),ge(get(V("layer"),"opacity"),1)),
            push(V("out"),V("idx")))),RET(V("out")))
    fn("composePoint","ps order index",EACH("i",Len(V("order")),
       let("ink",C("read",get(V("ps"),get(V("order"),V("i"))),V("index"))),
       IF(ne(V("ink"),0),RET(V("ink")))),RET(0))
    # A single brush pixel keeps the short top-down scan; batch rendering
    # resolves the frame planes and visible layer order once.
    fn("visibleColor","fr index",let("ps",get(get(frames,V("fr")),"planes")),let("count",Len(layers)),
       EACH("n",V("count"),let("i",sub(sub(V("count"),1),V("n"))),let("layer",get(layers,V("i"))),
         IF(YES(eq(get(V("layer"),"visible"),True),ge(get(V("layer"),"opacity"),1)),
            let("ink",C("read",get(V("ps"),V("i")),V("index"))),
            IF(ne(V("ink"),0),RET(V("ink"))))),RET(0))
    fn("displayColor","x y",let("shade",add(16,rem(add(V("x"),V("y")),2))),
       IF(OR(ge(V("x"),w),ge(V("y"),h)),RET(19)),
       let("index",add(mul(V("y"),w),V("x"))),
       let("fr",choose(S("previewing"),S("previewFrame"),S("frameIndex"))),
       let("ink",C("visibleColor",V("fr"),V("index"))),
       IF(ne(V("ink"),0),RET(V("ink"))),
       IF(YES(S("onion"),NOT(S("previewing")),ge(V("fr"),1)),
          IF(ne(C("visibleColor",sub(V("fr"),1),V("index")),0),RET(18))),
       RET(V("shade")))
    fn("refreshPalette","",let("map",M()),
       EACH("i",Len(pal),put(V("map"),text(add(V("i"),1)),get(pal,V("i")))),
       put(V("map"),"16","#1D2E42"),put(V("map"),"17","#23374E"),
       put(V("map"),"18","#795B88"),put(V("map"),"19","#101D2C"),set_("displayPalette",V("map")))
    fn("viewport","",set_("viewN",Max(2,floor(div(add(Max(w,h),S("zoom")),add(S("zoom"),1))))),
       set_("viewX",clamp(S("viewX"),0,Max(0,sub(w,S("viewN"))))),
       set_("viewY",clamp(S("viewY"),0,Max(0,sub(h,S("viewN"))))))
    fn("renderPoint","x y row width height active under order",
       IF(OR(ge(V("x"),V("width")),ge(V("y"),V("height"))),RET(19)),
       let("index",add(V("row"),V("x"))),let("ink",C("composePoint",V("active"),V("order"),V("index"))),
       IF(ne(V("ink"),0),RET(V("ink"))),
       IF(YES(ne(V("under"),None),ne(C("composePoint",V("under"),V("order"),V("index")),0)),RET(18)),
       RET(add(16,rem(add(V("x"),V("y")),2))))
    fn("render","",let("out",L()),let("side",S("viewN")),let("width",w),let("height",h),
       let("vx",S("viewX")),let("vy",S("viewY")),let("order",C("paintLayerOrder")),
       let("fr",choose(S("previewing"),S("previewFrame"),S("frameIndex"))),
       let("active",get(get(frames,V("fr")),"planes")),
       let("under",choose(YES(S("onion"),NOT(S("previewing")),ge(V("fr"),1)),
           get(get(frames,sub(V("fr"),1)),"planes"),None)),
       EACH("r",V("side"),let("y",add(V("vy"),V("r"))),let("row",mul(V("y"),V("width"))),
         EACH("c",V("side"),push(V("out"),C("renderPoint",add(V("vx"),V("c")),V("y"),V("row"),
                                              V("width"),V("height"),V("active"),V("under"),V("order"))))),
       set_("cells",V("out")))
    fn("refresh","",C("viewport"),C("refreshPalette"),C("render"))
    fn("restore","p",set_("project",V("p")),set_("frameIndex",clamp(S("frameIndex"),0,sub(Len(frames),1))),
       set_("layerIndex",clamp(S("layerIndex"),0,sub(Len(layers),1))),set_("selected",clamp(S("selected"),1,Len(pal))),
       set_("previewing",False),set_("previewData",None),set_("stroke",False),C("refresh"))
    fn("drawPoint","x y color",IF(OR(lt(V("x"),0),lt(V("y"),0),ge(V("x"),w),ge(V("y"),h)),RET(False)),
       let("i",add(mul(V("y"),w),V("x"))),IF(eq(C("read",plane,V("i")),V("color")),RET(False)),
       IF(NOT(S("strokeSaved")),C("checkpoint"),set_("strokeSaved",True)),C("write",plane,V("i"),V("color")),
       let("vx",sub(V("x"),S("viewX"))),let("vy",sub(V("y"),S("viewY"))),
       IF(YES(ge(V("vx"),0),ge(V("vy"),0),lt(V("vx"),S("viewN")),lt(V("vy"),S("viewN"))),
          put(S("cells"),add(V("vx"),mul(V("vy"),S("viewN"))),C("displayColor",V("x"),V("y")))),RET(True))
    fn("line","x0 y0 x1 y1 c",let("dx",sub(V("x1"),V("x0"))),let("dy",sub(V("y1"),V("y0"))),
       let("n",Max(1,Max(op("abs",V("dx")),op("abs",V("dy"))))),
       EACH("t",add(V("n"),1),
            C("drawPoint",rnd(add(V("x0"),div(mul(V("dx"),V("t")),V("n")))),
                          rnd(add(V("y0"),div(mul(V("dy"),V("t")),V("n")))),V("c"))))
    fn("zoomAt","x y delta",let("old",S("viewN")),let("zx",add(S("viewX"),V("x"))),
       let("zy",add(S("viewY"),V("y"))),set_("zoom",clamp(add(S("zoom"),choose(lt(V("delta"),0),1,-1)),0,3)),
       C("viewport"),set_("viewX",sub(V("zx"),rnd(div(mul(V("x"),sub(S("viewN"),1)),sub(V("old"),1))))),
       set_("viewY",sub(V("zy"),rnd(div(mul(V("y"),sub(S("viewN"),1)),sub(V("old"),1))))),
       set_("stroke",False),C("viewport"),C("render"))
    fn("pointer","event",let("type",get(V("event"),"type")),let("x",get(V("event"),"x")),let("y",get(V("event"),"y")),
       IF(eq(V("type"),"cancel"),set_("stroke",False),RET(False)),
       IF(eq(V("type"),"wheel"),C("zoomAt",V("x"),V("y"),get(V("event"),"delta")),RET(False)),
       let("down",eq(V("type"),"down")),let("up",eq(V("type"),"up")),
       IF(V("down"),set_("stroke",True),set_("strokeSaved",False),set_("px",V("x")),set_("py",V("y"))),
       IF(NOT(S("stroke")),RET(False)),
       IF(eq(S("tool"),"pan"),
          IF(OR(ne(V("x"),S("px")),ne(V("y"),S("py"))),
             set_("viewX",sub(S("viewX"),sub(V("x"),S("px")))),set_("viewY",sub(S("viewY"),sub(V("y"),S("py")))),
             C("viewport"),C("render")),set_("px",V("x")),set_("py",V("y")),
          IF(V("up"),set_("stroke",False)),RET(False)),
       let("wx",add(V("x"),S("viewX"))),let("wy",add(V("y"),S("viewY"))),
       IF(eq(S("tool"),"sample"),
          IF(YES(V("down"),lt(V("wx"),w),lt(V("wy"),h)),
            let("c",C("visibleColor",S("frameIndex"),add(mul(V("wy"),w),V("wx")))),
            IF(ne(V("c"),0),set_("selected",V("c")),set_("tool","pen"),set_("note","已拾取颜色"))),
          set_("stroke",False),RET(False)),
       IF(eq(get(get(layers,S("layerIndex")),"visible"),False),set_("note","当前图层已隐藏"),set_("stroke",False),RET(False)),
       C("line",add(S("px"),S("viewX")),add(S("py"),S("viewY")),V("wx"),V("wy"),
         choose(eq(S("tool"),"erase"),0,S("selected"))),set_("px",V("x")),set_("py",V("y")),
       IF(V("up"),set_("stroke",False)),RET(True))
    fn("swap","list i j",let("tmp",get(V("list"),V("i"))),
       put(V("list"),V("i"),get(V("list"),V("j"))),put(V("list"),V("j"),V("tmp")))
    fn("newFrame","duplicate",IF(OR(ge(Len(frames),12),lt(cap,mul(words,Len(layers),add(Len(frames),1)))),
       set_("note","无法添加：帧数或工程容量到达上限"),RET(False)),C("checkpoint"),
       let("f",C("cloneFrame",current)),IF(NOT(V("duplicate")),let("ps",get(V("f"),"planes")),
          EACH("i",Len(layers),put(V("ps"),V("i"),op("fill",words,0)))),
       push(frames,V("f")),set_("frameIndex",sub(Len(frames),1)),C("render"),RET(True))
    H("init",C("refresh"))
    H("ink",IF(NOT(S("previewing")),let("es",A("events")),
               EACH("i",Min(32,Len(V("es"))),C("pointer",get(V("es"),V("i"))))))
    H("tool",set_("tool",A("value")),set_("stroke",False))
    H("color",set_("selected",clamp(A("index"),1,Len(pal))),set_("tool","pen"))
    H("grid",set_("grid",NOT(S("grid"))))
    H("onion",set_("onion",NOT(S("onion"))),C("render"))
    H("zoom",C("zoomAt",floor(div(S("viewN"),2)),floor(div(S("viewN"),2)),A("delta")))
    H("fit",set_("zoom",0),set_("viewX",0),set_("viewY",0),C("viewport"),C("render"))
    H("undo",IF(ge(Len(S("undo")),1),C("remember",S("redo"),proj),C("restore",pop(S("undo"))),set_("note","已撤销")))
    H("redo",IF(ge(Len(S("redo")),1),C("remember",S("undo"),proj),C("restore",pop(S("redo"))),set_("note","已重做")))
    H("palette",C("checkpoint"),put(proj,"palette",C("cloneList",get(S("kits"),clamp(A("index"),0,2)))),
      C("refresh"),set_("note","已替换色板，可撤销"))
    H("selectLayer",set_("layerIndex",clamp(A("index"),0,sub(Len(layers),1))),set_("stroke",False))
    H("layerVisible",C("checkpoint"),let("l",get(layers,S("layerIndex"))),
      put(V("l"),"visible",NOT(get(V("l"),"visible"))),C("render"))
    H("moveLayer",let("a",S("layerIndex")),let("b",clamp(add(V("a"),A("delta")),0,sub(Len(layers),1))),
      IF(ne(V("a"),V("b")),C("checkpoint"),C("swap",layers,V("a"),V("b")),
         EACH("i",Len(frames),C("swap",get(get(frames,V("i")),"planes"),V("a"),V("b"))),
         set_("layerIndex",V("b")),C("render")))
    H("addLayer",BOTH(YES(lt(Len(layers),4),le(mul(words,add(Len(layers),1),Len(frames)),cap)),[
      C("checkpoint"),push(layers,M(name=add("图层 ",text(add(Len(layers),1))),opacity=255,visible=True)),
      EACH("i",Len(frames),push(get(get(frames,V("i")),"planes"),op("fill",words,0))),
      set_("layerIndex",sub(Len(layers),1)),C("render")],[set_("note","无法添加：工程容量到达上限")]))
    H("dropLayer",IF(ge(Len(layers),2),C("checkpoint"),
      put(proj,"layers",C("without",layers,S("layerIndex"))),
      EACH("i",Len(frames),let("f",get(frames,V("i"))),
        put(V("f"),"planes",C("without",get(V("f"),"planes"),S("layerIndex")))),
      set_("layerIndex",Min(S("layerIndex"),sub(Len(layers),1))),C("render")))
    H("selectFrame",set_("frameIndex",clamp(A("index"),0,sub(Len(frames),1))),set_("stroke",False),C("render"))
    H("addFrame",C("newFrame",False))
    H("dupFrame",C("newFrame",True))
    H("dropFrame",IF(ge(Len(frames),2),C("checkpoint"),put(proj,"frames",C("without",frames,S("frameIndex"))),
      set_("frameIndex",Min(S("frameIndex"),sub(Len(frames),1))),C("render")))
    H("duration",C("checkpoint"),put(current,"durationMs",clamp(add(get(current,"durationMs"),A("delta")),40,2000)))
    fn("compose","frame",let("out",op("fill",words,0)),EACH("i",mul(w,h),
      let("c",C("visibleColor",V("frame"),V("i"))),IF(ne(V("c"),0),C("write",V("out"),V("i"),V("c")))),
      RET(V("out")))
    fn("startPreview","",IF(YES(S("previewing"),ge(Len(frames),2)),let("list",L()),
       EACH("i",Len(frames),push(V("list"),M(durationMs=get(get(frames,V("i")),"durationMs"),plane=C("compose",V("i"))))),
       set_("previewToken",add(S("previewToken"),1)),
       set_("previewData",M(token=S("previewToken"),width=w,height=h,x=S("viewX"),y=S("viewY"),start=S("previewFrame"),frames=V("list")))))
    H("preview",set_("previewing",NOT(S("previewing"))),set_("previewFrame",S("frameIndex")),
      set_("previewData",None),set_("stroke",False),C("render"),C("startPreview"))
    H("previewStep",IF(S("previewing"),set_("previewData",None),
      set_("previewFrame",rem(add(S("previewFrame"),A("delta"),Len(frames)),Len(frames))),C("render")))
    H("play",C("startPreview"))
    H("replaceProject",C("checkpoint"),set_("zoom",0),set_("viewX",0),set_("viewY",0),
      C("restore",A("project")),set_("note","已打开项目"))
    H("newProject",let("n",clamp(A("size"),2,48)),C("checkpoint"),set_("zoom",0),set_("viewX",0),set_("viewY",0),
      C("restore",M(format="sunlogin-pixel-project",version=1,width=V("n"),height=V("n"),
       palette=C("cloneList",get(S("kits"),0)),layers=L(M(name="墨迹",opacity=255,visible=True)),
       frames=L(M(durationMs=160,planes=L(op("fill",floor(div(add(mul(V("n"),V("n")),6),7)),0)))))),
      set_("note","已新建空白画布"))
    state=dict(project=seed_project(),kits=KIT,pow=[16**i for i in range(7)],frameIndex=0,layerIndex=0,selected=7,
               tool="pen",zoom=0,viewX=0,viewY=0,viewN=16,previewing=False,previewFrame=0,previewData=None,previewToken=0,
               grid=False,onion=False,stroke=False,strokeSaved=False,px=0,py=0,cells=[],displayPalette={},undo=[],redo=[],
               note="准备就绪 · 原创「微光」练习画")
    return dict(state=state, handlers=handlers, functions=fns)


def node(kind, key=None, **kw):
    return dict(type=kind, **({"id": key} if key else {}), **kw)

def lab(value, size=14, color="#CADDDF", bold=False, key=None):
    return node("label", key, text=value, size=size, color=color, bold=bold)

def group(kind, children, gap=5, **kw):
    return node(kind, gap=gap, children=children, **kw)

def btn(key, title, action=None, args=None, **kw):
    props=dict(text=title, compact=True, size=14, color="#E2F2EF", background="#223647",
               borderColor="#345262", selectedColor="#13212A", selectedBackground="#6CE5C0",
               selectedBorderColor="#86F5D5", **kw)
    if action: props["action"]=action
    if args: props["args"]=args
    return node("button",key,**props)

def row(children,gap=5): return group("row",children,gap)
def wrap(children,gap=4): return group("wrap",children,gap,align="start")
def grid(children,n,gap=4): return group("grid",children,gap,columns=n)
def column(children,gap=7): return group("column",children,gap)
def card(child): return node("panel",child=child,padding=10,radius=12,background="#102231",borderColor="#284453")
def section(title,desc): return [lab(title,16,"#73E0BE",True),lab(desc,12,"#ABC2C8")]

def compile_layout():
    ready=NOT(S("previewing"))
    title=column([
        lab("LUMEN  /  像素工坊",30,"#E9FBF6",True),
        lab("PIXEL STUDIO   /   逐格编辑  ·  本地工程   ·   透明 PNG",12,"#7DDFC5",True),
    ],0)
    tools=grid([
      btn("pen","画笔","tool",{"value":"pen"},selected=eq(S("tool"),"pen"),enabled=ready),
      btn("erase","橡皮","tool",{"value":"erase"},selected=eq(S("tool"),"erase"),enabled=ready),
      btn("sample","吸管","tool",{"value":"sample"},selected=eq(S("tool"),"sample"),enabled=ready),
      btn("pan","平移","tool",{"value":"pan"},selected=eq(S("tool"),"pan"),enabled=ready),
      btn("undo","撤销","undo",enabled=YES(ready,ge(Len(S("undo")),1))),
      btn("redo","重做","redo",enabled=YES(ready,ge(Len(S("redo")),1))),
      btn("grid","网格","grid",selected=S("grid")),
      btn("onion","洋葱皮","onion",selected=S("onion"),enabled=ready),
    ],4)
    board=node("canvas","pixelBoard",size="$viewN",rows="$viewN",maxSize=424,background="#0B1826",line="#6295A5",
               grid=S("grid"),cells="$cells",palette="$displayPalette",pointerAction="ink",enabled=ready,
               cellStyle="pixel",pixelPlayback="$previewData")
    controls=row([
      btn("zoom-in","放大","zoom",{"delta":-1},enabled=ready),
      btn("zoom-out","缩小","zoom",{"delta":1},enabled=ready),
      btn("fit","适合","fit",enabled=ready),
      lab(add("放大级 ",text(add(S("zoom"),1)), "  / 4"),12),
    ])
    canvas=column([tools,board,controls],5)
    circles=[btn(f"color{i}",str(i),"color",{"index":i},visible=ge(Len(pal),i),selected=eq(S("selected"),i),
         enabled=ready,swatch=choose(ge(Len(pal),i),get(pal,sub(Min(i,Len(pal)),1)),"#102231")) for i in range(1,16)]
    # These are standard button background props, not a new control; the palette
    # color remains obvious in themes with custom button defaults.
    for b in circles:
        b["background"]=b.pop("swatch")
        b["color"]="#13212A" if int(b["id"][5:]) in (5,6,7,8,12,13,14,15) else "#FFFFFF"
        b["selectedColor"]=b["color"]
        b["selectedBackground"]=b["background"]
        b["selectedBorderColor"]="#FFFFFF"
    color_panel=card(column(section("色板","吸管从当前画布取色") + [
      grid(circles,5,3),
      grid([btn("kit0","微光","palette",{"index":0},enabled=ready),btn("kit1","岩彩","palette",{"index":1},enabled=ready),
            btn("kit2","街机","palette",{"index":2},enabled=ready)],3,3),
    ],4))
    layer_tiles=[]
    for i in range(4):
        layer=get(layers,Min(i,sub(Len(layers),1)))
        layer_tiles.append(btn(f"layer{i}",add(choose(get(layer,"visible"),"●  ","○  "),get(layer,"name")),
          "selectLayer",{"index":i},visible=ge(Len(layers),i+1),selected=eq(S("layerIndex"),i),enabled=ready))
    layer_panel=card(column(section("图层","上层覆盖下层 · 最多 4 层") + [
      grid(layer_tiles,2,3),
      grid([btn("layer-add","＋","addLayer",enabled=YES(ready,lt(Len(layers),4))),
            btn("layer-show","显隐","layerVisible",enabled=ready),btn("layer-up","上移","moveLayer",{"delta":1},enabled=ready),
            btn("layer-down","下移","moveLayer",{"delta":-1},enabled=ready),
            btn("layer-drop","删除","dropLayer",enabled=YES(ready,ge(Len(layers),2)))],3,3),
    ],4))
    file_panel=card(column(section("工程","透明背景 / 保留分层") + [
      grid([btn("doc-new","新建",dialog="newProjectMenu",enabled=ready),
            btn("doc-open","打开",action="replaceProject",fileCommand="openProject",enabled=ready),
            btn("doc-save","保存",fileCommand="saveProject",fileData="$project",enabled=ready),
            btn("doc-png","当前帧 PNG",fileCommand="exportPng",fileData="$project",fileFrame="$frameIndex",enabled=ready),
            btn("doc-sheet","图集 PNG",fileCommand="exportAtlasPng",fileData="$project",enabled=ready),
            btn("doc-meta","帧表 JSON",fileCommand="exportAtlasMetadata",fileData="$project",enabled=ready)],2,4),
    ],4))
    sidebar=column([color_panel,layer_panel,file_panel],6)
    timeline=card(column([
      row([lab("时间轴",17,"#72E5BF",True),
           lab(choose(S("previewing"), choose(eq(S("previewData"),None),
                   add("手动预览 ",text(add(S("previewFrame"),1))," / ",text(Len(frames))), "循环预览 · 编辑帧保持不变"),
              add("帧 ",text(add(S("frameIndex"),1)), " / ",text(Len(frames)),"　·　",
                  text(get(current,"durationMs"))," ms")),13)]),
      grid([btn(f"frame{i}",str(i+1),"selectFrame",{"index":i},visible=ge(Len(frames),i+1),
                selected=eq(S("frameIndex"),i),enabled=ready) for i in range(12)],12,3),
      wrap([btn("frame-add","新帧","addFrame",enabled=YES(ready,lt(Len(frames),12))),
            btn("frame-dup","复制","dupFrame",enabled=YES(ready,lt(Len(frames),12))),
            btn("frame-drop","删除帧","dropFrame",enabled=YES(ready,ge(Len(frames),2))),
            btn("frame-fast","−40ms","duration",{"delta":-40},enabled=ready),
            btn("frame-slow","＋40ms","duration",{"delta":40},enabled=ready),
            btn("preview",choose(S("previewing"),"返回编辑","预览动画"),"preview",selected=S("previewing")),
            btn("play","播放","play",visible=YES(S("previewing"),ge(Len(frames),2))),
            btn("preview-back","上一帧","previewStep",{"delta":-1},visible=S("previewing")),
            btn("preview-forward","下一帧","previewStep",{"delta":1},visible=S("previewing"))]),
    ],4))
    status=lab(add(text(w)," × ",text(h)," px　·　",text(mul(words,Len(frames),Len(layers))),
                   " / 1500  容量　·　",S("note")),12,key="studio-status")
    main=column([title,group("split",[canvas,sidebar],10,sideWidth=224,breakpoint=560),timeline,status],8)
    new=column(section("新建空白画布","先保存已有工程。新建可以撤销。")+[
      grid([btn(f"new{i}",f"{i} × {i}","newProject",{"size":i},dismiss=True) for i in (8,16,24,32,48)],3),
      btn("new-cancel","取消",dismiss=True)])
    return dict(schemaVersion=3,id="lumen-pixel-studio",title="LUMEN · 像素工坊",script="main.json",
       pointerInput=True,projectFiles=True,background="#0A1723",chrome="#0D1B28",accent="#73E2BC",padding=10,
       presentation=dict(mode="workspace",aspectRatio="1:1",fit="contain",scrollable=False),
       root=main,dialogs={"newProjectMenu":new})


def compile_gallery():
    """Original starter artwork, all within the same public project codec."""
    def packed(values):
        return [sum(value << (4*j) for j,value in enumerate(values[i:i+7]))
                for i in range(0,len(values),7)]
    lantern=seed_project()
    ink=[int(c) if c.isdigit() else 0 for row in DEMO for c in row]
    lantern["frames"]=[]
    for phase in range(3):
        pixels=ink.copy()
        pixels[7*16+8]=7+phase
        pixels[(2+phase)*16+12]=5
        lantern["frames"].append(dict(durationMs=120+40*phase,planes=[packed(pixels)]))
    coast=dict(format="sunlogin-pixel-project",version=1,width=24,height=16,palette=KIT[1],
               layers=[dict(name="潮线",opacity=255,visible=True),dict(name="盐月",opacity=224,visible=True)],frames=[])
    for phase in range(5):
        sea=[0 if y<8 else (3+(x+phase*2+y*3)%3 if y<11 else (11+(x+y+phase)%3))
             for y in range(16) for x in range(24)]
        sky=[7 if (x-16)**2+(y-4)**2<=7 else (5 if (x,y) in ((3,4),(7,2),(18,1)) else 0)
             for y in range(16) for x in range(24)]
        coast["frames"].append(dict(durationMs=160,planes=[packed(sea),packed(sky)]))
    dense=seed_project(48,demo=False)
    dense["frames"][0]["planes"][0]=packed([2+(x+y)%2*11 for y in range(48) for x in range(48)])
    return {"微光灯笼.pixel.json":lantern,"海岸电波.pixel.json":coast,"四色棋盘.pixel.json":dense}


def main():
    gallery=HERE / "gallery"
    gallery.mkdir(exist_ok=True)
    for name, data in (("main.json",compile_logic()),("layout.json",compile_layout()),
                       *((f"gallery/{name}", value) for name,value in compile_gallery().items())):
        (HERE / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding="utf-8")


if __name__=="__main__":
    main()
