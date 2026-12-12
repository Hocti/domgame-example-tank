import { TanksGame } from '../src/game/TanksGame';
import { READY_FRAMES } from '../src/game/constants';
import type { MapDef } from '../src/game/maps';
import { IDLE_INPUT, type MatchConfig, type PlayerSetup, type TankInput } from '../src/game/types';

export function testMap(rows: string[], stalls: number[] = []): MapDef {
	return { id: 'test', name: 'test', rows, stalls, w: rows[0]!.length, h: rows.length };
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
	stalls: number[] = []
): TanksGame {
	const game = new TanksGame(
		{ mapId: 'test', players, timeLimitSec: 0, seed: 'test', ...extra },
		testMap(rows, stalls)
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
