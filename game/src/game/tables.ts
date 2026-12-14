// Directions are integers, never radians: the turret, every bullet and every CPU aim is one of
// DIRS headings, and the unit vector for each comes from this table. The table is rounded to six
// decimals so two machines whose `Math.cos` differs in the last bit still hold identical values.
export const DIRS = 256;

const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;

export const DIR_X: number[] = [];
export const DIR_Y: number[] = [];
for (let i = 0; i < DIRS; i++) {
	const a = (i / DIRS) * Math.PI * 2;
	DIR_X.push(round6(Math.cos(a)));
	DIR_Y.push(round6(Math.sin(a)));
}

export function wrapDir(d: number): number {
	return ((d % DIRS) + DIRS) % DIRS;
}

/** The heading closest to `(dx, dy)`, using only `+` and `*` so it is safe inside the simulation. */
export function dirOf(dx: number, dy: number): number {
	let best = 0;
	let bestDot = -Infinity;
	for (let i = 0; i < DIRS; i++) {
		const dot = dx * DIR_X[i]! + dy * DIR_Y[i]!;
		if (dot > bestDot) {
			bestDot = dot;
			best = i;
		}
	}
	return best;
}

/** Signed shortest turn from `from` to `to`, in headings (−128..127). */
export function dirDelta(from: number, to: number): number {
	return ((to - from + DIRS + DIRS / 2) % DIRS) - DIRS / 2;
}

/** Whole headings to turn this frame at `rate` headings a frame: a fractional rate turns its fraction on some frames only. */
export function turns(tick: number, rate: number): number {
	return Math.floor((tick + 1) * rate) - Math.floor(tick * rate);
}

/** `from` turned toward `to` by `most` headings at most. */
export function toward(from: number, to: number, most: number): number {
	return wrapDir(from + Math.max(-most, Math.min(most, dirDelta(from, to))));
}
