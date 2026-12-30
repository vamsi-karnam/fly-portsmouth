/**
 * Recorded clips. A pack is one file with many encoded clips in a row. It is fetched once, and each clip is decoded when it
 * is needed, so the memory stays small. A pack that fails to load only means silence.
 */

/** 60 ms of a quiet tone in Ogg Opus. Asking the browser about formats is not reliable, decoding this is. */
const PROBE =
  'T2dnUwACAAAAAAAAAAAAAAAAAAAAAENewaEBE09wdXNIZWFkAQE4AcBdAAAAAABPZ2dTAAAAAAAAAAAAAAAAAAABAAAASZW+VAEuT3B1c1RhZ3MGAAAAZmZtcGVnAQAAABQAAABlbmNv' +
  'ZGVyPUxhdmMgbGlib3B1c09nZ1MABHgMAAAAAAAAAAAAAAIAAAD8dPgZBAsSDQ0IAjBRAkOLJE5/YAgYBP967GmBfLAR9C8nsZaPeAgVbGb8x/AYh/phRiAIAol+B2SWUDUYIlKA';

type Format = 'ogg' | 'mp3';
let format: Promise<Format> | null = null;

async function choose(audio: BaseAudioContext): Promise<Format> {
  try {
    const text = atob(PROBE);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    await audio.decodeAudioData(bytes.buffer);
    return 'ogg';
  } catch {
    return 'mp3';
  }
}

/** Start and length of each clip in a joined file. */
export function clipRange(sizes: readonly number[], clip: number): [start: number, end: number] {
  let start = 0;
  for (let i = 0; i < clip; i++) start += sizes[i]!;
  return [start, start + sizes[clip]!];
}

export interface PackSource {
  readonly name: string;
  readonly hash: string;
  readonly sizes: { readonly ogg: readonly number[]; readonly mp3: readonly number[] };
}

export class ClipPack {
  private data: ArrayBuffer | null = null;
  private format: Format = 'ogg';
  private loading: Promise<boolean> | null = null;
  private tries = 0;
  /** Decoded clips, the oldest first. */
  private readonly ready = new Map<number, Promise<AudioBuffer | null>>();

  constructor(private readonly audio: BaseAudioContext, private readonly source: PackSource, private readonly keep: number) {}

  get loaded(): boolean {
    return this.data !== null;
  }

  load(): Promise<boolean> {
    return (this.loading ??= this.fetch());
  }

  private async fetch(): Promise<boolean> {
    try {
      this.format = await (format ??= choose(this.audio));
      const { name, hash, sizes } = this.source;
      const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.${this.format}?v=${hash}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.arrayBuffer();
      if (data.byteLength !== sizes[this.format].reduce((a, b) => a + b, 0)) throw new Error('wrong size');
      this.data = data;
      return true;
    } catch (error) {
      console.warn(`Sound pack ${this.source.name}:`, error);
      // A short loss of the connection is common on phones. Two more tries, then silence.
      if (++this.tries < 3) setTimeout(() => (this.loading = null), 20_000);
      return false;
    }
  }

  /** The decoded clip, or null when the pack is not here yet. */
  clip(k: number): Promise<AudioBuffer | null> {
    if (!this.data) {
      void this.load();
      return Promise.resolve(null);
    }
    let promise = this.ready.get(k);
    if (promise) this.ready.delete(k);
    else {
      const [start, end] = clipRange(this.source.sizes[this.format], k);
      promise = this.audio.decodeAudioData(this.data.slice(start, end)).catch(() => null);
    }
    this.ready.set(k, promise);
    if (this.ready.size > this.keep) this.ready.delete(this.ready.keys().next().value!);
    return promise;
  }
}
