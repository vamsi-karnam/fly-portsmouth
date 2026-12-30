"""Choose the best take of each spoken line and prepare it for the game.

Each take is written down again by a speech recogniser (Whisper small, English, Apache 2.0) and compared with the text.
Length, clipping, pauses and the level decide between takes that are equally clear. The chosen take is trimmed, filtered
and set to one loudness. Results:
    data/cache/voices/chosen/<id>.wav    the clip, 24 kHz mono
    data/cache/voices/report.json        the numbers of every take, and the lines that need a new take

    python tools/audio/choose_voices.py [folder of the recogniser, when it is not in the Hugging Face cache]
"""
import difflib, json, os, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("HF_HOME", str(ROOT / "data" / "cache" / "hf"))
import numpy as np, soundfile as sf, torch
from scipy.signal import butter, resample_poly, sosfiltfilt
from transformers import WhisperForConditionalGeneration, WhisperProcessor

RATE = 24000
LEVEL = -19.0   # dB RMS of the spoken part
PEAK = 10 ** (-1.5 / 20)

# Dialect spellings that the recogniser writes in standard English.
SAME = {"'ad": "had", "'ere": "here", "'im": "him", "'e": "he", "'e's": "he's", "'ear": "hear", "'eck": "heck", "'ead": "head", "'air": "hair",
        "'ot": "hot", "'it": "hit", "'arbour": "harbour", "'overcraft": "hovercraft", "'ide": "hide", "'em": "them", "me": "my", "ya": "you", "ain't": "isnt",
        "will": "will", "nineteen": "19", "twenty-two": "22", "eighteen": "18", "twelve": "12", "ten": "10", "thirty": "30", "one": "1", "oi": "oy"}


def words(text: str) -> str:
    text = text.lower().replace("’", "'")
    out = [SAME.get(w.strip(",.!?:;\""), w.strip(",.!?:;\"")) for w in text.split()]
    return re.sub(r"[^a-z0-9]", "", "".join(out))


def spoken_part(x: np.ndarray) -> tuple[int, int, float]:
    """First and last sample of the speech, and the longest pause inside it in seconds."""
    hop = RATE // 100
    n = len(x) // hop
    if n < 3:
        return 0, len(x), 0.0
    rms = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)
    loud = np.flatnonzero(rms > max(rms.max() * 0.03, 10 ** (-48 / 20)))
    if not len(loud):
        return 0, len(x), 9.0
    pause = np.diff(loud).max(initial=1) / 100
    return max(0, (loud[0] - 3) * hop), min(len(x), (loud[-1] + 9) * hop), float(pause)


def finish(x: np.ndarray, a: int, b: int) -> np.ndarray:
    x = sosfiltfilt(butter(2, 100, "highpass", fs=RATE, output="sos"), x)[a:b]
    hop = RATE // 50
    n = len(x) // hop
    rms = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)
    x = x * (10 ** (LEVEL / 20) / np.sqrt((rms[rms > rms.max() * 0.1] ** 2).mean()))
    # Soft limit: only the peaks change.
    knee = PEAK * 0.7
    over = np.abs(x) > knee
    x[over] = np.sign(x[over]) * (knee + (PEAK - knee) * np.tanh((np.abs(x[over]) - knee) / (PEAK - knee)))
    fade_in, fade_out = RATE // 200, RATE // 25
    x[:fade_in] *= np.linspace(0, 1, fade_in)
    x[-fade_out:] *= np.linspace(1, 0, fade_out)
    return x


def main() -> None:
    doc = json.loads((ROOT / "tools/audio/lines.json").read_text(encoding="utf-8"))
    folder = ROOT / "data/cache/voices"
    (folder / "chosen").mkdir(parents=True, exist_ok=True)
    takes = []
    for line in doc["lines"]:
        for f in sorted(folder.glob(f"{line['id']}.*.wav")):
            x, rate = sf.read(f, dtype="float32")
            assert rate == RATE, f
            takes.append({"line": line, "file": f.name, "take": int(f.name.split(".")[1]), "x": x})
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    name = sys.argv[1] if len(sys.argv) > 1 else "openai/whisper-small.en"
    processor = WhisperProcessor.from_pretrained(name)
    model = WhisperForConditionalGeneration.from_pretrained(name, dtype=torch.float16 if device != "cpu" else torch.float32).to(device)
    for i in range(0, len(takes), 24):
        part = takes[i : i + 24]
        features = processor([resample_poly(t["x"], 2, 3) for t in part], sampling_rate=16000, return_tensors="pt").input_features
        with torch.no_grad():
            ids = model.generate(features.to(device, model.dtype), max_new_tokens=60)
        for t, heard in zip(part, processor.batch_decode(ids, skip_special_tokens=True)):
            t["heard"] = heard.strip()
    report, weak, total = [], [], 0.0
    for line in doc["lines"]:
        best = None
        for t in (t for t in takes if t["line"] is line):
            x = t["x"]
            a, b, pause = spoken_part(x)
            seconds = (b - a) / RATE
            t["match"] = difflib.SequenceMatcher(None, words(line["text"]), words(t["heard"]), autojunk=False).ratio()
            speed = len(line["text"]) / max(seconds, 0.1)  # characters per second, natural shouting is 9 to 20
            clipped = int((np.abs(x) > 0.995).sum())
            cost = (1 - t["match"]) * 3 + max(0, pause - 0.45) + max(0, 8 - speed) * 0.12 + max(0, speed - 21) * 0.12 + (0.5 if clipped > 20 else 0)
            t.update(seconds=round(seconds, 2), pause=round(pause, 2), speed=round(speed, 1), clipped=clipped, cost=round(cost, 3), cut=(a, b))
            if best is None or t["cost"] < best["cost"]:
                best = t
        if best is None:
            weak.append({"id": line["id"], "why": "no take"})
            continue
        sf.write(folder / "chosen" / f"{line['id']}.wav", finish(best["x"].astype(np.float64), *best["cut"]), RATE, subtype="PCM_16")
        total += best["seconds"]
        report.append({"id": line["id"], "text": line["text"], "chosen": best["take"], "takes": [
            {k: (round(t[k], 3) if k == "match" else t[k]) for k in ("take", "heard", "match", "seconds", "pause", "speed", "clipped", "cost")} for t in takes if t["line"] is line]})
        if best["match"] < 0.75 or best["cost"] > 0.9:
            weak.append({"id": line["id"], "text": line["text"], "heard": best["heard"], "match": round(best["match"], 2), "seconds": best["seconds"], "pause": best["pause"], "cost": best["cost"]})
    (folder / "report.json").write_text(json.dumps({"lines": report, "weak": weak}, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"{len(takes)} takes, {len(report)} lines chosen, {total:.0f} s of speech, about {total * 3:.0f} KB at 24 kbit/s")
    print(f"mean match {np.mean([max(x['match'] for x in r['takes']) for r in report]):.2f}, weak lines: {len(weak)}")
    for w in weak:
        print(" ", json.dumps(w, ensure_ascii=False))


if __name__ == "__main__":
    main()
