"""Stillwater Signal: 背潮渡船. Synthesise only ferry_[...].wav or --check decoded files.
All oscillators, impacts, sea textures and pulse trains are authored in this file.
"""
import argparse
import io
from pathlib import Path
import wave
import numpy as np

OUT = Path(__file__).resolve().parents[1] / "assets" / "audio"
RATE, TAU = 24000, np.pi * 2
LOOPS = dict(keel=18.4, west=10.8, east=12.8, ring=6.4)
FX = dict(line=2.62, sonar=2.44, paper=1.62, cut=.62, wheel=2.86,
          bridge=3.32, wet=1.51, warning=1.34, crossing=1.56,
          voice=5.41, silent=5.68)
TIMES = {**LOOPS, **FX}


def rms(x):
    return float(np.sqrt(np.mean(x ** 2)))


def db(x):
    return 20 * np.log10(max(x, 1e-9))


def band(rng, n, low, high):
    hz = np.fft.rfftfreq(n, 1 / RATE)
    shape = 1 / np.sqrt((1 + (low / (hz + .001)) ** 8) * (1 + (hz / high) ** 8))
    z = np.fft.rfft(rng.normal(size=n)) * shape
    z[0] = 0
    x = np.fft.irfft(z, n)
    return x / rms(x)


def sea(key, n, rng):
    # Beds use integer-period oscillators and circular Gaussian noise, so
    # the splice can be moved to a low-slope sample without a gain dip.
    u = np.arange(n) * TAU / n
    def sin(hz, offset=0):
        return np.sin(u * round(hz * n / RATE) + offset)
    def lfo(cycles, shift=0):
        return .5 + .5 * np.sin(cycles * u + shift)
    if key == "keel":
        # A three-bladed screw turning against the current. Sideband whine
        # migrates across the steel deck as the two shaft tones drift apart.
        screw = .31 + .45 * lfo(53) + .22 * lfo(17, .4)
        hull = sin(45.71, .34 * np.sin(u * 6)) * screw + .29 * sin(91.23)
        hull += band(rng, n, 54, 212) * (.21 + .32 * lfo(3, .1))
        hull += band(rng, n, 220, 1230) * (.088 + .055 * lfo(4, .8))
        strain = sin(245.43, 3 * np.sin(u * 23) + 7 * np.sin(u * 4)) * lfo(2, 1.1) ** 10
        hull += strain * .22
        side = .112 * sin(90.89, .18 * np.sin(u * 3)) + strain * .14
        side += band(rng, n, 155, 760) * (.097 + .11 * lfo(5))
        return np.column_stack((hull + side, hull - side))
    left = key == "west"
    crest = .24 + .61 * lfo(3 if left else 4, .72) ** 2 + .17 * lfo(7 if left else 5)
    foam = band(rng, n, 487 if left else 612, 2900) * crest * .27
    foam += band(rng, n, 137, 638) * crest
    water = band(rng, n, 47, 164) * (.26 + crest * .45)
    water += .23 * sin(101 if left else 115, 2 * np.sin(u * 7)) * lfo(2)
    return foam + water


def fx(key, n, rng):
    stereo = key in ("voice", "silent")
    y = np.zeros((n, 2)) if stereo else np.zeros(n)

    def stroke(at, decay, hz, gain, rise=.002, bend=0, pan=0):
        start = round(at * RATE)
        count = min(n - start, round(8.5 * decay * RATE))
        if count < 8:
            return
        t = np.arange(count) / RATE
        if isinstance(hz, tuple):
            sound = band(rng, count, *hz)
        else:
            phase = hz * (t + bend * decay * (1 - np.exp(-t / decay)))
            sound = np.sin(TAU * phase)
        sound *= gain * (1 - np.exp(-t / rise)) * np.exp(-t / decay)
        if stereo:
            sound = sound[:, None] * np.sqrt([1 - pan, 1 + pan])
        y[start:start + count] += sound

    def pawl(at, f, level, pan=0):
        stroke(at, .009, (610, 3290), .37 * level, .0005, pan=pan)
        stroke(at, .052, f, level, .001, .109, pan)
        stroke(at, .086, f * 1.628, level * .49, .002, -.032, pan)

    def line(at, pitch, level, pan=0):
        # Telephone annunciator: two stepped carriers, not a human recording.
        for j, ratio in enumerate((1., 1.19, .751)):
            when = at + .195 * j
            stroke(when, .118, pitch * ratio, .59 * level, .011, -.008, pan)
            stroke(when, .089, pitch * ratio * 1.49, .16 * level, .016, .011, pan)
            stroke(when, .069, (676, 2380), .14 * level, .008, pan=pan)

    if key == "ring":
        for at in (.16, .83):
            for i in range(7):
                stroke(at + i * .066, .055, 521, .66, .005)
                stroke(at + i * .066, .047, 817, .37, .005)
    elif key == "line":
        pawl(.021, 420, .51)
        stroke(.046, 1.02, (545, 2170), .15, .011)
        line(.139, 534, .92)
        line(1.332, 509, .74)
        pawl(2.236, 282, .39)
    elif key == "sonar":
        # Two separated underwater answers, each with a faint tube return.
        for at, level in ((.115, 1.), (.79, .85)):
            stroke(at, .068, (51, 249), level * .56, .003)
            stroke(at, .142, 97, level, .006, .29)
            stroke(at, .134, 286, level * .32, .005, .04)
            stroke(at + .191, .18, 95, level * .18, .031, .11)
            stroke(at + .223, .107, 283, level * .089, .014)
        stroke(1.33, .26, 48.5, .19, .098)
    elif key == "paper":
        for i in range(9):
            stroke(.05 + i * .113, .061, (769, 3880), .18, .011)
            stroke(.077 + i * .113, .038, 514, .151, .002, -.055)
        stroke(.07, .57, (393, 1161), .186, .141)
    elif key == "cut":
        pawl(.021, 621, .52)
        pawl(.151, 309, .91)
        stroke(.046, .049, (305, 970), .25, .003)
    elif key == "wheel":
        stroke(.06, .83, 127, .58, .16, .49)
        stroke(.18, .63, (106, 389), .29, .13)
        for i in range(8):
            at = .105 + .152 * i + .006 * i * i
            pawl(at, 329 - i * 13, .5 + .041 * i)
            stroke(at, .059, 683 - 15 * i, .24, .019, -.082)
        pawl(1.856, 133, 1.08)
        stroke(1.89, .18, 82, .94, .011, .24)
    elif key == "bridge":
        for at, f in ((.035, 439), (.13, 208), (2.08, 126)):
            pawl(at, f, .66)
        stroke(.146, .87, 80, .52, .18, -.36)
        stroke(.166, .82, 159.2, .32, .19, -.36)
        for i in range(11):
            stroke(.25 + i * .154, .046, (112, 463), .3, .006)
        stroke(1.86, .36, (289, 903), .24, .19)
    elif key == "wet":
        for at, gain in ((.014, 1.), (.52, .75)):
            stroke(at, .061, 72, gain, .005, .6)
            stroke(at + .029, .074, (105, 434), .44 * gain, .005)
            stroke(at + .051, .084, (710, 2920), .23 * gain, .018)
            for i in range(7):
                stroke(at + .086 + .014 * i, .018, rng.uniform(421, 1130),
                       .19 * gain, .001, -.19)
    elif key == "warning":
        for at in (.044, .367, .69):
            stroke(at, .092, 349.23, .69, .008, .02)
            stroke(at, .113, 523.25, .26, .018)
    elif key == "crossing":
        stroke(.069, .29, (59, 271), .51, .111)
        stroke(.221, .24, (430, 1820), .22, .081)
        stroke(.065, .18, 219, .62, .009, -.21)
    elif key == "voice":
        for at, pan in ((.079, -.38), (.51, .4)):
            stroke(at, .22, 246.94, .62, .014, pan=pan)
        for at, pan, pitch in ((1.13, -.68, 534), (2.064, .67, 514)):
            line(at, pitch, .71, pan)
        stroke(2.34, .68, 101.2, .45, .23, -.084, -.42)
        stroke(2.38, .65, 105.5, .4, .29, .089, .42)
    elif key == "silent":
        pawl(.053, 361, .81, .29)
        pawl(.17, 137, .68, .08)
        for i in (-1, 1):
            stroke(.25, 1.13, (60, 198), .29, .23, pan=.71 * i)
            stroke(.34 + i * .12, .75, (285, 1090), .12, .34, pan=.81 * i)
        stroke(.13, 1.02, 73.42, .58, .081, -.07)
        stroke(1.73, .75, 55., .53, .176, -.069)
    else:
        raise ValueError(key)
    return y


def write(key):
    rng = np.random.default_rng(170017 + list(TIMES).index(key))
    n = round(TIMES[key] * RATE)
    bed = key in LOOPS and key != "ring"
    y = (sea if bed else fx)(key, n, rng)
    if bed:
        y -= np.mean(y, axis=0)
        jump = abs(y - np.roll(y, 1, axis=0))
        splice = np.argmin(jump if y.ndim == 1 else np.max(jump, axis=1))
        y = np.roll(y, -int(splice), axis=0)
        y[0] = y[-1] = (y[0] + y[-1]) / 2
    else:
        fade = np.sin(np.linspace(0, np.pi / 2, round(.091 * RATE))) ** 2
        if y.ndim == 2:
            fade = fade[:, None]
        y[-len(fade):] *= fade[::-1]
    y = np.tanh(y * ((.0794 if bed else .114) / rms(y)))
    y *= min(1., .47 / np.max(np.abs(y)))
    data = io.BytesIO()
    with wave.open(data, "wb") as wav:
        wav.setnchannels(2 if y.ndim == 2 else 1)
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(np.rint(y * 32767).astype("<i2").tobytes())
    path = OUT / f"ferry_{key}.wav"
    if not path.exists() or path.read_bytes() != data.getvalue():
        path.write_bytes(data.getvalue())


def verify(key):
    path = OUT / f"ferry_{key}.wav"
    with wave.open(str(path), "rb") as wav:
        assert wav.getsampwidth() == 2 and wav.getframerate() == RATE
        assert wav.getnframes() == round(TIMES[key] * RATE)
        ch = wav.getnchannels()
        assert ch == (2 if key in ("keel", "voice", "silent") else 1)
        y = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").reshape(-1, ch) / 32768.
    assert (y[0] == y[-1]).all() and (key in LOOPS or not np.any(y[0]))
    assert -34 < db(rms(y)) < -15 and db(np.max(abs(y))) < -6.5
    if ch == 2:
        assert .01 < np.corrcoef(y.T)[0, 1] < .9999
    if key == "sonar":
        def level(t):
            k = round(t * RATE)
            return db(rms(y[k:k + 2400]))
        assert min(level(.115), level(.79)) - level(.52) > 12
    if key == "warning":
        for at in (.044, .367, .69):
            k = round(at * RATE)
            hz = np.argmax(abs(np.fft.rfft(y[k:k + 4800, 0] * np.hanning(4800), RATE)))
            assert 340 <= hz < 362
    print(f"ferry_{key:10} {len(y) / RATE:5.2f}s RMS {db(rms(y)):6.2f} peak "
          f"{db(np.max(abs(y))):6.2f} dBFS  0-LSB boundary")
    return path.stat().st_size


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        OUT.mkdir(parents=True, exist_ok=True)
        for key in TIMES:
            write(key)
    print(f"Ferry PCM QA: {sum(verify(k) for k in TIMES):,} bytes, "
          f"{len(LOOPS)} loops, {len(FX)} one-shots.")
