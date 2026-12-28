// Questions about the grid that both the simulation and the CPU brain ask.
import { TANK_HALF, TUNE } from './constants';
import { ITEMS, Item, SWORD_PARTS, TIRES, Weapon, isBomb, isSpecial } from './items';
import { Tile, Wall, type TankState, type TanksConst, type TanksState } from './types';

export function cellAt(c: TanksConst, x: number, y: number): number {
	const cx = Math.floor(x);
	const cy = Math.floor(y);
	if (cx < 0 || cy < 0 || cx >= c.w || cy >= c.h) return -1;
	return cy * c.w + cx;
}

export function cellCenter(c: TanksConst, cell: number): [number, number] {
	return [(cell % c.w) + 0.5, Math.floor(cell / c.w) + 0.5];
}

/** Tree, brick and rock: they wear down, and hide loot. */
export function isBlock(tile: number): boolean {
	return tile === Tile.tree || tile === Tile.brick || tile === Tile.rock;
}

/** Shells, beams and thrown rocks stop here; water and stalls let them through. */
export function stopsShots(tile: number): boolean {
	return isBlock(tile) || tile === Tile.steel || tile === Tile.turret;
}

/** Open ground: a tank can stand on it and an item can lie on it. Water counts — a hover skirt reaches it. */
export function isGround(tile: number): boolean {
	return (
		tile === Tile.floor ||
		tile === Tile.water ||
		tile === Tile.ice ||
		tile === Tile.lava ||
		tile === Tile.mud ||
		tile === Tile.zap ||
		isBelt(tile)
	);
}

export function isBelt(tile: number): boolean {
	return tile >= Tile.beltUp && tile <= Tile.beltLeft;
}

export function isTrack(tile: number): boolean {
	return tile === Tile.rail || tile === Tile.station;
}

export function crossesWater(t: TankState): boolean {
	return TIRES[t.tire]!.water;
}

/** What a stall in `cell` would sell this tank right now, or −1 when the door is shut to it. */
export function stallOffer(s: TanksState, c: TanksConst, t: TankState, cell: number): number {
	const item = s.item[cell]!;
	if (item === 0 || s.cd[cell]! > 0) return 0;
	const weapon = ITEMS[item]!.weapon;
	const loaded = !c.config.solo && weapon !== undefined && t.special === weapon && t.rounds > 0;
	return t.money >= ITEMS[item]!.price && !owns(t, item) && !loaded ? item : -1;
}

/** A stall is open to a tank that can pay for what it sells, or when there is nothing on sale. */
export function solidForTank(s: TanksState, c: TanksConst, cell: number, t: TankState): boolean {
	const tile = s.tile[cell]!;
	if (tile === Tile.gone) return true;
	if (tile === Tile.water) return !crossesWater(t);
	if (tile === Tile.stall) return stallOffer(s, c, t, cell) < 0;
	return stopsShots(tile);
}

/**
 * Whether picking `item` up would add nothing — the coins are taken instead: gear already owned,
 * the bomb already in the bomb slot, an upgrade at its `max`. A tool forged into the laser sword
 * is still owned; a special weapon is never owned, because it reloads the slot.
 */
export function owns(t: TankState, item: number): boolean {
	const def = ITEMS[item]!;
	const level = upgradeLevel(t, item);
	if (level !== undefined) return def.max > 0 && level >= def.max;
	if (def.weapon !== undefined) {
		if (isSpecial(def.weapon)) return false;
		if (isBomb(def.weapon)) return t.bomb === def.weapon;
		if (SWORD_PARTS.includes(def.weapon) && t.weapons & (1 << Weapon.laserSword)) return true;
		return (t.weapons & (1 << def.weapon)) !== 0;
	}
	if (def.tire !== undefined) return (t.tires & (1 << def.tire)) !== 0;
	return false;
}

/** Whether a hull of half-size `half` — an ordinary tank's, unless told — reaches into `cell`. */
export function tankOverlapsCell(t: TankState, c: TanksConst, cell: number, half = TANK_HALF): boolean {
	const [cx, cy] = cellCenter(c, cell);
	return Math.abs(t.x - cx) < 0.5 + half && Math.abs(t.y - cy) < 0.5 + half;
}

/** The wall between two cells that share an edge, if there is one. */
export function wallBetween(s: TanksState, c: TanksConst, a: number, b: number): boolean {
	if (b === a + 1) return (s.walls[b]! & Wall.west) !== 0;
	if (b === a - 1) return (s.walls[a]! & Wall.west) !== 0;
	if (b === a + c.w) return (s.walls[b]! & Wall.north) !== 0;
	if (b === a - c.w) return (s.walls[a]! & Wall.north) !== 0;
	return false;
}

/**
 * The edge wall between two cells that share an edge, as an index into `TanksState.wallBore`
 * (the cell it belongs to × 2, + 1 for a west wall), or −1 for none.
 */
function wallEdge(s: TanksState, c: TanksConst, a: number, b: number): number {
	const [cell, side] =
		b === a + 1 ? [b, Wall.west] : b === a - 1 ? [a, Wall.west] : b === a + c.w ? [b, Wall.north] : [a, Wall.north];
	if (b !== a + 1 && b !== a - 1 && b !== a + c.w && b !== a - c.w) return -1;
	return s.walls[cell]! & side ? cell * 2 + (side === Wall.west ? 1 : 0) : -1;
}

/**
 * The edge wall the straight move from one point to another runs into (`wallEdge`), or −1 when
 * it crosses none — on a diagonal step, the first wall of the way round along x.
 */
export function crossedWall(s: TanksState, c: TanksConst, x0: number, y0: number, x1: number, y1: number): number {
	if (!crossesWall(s, c, x0, y0, x1, y1)) return -1;
	const a = cellAt(c, x0, y0);
	const b = cellAt(c, x1, y1);
	const dx = Math.sign((b % c.w) - (a % c.w));
	const dy = Math.sign(Math.floor(b / c.w) - Math.floor(a / c.w)) * c.w;
	if (dx === 0 || dy === 0) return wallEdge(s, c, a, b);
	const first = wallEdge(s, c, a, a + dx);
	return first >= 0 ? first : wallEdge(s, c, a + dx, b);
}

/** True when a box of half-size `half` centred on (x, y) overlaps an edge wall. */
export function boxHitsWall(s: TanksState, c: TanksConst, x: number, y: number, half: number): boolean {
	const x0 = x - half;
	const x1 = x + half;
	const y0 = y - half;
	const y1 = y + half;
	const vx = Math.ceil(x0);
	if (vx < x1 && vx > 0 && vx < c.w) {
		for (let cy = Math.max(0, Math.floor(y0)); cy <= Math.min(c.h - 1, Math.floor(y1 - 1e-9)); cy++) {
			if (s.walls[cy * c.w + vx]! & Wall.west) return true;
		}
	}
	const hy = Math.ceil(y0);
	if (hy < y1 && hy > 0 && hy < c.h) {
		for (let cx = Math.max(0, Math.floor(x0)); cx <= Math.min(c.w - 1, Math.floor(x1 - 1e-9)); cx++) {
			if (s.walls[hy * c.w + cx]! & Wall.north) return true;
		}
	}
	return false;
}

/** True when the straight move from one point to another passes through an edge wall. */
export function crossesWall(s: TanksState, c: TanksConst, x0: number, y0: number, x1: number, y1: number): boolean {
	const a = cellAt(c, x0, y0);
	const b = cellAt(c, x1, y1);
	if (a < 0 || b < 0 || a === b) return false;
	const ax = a % c.w;
	const bx = b % c.w;
	const dy = Math.sign(Math.floor(b / c.w) - Math.floor(a / c.w)) * c.w;
	const dx = Math.sign(bx - ax);
	if (dx !== 0 && dy !== 0) {
		// A diagonal step: blocked only when both L-shaped ways round are.
		const viaX = wallBetween(s, c, a, a + dx) || wallBetween(s, c, a + dx, b);
		const viaY = wallBetween(s, c, a, a + dy) || wallBetween(s, c, a + dy, b);
		return viaX && viaY;
	}
	return wallBetween(s, c, a, b);
}

/**
 * True when nothing that stops a shot lies on the straight line between two points. The cell
 * the line starts in does not count: a turret looks out of its own block.
 */
export function clearShot(s: TanksState, c: TanksConst, x0: number, y0: number, x1: number, y1: number): boolean {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const steps = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.2);
	const start = cellAt(c, x0, y0);
	let px = x0;
	let py = y0;
	for (let i = 1; i < steps; i++) {
		const x = x0 + (dx * i) / steps;
		const y = y0 + (dy * i) / steps;
		const cell = cellAt(c, x, y);
		if (cell < 0 || (cell !== start && stopsShots(s.tile[cell]!)) || crossesWall(s, c, px, py, x, y)) return false;
		px = x;
		py = y;
	}
	return true;
}

/** How many of upgrade `item` the tank has taken, or undefined when `item` is no upgrade. */
export function upgradeLevel(t: TankState, item: number): number | undefined {
	switch (item) {
		case Item.cannonUp:
			return t.charger ? 1 : 0;
		case Item.hpUp:
			return t.hpLv;
		case Item.mpUp:
			return t.mpLv;
		case Item.regenUp:
			return t.regenLv;
		case Item.atkUp:
			return t.atkLv;
		case Item.armorUp:
			return t.armorLv;
	}
	return undefined;
}

/** A block's or a turret's full HP; 0 for anything else. */
export function blockHp(tile: number): number {
	switch (tile) {
		case Tile.tree:
			return TUNE.TREE_HP;
		case Tile.brick:
			return TUNE.BRICK_HP;
		case Tile.rock:
			return TUNE.ROCK_HP;
		case Tile.turret:
			return TUNE.TURRET_HP;
	}
	return 0;
}
