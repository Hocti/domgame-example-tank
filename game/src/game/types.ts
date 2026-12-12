import type { MapDef } from './maps';

export const Tile = {
	floor: 0,
	tree: 1,
	brick: 2,
	rock: 3,
	water: 4,
	steel: 5,
	shop: 6,
	stall: 7,
	ice: 8,
	lava: 9,
	rail: 10,
	station: 11,
	beltUp: 12,
	beltRight: 13,
	beltDown: 14,
	beltLeft: 15,
	teleport: 16,
} as const;

export const Phase = { ready: 0, play: 1, ended: 2, over: 3 } as const;

/**
 * One seat's input for one frame — every field an integer or a boolean, because this is what
 * crosses the wire once the match is networked. `aim` is a heading (0..DIRS-1) or −1 for "the
 * aim stick is at rest"; an aimed stick also fires, which the adapter folds into `fire`.
 */
export type TankInput = {
	mx: number;
	my: number;
	aim: number;
	turn: number;
	fire: boolean;
	swap: boolean;
};

export const IDLE_INPUT: TankInput = { mx: 0, my: 0, aim: -1, turn: 0, fire: false, swap: false };

export type PlayerSetup = {
	controllerIndex: number;
	/** 0 = a human; 1..3 = a CPU of that level. */
	cpu: number;
	team: number;
	color: number;
};

export type MatchConfig = {
	mapId: string;
	players: PlayerSetup[];
	seed?: string;
	/** 0 = no sudden death. */
	timeLimitSec: number;
	/** Campaign stage index, absent in a versus match. */
	stage?: number;
};

export type AiState = {
	think: number;
	/** Next cell to drive to, or −1 to hold position. */
	step: number;
	target: number;
	strafe: number;
	err: number;
	/** The cell being shot open, or −1. */
	dig: number;
};

export type TankState = {
	alive: boolean;
	x: number;
	y: number;
	dir: number;
	body: number;
	hp: number;
	maxHp: number;
	mp: number;
	maxMp: number;
	regen: number;
	/** Special supply: spent in place of HP or energy once either runs out. A tank dies when HP and this are both gone. */
	sp: number;
	/** Momentum, kept between frames only on ice. */
	vx: number;
	vy: number;
	/** Frames spent on lava; at the ignition point the tank catches fire. */
	heat: number;
	/** Frames of burning left. */
	burn: number;
	riding: boolean;
	money: number;
	kills: number;
	weapons: number;
	weapon: number;
	wheels: number;
	wheel: number;
	cooldown: number;
	burstLeft: number;
	burstTimer: number;
	carrying: boolean;
	beamLen: number;
	drilling: boolean;
	swing: number;
	hurt: number;
	prevFire: boolean;
	prevSwap: boolean;
	cell: number;
	ai: AiState;
};

export const BulletKind = { shell: 0, rock: 1, bomb: 2 } as const;

export type Bullet = {
	id: number;
	kind: number;
	owner: number;
	team: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	/** The weapon that fired a shell; unused for a thrown rock. */
	weapon: number;
};

export type EvKind =
	| 'count'
	| 'go'
	| 'shot'
	| 'beam'
	| 'swing'
	| 'hit'
	| 'chip'
	| 'clink'
	| 'break'
	| 'pickup'
	| 'buy'
	| 'deny'
	| 'grab'
	| 'throw'
	| 'land'
	| 'boom'
	| 'blast'
	| 'burn'
	| 'ride'
	| 'warp'
	| 'overtime'
	| 'end';

/** Something that happened this frame, for sound and particles. Never read by the simulation. */
export type Ev = { k: EvKind; x: number; y: number; n: number };

/** A transport cart on one rail line. `at` is its position along the line, in cells. */
export type Cart = {
	at: number;
	/** 0 while parked at an end, otherwise the direction of travel along the line. */
	dir: number;
	/** The tank on board, or −1 when it runs empty (it was called to the other station). */
	rider: number;
	/** Bitmask of tanks this trip has already run over. */
	hit: number;
};

export type TanksState = {
	tick: number;
	phase: number;
	phaseTimer: number;
	tile: number[];
	hp: number[];
	/** One item per cell: lying on a floor cell, hidden inside a block, or for sale on a stall. */
	item: number[];
	/** Stall restock timers, by cell. */
	cd: number[];
	tanks: TankState[];
	bullets: Bullet[];
	carts: Cart[];
	nextId: number;
	overtime: boolean;
	/** Winning team once `phase` is ended; −1 for a draw. */
	winner: number;
	events: Ev[];
};

export type TanksConst = {
	config: MatchConfig;
	seed: string;
	map: MapDef;
	w: number;
	h: number;
	stalls: number[];
	/** Each rail line as its cells in order, a station at both ends. */
	lines: number[][];
	/** Teleporter cells in reading order; cells 0↔1, 2↔3… are linked. */
	teleports: number[];
};
