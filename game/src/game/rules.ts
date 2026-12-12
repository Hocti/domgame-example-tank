// The rules every other part of the simulation leans on: events, teams, damage to tanks and to
// the grid, and blasts.
import { BASE_SP, KILL_REWARD, RESPAWN_FRAMES, TURRET_REWARD } from './constants';
import { TIRES } from './items';
import { Tile, type Ev, type EvKind, type TanksConst, type TanksState } from './types';
import { cellAt, cellCenter, isBlock } from './world';

export function ev(s: TanksState, k: EvKind, x = 0, y = 0, n = 0, x2 = 0, y2 = 0): void {
	const e: Ev = { k, x, y, n, x2, y2 };
	s.events.push(e);
}

export function teamOf(c: TanksConst, i: number): number {
	return i < 0 ? -1 : c.config.players[i]!.team;
}

/** The enemy of `team` (−1: of everybody) whose hit circle reaches (x, y), or −1. A tank in the air is out of reach. */
export function enemyNear(s: TanksState, c: TanksConst, team: number, x: number, y: number, r: number): number {
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || o.air > 0 || (team >= 0 && teamOf(c, j) === team)) continue;
		const dx = o.x - x;
		const dy = o.y - y;
		if (dx * dx + dy * dy < r * r) return j;
	}
	return -1;
}

/** `quiet` damage (burning, a live strip, a ram) neither flashes the tank nor raises a hit event. */
export function hurtTank(s: TanksState, j: number, dmg: number, by: number, quiet = false): void {
	const t = s.tanks[j]!;
	if (!t.alive || t.shield > 0) return;
	t.hp -= dmg * TIRES[t.tire]!.armor;
	if (t.hp < 0) {
		t.sp += t.hp;
		t.hp = 0;
	}
	if (!quiet) {
		t.hurt = 8;
		ev(s, 'hit', t.x, t.y, j);
	}
	if (t.hp > 0 || t.sp > 0) return;
	t.sp = 0;
	t.alive = false;
	t.carrying = false;
	t.riding = false;
	t.burstLeft = 0;
	t.burn = 0;
	t.air = 0;
	if (t.lives > 0) {
		t.lives--;
		t.respawn = RESPAWN_FRAMES;
	}
	ev(s, 'boom', t.x, t.y, j);
	const killer = s.tanks[by];
	if (killer && by !== j) {
		const loot = Math.floor(t.money / 2);
		killer.kills++;
		killer.money += KILL_REWARD + loot;
		t.money -= loot;
	}
}

/**
 * A blow to whatever stands in `cell`: blocks wear by `tileDmg` (tree / brick / rock), a turret
 * by `dmg`. Whoever brings a turret down is paid for it. `quiet` wear (a drill, a pillar of light)
 * raises no chip event. True when the blow broke it.
 */
export function hitTile(
	s: TanksState,
	c: TanksConst,
	cell: number,
	tileDmg: readonly [number, number, number],
	dmg: number,
	by: number,
	quiet = false
): boolean {
	const tile = s.tile[cell]!;
	const [x, y] = cellCenter(c, cell);
	const wear = tile === Tile.turret ? dmg : isBlock(tile) ? tileDmg[tile - 1]! : 0;
	if (wear <= 0) {
		if (!quiet) ev(s, 'clink', x, y);
		return false;
	}
	s.hp[cell]! -= wear;
	if (s.hp[cell]! > 0) {
		if (!quiet) ev(s, 'chip', x, y, tile);
		return false;
	}
	s.tile[cell] = Tile.floor;
	s.hp[cell] = 0;
	ev(s, 'break', x, y, tile);
	const t = s.tanks[by];
	if (tile === Tile.turret && t) t.money += TURRET_REWARD;
	return true;
}

/**
 * Everything within `r` of (x, y): blocks and turrets take the blow, and so does every tank but
 * the owner's allies — the owner itself is never spared.
 */
export function blast(
	s: TanksState,
	c: TanksConst,
	x: number,
	y: number,
	r: number,
	dmg: number,
	tileDmg: readonly [number, number, number],
	by: number
): void {
	const team = teamOf(c, by);
	const reach = Math.ceil(r);
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			const cell = cellAt(c, x + dx, y + dy);
			if (cell < 0) continue;
			const [cx, cy] = cellCenter(c, cell);
			if ((cx - x) ** 2 + (cy - y) ** 2 > r * r) continue;
			const tile = s.tile[cell]!;
			if (isBlock(tile) || tile === Tile.turret) hitTile(s, c, cell, tileDmg, dmg, by);
		}
	}
	for (let j = 0; j < s.tanks.length; j++) {
		const t = s.tanks[j]!;
		if (!t.alive || t.air > 0 || (j !== by && team >= 0 && teamOf(c, j) === team)) continue;
		if ((t.x - x) ** 2 + (t.y - y) ** 2 < r * r) hurtTank(s, j, dmg, by);
	}
	ev(s, 'blast', x, y, Math.round(r * 10));
}

/** Pay from energy, and from special supply once energy runs short. */
export function spend(s: TanksState, j: number, cost: number): boolean {
	const t = s.tanks[j]!;
	if (t.mp >= cost) {
		t.mp -= cost;
		return true;
	}
	const short = cost - t.mp;
	if (t.sp < short) return false;
	t.sp -= short;
	t.mp = 0;
	return true;
}

export const MAX_SP = BASE_SP * 2;
