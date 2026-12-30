"""Take screenshots of the running game in Chrome with the real graphics card.

Usage:
    python tools/qa/shot.py --out test-output/a.png --url "http://127.0.0.1:5317/?at=0,120,300&yaw=20&autostart=1&debug=1" [--wait 4]
        [--size 1280x720] [--mobile] [--keys KeyW:2,ArrowUp:1] [--eval "JS expression"]
"""
import argparse, json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument("--url", default="http://127.0.0.1:5317/?autostart=1&debug=1")
p.add_argument("--out", required=True)
p.add_argument("--wait", type=float, default=4)
p.add_argument("--size", default="1280x720")
p.add_argument("--mobile", action="store_true")
p.add_argument("--keys", default="")
p.add_argument("--eval", default="")
a = p.parse_args()
w, h = map(int, a.size.split("x"))
Path(a.out).parent.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"])
    c = b.new_context(viewport={"width": w, "height": h}, has_touch=a.mobile, is_mobile=a.mobile, device_scale_factor=2 if a.mobile else 1)
    g = c.new_page()
    log = []
    g.on("console", lambda m: log.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    g.on("pageerror", lambda e: log.append(f"pageerror: {e}"))
    g.goto(a.url)
    try:
        g.wait_for_function("window.__fp && window.__fp.ctx.world.ready", timeout=60000)
    except Exception as e:
        log.append(f"not ready: {e}")
    time.sleep(a.wait)
    for item in filter(None, a.keys.split(",")):
        key, seconds = item.split(":")
        g.keyboard.down(key); time.sleep(float(seconds)); g.keyboard.up(key)
    if a.eval:
        print("eval:", json.dumps(g.evaluate(a.eval)))
    g.screenshot(path=a.out)
    print("stats:", json.dumps(g.evaluate("window.__fp ? window.__fp.stats() : null")))
    print("gpu:", g.evaluate("(()=>{const g=document.createElement('canvas').getContext('webgl2');const e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'none'})()"))
    print("\n".join(log[:20]) or "no console errors")
    b.close()
