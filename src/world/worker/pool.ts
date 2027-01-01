/** A small group of workers with one shared list of jobs for all areas. The most urgent job always goes first. */
import { WAITS } from '../../core/again';
import type { Reply, Request, TaskName, Tasks } from './protocol';

interface Job {
  request: Omit<Request, 'id'>;
  /** Small numbers go first. Infinity cancels the job. Asked again each time a worker is free. */
  priority: () => number;
  resolve: (value: never) => void;
}

interface Slot {
  worker: Worker;
  busy: number;
  /** The worker has the shared city data and can take normal jobs. */
  open: boolean;
  /** Messages before the first answer. When the file of the worker is lost on the way, the next one gets them again. */
  unheard: Request[] | null;
  tries: number;
}

export class WorkerPool {
  private readonly slots: Slot[] = [];
  private readonly jobs: Job[] = [];
  private readonly waiting = new Map<number, { slot: Slot | null; resolve: (value: never) => void; task: TaskName }>();
  private next = 1;
  /** Time spent in the workers for each task: count, total and longest, ms. */
  readonly times: Record<string, [count: number, total: number, longest: number]> = {};

  constructor(count: number) {
    for (let i = 0; i < count; i++) {
      const slot: Slot = { worker: this.hire(() => slot), busy: 0, open: false, unheard: [], tries: 0 };
      this.slots.push(slot);
    }
  }

  private hire(slotOf: () => Slot): Worker {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<Reply>) => {
      slotOf().unheard = null;
      this.done(event.data);
    };
    worker.onerror = (event) => {
      const slot = slotOf();
      const wait = WAITS[slot.tries++];
      if (!slot.unheard || wait === undefined) return console.error('City worker failed:', event.message);
      worker.terminate();
      setTimeout(() => {
        slot.worker = this.hire(slotOf);
        for (const request of slot.unheard ?? []) slot.worker.postMessage(request);
      }, wait);
    };
    return worker;
  }

  get size(): number {
    return this.slots.length;
  }

  get pending(): number {
    return this.jobs.length + this.slots.reduce((n, s) => n + s.busy, 0);
  }

  /** Sends a message to one worker at once, before all listed jobs. */
  direct<K extends TaskName>(index: number, task: K, args: Tasks[K]['args'], area = 0): Promise<Tasks[K]['result']> {
    return new Promise((resolve) => this.post(this.slots[index]!, { task, args, area }, resolve as (value: never) => void, false));
  }

  /** Gives data to every worker. Jobs that are asked for later can use it. */
  tell<K extends TaskName>(task: K, args: Tasks[K]['args'], area = 0): Promise<unknown> {
    return Promise.all(this.slots.map((_, i) => this.direct(i, task, args, area)));
  }

  /** From now on this worker takes normal jobs. */
  open(index: number): void {
    this.slots[index]!.open = true;
    this.feed();
  }

  /** Puts a job in the list. The result is null when the job was cancelled or failed. */
  ask<K extends TaskName>(task: K, args: Tasks[K]['args'], priority: () => number, area = 0): Promise<Tasks[K]['result'] | null> {
    return new Promise((resolve) => {
      this.jobs.push({ request: { task, args, area }, priority, resolve: resolve as (value: never) => void });
      this.feed();
    });
  }

  private feed(): void {
    for (const slot of this.slots) {
      while (slot.open && slot.busy < 2 && this.jobs.length) {
        let best = -1;
        let least = Infinity;
        for (let i = this.jobs.length - 1; i >= 0; i--) {
          const p = this.jobs[i]!.priority();
          if (p === Infinity) {
            this.jobs[i]!.resolve(null as never);
            this.jobs.splice(i, 1);
            if (best > i) best--;
          } else if (p < least) {
            least = p;
            best = i;
          }
        }
        if (best < 0) return;
        const [job] = this.jobs.splice(best, 1);
        slot.busy++;
        this.post(slot, job!.request, job!.resolve, true);
      }
    }
  }

  private post(slot: Slot, request: Omit<Request, 'id'>, resolve: (value: never) => void, counted: boolean): void {
    const id = this.next++;
    this.waiting.set(id, { slot: counted ? slot : null, resolve, task: request.task });
    const message = { ...request, id } as Request;
    slot.unheard?.push(message);
    slot.worker.postMessage(message);
  }

  private done(reply: Reply): void {
    const entry = this.waiting.get(reply.id);
    if (!entry) return;
    this.waiting.delete(reply.id);
    if (entry.slot) entry.slot.busy--;
    if (reply.error) console.error(`City worker: ${reply.error}`);
    const t = (this.times[entry.task] ??= [0, 0, 0]);
    t[0]++;
    t[1] += reply.ms;
    t[2] = Math.max(t[2], reply.ms);
    entry.resolve((reply.result ?? null) as never);
    this.feed();
  }
}

/** What one area needs of the workers. */
export type AreaWorkers = Pick<WorkerPool, 'pending' | 'tell' | 'ask'>;

/** The same workers and the same list, with the number of another area on each job. */
export const workersFor = (pool: WorkerPool, area: number): AreaWorkers => ({
  get pending() { return pool.pending; },
  tell: (task, args) => pool.tell(task, args, area),
  ask: (task, args, priority) => pool.ask(task, args, priority, area),
});
