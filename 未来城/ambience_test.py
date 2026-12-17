"""Real Chromium WebAudio tests in an offline, temporary browser context."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

TEST_DSP = """async () => {
  const result = {};
  const names = ['星环中枢','绯月坊','碧湾港','烬光工区','光栅园'];
  for (const district of names) {
    const hz = 22050, seconds = 1.55;
    const ctx = new OfflineAudioContext(1, Math.round(hz * seconds), hz);
    const mixer = new CityAmbience(ctx,ctx.destination);
    mixer.update(district, 23, true);
    const signal = (await ctx.startRendering()).getChannelData(0);
    let sum=0, peak=0, rolling=0;
    for (let i = 0; i < signal.length; i++) {
      if (!Number.isFinite(signal[i])) throw Error('non-finite sample');
      sum += signal[i] * signal[i];
      peak = Math.max(peak,Math.abs(signal[i]));
      rolling += signal[i] * Math.sin(i*.060412) * Math.sin(i*.15281);
    }
    result[mixer.signature] = [+(Math.sqrt(sum/signal.length)).toFixed(5), +peak.toFixed(5),
      +(rolling).toFixed(6)];
  }
  // Verify smoothing of a time-scheduled transition within the actual WebAudio graph.
  const ctx = new OfflineAudioContext(1, 88200, 22050);
  const mix = new CityAmbience(ctx, ctx.destination);
  const half = ctx.suspend(1.25).then(() => { mix.update('碧湾港',12); return ctx.resume(); });
  const signal = (await ctx.startRendering()).getChannelData(0);
  await half;
  const offset = Math.floor(1.25 * 22050 / 128) * 128;
  let worst=0;
  for (let i = offset - 128; i < offset + 256; i++) worst=Math.max(worst,Math.abs(signal[i]-signal[i-1]));
  result.crossfade = [mix.signature, +worst.toFixed(6)];
  const motorCtx = new OfflineAudioContext(1, 44100, 22050);
  const bike = new CityRideTone(motorCtx,motorCtx.destination);
  bike.update(null);
  const cues = [
    motorCtx.suspend(.25).then(() => { bike.update({active:true,speed:10}); return motorCtx.resume(); }),
    motorCtx.suspend(.8).then(() => { bike.update({active:true,speed:18,boosting:true,braking:true}); return motorCtx.resume(); }),
    motorCtx.suspend(1.4).then(() => { bike.update(null); return motorCtx.resume(); }),
  ];
  const motor = (await motorCtx.startRendering()).getChannelData(0);
  await Promise.all(cues);
  const rmsAt = (from,to) => {
    const a=Math.ceil(from*22050),b=Math.floor(to*22050);
    let power=0;
    for(let i=a;i<b;i++) power+=motor[i]*motor[i];
    return +(Math.sqrt(power/(b-a))).toFixed(6);
  };
  result.vehicle = [rmsAt(.05,.18),rmsAt(.66,.76),rmsAt(1.24,1.36),rmsAt(1.84,1.97)];
  return result;
}"""

CAPTURE_MASTER = """() => {
  const baseGain = AudioContext.prototype.createGain;
  const schedule = AudioParam.prototype.setTargetAtTime;
  const masterParams = new WeakMap();
  AudioContext.prototype.createGain = function () {
    const node = baseGain.call(this);
    masterParams.set(node.gain,this);
    return node;
  };
  AudioParam.prototype.setTargetAtTime = function (value,start,fade) {
    // AudioBus owns the game's only .035-second volume smoothing.
    // Do not read AudioParam.value as an actual render-time meter.
    const live = masterParams.get(this);
    if (live && fade === .035) {
      window.testMasterAudio = live;
      window.testMasterTarget = value;
    }
    return schedule.call(this,value,start,fade);
  };
}"""

if __name__ == "__main__":
    path = Path(__file__).resolve().parent
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True,
                                    args=["--disable-background-networking"])
        try:
            ctx = browser.new_context(viewport={"width": 960, "height": 540}, offline=True)
            page = ctx.new_page()
            page.set_default_timeout(8000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.add_init_script("(" + CAPTURE_MASTER + ")()")
            page.goto((path / "index.html").as_uri(), wait_until="load")
            page.locator("#boot").wait_for(state="hidden")
            report = page.evaluate(TEST_DSP)
            sound_profiles = [values for key, values in report.items() if key.endswith(":夜")]
            assert len(sound_profiles) == 5 and len({tuple(v) for v in sound_profiles}) == 5, report
            for rms, peak, _ in sound_profiles:
                assert .006 < rms < .09 and .02 < peak < .25, (rms, peak)
            assert report["crossfade"][0] == "碧湾港:昼" and report["crossfade"][1] < .05, report
            off, cruise, boosted, released = report["vehicle"]
            assert off == 0 and .006 < cruise < boosted < .08 and released < .0001, report
            page.locator(".nd-btn.primary:visible").filter(has_text="进入霓城").first.click()
            page.wait_for_function("""() => {
                const s = window.neonDrift.snapshot();
                return s.mode === 'playing' && s.ambience.endsWith(':夜') && !!s.weather?.label;
            }""")
            page.locator("#nd-weather").wait_for(state="visible")
            page.wait_for_function("window.testMasterAudio?.state === 'running' && window.testMasterTarget > .2")
            page.keyboard.press("m")
            page.wait_for_function("window.neonDrift.snapshot().muted && window.testMasterTarget === 0")
            page.keyboard.press("m")
            page.wait_for_function("!window.neonDrift.snapshot().muted && window.testMasterTarget > .2")
            page.keyboard.press("Escape")
            page.wait_for_function("window.neonDrift.snapshot().mode === 'paused' && window.testMasterTarget === 0")
            page.locator(".nd-btn.primary:visible").first.click()
            page.wait_for_function("window.neonDrift.snapshot().mode === 'playing' && window.testMasterTarget > .2")
            assert not errors, errors
            report["runtime"] = {"ambience": page.evaluate("window.neonDrift.snapshot().ambience"),
                                 "weather": page.locator("#nd-weather").inner_text(), "mute_pause_resume": True}
            print(json.dumps(report, ensure_ascii=False))
            ctx.close()
        finally:
            browser.close()
