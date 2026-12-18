import { parentPort } from 'node:worker_threads';
import { duelSeeds, type DuelJob } from './sim';

parentPort!.on('message', (job: DuelJob) => parentPort!.postMessage(duelSeeds(job)));
