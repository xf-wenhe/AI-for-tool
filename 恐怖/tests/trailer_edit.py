"""Edit the game's own direct render sequence, never a desktop or screenshot slideshow.
Usage: python -B tests/trailer_edit.py build/trailer-{route,pilot,take}-... [--mix-only]
The route rehearsal only creates a scratch score. No invented image inputs.
"""
from pathlib import Path
import argparse, hashlib, json, math, re, subprocess, wave
import imageio_ffmpeg
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
LOGO = ROOT / 'marketing/steam/library_logo.png'
SOUNDS = ROOT / 'assets/audio'
RATE = 24000
FPS = 30
GAP = RATE // FPS
SURFACE = ('wet','tile','wet','grate','grate')
CUES = {'dock_power':'switch','pump_a':'valve'}
TITLE_FRAMES = 102
# Conservative whole-frame in/out trims: lamps-off single frame and residual
# intro text; partially visible route listing; valve values after actuation.
TRIMS = {'switch':(0,1), 'hospital':(12,0), 'turbines':(8,0), 'gauge':(0,34)}


def require(test, why):
    if not test:
        raise ValueError(why)


def sha(path):
    with Path(path).open('rb') as fp:
        return hashlib.file_digest(fp, 'sha256').hexdigest()


def ff():
    loc = Path(imageio_ffmpeg.__file__).resolve().parent / 'binaries'
    exe = sorted(loc.glob('ffmpeg-win-x86_64-*.exe'))
    require(len(exe) == 1, 'One pre-existing bundled Windows ffmpeg binary required. No download.')
    return str(exe[0])


def safe_capture(path):
    d = Path(path).resolve(strict=True)
    require(d.parent == (ROOT/'build').resolve() and re.fullmatch(r'trailer-(route|pilot|take)-[0-9TZ-]+[0-9a-f]{7}', d.name), 'Unexpected source root')
    marker = json.loads((d/'capture.json').read_text(encoding='utf-8'))
    proof = (d/'capture.log').read_text(encoding='utf-8')
    data = json.loads((d/'trace.json').read_text(encoding='utf-8'))
    for field, file in [('traceHash','trace.json'),('proof','capture.log')]:
        require(marker[field].lower() == sha(d/file), 'Capture hash mismatch: ' + field)
    for field in ('width','height','fps','physics'):
        require(data[field] == {'width':1920,'height':1080,'fps':30,'physics':60}[field], field)
    phase = data['phase']
    require(marker['phase'] == phase and d.name.startswith('trailer-' + phase + '-'), 'Phase mismatch')
    done = 'STILLWATER_WALK_OK route=guide difficulty=story'
    require(done in proof and not re.search('^(ERROR|WARNING|SCRIPT ERROR|STILLWATER_WALK_FAIL)', proof, re.M), 'Rejected run')
    at = 0
    for name, chapter, tick, count in data['cuts']:
        frames = data['observations'][at:at+count]
        require(len(frames) == count and all(f[0] == name and f[1] == tick + 2*i for i,f in enumerate(frames)), name + ' not contiguous')
        path = np.array([f[2] for f in frames])
        speed = np.linalg.norm(np.diff(path,axis=0),axis=1)
        require(np.sum(speed) > 3. and np.max(speed) < .323, name + ' discontinuity')
        at += count
    require(at == len(data['observations']) == marker['count'], 'Observation count')
    if phase != 'pilot':
        require([x[0] for x in data['cuts']] == ['breakwater','switch','hospital','archive','turbines','gauge','tower'], 'Unexpected cut order')
        require(at >= 25*FPS and 30*FPS <= at+TITLE_FRAMES <= 45*FPS, 'Too short/long')
        require(sum(f[5] and f[0] == 'archive' for f in data['observations']) > 30, 'No crouch')
        require(max(f[7] for f in data['observations'] if f[0] == 'archive') > .04, 'Missing threat')
        require(any(f[6] and f[0] == 'switch' for f in data['observations']), 'Lamp not visible')
    return d, marker, data


def timeline(raw):
    if raw['phase']=='pilot':
        return dict(raw,source=list(range(len(raw['observations']))),tail=0)
    cuts=[]; source=[]; at=0
    for name,chapter,tick,count in raw['cuts']:
        trim_in,trim_out=TRIMS.get(name,(0,0))
        source.extend(range(at+trim_in,at+count-trim_out))
        cuts.append([name,chapter,tick+trim_in*2,count-trim_in-trim_out])
        at+=count
    require(len(source)==817 and set(range(at))-set(source)==set([*range(233,246),*range(519,527),*range(701,735)]),'Unexpected frame layout')
    return dict(raw,cuts=cuts,source=source,tail=TITLE_FRAMES,observations=[raw['observations'][i] for i in source])


def load_clip(key):
    require(re.fullmatch('[a-z0-9_]+', key), 'Invalid sound')
    p = SOUNDS / (key + '.wav')
    with wave.open(str(p), 'rb') as fp:
        nch = fp.getnchannels()
        require(fp.getframerate() == RATE and fp.getsampwidth() == 2 and nch in (1,2), key)
        x = np.frombuffer(fp.readframes(fp.getnframes()), dtype='<i2').reshape(-1,nch).astype(np.float64)/32768.
    if nch == 1:
        x = np.repeat(x, 2, axis=1)
    return x, sha(p)


def mix(data):
    # Real footsteps/actions from observed physics; atmospheric stems are cut
    # separately, not presented as a continuous recording of the player's mix.
    cache, layers, used, stems = {}, [], [], {}
    n = len(data['observations'])
    full = data['phase'] != 'pilot'
    total = (n + data['tail'])*GAP
    output = np.zeros((total,2), dtype=np.float64)
    def sound(key, start, gain, length=0., attack=.01, fade=.09, pan=0., offset=0.):
        if key not in cache:
            cache[key],stems[key] = load_clip(key)
        clip = cache[key]
        index = round(start*RATE)
        count = round(length*RATE) if length else len(clip)
        count = min(count,total-index)
        if count <= 0:
            return
        s = (np.arange(count)+round(offset*RATE)) % len(clip)
        env = np.full(count,gain)
        a,b = min(count,round(attack*RATE)),min(count,round(fade*RATE))
        if a: env[:a] *= np.sin(np.linspace(0,np.pi/2,a)) ** 2
        if b: env[-b:] *= np.cos(np.linspace(0,np.pi/2,b)) ** 2
        pair = clip[s] * np.array([math.sqrt(1.-pan),math.sqrt(1.+pan)]) * env[:,None]
        if index < 0:
            pair = pair[-index:]
            index = 0
        output[index:index+len(pair)] += pair
        layers.append(dict(key=key,t=round(start,4),s=round(len(pair)/RATE,4),gain=gain,pan=pan,offset=offset))
    segments = {}
    step = 0
    for name, chapter, first, frames in data['cuts']:
        start = step/FPS
        end = (step + frames)/FPS
        segments[name] = start
        count = 0
        for c,tick,kind,value in data['events']:
            if c != chapter or tick < first or tick >= first+2*frames:
                continue
            t = start + (tick-first)/60.
            if kind == 'step':
                key = SURFACE[c] + str(count%3+1)
                sound(key, t, .16 if value < .2 else .375, attack=.002, fade=.06, pan=(.105 if count%2 else -.105))
                count += 1
            elif kind == 'lamp':
                sound('lamp',t,.50,attack=.002)
            elif kind == 'use':
                require(value in CUES, 'Unscored use: ' + str(value))
                if value == 'pump_a':
                    sound('machinery',t,.46,attack=.008,fade=.72)
                sound(CUES[value], t, .29 if value == 'pump_a' else .62, attack=.003, fade=.28)
                used.append(value)
            elif kind == 'cue' and value in ['listen','lost','chase']:
                sound(value,t,.38,fade=.35)
        step += frames
    if full:
        require(used == ['dock_power','pump_a'], 'Real interaction pair missing')
        dock, ward, stacks = segments['switch'],segments['hospital'],segments['archive']
        pumps, valve, tower = segments['turbines'],segments['gauge'],segments['tower']
        card = n/FPS
        # A tide separating the two playable exterior shots. Gaps let real
        # step, lamp and relay transients read even on a mono fold-down.
        sound('rain',-.1,.68,dock+.88,.21,.93,offset=1.25)
        sound('tide',-.26,.43,ward+.43,.42,1.12,offset=3.15)
        sound('signal',dock-.65,.20,ward-dock+1.10,1.,.76,offset=8.)
        sound('ward',ward-.65,.56,stacks-ward+1.35,.72,.85,offset=3.8)
        sound('carriage',ward+.23,.22,attack=.16,fade=.5,pan=-.25)
        sound('spool',stacks-.43,.55,pumps-stacks+.96,.61,.66,offset=4.1)
        sound('strain',stacks-.12,.295,pumps-stacks+.39,1.9,.86)
        sound('pulse',stacks+1.15,.245,pumps-stacks-.64,.83,.71)
        sound('turbine',pumps-.5,.62,tower-pumps+1.05,.67,.93,offset=1.9)
        sound('tide',tower-.75,.51,card-tower+1.6,.91,1.8,offset=7.88)
        sound('beacon',tower-.36,.69,card-tower+3.63,.68,1.83,offset=4.82)
        sound('insulator',tower+.45,.20,attack=.18,fade=.34,pan=.32)
        sound('chime',card-.02,.38,attack=.04,fade=.69)
    else:
        sound('rain',0.,.68,n/FPS,.06,.11,offset=2.35)
    # One gentle soundtrack bus, no AGC that would exaggerate the quiet breaks.
    a=min(len(output)//4,round(.075*RATE))
    output[:a] *= np.linspace(0.,1.,a)[:,None]
    output[-a:] *= np.linspace(1.,0.,a)[:,None]
    peak = float(np.max(np.abs(output)))
    require(.03 < peak < 1.5, 'Implausible stem sum')
    level = min(10**(-3.6/20)/peak,1.65)
    output *= level
    require(np.isfinite(output).all(), 'Non-finite PCM')
    samples = np.round(output*32767).astype('<i2')
    return samples,dict(mix='edited original game stems, sourced keyboard/footfall timings, not live audio',sources=stems,
                        layers=layers,gain=level,peak=float(abs(output).max()),rms=float(np.mean(output**2)**.5))


def encode(d, data, soundfile):
    n = len(data['observations'])
    args = [ff(),'-nostdin','-hide_banner','-v','error','-n','-threads','2','-framerate','30','-i',str(d/'frames/%05d.png')]
    logo = data['phase']=='take'
    if logo:
        require(sha(LOGO)=='15e8783ce6cd71b81e38179dbd5be729e8c67f29e7b358dc8cfbc0faf40b2c2c', 'unexpected mark')
        args += ['-loop','1','-framerate','30','-i',str(LOGO)]
    args += ['-i',str(soundfile)]
    if logo:
        color = '0x07141D'
        tail = data['tail']
        pick = "select='not(between(n,233,245)+between(n,519,526)+between(n,701,734))'"
        chain = (f'[0:v]{pick},format=rgb24,setsar=1,trim=end_frame={n},setpts=N/(30*TB),'
                 f'fade=t=out:s={n-9}:n=9:c={color}[play];'
                 f'color=c={color}:size=1920x1080:rate=30,format=rgb24,trim=end_frame={tail},setpts=N/(30*TB)[ink];'
                 '[1:v]scale=1000:-2:flags=lanczos,format=rgba[mark];'
                 '[ink][mark]overlay=(W-w)/2:(H-h)/2:format=rgb:shortest=1,format=rgb24,setsar=1,'
                 f'fade=t=in:s=0:n=10:c={color},fade=t=out:s={tail-19}:n=19:c={color}[card];'
                 '[play][card]concat=n=2:v=1:a=0,setpts=N/(30*TB),')
    else:
        chain = '[0:v]format=rgb24,setsar=1,'
    chain += 'scale=iw:ih:out_color_matrix=bt709:out_range=tv,format=yuv420p[v]'
    target = d / ('StillwaterSignal_Gameplay_SC.mp4' if logo else 'camera-proof.mp4')
    args += ['-filter_complex_threads','2','-filter_complex',chain,'-map','[v]','-map','2:a' if logo else '1:a',
             '-map_metadata','-1','-metadata','title=Stillwater Signal | Gameplay' if logo else 'title=Camera test',
             '-c:v','libx264','-threads','3','-preset','veryfast','-profile:v','high','-level:v','4.1','-pix_fmt','yuv420p',
             '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-color_range','tv',
             '-fps_mode','cfr','-r','30','-g','60','-b:v','20M','-maxrate:v','26M','-bufsize:v','40M',
             '-c:a','aac','-b:a','192k','-ar','48000','-ac','2','-movflags','+faststart',str(target)]
    subprocess.run(args,stdin=subprocess.DEVNULL,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    return target


def main():
    p=argparse.ArgumentParser()
    p.add_argument('capture')
    p.add_argument('--mix-only',action='store_true')
    args=p.parse_args()
    d, marker, raw=safe_capture(args.capture)
    data=timeline(raw)
    samples, report=mix(data)
    report['edit']=dict(sourceFrames=data['source'],cuts=data['cuts'],titleFrames=data['tail'],endFade=9 if data['tail'] else 0)
    soundfile=d/'score.wav'
    with wave.open(str(soundfile),'wb') as audio:
        audio.setparams((2,2,RATE,len(samples),'NONE','not compressed'))
        audio.writeframes(samples.tobytes())
    report['pcmFile']=sha(soundfile)
    (d/'score.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print('TRAILER_SOUND seconds=%g inputs=%d peak=%.5f rms=%.5f sha=%s' %
          (len(samples)/RATE,len(report['sources']),report['peak'],report['rms'],report['pcmFile']),flush=True)
    if args.mix_only or data['phase']=='route':
        return
    paths=sorted((d/'frames').glob('*.png'))
    require(len(paths)==marker['count']==marker['png'] and sum(p.stat().st_size for p in paths)==marker['bytes'], 'Frame list mismatch')
    with (d/'original-frames.sha256').open('w',encoding='ascii') as fp:
        for i,path in enumerate(paths):
            require(path.name == '%05d.png'%i and path.resolve().parent == d/'frames','Unexpected filename')
            with path.open('rb') as f:
                head=f.read(24)
            require(head[:8]==bytes.fromhex('89504e470d0a1a0a') and head[16:]==bytes.fromhex('0000078000000438'),'Non-HD PNG')
            fp.write(f'{sha(path)}  {path.name}\n')
    target=encode(d,data,soundfile)
    print('TRAILER_ENCODE',target.name,target.stat().st_size,sha(target),flush=True)


if __name__=='__main__':
    main()
