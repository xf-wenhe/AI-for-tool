"""Verify the local trailer by reading MP4 sample tables and decoding both streams.

No screenshots are repaired, and stderr is retained for review. The luminance
flags are a cut review aid only, not a medical or accessibility certification.
"""
import argparse, json, re, struct, subprocess
from pathlib import Path
import numpy as np
from trailer_edit import ff, safe_capture, timeline, sha, require, FPS, LOGO


def u32(b,o): return struct.unpack_from('>I',b,o)[0]


def boxes(data):
    start = 0
    while start+8 <= len(data):
        n, tag = u32(data,start), bytes(data[start+4:start+8]).decode('ascii')
        skip = 8
        if n == 1:
            n,skip = struct.unpack_from('>Q',data,start+8)[0],16
        if n == 0: n = len(data) - start
        require(n >= skip and start + n <= len(data), 'MP4 length')
        yield tag,data[start+skip:start+n]
        start += n


def track(data):
    media = dict(boxes(dict(boxes(data))['mdia']))
    kind = bytes(media['hdlr'][8:12]).decode('ascii')
    md = media['mdhd']
    base = 12 if md[0] == 0 else 20
    clock = u32(md,base)
    table = dict(boxes(dict(boxes(media['minf']))['stbl']))
    desc = table['stsd'][16:]
    codec = bytes(table['stsd'][12:16]).decode('ascii')
    times = table['stts']
    count = 0; ticks = 0; periods = set()
    for i in range(u32(times,4)):
        n,dt = struct.unpack_from('>II',times,8+8*i)
        count += n; ticks += n*dt
        periods.add(dt)
    sizes = table['stsz']
    require(count == u32(sizes,8), 'sample count mismatch')
    length = count*u32(sizes,4) or sum(struct.unpack_from('>%dI'%count,sizes,12))
    result = dict(codec=codec,seconds=ticks/clock,samples=count,kbps=round(length*8/(ticks/clock)/1000,3))
    if kind == 'vide':
        w,h = struct.unpack_from('>HH',desc,24)
        require(len(periods)==1, 'Not constant frame rate')
        result.update(width=w,height=h,fps=clock/next(iter(periods)))
    elif kind=='soun':
        result.update(channels=struct.unpack_from('>H',desc,16)[0],rate=u32(desc,24)>>16)
    return kind,result


def check_container(path,n,pilot):
    tracks = {}
    with path.open('rb') as fp:
        first=True
        while chunk:=fp.read(8):
            size,tag=struct.unpack('>I4s',chunk)
            require(size>=8,'Invalid stream box')
            if tag==b'moov':
                movie=fp.read(size-8)
                for k,v in boxes(memoryview(movie)):
                    if k=='trak':
                        kind,record=track(v)
                        require(kind not in tracks,'Unexpected duplicate track')
                        tracks[kind]=record
            elif tag==b'mdat':
                require(tracks,'Not faststart')
                fp.seek(size-8,1)
            else:
                fp.seek(size-8,1)
    require(len(tracks)==2,'Need exactly one video and one sound track')
    v,a=tracks['vide'],tracks['soun']
    require((v['codec'],v['width'],v['height'],v['fps'],v['samples'])==('avc1',1920,1080,30,n),'Unexpected image track: '+str(v))
    require(pilot or v['kbps'] >= 5000, 'Video bitrate below target')
    require((a['codec'],a['rate'],a['channels'])==('mp4a',48000,2) and abs(a['seconds']-n/30)<.045,'Unexpected audio: '+str(a))
    return tracks


def job(args):
    proc=subprocess.run([ff(),'-nostdin','-hide_banner','-xerror','-n','-filter_threads','2','-threads','2',*map(str,args)],
                       check=False,capture_output=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    text=proc.stderr.decode('utf-8','replace')
    require(proc.returncode==0, text[-1500:])
    return proc.stdout,text


def vision(movie,d,n,dataset,pilot):
    frames=dataset['cuts']
    out=['-an','-sn','-vf','scale=192:108:flags=area,format=rgb24','-f','rawvideo','-']
    raw,info=job(['-i',movie,*out])
    require('h264' in info and 'yuv420p' in info and 'aac' in info, 'Unexpected codec')
    vis=np.frombuffer(raw,np.uint8).reshape(-1,108,192,3)
    require(len(vis)==n,'Decode timing mismatch')
    # Read in short strips so the HD decode does not compete for graphics memory.
    means=[]; changes=[]; areas=[]
    last=None
    for ix in range(0,len(vis),24):
        rgb=vis[ix:ix+24].astype(np.float32)
        luma=.2126*rgb[:,:,:,0]+.7152*rgb[:,:,:,1]+.0722*rgb[:,:,:,2]
        means.extend(luma.mean(axis=(1,2)))
        if last is not None:
            luma=np.concatenate((last,luma))
        last=luma[-1:].copy()
        diff=np.abs(np.diff(luma,axis=0))
        changes.extend(diff.mean(axis=(1,2)))
        areas.extend((diff>56).mean(axis=(1,2)))
    means=np.asarray(means)
    jumps=np.abs(np.diff(means))
    changes=np.asarray(changes)
    game_count=len(dataset['source'])
    require(np.min(means[:max(1,game_count-9)])>8.,'Check dark frame')
    require(np.max(means)<207.,'Bright frame')
    rates=[]
    at=0
    for name,c,t,count in frames:
        steps=changes[at:at+count-1]
        rates.append(dict(cut=name,median=float(np.median(steps)),active=int((steps>.3).sum()),frames=count,
                          first=at,startRaw=dataset['source'][at],lastRaw=dataset['source'][at+count-1],
                          cutDelta=float(jumps[at-1]) if at else 0.))
        require((steps>.3).sum() > count*.20, 'Inspect motion in ' + name)
        at += count
    flags=np.flatnonzero((np.asarray(areas)>.36)|(jumps>30))+1
    source,_=job(['-framerate','30','-i',str(d/'frames/%05d.png'),*out])
    original=np.frombuffer(source,np.uint8).reshape(-1,108,192,3)
    require(len(original)==game_count+(0 if pilot else 55),'Unexpected original count')
    original=original[dataset['source']]
    keep=game_count if pilot else game_count-9
    errs=np.concatenate([np.abs(original[i:min(keep,i+24)].astype(np.int16)-vis[i:min(keep,i+24)]).mean(axis=(1,2,3))
                         for i in range(0,keep,24)])
    require(np.max(errs)<9.,'Mismatch to overscan-free originals')
    result=dict(meanError=float(errs.mean()),maxError=float(errs.max()),reviewFrames=flags.tolist(),
                brightest=float(np.max(means)),darkestBeforeTail=float(np.min(means[:keep])),
                maxMeanTransition=float(jumps.max()),cuts=rates)
    return result


def ears(movie,n):
    samples,log=job(['-i',movie,'-vn','-af','ebur128=peak=true','-ac','2','-ar','48000','-f','f32le','-'])
    z=np.frombuffer(samples,'<f4').reshape(-1,2)
    require(abs(len(z)-n/FPS*48000)<1400 and np.isfinite(z).all(),'Wrong audio length or nonfinite')
    tail=log.split('Summary:')[-1]
    integral=float(re.search(r'I:\s+(-?[0-9.]+) LUFS',tail)[1])
    tpk=float(re.search(r'Peak:\s+(-?[0-9.]+) dB',tail)[1])
    require(-30<integral< -12 and tpk <= -1.0 and np.max(np.abs(z))<1.,'Inspect trailer mix')
    mono=(z[:,0]+z[:,1])*.5
    ratio=float(np.sqrt(np.mean(mono*mono)/np.mean(z*z)))
    require(ratio > .6,'Phase cancellation')
    return dict(peak=float(np.abs(z).max()),LUFS=integral,dBTP=tpk,monoRatio=ratio,samples=len(z))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('capture')
    args=parser.parse_args()
    d,m,full=safe_capture(args.capture)
    dataset=timeline(full)
    pilot=m['phase']=='pilot'
    require(m['phase']!='route','No film in route rehearsal')
    path=d/('camera-proof.mp4' if pilot else 'StillwaterSignal_Gameplay_SC.mp4')
    n=len(dataset['source'])+dataset['tail']
    proof=dict(phase=m['phase'],sha256=sha(path),frames=n,gameplay=len(dataset['source']),
               rawFrames=m['count'],titleFrames=dataset['tail'],drawMs=m['drawMs'],elapsedMs=m['elapsedMs'],
               soundSource="original game stems re-edited to gameplay actions; not a live mix",
               seconds=n/FPS,sourceHash=sha(d/'original-frames.sha256'),mixHash=sha(d/'score.json'))
    proof['tracks']=check_container(path,n,pilot)
    proof['audio']=ears(path,n)
    proof['visual']=vision(path,d,n,dataset,pilot)
    if not pilot:
        proof['markHash']=sha(LOGO)
    (d/'verification.json').write_text(json.dumps(proof,indent=2),encoding='utf-8')
    print('TRAILER_VERIFY',json.dumps(proof,ensure_ascii=True),flush=True)


if __name__=='__main__':
    main()
