// The match as `@hocti/netplay` sees it: how a frame is long, how one seat's input fits on the
// wire, how the host's config is checked on arrival, and a simulation whose snapshots stay put.
import type { FixedInputCodec, ValueCodec } from '@domgame-netkit/framesync';
import type { MatchGame, MatchSession } from '@domgame-netkit/netplay';
import { hashState } from 'utils/state';
import { FPS } from './constants';
import { TIRE_COUNT, WEAPON_COUNT } from './items';
import { DIRS } from './tables';
import { TanksGame } from './TanksGame';
import { DEV_BITS, IDLE_INPUT, type MatchConfig, type TankInput, type TanksState } from './types';

/** The stick's range each way, as `inputAdapter.ts` quantises it. */
const AXIS_MAX = 4;
const AXIS_SPAN = AXIS_MAX * 2;

const AIMING = 1;
const FIRE = 2;
const SPECIAL = 4;
const SWAP = 8;
const DASH = 16;
const GEAR = 32;
const AUTO = 64;
const KEEP = 128;
/** In the tyre pick's byte, above the pick (at most `TIRE_COUNT` + 1). */
const SWAP_BACK = 64;
const GEAR_BACK = 128;
const PICK_BITS = 63;
/** In the weapon pick's byte, above the pick (at most `WEAPON_COUNT` + 1). */
const BOMB = 128;

/**
 * `[stick][aim][flags][weapon pick + 1, the bomb button][tyre pick + 1, the two step-back buttons][dev + 1]`
 * — a pick of −1 travels as 0.
 */
export const tankInputCodec: FixedInputCodec<TankInput> = {
	bytes: 6,
	encode(input, output, offset) {
		output[offset] = (input.mx + AXIS_MAX) | ((input.my + AXIS_MAX) << 4);
		output[offset + 1] = input.aim < 0 ? 0 : input.aim;
		output[offset + 2] =
			(input.aim < 0 ? 0 : AIMING) |
			(input.fire ? FIRE : 0) |
			(input.special ? SPECIAL : 0) |
			(input.swap ? SWAP : 0) |
			(input.dash ? DASH : 0) |
			(input.gear ? GEAR : 0) |
			(input.auto ? AUTO : 0) |
			(input.keep ? KEEP : 0);
		output[offset + 3] = (input.weaponPick + 1) | (input.bomb ? BOMB : 0);
		output[offset + 4] = (input.tirePick + 1) | (input.swapBack ? SWAP_BACK : 0) | (input.gearBack ? GEAR_BACK : 0);
		output[offset + 5] = input.dev + 1;
	},
	decode(data, offset) {
		const stick = data[offset]!;
		const aim = data[offset + 1]!;
		const flags = data[offset + 2]!;
		const weaponByte = data[offset + 3]!;
		const weapon = weaponByte & PICK_BITS;
		const tireByte = data[offset + 4]!;
		const tire = tireByte & PICK_BITS;
		const dev = data[offset + 5]!;
		if ((stick & 15) > AXIS_SPAN || stick >> 4 > AXIS_SPAN || aim >= DIRS) return undefined;
		if (weapon > WEAPON_COUNT || tire > TIRE_COUNT || weaponByte & 64 || dev > DEV_BITS + 1) return undefined;
		return {
			mx: (stick & 15) - AXIS_MAX,
			my: (stick >> 4) - AXIS_MAX,
			aim: flags & AIMING ? aim : -1,
			fire: !!(flags & FIRE),
			special: !!(flags & SPECIAL),
			bomb: !!(weaponByte & BOMB),
			auto: !!(flags & AUTO),
			keep: !!(flags & KEEP),
			swap: !!(flags & SWAP),
			dash: !!(flags & DASH),
			gear: !!(flags & GEAR),
			swapBack: !!(tireByte & SWAP_BACK),
			gearBack: !!(tireByte & GEAR_BACK),
			weaponPick: weapon - 1,
			tirePick: tire - 1,
			dev: dev - 1,
		};
	},
};

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const optional = (v: unknown, ok: (v: unknown) => boolean): boolean => v === undefined || ok(v);
const finite = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);

/** The shape `levelMap` reads. What a cell holds is its business: it leaves out what it cannot read. */
function isLevel(v: unknown): boolean {
	if (!isRecord(v)) return false;
	const strings = (a: unknown): boolean => Array.isArray(a) && a.every((s) => typeof s === 'string');
	return (
		typeof v.id === 'string' &&
		typeof v.name === 'string' &&
		whole(v.w) &&
		whole(v.h) &&
		v.w > 0 &&
		v.h > 0 &&
		v.w * v.h <= 4096 &&
		strings(v.rows) &&
		strings(v.items) &&
		Array.isArray(v.walls) &&
		v.walls.every(whole) &&
		Array.isArray(v.foes)
	);
}

/** The host's config, checked before a guest builds a match from it. */
const matchConfigCodec: ValueCodec<MatchConfig> = {
	encode: (config) => config,
	decode(value) {
		if (!isRecord(value) || !Array.isArray(value.players) || value.players.length < 1) return undefined;
		if (
			typeof value.mapId !== 'string' ||
			typeof value.seed !== 'string' ||
			!whole(value.timeLimitSec) ||
			!optional(value.lives, whole) ||
			!optional(value.stage, whole) ||
			!optional(value.solo, (v) => typeof v === 'boolean') ||
			!optional(value.teamVersus, (v) => typeof v === 'boolean') ||
			!optional(value.practice, (v) => typeof v === 'boolean') ||
			!optional(value.armory, (v) => typeof v === 'boolean') ||
			!optional(value.score, (v) => isRecord(v) && whole(v.target) && v.target > 0 && whole(v.hp) && v.hp > 0) ||
			!optional(value.difficulty, (v) => v === 'easy' || v === 'normal' || v === 'hard') ||
			!optional(value.level, isLevel)
		)
			return undefined;
		for (const p of value.players) {
			if (
				!isRecord(p) ||
				!whole(p.controllerIndex) ||
				!whole(p.cpu) ||
				!whole(p.team) ||
				!whole(p.color) ||
				!optional(p.name, (v) => typeof v === 'string' && v.length <= 64) ||
				!optional(p.hp, finite) ||
				!optional(p.armor, finite) ||
				!optional(p.power, finite) ||
				!optional(p.grade, whole) ||
				!optional(p.after, whole) ||
				!optional(p.delaySec, (v) => whole(v) && v >= 0) ||
				!optional(
					p.spawnCell,
					(v) => whole(v) && v >= 0 && isRecord(value.level) &&
						whole(value.level.w) && whole(value.level.h) && v < value.level.w * value.level.h
				) ||
				!optional(p.sandbag, (v) => typeof v === 'boolean') ||
				!optional(p.boss, (v) => typeof v === 'boolean') ||
				!optional(p.robot, (v) => typeof v === 'boolean') ||
				!optional(
					p.kit,
					(v) => isRecord(v) && whole(v.weapon) && whole(v.special) && finite(v.rounds) && whole(v.tire)
				) ||
				!optional(p.money, whole)
			)
				return undefined;
		}
		return value as MatchConfig;
	},
};

export const tanksMatchGame: MatchGame<MatchConfig, TankInput> = {
	frameMs: 1000 / FPS,
	idleInput: IDLE_INPUT,
	inputCodec: tankInputCodec,
	configCodec: matchConfigCodec,
	hashState,
	describeInput: (i) =>
		`${i.mx},${i.my}${i.aim >= 0 ? `@${i.aim}` : ''}${i.fire ? '+f' : ''}${i.special ? '+s' : ''}${i.bomb ? '+b' : ''}${i.dash ? '+d' : ''}`,
};

export type TanksMatchSession = MatchSession<MatchConfig, TankInput>;

/**
 * `TanksGame` for the match layer. The game steps its state in place; the match layer keeps the
 * states it was handed — to compare, to rewind to — so each frame is stepped on a fresh copy and
 * every earlier one stays as it was.
 */
export class TanksSim {
	readonly game: TanksGame;

	constructor(config: MatchConfig) {
		this.game = new TanksGame(config);
	}

	get fullState(): TanksState {
		return this.game.fullState;
	}

	processFrame(inputs: readonly TankInput[]): TanksState {
		this.game.fullState = structuredClone(this.game.fullState);
		this.game.processFrame(inputs);
		return this.game.fullState;
	}

	restore(state: TanksState): void {
		this.game.restore(state);
	}
}
