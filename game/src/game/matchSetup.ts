// Turns "which stage" or "who is in which seat" into the `MatchConfig` a match is built from.
import { randomSeed } from 'utils/rng';
import { t2 } from '../i18n';
import type { SeatChoice } from '../store/settings';
import type { LevelDef } from './levels';
import { STAGES, type Foe } from './maps';
import { ANY_CONTROLLER, type MatchConfig, type PlayerSetup } from './types';

/** One human, who answers to every controller on the machine, against a line-up of enemies allied against them. */
function soloPlayers(foes: readonly Foe[]): PlayerSetup[] {
	return [
		{ controllerIndex: ANY_CONTROLLER, cpu: 0, team: 0, color: 0 },
		...foes.map((f, k) => ({
			controllerIndex: -1,
			cpu: f.level,
			team: 1,
			color: 1 + (k % 3),
			hp: f.hp,
			after: f.after,
		})),
	];
}

export function campaignConfig(stage: number): MatchConfig {
	const def = STAGES[stage]!;
	return {
		mapId: def.mapId,
		players: soloPlayers(def.foes),
		timeLimitSec: def.timeLimitSec,
		seed: randomSeed(),
		stage,
		solo: true,
	};
}

/** One human against a drawn level's own enemies. */
export function levelConfig(level: LevelDef): MatchConfig {
	return { mapId: '', level, players: soloPlayers(level.foes), timeLimitSec: 0, seed: randomSeed(), solo: true };
}

/** A free-for-all: every occupied seat is its own team and keeps its seat's colour. */
export function versusConfig(
	mapId: string,
	timeLimitSec: number,
	seats: readonly SeatChoice[],
	lives = 1,
	level?: LevelDef
): MatchConfig {
	const players: PlayerSetup[] = [];
	seats.forEach((seat, i) => {
		if (seat.kind === 'cpu') players.push({ controllerIndex: -1, cpu: seat.level, team: i, color: i });
		else if (seat.kind === 'pad')
			players.push({ controllerIndex: seat.controllerIndex, cpu: 0, team: i, color: i });
	});
	return { mapId, level, players, timeLimitSec, lives, seed: randomSeed() };
}

/** Why a versus setup cannot start, or '' when it can. Untranslated — pass it through `t()`. */
export function versusProblem(seats: readonly SeatChoice[]): string {
	const pads = seats.flatMap((seat) => (seat.kind === 'pad' ? [seat.controllerIndex] : []));
	if (new Set(pads).size !== pads.length) return t2('Two seats share one controller.');
	if (seats.filter((seat) => seat.kind !== 'off').length < 2) return t2('A match needs at least two tanks.');
	return '';
}
