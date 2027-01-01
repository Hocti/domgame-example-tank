// The balance numbers, read from `assets/tuning/*.csv`. A game starts with them (`src/tuning.ts`
// fetches the files; the tests read them from disk) and F5 reads them again.
//
// All four files are checked before anything changes: a mistake leaves the numbers in play as
// they were and says which file, line and column to fix. Changing them mid-match is fine on one
// machine, but every machine in a networked match must play the same numbers — so the online room
// list is split by `tuningFingerprint()`.
import { TUNE, TUNE_KEYS, type TuneKey } from './constants';
import {
	CHARGED_SHOTS,
	ITEMS,
	ITEM_KEYS_BASIC,
	Item,
	TIRES,
	TIRE_KEYS,
	WEAPONS,
	WEAPON_KEYS,
	type ChargedShot,
	WEAPON_SLOTS,
	type ItemStats,
	type TireStats,
	type WeaponKind,
	type WeaponSlot,
	type WeaponStats,
} from './items';

export const TUNING_FILES = ['weapons', 'tires', 'items', 'objects'] as const;
export type TuningFile = (typeof TUNING_FILES)[number];
export type TuningText = Record<TuningFile, string>;

/** The kinds of weapon each slot knows how to fire. */
const SLOT_KINDS: Record<WeaponSlot, readonly WeaponKind[]> = {
	attack: ['shell', 'beam', 'flame', 'money'],
	special: ['shell', 'rail', 'aurora', 'flame'],
	melee: ['melee', 'drill'],
	bomb: ['bomb', 'c4', 'mortar', 'rocket'],
};

export class TuningError extends Error {}

let fingerprint = '';

/** Changes whenever any number in play does; two machines with the same one play the same game. */
export function tuningFingerprint(): string {
	return fingerprint;
}

/** Comma-separated values, as a spreadsheet saves them: quotes, a BOM, CRLF. A line starting with `#` is a note. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
	const rows: { line: number; cells: string[] }[] = [];
	const src = text.replace(/^﻿/, '');
	let cells: string[] = [];
	let cell = '';
	let quoted = false;
	let line = 1;
	let start = 1;
	const endRow = (): void => {
		cells.push(cell);
		const first = cells[0]!.trim();
		if (!first.startsWith('#') && cells.some((c) => c.trim() !== '')) rows.push({ line: start, cells });
		cells = [];
		cell = '';
		start = line;
	};
	for (let i = 0; i < src.length; i++) {
		const ch = src[i]!;
		if (quoted) {
			if (ch === '"' && src[i + 1] === '"') {
				cell += '"';
				i++;
			} else if (ch === '"') quoted = false;
			else {
				if (ch === '\n') line++;
				cell += ch;
			}
		} else if (ch === '"') quoted = true;
		else if (ch === ',') {
			cells.push(cell);
			cell = '';
		} else if (ch === '\n') {
			line++;
			endRow();
		} else if (ch !== '\r') cell += ch;
	}
	if (cell !== '' || cells.length) endRow();
	return rows;
}

/** One file as rows keyed by its header, each remembering where it came from. */
class Table {
	readonly rows: Map<string, string>[] = [];
	private readonly lines: number[] = [];

	constructor(
		readonly file: TuningFile,
		text: string,
		columns: readonly string[]
	) {
		const [head, ...body] = parseCsv(text);
		if (!head) throw this.error(1, 'the file is empty');
		const names = head.cells.map((c) => c.trim());
		const missing = columns.filter((c) => !names.includes(c));
		if (missing.length) throw this.error(head.line, `the header has no ${missing.join(', ')} column`);
		for (const row of body) {
			this.rows.push(new Map(names.map((n, k) => [n, (row.cells[k] ?? '').trim()])));
			this.lines.push(row.line);
		}
	}

	error(line: number, why: string): TuningError {
		return new TuningError(`${this.file}.csv line ${line}: ${why}`);
	}

	lineOf(row: number): number {
		return this.lines[row]!;
	}

	/** Field stalls use price. Campaign shops can price the same gear against a different income. */
	prices(row: number) {
		const price = this.num(row, 'price', 0);
		return { price, campaignPrice: this.str(row, 'campaign_price') ? this.num(row, 'campaign_price', 1) : price };
	}

	/** A number; a blank cell is 0. */
	num(row: number, column: string, min = -Infinity): number {
		const raw = this.rows[row]!.get(column) ?? '';
		const n = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(n)) throw this.error(this.lineOf(row), `${column} "${raw}" is not a number`);
		if (n < min) throw this.error(this.lineOf(row), `${column} must be at least ${min}, not ${n}`);
		return n;
	}

	str(row: number, column: string): string {
		return this.rows[row]!.get(column) ?? '';
	}

	/** The row for each of `keys` by its first column: every one there, once, and nothing else. */
	byKey<K extends string>(column: string, keys: readonly K[], extra?: (key: string) => boolean): Map<K, number> {
		const at = new Map<K, number>();
		this.rows.forEach((row, k) => {
			const key = row.get(column) ?? '';
			if (extra?.(key)) return;
			if (!keys.includes(key as K)) throw this.error(this.lineOf(k), `there is no ${column} "${key}"`);
			if (at.has(key as K)) throw this.error(this.lineOf(k), `"${key}" is listed twice`);
			at.set(key as K, k);
		});
		const absent = keys.filter((key) => !at.has(key));
		if (absent.length) throw this.error(1, `missing ${absent.join(', ')}`);
		return at;
	}
}

const CHARGE_ROW = /^cannon\+(\d+)$/;

function readWeapons(text: string): { stats: WeaponStats[]; charged: ChargedShot[] } {
	const tab = new Table('weapons', text, [
		'id',
		'slot',
		'ammo',
		'cost',
		'cooldown',
		'damage',
		'tree',
		'brick',
		'rock',
		'speed',
		'accel',
		'life',
		'shots',
		'spread',
		'pellets',
		'parallel',
		'jitter',
		'burst',
		'burst_gap',
		'bounce',
		'homing',
		'splash',
		'stun',
		'recoil',
		'charge',
		'pierce',
		'windup',
		'price',
	]);
	const at = tab.byKey('id', WEAPON_KEYS, (key) => CHARGE_ROW.test(key));
	const tile = (r: number): [number, number, number] => [tab.num(r, 'tree'), tab.num(r, 'brick'), tab.num(r, 'rock')];
	const stats = WEAPON_KEYS.map((key, w): WeaponStats => {
		const r = at.get(key)!;
		const slot = tab.str(r, 'slot') as WeaponSlot;
		if (!WEAPON_SLOTS.includes(slot))
			throw tab.error(tab.lineOf(r), `slot must be ${WEAPON_SLOTS.join(', ')}, not "${slot}"`);
		const special = slot === 'special';
		const ammo = tab.num(r, 'ammo', 0);
		const kind = WEAPONS[w]!.kind;
		if (!SLOT_KINDS[slot].includes(kind))
			throw tab.error(
				tab.lineOf(r),
				`a ${kind} cannot go in the ${slot} slot (it takes ${SLOT_KINDS[slot].join(', ')})`
			);
		if (w === 0 && slot !== 'attack') throw tab.error(tab.lineOf(r), 'the cannon every tank starts with is attack');
		if (special && ammo <= 0) throw tab.error(tab.lineOf(r), 'a special weapon needs ammo');
		return {
			slot,
			ammo: special ? ammo : 0,
			cost: tab.num(r, 'cost', 0),
			cooldown: tab.num(r, 'cooldown', 0),
			damage: tab.num(r, 'damage', 0),
			tileDmg: tile(r),
			speed: tab.num(r, 'speed', 0),
			accel: tab.num(r, 'accel', 0),
			life: tab.num(r, 'life', 0),
			shots: tab.num(r, 'shots', 1),
			spread: tab.num(r, 'spread', 0),
			pellets: tab.num(r, 'pellets', 1),
			parallel: tab.num(r, 'parallel', 0),
			jitter: tab.num(r, 'jitter', 0),
			burst: tab.num(r, 'burst', 1),
			burstGap: tab.num(r, 'burst_gap', 0),
			bounce: tab.num(r, 'bounce', 0),
			homing: tab.num(r, 'homing', 0),
			splash: tab.num(r, 'splash', 0),
			stun: tab.num(r, 'stun', 0),
			recoil: tab.num(r, 'recoil', 0),
			windup: tab.num(r, 'windup', 0),
			...tab.prices(r),
		};
	});
	const charged: ChargedShot[] = [];
	tab.rows.forEach((row, r) => {
		const m = CHARGE_ROW.exec(row.get('id') ?? '');
		if (!m) return;
		const level = Number(m[1]);
		if (level !== charged.length + 1)
			throw tab.error(tab.lineOf(r), `expected cannon+${charged.length + 1} here, in order`);
		charged.push({
			frames: tab.num(r, 'charge', 1),
			cost: tab.num(r, 'cost', 0),
			damage: tab.num(r, 'damage', 0),
			tileDmg: tile(r),
			speed: tab.num(r, 'speed', 0),
			pierce: tab.num(r, 'pierce', 0),
			stun: tab.num(r, 'stun', 0),
			recoil: tab.num(r, 'recoil', 0),
		});
	});
	if (charged.length !== 2 || charged[1]!.frames <= charged[0]!.frames)
		throw tab.error(1, 'expected cannon+1 and cannon+2 with increasing charge times');
	return { stats, charged };
}

function readTires(text: string): TireStats[] {
	const tab = new Table('tires', text, [
		'id',
		'speed',
		'turn',
		'accel',
		'grip',
		'water',
		'mud',
		'ram',
		'dash_cd',
		'price',
	]);
	const at = tab.byKey('id', TIRE_KEYS);
	return TIRE_KEYS.map((key) => {
		const r = at.get(key)!;
		const water = tab.num(r, 'water');
		if (water !== 0 && water !== 1) throw tab.error(tab.lineOf(r), `water must be 0 or 1, not ${water}`);
		for (const column of ['turn', 'grip']) {
			const n = tab.num(r, column, 0);
			if (!Number.isInteger(n)) throw tab.error(tab.lineOf(r), `${column} is whole headings, not ${n}`);
		}
		return {
			speed: tab.num(r, 'speed', 0),
			turn: tab.num(r, 'turn', 0),
			accel: tab.num(r, 'accel', 0),
			grip: tab.num(r, 'grip', 0),
			water: water === 1,
			mud: tab.num(r, 'mud', 0),
			ram: tab.num(r, 'ram', 0),
			dashCd: tab.num(r, 'dash_cd', 0),
			...tab.prices(r),
		};
	});
}

function readItems(text: string): ItemStats[] {
	const tab = new Table('items', text, ['id', 'price', 'money', 'amount', 'frames', 'max']);
	const keys = ITEM_KEYS_BASIC.filter((k) => k !== 'none');
	const at = tab.byKey('id', keys);
	const stats = keys.map((key) => {
		const r = at.get(key)!;
		return {
			...tab.prices(r),
			money: tab.num(r, 'money', 0),
			amount: tab.num(r, 'amount', 0),
			frames: tab.num(r, 'frames', 0),
			max: tab.num(r, 'max', 0),
		};
	});
	if (stats[Item.cannonUp - 1]!.max !== 3)
		throw tab.error(
			tab.lineOf(at.get('cannonUp')!),
			'cannonUp max must be 3'
		);
	return stats;
}

function readObjects(text: string): Record<TuneKey, number> {
	const tab = new Table('objects', text, ['key', 'value']);
	const at = tab.byKey('key', TUNE_KEYS);
	return Object.fromEntries(TUNE_KEYS.map((key) => [key, tab.num(at.get(key)!, 'value')])) as Record<TuneKey, number>;
}

/** FNV-1a over the files as they are, line endings aside. */
function hashOf(text: TuningText): string {
	let h = 0x811c9dc5;
	for (const file of TUNING_FILES) {
		const src = text[file].replace(/\r\n/g, '\n');
		for (let i = 0; i < src.length; i++) {
			h ^= src.charCodeAt(i);
			h = Math.imul(h, 0x01000193);
		}
	}
	return (h >>> 0).toString(36);
}

/** Check all four files, then put their numbers in play. Throws a `TuningError` and changes nothing if any is wrong. */
export function applyTuning(text: TuningText): void {
	const weapons = readWeapons(text.weapons);
	const tires = readTires(text.tires);
	const items = readItems(text.items);
	const objects = readObjects(text.objects);

	weapons.stats.forEach((stats, w) => Object.assign(WEAPONS[w]!, stats));
	CHARGED_SHOTS.splice(0, CHARGED_SHOTS.length, ...weapons.charged);
	tires.forEach((stats, k) => Object.assign(TIRES[k]!, stats));
	items.forEach((stats, k) => Object.assign(ITEMS[k + 1]!, stats));
	for (const def of ITEMS) {
		const gear = def.weapon !== undefined ? WEAPONS[def.weapon] : def.tire !== undefined ? TIRES[def.tire] : undefined;
		if (gear) {
			def.price = gear.price;
			def.campaignPrice = gear.campaignPrice;
		}
	}
	Object.assign(TUNE, objects);
	fingerprint = hashOf(text);
}
