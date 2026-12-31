"""Draws the same frame twice, with and without view culling, and names every mesh that the camera left out by mistake.

    python tools/qa/cull_check.py --url http://127.0.0.1:4317/ [--level medium] [--places 36]

A mesh with a wrong bounding ball vanishes only from some directions, so a picture check can miss it for months. The
places are at the borders of chunks and regions, where long buildings, quays and rows of houses reach over the edge.
The exit code is 1 when something is missing.
"""
import argparse, math, sys, time
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument("--url", default="http://127.0.0.1:4317/")
p.add_argument("--level", default="medium", choices=["low", "medium", "high"])
p.add_argument("--places", type=int, default=99)
p.add_argument("--time", default="2026-12-31T12:50")
a = p.parse_args()

PLACES = [
    (-130, 35, 340), (-20, 40, 280), (26, 30, -556), (0, 40, -600), (251, 30, -511), (81, 30, 30), (1990, 25, -364), (2000, 20, -430), (1950, 30, -2960),
    (1920, 25, -2985), (2010, 25, -2664), (2063, 30, -2002), (2270, 25, -2003), (4010, 25, -1178), (2230, 25, 0), (2300, 25, 6), (-160, 30, -5995),
    (2220, 25, -6002), (1000, 40, 900), (1200, 30, -300), (700, 30, 1300), (2240, 30, 1700), (-3900, 40, -2000), (-2000, 35, -600), (471, 30, -1997),
    (2620, 25, -6000), (2571, 40, -6050), (1517, 30, -5116), (300, 25, 300), (1400, 20, -1000), (-600, 50, -1200), (3000, 30, 1500), (3340, 25, -2004),
    (4000, 30, -5180), (1060, 30, -1006), (-2800, 40, 0),
][: a.places]
YAWS = [i * math.pi / 6 for i in range(12)]
PITCHES = [-0.15, -0.6]

COMPARE = """([yaws, pitches]) => {
  const { renderer: r, scene, camera } = __fp.ctx, gl = r.getContext(), cam = camera.clone();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, meshes = [], out = [];
  cam.position.copy(camera.position);
  cam.rotation.order = 'YXZ';
  scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.frustumCulled) meshes.push(o); });
  const shot = () => { r.setRenderTarget(null); r.render(scene, cam); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
  const change = (p, q) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 30) n++; return n; };
  const without = (list) => { for (const o of list) o.frustumCulled = false; const p = shot(); for (const o of list) o.frustumCulled = true; return p; };
  for (const yaw of yaws) for (const pitch of pitches) {
    cam.rotation.set(pitch, yaw, 0);
    cam.updateMatrixWorld();
    // Two equal pictures first: what differs between them moves by itself.
    const real = shot(), noise = change(real, shot()), missing = change(real, without(meshes));
    if (missing <= noise + 12) continue;
    let list = meshes;
    while (list.length > 1) {
      const half = list.slice(0, list.length >> 1);
      list = change(real, without(half)) > noise + 6 ? half : list.slice(list.length >> 1);
    }
    out.push(`yaw ${Math.round(yaw * 57.3)}, pitch ${Math.round(pitch * 57.3)}: ${missing} pixels, ${list[0].name || list[0].type} in ${list[0].parent?.name || '?'}`);
  }
  return out;
}"""

faults = 0
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"])
    page = browser.new_page(viewport={"width": 640, "height": 360}, bypass_csp=True)
    page.goto(f"{a.url}?debug=1&autostart=1&quality={a.level}&weather=clear&time={a.time}", wait_until="commit")
    page.wait_for_function("window.__fp && window.__fp.ctx.world.ready", timeout=90000)
    for place in PLACES:
        go = f"__fp.ctx.player.teleport({place[0]}, {place[1]}, {place[2]}, 0)"
        page.evaluate(go)
        start = time.time()
        while time.time() - start < 12:
            time.sleep(0.25)
            if time.time() - start > 2.5 and page.evaluate("() => __fp.ctx.world.ready && !(__fp.ctx.world.stream?.busy ?? 0)"):
                break
        page.evaluate(go)
        time.sleep(0.3)
        for line in page.evaluate(COMPARE, [YAWS, PITCHES]):
            faults += 1
            print(f"  FAULT at {place}, {line}", flush=True)
    print(f"{len(PLACES) * len(YAWS) * len(PITCHES)} views, {faults} faults")
sys.exit(1 if faults else 0)
