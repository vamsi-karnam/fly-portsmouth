"""Measures the speed of a built game in Chrome.

    python tools/qa/bench.py places --url http://127.0.0.1:4317/ --level high [--size 1920x1080] [--dpr 1] [--cpu 1] [--mobile] [--time 2026-10-14T19:00]
    python tools/qa/bench.py flight --url http://127.0.0.1:4317/ --level high [--profile out.json]
    python tools/qa/bench.py places|flight --area hayling ...

"places" gives the frame rate without the limit of the screen at five busy places. "flight" flies a fixed route over the city with the limit
of the screen, as a player does, and lists each slow frame: its time, the time of our own code in it, and the place. With "--area hayling" the
places are on Hayling Island, and the flight goes from Southsea over the harbour mouth and round the island, so the island arrives on the way. Close other programs that
use the graphics card, and compare builds by turns, not one long after the other.
"""
import argparse, json, statistics as st, time
from playwright.sync_api import sync_playwright

PLACES = {"tower": (-73.8, 185, 90, 340), "guildhall": (1055, 14, -110, 350), "commercial": (1120, 40, -330, 340), "southsea": (1500, 25, 2100, 0), "terraces": (2400, 45, 300, 40)}
# x, y, z of the points of the route: harbour, Gunwharf Quays, Old Portsmouth, common, Southsea, Fratton, city centre, dockyard.
ROUTE = [(-350, 90, 500), (60, 45, 250), (60, 40, 800), (700, 35, 1250), (1500, 40, 1700), (2100, 45, 1300), (2300, 40, 300), (1300, 30, -100), (1000, 30, -250), (100, 45, -500), (-200, 60, -700)]
# The same for Hayling Island. Its route starts at Southsea, and comes back over Langstone Harbour.
ISLAND = {"ferry": (5950, 25, 820, 20), "seafront": (8250, 30, 1300, 50), "mengham": (9750, 40, 950, 0), "marina": (9650, 30, -3850, 20), "bridge": (9000, 40, -3950, 0)}
ISLAND_ROUTE = [(2100, 60, 1500), (4800, 50, 900), (5900, 40, 750), (7000, 40, 1000), (8500, 35, 1100), (9750, 45, 800), (10300, 50, -900), (9700, 45, -3800), (8950, 45, -4700), (7000, 70, -2500), (4200, 60, -600)]
WATCH = """(()=>{const r=window.requestAnimationFrame.bind(window);window.__f=[];let l=0;window.requestAnimationFrame=f=>r(t=>{const a=performance.now();f(t);const b=performance.now();
const p=window.__fp&&__fp.ctx.player.position;if(l)window.__f.push([a-l,b-a,a,p?Math.round(p.x):0,p?Math.round(p.z):0]);l=a})})()"""
FLY = """([route,speed])=>new Promise(done=>{const F=__fp,c=F.ctx;c.player.impulse=()=>{};let i=0,k=0,yaw=null;const P=c.player.position;
F.systems.splice(F.systems.findIndex(s=>s.name==='player'||s.name==='bird'||s===c.player)+1,0,{name:'route',update(dt){if(i>=route.length-1)return;const a=route[i],b=route[i+1],d=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
k+=dt*speed/d;if(k>=1){k=0;i++;if(i>=route.length-1){done();return}return}const h=Math.atan2(b[0]-a[0],-(b[2]-a[2]));if(yaw===null)yaw=h;let t=h-yaw;t=Math.atan2(Math.sin(t),Math.cos(t));yaw+=t*Math.min(1,dt*1.6);
P.set(a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k);c.camera.position.set(P.x-Math.sin(yaw)*4,P.y+1.2,P.z+Math.cos(yaw)*4);c.camera.rotation.set(-.12,-yaw,0,'YXZ');c.camera.updateMatrixWorld()}});window.__f.length=0})"""
q = lambda v, p: sorted(v)[min(len(v) - 1, int(len(v) * p))]


def main():
    p = argparse.ArgumentParser(); p.add_argument("job", choices=["places", "flight"]); p.add_argument("--url", default="http://127.0.0.1:4317/"); p.add_argument("--level", default="high")
    p.add_argument("--size", default="1920x1080"); p.add_argument("--dpr", type=float, default=1); p.add_argument("--cpu", type=float, default=1); p.add_argument("--mobile", action="store_true")
    p.add_argument("--time", default="2026-10-14T19:00"); p.add_argument("--speed", type=float, default=140); p.add_argument("--profile", default=""); p.add_argument("--flag", action="append", default=[]); p.add_argument("--only", default=""); p.add_argument("--extra", default=""); p.add_argument("--area", choices=["portsmouth", "hayling"], default="portsmouth")
    a = p.parse_args(); w, h = map(int, a.size.split("x")); free = ["--disable-gpu-vsync", "--disable-frame-rate-limit"] if a.job == "places" else []
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", *free, *a.flag])
        c = b.new_context(viewport={"width": w, "height": h}, has_touch=a.mobile, is_mobile=a.mobile, device_scale_factor=a.dpr, bypass_csp=True); g = c.new_page(); g.add_init_script(WATCH); cdp = c.new_cdp_session(g)
        errors = []; g.on("pageerror", lambda e: errors.append(str(e)[:200]))
        if a.cpu > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": a.cpu})
        t = time.time(); g.goto(f"{a.url}?autostart=1&debug=1&weather=clear&time={a.time}" + (f"&quality={a.level}" if a.level != "auto" else "") + a.extra, wait_until="commit")
        g.wait_for_function("window.__fp && window.__fp.ctx.world.ready && document.querySelector('#boot.done, body:not(:has(#boot))')", timeout=90000)
        print(f"{a.level} {a.size} dpr {a.dpr:g} cpu 1/{a.cpu:g}: start {time.time()-t:.1f} s")
        if a.job == "places":
            if a.area == "hayling": g.evaluate("void __fp.ctx.areas.wake()"); g.wait_for_function("__fp.ctx.areas.open", timeout=90000)
            for name, (x, y, z, yaw) in (ISLAND if a.area == "hayling" else PLACES).items():
                if a.only and name not in a.only.split(","): continue
                g.evaluate(f"__fp.ctx.player.teleport({x},{y},{z},{yaw}*Math.PI/180)"); time.sleep(3); g.evaluate("void (__f.length=0)"); time.sleep(2.5)
                f = g.evaluate("__f"); s = g.evaluate("__fp.stats()"); d = [v[0] for v in f]; k = [v[1] for v in f]
                print(f"  {name:10} {1000/st.mean(d):6.1f} fps | frame p50 {q(d,.5):5.1f} p95 {q(d,.95):5.1f} longest {max(d):6.1f} | our code p50 {q(k,.5):4.1f} p95 {q(k,.95):4.1f} | calls {s['calls']} triangles {s['triangles']//1000}k", flush=True)
        else:
            time.sleep(1.5)
            if a.profile: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
            g.evaluate(FLY, [ISLAND_ROUTE if a.area == "hayling" else ROUTE, a.speed]); f = g.evaluate("__f"); d = [v[0] for v in f]
            if a.profile: json.dump({"profile": cdp.send("Profiler.stop")["profile"], "frames": f, "now": g.evaluate("performance.now()")}, open(a.profile, "w"))
            long = [v for v in f if v[0] > 40]
            print(f"  {len(f)} frames, {1000/st.mean(d):.1f} fps | p50 {q(d,.5):.1f} p95 {q(d,.95):.1f} p99 {q(d,.99):.1f} longest {max(d):.1f} ms | above 40 ms: {len(long)}, above 100 ms: {sum(x > 100 for x in d)}")
            for v in sorted(long, reverse=True)[:14]: print(f"    {v[0]:6.1f} ms, our code {v[1]:6.1f} ms, at x {v[3]} z {v[4]}, after {(v[2]-f[0][2])/1000:.1f} s")
        print("  errors:", errors or "none"); b.close()


main()
