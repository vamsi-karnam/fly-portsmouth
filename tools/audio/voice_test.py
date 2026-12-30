"""Quick listening test of the voice model. Not part of the build. Writes wav files to data/cache/voice-test."""
import os, sys, time
from pathlib import Path
os.environ.setdefault("HF_HOME", str(Path(__file__).resolve().parents[2] / "data" / "cache" / "hf"))
import soundfile as sf, torch
from qwen_tts import Qwen3TTSModel

OUT = Path(__file__).resolve().parents[2] / "data" / "cache" / "voice-test"
OUT.mkdir(parents=True, exist_ok=True)
model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cuda:0", dtype=torch.bfloat16)
VOICES = {
    "docker": "A gruff man in his fifties, a dock worker from Portsmouth on the south coast of England. Strong working-class southern English accent close to Estuary and Cockney, with dropped aitches and glottal stops. He shouts across the street, annoyed but funny.",
    "nan": "A lively woman in her late sixties from Portsmouth, Hampshire. Working-class southern English accent, glottal stops, raspy and warm voice. She is shouting at a cheeky seagull, outraged.",
    "lad": "A cheeky young man, nineteen, from Portsmouth, England. Fast Estuary English accent with glottal stops, energetic, half laughing.",
}
LINES = {"docker": "Oi! Get off me car, mush!", "nan": "Oh my days! That gull's 'ad me chips!", "lad": "Go on, shoo! You absolute dinlo!"}
for name, instruct in VOICES.items():
    t = time.time()
    wavs, rate = model.generate_voice_design(text=LINES[name], language="English", instruct=instruct)
    sf.write(OUT / f"{name}.wav", wavs[0], rate)
    print(name, rate, round(len(wavs[0]) / rate, 2), "s audio in", round(time.time() - t, 1), "s", flush=True)
