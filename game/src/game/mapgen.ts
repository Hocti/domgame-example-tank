// Recipe + seed → a playable arena. A pure function of its inputs, run once in `buildConst`,
// so every machine in a match generates the same map.
//
// Blocks are grown from smoothed noise, so they gather into woods, ruins and outcrops instead of
// a checkerboard. Every cell but a spawn, a rail and a teleporter is given something: open
// ground carries coins of several sizes or a power-up, a block hides one — an upgrade, a repair
// kit or a boost that lasts a few seconds — and the middle of each mud pit, the hardest cell to
// reach, holds premium gear.
import { Rng } from 'utils/rng';
import {
	HIDDEN_WEAPONS,
	Item,
	MADE_WEAPONS,
	PREMIUM_WEAPONS,
	SHOP_ONLY,
	TIRE_COUNT,
	Tire,
	WEAPON_COUNT,
	Weapon,
	tireItem,
	weaponItem,
} from './items';
import type { MapDef, Recipe } from './maps';
import { Wall } from './types';

const HARD = new Set(['R', '#', '~', '@']);
const GROUND = new Set(['.', '~', 'I', 'L', '%', '=', '^', '>', 'v', '<']);
const BELTS = ['^', '>', 'v', '<'];

const COMMON_WEAPONS: readonly number[] = Array.from({ length: WEAPON_COUNT }, (_, w) => w).filter(
	(w) => w !== Weapon.cannon && ![...PREMIUM_WEAPONS, ...MADE_WEAPONS, ...SHOP_ONLY, ...HIDDEN_WEAPONS].includes(w)
);
const SHOP_STOCK: readonly number[] = [
	...PREMIUM_WEAPONS.map(weaponItem),
	...SHOP_ONLY.map(weaponItem),
	weaponItem(Weapon.mortar),
	weaponItem(Weapon.beam),
	weaponItem(Weapon.flame),
	...Array.from({ length: TIRE_COUNT - 1 }, (_, k) => tireItem(k + 1)),
	Item.hpUp,
	Item.mpUp,
	Item.regenUp,
	Item.cannonUp,
	Item.atkUp,
	Item.armorUp,
];

type Grid = {
	rng: Rng;
	w: number;
	h: number;
	g: string[];
	/** Kept clear of anything placed later. */
	keep: Uint8Array;
	walls: number[];
	items: number[];
	spawns: number[];
};

function xy(m: Grid, cell: number): [number, number] {
	return [cell % m.w, Math.floor(cell / m.w)];
}

function neighbours(m: Grid, cell: number): number[] {
	const [x, y] = xy(m, cell);
	const out: number[] = [];
	if (x > 0) out.push(cell - 1);
	if (x < m.w - 1) out.push(cell + 1);
	if (y > 0) out.push(cell - m.w);
	if (y < m.h - 1) out.push(cell + m.w);
	return out;
}

function spawnDistance(m: Grid, cell: number): number {
	const [x, y] = xy(m, cell);
	let best = Infinity;
	for (const s of m.spawns) {
		const [sx, sy] = xy(m, s);
		best = Math.min(best, Math.max(Math.abs(x - sx), Math.abs(y - sy)));
	}
	return best;
}

function free(m: Grid, cell: number, minSpawn = 2): boolean {
	return m.g[cell] === '.' && !m.keep[cell] && spawnDistance(m, cell) >= minSpawn;
}

function randomFree(m: Grid, minSpawn = 2): number {
	for (let k = 0; k < 200; k++) {
		const cell = m.rng.int(0, m.w * m.h - 1);
		if (free(m, cell, minSpawn)) return cell;
	}
	return -1;
}

/** A free cell far from spawns and at least `apart` cells from every one of `others`. */
function spacedFree(m: Grid, others: readonly number[], apart: number): number {
	for (let k = 0; k < 40; k++) {
		const cell = randomFree(m, 5);
		if (cell < 0) return -1;
		const [x, y] = xy(m, cell);
		const near = others.some((o) => {
			const [ox, oy] = xy(m, o);
			return Math.max(Math.abs(x - ox), Math.abs(y - oy)) < apart;
		});
		if (!near) return cell;
	}
	return -1;
}

/** Grow a blob of `ch` from a random free cell, one random neighbour at a time. */
function blob(m: Grid, ch: string, size: number, minSpawn: number): number[] {
	const start = randomFree(m, minSpawn);
	if (start < 0) return [];
	const cells = [start];
	m.g[start] = ch;
	for (let k = 1; k < size; k++) {
		const edge = cells.flatMap((c) => neighbours(m, c)).filter((c) => free(m, c, minSpawn));
		if (!edge.length) break;
		const next = m.rng.pick(edge);
		m.g[next] = ch;
		cells.push(next);
	}
	return cells;
}

/** A straight run of `ch` (one character per cell from `pick`), only over free cells. */
function strip(m: Grid, len: number, pick: (horizontal: boolean, dir: number) => string): boolean {
	for (let k = 0; k < 30; k++) {
		const start = randomFree(m, 2);
		if (start < 0) return false;
		const horizontal = m.rng.chance();
		const dir = m.rng.chance() ? 1 : -1;
		const step = horizontal ? dir : dir * m.w;
		const cells: number[] = [];
		let cell = start;
		for (let i = 0; i < len; i++) {
			const [x, y] = xy(m, cell);
			if (x < 0 || y < 0 || x >= m.w || y >= m.h || !free(m, cell)) break;
			cells.push(cell);
			const [nx] = xy(m, cell + step);
			if (horizontal && Math.abs(nx - x) !== 1) break;
			cell += step;
		}
		if (cells.length < len) continue;
		const ch = pick(horizontal, dir);
		for (const c of cells) {
			m.g[c] = ch;
			m.keep[c] = 1;
		}
		return true;
	}
	return false;
}

function placeSpawns(m: Grid): void {
	const corners = [
		[0, 0],
		[m.w - 1, 0],
		[0, m.h - 1],
		[m.w - 1, m.h - 1],
	];
	for (const [cx, cy] of corners) {
		m.spawns.push(cy! * m.w + cx!);
		for (let y = 0; y < m.h; y++) {
			for (let x = 0; x < m.w; x++) {
				if (Math.abs(x - cx!) + Math.abs(y - cy!) <= 2) m.keep[y * m.w + x] = 1;
			}
		}
	}
}

function placeRail(m: Grid): void {
	const y = Math.floor(m.h / 2);
	for (let x = 0; x < m.w; x++) {
		const cell = y * m.w + x;
		m.g[cell] = x === 0 || x === m.w - 1 ? 'X' : '+';
		m.keep[cell] = 1;
	}
}

/** A one-wide river wandering across the short way, with fords to cross it by. */
function placeRiver(m: Grid): void {
	const vertical = m.w >= m.h;
	const len = vertical ? m.h : m.w;
	const span = vertical ? m.w : m.h;
	let at = Math.floor(span / 2) + m.rng.int(-1, 1);
	const fords = new Set([Math.floor(len / 4), Math.floor(len / 2) + m.rng.int(-1, 1), Math.floor((3 * len) / 4)]);
	const put = (along: number, across: number): void => {
		const cell = vertical ? along * m.w + across : across * m.w + along;
		if (m.keep[cell]) return;
		m.g[cell] = fords.has(along) ? '.' : '~';
		if (fords.has(along)) m.keep[cell] = 1;
	};
	for (let along = 0; along < len; along++) {
		put(along, at);
		if (m.rng.chance(0.35)) {
			const next = Math.max(3, Math.min(span - 4, at + (m.rng.chance() ? 1 : -1)));
			put(along, next);
			at = next;
		}
	}
}

/** A row of 1–3 stalls behind edge walls, each with its door on the front. */
function placeShop(m: Grid): void {
	const k = m.rng.int(1, 3);
	const down = m.rng.chance();
	for (let tries = 0; tries < 40; tries++) {
		const x0 = m.rng.int(1, m.w - k - 1);
		const y = m.rng.int(2, m.h - 3);
		const front = down ? y + 1 : y - 1;
		const cells = Array.from({ length: k }, (_, i) => y * m.w + x0 + i);
		const fronts = cells.map((c) => front * m.w + (c % m.w));
		if (![...cells, ...fronts].every((c) => free(m, c, 3))) continue;
		const stock = m.rng.shuffle([...SHOP_STOCK]);
		cells.forEach((c, i) => {
			m.g[c] = '$';
			m.keep[c] = 1;
			m.items[c] = stock[i]!;
			m.walls[down ? c : c + m.w]! |= Wall.north;
		});
		for (const c of fronts) m.keep[c] = 1;
		for (let i = 0; i <= k; i++) if (x0 + i < m.w) m.walls[y * m.w + x0 + i]! |= Wall.west;
		return;
	}
}

/** Two smoothing passes of noise: neighbours end up with similar values, so picks form clumps. */
function smoothNoise(m: Grid): number[] {
	let v = Array.from({ length: m.w * m.h }, () => m.rng.next());
	for (let pass = 0; pass < 2; pass++) {
		v = v.map((_, cell) => {
			const [x, y] = xy(m, cell);
			let sum = 0;
			let count = 0;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					if (x + dx < 0 || y + dy < 0 || x + dx >= m.w || y + dy >= m.h) continue;
					sum += v[(y + dy) * m.w + x + dx]!;
					count++;
				}
			}
			return (sum / count) * 0.8 + m.rng.next() * 0.2;
		});
	}
	return v;
}

function placeBlocks(m: Grid, r: Recipe): void {
	const n = m.w * m.h;
	const already = m.g.filter((ch) => HARD.has(ch) && ch !== '~').length;
	const want = Math.max(0, Math.round(Math.min(0.5, r.blocks) * n) - already);
	const where = smoothNoise(m);
	const kind = smoothNoise(m);
	const chosen = m.g
		.map((_, cell) => cell)
		.filter((cell) => free(m, cell, 0))
		.sort((a, b) => where[b]! - where[a]!)
		.slice(0, want)
		.sort((a, b) => kind[a]! - kind[b]!);
	const total = r.mix[0] + r.mix[1] + r.mix[2];
	chosen.forEach((cell, i) => {
		const f = i / chosen.length;
		m.g[cell] = f < r.mix[0] / total ? 'T' : f < (r.mix[0] + r.mix[1]) / total ? 'B' : 'R';
	});
	const steel = Math.round(r.steel * n);
	for (let k = 0; k < steel && chosen.length; k++) m.g[m.rng.pick(chosen)] = '#';
}

/**
 * Make sure every spawn can reach the first without the tools a starting tank lacks: find the
 * cheapest route where a rock, steel, turret or water cell costs one, and soften those cells.
 */
function connectSpawns(m: Grid): void {
	const n = m.w * m.h;
	for (const target of m.spawns.slice(1)) {
		const cost = new Array<number>(n).fill(Infinity);
		const prev = new Array<number>(n).fill(-1);
		const start = m.spawns[0]!;
		cost[start] = 0;
		const deque = [start];
		while (deque.length) {
			const at = deque.shift()!;
			for (const to of neighbours(m, at)) {
				if (m.g[to] === '$' || wallBetween(m, at, to)) continue;
				const c = cost[at]! + (HARD.has(m.g[to]!) ? 1 : 0);
				if (c >= cost[to]!) continue;
				cost[to] = c;
				prev[to] = at;
				if (HARD.has(m.g[to]!)) deque.push(to);
				else deque.unshift(to);
			}
		}
		for (let at = target; at >= 0; at = prev[at]!) {
			if (!HARD.has(m.g[at]!)) continue;
			m.g[at] = m.g[at] === '~' ? '.' : 'T';
		}
	}
}

function wallBetween(m: Grid, a: number, b: number): boolean {
	if (b === a + 1) return (m.walls[b]! & Wall.west) !== 0;
	if (b === a - 1) return (m.walls[a]! & Wall.west) !== 0;
	if (b === a + m.w) return (m.walls[b]! & Wall.north) !== 0;
	return (m.walls[a]! & Wall.north) !== 0;
}

function coin(rng: Rng): number {
	const r = rng.next();
	return r < 0.62 ? Item.coin : r < 0.9 ? Item.cash : r < 0.98 ? Item.bag : Item.gem;
}

/** Something worth picking up that is not money: an upgrade, a repair, a boost, a weapon, tyres. */
export function powerUp(rng: Rng, water: boolean): number {
	const r = rng.next();
	if (r < 0.08) return Item.hpUp;
	if (r < 0.12) return Item.armorUp;
	if (r < 0.2) return Item.mpUp;
	if (r < 0.24) return Item.atkUp;
	if (r < 0.3) return Item.regenUp;
	if (r < 0.44) return Item.heart;
	if (r < 0.55) return Item.battery;
	if (r < 0.59) return Item.cannonUp;
	if (r < 0.64) return Item.power;
	if (r < 0.69) return Item.haste;
	if (r < 0.73) return Item.barrier;
	if (r < 0.78) return Item.twinShot;
	if (r < 0.83) return Item.tripleShot;
	if (r < 0.93) return weaponItem(rng.pick(COMMON_WEAPONS));
	if (water && rng.chance(0.4)) return tireItem(Tire.hover);
	return tireItem(rng.int(1, TIRE_COUNT - 1));
}

function premium(rng: Rng): number {
	return rng.chance(0.75) ? weaponItem(rng.pick(PREMIUM_WEAPONS)) : tireItem(rng.int(1, TIRE_COUNT - 1));
}

/** What a cell holds. Never nothing, except where an item could never be reached or seen. */
export function loot(rng: Rng, ch: string, water: boolean): number {
	if (ch === 'T') return rng.chance(0.3) ? powerUp(rng, water) : coin(rng);
	if (ch === 'B') return rng.chance(0.4) ? powerUp(rng, water) : coin(rng);
	if (ch === 'R') return rng.chance(0.5) ? powerUp(rng, water) : rng.chance(0.5) ? Item.bag : Item.gem;
	if (ch === '@') return rng.chance(0.6) ? premium(rng) : Item.gem;
	if (GROUND.has(ch)) return rng.chance(0.3) ? powerUp(rng, water) : coin(rng);
	return Item.none;
}

/** The cell of a blob farthest from its edge. */
function heart(m: Grid, cells: readonly number[]): number {
	const inside = new Set(cells);
	let best = cells[0]!;
	let bestDepth = -1;
	for (const cell of cells) {
		let depth = 0;
		for (let ring = 1; ring < 6; ring++, depth++) {
			const [x, y] = xy(m, cell);
			let whole = true;
			for (let dy = -ring; dy <= ring && whole; dy++) {
				for (let dx = -ring; dx <= ring && whole; dx++) {
					if (Math.abs(dx) + Math.abs(dy) !== ring) continue;
					const nx = x + dx;
					const ny = y + dy;
					whole = nx >= 0 && ny >= 0 && nx < m.w && ny < m.h && inside.has(ny * m.w + nx);
				}
			}
			if (!whole) break;
		}
		if (depth > bestDepth) {
			bestDepth = depth;
			best = cell;
		}
	}
	return best;
}

export function generateMap(r: Recipe, seed: string): MapDef {
	const n = r.w * r.h;
	const m: Grid = {
		rng: new Rng(`${seed}|map|${r.id}`),
		w: r.w,
		h: r.h,
		g: new Array<string>(n).fill('.'),
		keep: new Uint8Array(n),
		walls: new Array<number>(n).fill(0),
		items: new Array<number>(n).fill(Item.none),
		spawns: [],
	};
	placeSpawns(m);
	if (r.rail) placeRail(m);
	if (r.river) placeRiver(m);
	for (let k = 0; k < r.shops; k++) placeShop(m);
	for (let k = 0; k < r.ponds; k++) blob(m, '~', m.rng.int(3, 7), 3);
	const pits: number[][] = [];
	for (let k = 0; k < r.mud; k++) pits.push(blob(m, '%', m.rng.int(8, 14), 3));
	for (let k = 0; k < r.ice; k++) blob(m, 'I', m.rng.int(5, 10), 3);
	for (let k = 0; k < r.lava; k++) blob(m, 'L', m.rng.int(3, 6), 4);
	for (let k = 0; k < r.zap; k++) strip(m, m.rng.int(3, 6), () => '=');
	for (let k = 0; k < r.belts; k++)
		strip(m, m.rng.int(3, 5), (horizontal, dir) => BELTS[horizontal ? (dir > 0 ? 1 : 3) : dir > 0 ? 2 : 0]!);
	for (let k = 0; k < r.teleports; k++) {
		const a = randomFree(m, 3);
		const b = randomFree(m, 3);
		const [ax, ay] = xy(m, a);
		const [bx, by] = xy(m, b);
		if (a < 0 || b < 0 || a === b || Math.abs(ax - bx) + Math.abs(ay - by) < (r.w + r.h) / 3) continue;
		m.g[a] = m.g[b] = 'O';
		m.keep[a] = m.keep[b] = 1;
	}
	const turrets: number[] = [];
	for (let k = 0; k < r.turrets; k++) {
		const cell = spacedFree(m, turrets, 4);
		if (cell < 0) continue;
		turrets.push(cell);
		m.g[cell] = '@';
		for (const c of neighbours(m, cell)) m.keep[c] = 1;
		m.keep[cell] = 1;
	}
	placeBlocks(m, r);
	connectSpawns(m);
	m.spawns.forEach((cell, k) => (m.g[cell] = String(k + 1)));

	const water = m.g.includes('~');
	for (let cell = 0; cell < n; cell++)
		if (m.items[cell] === Item.none) m.items[cell] = loot(m.rng, m.g[cell]!, water);
	for (const pit of pits) if (pit.length >= 5) m.items[heart(m, pit)] = premium(m.rng);

	const rows = Array.from({ length: r.h }, (_, y) => m.g.slice(y * r.w, (y + 1) * r.w).join(''));
	const stalls = m.g.flatMap((ch, cell) => (ch === '$' ? [m.items[cell]!] : []));
	return { id: r.id, name: r.name, rows, stalls, w: r.w, h: r.h, walls: m.walls, items: m.items };
}
