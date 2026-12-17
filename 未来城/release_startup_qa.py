"""Release negative-start tests: real Edge with missing optional dependency and WebGL disabled."""
from pathlib import Path
from uuid import uuid4
from hashlib import sha256
from shutil import rmtree
from playwright.sync_api import sync_playwright
from tools.verify_release import extract_checked

ROOT=Path(__file__).resolve().parent
ZIP=ROOT / 'build' / 'releases' / 'NEON-DRIFT-Windows-expanded-20261214T140558Z.zip'
assert sha256(ZIP.read_bytes()).hexdigest().upper() == '2CCF271922EB0198EAABE45FFA0E8E531BC3F3E1F86A4C354C25E4C189428F2C'
build=(ROOT / 'build').resolve(strict=True)
dest=build / ('qa-startup-' + uuid4().hex)
assert dest.parent == build and not dest.exists()
dest.mkdir()
try:
    extract_checked(ZIP,dest)
    url=(dest / 'index.html').as_uri()
    with sync_playwright() as p:
        for case in ('webgl-disabled','one-asset-missing'):
            args=['--disable-background-networking', '--disable-gpu', '--disable-webgl']
            browser=p.chromium.launch(channel='msedge',headless=True,args=args)
            context=browser.new_context(offline=True,viewport={'width':800,'height':450})
            page=context.new_page()
            lock=[]
            network=[]
            page.on('request',lambda r:network.append(r.url) if r.url.startswith(('http:','https:')) else None)
            page.expose_binding('lockAudit',lambda *args:lock.append(1))
            page.add_init_script("""Object.defineProperty(Element.prototype,'requestPointerLock',{value(){window.lockAudit();throw new Error('forbidden');}});""")
            if case=='one-asset-missing':
                context.route('**/vendor/three.min.js',lambda request:request.abort())
            page.goto(url,wait_until='load')
            msg=page.get_by_text('请确认项目文件完整',exact=False)
            msg.wait_for(state='visible',timeout=10000)
            box=msg.bounding_box()
            assert box and box['x']>=0 and box['y']>=0 and box['width']>180 and box['height']>32 and box['y']+box['height']<=450
            assert not lock and not network and page.evaluate('localStorage.length')==0
            assert page.get_by_role('button',name='进入霓城').count()==0
            if case=='webgl-disabled':
                assert 'WebGL' in msg.inner_text()
            print('NEGATIVE_START_PASS',case,browser.version,'visible recovery message, isolated save untouched',flush=True)
            context.close()
            browser.close()
finally:
    assert dest.parent==build and dest.name.startswith('qa-startup-') and dest.resolve().is_relative_to(build)
    rmtree(dest)
