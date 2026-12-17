"""PCM validation and reproducible output for Blind Well. See audio_blindwell.py."""
import argparse
import hashlib
from audio_blindwell import AUDIO, CUTS, SR, Path, db, io, lin, np, peak, render, rms, wave


def unpack(blob):
    with wave.open(io.BytesIO(blob), "rb") as src:
        assert src.getframerate() == SR and src.getsampwidth() == 2
        data = np.frombuffer(src.readframes(src.getnframes()), dtype="<i2")
        return data.astype("float64").reshape(-1, src.getnchannels()) / 32768.


def intersample(y):
    # Fourfold band-limited interpolation measures the intersample peak too.
    n = len(y)
    top = 0.
    for channel in y.T:
        s = np.fft.rfft(channel)
        if n % 2 == 0:
            s[-1] *= .5
        top = max(top, peak(np.fft.irfft(s, n * 4)) * 4)
    return top


def count_impulses(x, start, end, band, fraction, gap):
    # Count independent attack islands in physical samples, not generated event IDs.
    y = x[round(start * SR):round(end * SR)].mean(axis=1)
    f = np.fft.rfftfreq(len(y), 1. / SR)
    s = np.fft.rfft(y)
    s[(f < band[0]) | (f > band[1])] = 0
    y = np.fft.irfft(s, n=len(y))
    size = SR // 100
    blocks = y[:len(y) // size * size].reshape(-1, size)
    levels = np.mean(blocks ** 2, axis=1) ** .5
    high = np.flatnonzero(levels > peak(levels) * fraction)
    edges = np.append([True], np.diff(high) > round(100 * gap))
    return (high[edges] / 100. + start).round(3).tolist()


def decoded_metrics(key, y, alarm):
    d, c, p, floor, _ = CUTS[key]
    assert y.shape == (round(SR * d), c)
    head = db(peak(y))
    true = db(intersample(y))
    body = db(rms(y))
    seam = int(round(32768 * peak(y[0] - y[-1])))
    dc = peak(y.mean(axis=0))
    print(f"{key:6s} {d:.2f}s {c}ch peak {head:.2f}dBFS 4x {true:.2f}dBTP "
          f"rms {body:.2f}dBFS seam {seam}LSB bias {dc:.7f}")
    assert head <= p + .005 and body <= floor + .005 and true < -9.4
    assert peak(y) < peak(alarm) and rms(y) < rms(alarm)
    assert head > -19. and body > -35. and dc < .00002
    assert seam == 0
    if key != "bed":
        assert peak(y[[0, -1]]) == 0.
    else:
        # One continuous 12 s rotation, no silence stitched across the boundary.
        cyclic = np.vstack((y[-96:], y[:96]))
        assert rms(cyclic) > .003 and peak(np.diff(cyclic[:, 0])) < .027
        assert peak(y[1] - y[-2]) < .002
    if c == 2:
        correlation = float(np.corrcoef(y.T)[0, 1])
        assert .42 < correlation < .99998
        assert rms(y.mean(axis=1)) / rms(y) > .85
        print(f"{key} stereo r={correlation:.4f}, no mono cancellation")


def event_timing(sounds):
    events = [
        ("cable", .0, 2.74, (550, 2110), .29, .139, 7),
        ("shore", .0, 3.91, (2200, 4560), .35, .214, 6),
        ("relief", .0, 1.26, (2200, 4560), .4, .24, 1),
        ("relief", 1.3, 5., (1095, 4250), .46, .218, 6),
        ("tap", 0., .39, (820, 3010), .29, .08, 1)
    ]
    for key, a, b, band, ratio, gap, count in events:
        attacks = count_impulses(sounds[key], a, b, band, ratio, gap)
        print(f"{key} {band[0]}–{band[1]} Hz attacks {attacks}")
        assert len(attacks) == count
        if key == "cable":
            assert attacks[-1] - attacks[-2] > .403
    # A fold-down should not make the two endings indistinguishable.
    a, b = (sounds[k].mean(axis=1) for k in ("shore", "relief"))
    snip = min(len(a), len(b))
    assert abs(np.corrcoef(a[:snip], b[:snip])[0, 1]) < .35


def preview(sounds, alarm, save):
    test = np.zeros((16 * SR, 2))
    test += np.tile(sounds["bed"], (2, 2))[:len(test)] * lin(-9.)
    for key, at, speed in (("tap", .31, 1.), ("tap", .87, .92), ("tap", 1.46, .84),
                           ("cable", 1.51, 1.), ("shore", 4.56, 1.), ("relief", 10.33, 1.)):
        y = sounds[key]
        if speed != 1.:
            source = np.arange(len(y))
            y = np.interp(np.arange(0, len(y), speed), source, y[:, 0])[:, None]
        start = round(at * SR)
        test[start:start + len(y)] += y * lin(CUTS[key][4])
    # Conservative absolute bound for bed + a simultaneous alarm + a key
    # and the louder of the two alternate endings, at suggested unity pan.
    levels = {k:intersample(v) * lin(CUTS[k][4]) for k, v in sounds.items()}
    worst = sum(levels[k] for k in ("bed", "cable", "tap")) + max(levels[k] for k in ("shore", "relief"))
    assert worst < .8
    assert max(levels.values()) < peak(alarm) * lin(-7.)
    assert max(levels.values()) * lin(-3.) < peak(alarm) * lin(-12.)
    print(f"unity pan peak bound={db(worst):.2f}dB; demo={db(peak(test)):.2f}dB, "
          f"base alarm={db(peak(alarm)):.2f}/{db(rms(alarm)):.2f}dBFS")
    if save:
        f = round(.08 * SR)
        test[:f] *= np.linspace(0, 1, f)[:, None]
        test[-f:] *= np.linspace(1, 0, f)[:, None]
        with wave.open(str(Path(__file__).with_name("audio_blindwell_preview.wav")), "wb") as path:
            path.setparams((2, 2, SR, len(test), "NONE", "not compressed"))
            path.writeframes(np.rint(test * 32767.).astype("<i2").tobytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--dry", action="store_true", help="Check in memory before emitting any game sound")
    opt = parser.parse_args()
    alarm = unpack((AUDIO / "alarm.wav").read_bytes())
    blobs = {name: render(name) for name in CUTS}
    decoded = {}
    for name, blob in blobs.items():
        path = AUDIO / f"blindwell_{name}.wav"
        if opt.check:
            assert path.read_bytes() == blob, f"{path.name}: PCM differs"
        decoded[name] = unpack(path.read_bytes() if opt.check else blob)
        decoded_metrics(name, decoded[name], alarm)
    event_timing(decoded)
    preview(decoded, alarm, opt.preview)
    for name, blob in blobs.items():
        path = AUDIO / f"blindwell_{name}.wav"
        if not opt.dry and not opt.check:
            path.write_bytes(blob)
            assert blob == path.read_bytes()
        print(hashlib.sha256(blob).hexdigest(), path.name)
    print(f"BLIND WELL AUDIO PASS files={len(blobs)} bytes={sum(map(len, blobs.values()))} "
          f"verified={opt.check} dry={opt.dry}")


if __name__ == "__main__":
    main()

