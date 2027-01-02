// The rules every other part of the simulation leans on: events, teams, damage to tanks and to
// the grid, and blasts.
import { BOSS_HALF, BOSS_HIT_R, FRAGILE_R, ROBOT_HALF, ROBOT_HIT_R, TANK_HALF, TANK_HIT_R, TUNE } from './constants';
import {
	ITEMS,
	Item,
	SHOP_ONLY,
	STARTING_SPECIAL,
	SWORD_PARTS,
	TIRES,
	TIRE_COUNT,
	Tire,
	WEAPON_COUNT,
	Weapon,
	tireItem,
	weaponItem,
} from './items';
import { FIST_R, HAND_SIDES, handIndex, handPosition } from './robotHands';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import {
	BulletKind,
	Dev,
	Tile,
	type Bullet,
	type Ev,
	type EvKind,
	type TankState,
	type TanksConst,
	type TanksState,
} from './types';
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

/**
 * Points for a tank in a score match — and the crown to whoever now leads alone. Does nothing in
 * any other match.
 */
export function addScore(s: TanksState, t: TankState, points: number): void {
	if (!s.crown) return;
	t.score += points;
	crownTheLeader(s);
}

/**
 * Who wears the crown: the tank with more points than every other. Level with others, it stays
 * on the one who had it. While it lies on the ground nobody wears it.
 */
export function crownTheLeader(s: TanksState): void {
	const crown = s.crown;
	if (!crown || crown.cell >= 0) return;
	const best = Math.max(...s.tanks.map((t) => t.score));
	const leaders = s.tanks.flatMap((t, i) => (t.score === best && best > 0 ? [i] : []));
	const next = leaders.length === 1 ? leaders[0]! : leaders.includes(crown.wearer) ? crown.wearer : -1;
	if (next === crown.wearer) return;
	crown.wearer = next;
	const t = s.tanks[next];
	if (t) ev(s, 'crown', t.x, t.y, next);
}

/** The crown comes off its destroyed wearer and lies near the wreck: points for whoever takes it. */
function dropCrown(s: TanksState, c: TanksConst, j: number): void {
	const crown = s.crown!;
	const cells = groundNear(s, c, s.tanks[j]!).filter((cell) => s.tile[cell] !== Tile.water);
	const cell = cells.find((k) => s.item[k] === Item.none) ?? cells[0];
	// Nowhere to lie: it stays on its wearer.
	if (cell === undefined) return;
	crown.wearer = -1;
	crown.cell = cell;
	crown.left = ITEMS[Item.crown]!.frames;
	s.item[cell] = Item.crown;
	delete s.droppedRounds[cell];
	const [x, y] = cellCenter(c, cell);
	ev(s, 'drop', x, y, Item.crown);
}

/** A tank picks the crown up off the ground: its points, and then the crown goes to whoever leads. */
export function takeCrown(s: TanksState, t: TankState): void {
	if (!s.crown) return;
	s.crown.cell = -1;
	addScore(s, t, ITEMS[Item.crown]!.amount);
}

/** The open ground a wreck's things may land on: within `DROP_REACH` of it and not behind a wall, nearest first. */
function groundNear(s: TanksState, c: TanksConst, t: TankState): number[] {
	return DROP_CELLS.map(([dx, dy]) => cellAt(c, t.x + dx, t.y + dy)).filter((cell) => {
		if (cell < 0 || !isGround(s.tile[cell]!)) return false;
		const [x, y] = cellCenter(c, cell);
		return !crossesWall(s, c, t.x, t.y, x, y);
	});
}

export function teamOf(c: TanksConst, i: number): number {
	return i < 0 ? -1 : c.config.players[i]!.team;
}

export function isBoss(c: TanksConst, i: number): boolean {
	return i >= 0 && c.config.players[i]!.boss === true;
}

export function isRobot(c: TanksConst, i: number): boolean {
	return i >= 0 && c.config.players[i]!.robot === true;
}

/** Half the side of tank `i`'s hull, in tiles. */
export function hullHalf(c: TanksConst, i: number): number {
	return isRobot(c, i) ? ROBOT_HALF : isBoss(c, i) ? BOSS_HALF : TANK_HALF;
}

/** The radius of tank `i` as a shot sees it. */
export function hitRadius(c: TanksConst, i: number): number {
	return isRobot(c, i) ? ROBOT_HIT_R : isBoss(c, i) ? BOSS_HIT_R : TANK_HIT_R;
}

/** How much farther out than an ordinary tank's the hit circle of tank `j` reaches: a boss's bulk. */
export function bulk(c: TanksConst, j: number): number {
	return hitRadius(c, j) - TANK_HIT_R;
}

/**
 * The enemy of `team` (−1: of everybody) that (x, y) is within `r` of — `r` being the reach to an
 * ordinary tank's middle; the boss is reached from farther out. −1 for none. A tank in the air is out of reach.
 */
export function enemyNear(s: TanksState, c: TanksConst, team: number, x: number, y: number, r: number): number {
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || o.air > 0 || (team >= 0 && teamOf(c, j) === team)) continue;
		const dx = o.x - x;
		const dy = o.y - y;
		const reach = r + bulk(c, j);
		if (dx * dx + dy * dy < reach * reach) return j;
	}
	return -1;
}

/** A robot hand can be hit independently of its chassis, in flight or attached. */
export function hitRobotHands(
	s: TanksState,
	c: TanksConst,
	by: number,
	x: number,
	y: number,
	radius: number,
	damage: number,
	all = false,
	square = false
): boolean {
	const team = teamOf(c, by);
	const attacker = s.tanks[by];
	let hit = false;
	for (const b of s.bosses) {
		const t = s.tanks[b.tank]!;
		if (!isRobot(c, b.tank) || !t.alive || b.tank === by || (team >= 0 && teamOf(c, b.tank) === team)) continue;
		for (const side of HAND_SIDES) {
			const k = handIndex(side);
			if (b.handHp[k] <= 0) continue;
			const [hx, hy] = handPosition(t, b, side);
			if (!blastReaches(hx - x, hy - y, radius, FIST_R, square)) continue;
			hit = true;
			if (damage > 0) {
				b.handHp[k] = Math.max(0, b.handHp[k] - damage * (attacker ? damageShare(attacker) : 1));
				if (!b.handHp[k]) {
					b.fists = b.fists.filter((fist) => fist.side !== side);
					ev(s, 'blast', hx, hy, 10);
				}
			}
			if (!all) return true;
		}
	}
	return hit;
}

/**
 * A hit on tank `j` by tank `by` (−1: by nobody). Armour takes it first, then HP. `quiet` damage
 * (burning, a live strip, a ram) neither flashes the tank nor raises a hit event. A loud hit of
 * at least `HIT_STOP_MIN` freezes the tank for `HIT_STOP_FRAMES`, after which it is knocked away
 * from `from` — where the blow came from; the attacker by default. Nothing hurts a tank riding
 * the cart. The boss is never frozen or knocked, and `from` decides how much of the hit it takes.
 */
export function hurtTank(
	s: TanksState,
	c: TanksConst,
	j: number,
	dmg: number,
	by: number,
	quiet = false,
	from?: readonly [number, number],
	fixedDamage = false
): void {
	const t = s.tanks[j]!;
	if (!t.alive || t.shield > 0 || t.riding || t.dev & Dev.hp) return;
	const attacker = s.tanks[by];
	const dealt = attacker && !fixedDamage ? damageShare(attacker) : 1;
	const origin = from ?? (attacker ? ([attacker.x, attacker.y] as const) : undefined);
	const boss = isBoss(c, j);
	const weak = boss && weakSpot(s, c, j, origin);
	const taken = boss ? (weak ? weakTaken(c, j) : TUNE.BOSS_FRONT_TAKEN) : 1;
	const hit = dmg * dealt * taken;
	const soaked = Math.min(t.armor, hit);
	t.armor -= soaked;
	t.armorWait = TUNE.ARMOR_REGEN_WAIT;
	t.hp = Math.max(0, t.hp - (hit - soaked));
	if (hit > 0) ev(s, 'dmg', t.x, t.y, hit, j);
	// An enemy that has not seen anybody yet knows where a hit came from.
	if (attacker && c.config.players[j]!.sight) t.ai.alert = Math.max(t.ai.alert, TUNE.SIGHT_LOSE_FRAMES);
	if (!quiet) {
		t.hurt = 8;
		ev(s, 'hit', t.x, t.y, j);
		if (weak) ev(s, 'weak', origin![0], origin![1], j);
		// A tank winding up a blow (the hammer) is neither frozen nor knocked back: it only takes the damage.
		if (!boss && hit >= TUNE.HIT_STOP_MIN && t.windup === 0) hitStop(t, hit, origin);
	}
	if (t.hp <= 0) destroyTank(s, c, j, by);
}

/**
 * Whether a blow from `from` lands on boss `j`'s weak point: a boss's back, within `BOSS_REAR_ARC`
 * headings of straight behind its hull; the robot's chest, within `ROBOT_CORE_ARC` of straight ahead
 * of its body, and only while it is open (`BossState.core`, owner 2026-12-15).
 */
function weakSpot(s: TanksState, c: TanksConst, j: number, from: readonly [number, number] | undefined): boolean {
	const t = s.tanks[j]!;
	if (!from) return false;
	const dx = from[0] - t.x;
	const dy = from[1] - t.y;
	if (dx === 0 && dy === 0) return false;
	if (!isRobot(c, j)) return Math.abs(dirDelta(wrapDir(t.body + DIRS / 2), dirOf(dx, dy))) <= TUNE.BOSS_REAR_ARC;
	const open = s.bosses.some((b) => b.tank === j && b.core);
	return open && Math.abs(dirDelta(t.body, dirOf(dx, dy))) <= TUNE.ROBOT_CORE_ARC;
}

/** The share of a hit on boss `j`'s weak point it takes. */
function weakTaken(c: TanksConst, j: number): number {
	return isRobot(c, j) ? TUNE.ROBOT_CORE_TAKEN : TUNE.BOSS_REAR_TAKEN;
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
 * its grade — plus half the coins it carried, and gear according to its rank before the kill.
 * In a score match it leaves no coins; the kill is a point, and a worn crown falls off first.
 */
export function destroyTank(s: TanksState, c: TanksConst, j: number, by: number): void {
	const t = s.tanks[j]!;
	const from = s.tanks[by];
	const versus = !c.config.solo && s.tanks.length > 1;
	const rank = c.config.score ? t.score : t.kills;
	const otherRanks = s.tanks.filter((_, i) => i !== j).map((o) => (c.config.score ? o.score : o.kills));
	const leader = s.crown?.wearer === j || otherRanks.every((score) => score < rank);
	const keepWeapon = versus && !leader;
	const last = otherRanks.every((score) => score >= rank) && otherRanks.some((score) => score > rank);
	const keepTires = keepWeapon && last;
	t.hp = 0;
	t.alive = false;
	t.riding = false;
	t.burstLeft = 0;
	t.salvo = 0;
	t.burn = 0;
	t.air = 0;
	if (c.config.players[j]!.sandbag || c.config.players[j]!.respawn) t.respawn = TUNE.RESPAWN_FRAMES;
	else if (c.config.score) t.respawn = TUNE.SCORE_RESPAWN_FRAMES;
	else if (t.lives > 0) {
		t.lives--;
		t.respawn = TUNE.RESPAWN_FRAMES;
	}
	ev(s, 'boom', t.x, t.y, j);
	if (from && by !== j) from.kills++;
	if (s.crown?.wearer === j) dropCrown(s, c, j);
	if (from && by !== j) addScore(s, from, 1);
	const loot = Math.floor(t.money / 2);
	t.money -= loot;
	const grade = c.config.players[j]!.grade;
	const reward = isBoss(c, j)
		? TUNE.BOSS_REWARD
		: grade
			? TUNE[`FOE${Math.max(1, Math.min(3, grade)) as 1 | 2 | 3}_REWARD`]
			: TUNE.KILL_REWARD;
	const gear = gearOf(t, keepWeapon, keepTires, versus, c.config.stage !== undefined);
	if (c.config.stage !== undefined && grade === 3 && !c.config.players[j]!.respawn) gear.push(Item.atkUp);
	dropLoot(s, c, j, c.config.score ? 0 : reward + loot, gear);
	if (versus) {
		if (!keepWeapon) t.weapon = Weapon.cannon;
		t.weapons = (1 << Weapon.cannon) | (1 << t.weapon);
		if (!keepTires) {
			t.tires = 1 << Tire.wheels;
			t.tire = Tire.wheels;
		}
	}
}

/**
 * The wreck's weapons, tyres and field upgrades. The starting rocket pod and campaign purchases
 * exclusive to shops stay out of campaign wrecks.
 */
function gearOf(t: TankState, keepWeapon: boolean, keepTires: boolean, versus: boolean, campaign: boolean): number[] {
	const items: number[] = [];
	for (let w = 1; w < WEAPON_COUNT; w++) {
		if (!(t.weapons & (1 << w)) || (keepWeapon && w === t.weapon)) continue;
		if (w === Weapon.laserSword) items.push(...SWORD_PARTS.map(weaponItem));
		else if (versus || !SHOP_ONLY.includes(w)) items.push(weaponItem(w));
	}
	if (t.special >= 0 && t.special !== STARTING_SPECIAL) items.push(weaponItem(t.special));
	if (t.bomb >= 0) items.push(weaponItem(t.bomb));
	if (!keepTires) for (let k = 1; k < TIRE_COUNT; k++) if (t.tires & (1 << k)) items.push(tireItem(k));
	const upgrades: readonly (readonly [number, number])[] = [
		[Item.cannonUp, campaign ? 0 : t.charger],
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
 * dropped, one item per free cell near the wreck. Gear can displace coins already on the ground.
 */
function dropLoot(s: TanksState, c: TanksConst, j: number, value: number, gear: number[]): void {
	const t = s.tanks[j]!;
	const items: number[] = [];
	let coins = 0;
	const worths = ITEMS.flatMap((def, item) => (def.money ? [[item, def.money] as const] : [])).sort(
		(a, b) => b[1] - a[1]
	);
	for (const [item, worth] of worths) {
		for (; value >= worth && coins < TUNE.DROP_COINS; value -= worth, coins++) items.push(item);
	}
	const taken = new Set<number>();
	const lay = (cell: number, item: number): void => {
		const [x, y] = cellCenter(c, cell);
		s.item[cell] = item;
		taken.add(cell);
		ev(s, 'drop', x, y, item);
	};
	const reach = groundNear(s, c, t);
	for (const cell of reach) {
		const from = items.length ? items : gear;
		if (!from.length) return;
		if (s.item[cell] === Item.none) lay(cell, from.shift()!);
	}
	// Packed campaign arenas still need room for bounties and equipment.
	if (c.config.stage !== undefined) {
		for (const cell of reach) {
			if (!items.length && !gear.length) return;
			const id = s.item[cell]!;
			if (id === Item.heart || id === Item.battery || ITEMS[id]!.frames > 0)
				lay(cell, (items.length ? items : gear).shift()!);
		}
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
	if (tile === Tile.turret && t && !c.config.score) t.money += TUNE.TURRET_REWARD;
	return true;
}

/**
 * Everything within `r` of (x, y): blocks and turrets take the blow, and so does every tank but
 * the owner's allies — the owner itself too, unless it is a boss or `spareOwner` says so.
 */
export function blast(
	s: TanksState,
	c: TanksConst,
	x: number,
	y: number,
	r: number,
	dmg: number,
	tileDmg: readonly [number, number, number],
	by: number,
	spareOwner = false,
	square = false,
	terrainOnly = false
): void {
	const team = teamOf(c, by);
	const reach = Math.ceil(r);
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			const cell = cellAt(c, x + dx, y + dy);
			if (cell < 0) continue;
			const [cx, cy] = cellCenter(c, cell);
			if (!blastReaches(cx - x, cy - y, r, 0, square)) continue;
			const tile = s.tile[cell]!;
			if (isBlock(tile) || tile === Tile.turret) hitTile(s, c, cell, tileDmg, dmg, by);
		}
	}
	shootDown(s, by, x, y, r, undefined, true, square);
	hitRobotHands(s, c, by, x, y, r, dmg, true, square);
	for (let j = 0; !terrainOnly && j < s.tanks.length; j++) {
		const t = s.tanks[j]!;
		if (!t.alive || t.air > 0 || (j !== by && team >= 0 && teamOf(c, j) === team)) continue;
		if (j === by && (spareOwner || isBoss(c, j))) continue;
		if (blastReaches(t.x - x, t.y - y, r, bulk(c, j), square)) hurtTank(s, c, j, dmg, by, false, [x, y]);
	}
	ev(s, 'blast', x, y, Math.round(r * 10), Number(square));
}

function blastReaches(dx: number, dy: number, radius: number, body: number, square: boolean): boolean {
	if (!square) return dx * dx + dy * dy <= (radius + body) ** 2;
	const x = Math.max(0, Math.abs(dx) - radius);
	const y = Math.max(0, Math.abs(dy) - radius);
	return x * x + y * y <= body * body;
}

/** A bomb ticking on the ground, or a rocket or a homing missile in flight: a hit sets it off at once. */
function isFragile(b: Bullet): boolean {
	if (b.kind === BulletKind.bomb) return true;
	return (
		b.kind === BulletKind.shell &&
		b.owner >= 0 &&
		(b.weapon === Weapon.rockets || b.weapon === Weapon.rocket || b.weapon === Weapon.missile)
	);
}

/**
 * An attack by tank `by` (−1: a turret) reaching (x, y), `r` round: every bomb, rocket and missile
 * of another tank there goes off on its next step — and with `own`, the attacker's own bombs too:
 * a blast sets off the bombs beside it. `shot` is the bullet doing it. True when it hit any.
 */
export function shootDown(
	s: TanksState,
	by: number,
	x: number,
	y: number,
	r = FRAGILE_R,
	shot?: Bullet,
	own = false,
	square = false
): boolean {
	let any = false;
	for (const b of s.bullets) {
		if (b === shot || !isFragile(b) || b.life <= 1) continue;
		if (b.owner === by && !(own && b.kind === BulletKind.bomb)) continue;
		if (!blastReaches(b.x - x, b.y - y, r, 0, square)) continue;
		b.life = 1;
		any = true;
	}
	return any;
}

/** Pay for a shot from energy. False, and nothing paid, when there is not enough. */
export function spend(s: TanksState, j: number, cost: number): boolean {
	const t = s.tanks[j]!;
	if (t.mp < cost) return false;
	t.mp -= cost;
	return true;
}
