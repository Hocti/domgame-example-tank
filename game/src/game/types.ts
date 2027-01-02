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
	/** A cell the shrinking arena has blown away: nothing stands on it and nothing lies in it. */
	gone: 19,
} as const;

/** Bits of `TanksState.walls`: a wall along that edge of the cell that only a boss or the super aurora cannon breaks. */
export const Wall = { north: 1, west: 2 } as const;

export const Phase = { ready: 0, play: 1, ended: 2, over: 3 } as const;

/**
 * One seat's input for one frame — every field an integer or a boolean, because this is what
 * crosses the wire once the match is networked. `mx` / `my` are the move stick, −4..4: the way
 * to go, whatever the tyre. `aim` is a heading (0..DIRS-1) for the turret, or −1 for "nothing is
 * aiming", which leaves the turret facing the way the hull does — or, with `auto` set, turns it to
 * the weakest enemy in a clear line and keeps it there (`weapons.ts`'s `autoAim`). Aiming never fires.
 */
export type TankInput = {
	mx: number;
	my: number;
	aim: number;
	fire: boolean;
	/** The special weapon's trigger. */
	special: boolean;
	/** The bomb slot's button: drop a bomb, plant or set off C4, lob a mortar shell. */
	bomb: boolean;
	/** This player's auto-aim setting. */
	auto: boolean;
	/** This player's setting: a weapon or tyre picked up is owned, but what is in hand and on the hull stays. */
	keep: boolean;
	swap: boolean;
	/** Step back through the weapons; held `BACK_HOLD_FRAMES`, back to the cannon (the boss: its main gun). */
	swapBack: boolean;
	dash: boolean;
	gear: boolean;
	/** Step back through the tyres; held `BACK_HOLD_FRAMES`, back on wheels. */
	gearBack: boolean;
	/** A weapon id to hold now, or −1. A touch screen picks by tapping its icon. */
	weaponPick: number;
	/** A tyre id to put on now, or −1. */
	tirePick: number;
	/** The developer panel's switches to set now (`Dev` bits, 0..`DEV_BITS`), or −1 to leave them. */
	dev: number;
};

/**
 * The developer panel's switches (pause, then F1; owner 2026-12-15), a bit each in `TankState.dev`:
 * `armory` lets the tank's weapon, special weapon, bomb and tyre picks hand out anything, `hp` keeps
 * its HP and armour from going down, `rounds` refills its special weapon when the last round is spent.
 */
export const Dev = { armory: 1, hp: 2, rounds: 4 } as const;
export const DEV_BITS = 7;

export const IDLE_INPUT: TankInput = {
	mx: 0,
	my: 0,
	aim: -1,
	fire: false,
	special: false,
	bomb: false,
	auto: false,
	keep: false,
	swap: false,
	swapBack: false,
	dash: false,
	gear: false,
	gearBack: false,
	weaponPick: -1,
	tirePick: -1,
	dev: -1,
};

/**
 * The one human of a campaign stage or a drawn level: keyboard 1, every gamepad, the mouse and
 * the touch screen all drive this seat. The other keyboard seats do not — keyboard 2's arrow
 * keys are keyboard 1's aim keys.
 */
export const SOLO_CONTROLLER = -2;

export type PlayerSetup = {
	/** A controlwrap controller index, `SOLO_CONTROLLER`, or −1 for a CPU. */
	controllerIndex: number;
	/** What the HUD calls a human: online "<machine>-<player>", on the couch a name the player chose. Absent: "Player n". */
	name?: string;
	/** 0 = a human; 1..3 = a CPU of that level. */
	cpu: number;
	team: number;
	color: number;
	/** Max HP instead of the usual. A campaign's enemies. */
	hp?: number;
	/** Max armour instead of the usual. */
	armor?: number;
	/** Share of the usual damage this tank's hits do. Default 1. */
	power?: number;
	/**
	 * 1 ordinary, 2 seasoned, 3 elite: an enemy of a campaign stage or a drawn level. It never buys,
	 * picks up only what its grade allows (`pickups.ts`'s `takes`) and is worth its grade's reward.
	 * Absent for a player and for a versus CPU.
	 */
	grade?: number;
	/** Never drives or fires, and comes back at its corner whenever it is destroyed. */
	sandbag?: boolean;
	/**
	 * How an enemy of a stage notices a player (`ai.ts`'s `spots`): along a line out of its hull,
	 * or anywhere round it. Until it does, it roams and does not fire. Absent: it always knows.
	 */
	sight?: Sight;
	/** Comes back at an enemy start (`E`) every time it is destroyed: a stage won on its `target`s alone. */
	respawn?: boolean;
	/** The stage is won once every enemy marked so is destroyed (`LevelRules.win` 'targets'). */
	target?: boolean;
	/** The enemy start (`TanksConst.foeSpawns`) it begins on; absent: the next one round. */
	spawn?: number;
	/** Exact marker cell for an authored enemy. */
	spawnCell?: number;
	/** Seconds of active play before a reinforcement can appear. */
	delaySec?: number;
	/** Coins at the start. */
	money?: number;
	/**
	 * A boss of the last stages: three cells across and driven by `boss.ts`. One alone stands in
	 * the middle of the arena; several take the corners the player does not.
	 */
	boss?: boolean;
	/** With `boss`: the giant robot of the final stage — five cells across, driven by `robot.ts`. */
	robot?: boolean;
	/** What it starts with in hand instead of the starting kit: the gear carried over from the stage before. */
	kit?: Kit;
	/**
	 * A reinforcement: held back until this many tanks of its own team have been destroyed for
	 * good, then rolled out at the quietest corner. Absent or 0: there from the start.
	 */
	after?: number;
};

/**
 * What a tank starts with instead of the starting kit. A player's: what they had on when the stage
 * before was cleared (owner, 2026-12-13) — the weapon in hand, the special weapon and its rounds,
 * the bomb slot, every blow weapon owned (`melee`), the tyres — and what the shop after it added:
 * the HP they had left (`hp`) and the upgrades (`ups`). An enemy's: the weapons its level file
 * names. −1 for none.
 */
export type Kit = {
	weapon: number;
	special: number;
	rounds: number;
	tire: number;
	bomb?: number;
	melee?: number[];
	purchasedMelee?: number[];
	hp?: number;
	ups?: Ups;
};

/**
 * Upgrades carried from stage to stage. `hp`, `mp`, `regen` and `armor` are **permanent** levels,
 * bought in the shop between stages, each worth `PERM_UP_SCALE` pick-ups, up to `PERM_UP_MAX`
 * (owner, 2026-12-14) — those picked up on the field last only their stage. `atk` is attack
 * upgrades picked up, `cannon` the charger level (0–3).
 */
export type Ups = { hp: number; mp: number; regen: number; atk: number; armor: number; cannon: number };

export type Sight = 'line' | 'circle';

/** How a campaign stage or a drawn level is played (Settings › Difficulty): the enemies' strength and how well the CPUs play. */
export type Difficulty = 'easy' | 'normal' | 'hard';

/** A score match: nobody is out for good, and points decide it. */
export type ScoreRules = {
	/** Points that win the match. */
	target: number;
	/** Percent of the usual HP and armour every tank has. */
	hp: number;
};

export type MatchConfig = {
	/** A `RECIPES` id; the layout itself is generated from `seed`. Ignored when `level` is set. */
	mapId: string;
	/** A drawn level to play instead of a generated arena. */
	level?: LevelDef;
	players: PlayerSetup[];
	seed?: string;
	/** 0 = no limit. Otherwise the arena shrinks over the last `SHRINK_FRAMES` and is gone when the time is up (`shrink.ts`). */
	timeLimitSec: number;
	/** Campaign stage index, absent in a versus match. */
	stage?: number;
	/** Campaign player shot correction, 0 (off) to 5. */
	guidance?: number;
	/** One player against a line-up of enemies — a campaign stage or a drawn level — rather than a free-for-all. */
	solo?: boolean;
	/** Two-team versus, including when each team has only one seat. */
	teamVersus?: boolean;
	/** An editor test with no required opponents continues while the player is alive. */
	practice?: boolean;
	/** Tanks per seat; above 1 a destroyed tank comes back at its corner, with less HP each life. Default 1. */
	lives?: number;
	/** Won once every enemy marked `target` is destroyed, whatever else is left (`LevelRules.win`). */
	targets?: boolean;
	/** A weapon or tyre pick (`TankInput.weaponPick` / `.tirePick`) hands it out, owned or not: a drawn level's armory. */
	armory?: boolean;
	/** A versus match played for points (`score.ts`) rather than to the last tank: `lives` is not read, and there is no money. */
	score?: ScoreRules;
	/** How well the CPUs play (`ai.ts`). Absent: as well as their level allows — versus. The enemies' strength is set in their `PlayerSetup`. */
	difficulty?: Difficulty;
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
	/** Medium CPU aim correction for consecutive shots at one target. */
	aimTarget?: number;
	aimSince?: number;
	aimShots?: number;
	/** The cell being opened up, or −1. */
	dig: number;
	/**
	 * An enemy with a sight (`PlayerSetup.sight`): frames it keeps hunting before it gives up, or 0
	 * while it has seen nobody and roams. Refilled whenever an enemy is in its grown sight.
	 */
	alert: number;
};

export type TankState = {
	autopilot?: boolean;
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
	/** Takes every hit before HP does, and grows back once the tank has gone unhurt for a while. */
	armor: number;
	maxArmor: number;
	/** Frames until the armour starts growing back. */
	armorWait: number;
	/** Share of the usual damage this tank's hits do (`PlayerSetup.power`). */
	power: number;
	/** Frames left of a picked-up boost: double damage, and extra speed. */
	boost: number;
	haste: number;
	/** Frames left of the four-way and triple shot power-ups. */
	twin: number;
	triple: number;
	mp: number;
	maxMp: number;
	regen: number;
	/** Momentum, for the tyres that keep it (racing, hover) and on ice. */
	vx: number;
	vy: number;
	/** The push of recoil, apart from the driving: it dies away by `RECOIL_DECAY` a frame. */
	kx: number;
	ky: number;
	/** Frames left of a hit stop: the tank is frozen, and takes the knock `sx` / `sy` (added to `kx` / `ky`) when it ends. */
	stop: number;
	sx: number;
	sy: number;
	/** Frames spent on lava; at the ignition point the tank catches fire. */
	heat: number;
	/** Frames in a flame or a fire on the ground, cooling a frame at a time out of it: at `FLAME_IGNITE_FRAMES` the tank catches fire. */
	scorch: number;
	/** A flame or a fire reached the tank this frame (`stepFires` reads and clears it). */
	singed: boolean;
	/** Frames of burning left. */
	burn: number;
	riding: boolean;
	/** This seat's setting as of its last input (`TankInput.keep`): gear picked up is not put on. */
	keepGear: boolean;
	money: number;
	kills: number;
	/** Points in a score match: one a kill, more for a crown picked up. */
	score: number;
	weapons: number;
	/** Paid tools survive defeat even after being forged into a sword. */
	purchasedMelee: number;
	/** Weapons picked up or equipped at any point in the match. */
	seenWeapons: number;
	weapon: number;
	/** The special weapon in the slot, or −1 for an empty one. */
	special: number;
	/** Rounds left in it; the slot empties when they are spent. */
	rounds: number;
	specialCd: number;
	/** Volleys of a special weapon's round still to come (a rocket pod's four rockets), every `burstGap` frames. */
	salvo: number;
	salvoT: number;
	/** The special weapon firing them: the slot may already be empty, or hold something else. */
	salvoW: number;
	/** The bomb slot's weapon (a `bomb`-slot weapon), or −1 for an empty slot. A new one replaces it. */
	bomb: number;
	bombCd: number;
	/** Idle charge level: 1 heavy, 2 piercing, 3 expanding. */
	charger: number;
	/** Upgrades picked up on the field, each up to its item's `max`: hull, energy tank, generator, attack, armour plating. */
	hpLv: number;
	mpLv: number;
	regenLv: number;
	atkLv: number;
	armorLv: number;
	/** Permanent levels bought between stages (`Ups`): never dropped by a wreck, carried to the next stage. */
	hpPerm: number;
	mpPerm: number;
	regenPerm: number;
	armorPerm: number;
	/** Frames of charge stored by the equipped upgraded cannon. */
	charge: number;
	tires: number;
	seenTires: number;
	tire: number;
	/** The tyre to go back to once off the water the hover skirt was put on for, or −1. */
	tireBack: number;
	cooldown: number;
	burstLeft: number;
	burstTimer: number;
	/** The lengths and headings of this frame’s continuous weapon rays. */
	rays: { kind: 'beam' | 'flame' | 'aurora'; dir: number; len: number }[];
	/** How far the aurora's pillar reaches this frame; 0 when it is not firing. */
	pillar: number;
	/**
	 * Frames the super aurora cannon has gathered light for, up to `AURORA_WINDUP`; past it once the
	 * pillar has poured out, which goes on until the rounds are spent. 0 when it has not been fired.
	 */
	auroraT: number;
	/** The developer panel's switches on this tank (`Dev`), set by `TankInput.dev`. */
	dev: number;
	swing: number;
	/** The weapon behind the current swing — a tool drawn for one blow on a block leaves `weapon` alone. */
	swingWith: number;
	/** Frames until a wound-up blow (`WeaponStats.windup`) lands, swung with `windupWith`; 0 when none is coming. */
	windup: number;
	windupWith: number;
	hurt: number;
	/** Frames the tank cannot drive after firing a weapon with `stun`. */
	stun: number;
	dashCd: number;
	/** Frames left of a dash: a spiked charge's wind-up and run, a hover skirt's thrust. */
	dashT: number;
	/** Bitmask of tanks the current charge's shockwave has already hit. */
	dashHit: number;
	/** Frames left in the air (spring legs), and where the jump started and lands. */
	air: number;
	jx: number;
	jy: number;
	lx: number;
	ly: number;
	prevFire: boolean;
	prevSpecial: boolean;
	prevBomb: boolean;
	prevSwap: boolean;
	prevDash: boolean;
	prevGear: boolean;
	prevSwapBack: boolean;
	prevGearBack: boolean;
	/** Frames the step-back buttons have been held: at `BACK_HOLD_FRAMES` the cannon / wheels go back on. */
	swapHold: number;
	gearHold: number;
	cell: number;
	ai: AiState;
};

export const BulletKind = {
	shell: 0,
	bomb: 2,
	/** A planted charge: it waits until its owner presses the bomb button again. */
	c4: 4,
	mortar: 5,
	/** A charged cannon shell. */
	charged: 6,
	/** The fully charged cannon's giant shell: it breaks through what it hits. */
	giant: 7,
	/** A bomb a boss has thrown, in the air: where it lands it becomes a ticking `bomb`. */
	lob: 8,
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
	/** Lateral ejection speed and elapsed frames, including turret launches. */
	missile?: { age: number; lateral: number };
	/** Heading, for a homing missile. */
	dir: number;
	/** Cell of the fixed turret that launched this weapon. */
	fixedTurret?: number;
	/** Things a giant shell may still break through before it is spent. */
	pierce: number;
	/** Radius in cells of a charged giant shell. */
	radius?: number;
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
	/** `n` HP and armour taken off tank `x2`, quiet hits included. */
	| 'dmg'
	| 'chip'
	| 'clink'
	/** A charged shot dissipates with visual radius `n` in tiles. */
	| 'discharge'
	| 'break'
	| 'pickup'
	| 'upgrade'
	/** Tank `x2` was paid `n` coins: picked up, or a wreck's reward. */
	| 'earn'
	/** Tank `x2` paid `n` coins: a stall, a cart fare. */
	| 'pay'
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
	/** Tank `n`'s spiked charge: its shockwave rolls on. */
	| 'wave'
	| 'jump'
	| 'gear'
	| 'turret'
	| 'ride'
	| 'warp'
	| 'respawn'
	| 'charged'
	| 'spent'
	| 'fuse'
	| 'drop'
	/** Remaining campaign coin item `n` flies from (x, y) to seat `x2`. */
	| 'sweepCoin'
	| 'shrink'
	| 'collapse'
	/** Tank `n` now wears the crown of a score match. */
	| 'crown'
	/** The boss begins move `n` (`BossMove`): its wind-up is on screen from here. */
	| 'windup'
	/** One of the boss's laser lines appears, along heading `n`. */
	| 'lock'
	/** A hit on the boss's weak point, tank `n`. */
	| 'weak'
	/** The player's boss now fires `HERO_ARMS[n]`. */
	| 'arm'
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

/**
 * The boss's attack, as far as it has got. Which tank it is, what it is doing and for how long;
 * everything else about it — where it is, its HP, its jump — is that tank's own `TankState`.
 */
export type BossState = {
	tank: number;
	/** A `BossMove`. */
	move: number;
	/** Frames into the move. */
	t: number;
	/** The attack before this one: never made twice running. */
	last: number;
	/** Attacks since the last pillar of light. */
	sincePillar: number;
	/** Frames until the main gun may fire again. */
	reload: number;
	/** The headings fixed during a wind-up: each laser's, in the order they will fire. */
	aims: number[];
	/** Whether the charge under way has rammed the edge of the arena. */
	rammed: boolean;
	/** The player's boss: which of `HERO_ARMS` fire uses. */
	arm: number;
	/** The player's boss: frames until its jump may be used again. */
	cool: number;
	/** The robot's rocket fists in flight. */
	fists: Fist[];
	/** The robot's missile rain: a mark per missile as x, y and the frame of the move it appeared on. */
	marks: number[];
	/** The robot's stomp: per ring, which tanks it has hit (a bit per seat). Its openings are `aims`, three per ring. */
	hits: number[];
	/** The pillar's sweep: 0 until its first turn, then −1 or 1, the only way it turns from there. */
	spin: number;
	/** The robot: its chest is open — the weak point — through the eye beam and the stomp. */
	core: boolean;
	/** The robot: shells left in its eyes' gatling burst. */
	salvo: number;
	/** Left and right hand health; zero means that hand is gone. */
	handHp: [number, number];
	handReach: number;
	/** Sustained hand beams for this frame, with world origins. */
	handRays: { x: number; y: number; dir: number; len: number; preview: boolean }[];
	/** Earliest frame either detached hand may begin a warning. */
	nextHandWarning: number;
	wideSweep: boolean;
};

/** A fist the robot has launched: out along `dir` until `ROBOT_FIST_RANGE`, then home to its shoulder. */
export type Fist = {
	x: number;
	y: number;
	dir: number;
	/** −1 the left arm's, 1 the right's. */
	side: number;
	/** Frames since a laser hand detached. Absent on a rocket punch. */
	free?: number;
	/** Frame the warning ends and the beam starts, or zero when the hand is moving. */
	beamAt?: number;
	/** Earliest frame this hand may begin another warning. */
	readyAt?: number;
	/** Tiles flown out so far. */
	out: number;
	/** On its way home. */
	back: boolean;
	/** Tanks this leg of its flight has hit, a bit per seat. */
	hit: number;
};

/**
 * The crown of a score match. Whoever has more points than everyone else wears it; when its
 * wearer is destroyed it lies in `cell` as an item until somebody takes it or `left` runs out,
 * and meanwhile nobody wears it.
 */
export type CrownState = {
	/** The seat wearing it, or −1. */
	wearer: number;
	/** The cell it lies in, or −1. */
	cell: number;
	/** Frames until a crown lying on the ground is gone. */
	left: number;
};

export type TanksState = {
	tick: number;
	phase: number;
	phaseTimer: number;
	tile: number[];
	hp: number[];
	/** One item per cell: lying on open ground, hidden inside a block or a turret, or for sale in a stall. */
	item: number[];
	/** Rounds carried by a special weapon swapped onto a ground cell. */
	droppedRounds: Record<number, number>;
	/** Per cell: a stall's restock timer, or a turret's reload. */
	cd: number[];
	/** Per cell: a turret's heading. */
	aim: number[];
	/** `Wall` bits per cell. Nothing breaks an edge wall but a boss driving through it. */
	walls: number[];
	/**
	 * Per cell: frames a fire there has left (owner, 2026-12-14). On ground, what a flame passed over
	 * burns a while and sets alight whoever drives through; a tree burns down, and catches the trees
	 * beside it on the way.
	 */
	flames: number[];
	/** Per cell: the team whose flame lit the ground there — its own tanks drive through unharmed. −1 for nobody's. */
	flameTeam: number[];
	/**
	 * Per cell: frames the super aurora cannon has burnt into what stands there — any block, steel,
	 * a turret, a stall. At `AURORA_BORE_FRAMES` it is gone. `wallBore` the same for the cell's edge
	 * walls, two per cell: north, then west.
	 */
	bore: number[];
	wallBore: number[];
	tanks: TankState[];
	bullets: Bullet[];
	/** Active beams, warnings and melee effects from fixed map turrets. */
	turretBeams: { cell: number; len: number; warning: boolean; weapon: number }[];
	/** Active nuclear blast zones, with the impact frame as their clock. */
	nukes: { x: number; y: number; radius: number; owner: number; start: number }[];
	carts: Cart[];
	/** One per boss, in seat order; empty in a match without one. */
	bosses: BossState[];
	/** Null outside a score match. */
	crown: CrownState | null;
	nextId: number;
	/** The time limit's last stretch: the arena is collapsing ring by ring. */
	shrinking: boolean;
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
	teleportTo: ReadonlyMap<number, number>;
	versusSandbag: boolean;
	/** Per cell: the frame offset of an electric strip's cycle, or −1. */
	zap: number[];
	/** Every cell that starts as a turret. */
	turrets: number[];
	/** The map's four spawn cells, `1`–`4` in order. */
	corners: number[];
	/** Where a stage's enemies start and come back (`E`), in reading order; empty: the corners the players leave. */
	foeSpawns: number[];
};
