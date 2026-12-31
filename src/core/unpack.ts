/**
 * Unpacks the city files in workers, so the game never waits for it. The first files come together at the start and each gets
 * a worker of its own. Workers without work go home after a while, because each one keeps some megabytes.
 */
import { WAITS } from './again';

const HANDS = Math.min(4, Math.max(1, (globalThis.navigator?.hardwareConcurrency || 4) - 1));
/** Milliseconds without work. */
const HOME = 20_000;

interface Job {
  id: number;
  file: ArrayBuffer;
  resolve: (plain: ArrayBuffer) => void;
  reject: (error: Error) => void;
}
interface Hand {
  worker: Worker;
  job: Job | null;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const jobs: Job[] = [];
/** The file of the worker can get lost on the way like any other: rounds of new tries, and true while the next one waits. */
let tries = 0;
let resting = false;
const hands: Hand[] = [];
let next = 1;
/** A browser that refuses the worker unpacks on the page itself. Slower, but the city comes. */
let alone = false;

export function unpack(file: ArrayBuffer): Promise<ArrayBuffer> {
  if (alone) return here(file);
  return new Promise((resolve, reject) => {
    jobs.push({ id: next++, file, resolve, reject });
    feed();
  });
}

async function here(file: ArrayBuffer): Promise<ArrayBuffer> {
  const { unsqueeze } = await import('./squeeze/file');
  return unsqueeze(new Uint8Array(file));
}

function feed(): void {
  while (jobs.length && !resting) {
    let hand = hands.find((h) => !h.job);
    if (!hand && hands.length < HANDS) hands.push((hand = hire()));
    if (!hand) return;
    clearTimeout(hand.timer);
    hand.job = jobs.shift()!;
    // The page keeps the file until the answer is there: a worker that never starts must not take it away.
    hand.worker.postMessage({ id: hand.job.id, file: hand.job.file });
  }
}

function hire(): Hand {
  const worker = new Worker(new URL('./unpack.worker.ts', import.meta.url), { type: 'module' });
  const hand: Hand = { worker, job: null, timer: undefined };
  const leave = () => {
    worker.terminate();
    hands.splice(hands.indexOf(hand), 1);
  };
  worker.onmessage = ({ data }: MessageEvent<{ id: number; plain?: ArrayBuffer; error?: string }>) => {
    const { job } = hand;
    hand.job = null;
    if (data.plain) job?.resolve(data.plain);
    else job?.reject(new Error(data.error));
    hand.timer = setTimeout(leave, HOME);
    feed();
  };
  worker.onerror = (event) => {
    if (hand.job) jobs.unshift(hand.job);
    leave();
    // The others of the same round report the same loss.
    if (resting) return;
    const wait = alone ? undefined : WAITS[tries++];
    if (wait !== undefined) {
      resting = true;
      setTimeout(() => ((resting = false), feed()), wait);
      return;
    }
    console.warn('No worker for the city files:', event.message);
    alone = true;
    for (const job of jobs.splice(0)) here(job.file).then(job.resolve, job.reject);
  };
  return hand;
}
