"""Render the scripted sound tour with the real engine, for a listener and for measurements.

    python tools/audio/render_tour.py http://127.0.0.1:5326 test-output/sound-tour [scene numbers or names ...] [--low] [--keep]

Writes <out>.mp3 and <out>.wav, and prints the start time, the level and the energy by band of each scene. --keep also writes
one WAV file for each scene. --low renders with the settings for phones.
"""
import base64, subprocess, sys, time, wave
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith("--")]
base, out, only = args[0], args[1], args[2:]
quality = "low" if "--low" in sys.argv else "high"
BANDS = [(20, 170), (170, 500), (500, 1500), (1500, 5000), (5000, 16000)]
db = lambda v: 20 * np.log10(max(1e-6, float(v)))


def save(name: str, x: np.ndarray) -> None:
    with wave.open(name, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


t0 = time.time()
parts = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)
    g = b.new_page()
    # The page must not reload in the middle of a scene when somebody saves a file.
    g.route_web_socket("**/*", lambda ws: None)
    g.on("console", lambda m: print("console:", m.text[:300]) if m.type in ("error", "warning") else None)
    g.on("pageerror", lambda e: print("pageerror:", str(e)[:300]))
    g.goto(base + "/dev/audio.html")
    g.wait_for_function("!!window.__render", timeout=30000)
    scenes = g.evaluate("window.__scenes()")
    todo = [(int(o) if o.isdigit() else o) for o in only] or list(range(len(scenes)))
    for which in todo:
        r = g.evaluate("([w, q]) => window.__render(w, q)", [which, quality])
        x = np.frombuffer(base64.b64decode(r["pcm"]), "<i2").reshape(-1, 2) / 32768
        name = scenes[which]["name"] if isinstance(which, int) else which
        parts.append((name, x))
        print(f"[{time.time() - t0:5.1f} s] {name}: {len(x) / 44100:.1f} s of sound in {r['ms'] / 1000:.1f} s, {r['tick']:.3f} ms for each step, samples over 1.0: {r['over']}", flush=True)
        for line in r["spoken"]:
            print("          ", line)
    b.close()

fade = 44100 * 4 // 10
whole = np.zeros((0, 2))
print("\n  start  scene")
for i, (name, x) in enumerate(parts):
    x = x.copy()
    ramp = np.linspace(0, 1, fade)[:, None]
    x[:fade] *= ramp
    x[-fade:] *= ramp[::-1]
    start = max(0, len(whole) - fade)
    joined = np.zeros((start + len(x), 2))
    joined[: len(whole)] = whole
    joined[start:] += x
    whole = joined
    m = x.mean(1)
    frames = np.sqrt((m[: len(m) // 2205 * 2205].reshape(-1, 2205) ** 2).mean(1))
    e = np.abs(np.fft.rfft(m)) ** 2
    f = np.fft.rfftfreq(len(m), 1 / 44100)
    bands = "  ".join(f"{lo}-{hi} {100 * e[(f >= lo) & (f < hi)].sum() / e.sum():.0f} %" for lo, hi in BANDS)
    print(f"{int(start / 44100) // 60}:{start / 44100 % 60:04.1f}  {name}\n        mean {db(np.sqrt((x**2).mean())):.1f} dB, quiet {db(np.percentile(frames, 10)):.1f}, loud {db(np.percentile(frames, 95)):.1f}, peak {db(np.abs(x).max()):.1f}   {bands}")
    if "--keep" in sys.argv:
        save(f"{out}-{i}.wav", x)
save(out + ".wav", whole)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", out + ".wav", "-c:a", "libmp3lame", "-b:a", "160k", out + ".mp3"], check=True)
print(f"\n{out}.mp3: {len(whole) / 44100:.1f} s, {Path(out + '.mp3').stat().st_size / 1e6:.1f} MB")
