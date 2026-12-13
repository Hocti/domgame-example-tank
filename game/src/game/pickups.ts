// What picking something up does, and who may pick what up.
import { TUNE } from './constants';
import { ITEMS, Item, SHOP_ONLY, SWORD_PARTS, TIRES, WEAPONS, Weapon, isHeld, isSpecial } from './items';
import { ev, takeCrown } from './rules';
import { Tile, type TankState, type TanksConst, type TanksState } from './types';
import { cellAt, owns } from './world';

/**
 * Whether seat `i` picks `item` up. Nobody picks up what only a shop sells. A player and a versus
 * CPU take everything else. An enemy of a stage takes by its grade: an ordinary one nothing, a
 * seasoned one weapons but no special weapon, an elite everything but money.
 */
export function takes(c: TanksConst, i: number, item: number): boolean {
	const def = ITEMS[item]!;
	if (def.weapon !== undefined && SHOP_ONLY.includes(def.weapon)) return false;
	const grade = c.config.players[i]!.grade;
	if (!grade) return true;
	if (grade === 1) return false;
	if (grade === 2) return def.weapon !== undefined && !isSpecial(def.weapon);
	return !def.money;
}

export function collect(s: TanksState, c: TanksConst, t: TankState, item: number): void {
	const def = ITEMS[item]!;
	if (owns(t, item)) {
		// A score match has no money: there, gear already owned is simply used up.
		if (!c.config.score) t.money += TUNE.DUPLICATE_REFUND;
		return;
	}
	if (item === Item.crown) takeCrown(s, t);
	else if (def.money) t.money += def.money;
	else if (def.weapon !== undefined && isSpecial(def.weapon)) loadSpecial(t, def.weapon);
	else if (def.weapon !== undefined) {
		t.weapons |= 1 << def.weapon;
		if (isHeld(def.weapon) && !t.keepGear) t.weapon = def.weapon;
		forgeSword(s, t);
	} else if (item === Item.cannonUp) {
		t.charger = true;
		t.charge = 0;
	} else if (def.tire !== undefined) {
		t.tires |= 1 << def.tire;
		// Never swap onto a tyre that would sink where the tank stands.
		const onWater = s.tile[cellAt(c, t.x, t.y)] === Tile.water;
		if (!t.keepGear && (!onWater || TIRES[def.tire]!.water)) {
			t.tire = def.tire;
			t.dashT = 0;
		}
	} else if (item === Item.heart) t.hp = Math.min(t.maxHp, t.hp + def.amount);
	else if (item === Item.battery) t.mp = t.maxMp;
	else if (item === Item.regenUp) {
		t.regenLv++;
		t.regen += def.amount;
	} else if (item === Item.mpUp) {
		t.mpLv++;
		t.maxMp += def.amount;
		t.mp += def.amount;
	} else if (item === Item.hpUp) {
		t.hpLv++;
		t.maxHp += def.amount;
		t.hp += def.amount;
	} else if (item === Item.atkUp) t.atkLv++;
	else if (item === Item.armorUp) {
		t.armorLv++;
		t.maxArmor += def.amount;
		t.armor += def.amount;
	} else if (item === Item.power) t.boost = def.frames;
	else if (item === Item.haste) t.haste = def.frames;
	else if (item === Item.barrier) t.shield = Math.max(t.shield, def.frames);
	else if (item === Item.twinShot) t.twin = def.frames;
	else if (item === Item.tripleShot) t.triple = def.frames;
}

/**
 * A special weapon goes in the one special slot, replacing whatever was there. The same weapon
 * again tops its rounds up instead, to twice a full load at most.
 */
export function loadSpecial(t: TankState, weapon: number): void {
	const load = WEAPONS[weapon]!.ammo;
	t.rounds = t.special === weapon ? Math.min(load * 2, t.rounds + load) : load;
	t.special = weapon;
	t.specialCd = 0;
}

/** The axe, the hammer and the drill axe, all owned, become the laser sword. */
function forgeSword(s: TanksState, t: TankState): void {
	if (!SWORD_PARTS.every((w) => t.weapons & (1 << w))) return;
	for (const w of SWORD_PARTS) t.weapons &= ~(1 << w);
	t.weapons |= 1 << Weapon.laserSword;
	ev(s, 'fuse', t.x, t.y, Weapon.laserSword);
}
