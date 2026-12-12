import type { LevelDef } from './levels';
import type { MapDef } from './maps';

export const Tile = {
	floor: 0,
	tree: 1,
	brick: 2,
	rock: 3,
	water: 4,
	steel: 5,
	turret: 6,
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
	mud: 17,
	zap: 18,
} as const;

/** Bits of `TanksConst.walls`: an indestructible wall along that edge of the cell. */
export const Wall = { north: 1, west: 2 } as const;

export const Phase = { ready: 0, play: 1, ended: 2, over: 3 } as const;

/**
 * One seat's input for one frame — every field an integer or a boolean, because this is what
 * crosses the wire once the match is networked. `aim` is a heading (0..DIRS-1) or −1 for "the
 * aim stick is at rest"; an aimed stick also fires, which the adapter folds into `fire`.
 * `mx` / `my` are the move stick, −4..4: tank-control tyres read `mx` as steering and `−my`
 * as throttle, the others drive in the stick's direction.
 */
export type TankInput = {
	mx: number;
	my: number;
	aim: number;
	turn: number;
	fire: boolean;
	swap: boolean;
	dash: boolean;
	gear: boolean;
	/** A weapon id to hold now, or −1. A touch screen picks by tapping its icon. */
	weaponPick: number;
	/** A tyre id to put on now, or −1. */
	tirePick: number;
};

export const IDLE_INPUT: TankInput = {
	mx: 0,
	my: 0,
	aim: -1,
	turn: 0,
	fire: false,
	swap: false,
	dash: false,
	gear: false,
	weaponPick: -1,
	tirePick: -1,
};

/** A seat any controller on this machine may drive — the one human of a campaign. */
export const ANY_CONTROLLER = -2;

export type PlayerSetup = {
	/** A controlwrap controller index, `ANY_CONTROLLER`, or −1 for a CPU. */
	controllerIndex: number;
	/** 0 = a human; 1..3 = a CPU of that level. */
	cpu: number;
	team: number;
	color: number;
	/** Max HP instead of the usual; such a tank has no special supply either. A campaign's weak enemies. */
	hp?: number;
	/**
	 * A reinforcement: held back until this many tanks of its own team have been destroyed for
	 * good, then rolled out at the quietest corner. Absent or 0: there from the start.
	 */
	after?: number;
};

export type MatchConfig = {
	/** A `RECIPES` id; the layout itself is generated from `seed`. Ignored when `level` is set. */
	mapId: string;
	/** A drawn level to play instead of a generated arena. */
	level?: LevelDef;
	players: PlayerSetup[];
	seed?: string;
	/** 0 = no sudden death. */
	timeLimitSec: number;
	/** Campaign stage index, absent in a versus match. */
	stage?: number;
	/** One player against a line-up of enemies — a campaign stage or a drawn level — rather than a free-for-all. */
	solo?: boolean;
	/** Tanks per seat; above 1 a destroyed tank comes back at its corner, with less HP each life. Default 1. */
	lives?: number;
};

export type AiState = {
	think: number;
	/** Next cell to drive to, or −1 to hold position. */
	step: number;
	/** True while the route leads to a pickup rather than to the enemy. */
	errand: boolean;
	target: number;
	strafe: number;
	err: number;
	/** The cell being opened up, or −1. */
	dig: number;
};

export type TankState = {
	alive: boolean;
	/** Tanks left after this one. */
	lives: number;
	/** Frames until a destroyed tank with lives left rolls out again; 0 when not waiting. */
	respawn: number;
	/** Frames a freshly respawned tank cannot be hurt. */
	shield: number;
	/** A reinforcement that has not rolled out yet (`PlayerSetup.after`). */
	reserve: boolean;
	/** The cell it started in, and comes back to. */
	home: number;
	x: number;
	y: number;
	/** Turret heading. */
	dir: number;
	/** Hull heading. */
	body: number;
	hp: number;
	maxHp: number;
	mp: number;
	maxMp: number;
	regen: number;
	/** Special supply: spent in place of HP or energy once either runs out. A tank dies when HP and this are both gone. */
	sp: number;
	/** Momentum, for the tyres that keep it (racing, hover) and on ice. */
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
	/** Rounds left per weapon, for the weapons that have them (`WeaponDef.ammo`). */
	ammo: number[];
	/** 0..`CANNON_MAX`: how far the cannon has been upgraded. */
	cannonLv: number;
	/** Frames the trigger has been held with an upgraded cannon. */
	charge: number;
	tires: number;
	tire: number;
	/** The tyre to go back to once off the water the hover skirt was put on for, or −1. */
	tireBack: number;
	cooldown: number;
	burstLeft: number;
	burstTimer: number;
	carrying: boolean;
	beamLen: number;
	flaming: boolean;
	swing: number;
	/** The weapon behind the current swing — a tool drawn for one blow on a block leaves `weapon` alone. */
	swingWith: number;
	hurt: number;
	/** Frames the tank cannot drive: recoil from a heavy weapon. */
	stun: number;
	dashCd: number;
	/** Frames left of a dash's push. */
	dashT: number;
	/** Bitmask of tanks the current charge has already rammed. */
	dashHit: number;
	/** Frames left in the air (spring legs), and where the jump started and lands. */
	air: number;
	jx: number;
	jy: number;
	lx: number;
	ly: number;
	prevFire: boolean;
	prevSwap: boolean;
	prevDash: boolean;
	prevGear: boolean;
	cell: number;
	ai: AiState;
};

export const BulletKind = {
	shell: 0,
	rock: 1,
	bomb: 2,
	shrapnel: 3,
	mine: 4,
	mortar: 5,
	/** A charged cannon shell. */
	charged: 6,
	/** The fully charged cannon's giant shell: it breaks through what it hits. */
	giant: 7,
} as const;

export type Bullet = {
	id: number;
	kind: number;
	/** The tank that fired it, or −1 for a turret. */
	owner: number;
	/** −1 hurts everybody. */
	team: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	/** The weapon behind it — what it does on impact. */
	weapon: number;
	/** Damage to the tank or turret it hits. */
	damage: number;
	/** Wall bounces left (ricochet). */
	bounce: number;
	/** Heading, for a homing missile. */
	dir: number;
	/** Things a giant shell may still break through before it is spent. */
	pierce: number;
};

export type EvKind =
	| 'count'
	| 'go'
	| 'shot'
	| 'beam'
	| 'flame'
	| 'rail'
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
	| 'zap'
	| 'dash'
	| 'jump'
	| 'gear'
	| 'turret'
	| 'ride'
	| 'warp'
	| 'respawn'
	| 'charged'
	| 'spent'
	| 'fuse'
	| 'overtime'
	| 'end';

/** Something that happened this frame, for sound and particles. Never read by the simulation. */
export type Ev = { k: EvKind; x: number; y: number; n: number; x2: number; y2: number };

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
	/** One item per cell: lying on open ground, hidden inside a block or a turret, or for sale in a stall. */
	item: number[];
	/** Per cell: a stall's restock timer, or a turret's reload. */
	cd: number[];
	/** Per cell: a turret's heading. */
	aim: number[];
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
	/** `Wall` bits per cell. */
	walls: number[];
	/** Per cell: the frame offset of an electric strip's cycle, or −1. */
	zap: number[];
	/** Every cell that starts as a turret. */
	turrets: number[];
	/** The map's four spawn cells, `1`–`4` in order. */
	corners: number[];
};
