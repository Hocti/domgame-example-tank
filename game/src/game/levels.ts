// A drawn level: what the editor saves and a match plays instead of a generated arena. It is
// plain data, so it can sit in `MatchConfig` and travel with it. A campaign stage is one too — a
// file in `assets/stages/`, made once and then edited by hand or in the editor (Export JSON).
import { Rng } from 'utils/rng';
import { TUNE } from './constants';
import { Item, itemKey, itemOfKey } from './items';
import { loot } from './mapgen';
import { type Foe, type MapDef, type FixedTurret } from './maps';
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
	/** Placement order of the teleporters. Older levels use reading order. */
	teleporterOrder?: number[];
	fixedTurrets?: Record<number, FixedTurret>;
	/** Editor settings for campaign test play and versus CPU seats. */
	options?: Partial<LevelOptions>;
	/** How it is won and timed, and what the shop before it sells. Absent: the defaults (`levelRules`). */
	rules?: Partial<LevelRules>;
	/** For people reading the file: what it is, who made it, what it teaches. The game reads only `note`. */
	meta?: LevelMeta;
};

/** How a level is won and timed, and — a campaign stage — what the shop before it sells. */
export type LevelRules = {
	/** 'all': every enemy that does not `respawn` must fall. 'targets': every enemy marked `target`. */
	win: 'all' | 'targets';
	/** Seconds; 0 = no limit. */
	timeLimitSec: number;
	/** The items the shop after this stage is cleared sells, by `itemKey`. */
	shop: string[];
};

export type LevelMeta = {
	/** The file's shape: bump it when a field changes meaning. */
	format: number;
	game: string;
	/** One line a player reads at stage select: what this stage is about. */
	note?: string;
	author?: string;
	/** When it was exported, ISO. */
	exported?: string;
	/** The game build that exported it. */
	version?: string;
};

export const LEVEL_FORMAT = 1;

export function levelRules(level: LevelDef, solo = true): LevelRules {
	const r = level.rules ?? {};
	const time = typeof r.timeLimitSec === 'number' && r.timeLimitSec >= 0 ? Math.floor(r.timeLimitSec) : undefined;
	return {
		win: r.win === 'targets' && level.foes.some((f) => f.target) ? 'targets' : 'all',
		timeLimitSec: time ?? (solo ? TUNE.SOLO_TIME_LIMIT : 0),
		shop: Array.isArray(r.shop) ? r.shop.filter((k): k is string => typeof k === 'string') : [],
	};
}

/** The settings in the editor menu, plus legacy solo sandbags. */
export type LevelOptions = {
	/** Legacy solo test mode for levels saved before per-cell enemy settings. */
	sandbag: boolean;
	/** CPU seats stand still in versus, with the usual match rules. */
	versusSandbag: boolean;
	versusTeams: 0 | 2;
	testCpus: number;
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
		versusSandbag: o.versusSandbag === true,
		versusTeams: o.versusTeams === 2 ? 2 : 0,
		testCpus: [0, 1, 2, 3].includes(o.testCpus ?? -1) ? o.testCpus! : 3,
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
	'E',
	'+',
	'X',
] as const;
export const SPAWN_CHARS = ['1', '2', '3', '4'] as const;

const TILE_SET = new Set<string>([...LEVEL_TILES, ...SPAWN_CHARS]);
/** Terrain nothing can lie on or hide in. */
const BARE = new Set(['#', 'O', 'E', '+', 'X']);

export function isPlayerStart(ch: string): boolean {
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
		foes: [],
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
	const old = cells[cell];
	if (old === undefined || isPlayerStart(old) || old === ch || !TILE_SET.has(ch)) return;
	if (old === '@' && level.fixedTurrets) delete level.fixedTurrets[cell];
	if (old === 'E' || ch === 'E') {
		const erased = old === 'E' ? enemyAt(level, cell) : undefined;
		const start = cells.slice(0, cell).filter((tile) => tile === 'E').length;
		level.foes = level.foes.flatMap((f) => {
			if (f === erased) return [];
			if (f.cell !== undefined || f.spawn === undefined || f.spawn < start) return [f];
			return [{ ...f, spawn: f.spawn + (ch === 'E' ? 1 : -1) }];
		});
	}
	if (old === 'O' || ch === 'O') {
		level.teleporterOrder = orderedTeleporters(level, cells).filter((at) => at !== cell);
		if (ch === 'O') level.teleporterOrder.push(cell);
	}
	if (isPlayerStart(ch)) {
		const from = cells.indexOf(ch);
		if (from >= 0) cells[from] = '.';
	}
	if (isPlayerStart(ch) || BARE.has(ch)) level.items[cell] = '';
	cells[cell] = ch;
	level.rows = toRows(cells, level.w);
}

export function paintFixedTurret(level: LevelDef, cell: number, turret: FixedTurret): void {
	paintTile(level, cell, '@');
	if (level.rows[Math.floor(cell / level.w)]?.[cell % level.w] === '@')
		(level.fixedTurrets ??= {})[cell] = turret;
}

/** Only valid settings on actual turrets enter the simulation. */
function fixedTurrets(level: LevelDef, cells: readonly string[]): Record<number, FixedTurret> {
	const result: Record<number, FixedTurret> = {};
	cells.forEach((ch, cell) => {
		const turret = level.fixedTurrets?.[cell];
		if (ch === '@' && turret && Number.isInteger(turret.dir) && turret.dir >= 0 && turret.dir < 256 &&
			Number.isInteger(turret.intervalSec) && turret.intervalSec >= 1 && turret.intervalSec <= 120) result[cell] = turret;
	});
	return result;
}

/** Lay an item in a cell ('' takes it away). Steel, a teleporter and a start corner hold none. */
export function paintItem(level: LevelDef, cell: number, key: string): void {
	const ch = level.rows[Math.floor(cell / level.w)]![cell % level.w]!;
	if (!isPlayerStart(ch) && !BARE.has(ch)) level.items[cell] = key;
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

export function eraseWalls(level: LevelDef, cell: number): void {
	for (const side of ['top', 'left', 'bottom', 'right'] as const) setWall(level, cell, side, false);
}

/** The layout and the editor share the same route, including for older level files. */
export function orderedTeleporters(level: LevelDef, cells = levelCells(level)): number[] {
	const order = (Array.isArray(level.teleporterOrder) ? level.teleporterOrder : []).filter((at) => cells[at] === 'O');
	cells.forEach((ch, at) => {
		if (ch === 'O') order.push(at);
	});
	return [...new Set(order)];
}

/** Find a placed enemy, including starters assigned to markers by older level files. */
export function enemyAt(level: LevelDef, cell: number): Foe | undefined {
	const placed = level.foes.find((f) => f.cell === cell);
	if (placed) return placed;
	const starts = levelCells(level).flatMap((ch, at) => ch === 'E' ? [at] : []);
	const start = starts.indexOf(cell);
	if (start < 0) return undefined;
	const explicit = level.foes.find((f) => f.cell === undefined && f.spawn === start);
	if (explicit) return explicit;
	const named = new Set(level.foes.map((f) => f.cell ?? starts[f.spawn ?? -1]));
	const free = starts.filter((at) => !named.has(at));
	let next = 0;
	let boss = 0;
	return level.foes.find((f) => {
		const bossCell = f.boss || f.robot ? starts[boss++] : undefined;
		if (f.cell !== undefined || f.spawn !== undefined || f.after || f.delaySec) return false;
		if (f.boss || f.robot) return bossCell === cell;
		const available = free.length ? free : starts;
		return available[next++ % available.length] === cell;
	});
}

export function paintEnemy(level: LevelDef, cell: number, foe: Foe): void {
	const old = enemyAt(level, cell);
	paintTile(level, cell, 'E');
	if (level.rows[Math.floor(cell / level.w)]?.[cell % level.w] !== 'E') return;
	const placed = { ...foe, cell };
	delete placed.spawn;
	if (old) level.foes[level.foes.indexOf(old)] = placed;
	else level.foes.push(placed);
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
		const cell = isPlayerStart(cells[corner]!) ? cells.findIndex((c) => !isPlayerStart(c)) : corner;
		cells[cell] = ch;
		items[cell] = '';
	});
	const moved = (cell: number): number | undefined => {
		const x = cell % level.w;
		const y = Math.floor(cell / level.w);
		return x < w && y < h ? y * w + x : undefined;
	};
	const oldStarts = old.flatMap((ch, cell) => ch === 'E' ? [cell] : []);
	const starts = cells.flatMap((ch, cell) => ch === 'E' ? [cell] : []);
	level.foes = level.foes.flatMap((f) => {
		const from = f.cell ?? oldStarts[f.spawn ?? -1];
		if (from === undefined) return [f];
		const cell = moved(from);
		if (f.cell === undefined) {
			const spawn = cell === undefined ? -1 : starts.indexOf(cell);
			return spawn < 0 ? [{ ...f, spawn: undefined }] : [{ ...f, spawn }];
		}
		return cell !== undefined && cells[cell] === 'E' ? [{ ...f, cell }] : [];
	});
	if (level.teleporterOrder) {
		level.teleporterOrder = level.teleporterOrder.flatMap((old) => {
			const cell = moved(old);
			return cell !== undefined && cells[cell] === 'O' ? [cell] : [];
		});
	}
	if (level.fixedTurrets) {
		const turrets: Record<number, FixedTurret> = {};
		for (const [at, turret] of Object.entries(fixedTurrets(level, old))) {
			const cell = moved(Number(at));
			if (cell !== undefined && cells[cell] === '@') turrets[cell] = turret;
		}
		level.fixedTurrets = turrets;
	}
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
 * Track that is not part of a whole line — one unbroken run of `+` from a station `X` to another,
 * turning as it likes — becomes floor, so a half-drawn line never stops a match.
 */
function keepWholeLines(cells: string[], w: number): void {
	const kept = new Set<number>();
	const used = new Set<number>();
	const track = (cell: number) => cells[cell] === '+' || cells[cell] === 'X';
	for (let start = 0; start < cells.length; start++) {
		if (cells[start] !== 'X' || used.has(start)) continue;
		const line = [start];
		used.add(start);
		for (;;) {
			const at = line[line.length - 1]!;
			const x = at % w;
			const next = [x < w - 1 ? at + 1 : -1, x > 0 ? at - 1 : -1, at + w, at - w].find(
				(cell) => cell >= 0 && cell < cells.length && track(cell) && !used.has(cell)
			);
			if (next === undefined) break;
			line.push(next);
			used.add(next);
			if (cells[next] === 'X') break;
		}
		if (line.length >= 2 && cells[line[line.length - 1]!] === 'X') for (const cell of line) kept.add(cell);
	}
	cells.forEach((ch, cell) => {
		if ((ch === '+' || ch === 'X') && !kept.has(cell)) cells[cell] = '.';
	});
}

/**
 * The level as a match reads it. A lone teleporter is left out, and so is anything
 * this build cannot read — a level drawn elsewhere must never stop a match from starting.
 */
export function levelMap(level: LevelDef): MapDef {
	const cells = levelCells(level).map((ch) => (TILE_SET.has(ch) ? ch : '.'));
	const pads = orderedTeleporters(level, cells);
	if (pads.length === 1) cells[pads[0]!] = '.';
	keepWholeLines(cells, level.w);
	const items = cells.map((ch, cell) => (isPlayerStart(ch) ? Item.none : itemOfKey(level.items[cell] ?? '')));
	return {
		id: `level:${level.id}`,
		name: level.name,
		rows: toRows(cells, level.w),
		stalls: cells.flatMap((ch, cell) => (ch === '$' ? [items[cell]!] : [])),
		w: level.w,
		h: level.h,
		walls: level.walls,
		teleporterCycle: pads.length > 1 ? pads : [],
		fixedTurrets: fixedTurrets(level, cells),
		items,
	};
}

/**
 * A level read from a file — a campaign stage, or one a player imports — checked for the shape
 * every other function here relies on. Throws, naming `where`, on anything else; what a cell holds
 * is `levelMap`'s business.
 */
export function parseLevel(v: unknown, where: string): LevelDef {
	const fail = (what: string): never => {
		throw new Error(`${where}: ${what}`);
	};
	if (typeof v !== 'object' || v === null || Array.isArray(v)) fail('not a level');
	const o = v as Record<string, unknown>;
	const whole = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
	if (typeof o.id !== 'string' || typeof o.name !== 'string') fail('"id" and "name" must be text');
	if (!whole(o.w) || !whole(o.h) || o.w < 3 || o.h < 3 || o.w * o.h > 4096) fail('"w" and "h" must be sizes');
	const w = o.w as number;
	const h = o.h as number;
	const rows = o.rows;
	if (!Array.isArray(rows) || rows.length !== h || rows.some((r) => typeof r !== 'string' || r.length !== w))
		fail(`"rows" must be ${h} lines of ${w} characters`);
	const items = o.items;
	if (!Array.isArray(items) || items.length !== w * h || items.some((k) => typeof k !== 'string'))
		fail(`"items" must be ${w * h} item keys ('' for none)`);
	const walls = o.walls;
	if (!Array.isArray(walls) || walls.length !== w * h || !walls.every(whole))
		fail(`"walls" must be ${w * h} numbers`);
	if (!Array.isArray(o.foes)) fail('"foes" must be a list');
	(o.foes as unknown[]).forEach((f, k) => {
		const foe = f as Record<string, unknown>;
		if (typeof f !== 'object' || f === null || !whole(foe.level) || typeof foe.hp !== 'number' || !whole(foe.after))
			fail(`foe ${k + 1} needs "level", "hp" and "after"`);
		if (foe.cell !== undefined &&
			(!whole(foe.cell) || foe.cell < 0 || foe.cell >= w * h ||
				(rows as string[])[Math.floor(foe.cell / w)]![foe.cell % w] !== 'E'))
			fail(`foe ${k + 1} needs a valid enemy cell`);
		if (foe.power !== undefined && (typeof foe.power !== 'number' || !Number.isFinite(foe.power) || foe.power < 0))
			fail(`foe ${k + 1} needs a non-negative attack multiplier`);
		if (foe.delaySec !== undefined && (!whole(foe.delaySec) || foe.delaySec < 0))
			fail(`foe ${k + 1} needs a non-negative appearance delay`);
	});
	const placed = (o.foes as Foe[]).flatMap((f) => f.cell === undefined ? [] : [f.cell]);
	if (new Set(placed).size !== placed.length) fail('two enemies share a cell');
	if (o.teleporterOrder !== undefined && (!Array.isArray(o.teleporterOrder) || !o.teleporterOrder.every(whole)))
		fail('"teleporterOrder" must be a list of cell numbers');
	if (o.fixedTurrets !== undefined) {
		const turrets = o.fixedTurrets;
		if (!turrets || typeof turrets !== 'object' || Array.isArray(turrets) ||
			Object.keys(turrets).length !== Object.keys(fixedTurrets(v as LevelDef, (rows as string[]).join('').split(''))).length)
			fail('"fixedTurrets" must contain valid settings on turret cells');
	}
	for (const ch of SPAWN_CHARS) if (!(rows as string[]).some((r) => r.includes(ch))) fail(`no start "${ch}"`);
	return v as LevelDef;
}

/**
 * A level as a file: the shape `parseLevel` reads, laid out a map row to a line — `rows`, and
 * `items` and `walls` cell by cell under them — so it can be edited by hand. `meta` says what it
 * is and which build wrote it.
 */
export function levelJson(level: LevelDef, version: string, exported: string): string {
	const meta: LevelMeta = { ...level.meta, format: LEVEL_FORMAT, game: 'tanks', exported, version };
	const file: LevelDef = { ...level, meta };
	const grid = (cells: readonly unknown[]): string =>
		`[\n${Array.from(
			{ length: level.h },
			(_, y) =>
				`\t\t${cells
					.slice(y * level.w, (y + 1) * level.w)
					.map((v) => JSON.stringify(v))
					.join(', ')}`
		).join(',\n')}\n\t]`;
	const list = (values: readonly unknown[]): string =>
		`[\n${values.map((v) => `\t\t${JSON.stringify(v)}`).join(',\n')}\n\t]`;
	const lines = Object.entries(file).map(([key, value]) => {
		if (key === 'items' || key === 'walls') return `\t"${key}": ${grid(value as unknown[])}`;
		if (key === 'rows' || key === 'foes')
			return `\t"${key}": ${(value as unknown[]).length ? list(value as unknown[]) : '[]'}`;
		return `\t"${key}": ${JSON.stringify(value)}`;
	});
	return `{\n${lines.join(',\n')}\n}\n`;
}
