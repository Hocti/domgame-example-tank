// Everything a tank can hold or pick up: what each thing is and does. How strong, how fast and
// how dear it is comes from `assets/tuning/weapons.csv`, `tires.csv` and `items.csv`
// (`tuning.ts`), read at start and again on F5 — so read a def's numbers where they are used,
// never into a copy of your own.
//
// Weapons are sidegrades of each other, except the cannon every tank starts with, which is the
// weakest. The very strong ones are **special weapons** (`WeaponDef.special`): one sits in a
// tank's special slot, has its own trigger, costs no energy, and is gone when its rounds are spent.
import { t2 } from '../i18n';

export const Weapon = {
	cannon: 0,
	twin: 1,
	triple: 2,
	burst: 3,
	gatling: 4,
	cluster: 5,
	ricochet: 6,
	shotgun: 7,
	beam: 8,
	flame: 9,
	rail: 10,
	missile: 11,
	rockets: 12,
	mortar: 13,
	c4: 14,
	bomb: 15,
	axe: 16,
	hammer: 17,
	drillAxe: 18,
	claw: 19,
	nuke: 20,
	aurora: 21,
	laserSword: 22,
	money: 23,
} as const;

export type WeaponKey = keyof typeof Weapon;

export type WeaponKind =
	'shell' | 'beam' | 'flame' | 'rail' | 'melee' | 'drill' | 'claw' | 'bomb' | 'c4' | 'mortar' | 'aurora' | 'money';

/** What a weapon is. How it performs is `WeaponStats`. */
type WeaponLook = {
	emoji: string;
	name: string;
	help: string;
	kind: WeaponKind;
};

/** One row of `weapons.csv` — the file's header comment says what each column means. */
export type WeaponStats = {
	/** Goes in the special slot rather than among the weapons; a shell, a rail or an aurora. */
	special: boolean;
	/** The rounds a special weapon comes with; the slot is empty again once they are spent. */
	ammo: number;
	/** Energy per shot, or per frame for the held weapons (beam, flame, drill). */
	cost: number;
	cooldown: number;
	/** Damage to a tank or a turret per hit, or per frame for the held weapons. */
	damage: number;
	/** Damage to tree / brick / rock. */
	tileDmg: [number, number, number];
	speed: number;
	/** Speed a shell gains per frame, up to `MAX_SHELL_SPEED`. */
	accel: number;
	/** Frames a shell flies; for a beam, flame or mortar its reach in tiles. */
	life: number;
	shots: number;
	/** Headings between neighbouring shots of one volley. */
	spread: number;
	/** Shells each shot of a volley is made of, scattered by `jitter`. */
	pellets: number;
	/** Shells side by side, this far apart, instead of a fan. */
	parallel: number;
	/** Random headings either way, drawn from the match seed. */
	jitter: number;
	/** The same volley also goes straight backwards. */
	back: boolean;
	/**
	 * Shells in a burst, fired `burstGap` frames apart; the cooldown starts after the last. A
	 * special weapon's burst is the volleys one round fires.
	 */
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
	stun: number;
	/** Tiles each shell pushes the tank back the other way. */
	recoil: number;
	price: number;
};

export type WeaponDef = WeaponLook & WeaponStats;

const WEAPON_LOOKS: Record<WeaponKey, WeaponLook> = {
	cannon: {
		emoji: '🔹',
		name: t2('Cannon'),
		help: t2('Weak shells. Every shot costs energy, which comes back with time.'),
		kind: 'shell',
	},
	twin: {
		emoji: '♊',
		name: t2('Twin cannon'),
		help: t2('One shell forward and one straight back: no recoil.'),
		kind: 'shell',
	},
	triple: {
		emoji: '🔱',
		name: t2('Triple shot'),
		help: t2('Three shells in a fan.'),
		kind: 'shell',
	},
	burst: {
		emoji: '🎇',
		name: t2('Burst'),
		help: t2('Five fast shells, then a long reload.'),
		kind: 'shell',
	},
	gatling: {
		emoji: '🔫',
		name: t2('Gatling'),
		help: t2(
			'Special weapon, 120 rounds. Hold for a stream of small, wild shells at short range; the recoil shoves you back hard.'
		),
		kind: 'shell',
	},
	cluster: {
		emoji: '🎆',
		name: t2('Cluster shell'),
		help: t2('Bursts into shrapnel wherever it lands.'),
		kind: 'shell',
	},
	ricochet: {
		emoji: '🪃',
		name: t2('Ricochet'),
		help: t2('Bounces off walls three times. Cannot dig.'),
		kind: 'shell',
	},
	shotgun: {
		emoji: '🪭',
		name: t2('Shotgun'),
		help: t2('The triple shot made stronger: three pellets each way, three ways, at short range.'),
		kind: 'shell',
	},
	beam: {
		emoji: '🔦',
		name: t2('Beam'),
		help: t2('A held beam of light that burns energy.'),
		kind: 'beam',
	},
	flame: {
		emoji: '🐉',
		name: t2('Flamethrower'),
		help: t2('Sets tanks alight and burns trees down. Short reach.'),
		kind: 'flame',
	},
	rail: {
		emoji: '🪡',
		name: t2('Railgun'),
		help: t2(
			'Special weapon, 3 rounds. Pierces every tank, tree and wall across the whole map; the recoil pins you down.'
		),
		kind: 'rail',
	},
	missile: {
		emoji: '🚀',
		name: t2('Homing missile'),
		help: t2('Special weapon, 4 rounds. Slow, and steers itself at the nearest enemy.'),
		kind: 'shell',
	},
	rockets: {
		emoji: '🌠',
		name: t2('Rocket pod'),
		help: t2(
			'Special weapon every tank starts with, 3 rounds. Each round fires four rockets one after another; they speed up as they fly and blow up on what they hit.'
		),
		kind: 'shell',
	},
	mortar: {
		emoji: '🎯',
		name: t2('Mortar'),
		help: t2('Lobs a shell over anything. It lands a fixed distance away, never closer.'),
		kind: 'mortar',
	},
	c4: {
		emoji: '🧨',
		name: t2('C4'),
		help: t2('Fire once to plant the charge, fire again to set it off — wherever you are by then.'),
		kind: 'c4',
	},
	bomb: {
		emoji: '💣',
		name: t2('Bomb'),
		help: t2('Drop it and get clear: it blows up everything around it. Up to four at once.'),
		kind: 'bomb',
	},
	axe: {
		emoji: '🪓',
		name: t2('Axe'),
		help: t2('Swung by itself when you fire at a tree or at an enemy right in front. Fells a tree in one blow.'),
		kind: 'melee',
	},
	hammer: {
		emoji: '🔨',
		name: t2('Hammer'),
		help: t2(
			'Swung by itself when you fire at a brick wall or at an enemy right in front. Smashes a wall in one blow.'
		),
		kind: 'melee',
	},
	drillAxe: {
		emoji: '⛏️',
		name: t2('Drill axe'),
		help: t2('Drills by itself while you fire at a block or an enemy right in front: rock included.'),
		kind: 'drill',
	},
	claw: {
		emoji: '🗜️',
		name: t2('Claw'),
		help: t2('Picks up a rock — fire again to throw it — or takes the item one cell ahead, even across water.'),
		kind: 'claw',
	},
	nuke: {
		emoji: '☢️',
		name: t2('Nuke shell'),
		help: t2(
			'Special weapon, 1 round. Flattens everything near where it lands, rock and owner included; the recoil freezes you.'
		),
		kind: 'shell',
	},
	aurora: {
		emoji: '🌈',
		name: t2('Super aurora cannon'),
		help: t2(
			'Special weapon, 100 rounds, gone in seconds. Hold to pour out a pillar of light across the whole arena, through every block.'
		),
		kind: 'aurora',
	},
	laserSword: {
		emoji: '🗡️',
		name: t2('Laser sword'),
		help: t2(
			'Forged from the axe, the hammer and the drill axe once you own all three. Clears any block in one swing, and cuts tanks deep.'
		),
		kind: 'melee',
	},
	money: {
		emoji: '💸',
		name: t2('Money cannon'),
		help: t2('Every shot costs 5 coins and hits for a fifth of all the coins you carry. No coins, no shot.'),
		kind: 'money',
	},
};

export const WEAPON_KEYS = Object.keys(Weapon) as WeaponKey[];

/** Placeholder numbers until `tuning.ts` has read `weapons.csv`. */
function unset(): WeaponStats {
	return {
		special: false,
		ammo: 0,
		cost: 0,
		cooldown: 0,
		damage: 0,
		tileDmg: [0, 0, 0],
		speed: 0,
		accel: 0,
		life: 0,
		shots: 1,
		spread: 0,
		pellets: 1,
		parallel: 0,
		jitter: 0,
		back: false,
		burst: 1,
		burstGap: 0,
		bounce: 0,
		cluster: 0,
		homing: 0,
		splash: 0,
		stun: 0,
		recoil: 0,
		price: 0,
	};
}

export const WEAPONS: readonly WeaponDef[] = WEAPON_KEYS.map((k) => ({ ...WEAPON_LOOKS[k], ...unset() }));
export const WEAPON_COUNT = WEAPONS.length;

export function isSpecial(w: number): boolean {
	return WEAPONS[w]!.special;
}

/**
 * A blow weapon — the axe, the hammer, the drill axe, the laser sword. Never held: the tank
 * swings the best one it owns by itself, up against a block or an enemy (`weapons.ts`'s `toolFor`).
 */
export function isTool(w: number): boolean {
	const kind = WEAPONS[w]!.kind;
	return kind === 'melee' || kind === 'drill';
}

/** A weapon the player can hold, cycle to and tap: anything but a tool or a special weapon. */
export function isHeld(w: number): boolean {
	return !isTool(w) && !isSpecial(w);
}

/** What the special slot holds at the start of every life. */
export const STARTING_SPECIAL = Weapon.rockets;

/** What an empty special slot shows, on the HUD and on the touch button. */
export const NO_SPECIAL = '🌟';

/** Weapons that only come from a shop, a turret or the middle of a mud pit. */
export const PREMIUM_WEAPONS: readonly number[] = [
	Weapon.rail,
	Weapon.nuke,
	Weapon.missile,
	Weapon.gatling,
	Weapon.cluster,
	Weapon.aurora,
	Weapon.money,
];

/** The three tools that, owned together, become the laser sword. */
export const SWORD_PARTS: readonly number[] = [Weapon.axe, Weapon.hammer, Weapon.drillAxe];
/** Weapons never found or sold: made from others, or every tank's from the start. */
export const MADE_WEAPONS: readonly number[] = [Weapon.laserSword, STARTING_SPECIAL];
/**
 * The cannon, upgraded: the `cannon+1`, `cannon+2`… rows of `weapons.csv`. Level 1: hold the
 * trigger to charge, let go to fire a stronger shell. Level 2: keep holding for a second stage —
 * a giant shell that keeps going through whatever it breaks, up to `pierce` things. `frames` is
 * how long the trigger must be held for the stage. How many upgrades a tank may take is the
 * `cannonUp` row's `max` in `items.csv`.
 */
export type ChargedShot = {
	frames: number;
	cost: number;
	damage: number;
	tileDmg: [number, number, number];
	speed: number;
	pierce: number;
	stun: number;
	recoil: number;
};
export const CHARGED_SHOTS: ChargedShot[] = [];

/**
 * How a tyre gets going the way the stick points. `tank`: the hull turns toward it at the
 * tyre's own rate, and drives once it is roughly facing that way. `direct`: it goes at once.
 */
export type Steering = 'tank' | 'direct';
/** What the dash button does on this tyre. */
export type DashKind = 'lunge' | 'nitro' | 'hop' | 'boost' | 'charge';

type TireLook = {
	emoji: string;
	name: string;
	help: string;
	steering: Steering;
	dash: DashKind;
};

/** One row of `tires.csv`. */
export type TireStats = {
	speed: number;
	/** Headings the hull turns per frame toward the way the stick points (tank steering). */
	turn: number;
	/** Speed gained per frame; 0 = full speed at once. */
	accel: number;
	water: boolean;
	/** Share of its speed it keeps in mud. */
	mud: number;
	/** Headings per frame its momentum swings round toward the hull; 0 = it always goes the way the hull faces. Under `turn`, it drifts. */
	grip: number;
	/** Share of every hit that gets through the tyre's plating. */
	damageTaken: number;
	/** Damage per frame to every enemy it drives through. */
	ram: number;
	dashCd: number;
	price: number;
};

export type TireDef = TireLook & TireStats;

export const Tire = { wheels: 0, treads: 1, racing: 2, legs: 3, hover: 4, spiked: 5 } as const;
export type TireKey = keyof typeof Tire;
export const TIRE_KEYS = Object.keys(Tire) as TireKey[];

const TIRE_LOOKS: Record<TireKey, TireLook> = {
	wheels: {
		emoji: '🛞',
		name: t2('Wheels'),
		help: t2(
			'Four round wheels: drive straight in any direction. Dash: a lunge two cells the way you are driving.'
		),
		steering: 'direct',
		dash: 'lunge',
	},
	treads: {
		emoji: '⚙️',
		name: t2('Treads'),
		help: t2(
			'Plated: every hit does a quarter less, and mud only slows it to 80%. The hull turns to face the way you steer. Dash: a lunge two cells forward.'
		),
		steering: 'tank',
		dash: 'lunge',
	},
	racing: {
		emoji: '🏎️',
		name: t2('Racing tyres'),
		help: t2('Builds up to a very high speed, and slides sideways through every turn. Dash: nitro.'),
		steering: 'tank',
		dash: 'nitro',
	},
	legs: {
		emoji: '🦘',
		name: t2('Spring legs'),
		help: t2('Slow on foot. Dash: jump two cells, over anything, if the landing spot is clear.'),
		steering: 'direct',
		dash: 'hop',
	},
	hover: {
		emoji: '🛸',
		name: t2('Hover skirt'),
		help: t2('Drifts like on ice, but crosses water and mud. Dash: a burst of thrust.'),
		steering: 'direct',
		dash: 'boost',
	},
	spiked: {
		emoji: '🦔',
		name: t2('Spiked treads'),
		help: t2('Run enemies over to hurt them. The hull turns to face the way you steer. Dash: a ramming charge.'),
		steering: 'tank',
		dash: 'charge',
	},
};

export const TIRES: readonly TireDef[] = TIRE_KEYS.map((k) => ({
	...TIRE_LOOKS[k],
	speed: 0,
	turn: 0,
	accel: 0,
	water: false,
	mud: 0,
	grip: 0,
	damageTaken: 1,
	ram: 0,
	dashCd: 0,
	price: 0,
}));
export const TIRE_COUNT = TIRES.length;

//items=========================================================================

/** What an item is. */
type ItemLook = {
	emoji: string;
	name: string;
	/** What the item does, for the shop sign and the how-to-play page. */
	help: string;
};

/** One row of `items.csv`; a weapon's or a tyre's item is priced in that file instead. */
export type ItemStats = {
	price: number;
	/** Coins and gems: what it is worth. */
	money: number;
	/** What one pick-up gives: HP, an upgrade's gain, a boost's multiplier. */
	amount: number;
	/** How long a timed boost lasts. */
	frames: number;
	/** How many of this upgrade one tank can stack; 0 = no limit. */
	max: number;
};

export type ItemDef = ItemLook & ItemStats & { weapon?: number; tire?: number };

export const Item = {
	none: 0,
	coin: 1,
	cash: 2,
	bag: 3,
	gem: 4,
	heart: 5,
	battery: 6,
	regenUp: 7,
	mpUp: 8,
	hpUp: 9,
	cannonUp: 10,
	power: 11,
	haste: 12,
	barrier: 13,
	atkUp: 14,
	armorUp: 15,
} as const;
export type ItemKey = keyof typeof Item;

const BASIC_LOOKS: readonly ItemLook[] = [
	{ emoji: '', name: '', help: '' },
	{ emoji: '🪙', name: t2('Coin'), help: t2('1 coin.') },
	{ emoji: '💵', name: t2('Banknote'), help: t2('5 coins.') },
	{ emoji: '💰', name: t2('Money bag'), help: t2('15 coins.') },
	{ emoji: '💎', name: t2('Gem'), help: t2('40 coins.') },
	{ emoji: '❤️', name: t2('Repair kit'), help: t2('Restores HP.') },
	{ emoji: '🔋', name: t2('Battery'), help: t2('Refills energy.') },
	{ emoji: '⚡', name: t2('Generator'), help: t2('Energy recovers faster, permanently.') },
	{ emoji: '🧪', name: t2('Energy tank'), help: t2('More maximum energy, permanently.') },
	{ emoji: '💗', name: t2('Reinforced hull'), help: t2('More maximum HP, permanently.') },
	{
		emoji: '🔧',
		name: t2('Cannon upgrade'),
		help: t2(
			'Your cannon learns to charge: hold, then let go. A second upgrade adds a giant shell that breaks through three things.'
		),
	},
	{ emoji: '💪', name: t2('Overdrive'), help: t2('Double damage for 10 seconds.') },
	{ emoji: '👟', name: t2('Turbo'), help: t2('Half as fast again for 10 seconds.') },
	{ emoji: '🛡️', name: t2('Barrier'), help: t2('Nothing can hurt you for 6 seconds.') },
	{ emoji: '🎖️', name: t2('Attack upgrade'), help: t2('Every hit you land does more damage, permanently.') },
	{ emoji: '🪖', name: t2('Armour plating'), help: t2('More maximum armour, permanently.') },
];
export const ITEM_KEYS_BASIC = Object.keys(Item) as ItemKey[];

const noStats = (): ItemStats => ({ price: 0, money: 0, amount: 0, frames: 0, max: 0 });

/** The item that grants weapon `w` (there is none for the cannon). */
export function weaponItem(w: number): number {
	return BASIC_LOOKS.length + w - 1;
}

/** The item that grants tyre `k` (there is none for the wheels every tank starts on). */
export function tireItem(k: number): number {
	return BASIC_LOOKS.length + WEAPON_COUNT - 1 + k - 1;
}

/** Every item. A weapon's or a tyre's item takes its price from that weapon or tyre (`tuning.ts`). */
export const ITEMS: readonly ItemDef[] = [
	...BASIC_LOOKS.map((look) => ({ ...look, ...noStats() })),
	...WEAPONS.slice(1).map((w, k) => ({ emoji: w.emoji, name: w.name, help: w.help, ...noStats(), weapon: k + 1 })),
	...TIRES.slice(1).map((r, k) => ({ emoji: r.emoji, name: r.name, help: r.help, ...noStats(), tire: k + 1 })),
];

/**
 * A name for each item that stays the same when gear is added or removed. A saved level stores
 * these, because an item's number is only its place in `ITEMS`.
 */
const ITEM_KEYS: readonly string[] = [
	...ITEM_KEYS_BASIC,
	...Object.keys(Weapon)
		.slice(1)
		.map((k) => `w.${k}`),
	...Object.keys(Tire)
		.slice(1)
		.map((k) => `t.${k}`),
];

/** What kind of lasting gear an item is — the colour of its frame on the field. '' for coins, repairs and timed boosts. */
export type GearKind = 'weapon' | 'special' | 'tire' | 'upgrade' | '';
const UPGRADES: readonly number[] = [Item.regenUp, Item.mpUp, Item.hpUp, Item.cannonUp, Item.atkUp, Item.armorUp];
export function gearKind(item: number): GearKind {
	const def = ITEMS[item];
	if (!def) return '';
	if (def.weapon !== undefined) return isSpecial(def.weapon) ? 'special' : 'weapon';
	if (def.tire !== undefined) return 'tire';
	return UPGRADES.includes(item) ? 'upgrade' : '';
}

export function itemKey(item: number): string {
	return item > Item.none ? (ITEM_KEYS[item] ?? '') : '';
}

/** `Item.none` for a key this build does not know. */
export function itemOfKey(key: string): number {
	return Math.max(Item.none, ITEM_KEYS.indexOf(key));
}
