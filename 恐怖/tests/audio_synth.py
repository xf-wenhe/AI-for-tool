"""Stillwater Signal | original procedural field recordings and foley.

Run python tests/audio_synth.py to resynthesise; --check reads only the printed WAVs.
Requires NumPy. Each cue has an independent seed. No samples or third-party soundbanks.
"""
from __future__ import annotations

import argparse
import hashlib
import io
from pathlib import Path
import wave

import numpy as np

OUT = Path(__file__).resolve().parent.parent / "assets" / "audio"
RATE = 24000
TAU = np.pi * 2
BEDS = dict(tide=23.04, rain=17.0, ward=19.2, spool=15.36, turbine=11.25,
            beacon=18.225, signal=26.25, pulse=5.12, strain=9.8)
FOLEY = dict(lamp=.3, hide=1.1, save=1.9, caught=2.7, advance=3.7, end=6.5, start=2.8,
             menu=.47, inspect=.68, switch=.82, locked=.6, radio=2.74, alarm=1.9,
             clue=1.3, rescue=3.8, machinery=3.4, chime=3.2, exit=2.25, listen=2.5,
             chase=2.3, lost=3.45, hull=4.8, drain=2.6, carriage=3.15, knock=2.1,
             insulator=3.7, valve=1.86, hiss=2.34, breath=1.4, latch=.56)
for material in ("wet", "tile", "grate"):
    for take in range(1, 4):
        FOLEY[f"{material}{take}"] = .50


def rms(samples):
    return float(np.sqrt(np.mean(samples ** 2)))


def db(v):
    return 20 * np.log10(max(1e-8, v))


def noise(rng, n, lo, hi):
    """Gaussian noise on a circle. Soft fourth-order shoulders avoid ringing."""
    f = np.fft.rfftfreq(n, 1 / RATE)
    shape = 1 / np.sqrt((1 + (lo / (f + .001)) ** 8) * (1 + (f / hi) ** 8))
    phase = rng.standard_normal(len(f)) + 1j * rng.standard_normal(len(f))
    phase[0] = 0
    x = np.fft.irfft(shape * phase, n)
    return x / rms(x)


def render_field(name, duration, rng):
    # Integer Fourier bins for ALL carriers, texture, phase warps and modulators.
    # The few local Foley overdubs wrap modulo n rather than getting cut off.
    n = round(duration * RATE)
    t = np.arange(n) * TAU / n
    m, s = np.zeros(n), np.zeros(n)

    def tone(freq, mod=0, phase=0):
        return np.sin(t * round(freq * duration) + mod + phase)

    def env(cycles, phase=0):
        return .5 + .5 * np.sin(t * cycles + phase)

    def bed(lo, hi, level, width=.4):
        m[:] += noise(rng, n, lo, hi) * level
        if width:
            s[:] += noise(rng, n, lo, hi) * level * width

    def drop(when, pitch, level, length=.1, pan=0, bend=0, rise=.002):
        u = np.arange(round(RATE * length * 8)) / RATE
        ix = (int(when * RATE) + np.arange(len(u))) % n
        phase = pitch * (u - bend * length * (1 - np.exp(-u / length)))
        x = level * np.sin(TAU * phase) * np.exp(-u / length) * (1 - np.exp(-u / rise))
        np.add.at(m, ix, x)
        np.add.at(s, ix, x * pan)

    if name == "tide":
        crest = .18 + .56 * env(3) ** 1.6 + .34 * env(5, 2) * env(2, 1)
        bed(32, 102, .46 + .4 * env(2), .08)
        bed(92, 310, crest * .75)
        bed(350, 1150, .24 * crest * env(4, -1.3), .73)
        bed(1300, 5200, .096 * crest, .86)
        # Submerged foghorn beating against a resonant pipe.
        m += (tone(73.4) + .34 * tone(146.6) + .23 * tone(148.1)) * env(1, -1.3)**16 * .54
        s += .19 * env(1, -.86)**13 * tone(147, .13 * np.sin(t * 3))
    elif name == "rain":
        gust = .4 + .48 * env(3, .9) + .12 * env(9)
        bed(64, 420, gust, .45)
        bed(310, 2190, gust * .44, .68)
        bed(1820, 7800, .17 + gust * .12, .82)
        for _ in range(335):
            drop(rng.uniform(0, duration), rng.uniform(960, 4500), rng.uniform(.2, 1.6),
                 rng.uniform(.004, .021), rng.uniform(-1, 1), rng.uniform(.04, .27))
    elif name == "ward":
        drift = np.sin(t * 2) * .9
        bed(140, 395, .49, .46)
        bed(430, 1900, .08 + env(5)**2 * .11)
        m += tone(49.97, drift) * .85 + tone(99.96, drift) * .36
        m += tone(201, np.sin(t * 91) * .16) * env(2) * .17
        s += tone(100.47, -drift) * .24
        for when in (1.17, 6.24, 6.49, 11.71, 15.56, 16.68):
            drop(when, rng.uniform(490, 790), 1.12, .083, rng.uniform(-.62, .78), .37)
            drop(when + .07, 249, .48, .23, .27)
    elif name == "spool":
        wobble = np.sin(4 * t + np.sin(3 * t)) * 2.3
        bed(44, 212, .37)
        bed(570, 2950, .09 + .095 * env(4), .66)
        m += (.74 * tone(96, wobble) + .31 * tone(192.1, 1.7 * wobble)) * (.35 + env(2) * .6)
        s += tone(217, wobble) * .12 * env(3)
        for i in range(22):
            drop((i + .03 * np.sin(i)) * duration / 22, 873, .89, .012, -.38)
        # A trace of the game's motif leaking through the tape.
        for when, freq in ((3.2, 146.8), (4.4, 155.6), (5.15, 220)):
            drop(when, freq, .56, .82, .61, -.013, .17)
    elif name == "turbine":
        drive = .51 + .35 * env(17, .76) + .14 * env(11)
        bed(55, 184, drive * .6, .15)
        bed(260, 760, .14 + drive * .24, .54)
        bed(1440, 3260, .13 * env(3) ** 5, .61)
        m += (tone(48.22) + .43 * tone(96.5) + .38 * tone(144.67)) * drive
        s += tone(96.1) * drive * .25
        for i in range(17):
            drop(i * duration / 17, 91, 2, .095, -.26, -.18)
            drop((i + .49) * duration / 17, 352, .62, .047, .33)
    elif name == "beacon":
        gust = .23 + .44 * env(2) + .34 * env(3, 2.5)
        bed(38, 220, gust, .45)
        bed(217, 680, gust * .45, .71)
        bed(660, 3100, gust * .15, .75)
        wire = tone(439.7, 41 * np.sin(4 * t) + 15 * np.sin(17 * t))
        m += .26 * wire * env(3, 1.6)**4
        s += .14 * wire * env(3, 1.6)**3 * np.sin(t)
        for i in range(3):
            drop(.3 + 6.075 * i, 96, .68, .56, .34, .02, .09)
    elif name == "signal":
        m += .4 * tone(73.42) + .17 * tone(110.23, .72 * np.sin(t * 4))
        s += .095 * tone(109.98) * env(2)
        bed(46, 125, .22, .35)
        bed(200, 1260, .041, .76)
        # Three real calls and a fourth reply, late and under pitch.
        for when, freq, pan in ((1, 293.66, -.36), (2.42, 311.13, .08),
                                (3.26, 220, .42), (7.03, 213, -.14),
                                (14.3, 146.83, -.24), (15.72, 155.56, .19),
                                (16.56, 220, .36), (20.38, 219.07, -.57)):
            for ratio, gain, decay in ((1, 1.24, 1.27), (2.008, .24, .9), (2.853, .13, .58)):
                drop(when, freq * ratio, gain, decay, pan, .003, .032)
                drop(when + .27, freq * ratio * .996, .31 * gain, decay, -pan, 0, .11)
    elif name == "pulse":
        bed(61, 165, .069, 0)
        for when in (0, .833, 1.72, 2.581, 3.413, 4.239):
            drop(when, 51, 1.18, .091, 0, -.85, .011)
            drop(when + .175, 62, .83, .06, 0, -.52, .009)
        return m
    elif name == "strain":
        bed(49, 120, .3 + .18 * env(4), .32)
        bed(340, 1190, .059 + .12 * env(3)**4, .52)
        m += .61 * tone(74, 2 * np.sin(7 * t)) + .45 * tone(78.1)
        m += .35 * env(2) * tone(311.1, 3 * np.sin(4 * t))
        s += .2 * env(4, .62) * tone(305, 3 * np.sin(3 * t))
    else:
        raise ValueError(name)
    return np.column_stack((m + s, m - s))


def render_foley(name, duration, rng):
    n = round(duration * RATE)
    y = np.zeros(n)
    room = .14

    def layer(at, decay, level, freq, rise=.002, bend=0, mod=0):
        offset = round(at * RATE)
        size = min(n - offset, round((9 * decay + rise) * RATE))
        if size <= 0:
            return
        t = np.arange(size) / RATE
        if isinstance(freq, tuple):
            x = noise(rng, size, *freq)
        else:
            phase = freq * (t + bend * decay * (1 - np.exp(-t / decay)))
            x = np.sin(TAU * phase + mod * np.sin(TAU * t * 27.06))
        env = (1 - np.exp(-t / rise)) * np.exp(-t / decay)
        y[offset:offset + size] += x * env * level

    def tick(at, level=1, freq=1240):
        layer(at, .005, level, (720, 3700), .00024)
        layer(at, .016, level * .63, freq, .0003, .09)
        layer(at, .024, level * .61, freq * .32, .00036, .13)

    def strike(at, freq, decay=.4, gain=1):
        for ratio, weight, length in ((1, 1, 1), (1.006, .48, .68), (2.31, .28, .42),
                                       (3.15, .13, .35), (4.3, .069, .28)):
            layer(at, decay * length, gain * weight, ratio * freq, .004, .005)
        layer(at, .023, gain * .11, (720, 2450))

    def breath(at, scale, gain):
        for lo, hi, amount in ((104, 401, .52), (592, 953, .56), (1320, 2350, .25)):
            layer(at, scale * .32, amount * gain, (lo, hi), scale * .135)

    def step(at, gain, pitch):
        layer(at, .043, gain, 66 * pitch, .006, .94)
        layer(at, .048, gain * .48, (59, 205), .004)
        layer(at + .063, .045, gain * .7, (160, 410), .006)
        layer(at + .052, .037, gain * .26, (550, 2610), .008)

    if name[:-1] in ("tile", "grate", "wet"):
        pitch = rng.uniform(.88, 1.12)
        step(.007, 1, pitch)
        layer(.038, .057, .15, (368, 1220), .011)
        if name.startswith("wet"):
            layer(.035, .051, .28, (710, 3260), .013)
            for _ in range(18):
                layer(rng.uniform(.057, .189), .009, .13, rng.uniform(607, 2180), .001, -.24)
        elif name.startswith("tile"):
            layer(.055, .019, .17, (2190, 5210))
            layer(.072, .049, .31, 217 * pitch, .005, .08)
        else:
            for f in (123, 228, 369, 703):
                layer(.018, .076, .22, f * pitch, .003)
            tick(.129, .21, 710)
        room = .069
    elif name in ("lamp", "menu", "latch"):
        tick(.01, .86, 983)
        tick(.064, 1, 619)
        if name == "menu":
            layer(.08, .077, .57, 440, .005, -.005)
        if name == "latch":
            layer(.084, .085, 1.45, 149, .005, .46)
            tick(.17, .81, 444)
    elif name == "hide":
        layer(.01, .17, .56, (165, 1312), .06)
        layer(.11, .12, .36, 177, .036, .12, .23)
        step(.317, .81, .79)
        tick(.37, .58, 525)
        breath(.36, .58, .87)
    elif name in ("save", "clue", "chime"):
        tick(.023, .51, 872)
        if name == "save":
            strike(.068, 220, .33, .55)
            strike(.22, 293.66, .38, .52)
        elif name == "clue":
            layer(.011, .076, .52, (414, 2700), .021)
            strike(.07, 440, .23, .66)
        else:
            for at, freq in ((.06, 293.66), (.39, 311.13), (.61, 220), (1.54, 216.88)):
                strike(at, freq, .47, .56)
        room = .29
    elif name in ("start", "advance", "end", "rescue"):
        notes = {
            "start": (146.83, 155.56, 110), "advance": (146.83, 155.56, 220, 294),
            "end": (293.66, 311.13, 220, 146.83, 110), "rescue": (220, 261.63, 293.66),
        }[name]
        for i, f in enumerate(notes):
            at = (.87 if name == "end" else .39) * i + .06
            strike(at, f, .77 if name == "end" else .54, .84 - .06 * i)
            layer(at, .61, .62, f / 2, .081, .013)
        layer(.017, duration / 4, .22, (48, 145), .41)
        if name == "rescue":
            breath(.01, .72, .28)
            breath(1.55, 1.41, .43)
        room = .42
    elif name == "inspect":
        for i in range(5):
            layer(.026 * i, .064, .37, (570, 3820), .016)
        tick(.21, .43, 418)
    elif name == "switch":
        tick(.011, .88, 716)
        tick(.094, .94, 490)
        strike(.127, 97, .11, .75)
        layer(.129, .12, .63, (80, 320))
        layer(.159, .15, .42, 199, .019, -.17)
    elif name == "locked":
        for at in (.025, .147, .24):
            tick(at, 1, 549)
            layer(at, .042, .92, 132, .002, .12)
        layer(.19, .037, .42, (161, 720))
    elif name == "radio":
        tick(.006)
        layer(.023, .81, .22, (490, 2740), .013)
        for at, hz, width in ((.17, 621, .16), (.46, 622, .12), (.81, 465, .27),
                              (1.37, 592, .13), (1.66, 598, .14), (1.92, 443, .12)):
            layer(at, width, .48, hz, .008, -.006, .13)
            layer(at, width, .17, (602, 1970), .009)
        for at in (.087, .32, .77, 1.25, 1.67, 2.14, 2.27):
            layer(at, .022, .34, (1200, 3720), .002)
        tick(2.37, .52)
        y = np.tanh(y * 1.6)
        room = .055
    elif name == "alarm":
        for at in (.02, .48, .94):
            layer(at, .156, .57, 349, .014, .028)
            layer(at, .126, .22, 698, .021, .028)
            layer(at, .103, .22, 352, .012)
        room = .21
    elif name in ("machinery", "exit", "valve"):
        tick(.015, .74, 456)
        step(.087, .86, .91)
        for i in range(10):
            at = .17 + i * duration / 18
            tick(at, .3 + .021 * i, 773 - i * 15)
            layer(at, .053, .48, 122 + i * 3, .009, -.03)
        layer(.09, duration / 3, .38, (99, 401), .12)
        if name == "machinery":
            for f in (52, 104, 156, 261):
                layer(.09, .88, .47, f, .16, -.38)
            layer(.89, .37, .26, (740, 2950), .06)
        elif name == "valve":
            layer(.03, .57, .25, 365, .09, -.29, .58)
            layer(.64, .24, .36, (1300, 3740), .06)
        else:
            layer(.021, .48, .52, 115, .07, .61, .27)
            step(1.36, 1.1, .75)
            tick(1.478, .58)
        room = .27
    elif name in ("listen", "chase", "lost", "caught"):
        # The mimic answers its own three clicks, each slightly less human.
        for at, f in ((.017, 674), (.144, 590), (.296, 428)):
            tick(at, .49, f)
            layer(at, .076, .69, f / 4, .002, .16)
        if name == "listen":
            breath(.36, 1.13, .81)
            layer(.64, .37, .34, 216, .15, -.14, .54)
            tick(1.56, .29, 541)
            tick(1.701, .21, 483)
        elif name == "lost":
            for i in range(4):
                step(.43 + i * .45, .94 * .69 ** i, .76)
            breath(.16, 1.53, .51)
        else:
            breath(.044, 1.27, .84)
            for f in (59, 113, 169, 226, 283, 455):
                layer(.12, .52, .43, f, .063, -.52 if name == "chase" else .66, .7)
            if name == "caught":
                layer(.63, .42, 1.31, 47, .02, .86)
                layer(.64, .25, .69, (51, 199))
                tick(1.54, .27, 408)
            else:
                step(.47, 1.1, .7)
                step(.78, .94, .79)
                step(1.08, .87, .69)
        room = .34
    elif name in ("hull", "drain", "carriage", "knock", "insulator"):
        if name == "hull":
            for f in (71, 99, 164, 246):
                layer(.1, .84, .36, f, .27, .096, .17)
            layer(.3, .9, .45, (42, 169), .29)
        elif name == "drain":
            for at in (.04, .21, 1.17, 1.6):
                layer(at, .079, .53, rng.uniform(427, 689), .004, -.49)
                layer(at, .072, .42, (178, 697))
        elif name == "carriage":
            for i in range(7):
                tick(.021 + .29 * i, .24, 610 - i * 20)
            layer(.03, .67, .17, (106, 333), .17)
            layer(.49, .42, .16, 378, .22, -.14, .39)
        elif name == "knock":
            for at in (.035, .195, .79):
                strike(at, 96, .138, .74)
                layer(at, .035, .59, (70, 275))
        else:
            for i in range(3):
                strike(.21 + .14 * i, 146.83 * (i + 1), .69, .51)
            layer(.06, .71, .16, (317, 1038), .31)
        room = .52
    elif name == "breath":
        breath(.013, .41, .77)
        breath(.52, .53, .84)
    elif name == "hiss":
        layer(.011, .45, .26, (530, 2780), .081)
        layer(.063, .76, .43, (211, 641), .076)
    else:
        raise ValueError(name)

    # Early reflections, then a diffuse, dark metal chamber tail.
    length = min(n, round(RATE * min(1.3, duration * .59)))
    u = np.arange(length) / RATE
    ir = noise(rng, length, 69, 2710) * np.exp(-u * 5.8 / length * RATE)
    ir *= np.clip((u - .032) * 52, 0, 1)
    ir *= .55 / np.linalg.norm(ir)
    for delay, gain in ((.018, .67), (.039, -.31), (.065, .46), (.087, .25)):
        ir[round(delay * RATE)] += gain
    size = 1 << ((n + length - 1).bit_length())
    echo = np.fft.irfft(np.fft.rfft(y, size) * np.fft.rfft(ir, size), size)[:n]
    y += room * echo
    fade = np.sin(np.linspace(0, np.pi / 2, min(n // 4, round(.095 * RATE)))) ** 2
    y[-len(fade):] *= fade[::-1]
    y[:36] *= np.sin(np.linspace(0, np.pi / 2, 36)) ** 2
    return y


def generate(name, duration):
    rng = np.random.default_rng(int(hashlib.sha256(name.encode()).hexdigest()[:16], 16))
    bed = name in BEDS
    x = (render_field if bed else render_foley)(name, duration, rng)
    if bed:
        x -= np.mean(x, axis=0)
        # Preserve the periodic signal and place the splice at a flat stereo point.
        jump = np.abs(x - np.roll(x, 1, axis=0))
        cut = np.argmin(jump if x.ndim == 1 else np.max(jump, axis=1))
        x = np.roll(x, -int(cut), axis=0)
    level = rms(x)
    if not bed:
        # Match perceived active levels rather than late reflections and empty tails.
        frames = x[:len(x) // 1200 * 1200].reshape((-1, 1200))
        band = np.sqrt(np.mean(frames * frames, axis=1))
        level = rms(band[band > np.max(band) * .12])
    x = np.tanh(x / level * (.0795 if bed else .14))
    x *= min(1, (.52 if bed else .56) / np.max(np.abs(x)))
    pcm = np.rint(x * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1 if pcm.ndim == 1 else 2)
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(pcm.tobytes())
    path = OUT / (name + ".wav")
    if not path.exists() or path.read_bytes() != buf.getvalue():
        path.write_bytes(buf.getvalue())


def verify(name, duration):
    path = OUT / (name + ".wav")
    with wave.open(str(path), "rb") as wav:
        n = wav.getnframes()
        assert wav.getframerate() == RATE and wav.getsampwidth() == 2
        assert n == round(duration * RATE)
        channels = wav.getnchannels()
        assert channels == (2 if name in BEDS and name != "pulse" else 1)
        pcm = np.frombuffer(wav.readframes(n), dtype="<i2").reshape(n, channels)
    x = pcm.astype(np.float64) / 32768
    peak = db(np.max(np.abs(x)))
    energy = db(rms(x))
    delta = np.max(np.abs(pcm[0].astype(int) - pcm[-1].astype(int)))
    assert -34 < energy < -14 and peak < -4.95 and energy < peak, (name, energy, peak)
    if name in BEDS:
        assert delta <= 5, (name, delta)
        assert np.all(np.abs(np.mean(x, axis=0)) < .0007)
        if channels == 2:
            assert .1 < np.corrcoef(x.T)[0, 1] < .999
    else:
        assert np.all(pcm[[0, -1]] == 0)
    print(f"{name:12} {duration:6.3f}s {channels}ch  RMS {energy:6.2f}  peak {peak:6.2f}  seam {delta:2d} LSB")
    return path.stat().st_size


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="verify decoded assets without writing")
    opts = parser.parse_args()
    if not opts.check:
        OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for cue, seconds in {**BEDS, **FOLEY}.items():
        if not opts.check:
            generate(cue, seconds)
        total += verify(cue, seconds)
    print(f"{len(BEDS)} loops, {len(FOLEY)} one-shots, {total:,} bytes; PCM and seam checks passed.")
