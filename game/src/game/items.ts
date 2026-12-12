// Everything a tank can hold or pick up. **tuning** — every number in this file.
import { t2 } from '../i18n';

export const Weapon = {
	cannon: 0,
	triple: 1,
	burst: 2,
	beam: 3,
	axe: 4,
	hammer: 5,
	drill: 6,
	claw: 7,
	heavy: 8,
	bomb: 9,
} as const;
export const WEAPON_COUNT = 10;

export type WeaponKind = 'shell' | 'beam' | 'melee' | 'drill' | 'claw' | 'bomb';

export type WeaponDef = {
	emoji: string;
	name: string;
	kind: WeaponKind;
	/** Energy per shot, or per frame for the held weapons (beam, drill). */
	cost: number;
	cooldown: number;
	/** Damage to a tank per hit, or per frame for the held weapons. */
	damage: number;
	/** Damage to tree / brick / rock. */
	tileDmg: readonly [number, number, number];
	speed: number;
	shots: number;
	/** Headings between neighbouring shots of one volley. */
	spread: number;
	/** Shells in a burst, fired `burstGap` frames apart; the cooldown starts after the last. */
	burst: number;
	burstGap: number;
};

const shell = { kind: 'shell', speed: 0.24, shots: 1, spread: 0, burst: 1, burstGap: 0 } as const;
const tool = { speed: 0, shots: 0, spread: 0, burst: 1, burstGap: 0 } as const;
const INSTANT = 999;

export const WEAPONS: readonly WeaponDef[] = [
	{ ...shell, emoji: '🔹', name: t2('Cannon'), cost: 6, cooldown: 18, damage: 8, tileDmg: [8, 8, 0] },
	{
		...shell,
		emoji: '🔱',
		name: t2('Triple shot'),
		cost: 10,
		cooldown: 26,
		damage: 7,
		tileDmg: [7, 7, 0],
		shots: 3,
		spread: 12,
	},
	{
		...shell,
		emoji: '🎇',
		name: t2('Burst'),
		cost: 16,
		cooldown: 110,
		damage: 7,
		tileDmg: [7, 7, 0],
		speed: 0.28,
		burst: 5,
		burstGap: 5,
	},
	{
		...tool,
		emoji: '🔦',
		name: t2('Beam'),
		kind: 'beam',
		cost: 0.5,
		cooldown: 0,
		damage: 0.6,
		tileDmg: [1.2, 0.8, 0],
	},
	{
		...tool,
		emoji: '🪓',
		name: t2('Axe'),
		kind: 'melee',
		cost: 3,
		cooldown: 22,
		damage: 16,
		tileDmg: [INSTANT, 6, 0],
	},
	{
		...tool,
		emoji: '🔨',
		name: t2('Hammer'),
		kind: 'melee',
		cost: 5,
		cooldown: 34,
		damage: 22,
		tileDmg: [12, INSTANT, 0],
	},
	{
		...tool,
		emoji: '⛏️',
		name: t2('Drill'),
		kind: 'drill',
		cost: 0.3,
		cooldown: 0,
		damage: 0.8,
		tileDmg: [1, 1, 2.5],
	},
	{ ...tool, emoji: '🗜️', name: t2('Claw'), kind: 'claw', cost: 4, cooldown: 28, damage: 12, tileDmg: [0, 0, 0] },
	{
		...shell,
		emoji: '☄️',
		name: t2('Heavy cannon'),
		cost: 14,
		cooldown: 45,
		damage: 30,
		tileDmg: [30, 30, 0],
		speed: 0.2,
	},
	{
		...tool,
		emoji: '💣',
		name: t2('Bomb'),
		kind: 'bomb',
		cost: 12,
		cooldown: 40,
		damage: 40,
		tileDmg: [INSTANT, INSTANT, 0],
	},
];

export const Wheel = { track: 0, float: 1, turbo: 2 } as const;

export const Item = {
	none: 0,
	coin: 1,
	gem: 2,
	heart: 3,
	battery: 4,
	regenUp: 5,
	mpUp: 6,
	hpUp: 7,
	triple: 8,
	burst: 9,
	beam: 10,
	axe: 11,
	hammer: 12,
	drill: 13,
	claw: 14,
	float: 15,
	turbo: 16,
	heavy: 17,
	bomb: 18,
	supply: 19,
} as const;

export type ItemDef = {
	emoji: string;
	name: string;
	/** What the item does, for the shop sign and the how-to-play page. */
	help: string;
	price: number;
	weapon?: number;
	wheel?: number;
};

export const ITEMS: readonly ItemDef[] = [
	{ emoji: '', name: '', help: '', price: 0 },
	{ emoji: '🪙', name: t2('Coin'), help: t2('Money for the shop.'), price: 0 },
	{ emoji: '💎', name: t2('Gem'), help: t2('A lot of money for the shop.'), price: 0 },
	{ emoji: '❤️', name: t2('Repair kit'), help: t2('Restores HP.'), price: 12 },
	{ emoji: '🔋', name: t2('Battery'), help: t2('Refills energy.'), price: 8 },
	{ emoji: '⚡', name: t2('Generator'), help: t2('Energy recovers faster, permanently.'), price: 30 },
	{ emoji: '🧪', name: t2('Energy tank'), help: t2('More maximum energy, permanently.'), price: 25 },
	{ emoji: '💗', name: t2('Armour plate'), help: t2('More maximum HP, permanently. Shop only.'), price: 35 },
	{ emoji: '🔱', name: t2('Triple shot'), help: t2('Three shells in a fan.'), price: 25, weapon: Weapon.triple },
	{
		emoji: '🎇',
		name: t2('Burst'),
		help: t2('Five fast shells, then a long reload.'),
		price: 30,
		weapon: Weapon.burst,
	},
	{
		emoji: '🔦',
		name: t2('Beam'),
		help: t2('A held beam of light that burns energy.'),
		price: 45,
		weapon: Weapon.beam,
	},
	{ emoji: '🪓', name: t2('Axe'), help: t2('Fells a tree in one swing.'), price: 15, weapon: Weapon.axe },
	{
		emoji: '🔨',
		name: t2('Hammer'),
		help: t2('Smashes a brick wall in one swing.'),
		price: 15,
		weapon: Weapon.hammer,
	},
	{ emoji: '⛏️', name: t2('Drill'), help: t2('Bores through rock.'), price: 20, weapon: Weapon.drill },
	{
		emoji: '🗜️',
		name: t2('Claw'),
		help: t2('Picks up a rock; fire again to throw it.'),
		price: 20,
		weapon: Weapon.claw,
	},
	{ emoji: '🛟', name: t2('Floats'), help: t2('Cross water. Switches on by itself.'), price: 20, wheel: Wheel.float },
	{ emoji: '🛞', name: t2('Turbo wheels'), help: t2('Drive faster on land.'), price: 25, wheel: Wheel.turbo },
	{
		emoji: '☄️',
		name: t2('Heavy cannon'),
		help: t2('A slow shell that hits hard.'),
		price: 35,
		weapon: Weapon.heavy,
	},
	{
		emoji: '💣',
		name: t2('Bomb'),
		help: t2('Drop it and get clear: it blows up everything around it.'),
		price: 30,
		weapon: Weapon.bomb,
	},
	{ emoji: '📦', name: t2('Supply crate'), help: t2('Restores special supply.'), price: 15 },
];
