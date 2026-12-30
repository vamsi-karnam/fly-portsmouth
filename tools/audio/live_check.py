"""Check the sound in the running game: python tools/audio/live_check.py http://127.0.0.1:5326 [low|high] [query]

Uses flat shaders, so that the picture costs nothing. Prints levels, the time of the sound engine in each step, what sounds,
and the behaviour of pause, mute, volume and a hidden page.
"""
import os, sys, time
from playwright.sync_api import sync_playwright

base, quality = sys.argv[1], (sys.argv[2:] + ["high"])[0]
query = sys.argv[3] if len(sys.argv) > 3 else ""
INIT = """(()=>{const P=WebGL2RenderingContext.prototype,Q=P.shaderSource;P.shaderSource=function(sh,t){if(this.getShaderParameter(sh,this.SHADER_TYPE)===this.FRAGMENT_SHADER)t="#version 300 es\\nprecision highp float;out vec4 o;void main(){o=vec4(.4);}";return Q.call(this,sh,t)};
const C=AudioNode.prototype.connect;window.__tap=null;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&!window.__tap){const a=this.context.createAnalyser();a.fftSize=8192;window.__tap=a;C.call(this,a)}return C.call(this,d,...r)};
const S=AudioBufferSourceNode.prototype.start;window.__starts=0;AudioBufferSourceNode.prototype.start=function(...a){if(!this.loop)window.__starts++;return S.apply(this,a)};})()"""
STATE = """()=>{const a=window.__tap,x=new Float32Array(8192);if(a)a.getFloatTimeDomainData(x);const c=__fp.ctx,A=c.audio,e=A.engine,t=window.__tick||[];
const s=t.slice().sort((p,q)=>p-q);window.__tick=[];
return {dB:a?+(20*Math.log10(Math.sqrt(x.reduce((s,v)=>s+v*v,0)/8192)+1e-6)).toFixed(1):null,state:a&&a.context.state,mode:c.player.mode,air:+c.player.airspeed.toFixed(0),
engines:e.vehicles?e.vehicles.sounding:null,shots:e.shots?e.shots.count:null,voices:e.voices.speaking,waiting:e.bank?e.bank.waiting:null,steps:s.length,meanMs:s.length?+(s.reduce((p,q)=>p+q,0)/s.length).toFixed(3):null,p95:s.length?+s[Math.floor(s.length*.95)].toFixed(2):null,flaps:window.__flaps,starts:window.__starts,said:window.__said.splice(0)}}"""
t0 = time.time()
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
    g = b.new_context(viewport={"width": 480, "height": 320}).new_page()
    g.add_init_script(INIT)
    g.on("pageerror", lambda e: print("pageerror:", str(e)[:300]))
    g.on("console", lambda m: print("console:", m.text[:200]) if m.type in ("error", "warning") and "ound" in m.text and "404" not in m.text else None)
    g.goto(f"{base}/?autostart=1&debug=1&quality={quality}{query}", wait_until="commit")
    g.wait_for_function("window.__fp && __fp.ctx.world.ready && __fp.stats().frames>30", timeout=60000)
    print(f"game runs after {time.time() - t0:.1f} s; level {g.evaluate('__fp.ctx.quality.level')}", flush=True)
    g.evaluate("""()=>{window.__flaps=0;window.__said=[];const c=__fp.ctx,e=c.audio.engine;c.events.on('player:flap',()=>window.__flaps++);window.__tick=[];
      const T=e.tick.bind(e);e.tick=d=>{const t=performance.now();T(d);window.__tick.push(performance.now()-t)};
      const S=c.audio.say.bind(c.audio);c.audio.say=(k,p,v)=>{const r=S(k,p,v);if(r)window.__said.push(k+': '+r);return r}}""")
    show = lambda name: print(f"{name:26}", g.evaluate(STATE), flush=True)
    show("before a key")
    g.keyboard.press("m") if "--m" in sys.argv else g.mouse.click(240, 160)
    g.evaluate("__fp.ctx.audio.unlock()")
    for i in range(4):
        time.sleep(1.5); show(f"start +{(i + 1) * 1.5:.1f} s")
    def hold(name, keys, seconds):
        for k in keys: g.keyboard.down(k)
        time.sleep(seconds); show(name)
        for k in keys: g.keyboard.up(k)
    hold("climb", ["w", "ArrowDown"], 4); hold("glide", [], 2)
    for name, x, y, z in [("city centre, low", 1100, 9, -420), ("Commercial Road, 6 m", 1160, 8, -640), ("sea front", 700, 6, 1440), ("Camber", 190, 8, 480)]:
        g.evaluate("([x,y,z])=>{const p=__fp.ctx.player;p.position.set(x,y,z)}", [x, y, z]); time.sleep(4); show(name)
    g.evaluate("__fp.ctx.audio.muted=true"); time.sleep(0.8); show("muted")
    g.evaluate("__fp.ctx.audio.muted=false;__fp.ctx.audio.volume=0.2"); time.sleep(1.2); show("volume 0.2")
    g.evaluate("__fp.ctx.audio.volume=0.8"); time.sleep(1.2); show("volume 0.8")
    g.evaluate("__fp.ctx.paused=true;__fp.ctx.events.emit('game:pause',{reason:'user'})"); time.sleep(0.8); show("paused")
    g.evaluate("__fp.ctx.audio.play('shutter')"); time.sleep(0.1); show("shutter while paused")
    time.sleep(5); show("paused +5 s")
    g.evaluate("__fp.ctx.paused=false;__fp.ctx.events.emit('game:resume')"); time.sleep(1.5); show("resumed")
    sys.stdout.flush(); os._exit(0)
