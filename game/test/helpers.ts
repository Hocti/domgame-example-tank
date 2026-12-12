import { TanksGame } from '../src/game/TanksGame';
import { TUNE } from '../src/game/constants';
import { WEAPONS } from '../src/game/items';
import type { MapDef } from '../src/game/maps';
import { hurtTank } from '../src/game/rules';
import { IDLE_INPUT, type MatchConfig, type PlayerSetup, type TankInput, type TankState } from '../src/game/types';

export const RIGHT = 0;
export const DOWN = 64;
export const LEFT = 128;
export const UP = 192;
/** The stick pushed one way: every tyre goes where it points. */
export const EAST = { mx: 4 } as const;
export const WEST = { mx: -4 } as const;
export const NORTH = { my: -4 } as const;
export const SOUTH = { my: 4 } as const;
/** What a fresh tank can take before special supply: armour and HP together. */
export const FULL = TUNE.BASE_HP + TUNE.BASE_ARMOR;

export function testMap(rows: string[], stalls: number[] = [], walls?: number[]): MapDef {
	return { id: 'test', name: 'test', rows, stalls, w: rows[0]!.length, h: rows.length, walls };
}

export function human(team: number): PlayerSetup {
	return { controllerIndex: team, cpu: 0, team, color: team };
}

export function cpu(team: number, level = 2): PlayerSetup {
	return { controllerIndex: -1, cpu: level, team, color: team };
}

/** A match on `rows`, already past the countdown. */
export function startGame(
	rows: string[],
	players: PlayerSetup[],
	extra: Partial<MatchConfig> = {},
	stalls: number[] = [],
	walls?: number[]
): TanksGame {
	const game = new TanksGame(
		{ mapId: 'test', players, timeLimitSec: 0, seed: 'test', ...extra },
		testMap(rows, stalls, walls)
	);
	run(game, TUNE.READY_FRAMES);
	return game;
}

export function run(game: TanksGame, frames: number, input: Partial<TankInput> = {}, seat = 0): void {
	for (let f = 0; f < frames; f++) {
		const inputs = game.fullConst.config.players.map((_, i) =>
			i === seat ? { ...IDLE_INPUT, ...input } : IDLE_INPUT
		);
		game.processFrame(inputs);
	}
}

/** Put a tank somewhere, hull and turret both facing `dir`. */
export function place(t: TankState, x: number, y: number, dir = RIGHT): void {
	t.x = x;
	t.y = y;
	t.body = dir;
	t.dir = dir;
}

/** Give a tank a weapon and hold it. */
export function arm(t: TankState, weapon: number): void {
	t.weapons |= 1 << weapon;
	t.weapon = weapon;
}

/** Put a special weapon in a tank's slot, fully loaded. */
export function load(t: TankState, weapon: number): void {
	t.special = weapon;
	t.rounds = WEAPONS[weapon]!.ammo;
}

/** Armour and HP together. */
export function health(t: TankState): number {
	return t.hp + t.armor;
}

/** A hit big enough to destroy tank `j` outright, dealt by tank `by`. */
export function destroy(game: TanksGame, j: number, by = -1): void {
	const t = game.fullState.tanks[j]!;
	hurtTank(game.fullState, game.fullConst, j, t.armor + t.hp + t.sp + 1, by);
}

/** Give a tank a tyre and put it on. */
export function fit(t: TankState, tire: number): void {
	t.tires |= 1 << tire;
	t.tire = tire;
}
