"""Takes pictures of fixed places, times and weather, and compares two sets. It shows if a change made the city look different.

    python tools/qa/pictures.py take  --url http://127.0.0.1:4317/ --out test-output/before [--part 0/2] [--size 1280x720] [--level high]
    python tools/qa/pictures.py compare test-output/before test-output/after [--sheet test-output/compare.png]

The streets are empty and the camera stands still, so two runs of the same build differ by the waves and the clouds only.
"""
import argparse, sys, time
from pathlib import Path

# name: camera x, y, z, heading and pitch in degrees, time, weather
VIEWS = {
    "tower-dusk": (240, 60, 420, 312, 4, "2026-10-14T18:20", "clear"),
    "harbour-day": (-700, 90, 500, 60, -8, "2026-06-20T13:00", "cloudy"),
    "gunwharf-night": (120, 28, 240, 300, 0, "2026-10-14T21:30", "clear"),
    "dockyard-day": (120, 70, -300, 280, -12, "2026-06-20T10:00", "clear"),
    "guildhall-night": (1105, 22, -120, 275, 2, "2026-10-14T21:00", "clear"),
    "commercial-day": (1120, 40, -330, 340, -12, "2026-05-10T11:00", "cloudy"),
    "terraces-day": (2400, 45, 300, 40, -14, "2026-06-20T16:00", "clear"),
    "terraces-night": (2400, 45, 300, 40, -14, "2026-10-14T21:00", "clear"),
    "southsea-sunset": (1500, 40, 2350, 330, -4, "2026-06-20T21:05", "clear"),
    "pier-rain": (1950, 30, 2150, 160, -6, "2026-10-14T15:00", "rain"),
    "common-fog": (1000, 20, 1300, 160, 0, "2026-10-14T10:00", "fog"),
    "portsdown-view": (1500, 160, -6200, 190, -8, "2026-06-20T12:00", "clear"),
    "roofs-high": (1300, 320, 900, 20, -35, "2026-06-20T14:00", "clear"),
    "sea-level": (560, 7, 1500, 40, 2, "2026-06-20T18:00", "clear"),
    # Hayling Island. A build without the island leaves these out.
    "hayling-front-day": (8300, 50, 1420, 20, -14, "2026-06-20T14:00", "clear"),
    "hayling-mengham-night": (9230, 35, 940, 10, -10, "2026-10-14T21:00", "clear"),
    "hayling-bridge-day": (9150, 45, -3950, 335, -8, "2026-06-20T11:00", "cloudy"),
    "hayling-fields-high": (9300, 320, -600, 10, -30, "2026-06-20T14:00", "clear"),
}
HOLD = """([x,y,z,yaw,pitch])=>{const F=__fp,c=F.ctx,r=Math.PI/180;c.player.teleport(x,Math.max(y,260),z,yaw*r);c.player.impulse=()=>{};
const last={name:'hold',update(){c.player.position.set(x,y+400,z);c.camera.position.set(x,y,z);c.camera.rotation.set(pitch*r,-yaw*r,0,'YXZ');c.camera.fov=innerWidth<innerHeight?82:62;c.camera.updateProjectionMatrix();c.camera.updateMatrixWorld()}};
const at=F.systems.findIndex(s=>s.name==='player'||s.name==='bird');F.systems.splice(at<0?2:at+1,0,last);document.getElementById('ui').style.display='none'}"""


def take(a):
    from playwright.sync_api import sync_playwright
    w, h = map(int, a.size.split("x")); part, parts = map(int, a.part.split("/")); out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", *a.flag])
        for name in list(VIEWS)[part::parts]:
            x, y, z, yaw, pitch, when, weather = VIEWS[name]
            g = b.new_page(viewport={"width": w, "height": h}, bypass_csp=True); log = []
            g.on("console", lambda m: log.append(m.text[:200]) if m.type in ("error", "warning") else None); g.on("pageerror", lambda e: log.append(str(e)[:200]))
            g.goto(f"{a.url}?autostart=1&debug=1&empty=1&seed=7&tide=1&wind=4,-2&quality={a.level}&at={x},{y+60},{z}&yaw={yaw}&time={when}&weather={weather}{a.extra}")
            g.wait_for_function("window.__fp && window.__fp.ctx.world.ready", timeout=60000)
            if name.startswith("hayling"):
                if not g.evaluate("!!__fp.ctx.areas"): print(name, "left out: no island in this build"); g.close(); continue
                g.evaluate("void __fp.ctx.areas.wake()"); g.wait_for_function("__fp.ctx.areas.open", timeout=60000)
            g.evaluate(HOLD, [x, y, z, yaw, pitch])
            # The streamed city, the detailed landmarks and the painted ground are complete when nothing new arrives.
            last, same = None, 0
            for _ in range(60):
                time.sleep(0.25); s = g.evaluate("(()=>{const i=__fp.ctx.renderer.info.memory;return [i.geometries,i.textures]})()")
                same = same + 1 if s == last else 0; last = s
                if same >= 7: break
            g.screenshot(path=str(out / f"{name}.png")); print(name, last, log[:3] or "", flush=True); g.close()
        b.close()


def compare(a):
    import numpy as np
    from PIL import Image, ImageDraw
    rows = []
    for f in sorted(Path(a.one).glob("*.png")):
        g = Path(a.two) / f.name
        if not g.exists(): print(f"{f.stem:18} missing"); continue
        p, q = Image.open(f).convert("RGB"), Image.open(g).convert("RGB")
        x, y = np.asarray(p, float), np.asarray(q, float); d = np.abs(x - y).max(axis=2)
        print(f"{f.stem:18} mean difference {np.abs(x-y).mean():5.2f}  pixels that differ by more than 24: {100*(d > 24).mean():5.2f} %  brightness {x.mean():.1f} -> {y.mean():.1f}")
        rows.append((f.stem, p, q, Image.fromarray(np.clip(d * 3, 0, 255).astype("uint8")).convert("RGB")))
    if a.sheet and rows:
        w = 620; h = int(w * rows[0][1].height / rows[0][1].width); s = Image.new("RGB", (w * 3, h * len(rows)))
        for r, (name, *pics) in enumerate(rows):
            for c, pic in enumerate(pics): s.paste(pic.resize((w, h)), (c * w, r * h))
            ImageDraw.Draw(s).text((8, r * h + 6), name, fill="yellow")
        s.save(a.sheet)


if __name__ == "__main__":
    p = argparse.ArgumentParser(); s = p.add_subparsers(dest="job", required=True)
    t = s.add_parser("take"); t.add_argument("--url", default="http://127.0.0.1:4317/"); t.add_argument("--out", required=True); t.add_argument("--part", default="0/1")
    t.add_argument("--size", default="1280x720"); t.add_argument("--level", default="high"); t.add_argument("--extra", default=""); t.add_argument("--flag", action="append", default=[])
    c = s.add_parser("compare"); c.add_argument("one"); c.add_argument("two"); c.add_argument("--sheet")
    a = p.parse_args(); (take if a.job == "take" else compare)(a)
