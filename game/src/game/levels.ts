// A drawn level: what the editor saves and a match plays instead of a generated arena. It is
// plain data, so it can sit in `MatchConfig` and travel with it.
import { Rng } from 'utils/rng';
import { Item, itemKey, itemOfKey } from './items';
import { loot } from './mapgen';
import { FOE_PRESETS, type Foe, type MapDef } from './maps';
import { Wall } from './types';

export type LevelDef = {
	id: string;
	name: string;
	w: number;
	h: number;
	/** One character per cell, in the legend of `maps.ts`. Rails are not drawn by hand. */
	rows: string[];
	/** The item in each cell by its `itemKey`, '' for none. On a stall it is what the stall sells. */
	items: string[];
	/** `Wall` bits per cell. */
	walls: number[];
	foes: Foe[];
	/** How the level plays in single player. Absent in a level saved before there were any. */
	options?: Partial<LevelOptions>;
};

/** A drawn level's rules for single player — the editor's menu sets them. */
export type LevelOptions = {
	/** The enemies stand still and come back at their corner when destroyed: targets for trying weapons. */
	sandbag: boolean;
	/** The pause menu hands out any weapon, special weapon or tyre. */
	armory: boolean;
	/** Coins the player starts with. */
	coins: number;
};

export const STARTING_COINS: readonly number[] = [0, 30, 100, 999];

export function levelOptions(level: LevelDef): LevelOptions {
	const o = level.options ?? {};
	return {
		sandbag: o.sandbag === true,
		armory: o.armory === true,
		coins: typeof o.coins === 'number' && Number.isFinite(o.coins) ? Math.max(0, Math.floor(o.coins)) : 0,
	};
}

/** Sizes a level can be: small, medium, large. */
export const LEVEL_SIZES: readonly (readonly [number, number])[] = [
	[13, 9],
	[17, 13],
	[21, 15],
];

/** Every terrain character the editor can paint, floor first. */
export const LEVEL_TILES = [
	'.',
	'T',
	'B',
	'R',
	'#',
	'~',
	'%',
	'I',
	'L',
	'=',
	'^',
	'>',
	'v',
	'<',
	'@',
	'O',
	'$',
] as const;
export const SPAWN_CHARS = ['1', '2', '3', '4'] as const;

const TILE_SET = new Set<string>([...LEVEL_TILES, ...SPAWN_CHARS]);
/** Terrain nothing can lie on or hide in. */
const BARE = new Set(['#', 'O']);

function isSpawn(ch: string): boolean {
	return ch >= '1' && ch <= '4';
}

/** Where spawn `k` (0..3) sits in an empty level: the four corners. */
function cornerCell(k: number, w: number, h: number): number {
	return (k >= 2 ? h - 1 : 0) * w + (k % 2 ? w - 1 : 0);
}

export function blankLevel(id: string, name: string, [w, h]: readonly [number, number] = LEVEL_SIZES[1]!): LevelDef {
	const cells = new Array<string>(w * h).fill('.');
	SPAWN_CHARS.forEach((ch, k) => (cells[cornerCell(k, w, h)] = ch));
	return {
		id,
		name,
		w,
		h,
		rows: toRows(cells, w),
		items: new Array<string>(w * h).fill(''),
		walls: new Array<number>(w * h).fill(0),
		foes: FOE_PRESETS[0]!.foes.map((f) => ({ ...f })),
		options: { sandbag: false, armory: false, coins: 0 },
	};
}

function toRows(cells: readonly string[], w: number): string[] {
	const rows: string[] = [];
	for (let y = 0; y * w < cells.length; y++) rows.push(cells.slice(y * w, (y + 1) * w).join(''));
	return rows;
}

export function levelCells(level: LevelDef): string[] {
	return level.rows.join('').split('');
}

/**
 * Put terrain `ch` in a cell. A spawn is moved rather than copied, and never painted over: a
 * level always has its four.
 */
export function paintTile(level: LevelDef, cell: number, ch: string): void {
	const cells = levelCells(level);
	if (isSpawn(cells[cell]!) || !TILE_SET.has(ch)) return;
	if (isSpawn(ch)) {
		const from = cells.indexOf(ch);
		if (from >= 0) cells[from] = '.';
	}
	if (isSpawn(ch) || BARE.has(ch)) level.items[cell] = '';
	cells[cell] = ch;
	level.rows = toRows(cells, level.w);
}

/** Lay an item in a cell ('' takes it away). Steel, a teleporter and a start corner hold none. */
export function paintItem(level: LevelDef, cell: number, key: string): void {
	const ch = level.rows[Math.floor(cell / level.w)]![cell % level.w]!;
	if (!isSpawn(ch) && !BARE.has(ch)) level.items[cell] = key;
}

export type WallSide = 'top' | 'left' | 'bottom' | 'right';

/** Build or knock down the edge wall on one side of a cell. The arena's own border needs none. */
export function setWall(level: LevelDef, cell: number, side: WallSide, on: boolean): void {
	const x = cell % level.w;
	const y = Math.floor(cell / level.w);
	const north = side === 'top' || side === 'bottom';
	const at = side === 'bottom' ? cell + level.w : side === 'right' ? cell + 1 : cell;
	const inside =
		side === 'top' ? y > 0 : side === 'left' ? x > 0 : side === 'bottom' ? y < level.h - 1 : x < level.w - 1;
	if (!inside) return;
	const bit = north ? Wall.north : Wall.west;
	level.walls[at] = on ? level.walls[at]! | bit : level.walls[at]! & ~bit;
}

/** The same drawing on a canvas of another size: what no longer fits is cut off. */
export function resizeLevel(level: LevelDef, [w, h]: readonly [number, number]): void {
	const old = levelCells(level);
	const cells = new Array<string>(w * h).fill('.');
	const items = new Array<string>(w * h).fill('');
	const walls = new Array<number>(w * h).fill(0);
	for (let y = 0; y < Math.min(h, level.h); y++) {
		for (let x = 0; x < Math.min(w, level.w); x++) {
			const from = y * level.w + x;
			cells[y * w + x] = old[from]!;
			items[y * w + x] = level.items[from]!;
			walls[y * w + x] = level.walls[from]!;
		}
	}
	SPAWN_CHARS.forEach((ch, k) => {
		if (cells.includes(ch)) return;
		const corner = cornerCell(k, w, h);
		const cell = isSpawn(cells[corner]!) ? cells.findIndex((c) => !isSpawn(c)) : corner;
		cells[cell] = ch;
		items[cell] = '';
	});
	Object.assign(level, { w, h, rows: toRows(cells, w), items, walls });
}

/** Give every cell that holds nothing the loot a generated arena would put there. */
export function scatterLoot(level: LevelDef, seed: string): void {
	const rng = new Rng(`${seed}|loot`);
	const cells = levelCells(level);
	const water = cells.includes('~');
	cells.forEach((ch, cell) => {
		if (level.items[cell] === '' && ch !== '$') level.items[cell] = itemKey(loot(rng, ch, water));
	});
}

/**
 * The level as a match reads it. A teleporter without a twin is left out, and so is anything
 * this build cannot read — a level drawn elsewhere must never stop a match from starting.
 */
export function levelMap(level: LevelDef): MapDef {
	const cells = levelCells(level).map((ch) => (TILE_SET.has(ch) ? ch : '.'));
	const pads = cells.flatMap((ch, cell) => (ch === 'O' ? [cell] : []));
	if (pads.length % 2) cells[pads[pads.length - 1]!] = '.';
	const items = cells.map((ch, cell) => (isSpawn(ch) ? Item.none : itemOfKey(level.items[cell] ?? '')));
	return {
		id: `level:${level.id}`,
		name: level.name,
		rows: toRows(cells, level.w),
		stalls: cells.flatMap((ch, cell) => (ch === '$' ? [items[cell]!] : [])),
		w: level.w,
		h: level.h,
		walls: level.walls,
		items,
	};
}
