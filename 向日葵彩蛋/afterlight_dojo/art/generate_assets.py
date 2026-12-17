# Copyright (c) 2026 Oray Inc. All rights reserved.
# @author: xiafeng
# @date: 2026-12-17
# @fileName: generate_assets.py
# @description: 重新生成潮灯道场原创角色图集、场景和角色标记图。
"""Offline source art. Run with Pillow 11.3; the module itself needs no Python."""
from __future__ import annotations

import argparse
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

SCALE = 2
ROWS = ("idle", "walk", "air", "crouch", "guard", "dash", "light", "heavy", "pulse", "burst", "hit", "down")
PALETTES = {
    "rill": ("#101928", "#203B49", "#345C68", "#56A99C", "#A7F7D4", "#DFEDD4", "#735246", "#E2AC7C", "#F9BC6D"),
    "kestrel": ("#23192B", "#492F45", "#71404A", "#B95F42", "#F9B66D", "#F9D99E", "#67414A", "#C98769", "#7DD9C3"),
}


class Brush:
    def __init__(self, w, h, background=None, scale=SCALE):
        self.scale = scale
        self.img = Image.new("RGBA", (w * scale, h * scale), background or (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def pt(self, pos):
        return tuple(round(x * self.scale) for x in pos)

    def polygon(self, points, color):
        self.d.polygon([self.pt(p) for p in points], fill=color)

    def line(self, points, color, width=1):
        self.d.line([self.pt(p) for p in points], fill=color, width=max(1, int(width * self.scale)), joint="curve")

    def ellipse(self, box, color):
        self.d.ellipse(self.pt(box), fill=color)

    def rect(self, box, color, r=0):
        if r:
            self.d.rounded_rectangle(self.pt(box), radius=round(r * self.scale), fill=color)
        else:
            self.d.rectangle(self.pt(box), fill=color)

    def finish(self):
        if self.scale == 1:
            return self.img
        return self.img.resize((self.img.width // self.scale, self.img.height // self.scale), Image.Resampling.LANCZOS)


def limb(b, start, end, base, tip, width, outline, offset=0):
    ax, ay = start
    bx, by = end
    d = max(.1, math.hypot(bx - ax, by - ay))
    nx, ny = (ay - by) / d, (bx - ax) / d
    b.line((start, end), outline, width + 3.5)
    b.ellipse((bx-width/2-1, by-width/2-1, bx+width/2+1, by+width/2+1), outline)
    b.line((start, end), base, width)
    b.ellipse((bx-width/2, by-width/2, bx+width/2, by+width/2), base)
    b.line(((ax + nx * offset, ay + ny * offset), (bx + nx * offset, by + ny * offset)), tip, max(1, width * .19))


def pose(row, f):
    shift = (0, -1, 0, 1)[f]
    # Torso pitch, stance depth, forward glove reach, front boot, rear boot.
    values = {
        "idle": (shift, 0, 0, 0, 0),
        "walk": ((-1, 1, 2, 0)[f], 0, (5, -1, -4, 0)[f], (-9, -5, 8, 1)[f], (5, 9, -2, -5)[f]),
        "air": ((-2, 2, 5, 1)[f], (8, -5, -2, 3)[f], (-2, 11, 17, 6)[f], (0, -9, 8, 2)[f], (2, 4, -11, 3)[f]),
        "crouch": ((0, 3, 4, 3)[f], (12, 21, 24, 21)[f], (-4, 1, 2, 1)[f], (4, 10, 11, 10)[f], (-2, -4, -4, -4)[f]),
        "guard": ((1, -1, -2, -1)[f], (1, 3, 6, 3)[f], (-16, -14, -15, -13)[f], (1, 3, 3, 2)[f], (-1, -3, -3, -3)[f]),
        "dash": ((2, 11, 14, 7)[f], (1, 4, 7, 2)[f], (5, 18, 16, 5)[f], (5, 11, 14, 5)[f], (-8, -14, -8, 0)[f]),
        "light": ((-3, 6, 8, 1)[f], (2, 0, 1, 1)[f], (-12, 32, 28, 3)[f], (0, 8, 8, 3)[f], (-4, -2, -2, 0)[f]),
        "heavy": ((-10, 1, 12, 6)[f], (9, 3, 3, 6)[f], (-15, 10, 38, 17)[f], (-3, 4, 13, 10)[f], (-5, -8, -7, -2)[f]),
        "pulse": ((-5, -1, 8, 3)[f], (5, 3, 0, 2)[f], (-13, 2, 33, 13)[f], (1, 2, 11, 8)[f], (-5, -6, -3, -1)[f]),
        "burst": ((-4, 2, 13, 4)[f], (9, 5, 0, 5)[f], (-20, 15, 35, 4)[f], (-4, 1, 14, 6)[f], (-8, -10, -6, 0)[f]),
        "hit": ((-13, -16, -10, -6)[f], (2, 7, 5, 3)[f], (-19, -20, -15, -9)[f], (2, 4, 6, 2)[f], (-6, -8, -7, -4)[f]),
        "down": ((-13, -19, -23, -25)[f], (13, 29, 45, 48)[f], (-25, -23, -7, -1)[f], (2, 3, 6, 9)[f], (-6, -6, 0, 0)[f]),
    }
    return values[row]


def paint_head(b, x, y, p, kestrel):
    ink, shadow, _, main, light, linen, skin_dark, skin, _ = p
    b.ellipse((x-10, y-9, x+11, y+16), ink)
    b.polygon([(x-7,y-5),(x+7,y-5),(x+9,y+4),(x+14,y+7),(x+9,y+9),
               (x+7,y+13),(x-3,y+14),(x-8,y+8)], skin)
    b.polygon([(x-8,y+2),(x+1,y+4),(x+5,y+13),(x-4,y+14),(x-9,y+8)], skin_dark)
    if kestrel:
        b.polygon([(x-14,y+5),(x-14,y-5),(x-7,y-13),(x+4,y-13),(x+10,y-8),(x+13,y+2),
                   (x+8,y+6),(x+0,y+4),(x-4,y+9),(x-12,y+9)], ink)
        b.polygon([(x-12,y+3),(x-10,y-7),(x-4,y-11),(x+5,y-11),(x+9,y-6),(x+10,y+1),
                   (x+4,y+4),(x-4,y+1)], main)
        b.line([(x-12,y+2),(x-7,y-5),(x+6,y-5),(x+10,y+0)],light,2)
        b.rect((x-9,y-1,x+11,y+4), "#432C3B",2)
        b.line([(x-2,y+1),(x+9,y+1)],light,2)
        b.line([(x-10,y+9),(x-9,y+2)],linen,2)
    else:
        b.polygon([(x-11,y+7),(x-12,y-7),(x-6,y-14),(x+2,y-15),(x+9,y-12),(x+11,y-7),
                   (x+6,y-1),(x-1,y+1),(x-4,y+8)], ink)
        b.polygon([(x-10,y-5),(x-5,y-12),(x+0,y-12),(x+5,y-13),(x+9,y-10),(x+7,y-7),
                   (x-3,y-5),(x-7,y+0)], shadow)
        b.line([(x-10,y-3),(x-1,y-7),(x+8,y-6)],light,2)
        b.line([(x+5,y+2),(x+9,y+3)],ink,2)
        b.line([(x+6,y+1),(x+8,y+2)],linen,1)


def render_down(b, f, colors, name):
    ink, dark, mid, main, hi, pale, _, skin, sig = colors
    # Rolling back is a widening ground silhouette, not a flattened standing pose.
    fraction = (0, .45, .9, 1)[f]
    x = 53 - 24*fraction
    y = 58 + 40*fraction
    b.polygon([(x-10,y+8),(x+18,y-15),(x+36,y+4),(x+45,y+15),
               (x+30,y+20),(x+2,y+19),(x-12,y+14)],ink)
    b.polygon([(x-9,y+7),(x+18,y-13),(x+37,y+5),(x+40,y+13),(x+32,y+17),(x-2,y+16)],main)
    b.line([(x+5,y+10),(x+20,y-5),(x+31,y+6)],hi,3)
    limb(b,(x+33,y+10),(x+49,y+9),mid,dark,12,ink,-2)
    limb(b,(x+49,y+9),(x+66,y+11),dark,hi,10,ink,-3)
    b.line([(x+61,y+12),(x+75,y+13)],ink,7)
    b.line([(x+68,y+12),(x+76,y+11)],pale,3)
    b.ellipse((x-17,y+5,x-2,y+19),ink)
    b.ellipse((x-14,y+7,x-3,y+19),skin)
    b.polygon([(x-20,y+8),(x-14,y+5),(x-4,y+6),(x-4,y+9),(x-12,y+10)],main)
    b.line([(x-19,y+7),(x-6,y+6)],sig,2)
    limb(b,(x+4,y+9),(x+22,y+16),dark,hi,8,ink,-1)


def paint_fighter(name, row, frame):
    colors = PALETTES[name]
    ink, dark, mid, main, light, linen, skin_dark, skin, signal = colors
    kestrel = name == "kestrel"
    b = Brush(128, 128)
    if row == "down":
        render_down(b, frame, colors, name)
        return b.finish()
    pitch, crouch, reach, stride, back = pose(row, frame)
    x = 61 + pitch
    y = 49 + crouch + (2 if kestrel else 0)
    hip = (61+pitch*.48, 76 + crouch*.60)
    rear_foot = (47 + back, 113 - (6 if row == "air" else 0))
    fore_foot = (75 + stride, 113 - (12 if row == "air" and frame in (1,2) else 0))
    kick = not kestrel and row == "heavy" and frame in (1,2)
    if kick:
        fore_foot = ((87, 113)[frame-1], (78, 66)[frame-1])
    rear_knee = (49+back*.65, 93 + crouch*.28)
    fore_knee = (73+stride*.58, 91 + crouch*.26)
    if kick:
        fore_knee = ((80, 92)[frame-1], (74, 69)[frame-1])
    back_elbow = (x-15-(4 if kestrel else 0),y+21)
    back_hand = (x-1 if row in ("guard","burst") else x+5,y + (3 if row == "guard" else 15))
    tip_x = min(121, 88+reach + (2 if kestrel else 0))
    tip_y = y + (2 if row in ("light","guard","pulse") else 8)
    if row == "guard":
        tip_y -= 13
    if row == "heavy":
        tip_y += ((8, -24, 12, 16) if kestrel else (8, -4, 4, 12))[frame]
        if kick:
            tip_x -= (7, 27)[frame-1]
    if row == "hit":
        tip_y += 11
    elbow = (min(103, x + 13+max(0, reach)*.33), y + (9 if reach > 16 else 20))
    glove = (tip_x, tip_y)
    wide = 3 if kestrel else 0

    limb(b,hip,rear_knee,dark,mid,13+wide,ink,3)
    limb(b,rear_knee,rear_foot,dark,main,10+wide,ink,2)
    b.polygon([(rear_foot[0]-10,rear_foot[1]-4),(rear_foot[0]+7,rear_foot[1]-4),
               (rear_foot[0]+10,rear_foot[1]+1),(rear_foot[0]+8,rear_foot[1]+3),
               (rear_foot[0]-11,rear_foot[1]+3)],ink)
    b.line([(rear_foot[0]-8,rear_foot[1]+1),(rear_foot[0]+6,rear_foot[1]+1)],mid,2)
    limb(b,(x-8,y+3),back_elbow,dark,main,12+wide,ink,2)
    limb(b,back_elbow,back_hand,mid,signal,10+wide,ink,1)
    if kestrel:
        b.polygon([(x-13,y-7),(x-28,y+6),(x-23,y+31),(x-29,y+51),
                   (x-12,y+44),(x-4,y+9)],ink)
        b.polygon([(x-13,y-5),(x-26,y+7),(x-21,y+32),(x-24,y+47),
                   (x-12,y+40),(x-6,y+10)],mid)
        b.line([(x-24,y+8),(x-20,y+35),(x-23,y+46)],signal,2)
    else:
        trail = min(18,max(0, reach)*.39 + (3*math.sin(frame*math.pi/2)))
        b.polygon([(x-6,y-8),(x-15,y-5),(x-26-trail,y+8),(x-30-trail,y+22),
                   (x-29-trail,y+24),(x-21-trail,y+14),(x-13,y+5),(x+3,y-2)],ink)
        b.polygon([(x-10,y-5),(x-20,y+3),(x-30-trail,y+21),(x-20-trail,y+13),
                   (x-13,y+7),(x+1,y-2)],signal)
        b.line([(x-27-trail,y+19),(x-18,y+8),(x-9,y+1)],linen,1)

    limb(b,hip,fore_knee,mid,main,16+wide,ink,-2)
    limb(b,fore_knee,fore_foot,dark,light,11+wide,ink,-2)
    b.polygon([(fore_foot[0]-9,fore_foot[1]-7),(fore_foot[0]+3,fore_foot[1]-8),
               (fore_foot[0]+12,fore_foot[1]-2),(fore_foot[0]+13,fore_foot[1]+3),
               (fore_foot[0]-10,fore_foot[1]+3)],ink)
    b.polygon([(fore_foot[0]-6,fore_foot[1]-5),(fore_foot[0]+3,fore_foot[1]-6),
               (fore_foot[0]+10,fore_foot[1]-1),(fore_foot[0]+8,fore_foot[1]+1),
               (fore_foot[0]-6,fore_foot[1]+1)],main)
    b.line([(fore_foot[0]-7,fore_foot[1]+1),(fore_foot[0]+9,fore_foot[1]+1)],linen,2)

    hx, hy = hip
    b.polygon([(x-15-wide,y-7),(x+10+wide,y-9),(x+19+wide,y-2),(x+14,y+20),
               (hx+11,hy+8),(hx-13,hy+8),(x-15,y+12)],ink)
    b.polygon([(x-12-wide,y-5),(x+10+wide,y-7),(x+17+wide,y-1),(x+11,y+19),
               (hx+8,hy+6),(hx-10,hy+6),(x-12,y+10)],main)
    b.polygon([(x-13,y-2),(x-3,y+5),(x+0,y+14),(hx-1,hy+6),(hx-10,hy+5)],
              mid)
    if kestrel:
        b.polygon([(x-11,y-5),(x+13,y-5),(x+16,y+1),(x+5,y+7),(x-7,y+5)], light)
        b.line([(x-6,y+4),(x+7,y+5),(x+6,y+12)],linen,2)
        b.ellipse((x-4,y+7,x+5,y+16),ink)
        b.ellipse((x-2,y+9,x+3,y+14),signal)
    else:
        b.line([(x-7,y+3),(x-1,y+7),(x+11,y-1)],linen,2)
        b.line([(x-8,y+12),(x+4,y+16),(x+9,y+13)],light,2)
        b.polygon([(x+7,y+6),(x+11,y+5),(x+12,y+8),(x+8,y+11)],signal)
    b.line([(hx-10,hy-1),(hx+9,hy-1)],dark,4)
    b.rect((hx-2,hy-2,hx+2,hy+1),linen,1)

    paint_head(b,x+4,y-12,colors,kestrel)
    limb(b,(x+8,y+4),elbow,mid,light,13+wide,ink,-2)
    limb(b,elbow,glove,main,linen,10+wide,ink,-2)
    gx, gy = glove
    b.ellipse((gx-6,gy-6,min(gx+6,127),gy+6),ink)
    b.ellipse((gx-4,gy-4,min(gx+4,126),gy+4),light if kestrel else skin)
    b.line([(gx-2,gy-3),(min(gx+3,125),gy-3)],linen,1)
    return b.finish()


def paint_stage():
    w, h = 768, 432
    b = Brush(w, h, "#141D31", scale=1)
    rng = random.Random(38407)
    # Soft horizon, clear small moon. Painterly line patterns are deterministic.
    for y in range(h):
        k = y / h
        color = tuple(int(a+(c-a)*k) for a,c in zip((14,23,47),(70,106,126)))
        b.line([(0,y),(w,y)], color)
    for x, y, visibility in [(229,88,100),(328,37,120),(503,32,140),(451,59,130)]:
        b.ellipse((x-1,y-1,x+1,y+1),(visibility,visibility+23,visibility+28,255))
    wisps = Brush(w,h,scale=1)
    for _ in range(46):
        x = rng.randrange(-25,w)
        y = rng.randrange(47,217)
        wisps.line([(x,y),(x+rng.randrange(9,80),y-rng.randrange(0,4))],(143,175,177,rng.randrange(18,48)),1)
    b.img.alpha_composite(wisps.img.filter(ImageFilter.GaussianBlur(1.3)))
    moon = Brush(w,h,scale=1)
    moon.ellipse((451,52,553,154),(255,175,120,90))
    b.img.alpha_composite(moon.img.filter(ImageFilter.GaussianBlur(22)))
    b.ellipse((473,65,535,127),"#C58E81")
    b.ellipse((474,65,535,124),"#F0AE88")
    for i in range(16):
        x = 480 + rng.randrange(44)
        y = 77+rng.randrange(40)
        if (x-504)**2 + (y-96)**2 < 25**2:
            b.line([(x,y),(x+3,y)],"#E6A08D")
    b.polygon([(0,231),(52,176),(114,127),(147,161),(173,146),(240,210),(284,181),(319,196),
               (407,153),(463,191),(518,186),(585,151),(624,166),(661,153),(768,213),(768,298),(0,298)],"#283C5A")
    b.polygon([(0,259),(46,201),(105,190),(153,219),(215,190),(276,229),(339,218),(402,235),
               (481,202),(531,233),(594,207),(660,206),(712,229),(768,215),(768,311),(0,311)],"#304F66")
    b.rect((0,245,w,354),"#284B60")
    for _ in range(150):
        y = rng.randrange(247,343)
        x = rng.randrange(w)
        b.line([(x,y),(x+rng.randrange(3,41),y)],rng.choice(("#31586A","#365C71","#3A6678","#2C5365")),1)
    city = [(40,227,64,266),(79,213,105,258),(125,231,154,264),(299,208,327,251),
            (333,225,359,254),(619,220,642,260),(648,180,671,252),(674,212,706,257)]
    for x,y,x2,bot in city:
        b.rect((x,y,x2,bot),"#1C344D")
        b.line([(x-4,y+2),(x+5,y-2),(x2-4,y-2),(x2+4,y+2)],"#243A53",3)
        for nx in range(x+5,x2-2,6):
            for ny in range(y+6,bot-2,9):
                if rng.random()>.48: b.rect((nx,ny,nx+2,ny+2),rng.choice(("#A66D59","#D19C70","#3D7180")))
    # Riverside guard rail, darker silhouettes retained behind the players.
    b.rect((0,292,768,320),"#213447")
    b.line([(0,292),(768,292)],"#A46460",2)
    b.line([(0,304),(768,304)],"#4A6070",2)
    for x in range(9,768,43):
        b.rect((x,292,x+4,325),"#172437")
        b.line([(x+1,295),(x+1,322)],"#595663",1)
        b.rect((x-1,290,x+5,293),"#7A6A69",1)
    # Terrace foundation. The central seam is the gameplay feet line (y=358).
    b.polygon([(0,328),(768,328),(768,432),(0,432)],"#243C50")
    b.rect((0,325,768,331),"#293D4E")
    for y, c in [(332,"#395462"),(344,"#425666"),(357,"#809399"),(358,"#314C59"),(373,"#526E77"),
                 (394,"#48616D"),(425,"#314A59")]:
        b.line([(0,y),(768,y)],c)
    for x in range(-240,1000,74):
        near = 384+(x-384)*.57
        b.line([(near,330),(x,431)],"#324A57")
    for _ in range(270):
        x,y = rng.randrange(768),rng.randrange(334,431)
        b.line([(x,y),(x+rng.randrange(1,7),y)],rng.choice(("#2A4152","#294455","#3B5764","#304B59")))
    b.polygon([(0,391),(768,391),(768,432),(0,432)],"#213446")
    for x in range(-180,970,107):
        b.line([(384+(x-384)*.78,392),(x,430)],"#375361",2)
    b.line([(0,392),(766,392)],"#7B8A83",1)
    b.line([(0,396),(766,396)],"#4F7072",1)
    # Two asymmetric lamp gates frame the action. Thin glow on the terrace only.
    lamps=Brush(w,h,scale=1)
    for x, y, c in [(61,230,(255,156,90,81)),(708,217,(99,235,217,89))]:
        lamps.ellipse((x-33,y-44,x+34,y+54),c)
        lamps.ellipse((x-27,337,x+27,364),c)
    b.img.alpha_composite(lamps.img.filter(ImageFilter.GaussianBlur(15)))
    for x,y,main,edge in [(61,222,"#F0B56D","#985854"),(708,209,"#88E9D6","#4F909B")]:
        b.polygon([(x-31,359),(x-17,343),(x+32,351),(x+33,358),(x-16,368)],"#1B2838")
        b.rect((x-5,y-17,x+4,349),"#17273B")
        b.line([(x-3,y-14),(x-3,343)],edge,1)
        b.rect((x-15,344,x+14,350),"#1B2B3D",2)
        b.rect((x-19,y-14,x+18,y-9),"#18283A",2)
        b.polygon([(x-19,y-14),(x-6,y-23),(x+10,y-23),(x+18,y-13)],"#51636C")
        b.rect((x-12,y-8,x+12,y+14),edge,2)
        b.rect((x-9,y-5,x+9,y+10),main,1)
        for dx in (-7,0,7): b.line([(x+dx,y-7),(x+dx,y+13)],"#334855")
        b.line([(x-9,y+6),(x+8,y+6)],"#334855")
        b.line([(x-17,y+15),(x+16,y+15)],"#16263B",3)
    for x,y in [(27,303),(733,299),(48,377),(721,375)]:
        b.rect((x-5,y,x+6,y+11),"#172B3D")
        for n in range(7):
            lx=x+rng.randrange(-14,14); ly=y-rng.randrange(7,27)
            b.line([(x,y+1),(lx,ly)],rng.choice(("#428780","#566B67","#456F71")),2)
    return b.finish().convert("RGB")


def export(directory):
    directory.mkdir(parents=True,exist_ok=True)
    for name in ("rill","kestrel"):
        atlas=Image.new("RGBA",(512,1536))
        for i,row in enumerate(ROWS):
            for f in range(4):
                atlas.alpha_composite(paint_fighter(name,row,f),(f*128,i*128))
        atlas.save(directory / (name+"_atlas.png"), optimize=True)
    paint_stage().save(directory / "afterlight_stage.png", optimize=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1])
    export(parser.parse_args().output)
