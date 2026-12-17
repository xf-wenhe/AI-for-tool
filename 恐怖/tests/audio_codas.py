"""Compose and check the three Stillwater codas plus an optional eighth reply.

No external recordings. Run python -B tests/audio_codas.py [--check].
"""
import argparse
import io
import wave
import numpy as np

from audio_copper import RATE, OUT, TAU, bell, clock, soften, rms, db

LENGTHS = {"seal": 11.52, "air": 12.96, "proof": 12.08, "eight": 3.84}


class Score:
    def __init__(self, key):
        self.key = key
        self.rng = np.random.default_rng(7008 + list(LENGTHS).index(key))
        self.buf = np.zeros((round(RATE * LENGTHS[key]), 2))

    def put(self, at, note, gain, pan):
        k = round(at * RATE)
        n = min(len(self.buf) - k, len(note))
        # Equal-power panning with a centre image that survives mono fold-down.
        weights = np.sqrt([1 - pan, 1 + pan])
        self.buf[k:k + n] += note[:n, None] * weights * gain

    def bronze(self, at, f, gain=.4, pan=0., decay=.51, soft=False):
        x = bell(clock(min(4.7, decay * 7)), f, decay, soft)
        self.put(at, soften(x, .15), gain, pan)
        self.put(at + .147, x, gain * .14, -.84 * pan)

    def air(self, at, length, lo, hi, gain, pan, attack=.17, release=.44):
        t = clock(length)
        f = np.fft.rfftfreq(len(t), 1 / RATE)
        band = 1 / np.sqrt((1 + (lo / (f + .001)) ** 8) * (1 + (f / hi) ** 8))
        x = np.fft.irfft(np.fft.rfft(self.rng.normal(size=len(t))) * band, len(t))
        x /= rms(x)
        x *= np.sin(np.minimum(1, t / attack) * np.pi / 2) ** 2
        self.put(at, soften(x, release), gain, pan)

    def swell(self, at, duration, hz, gain, pan=0., bend=0., phase=0.):
        t = clock(duration)
        f = hz * t + phase + bend * t * t / (2 * duration)
        wavelet = np.sin(TAU * f) + .23 * np.sin(TAU * 2.004 * f)
        wavelet += .07 * np.sin(TAU * (3.001 * f + .04 * np.sin(t * 6)))
        env = np.sin(np.pi * t / duration) ** 1.38
        self.put(at, wavelet * env, gain, pan)

    def stamp(self, at, pan=.0, gain=.42, hz=1500.):
        self.air(at, .039, 1220, 3470, gain * .51, pan, .001, .033)
        t = clock(.14)
        tooth = np.sin(TAU * hz * (t + .0003 * (1 - np.exp(-1000 * t))))
        self.put(at, tooth * np.exp(-43 * t), gain, pan)

    def finish(self):
        x = self.buf
        # Impulse leak rejection, quiet boundaries and conservative peak ceiling.
        x -= np.mean(x, axis=0)
        x[:960] *= np.sin(np.linspace(0, np.pi / 2, 960))[:, None] ** 2
        tail = round(.38 * RATE)
        x[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail))[:, None] ** 2
        x = np.tanh(.083 * x / rms(x))
        return x * min(1., .47 / np.max(np.abs(x)))


def air():
    s = Score("air")
    # The first transmission goes out once. It comes back from several boats
    # in drifting copies, well after the relay has audibly latched shut.
    s.stamp(.073, -.17, .52, 690)
    for i, pan in enumerate((-.87, .86)):
        s.air(.07, 10.75, 49, 319, .093, pan, .69, 2.17)
        s.air(.125 + .068 * i, 9.8, 460, 2510, .025, pan, .42, 1.87)
    for at, f, pan, gain in ((.17, 293.66, -.1, .74), (1.84, 290.1, .83, .47),
                             (3.32, 298.8, -.8, .41), (6.59, 278.2, .41, .46),
                             (8.82, 272.4, -.37, .42)):
        s.air(at, 1.36, 543, 2260, gain * .19, pan, .024, .57)
        for j, ratio in enumerate((1, 1.05946, .74915)):
            s.bronze(at + j * .36, f * ratio, gain * .67, pan, .19)
    # Three foghorns diverge rather than resolve into a chord.
    for at, hz, pan, bend in ((.36, 73.42, -.25, -.29), (2.13, 111.13, .51, -4.8),
                              (4.17, 146.83, -.54, -13.1)):
        s.swell(at, 6.95, hz, .37, pan, bend)
    s.stamp(5.84, .07, .38, 620)
    s.stamp(5.93, -.11, .27, 387)
    s.air(9.25, 2.62, 410, 1930, .059, .22, 1.21, .58)
    s.swell(9., 3.56, 215.9, .35, .5, -18.7)
    s.swell(9., 3.45, 220.3, .21, -.5, -11.3)
    return s.finish()


def seal():
    s = Score("seal")
    # A pressure latch descends; the room loses its high frequencies first.
    s.air(.04, 3.06, 280, 1750, .085, .32, .077, 2.23)
    s.air(.13, 5.13, 43, 215, .118, -.32, .18, 3.11)
    s.swell(.12, 3.21, 141., .41, 0, -75)
    for i in range(6):
        s.stamp(.14 + .185 * i, .51 - i * .15, .39 - i * .033, 729 - i * 54)
    s.bronze(1.38, 77.5, .72, -.07, .56)
    s.bronze(1.51, 109.9, .52, .11, .41)
    for i, f in enumerate((146.83, 155.56, 110.)):
        s.bronze(2.31 + .69 * i, f, .36 - i * .065, -.2 + .19 * i, .62, True)
    s.swell(2.71, 3.06, 55., .19, -.2, -.33)
    # Only the little lamp relay remains. Seven, silence, seven.
    for when in (6.19, 8.39):
        for i in range(7):
            s.stamp(when + .199 * i, -.37, .071 - .0027 * i, 899.)
    return s.finish()


def proof():
    s = Score("proof")
    # Seven perforations in the paper. The seventh stays audible rather than
    # being smothered like the last stroke down in the copper well.
    pitches = (146.83, 155.56, 110., 146.83, 174.61, 220., 293.66)
    for i, f in enumerate(pitches):
        when = .114 + .67 * i
        pan = -.65 + .21 * i
        s.stamp(when, pan, .46, 1712.)
        s.bronze(when + .041, f, .52 if i < 6 else .79, pan, .46 if i < 6 else 1.5)
    s.air(.08, 5.22, 649, 2420, .021, -.35, .071, .97)
    s.swell(.19, 5.36, 73.42, .23, 0., -.24)
    # Paired strings settle on D and its upper neighbour as daylight arrives.
    for at, hz, pan, gain in ((3.81, 146.83, -.39, .43), (4.3, 220., .54, .22),
                              (4.73, 293.66, -.45, .21), (5.4, 329.63, .32, .13)):
        s.swell(at, 6.48, hz, gain, pan)
        s.swell(at + .05, 6.41, hz * 1.0016, gain * .44, -pan, -.16, .09)
    s.bronze(7.74, 440., .17, .33, .75, True)
    s.bronze(8.63, 293.66, .35, -.26, .95, True)
    return s.finish()


def eight():
    s = Score("eight")
    # After the sentence has finished, an extra breath and a single answer.
    s.air(.19, 1.53, 219, 698, .09, -.26, .42, .84)
    s.air(.26, 1.46, 717, 1672, .039, .26, .41, .73)
    s.bronze(1.16, 329.63, .72, .12, .64, True)
    s.swell(1.15, 2.38, 164.81, .17, -.23)
    return s.finish()


def write(key, samples):
    data = io.BytesIO()
    with wave.open(data, "wb") as f:
        f.setframerate(RATE)
        f.setnchannels(2)
        f.setsampwidth(2)
        f.writeframes(np.rint(samples * 32767).astype("<i2").tobytes())
    path = OUT / f"coda_{key}.wav"
    if not path.exists() or path.read_bytes() != data.getvalue():
        path.write_bytes(data.getvalue())


def check(key):
    path = OUT / f"coda_{key}.wav"
    with wave.open(str(path), "rb") as f:
        assert f.getnchannels() == 2 and f.getframerate() == RATE and f.getsampwidth() == 2
        assert f.getnframes() == round(LENGTHS[key] * RATE)
        x = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2").reshape(-1, 2) / 32768.
    peak = db(np.max(np.abs(x)))
    correlation = np.corrcoef(x.T)[0, 1]
    assert np.all(x[[0, -1]] == 0) and np.all(np.abs(np.mean(x, axis=0)) < .001)
    assert -31. < db(rms(x)) < -17. and peak < -6.5, (key, peak, db(rms(x)))
    assert .05 < correlation < .999 and rms(x.mean(1)) > .61 * rms(x)
    if key == "seal":
        assert rms(x[round(10.12 * RATE):]) < .00021
    if key == "proof":
        # Each needle hit has a clear band above the string and brass resonances.
        d = np.diff(x.mean(1))
        for i in range(7):
            at = round((.114 + .67 * i) * RATE)
            assert rms(d[at:at + 550]) > 1.45 * rms(d[at - 880:at - 330])
    if key == "eight":
        assert rms(x[:round(.18 * RATE)]) < .0005
        section = x[round(1.18 * RATE):round(1.58 * RATE)].mean(1)
        freq = np.argmax(abs(np.fft.rfft(section * np.hanning(len(section)), RATE)))
        assert 326 < freq < 334
    print(f"{key:6} {len(x) / RATE:5.2f}s, stereo r={correlation:.3f}, "
          f"RMS {db(rms(x)):6.2f}, peak {peak:6.2f} dBFS, zero splice")
    return path.stat().st_size


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    if not parser.parse_args().check:
        OUT.mkdir(parents=True, exist_ok=True)
        for name, score in (("air", air), ("seal", seal), ("proof", proof), ("eight", eight)):
            write(name, score())
    print(f"Coda QA: {sum(check(k) for k in LENGTHS):,} bytes, four original tracks passed.")
