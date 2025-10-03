/**
 * implements a priority queue. jobs are be automatically cancelled via
 * `AbortSignal` and rescheduled when higher priority tasks come in.
 * @module
 */

/** schedule `item.run` to be called at some point on the global queue */
export function run<T>(item: Job<T>): Promise<T> {
  return global.run(item);
}

/** wrap a function into one that runs in the global queue */
export function wrap<T, Args extends unknown[]>(
  fn: (...args: Args) => Promise<T>,
  getOpts?: (...args: Args) => Omit<Job<T>, "run">,
): (...args: Args) => Promise<T> {
  return global.wrap(fn, getOpts);
}

/** a definition for a queue job */
export interface Job<out T> {
  run: (signal: AbortSignal) => Promise<T>;
  /** Approximately how many cores this job uses. */
  cores?: number;
  /** Higher priorities will cancel lower priority jobs. */
  priority?: number;
  /** If not `true`, the given AbortSignal will never abort. */
  cancelable?: boolean;
  /** @default false */
  causeCancelations?: boolean;
}

export class PriorityQueue {
  /** Read only */
  concurrency: number;
  /** Read only */
  coresRemain: number;
  /** Read only */
  jobs: Array<Internal> = [];
  /** Read only */
  active: Array<Internal> = [];
  /** Can be assigned to react to queue changes. */
  onChange: (() => void) | null = null;

  constructor(concurrency: number) {
    this.concurrency = concurrency;
    this.coresRemain = concurrency;
  }

  /** schedule `item.run` to be called at some point. */
  run<T>(item: Job<T>): Promise<T> {
    const { resolve, reject, promise } = Promise.withResolvers<T>();
    const job = {
      cores: 1,
      cancelable: false,
      priority: 1,
      ...item,
      ctrl: null,
      cancelled: false,
      resolve,
      reject,
    } satisfies Internal<T> as Internal;

    if (this.canRun(job)) {
      this.startJob(job);
    } else {
      if (job.causeCancelations ?? true) {
        // Attempt to cancel other jobs to allow pushing this one up.
        let remain = this.coresRemain;
        for (
          let i = this.active.length - 1;
          i >= 0 && remain < job.cores;
          i -= 1
        ) {
          const other = this.active[i]!;
          if (other.priority > job.priority) break;
          if (other.cancelable && !other.cancelled) {
            other.cancelled = true;
            UNWRAP(other.ctrl).abort(new RescheduleError());
            remain += other.cores;
          }
        }
      }

      insertSorted(this.jobs, job);
    }

    return promise;
  }

  /** wrap a function into one that runs in the queue */
  wrap<T, Args extends unknown[]>(
    fn: (...args: Args) => Promise<T>,
    getOpts?: (...args: Args) => Omit<Job<T>, "run">,
  ): (...args: Args) => Promise<T> {
    return (...args: Args) =>
      this.run({ ...getOpts?.(...args), run: () => fn(...args) });
  }

  startJob(job: Internal) {
    const { jobs, active } = this;
    this.coresRemain -= job.cores;

    // insert the job sorted
    insertSorted(this.active, job);
    this.onChange?.();

    const { run, resolve, reject } = job;

    const { signal } = (job.ctrl = new AbortController());
    run(signal)
      .finally(() => {
        this.coresRemain += job.cores;
        const index = active.indexOf(job);
        if (index === -1) throw new Error("fyuc");
        active.splice(index, 1);
        if (this.coresRemain % 1 !== 0) {
          this.coresRemain = active.reduce(
            (acc, { cores }) => acc - cores,
            this.concurrency,
          );
        }
      })
      .then(
        (result) => {
          resolve(result);
        },
        (error) => {
          if (error instanceof RescheduleError) {
            // handle re-scheduling
            job.cancelled = false;
            insertSorted(jobs, job);
          } else {
            reject(error);
          }
        },
      )
      .finally(() => {
        // start next job
        while (jobs[0]) {
          if (this.canRun(jobs[0])) this.startJob(UNWRAP(jobs.shift()));
          else break;
        }
      });
  }

  canRun({ cores }: Internal): boolean {
    const { coresRemain, concurrency } = this;
    return coresRemain >= cores ||
      (cores > concurrency && coresRemain === concurrency);
  }
}

interface Internal<T = unknown> extends Job<unknown> {
  cores: number;
  priority: number;
  cancelable: boolean;
  ctrl: AbortController | null;
  cancelled: boolean;
  reject: (error: unknown) => void;
  resolve: (value: T) => void;
}

export class RescheduleError extends Error {}

function insertSorted<T extends { priority: number }>(arr: T[], item: T) {
  for (let i = 0; i < arr.length; i += 1) {
    if (item.priority > arr[i]!.priority) {
      arr.splice(i, 0, item);
      return;
    }
  }
  arr.push(item);
}

declare var navigator: { hardwareConcurrency: number };
const global = new PriorityQueue(navigator.hardwareConcurrency);

import { UNWRAP } from "lib/assert.ts";
