// Turns "which stage" or "who is in which seat" into the `MatchConfig` a match is built from.
import { randomSeed } from 'utils/rng';
import { t2 } from '../i18n';
import { levelOptions, type LevelDef } from './levels';
import { TUNE } from './constants';
import { STAGES, foeGrade, type Foe } from './maps';
import { SOLO_CONTROLLER, type MatchConfig, type PlayerSetup } from './types';

/** What sits in a versus seat: nobody, a CPU of some level, or one of this machine's controllers. */
export type SeatChoice = { kind: 'off' } | { kind: 'cpu'; level: number } | { kind: 'pad'; controllerIndex: number };

/** The seats of a versus match: the players in the order they joined, then as many CPUs as there is room for. */
export function versusSeats(joined: readonly number[], cpus: number, cpuLevel: number): SeatChoice[] {
	const humans: SeatChoice[] = joined
		.slice(0, MAX_TANKS)
		.map((controllerIndex) => ({ kind: 'pad', controllerIndex }));
	const rest = Math.max(0, Math.min(cpus, MAX_TANKS - humans.length));
	return [...humans, ...Array.from({ length: rest }, (): SeatChoice => ({ kind: 'cpu', level: cpuLevel }))];
}

/** The four corners of an arena. */
export const MAX_TANKS = 4;

/**
 * One human on the solo seat against a line-up of enemies allied against them. Sandbags are only
 * the enemies there from the start: one that never stays down would hold every reinforcement back.
 */
function soloPlayers(foes: readonly Foe[], sandbag = false, money = 0): PlayerSetup[] {
	return [
		{ controllerIndex: SOLO_CONTROLLER, cpu: 0, team: 0, color: 0, ...(money ? { money } : {}) },
		...(sandbag ? foes.filter((f) => !f.after) : foes).map((f, k) => ({
			controllerIndex: -1,
			cpu: f.level,
			team: 1,
			color: 1 + (k % 3),
			hp: f.hp,
			grade: Math.max(1, Math.min(3, f.level)),
			...foeGrade(f.level),
			after: f.after,
			...(sandbag ? { sandbag } : {}),
		})),
	];
}

/** Stage `stage` of the campaign, the player starting with the `money` carried over from the stage before. */
export function campaignConfig(stage: number, money = 0): MatchConfig {
	const def = STAGES[stage]!;
	return {
		mapId: def.mapId,
		players: soloPlayers(def.foes, false, money),
		timeLimitSec: TUNE.SOLO_TIME_LIMIT,
		seed: randomSeed(),
		stage,
		solo: true,
	};
}

/** One human against a drawn level's own enemies, on the level's own rules (`LevelOptions`). */
export function levelConfig(level: LevelDef): MatchConfig {
	const o = levelOptions(level);
	return {
		mapId: '',
		level,
		players: soloPlayers(level.foes, o.sandbag, o.coins),
		// Sandbags are for trying things out: nothing ends such a match, the clock included.
		timeLimitSec: o.sandbag ? 0 : TUNE.SOLO_TIME_LIMIT,
		seed: randomSeed(),
		solo: true,
		...(o.armory ? { armory: true } : {}),
	};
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
