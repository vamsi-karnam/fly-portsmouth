# Credits for the sound files

All other sounds of the game (wind, wings, sea, weather, engines, horns, bells, tunes, effects) are made by the game's own
code in `src/audio`. They need no files.

## Gull calls: `gulls.ogg`, `gulls.mp3`

Recordings of real herring gulls. Both are in the public domain. The credit is given with thanks, although it is not required.

| Title | Author | Recorded | Source page | Licence | Used in |
|---|---|---|---|---|---|
| Gull 1 | avphillips | Herring gull, Long Island, USA, September 1999 | <https://commons.wikimedia.org/wiki/File:Gull_1.ogg> (from pdsounds.org, record 241) | Public domain, released by the author through PDSounds: <https://commons.wikimedia.org/wiki/Template:PD-pdsounds.org> | long call A, mew A, mew B |
| Gull 2 | avphillips | Herring gull, Damariscotta Falls, Maine, USA, April 1998 | <https://commons.wikimedia.org/wiki/File:Gull_2.ogg> (from pdsounds.org, record 242) | Public domain, released by the author through PDSounds: <https://commons.wikimedia.org/wiki/Template:PD-pdsounds.org> | long call B |

Changes: cut to single calls, wind and background noise reduced, high-pass filter at about 520 Hz, set to one level, short
fades, encoded as Opus and MP3. The game also plays the calls a little faster or slower, so that not every gull sounds the
same. The script is `tools/audio/pack_gulls.py`.

## Voices: `voices-reactions.ogg`, `voices-city.ogg`, `voices-praise.ogg` and the same files as `.mp3`

All voices are synthetic. No real person speaks, and no real voice was copied. The lines were written for this game
(`tools/audio/lines.json`). The finished voice files are part of Fly Portsmouth and have the same licence as its code, the
GPL-3.0.

- Speech made with Qwen3-TTS-12Hz-1.7B-VoiceDesign, licence Apache 2.0: <https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign>
- Takes checked with Whisper small.en, licence Apache 2.0: <https://huggingface.co/openai/whisper-small.en> (not part of the game)

Changes: best take chosen, silence trimmed, high-pass filter at 100 Hz, set to one level, encoded as Opus and MP3
(`tools/audio/choose_voices.py`, `tools/audio/pack_voices.py`).
