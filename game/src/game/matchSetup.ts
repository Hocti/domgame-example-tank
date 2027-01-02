// Turns "which stage" or "who is in which seat" into the `MatchConfig` a match is built from.
import { randomSeed } from 'utils/rng';
import { t2 } from '../i18n';
import { levelOptions, levelRules, type LevelDef } from './levels';
import { CPU_LEVEL_MAX } from './ai';
import { TUNE } from './constants';
import { WEAPONS, WEAPON_KEYS, isSpecial, type WeaponKey } from './items';
import { foeGrade, type Foe } from './maps';
import { campaignStages } from './stages';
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

/** What one player starts a campaign stage with: what the stage before, and the shop after it, left them. */
export type StageStart = { money: number; kit?: Kit };

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** The share of the usual damage, HP and armour an enemy has on this difficulty. Normal is the balance files as they are. */
export function enemyStrength(difficulty: Difficulty): number {
	return difficulty === 'easy' ? TUNE.EASY_POWER : difficulty === 'hard' ? TUNE.HARD_POWER : 1;
}

/**
 * The humans of a stage, one per controller in `seats` (join order; `[SOLO_CONTROLLER]` for one
 * player every controller drives), each with what the stage before left them — or, with `asBoss`
 * (F1 held as the stage starts, or the stage held down on a touch screen), each a boss of their
 * own: `HERO_HP` and `HERO_ARMOR`, no kit, driven through `boss.ts`.
 */
function humanSeats(seats: readonly number[], starts: readonly StageStart[], asBoss: boolean): PlayerSetup[] {
	return seats.slice(0, MAX_TANKS).map((controllerIndex, k) => {
		const seat = { controllerIndex, cpu: 0, team: 0, color: k };
		if (asBoss) return { ...seat, hp: TUNE.HERO_HP, armor: TUNE.HERO_ARMOR, power: TUNE.BOSS_POWER, boss: true };
		const start = starts[k];
		return { ...seat, ...(start?.money ? { money: start.money } : {}), ...(start?.kit ? { kit: start.kit } : {}) };
	});
}

/** A weapon named in a level file, or −1 for none or one this build does not have. */
function weaponOf(key: string | undefined): number {
	return key ? WEAPON_KEYS.indexOf(key as WeaponKey) : -1;
}

/**
 * An enemy of a stage, `strength` times as tough as its grade: a boss has no armour (its plating
 * is `BOSS_FRONT_TAKEN`) and, with no HP of its own, the balance files' — several at once
 * `BOSS_GROUP_HP` each, the giant robot `ROBOT_HP`.
 */
function enemySeat(f: Foe, k: number, bosses: number, strength: number, sandbag: boolean): PlayerSetup {
	const color = 1 + (k % 3);
	const placement = {
		after: f.after,
		...(f.delaySec ? { delaySec: f.delaySec } : {}),
		...(f.target !== undefined ? { target: f.target } : {}),
		...(f.respawn && f.target !== true ? { respawn: true } : {}),
		...(f.cell !== undefined ? { spawnCell: f.cell } : {}),
		...(f.spawn !== undefined ? { spawn: f.spawn } : {}),
	};
	if (f.boss || f.robot) {
		const hp = f.hp > 0 ? f.hp : f.robot ? TUNE.ROBOT_HP : bosses > 1 ? TUNE.BOSS_GROUP_HP : TUNE.BOSS_HP;
		return {
			controllerIndex: -1,
			cpu: CPU_LEVEL_MAX,
			team: 1,
			color,
			hp: hp * strength,
			armor: 0,
			power: (f.power ?? TUNE.BOSS_POWER) * strength,
			boss: true,
			...(f.robot ? { robot: true } : {}),
			...placement,
		};
	}
	const grade = foeGrade(f.level);
	const weapon = weaponOf(f.weapon);
	const special = f.special ? weaponOf(f.special) : weapon >= 0 && isSpecial(weapon) ? weapon : -1;
	return {
		controllerIndex: -1,
		cpu: f.level,
		team: 1,
		color,
		hp: (f.hp > 0 ? f.hp : 20) * strength,
		grade: Math.max(1, Math.min(3, f.level)),
		armor: grade.armor * strength,
		power: (f.power ?? grade.power) * strength,
		...placement,
		...(sandbag ? { sandbag } : {}),
		...(f.sight === 'line' || f.sight === 'circle' ? { sight: f.sight } : {}),
		...(weapon >= 0 || special >= 0
			? { kit: { weapon, special, rounds: special >= 0 ? WEAPONS[special]!.ammo : 0, tire: -1 } }
			: {}),
	};
}

/**
 * The humans against a level's own enemies, allied against them. Sandbags are only the enemies
 * there from the start: one that never stays down would hold every reinforcement back.
 */
function levelPlayers(
	level: LevelDef,
	seats: readonly number[],
	starts: readonly StageStart[],
	strength: number,
	sandbag: boolean,
	asBoss: boolean
): PlayerSetup[] {
	const foes = sandbag ? level.foes.filter((f) => !f.after && !f.delaySec) : level.foes;
	const bosses = foes.filter((f) => f.boss || f.robot).length;
	return [...humanSeats(seats, starts, asBoss), ...foes.map((f, k) => enemySeat(f, k, bosses, strength, sandbag))];
}

/** Stagger ordinary escorts at quiet enemy markers. Boss and target kills still end their stages. */
export function extraWaves(level: LevelDef, difficulty: Difficulty): Foe[] {
	if (difficulty === 'easy') return [];
	const boss = level.foes.some((f) => f.boss || f.robot);
	const optional = boss || levelRules(level).win === 'targets';
	const count = Math.ceil(level.foes.length / 5) * (difficulty === 'hard' ? 2 : 1);
	return Array.from({ length: count }, (_, k) => ({
		level: 1,
		hp: 18,
		after: 0,
		delaySec: 5 + k * 3,
		sight: 'circle',
		...(optional ? { target: false } : {}),
	}));
}

/**
 * Stage `stage` of the campaign for the players on `seats`, each starting with what the stage
 * before left them — or, `asBoss`, as bosses against the stage's own enemies.
 */
export function campaignConfig(
	stage: number,
	seats: readonly number[] = [SOLO_CONTROLLER],
	starts: readonly StageStart[] = [],
	difficulty: Difficulty = 'normal',
	asBoss = false,
	options: { guidance: number; reinforcements: boolean } = { guidance: 2, reinforcements: true }
): MatchConfig {
	const level = campaignStages()[stage]!;
	const rules = levelRules(level);
	const strength = enemyStrength(difficulty);
	const players = levelPlayers(level, seats, starts, strength, false, asBoss);
	if (options.reinforcements) {
		for (const [k, foe] of extraWaves(level, difficulty).entries())
			players.push(enemySeat(foe, level.foes.length + k, 0, strength, false));
	}
	return {
		mapId: '',
		level,
		players,
		guidance: options.guidance,
		timeLimitSec: rules.timeLimitSec,
		seed: randomSeed(),
		stage,
		solo: true,
		difficulty,
		...(rules.win === 'targets' ? { targets: true } : {}),
	};
}

/** The players on `seats` against a drawn level's own enemies, on the level's own rules (`LevelOptions`, `LevelRules`). */
export function levelConfig(
	level: LevelDef,
	difficulty: Difficulty = 'normal',
	seats: readonly number[] = [SOLO_CONTROLLER]
): MatchConfig {
	const o = levelOptions(level);
	const sandbag = o.sandbag && !level.foes.some((f) => f.cell !== undefined);
	const rules = levelRules(level);
	return {
		mapId: '',
		level,
		players: levelPlayers(level, seats, [{ money: o.coins }], enemyStrength(difficulty), sandbag, false),
		// Sandbags are for trying things out: nothing ends such a match, the clock included.
		timeLimitSec: sandbag ? 0 : rules.timeLimitSec,
		seed: randomSeed(),
		solo: true,
		difficulty,
		...(o.armory ? { armory: true } : {}),
		...(rules.win === 'targets' && !sandbag ? { targets: true } : {}),
	};
}

/** One controller and up to three CPU seats, with the drawn enemies on their own hostile faction. */
export function levelVersusTestConfig(level: LevelDef): MatchConfig {
	const options = levelOptions(level);
	const config = versusConfig('', 180, versusSeats([SOLO_CONTROLLER], options.testCpus, 2), 1, level);
	const foes = level.foes.filter((foe) => foe.cell !== undefined);
	const bosses = foes.filter((foe) => foe.boss || foe.robot).length;
	config.teamVersus = options.versusTeams === 2;
	config.players.forEach((player, i) => {
		player.team = config.teamVersus ? i % 2 : i;
	});
	config.players.push(...foes.map((foe, i) => ({ ...enemySeat(foe, i, bosses, 1, false), team: MAX_TANKS })));
	if (options.testCpus === 0 && foes.every((foe) => foe.target === false || (foe.respawn && !foe.target))) {
		config.practice = true;
		config.timeLimitSec = 0;
	}
	if (options.armory) config.armory = true;
	config.players[0]!.money = options.coins;
	return config;
}

/** How a versus match is decided, as its setup screens hold it: the last tank standing, or points. */
export type VersusRules = {
	mode: 'last' | 'score';
	/** 2 assigns tanks to two teams; 0 or missing gives each tank its own team. */
	teams?: 0 | 2;
	/** Points that win a score match. */
	scoreTarget: number;
	/** Percent of the usual HP and armour in a score match. */
	scoreHp: number;
};

export function versusTeam(rules: VersusRules, corner: number, choice?: number): number {
	return rules.teams === 2 ? (choice === 0 || choice === 1 ? choice : corner % 2) : corner;
}

export function versusTeamProblem(rules: VersusRules, choices: readonly (number | undefined)[]): string {
	return rules.teams === 2 && new Set(choices.map((team, corner) => versusTeam(rules, corner, team))).size < 2
		? t2('Both teams need a tank.')
		: '';
}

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
