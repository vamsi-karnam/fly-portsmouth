"""Pack the chosen voice clips into the files that the game downloads.

Each clip is encoded on its own, and the encoded clips are joined to a pack. The game fetches a pack once and decodes only
the clip that it needs, so a phone never holds minutes of raw sound in memory, and no clip can leak into the next one.

    public/audio/voices-<pack>.ogg   Opus, 18 kbit/s: close to the original up to 12 kHz
    public/audio/voices-<pack>.mp3   the same clips for browsers that cannot decode Ogg Opus (Safari before 18.4)
    src/audio/voice-index.json       speakers, lines, clean text, length, byte size and loudness of each clip

    python tools/audio/pack_voices.py [folder for temporary files]
    python tools/audio/pack_voices.py --only praise [folder with the chosen clips]

"--only" makes one pack and leaves the files and the lines of the other packs as they are, byte for byte.
"""
import hashlib, json, subprocess, sys, tempfile, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CLIPS = ROOT / "data/cache/voices/chosen"
OUT = ROOT / "public/audio"
# The reactions to the gull come first. Talk in the streets can wait a few seconds.
PACKS = {"reactions": ["shoo", "snatched", "startled", "driver", "splat"], "city": ["chat", "fisher", "tourist", "wanted"],
         # One line for the end of "The lost passport". It has its own small file, and only players who find the passport load it.
         "praise": ["praise"]}
FORMATS = {
    "ogg": ["-c:a", "libopus", "-b:a", "18k", "-application", "audio", "-map_metadata", "-1"],
    # Raw frames without tags, so that joined clips are a valid MP3 file as well.
    "mp3": ["-c:a", "libmp3lame", "-b:a", "20k", "-abr", "1", "-write_xing", "0", "-id3v2_version", "0", "-map_metadata", "-1"],
}


def loudness(x: np.ndarray, rate: int) -> float:
    """A-weighted level of the parts with speech, dB against full scale."""
    f2 = np.fft.rfftfreq(len(x), 1 / rate) ** 2
    weight = 1.2589 * 12194**2 * f2**2 / ((f2 + 20.6**2) * np.sqrt((f2 + 107.7**2) * (f2 + 737.9**2)) * (f2 + 12194**2))
    y = np.fft.irfft(np.fft.rfft(x) * weight, len(x))
    n = rate // 20
    e = (y[: len(y) // n * n].reshape(-1, n) ** 2).mean(1)
    return float(10 * np.log10(e[e > e.max() * 0.03].mean()))


def main() -> None:
    doc = json.loads((ROOT / "tools/audio/lines.json").read_text(encoding="utf-8"))
    voices = list(doc["voices"])
    args = sys.argv[1:]
    only = args[1] if args[:1] == ["--only"] else None
    clips = Path(args[2]) if only and len(args) > 2 else CLIPS
    old = json.loads((ROOT / "src/audio/voice-index.json").read_text(encoding="utf-8")) if only else None
    temp = Path(args[0] if args and not only else tempfile.mkdtemp())
    temp.mkdir(parents=True, exist_ok=True)

    def encode(job: tuple[str, str]) -> bytes:
        name, ext = job
        file = temp / f"{name}.{ext}"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-bitexact", "-i", str(clips / f"{name}.wav"), "-ar", "24000", "-ac", "1",
                        "-flags:a", "+bitexact", "-fflags", "+bitexact", *FORMATS[ext], str(file)], check=True)
        return file.read_bytes()

    index = {"voices": [[v, doc["voices"][v]["kind"]] for v in voices], "packs": [], "lines": []}
    OUT.mkdir(parents=True, exist_ok=True)
    for number, (pack, groups) in enumerate(PACKS.items()):
        if old and pack != only:
            index["packs"].append(old["packs"][number])
            index["lines"] += [row for row in old["lines"] if row[2] == number]
            continue
        lines = [line for line in doc["lines"] if line["group"] in groups]
        data: dict[str, list[bytes]] = {}
        for ext in FORMATS:
            with ThreadPoolExecutor(6) as pool:
                data[ext] = list(pool.map(encode, [(line["id"], ext) for line in lines]))
            whole = b"".join(data[ext])
            (OUT / f"voices-{pack}.{ext}").write_bytes(whole)
            print(f"voices-{pack}.{ext}: {len(lines)} clips, {len(whole) / 1000:.0f} KB")
        # The hash goes into the address, so that a new pack never meets an old index in a browser cache.
        stamp = hashlib.sha256(b"".join(data["ogg"] + data["mp3"])).hexdigest()[:8]
        index["packs"].append({"name": pack, "hash": stamp, "ogg": sum(map(len, data["ogg"])), "mp3": sum(map(len, data["mp3"]))})
        for k, line in enumerate(lines):
            with wave.open(str(clips / f"{line['id']}.wav")) as w:
                rate, channels = w.getframerate(), w.getnchannels()
                ms = round(1000 * w.getnframes() / rate)
                x = np.frombuffer(w.readframes(w.getnframes()), "<i2").reshape(-1, channels).mean(1) / 32768
            index["lines"].append([line["group"], voices.index(line["voice"]), number, ms, len(data["ogg"][k]), len(data["mp3"][k]), round(loudness(x, rate), 1), line["text"]])
    rows = ",\n  ".join(json.dumps(r, ensure_ascii=False) for r in index["lines"])
    text = '{\n "voices": ' + json.dumps(index["voices"]) + ',\n "packs": ' + json.dumps(index["packs"]) + ',\n "lines": [\n  ' + rows + "\n ]\n}\n"
    json.loads(text)
    (ROOT / "src/audio/voice-index.json").write_text(text, encoding="utf-8", newline="\n")
    print(f"index: {len(index['lines'])} lines, {len(text) / 1000:.1f} KB")


if __name__ == "__main__":
    main()
