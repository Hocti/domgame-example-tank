// The rules of a versus match where they are kept: the couch's in the settings, an online room's in
// the room's data (written by its host alone). The join screen and the rules panel read and write
// both through the same `RulesStore`, so neither knows which one it has.
import type { LevelDef } from '../game/levels';
import { RECIPES } from '../game/maps';
import { MAX_TANKS, SCORE_HPS, SCORE_TARGETS, type VersusRules } from '../game/matchSetup';
import { countdownRunning, roomMatch, hostLevel, isHostHere, lobby, readSetup, setHostLevel, writeSetup, type CpuSeat } from '../net/online';
import { myLevels } from '../store/levels';
import { settings } from '../store/settings';
import { CPU_NAMES } from './labels';

/** What both kinds of match share. */
export type MatchRules = VersusRules & {
	mapId: string;
	timeLimitSec: number;
	lives: number;
	cpus: number;
	cpuLevel: number;
	cpuSeats?: CpuSeat[];
};

export const TIME_LIMITS: readonly number[] = [0, 120, 180, 300];
export const LIVES: readonly number[] = [1, 2, 3];

export interface RulesStore {
	readonly online: boolean;
	rules(): MatchRules | null;
	/** The drawn level chosen instead of a generated arena. */
	level(): LevelDef | undefined;
	/** Whether this machine may change them: the couch always, a room only on its host. */
	mayEdit(): boolean;
	set(patch: Partial<MatchRules>): void;
	/** A drawn level, or none: a generated arena of `mapId`. */
	setMap(level: LevelDef | undefined, mapId?: string): void;
}

/** The couch's drawn level, chosen for as long as the game runs. */
let couchLevelId = '';

export const couchRules: RulesStore = {
	online: false,
	rules() {
		const v = settings.get().versus;
		return {
			mapId: RECIPES.some((r) => r.id === v.mapId) ? v.mapId : RECIPES[0]!.id,
			timeLimitSec: TIME_LIMITS.includes(v.timeLimitSec) ? v.timeLimitSec : 180,
			lives: LIVES.includes(v.lives) ? v.lives : 1,
			mode: v.mode === 'last' ? 'last' : 'score',
			scoreTarget: SCORE_TARGETS.includes(v.scoreTarget) ? v.scoreTarget : 10,
			scoreHp: SCORE_HPS.includes(v.scoreHp) ? v.scoreHp : 50,
			cpus: Math.max(0, Math.min(MAX_TANKS - 1, Math.round(v.cpus) || 0)),
			cpuLevel: CPU_NAMES[v.cpuLevel - 1] ? v.cpuLevel : 2,
			cpuSeats: v.cpuSeats,
			teams: v.teams === 2 ? 2 : 0,
		};
	},
	level: () => myLevels().find((l) => l.id === couchLevelId),
	mayEdit: () => true,
	set(patch) {
		settings.set({ versus: patch });
	},
	setMap(level, mapId) {
		couchLevelId = level?.id ?? '';
		if (mapId) settings.set({ versus: { mapId } });
	},
};

export const roomRules: RulesStore = {
	online: true,
	rules() {
		const room = lobby()?.room;
		return room ? readSetup(room) : null;
	},
	level: hostLevel,
	mayEdit: () => isHostHere() && !countdownRunning() && !roomMatch(lobby()?.room),
	set: writeSetup,
	setMap(level, mapId) {
		if (!this.mayEdit()) return;
		setHostLevel(level);
		writeSetup(level ? { levelName: level.name } : { levelName: '', mapId: mapId ?? RECIPES[0]!.id });
	},
};
