/// <reference types="node" />
// The balance lab: whole matches with no renderer, no clock and no DOM, as fast as the
// simulation steps. Loadouts are fitted through `PlayerSetup.kit`, the arena is obstacles only
// (`labMap`), and a state can be saved to a file and played on from again under other numbers.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TanksGame } from '../src/game/TanksGame';
import { Item, TIRE_KEYS, WEAPON_KEYS, WEAPONS, Weapon, isBomb, isSpecial, isTool } from '../src/game/items';
import { generateMap } from '../src/game/mapgen';
import type { MapDef, Recipe } from '../src/game/maps';
import { applyTuning, parseCsv, TUNING_FILES, type TuningFile, type TuningText } from '../src/game/tuning';
import { Phase, Tile, type Kit, type MatchConfig, type PlayerSetup, type TankState, type TanksState } from '../src/game/types';

const GAME_DIR = join(import.meta.dirname, '..');

/** `weapon.column=value`, `tire.column=value` or `OBJECTS_KEY=value`. */
export type Patch = { row: string; column: string; value: string };

export function parsePatch(text: string): Patch {
	const m = /^([^.=]+)(?:\.([^=]+))?=(.*)$/.exec(text.trim());
	if (!m) throw new Error(`--set "${text}": write weapon.column=value, tire.column=value or KEY=value`);
	return { row: m[1]!, column: m[2] ?? 'value', value: m[3]! };
}

let shipped: TuningText | undefined;

export function shippedTuning(): TuningText {
	shipped ??= Object.fromEntries(
		TUNING_FILES.map((f) => [f, readFileSync(join(GAME_DIR, 'assets', 'tuning', `${f}.csv`), 'utf8')])
	) as TuningText;
	return shipped;
}

/** Rewrite one cell of a CSV text, found by its first column and the header. */
function patchCsv(text: string, p: Patch): string | undefined {
	const lines = text.split(/\r?\n/);
	const head = parseCsv(text).find(() => true);
	if (!head) return undefined;
	const col = head.cells.map((c) => c.trim()).indexOf(p.column);
	if (col < 0) return undefined;
	const at = lines.findIndex((l) => !l.startsWith('#') && l.split(',')[0]!.trim() === p.row);
	if (at < 0) return undefined;
	const cells = lines[at]!.split(',');
	while (cells.length <= col) cells.push('');
	cells[col] = p.value;
	lines[at] = cells.join(',');
	return lines.join('\n');
}

/** Put the shipped numbers in play with `patches` on top. Every call starts again from the files. */
export function useTuning(patches: readonly Patch[] = []): void {
	const text = { ...shippedTuning() };
	for (const p of patches) {
		const file = (['weapons', 'tires', 'items', 'objects'] as TuningFile[]).find(
			(f) => patchCsv(text[f], p) !== undefined
		);
		if (!file) throw new Error(`--set ${p.row}.${p.column}: no such row and column in the tuning files`);
		text[file] = patchCsv(text[file], p)!;
	}
	applyTuning(text);
}

/** Obstacles and nothing else: tree, brick, rock and a little steel, no hazard, no shop, no item. */
export const LAB_RECIPE: Recipe = {
	id: 'lab',
	name: 'lab',
	w: 15,
	h: 11,
	blocks: 0.3,
	mix: [4, 3, 2],
	steel: 0.02,
	river: false,
	ponds: 0,
	mud: 0,
	ice: 0,
	lava: 0,
	zap: 0,
	belts: 0,
	turrets: 0,
	shops: 0,
	teleports: 0,
	rail: false,
};

export function labMap(seed: string, recipe: Recipe = LAB_RECIPE): MapDef {
	const map = generateMap(recipe, seed);
	const rows = map.rows.map((row) => row.replace(/[a-z]/g, '.'));
	return { ...map, rows, stalls: [], items: new Array<number>(map.w * map.h).fill(Item.none) };
}

/**
 * A loadout, `+`-separated keys: `shotgun`, `flame+hover`, `shotgun+rail`, `burst+mortar`. Each
 * key goes where it belongs — weapon in hand, special slot, bomb slot, melee tool or tyre. With no
 * weapon in hand the tank holds the cannon; with no tyre, wheels.
 */
export function parseLoadout(spec: string): Kit {
	const kit: Kit = { weapon: Weapon.cannon, special: -1, rounds: 0, tire: 0, bomb: -1, melee: [] };
	for (const key of spec.split('+').filter(Boolean)) {
		const w = WEAPON_KEYS.indexOf(key as never);
		const tire = TIRE_KEYS.indexOf(key as never);
		if (w >= 0 && isSpecial(w)) {
			kit.special = w;
			kit.rounds = WEAPONS[w]!.ammo;
		} else if (w >= 0 && isBomb(w)) kit.bomb = w;
		else if (w >= 0 && isTool(w)) kit.melee!.push(w);
		else if (w >= 0) kit.weapon = w;
		else if (tire >= 0) kit.tire = tire;
		else throw new Error(`loadout "${spec}": no weapon or tyre "${key}" (${[...WEAPON_KEYS, ...TIRE_KEYS].join(' ')})`);
	}
	return kit;
}

export function cpuSeat(team: number, loadout: string, level = 3): PlayerSetup {
	return { controllerIndex: -1, cpu: level, team, color: team, kit: parseLoadout(loadout) };
}

export function duelConfig(a: string, b: string, seed: string, level = 3): MatchConfig {
	return { mapId: 'lab', players: [cpuSeat(0, a, level), cpuSeat(1, b, level)], timeLimitSec: 0, seed };
}

export function newMatch(config: MatchConfig, map: MapDef = labMap(config.seed ?? 'lab')): TanksGame {
	return new TanksGame(config, map);
}

export type Outcome = {
	/** The winning team, or −1 for a draw (both gone, or `cap` reached). */
	winner: number;
	frames: number;
	/** HP + armour each seat has left. */
	left: number[];
};

/** Step until the match is decided or `cap` frames have gone by. */
export function play(game: TanksGame, cap = 60 * 120): Outcome {
	const none = game.fullConst.config.players.map(() => undefined);
	const s = (): TanksState => game.fullState;
	while (s().phase < Phase.ended && s().tick < cap) game.processFrame(none as never);
	const st = s();
	return {
		winner: st.phase >= Phase.ended ? st.winner : -1,
		frames: st.tick,
		left: st.tanks.map((t) => (t.alive ? Math.round(t.hp + t.armor) : 0)),
	};
}

export type Snapshot = { config: MatchConfig; map: MapDef; state: TanksState; patches: Patch[] };

export function saveSnapshot(file: string, game: TanksGame, patches: readonly Patch[]): void {
	const snap: Snapshot = {
		config: game.fullConst.config,
		map: game.fullConst.map,
		state: game.fullState,
		patches: [...patches],
	};
	writeFileSync(file, JSON.stringify(snap));
}

export function loadSnapshot(file: string): Snapshot {
	return JSON.parse(readFileSync(file, 'utf8')) as Snapshot;
}

/**
 * A saved state played on. Every draw is derived from the match seed and the frame, so the same
 * numbers replay the same match; `reseed` gives the rest of the match fresh draws from the same
 * position, for a spread of outcomes rather than one.
 */
export function resume(snap: Snapshot, reseed?: string): TanksGame {
	const config = reseed === undefined ? snap.config : { ...snap.config, seed: `${snap.config.seed}|${reseed}` };
	const game = new TanksGame(config, snap.map);
	game.restore(snap.state);
	return game;
}

export type Tally = { wins: number; losses: number; draws: number; frames: number; margin: number };

export function emptyTally(): Tally {
	return { wins: 0, losses: 0, draws: 0, frames: 0, margin: 0 };
}

export function addTally(into: Tally, t: Tally): Tally {
	into.wins += t.wins;
	into.losses += t.losses;
	into.draws += t.draws;
	into.frames += t.frames;
	into.margin += t.margin;
	return into;
}

/** Count `out` for `seat`: a win adds what it had left to `margin`, a loss takes off what the winner had. */
export function count(t: Tally, out: Outcome, seat: number, from = 0): void {
	t.frames += out.frames - from;
	if (out.winner < 0) t.draws++;
	else if (out.winner === seat) {
		t.wins++;
		t.margin += out.left[seat]!;
	} else {
		t.losses++;
		t.margin -= out.left[1 - seat]!;
	}
}

export type DuelJob = {
	a: string;
	b: string;
	seeds: string[];
	levels: number[];
	cap: number;
	patches: Patch[];
	/** Start the two tanks this many empty cells apart, facing each other, instead of in their corners. */
	gap?: number;
};

/**
 * Seats 0 and 1 face each other `gap` empty cells apart on the open row nearest the middle of the
 * map. False when the map has no run of floor long enough.
 */
export function faceOff(game: TanksGame, gap: number): boolean {
	const c = game.fullConst;
	const s = game.fullState;
	const run = gap + 2;
	let best = -1;
	let near = Infinity;
	for (let y = 0; y < c.h; y++) {
		for (let x = 0; x + run <= c.w; x++) {
			let open = true;
			for (let k = 0; k < run; k++) if (s.tile[y * c.w + x + k] !== Tile.floor) open = false;
			const d = Math.abs(y - c.h / 2) + Math.abs(x + run / 2 - c.w / 2);
			if (open && d < near) {
				near = d;
				best = y * c.w + x;
			}
		}
	}
	if (best < 0) return false;
	const [a, b] = s.tanks as [TankState, TankState];
	const y = Math.floor(best / c.w) + 0.5;
	a.x = (best % c.w) + 0.5;
	b.x = a.x + gap + 1;
	a.y = b.y = y;
	a.body = a.dir = 0;
	b.body = b.dir = 128;
	return true;
}

/** A's record against B: every seed at every level, from both corners. */
export function duelSeeds(job: DuelJob): Tally {
	useTuning(job.patches);
	const tally = emptyTally();
	for (const seed of job.seeds) {
		const map = labMap(seed);
		for (const level of job.levels) {
			for (const seat of [0, 1]) {
				const [p, q] = seat === 0 ? [job.a, job.b] : [job.b, job.a];
				const game = newMatch(duelConfig(p, q, seed, level), map);
				if (job.gap !== undefined && !faceOff(game, job.gap)) continue;
				count(tally, play(game, job.cap), seat);
			}
		}
	}
	return tally;
}
