/// <reference types="node" />
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { addTally, emptyTally, type DuelJob, type Tally } from './sim';

const workers: Worker[] = [];

function worker(k: number): Worker {
	workers[k] ??= new Worker(new URL('./worker.ts', import.meta.url));
	return workers[k];
}

function ask(w: Worker, job: DuelJob): Promise<Tally> {
	return new Promise((done, fail) => {
		w.once('message', (t: Tally) => {
			w.off('error', fail);
			done(t);
		});
		w.once('error', fail);
		w.postMessage(job);
	});
}

/** The duel's seeds dealt out to one worker thread per core. */
export async function duelParallel(job: DuelJob): Promise<Tally> {
	const size = Math.max(1, Math.min(job.seeds.length, availableParallelism() - 1));
	const chunks = Array.from({ length: size }, (_, k) => job.seeds.filter((_, s) => s % size === k));
	const results = await Promise.all(
		chunks.map((seeds, k) => ask(worker(k), { ...job, seeds }))
	);
	return results.reduce(addTally, emptyTally());
}

export async function closePool(): Promise<void> {
	await Promise.all(workers.map((w) => w.terminate()));
	workers.length = 0;
}
