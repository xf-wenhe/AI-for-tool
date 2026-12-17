"""Original offline PCM synthesis and deterministic checks for 空站群.
No recordings, microphones, audio drivers, other assets or external services.
From game2: python -B tests/audio_ghost_station.py --write
            python -B tests/audio_ghost_station.py --check
A dry run (no flags) renders to memory. --write never replaces different files.
Requires NumPy, Python 3. This suite never invokes Godot or writes import metadata.
"""
import argparse
from hashlib import sha256
from io import BytesIO
import os
from pathlib import Path
import wave

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

BASE = Path(__file__).resolve().parents[1] / "assets" / "audio"
SR = 24000
JOIN = 38400  # a shared 1.6 s power-balanced lap for both wind channels
PI = np.pi
TAU = 2.0 * PI
# length, channels, peak dBFS limit, integrated dBFS target, game trim, seed
PLAN = {
    "bed":   (14.00, 2, -14.5, -27.2, -10.0, 1307),
    "south": (3.16, 1, -12.5, -26.1,  -6.0, 1173),
    "east":  (2.41, 1, -12.4, -26.2,  -6.5, 7861),
    "north": (2.56, 1, -12.5, -26.2,  -6.0, 8521),
    "west":  (2.98, 1, -12.6, -26.2,  -6.0, 4659),
    "keep":  (5.68, 2, -12.8, -25.8,  -5.5, 1181),
    "shade": (5.64, 2, -12.8, -25.8,  -5.5, 2473),
}


def amp(db):
    return 10 ** (db / 20.0)


def db(x):
    return 20.0 * np.log10(max(1e-13, float(x)))


def power(x):
    return np.sqrt(np.mean(np.square(x)))


def peak(x):
    return np.max(np.abs(x))


def mist(rng, t, lo, hi):
    """Independent filtered air with no speech, ticks or semantic coding."""
    f = np.fft.rfftfreq(t.size, 1.0 / SR)
    width = np.maximum(f, 1.) / lo
    curve = np.sqrt((1. - 1. / (1. + width**8)) / (1. + (f / hi)**10))
    curve[0] = 0.
    x = np.fft.irfft(np.fft.rfft(rng.standard_normal(t.size)) * curve, n=t.size)
    return x / power(x)


def ease(x):
    x = np.clip(x, 0., 1.)
    return x * x * (3. - 2. * x)


def veil(t, a, b, rise, fall):
    return ease((t-a) / rise) * ease((b-t) / fall)


def arch(t, center, span):
    return np.exp(-((t - center) / span)**2)


def pair(mid, side):
    return np.stack((mid + side, mid - side), axis=1)


def bed(t, rng):
    # A wave pushes up through a floating plank floor. The side signal has
    # no reference to a tower or bearing. Both channels share the same lap.
    wash = .48 + .22*np.sin(t*1.21 + .85*np.sin(t*.716)) + .09*np.cos(t*3.27)
    spray = .22 + .13*np.sin(.818*t + .1*np.sin(t*.57)) + .12*wash
    a = mist(rng,t,58,219)
    b = mist(rng,t,273,1156)
    d = mist(rng,t,1215,3113)
    total = wash * (.19*a + .027*b) + spray * (.128*b + .036*d)
    total += .043*np.sin(TAU*79.3*t + .23*np.cos(t*1.72)) * (.9 - .44*wash)
    for at, pitch in ((1.83,135.), (6.39,126.), (10.20,148.), (13.41,123.)):
        # Wet timber flexes with the swell, not a rhythmic sentinel.
        u = t - at
        bend = TAU*pitch*u + .65*np.sin(10.*u)
        total += arch(u,0,.36)*(.067*np.sin(bend)+.029*np.sin(bend*1.526))
        total += arch(u,.14,.21)*.024*mist(rng,t,348,708)
    width = (.019+.013*spray)*mist(rng,t,372,1355)
    width += .021*mist(rng,t,105,421) + .009*d
    raw = pair(total, width)
    n = t.size - JOIN
    angle = .5*PI*ease(np.linspace(0.,1.,JOIN))
    weights = np.column_stack((np.sin(angle),np.cos(angle)))
    assert peak(np.sum(weights**2,axis=1)-1.)<1e-12
    lap = raw[:JOIN]*weights[:,0,None] + raw[n:]*weights[:,1,None]
    out = np.concatenate((lap,raw[JOIN:n]))
    assert np.allclose(out[0],raw[n]) and np.allclose(out[JOIN-1],raw[JOIN-1])
    assert min(power(x) for x in np.array_split(lap,6)) > .3*power(out)
    out -= out.mean(axis=0)
    # Place the final PCM cut on a naturally quiet, flat portion, not silence.
    grad = np.diff(out,axis=0,prepend=out[-1:])
    speed = np.linalg.norm(grad,axis=1)
    score = speed*8 + np.roll(speed,1) + np.roll(speed,-1)
    out = np.roll(out,-int(np.argmin(score)),axis=0)
    out[0] = out[-1] = (out[0]+out[-1])*.5
    return out


def south(t, rng):
    # Two decommissioned bell mouths. Only the breeze excites the air columns.
    pressure = veil(t,.013,3.1,.81,1.5) * (.72+.18*np.cos(3.45*t)+.08*np.cos(6.2*t))
    wind = .19*mist(rng,t,87,322) + .044*mist(rng,t,363,1177)
    hollow = np.zeros_like(t)
    for f,g,k in ((101.7, .47,.47),(153.1,.31,.59),(204.5,.21,.21),
                  (325.7,.123,.33),(412.4,.061,.17),(568.5,.048,.42)):
        sway = .46*np.sin(3.1*t + k)+.6*np.cos(1.14*t)
        hollow += g*np.sin(TAU*f*t + sway)*(1. + .205*np.cos(k+6.41*t))
    flutter = .045*mist(rng,t,821,1437)*arch(t,1.44,.33)
    return pressure*(wind+hollow)+flutter


def east(t, rng):
    # Drops slide down a wet copper staff. No discrete tick count is a code.
    y = .043*mist(rng,t,660,2728)*arch(t,1.08,.56)
    air = mist(rng,t,1900,5200)
    for at, pitch, size in ((.125,1236.,.82),(.681,986.,.59),(.754,1359.,.27),
                             (1.191,1109.,.43),(1.556,873.,.56)):
        u = np.maximum(0.,t-at)
        a = 1.-np.exp(-u/.003)
        y += size*a*np.exp(-u/.084)*np.sin(TAU*pitch*(u-.0026*np.exp(-u/.022)))
        y += size*a*(.23*air*np.exp(-u/.013) + .22*np.sin(TAU*483.3*u)*np.exp(-u/.247))
        y += size*a*.102*np.sin(TAU*1861.2*u)*np.exp(-u/.177)
    y += .04*np.sin(TAU*(1120*t-109*t*t))*arch(t,.976,.314)
    return y


def north(t, rng):
    # Fibre tension, a small rubber chirp and two low, damp fabric folds.
    lift = arch(t,.72,.29)
    bend = TAU*(152*t+94*t*t)+.29*np.sin(76*t)+.18*np.sin(103*t)
    y = lift*(.125*np.sin(bend) + .054*np.sin(bend*1.825) + .083*mist(rng,t,226,922))
    y += .082*mist(rng,t,911,3157)*arch(t,.49,.155)
    fold = mist(rng,t,92,531)
    breath = mist(rng,t,928,3265)
    for at, weight in ((1.24,.9),(1.61,.48),(1.85,.19)):
        u = np.maximum(t-at,0.)
        decay = (1-np.exp(-u/.021))*np.exp(-u/.113)
        y += weight*decay*(.43*np.sin(TAU*(133*u-.009*np.exp(-u/.05)))+.312*fold+.112*breath)
    return y


def west(t, rng):
    # Broadband wind through the cups; the empty oilskin drags irregularly.
    rise = veil(t,0.,2.97,.43,.76)
    rpm = TAU*(1.99*t + .53*t*t)+.19*np.sin(4.9*t)
    gust = .56 + .24*np.cos(rpm) + .11*np.cos(rpm*2+.6)
    y = rise*gust*(.19*mist(rng,t,214,924)+.113*mist(rng,t,1306,2873))
    y += rise*.029*np.sin(TAU*571.2*t+.61*np.sin(rpm))
    y += rise*.022*np.sin(TAU*702.7*t+.29*np.sin(1.6*rpm))
    drag = .235*arch(t,1.827,.105)+.085*arch(t,2.025,.175)
    y += drag*(.76*mist(rng,t,1076,3890)+.3*mist(rng,t,148,480))
    return y


def keep(t, rng):
    # Leave a light: warmth comes from settling filament harmonics, never
    # from a success fanfare or an announced answer.
    wind = .07*mist(rng,t,124,663)+.026*mist(rng,t,877,2488)
    wobble = .6*np.sin(22*t)*np.exp(-1.41*t)
    low = np.sin(TAU*108.43*t + wobble) + .52*np.sin(TAU*216.86*t - wobble)
    soft = .44*np.sin(TAU*324.15*t + .42*np.cos(1.97*t))
    soft += .13*np.sin(TAU*541.1*t + .61*np.cos(.84*t))
    ember = .026*mist(rng,t,679,1939)*arch(t,.95,.47)
    y = wind + ember + .139*low*veil(t,.23,5.55,2.11,2.56)
    y += .148*soft*veil(t,.07,5.54,1.11,2.28)
    side = .029*mist(rng,t,214,1491)+.015*np.sin(TAU*218.32*t)*arch(t,2.27,1.47)
    return pair(y, side)


def shade(t, rng):
    # Draw the cover: wet cloth across metal, filtered wind and an uneven
    # pane cooling. Frequency descends continuously rather than stepping notes.
    shut = .14*arch(t,.72,.31)+.19*arch(t,1.16,.044)
    behind = .084*mist(rng,t,84,322)+.03*mist(rng,t,492,1180)
    rail = shut*(.75*mist(rng,t,651,3084)+.43*mist(rng,t,269,500))
    glass = np.sin(TAU*(401.13*t-5.8*t*t)) + .41*np.sin(TAU*(614.8*t-7.1*t*t))
    y = behind*(1.-.68*ease((t-1.)/.67))+rail
    y += .123*glass*veil(t,.91,5.51,.62,3.22)
    side = .032*mist(rng,t,351,1649)*(1.-.48*ease(t-1.2))
    return pair(y,side)


RECIPES = dict(bed=bed,south=south,east=east,north=north,west=west,keep=keep,shade=shade)


def render(id):
    length, channels, ceiling, target, _, seed = PLAN[id]
    frames = round(length*SR)
    t = np.arange(frames+(JOIN if id=="bed" else 0)) / SR
    x = RECIPES[id](t,np.random.default_rng(seed)).reshape((frames,channels))
    if id!="bed":
        # Envelopes close at zero before quantisation, no hard-cut tails.
        fade = veil(t,0,t[-1],.034,.166)[:,None]
        if id in ("keep","shade"):
            fade = veil(t,0,t[-1],.186,.862)[:,None]
        # Link the stereo pair. Round only high transients before normalising
        # to keep quiet endings equally audible, without flattening the tails.
        raw = x*fade
        crest = np.max(np.abs(raw),axis=1,keepdims=True)/(4.27*power(raw))
        x = raw/np.power(1.+crest**6,1./6.)
        x -= fade*x.sum(axis=0)/fade.sum()
    x *= min(amp(target)/power(x), amp(ceiling)/peak(x))
    return np.rint(x*32768).astype("<i2")


def pack(samples):
    buf = BytesIO()
    with wave.open(buf,"wb") as stream:
        stream.setnchannels(samples.shape[1])
        stream.setsampwidth(2)
        stream.setframerate(SR)
        stream.writeframes(samples.tobytes())
    return buf.getvalue()


def decode(blob):
    with wave.open(BytesIO(blob),"rb") as stream:
        assert stream.getframerate()==SR and stream.getsampwidth()==2
        assert stream.getcomptype()=="NONE"
        n, c = stream.getnframes(), stream.getnchannels()
        raw = stream.readframes(n)
        return np.frombuffer(raw,dtype="<i2").reshape(n,c)


def intersample(x):
    # Ideal zero-padded 4x interpolation; the old Nyquist becomes paired.
    z = np.fft.rfft(x,axis=0)
    if len(x)%2==0:
        z[-1] *= .5
    return peak(np.fft.irfft(z,n=4*len(x),axis=0))*4


def color(x):
    mono = np.mean(x,axis=1)
    spectrum = np.abs(np.fft.rfft(mono))**2
    hz = np.fft.rfftfreq(len(mono),1./SR)
    fractions = np.array([spectrum[(hz>=lo)&(hz<hi)].sum() for lo,hi in
                          ((30,240),(240,760),(760,1600),(1600,4600))])/spectrum.sum()
    return (hz*spectrum).sum()/spectrum.sum(), fractions


def meter(id, blob):
    samples = decode(blob)
    t, channels, ceiling, target, gain, _ = PLAN[id]
    x = samples.astype(float)/32768
    assert x.shape==(round(t*SR),channels) and np.all(np.isfinite(x))
    assert peak(x.mean(axis=0)) < .00005 and np.max(abs(samples)) < 26000
    ip = intersample(x)
    c, bands = color(x)
    print(f"{id:5s} {samples.shape} sample={db(peak(x)):6.2f} true={db(ip):6.2f} "
          f"rms={db(power(x)):6.2f} centroid={c:5.0f} bands={bands.round(3)} "
          f"PCM_SHA256={sha256(samples.tobytes()).hexdigest()}")
    assert db(peak(x)) <= ceiling+.01 and db(ip) < -11.
    assert -34. < db(power(x)) <= target+.01
    if channels==2:
        correlation = np.corrcoef(x.T)[0,1]
        fold = power(np.mean(x,axis=1))/power(x)
        print(f"{id:5s} stereo={correlation:.4f} mono={db(fold):.2f} dB")
        assert .46 < correlation < .9995 and fold > .85
    if id=="bed":
        assert np.array_equal(samples[0],samples[-1])
        window = np.concatenate((x[-1440:],x[:1440]))
        slope = np.abs(np.diff(window,axis=0))
        assert power(window) > power(x)*.27
        assert peak(slope) < .062 and peak(slope[1438:1441]) < .005
        tiled = np.tile(samples,(3,1))
        for edge in (len(samples),len(samples)*2):
            assert np.array_equal(tiled[edge-1],tiled[edge])
        print("bed seam LSB:", samples[0].astype(int)-samples[-1].astype(int),
              f"adjacent slope={peak(slope[1438:1441]):.6f}")
    else:
        assert peak(samples[[0,-1]])==0
        assert peak(x[-48:])<.0015
    return x,ip*amp(gain)


def palette(sounds, levels):
    # Environmental textures remain distinct after folding to mono.
    timber = {id:color(y) for id,y in sounds.items()}
    for family in [("south","east","north","west"),("keep","shade")]:
        energies = [db(power(sounds[id]))+PLAN[id][4] for id in family]
        assert max(energies)-min(energies) < 1.7
    assert timber["south"][1][0]>.57
    assert timber["east"][1][2]>.41
    assert timber["north"][1][1]>.16
    assert timber["west"][1][3]>.17
    assert timber["keep"][0]+90. < timber["shade"][0]
    assert timber["keep"][1][0] > timber["shade"][1][0]
    # Worst allowed overlap on our dedicated layer at unity master gain.
    # Finals replace ambience. A single site plays at any given time.
    same = max(levels["keep"],levels["shade"],
               levels["bed"]+max(levels[k] for k in ("south","east","north","west")))
    assert same < .27
    # More conservative bound: delayed releases of ALL sources plus loud
    # overlap still leave local headroom; never measure or alter system audio.
    all_bound = sum(levels.values())
    assert all_bound<.99
    print(f"peak bound valid={db(same):.2f} dBTP accidental_all={db(all_bound):.2f} dBTP")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write",action="store_true",help="only create missing approved assets")
    group.add_argument("--check",action="store_true",help="compare existing WAVs against generator")
    args = parser.parse_args()
    blobs = {id:pack(render(id)) for id in PLAN}
    paths = {id:BASE/f"ghost_station_{id}.wav" for id in PLAN}
    sounds, levels = {}, {}
    for id in PLAN:
        sounds[id],levels[id] = meter(id,blobs[id])
    palette(sounds,levels)
    if args.write or args.check:
        for id,path in paths.items():
            if path.exists() and path.read_bytes()!=blobs[id]:
                raise RuntimeError(f"refusing non-identical asset {path.name}")
    if args.write:
        for id,path in paths.items():
            if not path.exists():
                with path.open("xb") as dest:
                    dest.write(blobs[id])
    if args.write or args.check:
        for id,path in paths.items():
            data = path.read_bytes()
            assert data==blobs[id] and np.array_equal(decode(data),render(id))
            print(f"{path.name} {len(data)} WAV_SHA256={sha256(data).hexdigest()}")
    tag = "exact" if args.write or args.check else "memory"
    print("AUDIO_GHOST_STATION PASS",tag,len(blobs),"WAVs")


if __name__ == "__main__":
    main()
