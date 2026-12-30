"""Cut and clean the recordings of real herring gulls, and pack them for the game.

The sources are free recordings (see public/audio/CREDITS.md for authors, licences and links). Download them from the
pages in SOURCES into one folder, with the file names below, and run:

    python tools/audio/pack_gulls.py <folder with the recordings> [folder for temporary files]

Results: public/audio/gulls.ogg, gulls.mp3 and src/audio/gull-index.json.
"""
import hashlib, json, subprocess, sys, tempfile, wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RATE = 24000
SOURCES = {
    "gull1.ogg": "https://commons.wikimedia.org/wiki/File:Gull_1.ogg",
    "gull2.ogg": "https://commons.wikimedia.org/wiki/File:Gull_2.ogg",
}
# Name, file, start and end in seconds.
CLIPS = [
    ("long-a", "gull1.ogg", 0.12, 3.18), ("long-b", "gull2.ogg", 0.04, 3.86),
    ("mew-a", "gull1.ogg", 7.86, 8.98), ("mew-b", "gull1.ogg", 12.36, 13.44),
]


def read(file: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(file), "-ar", str(RATE), "-ac", "1", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(np.float64)


def clean(whole: np.ndarray, a: float, b: float) -> np.ndarray:
    """Removes the wind and the sea behind the call: each frequency is turned down where it is not above its own floor."""
    n, hop = 512, 128
    lo, hi = max(0, int((a - 0.25) * RATE)), min(len(whole), int((b + 0.25) * RATE))
    x = np.pad(whole[lo:hi], n)
    win = np.sin(np.pi * (np.arange(n) + 0.5) / n)
    S = np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, n)[::hop] * win, axis=1)
    P = np.abs(S) ** 2
    floor = np.percentile(P, 22, axis=0)
    floor = np.convolve(np.pad(floor, 3, mode="edge"), np.ones(7) / 7, "valid") * 2.2
    kernel = np.outer([0.25, 0.5, 0.25], [0.25, 0.5, 0.25])
    G = np.pad(np.clip(1 - 1.6 * floor / np.maximum(P, 1e-15), 0, 1) ** 0.6, 1, mode="edge")
    G = sum(kernel[i, j] * G[i : i + P.shape[0], j : j + P.shape[1]] for i in range(3) for j in range(3))
    f = np.fft.rfftfreq(n, 1 / RATE)
    # Nothing of the call lies below 600 Hz.
    S *= np.maximum(G, 0.05) * (1 / (1 + (520 / np.maximum(f, 1)) ** 8))
    y = np.zeros(len(x) + n)
    for i, frame in enumerate(np.fft.irfft(S, n, axis=1) * win):
        y[i * hop : i * hop + n] += frame
    y = y[n + int(a * RATE) - lo : n + int(b * RATE) - lo] / (n / hop / 2)
    edge_in, edge_out = RATE // 125, RATE // 30
    y[:edge_in] *= np.linspace(0, 1, edge_in)
    y[-edge_out:] *= np.linspace(1, 0, edge_out) ** 2
    m = len(y) // 240
    rms = np.sqrt((y[: m * 240].reshape(m, 240) ** 2).mean(1))
    y *= 10 ** (-15 / 20) / np.sqrt((rms[rms > rms.max() * 0.25] ** 2).mean())
    return np.tanh(y * 1.1) / 1.1 if np.abs(y).max() > 0.8 else y


def main() -> None:
    source = Path(sys.argv[1])
    temp = Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp())
    temp.mkdir(parents=True, exist_ok=True)
    whole = {f: read(source / f) for f in SOURCES}
    data = {"ogg": [], "mp3": []}
    rows = []
    for name, file, a, b in CLIPS:
        y = clean(whole[file], a, b)
        wav = temp / f"{name}.wav"
        with wave.open(str(wav), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
            w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
        for ext, args in {"ogg": ["-c:a", "libopus", "-b:a", "36k", "-application", "audio"], "mp3": ["-c:a", "libmp3lame", "-b:a", "40k", "-write_xing", "0", "-id3v2_version", "0"]}.items():
            out = temp / f"{name}.{ext}"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-bitexact", "-i", str(wav), "-map_metadata", "-1", "-flags:a", "+bitexact", "-fflags", "+bitexact", *args, str(out)], check=True)
            data[ext].append(out.read_bytes())
        rows.append([name, round(1000 * len(y) / RATE), len(data["ogg"][-1]), len(data["mp3"][-1])])
        print(f"{name:8} {len(y) / RATE:.2f} s  peak {20 * np.log10(np.abs(y).max()):.1f} dB")
    for ext, parts in data.items():
        (ROOT / f"public/audio/gulls.{ext}").write_bytes(b"".join(parts))
        print(f"gulls.{ext}: {sum(map(len, parts)) / 1000:.0f} KB")
    index = {"hash": hashlib.sha256(b"".join(data["ogg"] + data["mp3"])).hexdigest()[:8], "clips": rows}
    (ROOT / "src/audio/gull-index.json").write_text(json.dumps(index) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
