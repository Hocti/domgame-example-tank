// The rules every other part of the simulation leans on: events, teams, damage to tanks and to
// the grid, and blasts.
import { TUNE } from './constants';
import {
	ITEMS,
	Item,
	STARTING_SPECIAL,
	SWORD_PARTS,
	TIRES,
	TIRE_COUNT,
	WEAPON_COUNT,
	Weapon,
	tireItem,
	weaponItem,
} from './items';
import { frameDraw } from './random';
import { DIR_X, DIR_Y, dirOf } from './tables';
import { Tile, type Ev, type EvKind, type TankState, type TanksConst, type TanksState } from './types';
import { cellAt, cellCenter, crossesWall, isBlock, isGround } from './world';

/** How far from a wreck its loot may land, in cells. */
const DROP_REACH = 3;
/** The cells a wreck's loot lands in: where it stood, then outward, nearest first. */
const DROP_CELLS: readonly (readonly [number, number])[] = (() => {
	const cells: [number, number][] = [];
	for (let dy = -DROP_REACH; dy <= DROP_REACH; dy++)
		for (let dx = -DROP_REACH; dx <= DROP_REACH; dx++) cells.push([dx, dy]);
	return cells.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
})();

export function ev(s: TanksState, k: EvKind, x = 0, y = 0, n = 0, x2 = 0, y2 = 0): void {
	const e: Ev = { k, x, y, n, x2, y2 };
	s.events.push(e);
}

export function teamOf(c: TanksConst, i: number): number {
	return i < 0 ? -1 : c.config.players[i]!.team;
}

/** The enemy of `team` (−1: of everybody) whose hit circle reaches (x, y), or −1. A tank in the air is out of reach. */
export function enemyNear(s: TanksState, c: TanksConst, team: number, x: number, y: number, r: number): number {
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || o.air > 0 || (team >= 0 && teamOf(c, j) === team)) continue;
		const dx = o.x - x;
		const dy = o.y - y;
		if (dx * dx + dy * dy < r * r) return j;
	}
	return -1;
}

/**
 * A hit on tank `j` by tank `by` (−1: by nobody). Armour takes it first, then HP. `quiet` damage
 * (burning, a live strip, a ram) neither flashes the tank nor raises a hit event. A loud hit of
 * at least `HIT_STOP_MIN` freezes the tank for `HIT_STOP_FRAMES`, after which it is knocked away
 * from `from` — where the blow came from; the attacker by default.
 */
export function hurtTank(
	s: TanksState,
	c: TanksConst,
	j: number,
	dmg: number,
	by: number,
	quiet = false,
	from?: readonly [number, number]
): void {
	const t = s.tanks[j]!;
	if (!t.alive || t.shield > 0) return;
	const attacker = s.tanks[by];
	const dealt = attacker ? damageShare(attacker) : 1;
	const hit = dmg * dealt * TIRES[t.tire]!.damageTaken;
	const soaked = Math.min(t.armor, hit);
	t.armor -= soaked;
	t.armorWait = TUNE.ARMOR_REGEN_WAIT;
	t.hp = Math.max(0, t.hp - (hit - soaked));
	if (hit > 0) ev(s, 'dmg', t.x, t.y, hit, j);
	if (!quiet) {
		t.hurt = 8;
		ev(s, 'hit', t.x, t.y, j);
		if (hit >= TUNE.HIT_STOP_MIN) hitStop(t, hit, from ?? (attacker ? [attacker.x, attacker.y] : undefined));
	}
	if (t.hp <= 0) destroyTank(s, c, j, by);
}

/** Freeze a hit tank, and load the knock it takes once the freeze is over (`TanksGame`'s `stepTank`). */
function hitStop(t: TankState, hit: number, from: readonly [number, number] | undefined): void {
	t.stop = TUNE.HIT_STOP_FRAMES;
	if (!from) return;
	const dx = t.x - from[0];
	const dy = t.y - from[1];
	if (dx === 0 && dy === 0) return;
	const dir = dirOf(dx, dy);
	const push = Math.min(TUNE.KNOCK_MAX, hit * TUNE.KNOCK_PER_DAMAGE) * (1 - TUNE.RECOIL_DECAY);
	t.sx += DIR_X[dir]! * push;
	t.sy += DIR_Y[dir]! * push;
}

/**
 * Tank `j` is destroyed, by tank `by` (−1: by nobody). Its wreck leaves a reward — an enemy's by
 * its grade — plus half the coins it carried and every piece of gear and every upgrade it had
 * picked up, on the ground for whoever gets there first.
 */
export function destroyTank(s: TanksState, c: TanksConst, j: number, by: number): void {
	const t = s.tanks[j]!;
	const from = s.tanks[by];
	t.hp = 0;
	t.alive = false;
	t.carrying = false;
	t.riding = false;
	t.burstLeft = 0;
	t.salvo = 0;
	t.burn = 0;
	t.air = 0;
	if (c.config.players[j]!.sandbag) t.respawn = TUNE.RESPAWN_FRAMES;
	else if (t.lives > 0) {
		t.lives--;
		t.respawn = TUNE.RESPAWN_FRAMES;
	}
	ev(s, 'boom', t.x, t.y, j);
	if (from && by !== j) from.kills++;
	const loot = Math.floor(t.money / 2);
	t.money -= loot;
	const grade = c.config.players[j]!.grade;
	const reward = grade ? TUNE[`FOE${Math.max(1, Math.min(3, grade)) as 1 | 2 | 3}_REWARD`] : TUNE.KILL_REWARD;
	dropLoot(s, c, j, reward + loot);
}

/** The items that hand back everything a tank picked up: weapons, the special weapon, tyres, upgrades. Not the rocket pod every tank starts with. */
function gearOf(t: TankState): number[] {
	const items: number[] = [];
	for (let w = 1; w < WEAPON_COUNT; w++) {
		if (!(t.weapons & (1 << w))) continue;
		if (w === Weapon.laserSword) items.push(...SWORD_PARTS.map(weaponItem));
		else items.push(weaponItem(w));
	}
	if (t.special >= 0 && t.special !== STARTING_SPECIAL) items.push(weaponItem(t.special));
	for (let k = 1; k < TIRE_COUNT; k++) if (t.tires & (1 << k)) items.push(tireItem(k));
	const upgrades: readonly (readonly [number, number])[] = [
		[Item.cannonUp, t.cannonLv],
		[Item.hpUp, t.hpLv],
		[Item.mpUp, t.mpLv],
		[Item.regenUp, t.regenLv],
		[Item.atkUp, t.atkLv],
		[Item.armorUp, t.armorLv],
	];
	for (const [item, level] of upgrades) for (let n = 0; n < level; n++) items.push(item);
	return items;
}

/** What a tank's hits do, as a share of its weapon's damage: its grade, attack upgrades, overdrive. */
export function damageShare(t: TankState): number {
	const boost = t.boost > 0 ? ITEMS[Item.power]!.amount : 1;
	return t.power * (1 + t.atkLv * ITEMS[Item.atkUp]!.amount) * boost;
}

/**
 * What a wreck leaves behind: `value` in coins, as few of them as it takes, the gear it had
 * picked up, and sometimes a repair kit — one item to a free cell of open ground, starting where
 * the tank stood. With no free cell left within `DROP_REACH`, the coins are lost and the gear
 * replaces coins already lying there.
 */
function dropLoot(s: TanksState, c: TanksConst, j: number, value: number): void {
	const t = s.tanks[j]!;
	const items: number[] = [];
	const heart = frameDraw(c.seed, s.tick, `tank:${j}`, 'wreck', (r) => r.chance(TUNE.DROP_HEART_CHANCE));
	let coins = 0;
	const worths = ITEMS.flatMap((def, item) => (def.money ? [[item, def.money] as const] : [])).sort(
		(a, b) => b[1] - a[1]
	);
	for (const [item, worth] of worths) {
		for (; value >= worth && coins < TUNE.DROP_COINS; value -= worth, coins++) items.push(item);
	}
	const gear = gearOf(t);
	if (heart) gear.push(Item.heart);
	const taken = new Set<number>();
	const lay = (cell: number, item: number): void => {
		const [x, y] = cellCenter(c, cell);
		s.item[cell] = item;
		taken.add(cell);
		ev(s, 'drop', x, y, item);
	};
	const reach = DROP_CELLS.map(([dx, dy]) => cellAt(c, t.x + dx, t.y + dy)).filter((cell) => {
		if (cell < 0 || !isGround(s.tile[cell]!)) return false;
		const [x, y] = cellCenter(c, cell);
		return !crossesWall(c, t.x, t.y, x, y);
	});
	for (const cell of reach) {
		const from = items.length ? items : gear;
		if (!from.length) return;
		if (s.item[cell] === Item.none) lay(cell, from.shift()!);
	}
	// On ground still covered in loot, gear takes the place of the nearest coins rather than be lost.
	for (const cell of reach) {
		if (!gear.length) return;
		if (!taken.has(cell) && ITEMS[s.item[cell]!]!.money > 0) lay(cell, gear.shift()!);
	}
}

/**
 * A blow to whatever stands in `cell`: blocks wear by `tileDmg` (tree / brick / rock), a turret
 * by `dmg`. Whoever brings a turret down is paid for it. `quiet` wear (a drill, a pillar of light)
 * raises no chip event. True when the blow broke it.
 */
export function hitTile(
	s: TanksState,
	c: TanksConst,
	cell: number,
	tileDmg: readonly [number, number, number],
	dmg: number,
	by: number,
	quiet = false
): boolean {
	const tile = s.tile[cell]!;
	const [x, y] = cellCenter(c, cell);
	const wear = tile === Tile.turret ? dmg : isBlock(tile) ? tileDmg[tile - 1]! : 0;
	if (wear <= 0) {
		if (!quiet) ev(s, 'clink', x, y);
		return false;
	}
	s.hp[cell]! -= wear;
	if (s.hp[cell]! > 0) {
		if (!quiet) ev(s, 'chip', x, y, tile);
		return false;
	}
	s.tile[cell] = Tile.floor;
	s.hp[cell] = 0;
	ev(s, 'break', x, y, tile);
	const t = s.tanks[by];
	if (tile === Tile.turret && t) t.money += TUNE.TURRET_REWARD;
	return true;
}

/**
 * Everything within `r` of (x, y): blocks and turrets take the blow, and so does every tank but
 * the owner's allies — the owner itself is never spared.
 */
export function blast(
	s: TanksState,
	c: TanksConst,
	x: number,
	y: number,
	r: number,
	dmg: number,
	tileDmg: readonly [number, number, number],
	by: number
): void {
	const team = teamOf(c, by);
	const reach = Math.ceil(r);
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			const cell = cellAt(c, x + dx, y + dy);
			if (cell < 0) continue;
			const [cx, cy] = cellCenter(c, cell);
			if ((cx - x) ** 2 + (cy - y) ** 2 > r * r) continue;
			const tile = s.tile[cell]!;
			if (isBlock(tile) || tile === Tile.turret) hitTile(s, c, cell, tileDmg, dmg, by);
		}
	}
	for (let j = 0; j < s.tanks.length; j++) {
		const t = s.tanks[j]!;
		if (!t.alive || t.air > 0 || (j !== by && team >= 0 && teamOf(c, j) === team)) continue;
		if ((t.x - x) ** 2 + (t.y - y) ** 2 < r * r) hurtTank(s, c, j, dmg, by, false, [x, y]);
	}
	ev(s, 'blast', x, y, Math.round(r * 10));
}

/** Pay for a shot from energy. False, and nothing paid, when there is not enough. */
export function spend(s: TanksState, j: number, cost: number): boolean {
	const t = s.tanks[j]!;
	if (t.mp < cost) return false;
	t.mp -= cost;
	return true;
}
