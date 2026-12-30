"""Render the flight sound (wing beats and wind) of a short scripted flight to a WAV file, with levels and energy by band.

    python tools/qa/flight_sound.py test-output/flight-sound [http://127.0.0.1:5317]
"""
import base64, sys, time, wave
T0 = time.time()
step = lambda name: print(f"[{time.time() - T0:5.1f} s] {name}", flush=True)
import numpy as np
from playwright.sync_api import sync_playwright

out, base = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:5317")
# Seconds: what the bird does, speed through the air at the end, wing beats per second, power of the beats.
PLAN = [(2.0, "sits on the tower", 0, 0, 0), (3.0, "take-off", 13, 3.6, 1), (3.0, "cruise", 16, 2.9, 0.55), (2.5, "glide", 17, 0, 0),
        (3.0, "dive", 36, 0, 0), (2.5, "pull up, flaps", 15, 3.2, 0.8)]
JS = """async (plan) => {
  const { FlightSound } = await import('/src/audio/flight.ts');
  const total = plan.reduce((s, p) => s + p[0], 0), a = new OfflineAudioContext(2, 44100 * total, 44100);
  const f = new FlightSound(a, a.destination);
  let t = 0, v = 0, next = 0;
  for (const [length, , speed, rate, power] of plan) {
    const v0 = v, t0 = t;
    for (; t < t0 + length - 1e-6; t += 0.05) {
      v = v0 + (speed - v0) * Math.min(1, (t - t0) / (length * 0.7));
      f.set({ airspeed: v, wind: 6, gust: 10, height: 120, wet: 0, first: false }, t);
      if (rate && t >= next) { f.flap(power, false, t); next = t + 1 / rate; }
    }
  }
  const b = await a.startRendering(), x = new Float32Array(b.length * 2);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) x[2 * i + c] = d[i]; }
  const u = new Uint8Array(x.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}"""
with sync_playwright() as pw:
    step('packages loaded')
    b = pw.chromium.launch(channel="chrome", headless=True)
    g = b.new_page()
    g.route("**/blank-sound", lambda r: r.fulfill(body="<!doctype html>", content_type="text/html"))
    g.goto(base + "/blank-sound")
    step('page open')
    raw = g.evaluate(JS, PLAN)
    step('sound rendered')
    b.close()
x = np.frombuffer(base64.b64decode(raw), "<f4").reshape(-1, 2)
print("peak", round(float(np.abs(x).max()), 3), " samples over 1.0:", int((np.abs(x) > 1).sum()))
with wave.open(out + ".wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(44100); w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
t = 0
db = lambda v: 20 * np.log10(max(1e-6, float(v)))
for length, name, speed, rate, power in PLAN:
    p = x[int(t * 44100):int((t + length) * 44100)].mean(1)
    frames = np.sqrt((p[: len(p) // 441 * 441].reshape(-1, 441) ** 2).mean(1))
    print(f"{t:5.1f} s  {name:18} level {db(np.sqrt((p**2).mean())):6.1f} dB   quiet moments {db(np.percentile(frames, 10)):6.1f}   beats stand out by {db(np.percentile(frames, 97)) - db(np.percentile(frames, 25)):4.1f} dB")
    e = np.abs(np.fft.rfft(p)) ** 2; f = np.fft.rfftfreq(len(p), 1 / 44100)
    print("         energy by band:", "  ".join(f"{lo}-{hi} Hz {100 * e[(f >= lo) & (f < hi)].sum() / e.sum():3.0f} %" for lo, hi in [(20, 170), (170, 500), (500, 1500), (1500, 5000), (5000, 16000)]))
    t += length
