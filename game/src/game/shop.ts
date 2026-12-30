// The shop between two campaign stages (owner, 2026-12-14): what it sells and what a sale does to
// what a player starts the next stage with (`SavedSeat`). Nothing in it is random — repairs, the
// items the cleared stage's file names (`LevelRules.shop`), and the permanent upgrades: hull,
// energy tank, armour plating, generator. Each level adds `PERM_UP_SCALE` pickups' worth
// and costs more than the last, up to `PERM_UP_MAX`.
import { t2 } from '../i18n';
import { TUNE } from './constants';
import {
	ITEMS,
	Item,
	STARTING_SPECIAL,
	SWORD_PARTS,
	TIRE_KEYS,
	WEAPONS,
	WEAPON_KEYS,
	Weapon,
	isBomb,
	isHeld,
	isSpecial,
	isTool,
	itemOfKey,
	tireItem,
	weaponItem,
	type TireKey,
	type WeaponKey,
} from './items';
import type { Ups } from './types';
import type { SavedSeat } from '../store/settings';

const UPGRADE_PRICE_MULTIPLIER = 1.5;

/** The permanent upgrades the shop always sells, and which level of `Ups` each raises. */
export const SHOP_UPGRADES: readonly (readonly [number, keyof Ups])[] = [
	[Item.hpUp, 'hp'],
	[Item.mpUp, 'mp'],
	[Item.armorUp, 'armor'],
	[Item.regenUp, 'regen'],
];

/** What a gear slot of the kit can be sold back as. */
export type GearSlot = 'weapon' | 'special' | 'bomb' | 'tire';

/** A player's HP when full, with the permanent hull upgrades they have. */
export function maxHpOf(ups: Ups): number {
	return TUNE.BASE_HP + ups.hp * ITEMS[Item.hpUp]!.amount * TUNE.PERM_UP_SCALE;
}

/** The price of the next permanent level for this seat, or the flat price of other stock. */
export function shopPrice(seat: SavedSeat, item: number): number {
	const price = ITEMS[item]!.price;
	const perm = permanentOf(item);
	if (perm) return Math.ceil(price * (TUNE.PERM_UP_SCALE + seat.ups[perm] * TUNE.PERM_UP_PRICE_STEP) * UPGRADE_PRICE_MULTIPLIER);
	return carriedOf(item) ? Math.ceil(price * UPGRADE_PRICE_MULTIPLIER) : price;
}

function permanentOf(item: number): keyof Ups | undefined {
	return SHOP_UPGRADES.find(([up]) => up === item)?.[1];
}

/** The HP a repair would give back with the coins there are, and what it costs. Nothing when full or broke. */
export function repairOffer(seat: SavedSeat): { hp: number; price: number } {
	const missing = Math.max(0, maxHpOf(seat.ups) - seat.hp);
	const per = Math.max(1e-6, TUNE.SHOP_REPAIR_PRICE);
	const hp = Math.min(missing, Math.floor(seat.money / per));
	return { hp, price: Math.ceil(hp * per) };
}

export function repair(seat: SavedSeat): boolean {
	const { hp, price } = repairOffer(seat);
	if (hp <= 0) return false;
	seat.hp += hp;
	seat.money -= price;
	return true;
}

/**
 * The items of a stage's `rules.shop` this build can sell: weapons of every slot, tyres, the
 * attack upgrade and the charger. The permanent upgrades are always on sale, apart from the list.
 */
export function shopItems(keys: readonly string[]): number[] {
	return keys.map(itemOfKey).filter((item) => {
		const def = ITEMS[item];
		if (!def || item === Item.none || permanentOf(item)) return false;
		return def.weapon !== undefined || def.tire !== undefined || carriedOf(item) !== undefined;
	});
}

/** The upgrades a stage's list may sell, carried as they are picked up: attack, the charger. */
function carriedOf(item: number): keyof Ups | undefined {
	if (item === Item.cannonUp) return 'cannon';
	if (item === Item.atkUp) return 'atk';
	return undefined;
}

/** Whether blow weapon `w` is among the ones a player owns — a part of a laser sword they have counts. */
function ownsTool(seat: SavedSeat, w: number): boolean {
	const melee = seat.kit.melee ?? [];
	if (melee.includes(WEAPON_KEYS[w]!)) return true;
	return SWORD_PARTS.includes(w) && melee.includes(WEAPON_KEYS[Weapon.laserSword]!);
}

/** Why `item` cannot be sold to this player now, or '' when it can. Untranslated — pass it through `t()`. */
export function refusal(seat: SavedSeat, item: number): string {
	const def = ITEMS[item]!;
	const perm = permanentOf(item);
	if (perm && seat.ups[perm] >= TUNE.PERM_UP_MAX) return t2('Already at its best.');
	const up = carriedOf(item);
	if (up && seat.ups[up] >= (up === 'cannon' ? 1 : def.max || Infinity)) return t2('Already at its best.');
	const upgradeKey = perm ?? up;
	if (upgradeKey && seat.shopUpgrades?.[upgradeKey]) return t2('Already upgraded at this shop.');
	const w = def.weapon;
	if (w !== undefined && isHeld(w) && seat.kit.weapon === WEAPON_KEYS[w]) return t2('Already in hand.');
	if (w !== undefined && isBomb(w) && seat.kit.bomb === WEAPON_KEYS[w]) return t2('Already in the bomb slot.');
	if (w !== undefined && isTool(w) && ownsTool(seat, w)) return t2('Already yours.');
	if (def.tire !== undefined && seat.kit.tire === TIRE_KEYS[def.tire]) return t2('Already on.');
	if (seat.money < shopPrice(seat, item)) return t2('Not enough coins.');
	return '';
}

/**
 * Sell `item`: a weapon goes in hand, a special weapon in the slot (the same one again adds a full
 * load), a bomb in the bomb slot, a blow weapon among those owned, tyres on the hull, a permanent
 * upgrade up one level — a hull upgrade with the HP it adds — and attack or the charger up one.
 */
export function buy(seat: SavedSeat, item: number): boolean {
	if (refusal(seat, item)) return false;
	const def = ITEMS[item]!;
	seat.money -= shopPrice(seat, item);
	const perm = permanentOf(item);
	const up = carriedOf(item);
	const upgradeKey = perm ?? up;
	if (upgradeKey) (seat.shopUpgrades ??= {})[upgradeKey] = true;
	if (perm) {
		seat.ups[perm]++;
		if (perm === 'hp') seat.hp += def.amount * TUNE.PERM_UP_SCALE;
	} else if (up) seat.ups[up]++;
	else if (def.weapon !== undefined && isBomb(def.weapon)) seat.kit.bomb = WEAPON_KEYS[def.weapon]!;
	else if (def.weapon !== undefined && isTool(def.weapon))
		seat.kit.melee = [...(seat.kit.melee ?? []), WEAPON_KEYS[def.weapon]!];
	else if (def.weapon !== undefined && isSpecial(def.weapon)) {
		const key = WEAPON_KEYS[def.weapon]!;
		const ammo = WEAPONS[def.weapon]!.ammo;
		seat.kit.rounds = seat.kit.special === key ? seat.kit.rounds + ammo : ammo;
		seat.kit.special = key;
	} else if (def.weapon !== undefined) seat.kit.weapon = WEAPON_KEYS[def.weapon]!;
	else if (def.tire !== undefined) seat.kit.tire = TIRE_KEYS[def.tire]!;
	return true;
}

/** The item a slot holds, when the shop would buy it back: never the cannon, the wheels or the rocket pod every stage hands out. */
export function slotItem(seat: SavedSeat, slot: GearSlot): number {
	if (slot === 'tire') {
		const tire = TIRE_KEYS.indexOf(seat.kit.tire as TireKey);
		return tire > 0 ? tireItem(tire) : Item.none;
	}
	const key = slot === 'weapon' ? seat.kit.weapon : slot === 'bomb' ? (seat.kit.bomb ?? '') : seat.kit.special;
	const w = WEAPON_KEYS.indexOf(key as WeaponKey);
	if (w < 0 || w === Weapon.cannon || w === STARTING_SPECIAL || (slot === 'special' && seat.kit.rounds <= 0))
		return Item.none;
	return weaponItem(w);
}

/** What the shop pays for the gear in `slot`: `SHOP_SELL_SHARE` of its price, a special weapon by the rounds it has left. */
export function sellPrice(seat: SavedSeat, slot: GearSlot): number {
	const item = slotItem(seat, slot);
	if (item === Item.none) return 0;
	const def = ITEMS[item]!;
	const share = slot === 'special' ? Math.min(1, seat.kit.rounds / Math.max(1, WEAPONS[def.weapon!]!.ammo)) : 1;
	return Math.floor(def.price * TUNE.SHOP_SELL_SHARE * share);
}

export function sell(seat: SavedSeat, slot: GearSlot): boolean {
	if (slotItem(seat, slot) === Item.none) return false;
	seat.money += sellPrice(seat, slot);
	if (slot === 'weapon') seat.kit.weapon = WEAPON_KEYS[Weapon.cannon]!;
	else if (slot === 'bomb') seat.kit.bomb = '';
	else if (slot === 'tire') seat.kit.tire = TIRE_KEYS[0]!;
	else {
		seat.kit.special = '';
		seat.kit.rounds = 0;
	}
	return true;
}
