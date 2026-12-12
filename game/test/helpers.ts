import { TanksGame } from '../src/game/TanksGame';
import { READY_FRAMES } from '../src/game/constants';
import type { MapDef } from '../src/game/maps';
import { IDLE_INPUT, type MatchConfig, type PlayerSetup, type TankInput, type TankState } from '../src/game/types';

export const RIGHT = 0;
export const DOWN = 64;
export const LEFT = 128;
export const UP = 192;
/** Tank steering (treads, racing, spiked): full throttle forward. */
export const FORWARD = { my: -4 } as const;
/** The wheels every tank starts on go where the stick points. */
export const EAST = { mx: 4 } as const;
export const WEST = { mx: -4 } as const;
export const NORTH = { my: -4 } as const;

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
	run(game, READY_FRAMES);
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

/** Give a tank a tyre and put it on. */
export function fit(t: TankState, tire: number): void {
	t.tires |= 1 << tire;
	t.tire = tire;
}
