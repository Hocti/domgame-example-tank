// Shared hand positions for robot attacks, hit tests, and rendering.
import { TUNE } from './constants';
import { DIR_X, DIR_Y } from './tables';
import type { BossState, TankState } from './types';

export const HAND_SIDES = [-1, 1] as const;
export const FIST_R = 0.7;
export const SHOULDER = 1.95;

export function shoulder(t: TankState, side: number): [number, number] {
	return [t.x - DIR_Y[t.body]! * side * SHOULDER, t.y + DIR_X[t.body]! * side * SHOULDER];
}

export function handIndex(side: number): 0 | 1 {
	return side < 0 ? 0 : 1;
}

export function handPosition(t: TankState, b: BossState, side: number): [number, number] {
	const fist = b.fists.find((f) => f.side === side);
	if (fist) return [fist.x, fist.y];
	const angle = Math.round(b.handReach * 64);
	const length = 0.95 + b.handReach * (TUNE.ROBOT_WHIRL_REACH - SHOULDER - 0.95);
	const forward = DIR_X[angle]! * length;
	const reach = SHOULDER + DIR_Y[angle]! * length;
	return [
		t.x + DIR_X[t.body]! * forward - DIR_Y[t.body]! * side * reach,
		t.y + DIR_Y[t.body]! * forward + DIR_X[t.body]! * side * reach,
	];
}
