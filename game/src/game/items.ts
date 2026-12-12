// Everything a tank can hold or pick up. **tuning** — every number in this file.
//
// Weapons are sidegrades of each other, except the cannon every tank starts with, which is the
// weakest. Anything very strong pays for it: a huge energy bill, a long reload, recoil that
// pins the tank in place, or a blast that does not spare its owner.
import { t2 } from '../i18n';

export const Weapon = {
	cannon: 0,
	twin: 1,
	triple: 2,
	burst: 3,
	gatling: 4,
	heavy: 5,
	cluster: 6,
	ricochet: 7,
	shotgun: 8,
	beam: 9,
	flame: 10,
	rail: 11,
	missile: 12,
	mortar: 13,
	mine: 14,
	bomb: 15,
	axe: 16,
	hammer: 17,
	drillAxe: 18,
	claw: 19,
	nuke: 20,
	aurora: 21,
	laserSword: 22,
} as const;

export type WeaponKind =
	'shell' | 'beam' | 'flame' | 'rail' | 'melee' | 'drill' | 'claw' | 'bomb' | 'mine' | 'mortar' | 'aurora';

export type WeaponDef = {
	emoji: string;
	name: string;
	help: string;
	kind: WeaponKind;
	/** Energy per shot, or per frame for the held weapons (beam, flame, drill). */
	cost: number;
	cooldown: number;
	/** Damage to a tank or a turret per hit, or per frame for the held weapons. */
	damage: number;
	/** Damage to tree / brick / rock. A cannon shell does 1 to a tree or a brick wall, which have 10. */
	tileDmg: readonly [number, number, number];
	speed: number;
	/** Frames a shell flies; for a beam, flame or mortar its reach in tiles. */
	life: number;
	shots: number;
	/** Headings between neighbouring shots of one volley. */
	spread: number;
	/** Shells side by side, this far apart, instead of a fan. */
	parallel: number;
	/** Random headings either way, drawn from the match seed. */
	jitter: number;
	/** Shells in a burst, fired `burstGap` frames apart; the cooldown starts after the last. */
	burst: number;
	burstGap: number;
	bounce: number;
	/** Shrapnel thrown out where the shell bursts. */
	cluster: number;
	/** Headings a missile turns toward its target per frame. */
	homing: number;
	/** Blast radius in tiles; 0 hits one thing only. A blast spares nobody — its owner included. */
	splash: number;
	/** Frames the tank cannot drive after firing. */
	recoil: number;
	/** Rounds it comes with; 0 = no limit. A weapon with rounds is gone once they are spent. */
	ammo: number;
	price: number;
};

const base = {
	speed: 0,
	life: 0,
	shots: 1,
	spread: 0,
	parallel: 0,
	jitter: 0,
	burst: 1,
	burstGap: 0,
	bounce: 0,
	cluster: 0,
	homing: 0,
	splash: 0,
	recoil: 0,
	ammo: 0,
} as const;
const shell = { ...base, kind: 'shell', speed: 0.24, life: 90 } as const;
const ONE_BLOW = 99;

export const WEAPONS: readonly WeaponDef[] = [
	{
		...shell,
		emoji: '🔹',
		name: t2('Cannon'),
		help: t2('Weak shells. Every shot costs energy, which comes back with time.'),
		cost: 5,
		cooldown: 18,
		damage: 8,
		tileDmg: [1, 1, 0],
		price: 0,
	},
	{
		...shell,
		emoji: '♊',
		name: t2('Twin cannon'),
		help: t2('Two shells side by side.'),
		cost: 8,
		cooldown: 22,
		damage: 6,
		tileDmg: [1, 1, 0],
		shots: 2,
		parallel: 0.22,
		price: 25,
	},
	{
		...shell,
		emoji: '🔱',
		name: t2('Triple shot'),
		help: t2('Three shells in a fan.'),
		cost: 10,
		cooldown: 26,
		damage: 6,
		tileDmg: [1, 1, 0],
		shots: 3,
		spread: 10,
		price: 25,
	},
	{
		...shell,
		emoji: '🎇',
		name: t2('Burst'),
		help: t2('Five fast shells, then a long reload.'),
		cost: 15,
		cooldown: 95,
		damage: 6,
		tileDmg: [1, 1, 0],
		speed: 0.28,
		burst: 5,
		burstGap: 5,
		price: 30,
	},
	{
		...shell,
		emoji: '🔫',
		name: t2('Gatling'),
		help: t2('A stream of small, wild shells at short range. Drains energy fast.'),
		cost: 1.5,
		cooldown: 5,
		damage: 2.6,
		tileDmg: [0.3, 0.3, 0],
		speed: 0.3,
		life: 32,
		jitter: 9,
		price: 30,
	},
	{
		...shell,
		emoji: '☄️',
		name: t2('Heavy cannon'),
		help: t2('A slow shell that hits hard and fells a tree. The recoil stops the tank.'),
		cost: 16,
		cooldown: 48,
		damage: 26,
		tileDmg: [10, 5, 2],
		speed: 0.18,
		recoil: 12,
		price: 35,
	},
	{
		...shell,
		emoji: '🎆',
		name: t2('Cluster shell'),
		help: t2('Bursts into shrapnel wherever it lands.'),
		cost: 18,
		cooldown: 55,
		damage: 10,
		tileDmg: [3, 3, 0],
		speed: 0.2,
		cluster: 8,
		price: 45,
	},
	{
		...shell,
		emoji: '🪃',
		name: t2('Ricochet'),
		help: t2('Bounces off walls three times. Cannot dig.'),
		cost: 7,
		cooldown: 24,
		damage: 9,
		tileDmg: [0, 0, 0],
		life: 160,
		bounce: 3,
		price: 30,
	},
	{
		...shell,
		emoji: '🪭',
		name: t2('Shotgun'),
		help: t2('Six pellets at point-blank range.'),
		cost: 9,
		cooldown: 34,
		damage: 4.5,
		tileDmg: [1, 1, 0],
		speed: 0.26,
		life: 16,
		shots: 6,
		spread: 5,
		jitter: 3,
		price: 25,
	},
	{
		...base,
		emoji: '🔦',
		name: t2('Beam'),
		help: t2('A held beam of light that burns energy.'),
		kind: 'beam',
		cost: 0.5,
		cooldown: 0,
		damage: 0.6,
		tileDmg: [0.25, 0.15, 0],
		life: 7,
		price: 45,
	},
	{
		...base,
		emoji: '🐉',
		name: t2('Flamethrower'),
		help: t2('Sets tanks alight and burns trees down. Very short reach.'),
		kind: 'flame',
		cost: 0.55,
		cooldown: 0,
		damage: 0.45,
		tileDmg: [0.5, 0, 0],
		life: 2.3,
		price: 40,
	},
	{
		...base,
		emoji: '🪡',
		name: t2('Railgun'),
		help: t2(
			'Pierces every tank, tree and wall across the whole map. Costs most of your energy, and the recoil pins you down.'
		),
		kind: 'rail',
		cost: 70,
		cooldown: 150,
		damage: 45,
		tileDmg: [ONE_BLOW, ONE_BLOW, 0],
		recoil: 30,
		price: 120,
	},
	{
		...shell,
		emoji: '🚀',
		name: t2('Homing missile'),
		help: t2('Slow, expensive, and steers itself at the nearest enemy.'),
		cost: 22,
		cooldown: 70,
		damage: 20,
		tileDmg: [3, 3, 0],
		speed: 0.13,
		life: 150,
		homing: 3,
		splash: 0.9,
		price: 70,
	},
	{
		...base,
		emoji: '🎯',
		name: t2('Mortar'),
		help: t2('Lobs a shell over anything. It lands a fixed distance away, never closer.'),
		kind: 'mortar',
		cost: 15,
		cooldown: 60,
		damage: 22,
		tileDmg: [ONE_BLOW, ONE_BLOW, 0],
		life: 4.5,
		splash: 1.2,
		price: 50,
	},
	{
		...base,
		emoji: '🧨',
		name: t2('Mine'),
		help: t2('Lay it and leave. It arms after a second and goes off under the next tank — yours too.'),
		kind: 'mine',
		cost: 12,
		cooldown: 40,
		damage: 35,
		tileDmg: [ONE_BLOW, ONE_BLOW, 0],
		splash: 1.2,
		price: 30,
	},
	{
		...base,
		emoji: '💣',
		name: t2('Bomb'),
		help: t2('Drop it and get clear: it blows up everything around it.'),
		kind: 'bomb',
		cost: 12,
		cooldown: 40,
		damage: 40,
		tileDmg: [ONE_BLOW, ONE_BLOW, 0],
		splash: 1.6,
		price: 30,
	},
	{
		...base,
		emoji: '🪓',
		name: t2('Axe'),
		help: t2('Swing instead of shoot. Fells a tree in one blow.'),
		kind: 'melee',
		cost: 3,
		cooldown: 22,
		damage: 14,
		tileDmg: [ONE_BLOW, 2, 0],
		price: 15,
	},
	{
		...base,
		emoji: '🔨',
		name: t2('Hammer'),
		help: t2('Swing instead of shoot. Smashes a brick wall in one blow.'),
		kind: 'melee',
		cost: 5,
		cooldown: 32,
		damage: 20,
		tileDmg: [2, ONE_BLOW, 0],
		price: 15,
	},
	{
		...base,
		emoji: '⛏️',
		name: t2('Drill axe'),
		help: t2('Hold to keep drilling whatever is in front: rock included, and tanks too.'),
		kind: 'drill',
		cost: 0.12,
		cooldown: 0,
		damage: 0.7,
		tileDmg: [0.35, 0.35, 0.5],
		price: 25,
	},
	{
		...base,
		emoji: '🗜️',
		name: t2('Claw'),
		help: t2('Picks up a rock; fire again to throw it.'),
		kind: 'claw',
		cost: 4,
		cooldown: 28,
		damage: 12,
		tileDmg: [0, 0, 0],
		price: 20,
	},
	{
		...shell,
		emoji: '☢️',
		name: t2('Nuke shell'),
		help: t2(
			'Flattens everything near where it lands, rock and owner included. Needs almost a full tank of energy, and the recoil freezes you.'
		),
		cost: 95,
		cooldown: 300,
		damage: 60,
		tileDmg: [ONE_BLOW, ONE_BLOW, ONE_BLOW],
		speed: 0.12,
		life: 120,
		splash: 2.6,
		recoil: 75,
		price: 180,
	},
	{
		...base,
		emoji: '🌈',
		name: t2('Super aurora cannon'),
		help: t2(
			'Hold to pour out a pillar of light across the whole arena, through every block. 100 rounds, gone in seconds — and so is the gun.'
		),
		kind: 'aurora',
		cost: 0,
		cooldown: 0,
		damage: 3,
		tileDmg: [2, 2, 2],
		ammo: 100,
		price: 150,
	},
	{
		...base,
		emoji: '🗡️',
		name: t2('Laser sword'),
		help: t2(
			'Forged from the axe, the hammer and the drill axe once you own all three. Clears any block in one swing, and cuts tanks deep.'
		),
		kind: 'melee',
		cost: 4,
		cooldown: 18,
		damage: 30,
		tileDmg: [ONE_BLOW, ONE_BLOW, ONE_BLOW],
		price: 0,
	},
];
export const WEAPON_COUNT = WEAPONS.length;

/** Weapons that only come from a shop, a turret or the middle of a mud pit. */
export const PREMIUM_WEAPONS: readonly number[] = [
	Weapon.rail,
	Weapon.nuke,
	Weapon.missile,
	Weapon.cluster,
	Weapon.aurora,
];

/** The three tools that, owned together, become the laser sword. */
export const SWORD_PARTS: readonly number[] = [Weapon.axe, Weapon.hammer, Weapon.drillAxe];
/** Weapons never found or sold: they are made from others. */
export const MADE_WEAPONS: readonly number[] = [Weapon.laserSword];
/** Aurora rounds spent per frame of holding the trigger: 100 rounds last 200 frames. */
export const AURORA_DRAIN = 0.5;

/**
 * The cannon, upgraded. Level 1: hold the trigger to charge, let go to fire a stronger shell.
 * Level 2: keep holding for a second stage — a giant shell that keeps going through whatever it
 * breaks, up to `pierce` things. `frames` is how long the trigger must be held for the stage.
 */
export const CANNON_MAX = 2;
export const CHARGED_SHOTS: readonly {
	frames: number;
	cost: number;
	damage: number;
	tileDmg: readonly [number, number, number];
	speed: number;
	pierce: number;
}[] = [
	{ frames: 35, cost: 10, damage: 22, tileDmg: [4, 4, 0], speed: 0.28, pierce: 0 },
	{ frames: 95, cost: 22, damage: 45, tileDmg: [ONE_BLOW, ONE_BLOW, ONE_BLOW], speed: 0.2, pierce: 3 },
];

/**
 * How a tyre reads the move stick. `tank`: left / right turn the hull, up / down drive it
 * forward and back. `direct`: the tank goes where the stick points.
 */
export type Steering = 'tank' | 'direct';
/** What the dash button does on this tyre. */
export type DashKind = 'lunge' | 'nitro' | 'hop' | 'boost' | 'charge';

export type TireDef = {
	emoji: string;
	name: string;
	help: string;
	steering: Steering;
	speed: number;
	/** Hull turn rate in headings per frame (tank steering). */
	turn: number;
	/** Speed gained per frame; 0 = full speed at once. */
	accel: number;
	water: boolean;
	/** Share of its speed it keeps in mud. */
	mud: number;
	/** Share of every hit that gets through the hull. */
	armor: number;
	/** Damage per frame to every enemy it drives through. */
	ram: number;
	dash: DashKind;
	dashCd: number;
	price: number;
};

export const Tire = { wheels: 0, treads: 1, racing: 2, legs: 3, hover: 4, spiked: 5 } as const;

const tyre = { turn: 0, accel: 0, water: false, mud: 0.4, armor: 1, ram: 0 } as const;

export const TIRES: readonly TireDef[] = [
	{
		...tyre,
		emoji: '🛞',
		name: t2('Wheels'),
		help: t2(
			'Four round wheels: drive straight in any direction. Dash: a lunge two cells the way you are driving.'
		),
		steering: 'direct',
		speed: 0.055,
		dash: 'lunge',
		dashCd: 120,
		price: 0,
	},
	{
		...tyre,
		emoji: '⚙️',
		name: t2('Treads'),
		help: t2(
			'Armoured: every hit does a quarter less, and mud only slows it to 80%. Left and right turn the tank. Dash: a lunge two cells forward.'
		),
		steering: 'tank',
		speed: 0.055,
		turn: 4,
		mud: 0.8,
		armor: 0.75,
		dash: 'lunge',
		dashCd: 120,
		price: 40,
	},
	{
		...tyre,
		emoji: '🏎️',
		name: t2('Racing tyres'),
		help: t2('Turns slowly, builds up to a very high speed in a straight line. Dash: nitro.'),
		steering: 'tank',
		speed: 0.11,
		turn: 1.6,
		accel: 0.0025,
		dash: 'nitro',
		dashCd: 240,
		price: 45,
	},
	{
		...tyre,
		emoji: '🦘',
		name: t2('Spring legs'),
		help: t2('Slow on foot. Dash: jump two cells, over anything, if the landing spot is clear.'),
		steering: 'direct',
		speed: 0.042,
		dash: 'hop',
		dashCd: 150,
		price: 45,
	},
	{
		...tyre,
		emoji: '🛸',
		name: t2('Hover skirt'),
		help: t2('Drifts like on ice, but crosses water and mud. Dash: a burst of thrust.'),
		steering: 'direct',
		speed: 0.065,
		accel: 0.0035,
		water: true,
		mud: 1,
		dash: 'boost',
		dashCd: 150,
		price: 50,
	},
	{
		...tyre,
		emoji: '🦔',
		name: t2('Spiked treads'),
		help: t2('Run enemies over to hurt them. Left and right turn the tank. Dash: a ramming charge.'),
		steering: 'tank',
		speed: 0.05,
		turn: 3.5,
		ram: 0.5,
		dash: 'charge',
		dashCd: 180,
		price: 60,
	},
];
export const TIRE_COUNT = TIRES.length;

// **tuning** — dashes
export const LUNGE_SPEED = 0.2;
export const LUNGE_FRAMES = 10;
export const NITRO_FRAMES = 70;
export const NITRO_BOOST = 1.7;
export const HOP_CELLS = 2;
export const HOP_FRAMES = 26;
export const BOOST_SPEED = 0.17;
export const CHARGE_SPEED = 0.16;
export const CHARGE_FRAMES = 18;
export const CHARGE_DAMAGE = 20;

//items=========================================================================

export type ItemDef = {
	emoji: string;
	name: string;
	/** What the item does, for the shop sign and the how-to-play page. */
	help: string;
	price: number;
	/** Coins and gems: what it is worth. */
	money?: number;
	weapon?: number;
	tire?: number;
};

export const Item = {
	none: 0,
	coin: 1,
	cash: 2,
	bag: 3,
	gem: 4,
	heart: 5,
	battery: 6,
	supply: 7,
	regenUp: 8,
	mpUp: 9,
	hpUp: 10,
	cannonUp: 11,
} as const;

const BASIC_ITEMS: readonly ItemDef[] = [
	{ emoji: '', name: '', help: '', price: 0 },
	{ emoji: '🪙', name: t2('Coin'), help: t2('1 coin.'), price: 0, money: 1 },
	{ emoji: '💵', name: t2('Banknote'), help: t2('5 coins.'), price: 0, money: 5 },
	{ emoji: '💰', name: t2('Money bag'), help: t2('15 coins.'), price: 0, money: 15 },
	{ emoji: '💎', name: t2('Gem'), help: t2('40 coins.'), price: 0, money: 40 },
	{ emoji: '❤️', name: t2('Repair kit'), help: t2('Restores HP.'), price: 12 },
	{ emoji: '🔋', name: t2('Battery'), help: t2('Refills energy.'), price: 8 },
	{ emoji: '📦', name: t2('Supply crate'), help: t2('Restores special supply.'), price: 15 },
	{ emoji: '⚡', name: t2('Generator'), help: t2('Energy recovers faster, permanently.'), price: 30 },
	{ emoji: '🧪', name: t2('Energy tank'), help: t2('More maximum energy, permanently.'), price: 25 },
	{ emoji: '💗', name: t2('Armour plate'), help: t2('More maximum HP, permanently.'), price: 25 },
	{
		emoji: '🔧',
		name: t2('Cannon upgrade'),
		help: t2(
			'Your cannon learns to charge: hold, then let go. A second upgrade adds a giant shell that breaks through three things.'
		),
		price: 35,
	},
];

/** The item that grants weapon `w` (there is none for the cannon). */
export function weaponItem(w: number): number {
	return BASIC_ITEMS.length + w - 1;
}

/** The item that grants tyre `k` (there is none for the wheels every tank starts on). */
export function tireItem(k: number): number {
	return BASIC_ITEMS.length + WEAPON_COUNT - 1 + k - 1;
}

export const ITEMS: readonly ItemDef[] = [
	...BASIC_ITEMS,
	...WEAPONS.slice(1).map((w, k) => ({ emoji: w.emoji, name: w.name, help: w.help, price: w.price, weapon: k + 1 })),
	...TIRES.slice(1).map((r, k) => ({ emoji: r.emoji, name: r.name, help: r.help, price: r.price, tire: k + 1 })),
];

/**
 * A name for each item that stays the same when gear is added or removed. A saved level stores
 * these, because an item's number is only its place in `ITEMS`.
 */
const ITEM_KEYS: readonly string[] = [
	...Object.keys(Item),
	...Object.keys(Weapon)
		.slice(1)
		.map((k) => `w.${k}`),
	...Object.keys(Tire)
		.slice(1)
		.map((k) => `t.${k}`),
];

export function itemKey(item: number): string {
	return item > Item.none ? (ITEM_KEYS[item] ?? '') : '';
}

/** `Item.none` for a key this build does not know. */
export function itemOfKey(key: string): number {
	return Math.max(Item.none, ITEM_KEYS.indexOf(key));
}
