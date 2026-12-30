"""Listen to the running game: is the sound on, does each wing beat play, does the wind follow the speed?

Out of date: the M key opens the map now, which pauses the game. Use tools/audio/live_check.py instead."""
import sys, time
from playwright.sync_api import sync_playwright
INIT = """(()=>{const P=WebGL2RenderingContext.prototype,Q=P.shaderSource;P.shaderSource=function(sh,t){if(this.getShaderParameter(sh,this.SHADER_TYPE)===this.FRAGMENT_SHADER)t="#version 300 es\\nprecision highp float;out vec4 o;void main(){o=vec4(.4);}";return Q.call(this,sh,t)};const C=AudioNode.prototype.connect;window.__tap=null;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&!window.__tap){const a=this.context.createAnalyser();a.fftSize=8192;window.__tap=a;C.call(this,a)}return C.call(this,d,...r)};
const S=AudioBufferSourceNode.prototype.start;window.__starts=0;AudioBufferSourceNode.prototype.start=function(...a){if(!this.loop)window.__starts++;return S.apply(this,a)};})()"""
LEVEL = "()=>{const a=window.__tap;if(!a)return null;const x=new Float32Array(a.fftSize);a.getFloatTimeDomainData(x);return 20*Math.log10(Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)+1e-6)}"
T0=time.time()
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
    g = b.new_context(viewport={"width": 480, "height": 320}).new_page(); g.add_init_script(INIT)
    g.on("pageerror", lambda e: print("pageerror:", str(e)[:300]))
    g.goto(sys.argv[1] + "/?autostart=1&debug=1&quality=low", wait_until="commit")
    g.wait_for_function("window.__fp && __fp.ctx.world.ready && __fp.stats().frames>30", timeout=30000)
    print(f"game runs after {time.time()-T0:.1f} s", flush=True)
    g.evaluate("window.__flaps=0;__fp.ctx.events.on('player:flap',()=>window.__flaps++);0")
    TR = "()=>{const a=window.__tap,c=__fp.ctx;return {lv:a?+("+LEVEL+")().toFixed(0):null,st:a&&a.context.state,at:a&&+a.context.currentTime.toFixed(2),fr:__fp.stats().frames,gt:+c.time.toFixed(1),paused:c.paused,wind:+Math.hypot(c.env.wind.x,c.env.wind.z).toFixed(1)}}"
    print("before key", g.evaluate(TR)); g.keyboard.press("m"); t = time.time()
    while time.time() - t < 6: print(f"{time.time()-t:4.1f}", g.evaluate(TR), flush=True); time.sleep(0.5)
    def part(name, keys, seconds):
        f0, s0 = g.evaluate("[__flaps,__starts]"); lv = []
        for k in keys: g.keyboard.down(k)
        t = time.time()
        while time.time() - t < seconds: time.sleep(0.12); lv.append(g.evaluate(LEVEL))
        st = g.evaluate("()=>({mode:__fp.ctx.player.mode,air:+__fp.ctx.player.airspeed.toFixed(1),audio:__tap&&__tap.context.state})")
        for k in keys: g.keyboard.up(k)
        f1, s1 = g.evaluate("[__flaps,__starts]"); lv = [v for v in lv if v is not None]
        print(f"{name:12} {st}  level {sum(lv)/max(1,len(lv)):.1f} dB (max {max(lv or [0]):.1f})  wing beats {f1-f0}, sounds {s1-s0}", flush=True)
    part("perched", [], 1.5); part("climb", ["w", "ArrowDown"], 4); part("glide", [], 2); part("dive", ["w", "ArrowUp"], 4)
    g.evaluate("__fp.ctx.events.emit('game:pause',{reason:'user'})"); time.sleep(0.8); part("paused", [], 0.8)
    import os; sys.stdout.flush(); os._exit(0)
