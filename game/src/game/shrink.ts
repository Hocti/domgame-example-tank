// The time limit. Over its last `SHRINK_FRAMES` the arena collapses ring by ring from the outside
// in — the last ring as the time runs out — and a tank standing on a cell that goes is destroyed.
import { FPS, TUNE } from './constants';
import { Item } from './items';
import { destroyTank, ev } from './rules';
import { Tile, type TanksConst, type TanksState } from './types';
import { cellAt, isGround } from './world';

/** How many rings of cells the arena has, the outer edge being ring 0. */
export function ringCount(c: TanksConst): number {
	return Math.ceil(Math.min(c.w, c.h) / 2);
}

export function ringOf(c: TanksConst, cell: number): number {
	const x = cell % c.w;
	const y = Math.floor(cell / c.w);
	return Math.min(x, y, c.w - 1 - x, c.h - 1 - y);
}

/** The time limit in frames; 0 for none. A score match has a clock but no collapse: time up is counted in `score.ts`. */
function limitFrames(c: TanksConst): number {
	return c.config.score ? 0 : c.config.timeLimitSec * FPS;
}

/** The frame the collapse begins, or Infinity in a match where nothing collapses. */
export function shrinkStart(c: TanksConst): number {
	const limit = limitFrames(c);
	if (limit <= 0) return Infinity;
	return TUNE.READY_FRAMES + limit - Math.min(TUNE.SHRINK_FRAMES, limit);
}

/** The frame `ring` collapses: the rings go at even intervals, the innermost as the time runs out. */
export function collapseTick(c: TanksConst, ring: number): number {
	const limit = limitFrames(c);
	if (limit <= 0) return Infinity;
	const span = Math.min(TUNE.SHRINK_FRAMES, limit);
	return shrinkStart(c) + Math.floor(((ring + 1) * span) / ringCount(c));
}

/** The ring that goes next at `tick`, or −1 while nothing is collapsing (or nothing is left). */
export function nextRing(c: TanksConst, tick: number): number {
	if (tick < shrinkStart(c)) return -1;
	for (let ring = 0; ring < ringCount(c); ring++) if (collapseTick(c, ring) > tick) return ring;
	return -1;
}

export function stepShrink(s: TanksState, c: TanksConst): void {
	if (s.tick < shrinkStart(c)) return;
	if (!s.shrinking) {
		s.shrinking = true;
		ev(s, 'shrink');
	}
	for (let ring = 0; ring < ringCount(c); ring++) if (collapseTick(c, ring) === s.tick) collapse(s, c, ring);
	for (let j = 0; j < s.tanks.length; j++) {
		const t = s.tanks[j]!;
		if (!t.alive || t.air > 0) continue;
		const cell = cellAt(c, t.x, t.y);
		if (cell < 0 || s.tile[cell] === Tile.gone) destroyTank(s, c, j, -1);
	}
}

function collapse(s: TanksState, c: TanksConst, ring: number): void {
	for (let cell = 0; cell < s.tile.length; cell++) {
		if (ringOf(c, cell) !== ring) continue;
		s.tile[cell] = Tile.gone;
		s.hp[cell] = 0;
		s.item[cell] = Item.none;
		delete s.droppedRounds[cell];
		s.cd[cell] = 0;
	}
	ev(s, 'collapse', c.w / 2, c.h / 2, ring);
}

/**
 * Where a tank bound for `cell` can still be put down: that cell, or the dry ground nearest to it
 * once it has collapsed. −1 when there is none left.
 */
export function standingCell(s: TanksState, c: TanksConst, cell: number): number {
	if (s.tile[cell] !== Tile.gone) return cell;
	const x = cell % c.w;
	const y = Math.floor(cell / c.w);
	let best = -1;
	let near = Infinity;
	for (let k = 0; k < s.tile.length; k++) {
		const tile = s.tile[k]!;
		if (!isGround(tile) || tile === Tile.water) continue;
		const d = ((k % c.w) - x) ** 2 + (Math.floor(k / c.w) - y) ** 2;
		if (d < near) {
			near = d;
			best = k;
		}
	}
	return best;
}
