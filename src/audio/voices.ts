/** People who speak: which line, how far it carries, and at most three voices at the same time. */
import { Vector3 } from 'three';
import type { Carrier, LineGroup } from '../core/contracts';
import type { Rng } from '../core/rng';
import { LinePicker, PACKS, REACH, type Line } from './lines';
import { ClipPack } from './packs';
import { carry, Place, type Ear } from './space';

/** Full loudness up to this distance, metres. */
const FULL = 3;
export const MOST = 3;

export interface Speech {
  readonly line: Line;
  readonly voice: number;
  readonly group: LineGroup;
  readonly rank: number;
  readonly from: number;
  readonly until: number;
}

/**
 * Decides if a new speaker may speak now. Returns the speech that must stop for it, null when there is room, or false when
 * the new speaker stays silent.
 */
export function makeRoom(active: readonly Speech[], group: LineGroup, voice: number, time: number): Speech | null | false {
  // One person says one thing at a time.
  if (active.some((s) => s.voice === voice && s.group === group)) return false;
  const { rank } = REACH[group];
  // Small talk of two pairs at once is noise, not life.
  if (rank === 0 && active.filter((s) => s.rank === 0).length >= 2) return false;
  if (active.length < MOST) return null;
  let weakest: Speech | null = null;
  for (const s of active) if (s.rank <= rank && (s.rank < rank || time - s.from > 1.2) && (!weakest || s.rank < weakest.rank || (s.rank === weakest.rank && s.from < weakest.from))) weakest = s;
  return weakest && rank > 0 ? weakest : false;
}

interface Sound {
  source: AudioBufferSourceNode | null;
  place: Place;
  x: number;
  y: number;
  z: number;
  carrier: Carrier | null;
}

type Position = { x: number; y: number; z: number };

export class Voices {
  readonly packs: ClipPack[] = [];
  /** 0 to 1: how much the rest of the world makes room for the voices. */
  duck = 0;
  private readonly active: (Speech & { sound: Sound | null })[] = [];
  private readonly picker: LinePicker;
  private audio: BaseAudioContext | null = null;
  private out: AudioNode | null = null;
  private hrtf = false;
  private readonly spot = new Vector3();

  constructor(rng: Rng) {
    this.picker = new LinePicker(rng);
  }

  connect(audio: BaseAudioContext, out: AudioNode, hrtf: boolean): void {
    this.audio = audio;
    this.out = out;
    this.hrtf = hrtf;
    for (const p of PACKS) this.packs.push(new ClipPack(audio, { ...p, name: `voices-${p.name}` }, 8));
  }

  /** See AudioApi.say. The text also comes back when the sound is off, so the speech bubbles still tell the joke. */
  say(group: LineGroup, at: Position, voice: number, ear: Ear, time: number, audible: boolean, carrier: Carrier | null): string | null {
    const { reach, rank } = REACH[group];
    if (ear.look(at.x, at.y, at.z) >= reach) return null;
    this.tidy(time);
    const room = makeRoom(this.active, group, voice, time);
    if (room === false) return null;
    const line = this.picker.next(group, voice, time);
    if (!line) return null;
    if (room) this.drop(this.active.findIndex((s) => s === room));
    const speech = { line, voice, group, rank, from: time, until: time + line.seconds + 0.25, sound: null as Sound | null };
    this.active.push(speech);
    if (audible && this.audio && this.out) {
      const place = new Place(this.audio, this.out, this.hrtf);
      const sound: Sound = { source: null, place, x: at.x, y: at.y, z: at.z, carrier };
      speech.sound = sound;
      void this.packs[line.pack]!.clip(line.clip).then((buffer) => {
        // The speech can be over or replaced while the clip was decoded.
        if (!buffer || speech.sound !== sound || !this.audio) return;
        const t = this.audio.currentTime;
        ear.look(sound.x, sound.y, sound.z);
        place.set(ear, this.gain(speech, ear.distance), t);
        const source = this.audio.createBufferSource();
        source.buffer = buffer;
        source.connect(place.input);
        source.start(t);
        sound.source = source;
      });
    }
    return line.text;
  }

  private gain(s: Speech, distance: number): number {
    const { reach, gain } = REACH[s.group];
    // Words must stay clear longer than an engine does, so they fall more slowly.
    return gain * s.line.trim * carry(distance, FULL, reach, 0.65);
  }

  /** About 20 times a second. */
  update(ear: Ear, time: number, t: number): void {
    this.tidy(time);
    let loudest = 0;
    for (const s of this.active) {
      const sound = s.sound;
      if (!sound) continue;
      if (sound.carrier && sound.carrier.roof(this.spot)) {
        // The driver sits under the roof.
        sound.x = this.spot.x;
        sound.y = this.spot.y - 0.6;
        sound.z = this.spot.z;
      }
      ear.look(sound.x, sound.y, sound.z);
      const gain = this.gain(s, ear.distance);
      if (!sound.source) continue;
      sound.place.set(ear, gain, t);
      loudest = Math.max(loudest, gain);
    }
    this.duck = Math.min(1, loudest * 1.6);
  }

  private tidy(time: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) if (this.active[i]!.until <= time) this.drop(i);
  }

  private drop(i: number): void {
    const [s] = this.active.splice(i, 1);
    const sound = s?.sound;
    if (!s || !sound) return;
    s.sound = null;
    if (!sound.source || !this.audio) return sound.place.close();
    const t = this.audio.currentTime;
    sound.place.input.gain.setTargetAtTime(0, t, 0.02);
    sound.source.onended = () => sound.place.close();
    sound.source.stop(t + 0.12);
  }

  get speaking(): number {
    return this.active.length;
  }
}
