// What picking something up does, and who may pick what up.
import { TUNE } from './constants';
import {
	ITEMS,
	Item,
	SHOP_ONLY,
	SWORD_PARTS,
	TIRES,
	WEAPONS,
	Weapon,
	gearKind,
	weaponItem,
	isBomb,
	isHeld,
	isTool,
	isSpecial,
} from './items';
import { ev, takeCrown } from './rules';
import { Tile, type TankState, type TanksConst, type TanksState } from './types';
import { cellAt, owns } from './world';

/**
 * Whether seat `i` picks `item` up. Shop-exclusive weapons can be recovered from versus wrecks.
 * An enemy of a stage takes by its grade: an ordinary one nothing, a
 * seasoned one weapons but no special weapon, an elite everything but money.
 */
export function takes(c: TanksConst, i: number, item: number, turretLoot = false): boolean {
	const def = ITEMS[item]!;
	if (!turretLoot && (c.config.solo || c.config.score) && def.weapon !== undefined && SHOP_ONLY.includes(def.weapon)) return false;
	const grade = c.config.players[i]!.grade;
	if (!grade) return true;
	if (grade === 1) return false;
	if (grade === 2) return def.weapon !== undefined && !isSpecial(def.weapon);
	return !def.money;
}

export function collect(
	s: TanksState,
	c: TanksConst,
	t: TankState,
	item: number,
	purchase = false,
	rounds?: number
): void {
	const def = ITEMS[item]!;
	if ((item === Item.cannonUp && c.config.stage !== undefined) || owns(t, item)) {
		// A score match has no money: there, gear already owned is simply used up.
		if (!c.config.score) earn(s, t, TUNE.DUPLICATE_REFUND);
		return;
	}
	if (gearKind(item) === 'upgrade' || (def.frames > 0 && item !== Item.crown)) ev(s, 'upgrade', t.x, t.y, item);
	if (item === Item.crown) takeCrown(s, t);
	else if (def.money) earn(s, t, def.money);
	else if (def.weapon !== undefined && isSpecial(def.weapon)) {
		const w = def.weapon;
		if (!purchase && t.special >= 0 && t.special !== w && t.rounds > 0) {
			const cell = cellAt(c, t.x, t.y);
			const dropped = weaponItem(t.special);
			s.item[cell] = dropped;
			s.droppedRounds[cell] = t.rounds;
			ev(s, 'drop', t.x, t.y, dropped);
		}
		loadSpecial(t, w, rounds);
	} else if (def.weapon !== undefined && isBomb(def.weapon)) {
		const w = def.weapon;
		if (purchase || t.bomb < 0 || !(t.seenWeapons & (1 << w))) loadBomb(t, w);
		else if (!c.config.score) earn(s, t, TUNE.DUPLICATE_REFUND);
	} else if (def.weapon !== undefined) {
		const bit = 1 << def.weapon;
		const first = !(t.seenWeapons & bit);
		t.seenWeapons |= bit;
		t.weapons |= bit;
		if (purchase && isTool(def.weapon)) t.purchasedMelee |= bit;
		if ((first || purchase) && isHeld(def.weapon) && !t.keepGear) t.weapon = def.weapon;
		forgeSword(s, t);
	} else if (item === Item.cannonUp) {
		t.charger++;
		t.charge = 0;
	} else if (def.tire !== undefined) {
		const bit = 1 << def.tire;
		const first = !(t.seenTires & bit);
		t.seenTires |= bit;
		t.tires |= bit;
		// Never swap onto a tyre that would sink where the tank stands.
		const onWater = s.tile[cellAt(c, t.x, t.y)] === Tile.water;
		if ((first || purchase) && !t.keepGear && (!onWater || TIRES[def.tire]!.water)) {
			t.tire = def.tire;
			t.dashT = 0;
		}
	} else if (item === Item.heart) t.hp = Math.min(t.maxHp, t.hp + def.amount);
	else if (item === Item.battery) t.mp = t.maxMp;
	else if (upgrade(t, item)) return;
	else if (item === Item.power) t.boost = def.frames;
	else if (item === Item.haste) t.haste = def.frames;
	else if (item === Item.barrier) t.shield = Math.max(t.shield, def.frames);
	else if (item === Item.twinShot) t.twin = def.frames;
	else if (item === Item.tripleShot) t.triple = def.frames;
}

/**
 * A special weapon goes in the one special slot, replacing whatever was there. The same weapon
 * again adds its rounds to the current supply.
 */
export function loadSpecial(t: TankState, weapon: number, rounds = WEAPONS[weapon]!.ammo): void {
	t.rounds = t.special === weapon ? t.rounds + rounds : rounds;
	if (t.special !== weapon) t.auroraT = 0;
	t.special = weapon;
	t.seenWeapons |= 1 << weapon;
	t.specialCd = 0;
}

/** A bomb-slot weapon goes in the one bomb slot, replacing whatever was there (owner, 2026-12-14). */
export function loadBomb(t: TankState, weapon: number): void {
	t.bomb = weapon;
	t.seenWeapons |= 1 << weapon;
	t.bombCd = 0;
}

/** The axe, the hammer and the drill axe, all owned, become the laser sword. */
function forgeSword(s: TanksState, t: TankState): void {
	if (!SWORD_PARTS.every((w) => t.weapons & (1 << w))) return;
	for (const w of SWORD_PARTS) t.weapons &= ~(1 << w);
	t.weapons |= 1 << Weapon.laserSword;
	ev(s, 'fuse', t.x, t.y, Weapon.laserSword);
}

/** Coins into tank `t`'s pocket, floated up from it on screen. */
export function earn(s: TanksState, t: TankState, coins: number): void {
	if (coins <= 0) return;
	t.money += coins;
	ev(s, 'earn', t.x, t.y, coins, s.tanks.indexOf(t));
}

/** Coins out of tank `t`'s pocket — a stall, a fare — floated up from it on screen as a winged note. */
export function pay(s: TanksState, t: TankState, coins: number): void {
	if (coins <= 0) return;
	t.money -= coins;
	ev(s, 'pay', t.x, t.y, coins, s.tanks.indexOf(t));
}

/**
 * One level of an upgrade picked up on the field — hull, energy tank, generator, attack, armour
 * plating — for the rest of the stage; false for any other item.
 */
export function upgrade(t: TankState, item: number): boolean {
	if (item === Item.atkUp) {
		t.atkLv++;
		return true;
	}
	if (!raise(t, item, ITEMS[item]!.amount)) return false;
	if (item === Item.regenUp) t.regenLv++;
	else if (item === Item.mpUp) t.mpLv++;
	else if (item === Item.hpUp) t.hpLv++;
	else t.armorLv++;
	return true;
}

/**
 * `levels` permanent levels of an upgrade bought between stages (owner, 2026-12-14): each is
 * `PERM_UP_SCALE` pick-ups' worth. False for an item that has none.
 */
export function permUpgrade(t: TankState, item: number, levels: number): boolean {
	if (levels <= 0) return true;
	if (!raise(t, item, ITEMS[item]!.amount * TUNE.PERM_UP_SCALE * levels)) return false;
	if (item === Item.regenUp) t.regenPerm += levels;
	else if (item === Item.mpUp) t.mpPerm += levels;
	else if (item === Item.hpUp) t.hpPerm += levels;
	else t.armorPerm += levels;
	return true;
}

/** Hull, energy tank, generator, armour plating: their maximum (and what is there now) up by `amount`. */
function raise(t: TankState, item: number, amount: number): boolean {
	if (item === Item.regenUp) t.regen += amount;
	else if (item === Item.mpUp) {
		t.maxMp += amount;
		t.mp += amount;
	} else if (item === Item.hpUp) {
		t.maxHp += amount;
		t.hp += amount;
	} else if (item === Item.armorUp) {
		t.maxArmor += amount;
		t.armor += amount;
	} else return false;
	return true;
}
