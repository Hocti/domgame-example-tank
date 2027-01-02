// Everything a tank can hold or pick up: what each thing is and does. How strong, how fast and
// how dear it is comes from `assets/tuning/weapons.csv`, `tires.csv` and `items.csv`
// (`tuning.ts`), read at start and again on F5 — so read a def's numbers where they are used,
// never into a copy of your own.
//
// Weapons are sidegrades of each other, except the cannon every tank starts with, which is the
// weakest. The very strong ones are **special weapons** (`slot` special): one sits in a
// tank's special slot, has its own trigger, costs no energy, and is gone when its rounds are spent.
import { t2 } from '../i18n';

export const Weapon = {
	cannon: 0,
	burst: 1,
	gatling: 2,
	ricochet: 3,
	shotgun: 4,
	beam: 5,
	flame: 6,
	rail: 7,
	missile: 8,
	rockets: 9,
	mortar: 10,
	c4: 11,
	bomb: 12,
	axe: 13,
	hammer: 14,
	drillAxe: 15,
	nuke: 16,
	aurora: 17,
	laserSword: 18,
	money: 19,
	rocket: 20,
} as const;

export type WeaponKey = keyof typeof Weapon;

export type WeaponKind =
	'shell' | 'beam' | 'flame' | 'rail' | 'melee' | 'drill' | 'bomb' | 'c4' | 'mortar' | 'rocket' | 'aurora' | 'money';

/**
 * Where a weapon goes (`weapons.csv`'s `slot`). `attack`: among the weapons in hand, fired with
 * fire for energy. `special`: the special slot — its own trigger, rounds instead of energy.
 * `melee`: a blow weapon, never held, swung by itself up close (`weapons.ts`'s `toolFor`).
 * `bomb`: the bomb slot — its own button, one at a time (a new one replaces it), paid in energy.
 */
export type WeaponSlot = 'attack' | 'special' | 'melee' | 'bomb';
export const WEAPON_SLOTS: readonly WeaponSlot[] = ['attack', 'special', 'melee', 'bomb'];

/** What a weapon is. How it performs is `WeaponStats`. */
type WeaponLook = {
	name: string;
	help: string;
	kind: WeaponKind;
};

/** One row of `weapons.csv` — the file's header comment says what each column means. */
export type WeaponStats = {
	slot: WeaponSlot;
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
	/**
	 * Shells in a burst, fired `burstGap` frames apart; the cooldown starts after the last. A
	 * special weapon's burst is the volleys one round fires.
	 */
	burst: number;
	burstGap: number;
	bounce: number;
	/** Headings a missile turns toward its target per frame. */
	homing: number;
	/** Blast radius in tiles; 0 hits one thing only. A blast spares nobody — its owner included. */
	splash: number;
	/** Frames the tank cannot drive after firing. */
	stun: number;
	/** Tiles each shell pushes the tank back the other way. */
	recoil: number;
	/** A blow weapon: frames from the press to the blow landing, on top of its cooldown. */
	windup: number;
	price: number;
	campaignPrice: number;
};

/** `icon` names the weapon's picture, `assets/icons/<icon>.svg`. */
export type WeaponDef = WeaponLook & WeaponStats & { icon: string };

const WEAPON_LOOKS: Record<WeaponKey, WeaponLook> = {
	cannon: {
		name: t2('Cannon'),
		help: t2('Weak shells. Every shot costs energy, which comes back with time.'),
		kind: 'shell',
	},
	burst: {
		name: t2('Burst'),
		help: t2('Five fast shells, then a long reload.'),
		kind: 'shell',
	},
	gatling: {
		name: t2('Gatling'),
		help: t2(
			'Special weapon, 120 rounds. Hold for a stream of small, wild shells at short range; the recoil shoves you back hard.'
		),
		kind: 'shell',
	},
	ricochet: {
		name: t2('Ricochet'),
		help: t2('Bounces off walls three times. Cannot dig.'),
		kind: 'shell',
	},
	shotgun: {
		name: t2('Shotgun'),
		help: t2('Three pellets each way, three ways, at short range.'),
		kind: 'shell',
	},
	beam: {
		name: t2('Beam'),
		help: t2('A held beam that burns energy. Damage falls by 5% per tile beyond five tiles.'),
		kind: 'beam',
	},
	flame: {
		name: t2('Flamethrower'),
		help: t2('Special weapon with eight seconds of fuel. Sets tanks alight and burns trees down at short range.'),
		kind: 'flame',
	},
	rail: {
		name: t2('Railgun'),
		help: t2(
			'Special weapon, 3 rounds. Pierces every tank, tree and wall across the whole map; the recoil pins you down.'
		),
		kind: 'rail',
	},
	missile: {
		name: t2('Homing missile'),
		help: t2('Special weapon, 4 rounds. Slow, and steers itself at the nearest enemy. A shot can bring it down.'),
		kind: 'shell',
	},
	rockets: {
		name: t2('Rocket pod'),
		help: t2(
			'Special weapon every tank starts with, 3 rounds. Each round fires four rockets one after another; they speed up as they fly and blow up on what they hit.'
		),
		kind: 'shell',
	},
	mortar: {
		name: t2('Mortar'),
		help: t2(
			'Bomb button: lobs a shell over anything. It lands a fixed distance away, never closer. Costs energy.'
		),
		kind: 'mortar',
	},
	c4: {
		name: t2('C4'),
		help: t2('Bomb button once to plant the charge, again to set it off — wherever you are by then. Costs energy.'),
		kind: 'c4',
	},
	bomb: {
		name: t2('Bomb'),
		help: t2(
			'Bomb button: drop it and get clear — it blows up everything around it. Up to four at once; a shot sets it off. Costs energy.'
		),
		kind: 'bomb',
	},
	axe: {
		name: t2('Axe'),
		help: t2('Swung by itself when you fire at a tree or at an enemy right in front. Fells a tree in one blow.'),
		kind: 'melee',
	},
	hammer: {
		name: t2('Hammer'),
		help: t2(
			'Swung by itself when you fire at a brick wall or at an enemy right in front. Smashes a wall in one blow.'
		),
		kind: 'melee',
	},
	drillAxe: {
		name: t2('Drill axe'),
		help: t2('Drills by itself while you fire at a block or an enemy right in front: rock included.'),
		kind: 'drill',
	},
	nuke: {
		name: t2('Nuke shell'),
		help: t2(
			'Special weapon, 2 rounds. Flattens terrain and leaves a glowing blast zone that deals 100 damage per second for three seconds.'
		),
		kind: 'shell',
	},
	aurora: {
		name: t2('Super aurora cannon'),
		help: t2(
			'Special weapon, 100 rounds, gone in seconds. Hold to gather light, then a pillar pours out and burns through one block after another; it grows thicker once half is spent.'
		),
		kind: 'aurora',
	},
	laserSword: {
		name: t2('Laser sword'),
		help: t2(
			'Forged from the axe, the hammer and the drill axe once you own all three. Clears any block in one swing, and cuts tanks deep.'
		),
		kind: 'melee',
	},
	money: {
		name: t2('Money cannon'),
		help: t2(
			'Only sold in shops. Every shot costs 5 coins and hits for a fifth of all the coins you carry. No coins, no shot.'
		),
		kind: 'money',
	},
	rocket: {
		name: t2('Rocket'),
		help: t2('Fires a single rocket that accelerates and explodes on impact. Costs energy.'),
		kind: 'rocket',
	},
};

export const WEAPON_KEYS = Object.keys(Weapon) as WeaponKey[];

/** Placeholder numbers until `tuning.ts` has read `weapons.csv`. */
function unset(): WeaponStats {
	return {
		slot: 'attack',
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
		burst: 1,
		burstGap: 0,
		bounce: 0,
		homing: 0,
		splash: 0,
		stun: 0,
		recoil: 0,
		windup: 0,
		price: 0,
		campaignPrice: 0,
	};
}

export const WEAPONS: readonly WeaponDef[] = WEAPON_KEYS.map((k) => ({
	...WEAPON_LOOKS[k],
	...unset(),
	icon: `w-${k}`,
}));
export const WEAPON_COUNT = WEAPONS.length;

export function isSpecial(w: number): boolean {
	return WEAPONS[w]!.slot === 'special';
}

/**
 * A blow weapon (`melee` slot) — the axe, the hammer, the drill axe, the laser sword. Never held:
 * the tank swings the best one it owns by itself, up against a block or an enemy (`weapons.ts`'s `toolFor`).
 */
export function isTool(w: number): boolean {
	return WEAPONS[w]!.slot === 'melee';
}

/** A weapon of the bomb slot — the bomb, C4, the mortar: its own button, one at a time. */
export function isBomb(w: number): boolean {
	return WEAPONS[w]!.slot === 'bomb';
}

/** A weapon the player can hold, cycle to and tap: the `attack` slot. */
export function isHeld(w: number): boolean {
	return WEAPONS[w]!.slot === 'attack';
}

/** What the special slot holds at the start of every life. */
export const STARTING_SPECIAL = Weapon.rockets;

/** The picture of an empty special slot, on the HUD and on the touch button. */
export const NO_SPECIAL = 'ui-noSpecial';
/** The picture of an empty bomb slot. */
export const NO_BOMB = 'ui-noBomb';

/** Premium weapons stocked by shops and hidden inside turrets. */
export const PREMIUM_WEAPONS: readonly number[] = [
	Weapon.rail,
	Weapon.nuke,
	Weapon.missile,
	Weapon.gatling,
	Weapon.aurora,
];

/** Weapons initially available only from shops. Versus wrecks can drop them. */
export const SHOP_ONLY: readonly number[] = [Weapon.money];

/** The three tools that, owned together, become the laser sword. */
export const SWORD_PARTS: readonly number[] = [Weapon.axe, Weapon.hammer, Weapon.drillAxe];
/** Weapons never found or sold: made from others, or every tank's from the start. */
export const MADE_WEAPONS: readonly number[] = [Weapon.laserSword, STARTING_SPECIAL];
/**
 * The cannon, upgraded: the `cannon+1`, `cannon+2`… rows of `weapons.csv`. Each level unlocks
 * more idle charge. Press to fire the stored shell and hold to keep firing ordinary shells.
 * The final stage is a giant shell that pierces up to `pierce` obstacles. `frames` is the charge
 * time for the stage.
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

/** Only the final growth phase takes two piercing intervals. */
export function cannonChargeLimit(level: number): number {
	const first = CHARGED_SHOTS[0]!.frames;
	const second = CHARGED_SHOTS[1]!.frames;
	return level === 1 ? first : level === 2 ? second : second + 2 * (second - first);
}

export const GIANT_R = 0.48;

/** The muzzle preview and the fired projectile share the same radius. */
export function giantRadius(frames: number): number {
	return GIANT_R + cannonGrowth(frames) * (2.5 - GIANT_R);
}

export function cannonGrowth(frames: number): number {
	const start = cannonChargeLimit(2);
	return Math.max(0, Math.min(1, (frames - start) / (cannonChargeLimit(3) - start)));
}

/**
 * How a tyre gets going the way the stick points. `tank`: the hull turns toward it at the
 * tyre's own rate, and drives once it is roughly facing that way. `direct`: it goes at once.
 */
export type Steering = 'tank' | 'direct';
/** What the dash button does on this tyre. */
export type DashKind = 'lunge' | 'nitro' | 'hop' | 'boost' | 'charge';

type TireLook = {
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
	/** Damage per frame to every enemy it drives through. */
	ram: number;
	dashCd: number;
	price: number;
	campaignPrice: number;
};

export type TireDef = TireLook & TireStats & { icon: string };

export const Tire = { wheels: 0, racing: 1, legs: 2, hover: 3, spiked: 4 } as const;
export type TireKey = keyof typeof Tire;
export const TIRE_KEYS = Object.keys(Tire) as TireKey[];

const TIRE_LOOKS: Record<TireKey, TireLook> = {
	wheels: {
		name: t2('Wheels'),
		help: t2(
			'Four round wheels: drive straight in any direction. Dash: a lunge two cells the way you are driving.'
		),
		steering: 'direct',
		dash: 'lunge',
	},
	racing: {
		name: t2('Racing tyres'),
		help: t2('Builds up to a very high speed, and slides sideways through every turn. Dash: nitro.'),
		steering: 'tank',
		dash: 'nitro',
	},
	legs: {
		name: t2('Spring legs'),
		help: t2('Slow on foot. Dash: jump two cells, over anything, if the landing spot is clear.'),
		steering: 'direct',
		dash: 'hop',
	},
	hover: {
		name: t2('Hover skirt'),
		help: t2(
			'Drifts like on ice, but crosses water and mud. Dash: two seconds at double speed — it cannot stop, but it steers.'
		),
		steering: 'direct',
		dash: 'boost',
	},
	spiked: {
		name: t2('Spiked treads'),
		help: t2(
			'Run enemies over to hurt them. The hull turns to face the way you steer. Dash: dig in, then charge five cells with a shockwave that hits everything round you.'
		),
		steering: 'tank',
		dash: 'charge',
	},
};

export const TIRES: readonly TireDef[] = TIRE_KEYS.map((k) => ({
	...TIRE_LOOKS[k],
	icon: `t-${k}`,
	speed: 0,
	turn: 0,
	accel: 0,
	water: false,
	mud: 0,
	grip: 0,
	ram: 0,
	dashCd: 0,
	price: 0,
	campaignPrice: 0,
}));
export const TIRE_COUNT = TIRES.length;

//items=========================================================================

/** What an item is. */
type ItemLook = {
	name: string;
	/** What the item does, for the shop sign and the how-to-play page. */
	help: string;
};

/** One row of `items.csv`; a weapon's or a tyre's item is priced in that file instead. */
export type ItemStats = {
	price: number;
	campaignPrice: number;
	/** Coins and gems: what it is worth. */
	money: number;
	/** What one pick-up gives: HP, an upgrade's gain, a boost's multiplier. */
	amount: number;
	/** How long a timed boost lasts. */
	frames: number;
	/** How many of this upgrade one tank can stack; 0 = no limit. */
	max: number;
};

/** `icon` names the item's picture, `assets/icons/<icon>.svg`: a weapon's or a tyre's item shows that weapon or tyre. */
export type ItemDef = ItemLook & ItemStats & { icon: string; weapon?: number; tire?: number };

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
	crown: 16,
	twinShot: 17,
	tripleShot: 18,
} as const;
export type ItemKey = keyof typeof Item;

const BASIC_LOOKS: readonly ItemLook[] = [
	{ name: '', help: '' },
	{ name: t2('Coin'), help: t2('1 coin.') },
	{ name: t2('Banknote'), help: t2('5 coins.') },
	{ name: t2('Money bag'), help: t2('15 coins.') },
	{ name: t2('Gem'), help: t2('40 coins.') },
	{ name: t2('Repair kit'), help: t2('Restores HP.') },
	{ name: t2('Battery'), help: t2('Refills energy.') },
	{ name: t2('Generator'), help: t2('Energy recovers faster for the rest of the stage.') },
	{ name: t2('Energy tank'), help: t2('More maximum energy for the rest of the stage.') },
	{ name: t2('Reinforced hull'), help: t2('More maximum HP for the rest of the stage.') },
	{
		name: t2('Cannon upgrade'),
		help: t2(
			'Idle charge. Lv 1 hits harder. Lv 2 pierces up to 3 targets. Lv 3 grows to 5 cells wide with no extra damage.'
		),
	},
	{ name: t2('Overdrive'), help: t2('Double damage for 10 seconds.') },
	{ name: t2('Turbo'), help: t2('Half as fast again for 10 seconds.') },
	{ name: t2('Barrier'), help: t2('Nothing can hurt you for 6 seconds.') },
	{ name: t2('Attack upgrade'), help: t2('Permanent +15% damage per level. Field pickups stack up to 3 levels (+45%).') },
	{ name: t2('Armour plating'), help: t2('More maximum armour for the rest of the stage.') },
	{
		name: t2('Crown'),
		help: t2('Falls where the leader of a score match is destroyed. Picking it up is worth points.'),
	},
	{
		name: t2('Four-way shot'),
		help: t2('For 10 seconds, directional weapons fire forward, backward and to both sides.'),
	},
	{ name: t2('Triple shot'), help: t2('For 10 seconds directional weapons fire three ways at 30-degree intervals.') },
];
export const ITEM_KEYS_BASIC = Object.keys(Item) as ItemKey[];

const noStats = (): ItemStats => ({ price: 0, campaignPrice: 0, money: 0, amount: 0, frames: 0, max: 0 });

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
	...BASIC_LOOKS.map((look, k) => ({ ...look, ...noStats(), icon: k ? `i-${ITEM_KEYS_BASIC[k]}` : '' })),
	...WEAPONS.slice(1).map((w, k) => ({ icon: w.icon, name: w.name, help: w.help, ...noStats(), weapon: k + 1 })),
	...TIRES.slice(1).map((r, k) => ({ icon: r.icon, name: r.name, help: r.help, ...noStats(), tire: k + 1 })),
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

/** Items a match makes by itself: never part of a map, never painted in the editor. */
export const MADE_ITEMS: readonly number[] = [Item.crown];

/** What kind of lasting gear an item is — the colour of its frame on the field. '' for coins, repairs and timed boosts. */
export type GearKind = 'weapon' | 'special' | 'bomb' | 'tire' | 'upgrade' | '';
const UPGRADES: readonly number[] = [Item.regenUp, Item.mpUp, Item.hpUp, Item.cannonUp, Item.atkUp, Item.armorUp];
export function gearKind(item: number): GearKind {
	const def = ITEMS[item];
	if (!def) return '';
	if (def.weapon !== undefined) return isSpecial(def.weapon) ? 'special' : isBomb(def.weapon) ? 'bomb' : 'weapon';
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
