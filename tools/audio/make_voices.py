"""Speak every line of lines.json with synthetic voices (Qwen3-TTS VoiceDesign, Apache 2.0).

Each voice comes from a text description, never from a recording of a real person. The raw takes go to
data/cache/voices/<id>.<take>.wav. Takes that exist are skipped, so the script can stop and continue at any time.

    HF_HOME=data/cache/hf python tools/audio/make_voices.py [--takes 2] [--batch 4] [--only id,id] [--limit 8]
"""
import argparse, json, os, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
os.environ.setdefault("HF_HOME", str(ROOT / "data" / "cache" / "hf"))
import numpy as np, soundfile as sf, torch
from qwen_tts import Qwen3TTSModel

p = argparse.ArgumentParser()
p.add_argument("--takes", type=int, default=2)
p.add_argument("--first", type=int, default=0, help="number of the first take, to add more takes later")
p.add_argument("--batch", type=int, default=4)
p.add_argument("--only", default="")
p.add_argument("--limit", type=int, default=0)
a = p.parse_args()

doc = json.loads((ROOT / "tools/audio/lines.json").read_text(encoding="utf-8"))
out = ROOT / "data" / "cache" / "voices"
out.mkdir(parents=True, exist_ok=True)
only = set(filter(None, a.only.split(",")))
jobs = [(take, line) for take in range(a.first, a.first + a.takes) for line in doc["lines"]
        if (not only or line["id"] in only) and not (out / f"{line['id']}.{take}.wav").exists()]
# Lines of similar length share a batch: the batch runs until its longest line ends.
jobs.sort(key=lambda j: (j[0], len(j[1]["text"])))
if a.limit:
    jobs = jobs[: a.limit]
print(len(jobs), "takes to make", flush=True)
model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cuda:0", dtype=torch.bfloat16)
start = time.time()
for i in range(0, len(jobs), a.batch):
    part = jobs[i : i + a.batch]
    torch.manual_seed(1000 * part[0][0] + i)
    wavs, rate = model.generate_voice_design(
        text=[l.get("say", l["text"]) for _, l in part], language=["English"] * len(part),
        instruct=[f"{doc['voices'][l['voice']]['describe']} {doc['moods'][l['group']]}" for _, l in part],
        max_new_tokens=130)  # 12.5 tokens are one second, so a take that runs away stops after about 10 s
    for (take, line), wav in zip(part, wavs):
        temp = out / f"{line['id']}.{take}.part"
        sf.write(temp, np.asarray(wav), rate, format="WAV", subtype="PCM_16")
        temp.rename(out / f"{line['id']}.{take}.wav")
    done = i + len(part)
    print(f"{done}/{len(jobs)}  {(time.time() - start) / done:.1f} s per take, {(len(jobs) - done) * (time.time() - start) / done / 60:.0f} min left, "
          f"{torch.cuda.max_memory_allocated() / 2**30:.1f} GB", flush=True)
