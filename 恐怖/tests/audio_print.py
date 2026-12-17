"""Original darkroom mechanical Foley. No external media, microphone or recording.
Run python -B tests/audio_print.py [--check] from the Godot project directory.
"""
import argparse
import io
from pathlib import Path
import wave
import numpy as np

RATE = 24000
TAU = np.pi * 2.
OUT = Path(__file__).resolve().parents[1] / "assets" / "audio"
DURATIONS = dict(motor=6.8, latch=.32, contact=.94, clamp=.59, gates=1.31, expose=1.87)
STEREO = ("motor", "gates", "expose")


def rms(x):
    return float(np.sqrt(np.mean(x * x)))


def db(x):
    return 20 * np.log10(max(x, 1e-9))


def noise(rng, n, low, high):
    f = np.fft.rfftfreq(n, 1 / RATE)
    transfer = 1 / np.sqrt((1 + (low / (f + .001)) ** 8) * (1 + (f / high) ** 8))
    phase = np.fft.rfft(rng.normal(size=n)) * transfer
    phase[0] = 0
    out = np.fft.irfft(phase, n)
    return out / rms(out)


def motor(n, rng):
    # One feed stroke per 20 Hz imaginary frame. A slight bearing warp lasts
    # 17 strokes. All free carriers sit on integer Fourier bins of this loop.
    u = TAU * np.arange(n) / n
    drift = .096 * np.sin(8 * u) + .031 * np.sin(3 * u)
    feed = (np.maximum(0., np.cos(136 * u + drift))) ** 21
    return_stroke = np.maximum(0., np.cos(136 * u + drift - 1.09)) ** 12
    wheel = .53 * np.sin(u * 678 + drift) + .25 * np.sin(u * 1016 - drift)
    wheel *= .69 + .09 * np.sin(u * 8) + .14 * np.sin(u * 5)
    air = .28 * noise(rng, n, 44, 281)
    film = noise(rng, n, 430, 1860) * (.055 + .31 * feed + .13 * return_stroke)
    frame = .27 * feed * np.sin(u * 2776) + .08 * return_stroke * np.sin(u * 4900)
    middle = wheel + air + film + frame
    side = .126 * noise(rng, n, 134, 780) + .055 * np.sin(1315 * u - drift)
    side += .085 * np.sin(u * 2) * film
    y = np.column_stack((middle + side, middle - side))
    y -= y.mean(axis=0)
    cut = int(np.argmin(np.max(abs(y - np.roll(y, 1, axis=0)), axis=1)))
    y = np.roll(y, -cut, axis=0)
    y[0] = y[-1] = (y[0] + y[-1]) * .5
    return y


def cue(key, n, rng):
    stereo = key in STEREO
    y = np.zeros((n, 2)) if stereo else np.zeros(n)

    def hit(when, freq, level, decay, rise=.001, pan=0., slip=0.):
        i = round(when * RATE)
        t = np.arange(min(round(decay * 9 * RATE), n - i)) / RATE
        if isinstance(freq, tuple):
            a = noise(rng, len(t), *freq)
        else:
            a = np.sin(TAU * freq * (t + decay * slip * (1. - np.exp(-t / decay))))
        a *= (1 - np.exp(-t / rise)) * np.exp(-t / decay) * level
        if stereo:
            a = a[:, None] * np.sqrt([1 - pan, 1 + pan])
        y[i:i + len(a)] += a

    def bolt(when, pitch, level, pan=0.):
        hit(when, (521, 3421), .29 * level, .008, .00045, pan)
        hit(when, pitch, level, .023, .0007, pan, .109)
        hit(when, pitch * 2.42, .42 * level, .019, .00051, pan, -.047)
        hit(when, pitch * .41, .49 * level, .035, .002, pan, .13)

    if key == "latch":
        # One dry click, no room return. Playback supplies its own second cue.
        bolt(.008, 449., .96)
    elif key == "contact":
        # A darker projection of that strike. The relay provides the timing,
        # not a fabricated delay clock: only the muffled tube return is printed.
        hit(.018, 82., 1., .137, .007, slip=.43)
        hit(.018, (58, 247), .36, .066, .004)
        hit(.025, 201., .32, .109, .007, slip=-.17)
        hit(.227, 91., .17, .127, .014, slip=.21)
        hit(.253, (130, 365), .08, .094, .012)
    elif key == "clamp":
        hit(.018, (140, 391), .18, .06, .015)
        hit(.074, 143., .59, .056, .008, slip=.31)
        hit(.076, (98, 576), .26, .049, .005)
        hit(.099, 284., .14, .053, .006, slip=-.13)
    elif key == "gates":
        for i, p in enumerate((-.76, .76)):
            at = .036 + .029 * i
            bolt(at, 284. + 47 * i, .69, p)
            hit(at + .09, 77. + i * 12, .61, .147, .009, p, .24)
            hit(at + .13, (73, 529), .24, .159, .027, p)
        hit(.27, 127., .16, .18, .037, .0, -.17)
    elif key == "expose":
        # A mechanical shutter, fading filament and absolute quiet after .88s.
        bolt(.019, 684., .58, -.14)
        for p in (-.65, .65):
            hit(.044, (470, 2620), .13, .089, .026, p)
            hit(.051, 211. + p * 4, .16, .161, .037, p, -.23)
        hit(.074, 98., .45, .18, .027, .0, .33)
        y[round(.68 * RATE):round(.88 * RATE)] *= np.linspace(1., 0., round(.2 * RATE))[:, None] ** 2
        y[round(.88 * RATE):] = 0.
    tail = np.sin(np.linspace(np.pi / 2, 0., min(n // 4, round(.06 * RATE)))) ** 2
    y[-len(tail):] *= tail[:, None] if stereo else tail
    return y


def generate(name):
    rng = np.random.default_rng(170552 + list(DURATIONS).index(name))
    n = round(DURATIONS[name] * RATE)
    x = motor(n, rng) if name == "motor" else cue(name, n, rng)
    x = np.tanh(x * ((.069 if name == "motor" else .113) / rms(x)))
    peak = .30 if name == "clamp" else .439
    x *= min(1., peak / np.max(abs(x)))
    data = io.BytesIO()
    with wave.open(data, "wb") as f:
        f.setsampwidth(2)
        f.setnchannels(2 if name in STEREO else 1)
        f.setframerate(RATE)
        f.writeframes(np.rint(x * 32767).astype("<i2").tobytes())
    path = OUT / f"print_{name}.wav"
    if not path.exists() or path.read_bytes() != data.getvalue():
        path.write_bytes(data.getvalue())


def check(name):
    path = OUT / f"print_{name}.wav"
    with wave.open(str(path), "rb") as f:
        n = f.getnframes()
        channels = f.getnchannels()
        assert channels == (2 if name in STEREO else 1)
        assert n == round(DURATIONS[name] * RATE)
        assert f.getframerate() == RATE and f.getsampwidth() == 2
        x = np.frombuffer(f.readframes(n), dtype="<i2").reshape(-1, channels) / 32768
    peak = db(np.max(abs(x)))
    assert np.all(x[0] == x[-1]) and -37 < db(rms(x)) < -16 and peak < -7.
    if name == "motor":
        assert .15 < np.corrcoef(x.T)[0, 1] < .997
        # Verify that the synthetic advance teeth survive PCM quantization.
        energy = np.abs(np.fft.rfft(np.diff(x.mean(1), prepend=0.) ** 2))
        assert energy[136] > 6 * np.median(energy[114:157])
    elif name == "expose":
        assert np.all(x[round(.88 * RATE):] == 0)
    elif name == "clamp":
        assert peak < -10.
    elif name == "latch":
        assert rms(x[:round(.06 * RATE)]) > 40 * rms(x[-round(.06 * RATE):])
    print(f"print_{name:<8} {n / RATE:4.2f}s  RMS {db(rms(x)):6.2f}  peak {peak:6.2f} dBFS  seam 0 LSB")
    return path.stat().st_size


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        OUT.mkdir(parents=True, exist_ok=True)
        for key in DURATIONS:
            generate(key)
    total = sum(check(k) for k in DURATIONS)
    assert total < 1250000
    print(f"Print room PCM QA: {len(DURATIONS)} original WAVs, {total:,} bytes, PASS")
