/** All sounds that are made by code. A sound is rendered in a worker when somebody asks for it the first time. */
import type { Rng } from '../core/rng';

interface Made {
  name: string;
  rate?: number;
  channels?: Float32Array<ArrayBuffer>[];
  error?: string;
}

/** Seconds without work before the worker is closed. */
const IDLE = 45;

export class Bank {
  private readonly ready = new Map<string, AudioBuffer | null>();
  private readonly queue: string[] = [];
  private readonly last = new Map<string, number>();
  private busy = false;
  private worker: Worker | null = null;
  private noWorker = false;
  private closing: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly audio: BaseAudioContext) {}

  /** The sound, or null while it is not ready. The first call orders it. */
  get(name: string): AudioBuffer | null {
    const buffer = this.ready.get(name);
    if (buffer === undefined) this.want(name);
    return buffer ?? null;
  }

  /** Orders sounds before they are needed. */
  want(...names: string[]): void {
    for (const name of names) {
      if (this.ready.has(name)) continue;
      this.ready.set(name, null);
      this.queue.push(name);
    }
    if (!this.busy) this.next();
  }

  wantTakes(name: string, count: number): void {
    for (let i = 0; i < count; i++) this.want(`${name}-${i}`);
  }

  /** One of several takes, never the same one twice in a row. Null while no take is ready. */
  take(name: string, count: number, rng: Rng): AudioBuffer | null {
    const before = this.last.get(name) ?? -1;
    let k = rng.int(count);
    if (k === before && count > 1) k = (k + 1) % count;
    for (let i = 0; i < count; i++) {
      const n = (k + i) % count;
      const buffer = this.get(`${name}-${n}`);
      if (buffer) {
        this.last.set(name, n);
        return buffer;
      }
    }
    return null;
  }

  get waiting(): number {
    return this.queue.length + (this.busy ? 1 : 0);
  }

  private next(): void {
    const name = this.queue.shift();
    this.busy = name !== undefined;
    clearTimeout(this.closing);
    if (name === undefined) {
      if (this.worker) this.closing = setTimeout(() => this.close(), IDLE * 1000);
      return;
    }
    if (this.noWorker || typeof Worker === 'undefined') return void this.here(name);
    try {
      this.worker ??= this.open();
      this.worker.postMessage(name);
    } catch {
      this.noWorker = true;
      void this.here(name);
    }
  }

  private open(): Worker {
    const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Made>) => this.store(data);
    worker.onerror = () => {
      // The worker file did not load: make the sounds here, one at a time.
      this.noWorker = true;
      this.close();
      for (const [name, buffer] of this.ready) if (buffer === null && !this.queue.includes(name)) this.queue.push(name);
      this.next();
    };
    return worker;
  }

  private close(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private async here(name: string): Promise<void> {
    try {
      const { render } = await import('./recipes');
      await new Promise((done) => setTimeout(done, 60));
      this.store({ name, ...render(name) });
    } catch (error) {
      this.store({ name, error: String(error) });
    }
  }

  private store({ name, rate, channels, error }: Made): void {
    if (channels && rate) {
      const buffer = this.audio.createBuffer(channels.length, channels[0]!.length, rate);
      channels.forEach((c, i) => buffer.copyToChannel(c, i));
      this.ready.set(name, buffer);
    } else console.warn(`Sound ${name}:`, error);
    this.next();
  }
}
