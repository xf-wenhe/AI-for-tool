"""Offline original sound for Blind Well. No recordings, captured inputs or audio device.
Use: python -B tests/audio_blindwell_meter.py [--check] [--preview]  (NumPy only)
--check compares each rendered PCM file, decodes it again, counts audible onsets,
and verifies headroom and joins. --preview makes a local diagnostic reel only.
"""
import io
import os
from pathlib import Path
import wave
os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "assets" / "audio"
SR = 24000
TAU = 2.0 * np.pi
# duration, channels, source peak ceiling dBFS, RMS ceiling, integration gain
CUTS = {
    "bed": (12.00, 1, -13.6, -26.6, -9.0),
    "cable": (2.74, 1, -10.6, -24.6, -6.0),
    "tap": (.39, 1, -10.6, -25.0, -6.0),
    "shore": (5.40, 2, -11.8, -24.9, -5.0),
    "relief": (5.52, 2, -11.8, -25.4, -5.0)
}


def lin(db):
    return 10.0 ** (db / 20.0)


def db(amp):
    return float(20.0 * np.log10(max(float(amp), 1e-13)))


def rms(x):
    return np.sqrt(np.mean(x * x))


def peak(x):
    return float(np.max(np.abs(x)))


def hiss(generator, n, low, high):
    # A random periodic source with smooth shoulders; each draw uses a
    # cut-specific fixed seed, never the OS microphone or a stock recording.
    z = np.fft.rfft(generator.standard_normal(n))
    f = np.fft.rfftfreq(n, 1.0 / SR)
    z[0] = 0.
    z /= np.sqrt((1.0 + (low / (f + .01)) ** 8) * (1.0 + (f / high) ** 10))
    y = np.fft.irfft(z, n=n)
    return y / rms(y)


def well_air(n, g):
    # Rotations close on exact FFT bins. The two suspended tubes move in
    # contrary motion; filtered water gives them a low, nonverbal vowel.
    phase = TAU * np.arange(n) / n
    drift = .28 * np.sin(phase * 3) - .17 * np.sin(phase * 2)
    air = hiss(g, n, 67, 289)
    mist = hiss(g, n, 548, 1774)
    wash = .43 + .22 * np.cos(phase * 2 + 1.3) + .14 * np.sin(phase * 5 - drift)
    y = wash * (.24 * air + .052 * mist)
    y += .15 * np.sin(phase * 825 + drift) * (1 + .24 * np.cos(phase * 5))
    y += .105 * np.sin(phase * 1238 - drift)
    y += .083 * np.sin(phase * 1652 + np.sin(phase * 3) * .49)
    y += .069 * np.sin(phase * 2478 - drift) * wash
    for j, freq in enumerate((2332, 3447, 4761, 6509, 7835)):
        radius = np.maximum(0., np.sin(phase * (2 + j % 3) + 1.71 * j)) ** 3
        y += (.036 - .004 * j) * radius * np.sin(phase * freq + drift)
    # A few asynchronous falling beads behind the player, never seven.
    for at, freq in ((.61, 603), (3.17, 489), (7.88, 718), (8.13, 514)):
        t = np.mod(np.arange(n) / SR - at, n / SR)
        y += .119 * (1 - np.exp(-t / .0018)) * np.exp(-t / .142) * np.sin(
            TAU * freq * (t - .003 * np.exp(-t / .043)))
    y -= y.mean()
    # Rotate the continuous cycle to its quietest near-flat sample. Weld
    # adjacent PCM values so repeat seams survive integer quantisation.
    delta = y - np.roll(y, 1)
    score = abs(y) + abs(delta) * 9 + abs(np.roll(delta, -1)) + abs(np.roll(delta, 1))
    y = np.roll(y, -int(np.argmin(score)))
    y[0] = y[-1] = .5 * (y[0] + y[-1])
    return y[:, None]


def mechanical(key, n, channels, generator):
    y = np.zeros((n, channels))
    # Tone frequencies bend through a small elastic relaxation. When hz is a
    # pair, it identifies an air band instead of an oscillator frequency.
    def knock(at, hz, vol, decay, attack=.0014, stereo=0., bend=0., reverse=False):
        i = round(at * SR)
        size = min(n - i, round(8.0 * decay * SR))
        t = np.arange(size) / SR
        if isinstance(hz, tuple):
            wavelet = hiss(generator, size, *hz)
        else:
            phase = t + bend * decay * (1 - np.exp(-t / decay))
            wavelet = np.sin(TAU * hz * phase)
        wavelet *= vol * (1 - np.exp(-t / attack)) * np.exp(-t / decay)
        if reverse:
            wavelet = wavelet[::-1]
        if channels == 2:
            y[i:i + size] += wavelet[:, None] * np.sqrt([1 - stereo, 1 + stereo])
        else:
            y[i:i + size, 0] += wavelet

    def mouth(at, base, duration, strength, pan):
        # Closed resonator opening under water, not a sampled or spoken voice.
        i = round(at * SR)
        size = min(n - i, round(duration * SR))
        u = np.arange(size) / (size - 1)
        env = np.sin(np.pi * u) ** 2 * strength
        pitch = base * (1 + .011 * np.sin(u * TAU * 6) + .026 * np.sin(u * TAU))
        phase = TAU * np.cumsum(pitch / SR)
        breath = np.sin(phase) * .7 + np.sin(phase * 2.003) * .44
        for h in range(3, 11):
            amp = .29 * np.exp(-((h - (3.77 + 1.18 * np.sin(u * TAU))) / 1.25) ** 2)
            amp += .082 * np.exp(-((h - (8.11 - 1.17 * u)) / 1.14) ** 2)
            breath += amp * np.sin(phase * h + .05 * h * h)
        breath += .061 * hiss(generator, size, 311, 2112)
        y[i:i + size] += (breath * env)[:, None] * np.sqrt([1 - pan, 1 + pan])

    def ring(at, note, gain, pan):
        # The milled rim and ringing shoulder are deliberately inharmonic.
        for ratio, level, life in ((.501, .31, .513), (1., .85, .553),
                                   (1.0061, .29, .41), (1.498, .26, .31),
                                   (2.397, .24, .219), (3.017, .126, .144)):
            knock(at, note * ratio, level * gain, life, .0036, pan, .0035)
        knock(at, (1750, 4410), .243 * gain, .016, .00068, pan)
        knock(at + .141, note * 1.001, .168 * gain, .427, .003, -pan)

    if key == "tap":
        # One short key travel. The ratchet return is inside the same gesture.
        knock(.006, (720, 3760), .38, .0087, .0007)
        knock(.008, 497., .61, .029, .0012, bend=.072)
        knock(.008, 155., .85, .043, .0018, bend=.188)
        knock(.014, 974., .161, .068)
        knock(.041, (920, 2010), .151, .0123)
        knock(.043, 269., .36, .041, bend=-.023)
        knock(.081, 222., .11, .061, .012)
    elif key == "cable":
        # Six downward pulls; the seventh, a little late, speaks back below.
        positions = (.018, .326, .634, .942, 1.250, 1.558, 2.011)
        pitches = (110., 103.8, 98., 92.5, 87.3, 82.4, 65.4)
        for j, (at, fundamental) in enumerate(zip(positions, pitches)):
            force = .83 + j * .028
            tail = .133 if j < 6 else .276
            knock(at, (447, 1948), .268 * force, .016, .0009)
            knock(at, 1.95 * fundamental, .58 * force, .053, .0026, bend=.219)
            knock(at, fundamental, .766 * force, tail, .0021, bend=.072)
            knock(at, fundamental * 3.011, .273 * force, tail * .8, .0022, bend=.021)
            knock(at, fundamental * 5.086, .174 * force, .068, .0012, bend=.016)
            knock(at + .086, fundamental * 2.015, .177 * force, tail * .66, .012)
        knock(2.108, (124, 462), .129, .204, .117)
    elif key == "shore":
        # Six distinct shore bells climb. The seventh writes one quiet line.
        for j, pitch in enumerate((293.665, 329.628, 391.995, 440., 493.883, 587.33)):
            ring(.061 + j * .583, pitch, .81 + .032 * j, -.39 + .143 * j)
        mouth(.313, 146.832, 3.59, .141, -.28)
        mouth(1.671, 195.998, 3.53, .129, .29)
        knock(4.077, (1315, 3356), .131, .177, .028, -.18)
        knock(4.271, (201, 855), .107, .078, .002, .17)
        knock(4.302, 272., .115, .262, .019, -.22)
    else:
        # One bell. Six rows of ink step backward, passing from right to left.
        ring(.063, 195.998, .98, .062)
        mouth(.188, 97.999, 4.833, .271, .186)
        mouth(.748, 146.832, 2.786, .151, -.255)
        for j in range(6):
            at = 1.54 + j * .456
            pan = .42 - .164 * j
            knock(at - .28, (760, 3579), .142, .035, .0019, pan, reverse=True)
            knock(at, (1151, 3974), .202, .0135, .0006, pan)
            knock(at, 357. - 13. * j, .31, .041, .00082, pan, .095)
            knock(at + .037, (225, 1881), .147, .037, .0081, pan)
        knock(4.073, 73.42, .255, .486, .074, -.08, -.127)
        knock(4.33, 146.83, .132, .317, .053, .33, -.091)
    k = min(round(.105 * SR), n // 9)
    y[-k:] *= np.cos(np.linspace(0., np.pi / 2, k))[:, None] ** 2
    # Remove bias without introducing a DC step at either end.
    window = np.sin(np.pi * np.arange(n) / (n - 1)) ** 2
    y -= window[:, None] * y.sum(axis=0) / window.sum()
    return y


def render(key):
    duration, channels, max_peak, max_rms, _ = CUTS[key]
    n = round(duration * SR)
    rng = np.random.default_rng(130717 + list(CUTS).index(key) * 919)
    y = well_air(n, rng) if key == "bed" else mechanical(key, n, channels, rng)
    assert y.shape == (n, channels) and np.isfinite(y).all()
    y *= min(lin(max_peak) / peak(y), lin(max_rms) / rms(y))
    result = io.BytesIO()
    with wave.open(result, "wb") as dst:
        dst.setparams((channels, 2, SR, n, "NONE", "not compressed"))
        dst.writeframes(np.rint(y * 32767.).astype("<i2").tobytes())
    return result.getvalue()
