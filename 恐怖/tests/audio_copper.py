"""Original copper-well and receiver cues. Python + NumPy only; --check reads PCM."""
import argparse
import io
from pathlib import Path
import wave
import numpy as np

RATE = 24000
OUT = Path(__file__).resolve().parents[1] / "assets" / "audio"
TAU = np.pi * 2
PATTERNS = ("lss", "sls", "ssl", "sll", "lsl")
SLOT = round(.56 * RATE)
LENGTH = {"s": round(.125 * RATE), "l": round(.415 * RATE)}
PITCH = {"s": 739.989, "l": 493.883}
LOOP = 14
SEVENTH = .84 + 6 * .76


def rms(x):
    return float(np.sqrt(np.mean(x * x)))


def db(x):
    return 20 * np.log10(max(x, 1e-8))


def clock(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def soften(x, duration):
    n = min(len(x) // 2, round(RATE * duration))
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def bell(t, hz, decay, gentle=False):
    # A struck brass shell, with a detuned doublet and a clapper click.
    mode = np.zeros_like(t)
    for ratio, gain, tau in ((1, 1, 1), (1.009, .166, .63), (2.136, .227, .54),
                             (2.842, .154, .41), (4.906, .064, .25)):
        phase = hz * ratio * (t + .000063 * (1 - np.exp(-105 * t)))
        mode += gain * np.exp(-t / (decay * tau)) * np.sin(TAU * phase)
    rise = .018 if gentle else .002
    click = .17 * np.sin(TAU * (1620 * t + 700 * (.003 - .003 * np.exp(-t / .003))))
    return (1 - np.exp(-t / rise)) * (mode + click * np.exp(-t / .011))


def call(pattern):
    y = np.zeros(3 * SLOT)
    for i, char in enumerate(pattern):
        n = LENGTH[char]
        t = np.arange(n) / RATE
        # Short = higher/drier, long = lower/sustained; same onset and loudness.
        note = bell(t, PITCH[char], .61 if char == "l" else .165)
        note = soften(note, .024 if char == "l" else .013)
        y[i * SLOT:i * SLOT + n] = note * (.395 / max(abs(note)))
    return y


def well_bed():
    t = clock(LOOP)
    rng = np.random.default_rng(170007)
    freq = np.fft.rfftfreq(len(t), 1 / RATE)
    phase = rng.normal(size=len(freq)) + 1j * rng.normal(size=len(freq))
    phase[0] = 0
    air = np.fft.irfft(phase * np.exp(-.5 * ((freq - 150) / 42) ** 2))
    rumble = np.sin(TAU * (82.42857142857 * t + .066 * np.sin(TAU * 7 * t / LOOP)))
    y = (.05 * air / rms(air) + .11 * rumble) * (.78 + .21 * np.cos(TAU * 3 * t / LOOP))
    for i, f in enumerate((164.81, 165.49, 164.12, 164.81, 163.94, 164.47)):
        at = round((.84 + .76 * i) * RATE)
        a = bell(clock(2.78), f, .43, True) * (.83 - i * .04)
        a = soften(a, .29)
        y[at:at + len(a)] += a
        y[at + 3696:at + 3696 + len(a)] += a * .12
    # The seventh beat is physically damped. Kill the tail, retain a barely
    # perceptible wooden contact below the bell's fundamental, then let air return.
    y *= 1 - .978 * np.exp(-np.minimum(100., ((t - SEVENTH - .145) / .49) ** 8))
    u = clock(.29)
    at = round(SEVENTH * RATE)
    y[at:at + len(u)] += .041 * np.sin(TAU * 74 * u) * np.exp(-34 * u)
    for i in range(3):
        at = round((8.51 + 1.73 * i) * RATE)
        a = bell(clock(1.61), 109.4 + i * 1.72, .32, True)
        y[at:at + len(a)] += .119 * soften(a[::-1], .17)
    # Keep both the integer-period ambience and the bar timing intact.
    y -= np.mean(y)
    y[0] = y[-1] = .5 * (y[0] + y[-1])
    return y * min(.0794 / rms(y), .46 / max(abs(y)))


def well_note():
    t = clock(2.80)
    y = .27 * bell(t, 164.81, .39, True)[::-1]
    y[:720] *= np.linspace(0., 1., 720)
    u = clock(.7)
    at = round(.118 * RATE)
    y[at:at + len(u)] += soften(bell(u, 123.47, .089), .09)
    y[at:at + len(u)] += .56 * np.sin(TAU * 68 * u) * np.exp(-17 * u)
    at = round(.54 * RATE)
    y[at:at + len(u)] += .23 * soften(bell(u, 123.47, .089), .09)
    return soften(y, .13) * (.49 / max(abs(y)))


def write(name, x):
    data = io.BytesIO()
    with wave.open(data, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(np.rint(x * 32767).astype("<i2").tobytes())
    path = OUT / (name + ".wav")
    if not path.exists() or path.read_bytes() != data.getvalue():
        path.write_bytes(data.getvalue())


def dominant(x):
    return int(np.argmax(abs(np.fft.rfft(x * np.hanning(len(x)), RATE))))


def check(name):
    path = OUT / (name + ".wav")
    with wave.open(str(path), "rb") as f:
        assert f.getframerate() == RATE and f.getsampwidth() == 2 and f.getnchannels() == 1
        y = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2").astype(float) / 32768
    peak = db(max(abs(y)))
    assert -37. < db(rms(y)) < -12. and peak < -6.
    assert y[0] == y[-1]
    detail = ""
    if name.startswith("pulse_"):
        assert len(y) == SLOT * 3
        hz = []
        for i, char in enumerate(name[6:]):
            beat = y[i * SLOT:(i + 1) * SLOT]
            n = LENGTH[char]
            hz.append(dominant(beat[:n]))
            assert abs(hz[-1] - PITCH[char]) <= 3
            strong = np.flatnonzero(abs(beat) > .009)
            assert strong[0] < RATE * .004 and n - RATE * .016 < strong[-1] < n
            assert not np.any(beat[n:])
            body = rms(beat[round(.203 * RATE):round(.343 * RATE)])
            assert (body > .05) == (char == "l")
        detail = f"  {hz} Hz"
    elif name == "well_bed":
        assert len(y) == RATE * LOOP
        def ring(i):
            at = round((.84 + .76 * i) * RATE)
            return y[at:at + round(.30 * RATE)]
        levels = [db(rms(ring(i))) for i in range(7)]
        assert all(160 <= dominant(ring(i)) <= 170 for i in range(6))
        contrast = min(levels[:6]) - levels[-1]
        assert contrast > 19.
        detail = f"  seventh -{contrast:.1f} dB, seam 0 LSB"
    print(f"{name:<13} RMS {db(rms(y)):6.2f} peak {peak:6.2f} dBFS{detail}")
    return path.stat().st_size


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        OUT.mkdir(parents=True, exist_ok=True)
        for pattern in PATTERNS:
            write("pulse_" + pattern, call(pattern))
        write("well_bed", well_bed())
        write("well", well_note())
    names = ["pulse_" + p for p in PATTERNS] + ["well_bed", "well"]
    print(f"Copper and receiver QA: {sum(check(x) for x in names):,} bytes, all checks passed.")
