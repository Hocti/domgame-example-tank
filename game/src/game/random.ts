// Root AGENTS.md rule 16: a draw is a pure function of (match seed, who asks, which frame, what
// for). No generator state is kept between frames or stored in the snapshot.
import { Rng } from 'utils/rng';

const scratch = new Rng('tanks');

export function frameDraw<T>(seed: string, frame: number, objectId: string, salt: string, fn: (r: Rng) => T): T {
	scratch.reseed(`${seed}|${objectId}|${frame}|${salt}`);
	return fn(scratch);
}
