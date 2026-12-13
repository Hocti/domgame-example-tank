// Turns "which stage" or "who is in which seat" into the `MatchConfig` a match is built from.
import { randomSeed } from 'utils/rng';
import { t2 } from '../i18n';
import { levelOptions, type LevelDef } from './levels';
import { CPU_LEVEL_MAX } from './ai';
import { TUNE } from './constants';
import { STAGES, foeGrade, type Foe } from './maps';
import {
	SOLO_CONTROLLER,
	type Difficulty,
	type Kit,
	type MatchConfig,
	type PlayerSetup,
	type ScoreRules,
} from './types';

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

/** What a campaign stage starts with: what the stage before was cleared with. */
export type StageStart = { money: number; kit?: Kit };

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** The share of the usual damage, HP and armour an enemy has on this difficulty. Normal is the balance files as they are. */
export function enemyStrength(difficulty: Difficulty): number {
	return difficulty === 'easy' ? TUNE.EASY_POWER : difficulty === 'hard' ? TUNE.HARD_POWER : 1;
}

/**
 * The human on the solo seat, with what the stage before left them — or, with `asBoss` (F1 held
 * as the stage starts, or the stage held down on a touch screen), a boss of their own: `HERO_HP`
 * and `HERO_ARMOR`, no money, no kit, driven through `boss.ts`.
 */
function soloSeat(start: StageStart, asBoss = false): PlayerSetup {
	const seat = { controllerIndex: SOLO_CONTROLLER, cpu: 0, team: 0, color: 0 };
	if (asBoss) return { ...seat, hp: TUNE.HERO_HP, armor: TUNE.HERO_ARMOR, power: TUNE.BOSS_POWER, boss: true };
	return {
		...seat,
		...(start.money ? { money: start.money } : {}),
		...(start.kit ? { kit: start.kit } : {}),
	};
}

/**
 * One human on the solo seat against a line-up of enemies allied against them, `strength` times
 * as tough as their grade. Sandbags are only the enemies there from the start: one that never
 * stays down would hold every reinforcement back.
 */
function soloPlayers(
	foes: readonly Foe[],
	start: StageStart,
	strength: number,
	sandbag = false,
	asBoss = false
): PlayerSetup[] {
	return [
		soloSeat(start, asBoss),
		...(sandbag ? foes.filter((f) => !f.after) : foes).map((f, k) => {
			const grade = foeGrade(f.level);
			return {
				controllerIndex: -1,
				cpu: f.level,
				team: 1,
				color: 1 + (k % 3),
				hp: f.hp * strength,
				grade: Math.max(1, Math.min(3, f.level)),
				armor: grade.armor * strength,
				power: grade.power * strength,
				after: f.after,
				...(sandbag ? { sandbag } : {}),
			};
		}),
	];
}

/**
 * One human on the solo seat against `count` bosses, which have no armour: their plating is
 * `BOSS_FRONT_TAKEN`. Several at once have `BOSS_GROUP_HP` each; the giant robot `ROBOT_HP`.
 */
function bossPlayers(count: number, start: StageStart, strength: number, asBoss = false, robot = false): PlayerSetup[] {
	return [
		soloSeat(start, asBoss),
		...Array.from({ length: count }, (_, k): PlayerSetup => ({
			controllerIndex: -1,
			cpu: CPU_LEVEL_MAX,
			team: 1,
			color: 1 + (k % 3),
			hp: (robot ? TUNE.ROBOT_HP : count > 1 ? TUNE.BOSS_GROUP_HP : TUNE.BOSS_HP) * strength,
			armor: 0,
			power: TUNE.BOSS_POWER * strength,
			boss: true,
			...(robot ? { robot } : {}),
		})),
	];
}

/**
 * Stage `stage` of the campaign, the player starting with what the stage before was cleared with
 * — or, `asBoss`, as a boss against the stage's own enemies.
 */
export function campaignConfig(
	stage: number,
	start: StageStart = { money: 0 },
	difficulty: Difficulty = 'normal',
	asBoss = false
): MatchConfig {
	const def = STAGES[stage]!;
	const strength = enemyStrength(difficulty);
	return {
		mapId: def.mapId,
		players: def.bosses
			? bossPlayers(def.bosses, start, strength, asBoss, def.robot)
			: soloPlayers(def.foes, start, strength, false, asBoss),
		timeLimitSec: def.bosses ? TUNE.BOSS_TIME_LIMIT : TUNE.SOLO_TIME_LIMIT,
		seed: randomSeed(),
		stage,
		solo: true,
		difficulty,
	};
}

/** One human against a drawn level's own enemies, on the level's own rules (`LevelOptions`). */
export function levelConfig(level: LevelDef, difficulty: Difficulty = 'normal'): MatchConfig {
	const o = levelOptions(level);
	return {
		mapId: '',
		level,
		players: soloPlayers(level.foes, { money: o.coins }, enemyStrength(difficulty), o.sandbag),
		// Sandbags are for trying things out: nothing ends such a match, the clock included.
		timeLimitSec: o.sandbag ? 0 : TUNE.SOLO_TIME_LIMIT,
		seed: randomSeed(),
		solo: true,
		difficulty,
		...(o.armory ? { armory: true } : {}),
	};
}

/** How a versus match is decided, as its setup screens hold it: the last tank standing, or points. */
export type VersusRules = {
	mode: 'last' | 'score';
	/** Points that win a score match. */
	scoreTarget: number;
	/** Percent of the usual HP and armour in a score match. */
	scoreHp: number;
};

export const SCORE_TARGETS: readonly number[] = [5, 10, 15, 20];
export const SCORE_HPS: readonly number[] = [25, 50, 75, 100];

/** The score rules of a setup, or undefined when it is played to the last tank. A value no list offers falls back to the default. */
export function scoreRules(rules: VersusRules): ScoreRules | undefined {
	if (rules.mode !== 'score') return undefined;
	return {
		target: SCORE_TARGETS.includes(rules.scoreTarget) ? rules.scoreTarget : 10,
		hp: SCORE_HPS.includes(rules.scoreHp) ? rules.scoreHp : 50,
	};
}

/** A free-for-all: every occupied seat is its own team and keeps its seat's colour. With `score`, it is played for points. */
export function versusConfig(
	mapId: string,
	timeLimitSec: number,
	seats: readonly SeatChoice[],
	lives = 1,
	level?: LevelDef,
	score?: ScoreRules
): MatchConfig {
	const players: PlayerSetup[] = [];
	seats.forEach((seat, i) => {
		if (seat.kind === 'cpu') players.push({ controllerIndex: -1, cpu: seat.level, team: i, color: i });
		else if (seat.kind === 'pad')
			players.push({ controllerIndex: seat.controllerIndex, cpu: 0, team: i, color: i });
	});
	return { mapId, level, players, timeLimitSec, lives, seed: randomSeed(), ...(score ? { score } : {}) };
}

/** Why a versus setup cannot start, or '' when it can. Untranslated — pass it through `t()`. */
export function versusProblem(seats: readonly SeatChoice[]): string {
	const pads = seats.flatMap((seat) => (seat.kind === 'pad' ? [seat.controllerIndex] : []));
	if (new Set(pads).size !== pads.length) return t2('Two seats share one controller.');
	if (seats.filter((seat) => seat.kind !== 'off').length < 2) return t2('A match needs at least two tanks.');
	return '';
}
