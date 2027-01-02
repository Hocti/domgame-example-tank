// Pulling the trigger, and everything that flies afterwards.
import { FPS, FRAGILE_R, MAX_SHELL_SPEED, SHELL_R, TILE_PX, TANK_HIT_R, TUNE } from './constants';
import { cannonChargeLimit, giantRadius, GIANT_R, CHARGED_SHOTS, ITEMS, Item, WEAPONS, Weapon, isTool, type WeaponDef } from './items';
import { frameDraw } from './random';
import {
	blast,
	bulk,
	enemyNear,
	ev,
	hitRobotHands,
	hitTile,
	hullHalf,
	hurtTank,
	isBoss,
	shootDown,
	spend,
	teamOf,
} from './rules';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import { BulletKind, Dev, Tile, Wall, type Bullet, type TankState, type TanksConst, type TanksState } from './types';
import {
	blockHp,
	cellAt,
	cellCenter,
	clearShot,
	crossedWall,
	crossesWall,
	isBlock,
	isGround,
	stopsShots,
} from './world';

const FLAME_CONE = 22;
/** Weapons that act every frame the trigger is held, rather than once per shot. */
const HELD = new Set(['beam', 'flame', 'drill']);


export function fireWeapon(s: TanksState, c: TanksConst, i: number, fire: boolean, recovered: number): void {
	const t = s.tanks[i]!;
	if (t.windup > 0 && --t.windup === 0) swingTool(s, c, i, t.windupWith);
	if (t.weapon === Weapon.cannon && t.charger) chargeCannon(s, c, i, fire, recovered);
	else {
		t.charge = 0;
		if (fire && t.burstLeft === 0) trigger(s, c, i, recovered);
	}
	if (t.burstLeft > 0) stepBurst(s, c, i);
}

/**
 * The special weapon's own trigger. It asks for no energy: what it has is its rounds, and the
 * slot is empty again when the last one is spent.
 */
export function fireSpecial(s: TanksState, c: TanksConst, i: number, held: boolean): void {
	const t = s.tanks[i]!;
	if (t.salvo > 0) stepSalvo(s, c, i);
	const pressed = held && !t.prevSpecial;
	t.prevSpecial = held;
	const w = t.special;
	// Once the aurora is fired it pours until it is spent (owner, 2026-12-15); with endless rounds, until let go.
	const going = held || (auroraPouring(t) && !(t.dev & Dev.rounds));
	if (!going || w < 0) t.auroraT = 0;
	if (!going) return;
	if (w < 0) {
		if (pressed) ev(s, 'deny', t.x, t.y);
		return;
	}
	const def = WEAPONS[w]!;
	if (def.kind === 'aurora') {
		if (t.auroraT < TUNE.AURORA_WINDUP) {
			t.auroraT++;
			return;
		}
		fireAurora(s, c, i, def);
		t.auroraT = TUNE.AURORA_WINDUP + 1;
		t.rounds = Math.max(0, t.rounds - TUNE.AURORA_DRAIN);
	} else {
		if (t.specialCd > 0 || t.salvo > 0) return;
		if (def.kind === 'flame') fireFlame(s, c, i, def);
		else if (def.kind === 'rail') {
			for (const ahead of gunFan(t)) railShot(s, c, i, wrapDir(t.dir + ahead), def);
			if (t.twin === 0) kick(t, t.dir, def.recoil);
		} else if (def.burst > 1) {
			t.salvo = def.burst;
			t.salvoT = 0;
			t.salvoW = w;
			stepSalvo(s, c, i);
		} else volley(s, c, i, w);
		t.specialCd = def.cooldown;
		t.stun = Math.max(t.stun, def.stun);
		t.rounds--;
	}
	if (t.rounds > 0) return;
	if (t.dev & Dev.rounds) {
		t.rounds = def.ammo;
		return;
	}
	t.special = -1;
	t.auroraT = 0;
	ev(s, 'spent', t.x, t.y, w);
}

/** Whether tank `t`'s aurora pillar has poured out and goes on: its turret turns only `AURORA_TURN` a frame. */
export function auroraPouring(t: TankState): boolean {
	return t.auroraT > TUNE.AURORA_WINDUP && t.special >= 0 && WEAPONS[t.special]!.kind === 'aurora';
}

/**
 * The bomb slot's own button (owner, 2026-12-14): a bomb dropped where the tank stands, a C4
 * charge planted — or, with `C4_PER_TANK` down, every one set off — or a mortar shell lobbed along
 * the turret. Paid in energy like a weapon in hand; the slot never empties.
 */
export function fireBomb(s: TanksState, c: TanksConst, i: number, held: boolean): void {
	const t = s.tanks[i]!;
	const pressed = held && !t.prevBomb;
	t.prevBomb = held;
	if (!held) return;
	const w = t.bomb;
	if (w < 0) {
		if (pressed) ev(s, 'deny', t.x, t.y);
		return;
	}
	const def = WEAPONS[w]!;
	if (def.kind === 'c4') {
		if (!pressed) return;
		if (owned(s, i, BulletKind.c4) >= TUNE.C4_PER_TANK) {
			detonate(s, i);
			return;
		}
	}
	if (t.bombCd > 0) return;
	if ((def.kind === 'bomb' && owned(s, i, BulletKind.bomb) >= TUNE.BOMBS_PER_TANK) || !spend(s, i, def.cost)) {
		if (pressed) ev(s, 'deny', t.x, t.y);
		return;
	}
	t.stun = Math.max(t.stun, def.stun);
	t.bombCd = def.cooldown;
	if (def.kind === 'rocket') {
		volley(s, c, i, w);
		return;
	}
	if (def.kind === 'mortar') {
		for (const ahead of gunFan(t)) {
			const dir = wrapDir(t.dir + ahead);
			const speed = mortarRange(s, c, i, dir) / TUNE.MORTAR_FLIGHT;
			spawn(
				s,
				c,
				i,
				w,
				BulletKind.mortar,
				t.x,
				t.y,
				DIR_X[dir]! * speed,
				DIR_Y[dir]! * speed,
				TUNE.MORTAR_FLIGHT
			);
		}
		if (t.twin === 0) kick(t, t.dir, def.recoil);
		ev(s, 'shot', t.x, t.y, i);
		return;
	}
	const [x, y] = cellCenter(c, cellAt(c, t.x, t.y));
	const bomb = def.kind === 'bomb';
	spawn(s, c, i, w, bomb ? BulletKind.bomb : BulletKind.c4, x, y, 0, 0, bomb ? TUNE.BOMB_FUSE_FRAMES : 1);
	ev(s, 'throw', t.x, t.y);
}

/** The next volley of a special weapon's round: a rocket pod's rockets leave one barrel at a time. */
function stepSalvo(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	if (--t.salvoT > 0) return;
	const def = WEAPONS[t.salvoW]!;
	volley(s, c, i, t.salvoW, (def.burst - t.salvo - (def.burst - 1) / 2) * def.parallel);
	t.salvoT = def.burstGap;
	t.salvo--;
}

/** Recoil: a push of `tiles` straight back from heading `dir`, travelled over the next few frames. */
function kick(t: TankState, dir: number, tiles: number): void {
	if (tiles <= 0) return;
	const v = tiles * (1 - TUNE.RECOIL_DECAY);
	t.kx -= DIR_X[dir]! * v;
	t.ky -= DIR_Y[dir]! * v;
}

/** Store charge only while idle. The held trigger uses the cannon's ordinary fire rate. */
function chargeCannon(s: TanksState, c: TanksConst, i: number, fire: boolean, recovered: number): void {
	const t = s.tanks[i]!;
	if (!fire) {
		t.charge = Math.min(t.charge + 1, cannonChargeLimit(t.charger));
		return;
	}
	if (t.cooldown > 0) return;
	const stage = CHARGED_SHOTS.findLastIndex((shot) => t.charge >= shot.frames);
	const shot = CHARGED_SHOTS[stage];
	const tool = toolFor(s, c, i) >= 0;
	if (tool || !shot || !spend(s, i, shot.cost)) {
		trigger(s, c, i, recovered);
		if (t.cooldown > 0 && !tool) t.charge = 0;
		return;
	}
	const radius = giantRadius(t.charge);
	t.charge = 0;
	const giant = stage === CHARGED_SHOTS.length - 1;
	for (const ahead of gunFan(t)) {
		const dir = wrapDir(t.dir + ahead);
		const ux = DIR_X[dir]!;
		const uy = DIR_Y[dir]!;
		const b = spawn(
			s,
			c,
			i,
			Weapon.cannon,
			giant ? BulletKind.giant : BulletKind.charged,
			t.x + ux * 0.3,
			t.y + uy * 0.3,
			ux * shot.speed,
			uy * shot.speed,
			90,
			shot.damage
		);
		b.pierce = shot.pierce;
		if (giant) b.radius = radius;
	}
	t.cooldown = WEAPONS[Weapon.cannon]!.cooldown;
	t.stun = Math.max(t.stun, shot.stun);
	if (t.twin === 0) kick(t, t.dir, shot.recoil);
	ev(s, 'charged', t.x, t.y, i, stage);
}

/** Sustained fire spends at least the energy recovered this frame plus the minimum net drain. */
function firingCost(def: WeaponDef, recovered: number): number {
	return HELD.has(def.kind) ? Math.max(def.cost, recovered + TUNE.CONTINUOUS_MIN_DRAIN) : def.cost;
}

function trigger(s: TanksState, c: TanksConst, i: number, recovered: number): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[t.weapon]!;
	const tool = toolFor(s, c, i);
	if (tool >= 0) {
		const blow = WEAPONS[tool]!;
		if (t.cooldown > 0 || !spend(s, i, firingCost(blow, recovered))) return;
		if (blow.kind === 'drill') drill(s, c, i, tool);
		else if (blow.windup > 0) {
			t.windup = blow.windup;
			t.windupWith = tool;
			t.cooldown = blow.windup + blow.cooldown;
		} else swingTool(s, c, i, tool);
		return;
	}
	if (!HELD.has(def.kind) && t.cooldown > 0) return;
	if (def.kind === 'money') {
		fireMoney(s, c, i);
		return;
	}
	if (!spend(s, i, firingCost(def, recovered))) return;
	t.stun = Math.max(t.stun, def.stun);

	if (def.kind === 'shell') {
		if (def.burst > 1) {
			t.burstLeft = def.burst;
			t.burstTimer = 0;
		} else {
			volley(s, c, i, t.weapon);
			t.cooldown = def.cooldown;
		}
	} else if (def.kind === 'beam') fireBeam(s, c, i, def);
	else if (def.kind === 'flame') fireFlame(s, c, i, def);
}

/**
 * How far along heading `dir` tank `i`'s mortar comes down (owner, 2026-12-13): between
 * `MORTAR_MIN_RANGE` and its reach (`life`), on the enemy nearest the line within a blast of it;
 * with none, on the first block or turret the line crosses; with neither, at full reach.
 */
export function mortarRange(s: TanksState, c: TanksConst, i: number, dir: number): number {
	const t = s.tanks[i]!;
	const def = WEAPONS[Weapon.mortar]!;
	const near = TUNE.MORTAR_MIN_RANGE;
	const far = Math.max(near, def.life);
	const ux = DIR_X[dir]!;
	const uy = DIR_Y[dir]!;
	const along = (x: number, y: number): number => Math.max(near, Math.min(far, (x - t.x) * ux + (y - t.y) * uy));
	const team = teamOf(c, i);
	let best = -1;
	let bestOff = Infinity;
	s.tanks.forEach((o, j) => {
		if (j === i || !o.alive || o.air > 0 || teamOf(c, j) === team) return;
		const d = along(o.x, o.y);
		const ox = o.x - t.x - ux * d;
		const oy = o.y - t.y - uy * d;
		const off = Math.sqrt(ox * ox + oy * oy);
		if (off >= def.splash + TANK_HIT_R + bulk(c, j) || off >= bestOff) return;
		best = d;
		bestOff = off;
	});
	if (best >= 0) return best;
	for (let d = near; d <= far; d += 0.25) {
		const cell = cellAt(c, t.x + ux * d, t.y + uy * d);
		if (cell < 0) break;
		const tile = s.tile[cell]!;
		if (!isBlock(tile) && tile !== Tile.turret) continue;
		const [x, y] = cellCenter(c, cell);
		return along(x, y);
	}
	return far;
}

/** The money cannon: a shot costs coins, and hits for a share of every coin carried before paying. */
function fireMoney(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	if (t.money < TUNE.MONEY_SHOT_COST) {
		if (!t.prevFire) ev(s, 'deny', t.x, t.y);
		return;
	}
	const damage = Math.floor(t.money / TUNE.MONEY_DAMAGE_DIV);
	t.money -= TUNE.MONEY_SHOT_COST;
	volley(s, c, i, t.weapon, 0, damage);
	t.cooldown = WEAPONS[t.weapon]!.cooldown;
}

/** How many of tank `i`'s bombs or charges of `kind` are down. */
function owned(s: TanksState, i: number, kind: number): number {
	let n = 0;
	for (const b of s.bullets) if (b.kind === kind && b.owner === i) n++;
	return n;
}

/** Every charge tank `i` has planted goes off this frame. */
function detonate(s: TanksState, i: number): void {
	for (const b of s.bullets) if (b.kind === BulletKind.c4 && b.owner === i) b.life = 0;
}

function swingTool(s: TanksState, c: TanksConst, i: number, tool: number): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[tool]!;
	strike(s, c, i, def);
	t.swing = 10;
	t.swingWith = tool;
	t.cooldown = def.cooldown;
	ev(s, 'swing', t.x, t.y, i);
}

/** How fast a weapon wears a block down, per second of holding the trigger. */
function wearRate(def: WeaponDef, tile: number): number {
	const wear = def.tileDmg[tile - 1]!;
	return HELD.has(def.kind) ? wear * 60 : (wear * 60) / Math.max(1, def.cooldown + def.windup);
}

/** How much a blow weapon takes off a tank, per second of holding the trigger. */
function blowRate(def: WeaponDef): number {
	return HELD.has(def.kind) ? def.damage * 60 : (def.damage * 60) / Math.max(1, def.cooldown + def.windup);
}

/** Whether a blow struck from tank `i` at (px, py) lands on an enemy: one near that point, or one it overlaps. */
function blowReaches(s: TanksState, c: TanksConst, i: number, px: number, py: number): boolean {
	const t = s.tanks[i]!;
	const team = teamOf(c, i);
	return s.tanks.some((o, j) => {
		if (!o.alive || o.air > 0 || teamOf(c, j) === team) return false;
		return blowLands(c, t, px, py, o, j);
	});
}

/**
 * Whether a blow struck by tank `t` at (px, py) lands on tank `o` (seat `j`): near that point,
 * overlapping the striker, or anywhere up to `MELEE_GAP` tiles off its hull within `MELEE_ARC`
 * headings of the turret (owner, 2026-12-14: a blow reaches a cell's width, not only touching).
 */
function blowLands(c: TanksConst, t: Pick<TankState, 'x' | 'y' | 'dir'>, px: number, py: number, o: TankState, j: number): boolean {
	const extra = bulk(c, j);
	const near = (o.x - px) ** 2 + (o.y - py) ** 2 < (TUNE.MELEE_RADIUS + extra) ** 2;
	const dx = o.x - t.x;
	const dy = o.y - t.y;
	const d = Math.sqrt(dx * dx + dy * dy);
	if (near || d < TANK_HIT_R * 2 + extra) return true;
	return d - TANK_HIT_R * 2 - extra <= TUNE.MELEE_GAP && Math.abs(dirDelta(t.dir, dirOf(dx, dy))) <= TUNE.MELEE_ARC;
}

/**
 * The tool a tank draws by itself, keeping the weapon it holds. Pressed up against a tree, a
 * brick wall or a rock: the tool it owns that breaks that block fastest, when it does better than
 * the weapon in hand. Up against an enemy: the blow weapon it owns that hits a tank hardest.
 * −1 when nothing is drawn.
 */
export function toolFor(s: TanksState, c: TanksConst, i: number): number {
	const t = s.tanks[i]!;
	const px = t.x + DIR_X[t.dir]! * TUNE.MELEE_REACH;
	const py = t.y + DIR_Y[t.dir]! * TUNE.MELEE_REACH;
	const cell = cellAt(c, px, py);
	if (cell < 0 || crossesWall(s, c, t.x, t.y, px, py)) return -1;
	const tile = s.tile[cell]!;
	const block = isBlock(tile);
	if (!block && !blowReaches(s, c, i, px, py)) return -1;
	let best = -1;
	let rate = block ? wearRate(WEAPONS[t.weapon]!, tile) : 0;
	for (let w = 0; w < WEAPONS.length; w++) {
		const def = WEAPONS[w]!;
		if (!isTool(w) || !(t.weapons & (1 << w))) continue;
		const does = block ? wearRate(def, tile) : blowRate(def);
		if (does <= rate) continue;
		best = w;
		rate = does;
	}
	return best;
}

export function spawn(
	s: TanksState,
	c: TanksConst,
	i: number,
	weapon: number,
	kind: number,
	x: number,
	y: number,
	vx: number,
	vy: number,
	life: number,
	dmg = 0,
	bounce = 0
): Bullet {
	const b: Bullet = {
		id: s.nextId++,
		kind,
		owner: i,
		team: teamOf(c, i),
		x,
		y,
		vx,
		vy,
		life,
		weapon,
		damage: dmg,
		bounce,
		dir: dirOf(vx, vy),
		pierce: 0,
	};
	s.bullets.push(b);
	return b;
}

function stepBurst(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[t.weapon]!;
	if (--t.burstTimer > 0) return;
	volley(s, c, i, t.weapon);
	t.burstTimer = def.burstGap;
	if (--t.burstLeft === 0) t.cooldown = def.cooldown;
}

/**
 * A four-way shot adds a volley every quarter turn. Triple shot fans each volley by the
 * spread in `items.csv`, rounded to the nearest heading to 30 degrees by default.
 */
function gunFan(t: TankState): number[] {
	const spread = ITEMS[Item.tripleShot]!.amount;
	const ways = t.triple > 0 ? [0, -spread, spread] : [0];
	if (t.twin === 0) return ways;
	return [0, DIRS / 4, DIRS / 2, (DIRS * 3) / 4].flatMap((base) => ways.map((d) => base + d));
}

/**
 * One volley: `shots` fanned `spread` apart, each made of `pellets` shells scattered by `jitter`,
 * set `parallel` apart side by side. Each volley follows the directions set by `gunFan`.
 * `offset` moves the whole volley sideways: the barrel
 * of a rocket pod it leaves from. `damage` is each shell's, when it is not the weapon's own (the
 * money cannon).
 */
function volley(s: TanksState, c: TanksConst, i: number, w: number, offset = 0, damage = WEAPONS[w]!.damage): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[w]!;
	for (const ahead of gunFan(t)) {
		projectileVolley(s, c, i, w, t.x, t.y, t.dir, ahead, offset, damage, 0.3, `tank:${i}`);
	}
	if (t.twin === 0) kick(t, t.dir, def.recoil);
	ev(s, 'shot', t.x, t.y, i);
}

function projectileVolley(
	s: TanksState, c: TanksConst, i: number, w: number, x: number, y: number, heading: number,
	ahead: number, offset: number, damage: number, muzzle: number, source: string
): void {
	const def = WEAPONS[w]!;
	for (let k = 0; k < def.shots; k++) {
		const centred = k - (def.shots - 1) / 2;
		for (let p = 0; p < def.pellets; p++) {
			const jitter = def.jitter
				? frameDraw(c.seed, s.tick, source, `jitter:${ahead}:${k}:${p}`, (r) =>
						r.int(-def.jitter, def.jitter)
					)
				: 0;
			const dir = wrapDir(heading + ahead + Math.round(centred * def.spread) + jitter);
			const ux = DIR_X[dir]!;
			const uy = DIR_Y[dir]!;
			const side = centred * def.parallel + offset;
			const sx = x + ux * muzzle - uy * side;
			const sy = y + uy * muzzle + ux * side;
			if (i < 0 && crossesWall(s, c, x, y, sx, sy)) continue;
			const shot = spawn(
				s,
				c,
				i,
				w,
				BulletKind.shell,
				sx,
				sy,
				ux * def.speed,
				uy * def.speed,
				def.life,
				damage,
				def.bounce
			);
			if (i < 0) shot.fixedTurret = cellAt(c, x, y);
		}
	}
}

/**
 * Walk a ray out from tank `i` along heading `dir` — its turret's, unless told — until something
 * stops it. Returns how far it got. A ray that `pops` sets off every bomb and rocket it passes.
 */
function ray(
	s: TanksState,
	c: TanksConst,
	i: number,
	range: number,
	hit: (cell: number, tank: number, d: number) => boolean,
	dir = s.tanks[i]!.dir,
	pops = false,
	handDamage: number | ((distance: number) => number) = 0,
	t: Pick<TankState, 'x' | 'y'> = s.tanks[i]!
): number {
	const ux = DIR_X[dir]!;
	const uy = DIR_Y[dir]!;
	const originCell = cellAt(c, t.x, t.y);
	let px = t.x;
	let py = t.y;
	for (let d = 0.4; d <= range; d += 0.2) {
		const x = t.x + ux * d;
		const y = t.y + uy * d;
		const cell = cellAt(c, x, y);
		if (cell < 0 || crossesWall(s, c, px, py, x, y)) return d;
		px = x;
		py = y;
		if (i < 0 && cell === originCell) continue;
		if (pops) shootDown(s, i, x, y);
		const damage = typeof handDamage === 'number' ? handDamage : handDamage(d);
		if (damage > 0 && hitRobotHands(s, c, i, x, y, 0.08, damage)) return d;
		const tank = stopsShots(s.tile[cell]!) ? -1 : shotTarget(s, c, teamOf(c, i), x, y, 0);
		if ((stopsShots(s.tile[cell]!) || tank >= 0) && hit(cell, tank, d)) return d;
	}
	return range;
}

/**
 * Auto-aim: the heading to the enemy with the least HP among those within `AUTO_AIM_RANGE` that a
 * shell could reach in a straight line — the nearer of two equally hurt ones. The hull's heading
 * when there is none.
 */
export function autoAim(s: TanksState, c: TanksConst, i: number): number {
	const t = s.tanks[i]!;
	const team = teamOf(c, i);
	let best = -1;
	let bestHp = Infinity;
	let bestD = Infinity;
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (j === i || !o.alive || o.air > 0 || teamOf(c, j) === team) continue;
		const d = (o.x - t.x) ** 2 + (o.y - t.y) ** 2;
		if (d > TUNE.AUTO_AIM_RANGE ** 2 || !clearShot(s, c, t.x, t.y, o.x, o.y)) continue;
		if (o.hp > bestHp || (o.hp === bestHp && d >= bestD)) continue;
		best = j;
		bestHp = o.hp;
		bestD = d;
	}
	const o = s.tanks[best];
	return o ? dirOf(o.x - t.x, o.y - t.y) : t.body;
}

/** Where the aiming line ends, and what is there: an enemy, a block or wall, or open ground at the end of the weapon's reach. */
export type AimMark = { x: number; y: number; on: 'tank' | 'block' | 'open' };

/** Where a mortar in tank `i`'s bomb slot would come down now, or null when the slot holds none. */
export function mortarMark(s: TanksState, c: TanksConst, i: number): AimMark | null {
	const t = s.tanks[i]!;
	if (t.bomb < 0 || WEAPONS[t.bomb]!.kind !== 'mortar') return null;
	const d = mortarRange(s, c, i, t.dir);
	const x = Math.max(0, Math.min(c.w - 0.01, t.x + DIR_X[t.dir]! * d));
	const y = Math.max(0, Math.min(c.h - 0.01, t.y + DIR_Y[t.dir]! * d));
	const under = enemyNear(s, c, teamOf(c, i), x, y, WEAPONS[t.bomb]!.splash + TANK_HIT_R) >= 0;
	return { x, y, on: under ? 'tank' : 'open' };
}

/** What a shot of the weapon in tank `i`'s hand would hit if it were fired now — the end of the aiming line, read from the state and changing nothing. */
export function aimMark(s: TanksState, c: TanksConst, i: number): AimMark {
	const t = s.tanks[i]!;
	const ux = DIR_X[t.dir]!;
	const uy = DIR_Y[t.dir]!;
	const at = (d: number, on: AimMark['on']): AimMark => ({ x: t.x + ux * d, y: t.y + uy * d, on });
	if (toolFor(s, c, i) >= 0) {
		const px = t.x + ux * TUNE.MELEE_REACH;
		const py = t.y + uy * TUNE.MELEE_REACH;
		return at(TUNE.MELEE_REACH, blowReaches(s, c, i, px, py) ? 'tank' : 'block');
	}
	const def = WEAPONS[t.weapon]!;
	const reach = def.kind === 'shell' || def.kind === 'money' ? def.speed * def.life : def.life;
	let on: AimMark['on'] = 'open';
	const d = ray(s, c, i, reach, (_cell, tank) => {
		on = tank >= 0 ? 'tank' : 'block';
		return true;
	});
	return at(d, d < reach && on === 'open' ? 'block' : on);
}

function beamStrength(distance: number): number {
	return Math.max(0, 1 - Math.max(0, Math.floor(distance + 1e-9) - 5) / 20);
}

function fireBeam(s: TanksState, c: TanksConst, i: number, def: WeaponDef): void {
	const t = s.tanks[i]!;
	for (const ahead of gunFan(t)) {
		const dir = wrapDir(t.dir + ahead);
		const len = ray(
			s,
			c,
			i,
			def.life,
			(cell, tank) => {
				const [x, y] = tank < 0 ? cellCenter(c, cell) : [s.tanks[tank]!.x, s.tanks[tank]!.y];
				const share = beamStrength((x - t.x) * DIR_X[dir]! + (y - t.y) * DIR_Y[dir]!);
				if (share === 0) return false;
				if (tank >= 0) hurtTank(s, c, tank, def.damage * share, i, s.tick % 10 !== 0);
				else {
					const [tree, brick, rock] = def.tileDmg;
					hitTile(s, c, cell, [tree * share, brick * share, rock * share], def.damage * share, i);
				}
				return true;
			},
			dir,
			true,
			(distance) => beamStrength(distance) * def.damage
		);
		t.rays.push({ kind: 'beam', dir, len });
	}
	if (s.tick % 6 === 0) ev(s, 'beam', t.x, t.y);
}

/**
 * The boss's and the robot's pillar of light, `half` tiles to either side, from the turret to the
 * far edge of the arena. It wears down every block and turret it crosses and burns every enemy
 * standing in it; only steel, a stall and an edge wall stop it.
 */
export function lightPillar(s: TanksState, c: TanksConst, i: number, def: WeaponDef, half: number): void {
	const t = s.tanks[i]!;
	const ux = DIR_X[t.dir]!;
	const uy = DIR_Y[t.dir]!;
	const worn = new Set<number>();
	let px = t.x;
	let py = t.y;
	let len = 0.4;
	for (let d = 0.4; d <= c.w + c.h; d += 0.2) {
		const x = t.x + ux * d;
		const y = t.y + uy * d;
		const cell = cellAt(c, x, y);
		if (cell < 0 || crossesWall(s, c, px, py, x, y)) break;
		const tile = s.tile[cell]!;
		if (tile === Tile.steel || tile === Tile.stall) break;
		px = x;
		py = y;
		len = d;
		if ((isBlock(tile) || tile === Tile.turret) && !worn.has(cell)) {
			worn.add(cell);
			hitTile(s, c, cell, def.tileDmg, def.damage, i, true);
		}
	}
	burnAlong(s, c, i, def, t.dir, len, half);
	t.pillar = len;
	if (s.tick % 6 === 0) ev(s, 'beam', t.x, t.y);
}

/** Half the width of the super aurora cannon's pillar, in tiles, until it thickens. */
export const AURORA_HALF = 0.45;

/**
 * The super aurora cannon (owner, 2026-12-14): a pillar of light from the turret that stops at the
 * first thing in its way — any block, steel, a turret, a stall, an edge wall — and burns through
 * it, `1 / AURORA_BORE_FRAMES` of it a frame, so one obstacle after another gives way. Under
 * `AURORA_THICK_2` rounds left it is twice as wide, under `AURORA_THICK_4` four times, under
 * `AURORA_THICK_8` eight times (owner, 2026-12-15). Every enemy in it burns.
 */
function fireAurora(s: TanksState, c: TanksConst, i: number, def: WeaponDef): void {
	const t = s.tanks[i]!;
	const hit = new Set<number>();
	for (const ahead of gunFan(t)) {
		const dir = wrapDir(t.dir + ahead);
		const len = boreAlong(s, c, i, dir, t.x, t.y);
		burnAlong(s, c, i, def, dir, len, AURORA_HALF * auroraWidth(t), hit);
		t.rays.push({ kind: 'aurora', dir, len });
		if (ahead === 0) t.pillar = len;
	}
	if (s.tick % 6 === 0) ev(s, 'beam', t.x, t.y);
}

function boreAlong(s: TanksState, c: TanksConst, i: number, dir: number, originX: number, originY: number, active = true): number {
	const ux = DIR_X[dir]!;
	const uy = DIR_Y[dir]!;
	const originCell = cellAt(c, originX, originY);
	let px = originX;
	let py = originY;
	let len = 0.4;
	for (let d = 0.4; d <= c.w + c.h; d += 0.2) {
		const x = originX + ux * d;
		const y = originY + uy * d;
		const cell = cellAt(c, x, y);
		if (cell < 0) break;
		const wall = crossedWall(s, c, px, py, x, y);
		if (wall >= 0) {
			if (active) boreWall(s, c, wall);
			break;
		}
		if ((i >= 0 || cell !== originCell) && stopsPillar(s.tile[cell]!)) {
			if (active) boreCell(s, c, cell, i);
			break;
		}
		px = x;
		py = y;
		len = d;
	}
	return len;
}

export function fireFixedTurret(s: TanksState, c: TanksConst, cell: number, w: number, interval: number): void {
	const elapsed = s.tick - TUNE.READY_FRAMES;
	const phase = elapsed % interval;
	const firing = elapsed >= interval;
	const def = WEAPONS[w]!;
	const dir = s.aim[cell]!;
	const [x, y] = cellCenter(c, cell);
	const origin = { x, y, dir };
	const ux = DIR_X[dir]!;
	const uy = DIR_Y[dir]!;
	const held = firing && phase < FPS / 2;

	if (def.kind === 'aurora') {
		const warning = phase >= interval - FPS / 2;
		if (!held && !warning) return;
		const len = boreAlong(s, c, -1, dir, x, y, held);
		if (held) {
			burnAlong(s, c, -1, def, dir, len, AURORA_HALF, undefined, [x, y]);
			if (s.tick % 6 === 0) ev(s, 'beam', x, y);
		}
		s.turretBeams.push({ cell, len, warning, weapon: w });
	} else if (def.kind === 'flame' && held) {
		flamesFrom(s, c, -1, def, origin, [dir], (_, len) => {
			s.turretBeams.push({ cell, len, warning: false, weapon: w });
			if (s.tick % 5 === 0) ev(s, 'flame', x, y, dir, len);
		});
	} else if (def.kind === 'beam' && held) {
		const len = ray(s, c, -1, def.life, (at, tank, distance) => {
			const share = beamStrength(distance);
			if (share === 0) return false;
			if (tank >= 0) hurtTank(s, c, tank, def.damage * share, -1, s.tick % 10 !== 0);
			else {
				const [tree, brick, rock] = def.tileDmg;
				hitTile(s, c, at, [tree * share, brick * share, rock * share], def.damage * share, -1);
			}
			return true;
		}, dir, true, (distance) => beamStrength(distance) * def.damage, origin);
		s.turretBeams.push({ cell, len, warning: false, weapon: w });
		if (s.tick % 6 === 0) ev(s, 'beam', x, y);
	} else if (isTool(w)) {
		if (!firing || phase >= (def.kind === 'drill' ? FPS / 2 : 6)) return;
		if (def.kind === 'drill' || phase === 0) strike(s, c, -1, def, origin);
		s.turretBeams.push({ cell, len: TUNE.MELEE_REACH, warning: false, weapon: w });
		if (phase === 0) ev(s, 'swing', x, y, -1);
	} else if (firing && phase === 0 && def.kind === 'rail') {
		railShot(s, c, -1, dir, def, origin);
	} else if (firing && phase === 0 && (def.kind === 'mortar' || def.kind === 'bomb' || def.kind === 'c4')) {
		if (def.kind === 'mortar') {
			const speed = Math.max(TUNE.MORTAR_MIN_RANGE, def.life) / TUNE.MORTAR_FLIGHT;
			spawn(s, c, -1, w, BulletKind.mortar, x, y, ux * speed, uy * speed, TUNE.MORTAR_FLIGHT);
		} else {
			const at = cellAt(c, x + ux, y + uy);
			if (at < 0 || !isGround(s.tile[at]!) || crossesWall(s, c, x, y, x + ux, y + uy)) return;
			const [bx, by] = cellCenter(c, at);
			if (def.kind === 'c4') {
				const charge = s.bullets.find((b) => b.kind === BulletKind.c4 && b.fixedTurret === cell);
				if (charge) charge.life = 0;
				else spawn(s, c, -1, w, BulletKind.c4, bx, by, 0, 0, 1).fixedTurret = cell;
			} else spawn(s, c, -1, w, BulletKind.bomb, bx, by, 0, 0, TUNE.BOMB_FUSE_FRAMES);
		}
		ev(s, 'turret', x, y, dir);
	} else if (firing && (def.kind === 'shell' || def.kind === 'money' || def.kind === 'rocket')) {
		const gap = Math.max(1, def.burstGap);
		const volley = phase / gap;
		if (!Number.isInteger(volley) || volley >= def.burst) return;
		const offset = (volley - (def.burst - 1) / 2) * def.parallel;
		projectileVolley(s, c, -1, w, x, y, dir, 0, offset, def.damage, 0.72, `turret:${cell}`);
		ev(s, 'turret', x, y, dir);
	}
}

/** How many times its usual width tank `t`'s aurora pillar is, by the rounds it has left: 1, 2, 4 or 8. */
export function auroraWidth(t: TankState): number {
	if (t.rounds <= TUNE.AURORA_THICK_8) return 8;
	if (t.rounds <= TUNE.AURORA_THICK_4) return 4;
	return t.rounds <= TUNE.AURORA_THICK_2 ? 2 : 1;
}

function stopsPillar(tile: number): boolean {
	return stopsShots(tile) || tile === Tile.stall;
}

/**
 * A frame of the super aurora cannon on what stands in `cell`. A block or a turret loses
 * `1 / AURORA_BORE_FRAMES` of its full HP; steel and a stall, which have none, give way after that
 * many frames (`TanksState.bore`). What a stall sold, or a block hid, is left lying there.
 */
function boreCell(s: TanksState, c: TanksConst, cell: number, i: number): void {
	const tile = s.tile[cell]!;
	const [x, y] = cellCenter(c, cell);
	const full = blockHp(tile);
	const frames = Math.max(1, TUNE.AURORA_BORE_FRAMES);
	if (full > 0) {
		s.hp[cell] = s.hp[cell]! - full / frames;
		if (s.hp[cell]! > full * 1e-6) return;
		hitTile(s, c, cell, [99, 99, 99], Infinity, i, true);
		return;
	}
	if (++s.bore[cell]! < frames) return;
	s.bore[cell] = 0;
	s.tile[cell] = Tile.floor;
	ev(s, 'break', x, y, tile === Tile.steel ? Tile.rock : Tile.brick);
}

/** A frame of the super aurora cannon on edge wall `edge` (`TanksState.wallBore`): after `AURORA_BORE_FRAMES` it is gone. */
function boreWall(s: TanksState, c: TanksConst, edge: number): void {
	if (++s.wallBore[edge]! < Math.max(1, TUNE.AURORA_BORE_FRAMES)) return;
	s.wallBore[edge] = 0;
	const cell = edge >> 1;
	const north = (edge & 1) === 0;
	s.walls[cell] = s.walls[cell]! & ~(north ? Wall.north : Wall.west);
	ev(s, 'break', (cell % c.w) + (north ? 0.5 : 0), Math.floor(cell / c.w) + (north ? 0 : 0.5), Tile.brick);
}

/** Every enemy within `half` of the pillar from tank `i`, `len` tiles long, takes `def.damage` this frame. */
function burnAlong(
	s: TanksState,
	c: TanksConst,
	i: number,
	def: WeaponDef,
	dir: number,
	len: number,
	half: number,
	hit?: Set<number>,
	origin: readonly [number, number] = [s.tanks[i]!.x, s.tanks[i]!.y]
): void {
	const [x, y] = origin;
	const ux = DIR_X[dir]!;
	const uy = DIR_Y[dir]!;
	const team = teamOf(c, i);
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (j === i || !o.alive || o.air > 0 || teamOf(c, j) === team) continue;
		const along = (o.x - x) * ux + (o.y - y) * uy;
		const across = Math.abs((o.x - x) * uy - (o.y - y) * ux);
		const r = TANK_HIT_R + bulk(c, j);
		if (along <= 0 || along > len + r || across >= half + r || hit?.has(j)) continue;
		hurtTank(s, c, j, def.damage, i, s.tick % 10 !== 0);
		hit?.add(j);
	}
}

/** A drill grinds at whatever is in front for as long as the trigger is held. */
function drill(s: TanksState, c: TanksConst, i: number, w: number): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[w]!;
	t.swing = 2;
	t.swingWith = w;
	const px = t.x + DIR_X[t.dir]! * TUNE.MELEE_REACH;
	const py = t.y + DIR_Y[t.dir]! * TUNE.MELEE_REACH;
	if (s.tick % 8 === 0) ev(s, 'chip', px, py, Tile.rock);
	if (crossesWall(s, c, t.x, t.y, px, py)) return;
	hitRobotHands(s, c, i, px, py, TUNE.MELEE_RADIUS, def.damage);
	const cell = cellAt(c, px, py);
	if (cell >= 0 && stopsShots(s.tile[cell]!)) hitTile(s, c, cell, def.tileDmg, def.damage, i, true);
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || o.air > 0 || teamOf(c, j) === teamOf(c, i)) continue;
		if (!blowLands(c, t, px, py, o, j)) continue;
		hurtTank(s, c, j, def.damage, i, s.tick % 12 !== 0);
		hold(o);
	}
}

function fireFlame(s: TanksState, c: TanksConst, i: number, def: WeaponDef): void {
	const t = s.tanks[i]!;
	const dirs = gunFan(t).map((ahead) => wrapDir(t.dir + ahead));
	flamesFrom(s, c, i, def, t, dirs, (dir, len) => t.rays.push({ kind: 'flame', dir, len }));
	if (s.tick % 5 === 0) ev(s, 'flame', t.x, t.y, t.dir, t.rays[0]!.len);
}

function flamesFrom(
	s: TanksState, c: TanksConst, i: number, def: WeaponDef, t: Pick<TankState, 'x' | 'y'>,
	dirs: readonly number[], draw: (dir: number, len: number) => void
): void {
	const team = teamOf(c, i);
	for (const dir of dirs) {
		const len = flameRay(s, c, i, def, dir, t);
		draw(dir, len);
		// Ignition persists on ground the flame passed over.
		for (let d = 0.6; d < len; d += 0.5) {
			const cell = cellAt(c, t.x + DIR_X[dir]! * d, t.y + DIR_Y[dir]! * d);
			if (cell < 0 || !isGround(s.tile[cell]!) || s.tile[cell] === Tile.water) continue;
			s.flames[cell] = TUNE.GROUND_FIRE_FRAMES;
			s.flameTeam[cell] = team;
		}
	}
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || o.air > 0 || teamOf(c, j) === team) continue;
		const dx = o.x - t.x;
		const dy = o.y - t.y;
		const extra = bulk(c, j);
		const distance2 = dx * dx + dy * dy;
		if (distance2 > (def.life + TANK_HIT_R + extra) ** 2) continue;
		const overlapping = distance2 < (TANK_HIT_R * 2 + extra) ** 2;
		const heading = dirOf(dx, dy);
		if (
			!overlapping &&
			(!dirs.some((dir) => Math.abs(dirDelta(dir, heading)) <= FLAME_CONE) ||
				!clearShot(s, c, t.x, t.y, o.x, o.y))
		)
			continue;
		hurtTank(s, c, j, def.damage, i, s.tick % 10 !== 0);
		o.singed = true;
	}
}

function flameRay(s: TanksState, c: TanksConst, i: number, def: WeaponDef, dir: number, origin: Pick<TankState, 'x' | 'y'>): number {
	return ray(
		s,
		c,
		i,
		def.life,
		(cell, tank) => {
			if (tank >= 0) return false;
			if (s.tile[cell] === Tile.tree && s.flames[cell] === 0) {
				s.flames[cell] = TUNE.TREE_BURN_FRAMES;
				s.flameTeam[cell] = -1;
			}
			if (isBlock(s.tile[cell]!)) hitTile(s, c, cell, def.tileDmg, def.damage, i);
			return true;
		},
		dir,
		true,
		def.damage,
		origin
	);
}

/** A rail from tank `i` along heading `dir`, straight across the map: through every tank, tree and brick wall; rock, steel and walls stop it. */
export function railShot(s: TanksState, c: TanksConst, i: number, dir: number, def: WeaponDef,
	t: Pick<TankState, 'x' | 'y'> = s.tanks[i]!
): void {
	const hits = new Set<number>();
	const len = ray(
		s,
		c,
		i,
		c.w + c.h,
		(cell, tank) => {
			if (tank >= 0) {
				if (hits.has(tank)) return false;
				hits.add(tank);
				hurtTank(s, c, tank, def.damage, i);
				return false;
			}
			const tile = s.tile[cell]!;
			hitTile(s, c, cell, def.tileDmg, def.damage, i);
			return tile !== Tile.tree && tile !== Tile.brick;
		},
		dir,
		true,
		def.damage,
		t
	);
	ev(s, 'rail', t.x, t.y, dir, t.x + DIR_X[dir]! * len, t.y + DIR_Y[dir]! * len);
}

/**
 * A blow that lands, or a drill grinding, holds the enemy where it is for `MELEE_STOP_FRAMES`: up
 * close, whoever lands first decides a lot. A tank winding up a blow of its own is not held.
 */
function hold(o: TankState): void {
	if (o.alive && o.shield === 0 && o.windup === 0) o.stop = Math.max(o.stop, TUNE.MELEE_STOP_FRAMES);
}

/** A melee blow: the block in front of the turret, and every enemy within reach of that point. */
function strike(
	s: TanksState, c: TanksConst, i: number, def: WeaponDef, t: Pick<TankState, 'x' | 'y' | 'dir'> = s.tanks[i]!
): void {
	const px = t.x + DIR_X[t.dir]! * TUNE.MELEE_REACH;
	const py = t.y + DIR_Y[t.dir]! * TUNE.MELEE_REACH;
	if (crossesWall(s, c, t.x, t.y, px, py)) {
		ev(s, 'clink', px, py);
		return;
	}
	const cell = cellAt(c, px, py);
	if (cell >= 0 && cell !== cellAt(c, t.x, t.y) && stopsShots(s.tile[cell]!)) hitTile(s, c, cell, def.tileDmg, def.damage, i);
	shootDown(s, i, px, py, TUNE.MELEE_RADIUS);
	hitRobotHands(s, c, i, px, py, Math.max(TUNE.MELEE_RADIUS, def.splash), def.damage, true);
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || o.air > 0 || teamOf(c, j) === teamOf(c, i)) continue;
		// A blow with a `splash` (the hammer) also lands on anything that close to where it comes down.
		const slam = def.splash > 0 && (o.x - px) ** 2 + (o.y - py) ** 2 < (def.splash + bulk(c, j)) ** 2;
		if (!slam && !blowLands(c, t, px, py, o, j)) continue;
		hurtTank(s, c, j, def.damage, i);
		hold(o);
	}
}

//flight========================================================================

/** Test the expanding shell's leading half. Keep the centre line first for piercing. */
function shellCell(s: TanksState, c: TanksConst, b: Bullet): number {
	const centre = cellAt(c, b.x, b.y);
	const r = b.radius;
	if (!r || r <= GIANT_R || centre < 0 || stopsShots(s.tile[centre]!)) return centre;
	for (let y = Math.max(0, Math.floor(b.y - r)); y <= Math.min(c.h - 1, b.y + r); y++) {
		for (let x = Math.max(0, Math.floor(b.x - r)); x <= Math.min(c.w - 1, b.x + r); x++) {
			const cell = y * c.w + x;
			if (!stopsShots(s.tile[cell]!)) continue;
			const dx = x + 0.5 - b.x;
			const dy = y + 0.5 - b.y;
			if (dx * b.vx + dy * b.vy < 0) continue;
			if (Math.max(0, Math.abs(dx) - 0.5) ** 2 + Math.max(0, Math.abs(dy) - 0.5) ** 2 < r * r)
				return cell;
		}
	}
	return centre;
}

/** Sweep a round shot against square hulls. CPU tanks include their wheels, humans only the body.
 * Test both ends and the closest point on the segment to each potentially grazed corner. */
function shotTarget(
	s: TanksState, c: TanksConst, team: number, px: number, py: number, radius: number,
	vx = 0, vy = 0, owner = -1
): number {
	const length2 = vx * vx + vy * vy;
	for (let j = 0; j < s.tanks.length; j++) {
		const tank = s.tanks[j]!;
		if (j === owner || !tank.alive || tank.air > 0 || (team >= 0 && teamOf(c, j) === team)) continue;
		const player = c.config.players[j]!;
		// At 64 px/tile the player body is 36 px across. Elite tracks extend to 34 px per side.
		const half = isBoss(c, j) ? hullHalf(c, j) : player.cpu ? (player.grade === 3 ? 0.54 : 0.41) : 0.28;
		const x = px - tank.x;
		const y = py - tank.y;
		const reach = half + radius;
		if (Math.abs(x) > reach + Math.abs(vx) || Math.abs(y) > reach + Math.abs(vy)) continue;
		const overlaps = (dx: number, dy: number) =>
			Math.max(0, Math.abs(dx) - half) ** 2 + Math.max(0, Math.abs(dy) - half) ** 2 <= radius ** 2;
		if (overlaps(x, y) || overlaps(x + vx, y + vy)) return j;
		if (!length2) continue;
		for (const cx of [-half, half]) {
			for (const cy of [-half, half]) {
				const t = ((cx - x) * vx + (cy - y) * vy) / length2;
				if (t > 0 && t < 1 && overlaps(x + t * vx, y + t * vy)) return j;
			}
		}
	}
	return -1;
}

/** Returns false when the bullet is spent. */
export function stepBullet(s: TanksState, c: TanksConst, b: Bullet): boolean {
	if (b.kind === BulletKind.bomb) {
		if (--b.life > 0) return true;
		burst(s, c, b);
		return false;
	}
	if (b.kind === BulletKind.c4) {
		// A charge whose owner is gone can never be set off: it is taken off the field.
		if (b.fixedTurret !== undefined) {
			if (s.tile[b.fixedTurret] !== Tile.turret) return false;
		} else if (!s.tanks[b.owner]!.alive) return false;
		if (b.life > 0) return true;
		burst(s, c, b);
		return false;
	}
	if (b.kind === BulletKind.lob) {
		b.x += b.vx;
		b.y += b.vy;
		if (--b.life > 0) return true;
		b.kind = BulletKind.bomb;
		b.life = TUNE.BOMB_FUSE_FRAMES;
		b.vx = 0;
		b.vy = 0;
		return true;
	}
	if (b.kind === BulletKind.mortar) {
		b.x += b.vx;
		b.y += b.vy;
		if (--b.life > 0 && cellAt(c, b.x, b.y) >= 0) return true;
		const [x, y] = [Math.max(0, Math.min(c.w - 0.01, b.x)), Math.max(0, Math.min(c.h - 0.01, b.y))];
		b.x = x;
		b.y = y;
		burst(s, c, b);
		return false;
	}
	const flight = WEAPONS[b.weapon]!;
	if (flight.homing) steerMissile(s, c, b);
	if (flight.accel) speedUp(b, flight.accel);
	if (!flight.homing && c.config.stage !== undefined && c.config.guidance && b.owner >= 0 && !c.config.players[b.owner]!.cpu)
		guideShot(s, c, b, c.config.guidance);

	const px = b.x;
	const py = b.y;
	b.x += b.vx;
	b.y += b.vy;
	b.life--;
	const cell = shellCell(s, c, b);
	const wall = crossesWall(s, c, px, py, b.x, b.y);

	if (cell < 0 || wall || stopsShots(s.tile[cell]!)) {
		if (b.bounce > 0) {
			bounce(s, c, b, px, py);
			return true;
		}
		if (cell >= 0 && !wall && stopsShots(s.tile[cell]!)) {
			const broke = hitTile(s, c, cell, tileDamage(b), b.damage, b.owner);
			if (broke && b.kind === BulletKind.giant && --b.pierce > 0) return true;
			impact(s, c, b, px, py);
		} else {
			ev(s, 'clink', px, py);
			impact(s, c, b, px, py);
		}
		return false;
	}
	// A shot that meets a bomb or a rocket sets it off, and is spent.
	if (shootDown(s, b.owner, b.x, b.y, Math.max(FRAGILE_R, b.radius ?? 0), b)) {
		impact(s, c, b, b.x, b.y);
		return false;
	}
	// Checked where the shell was as well as where it is: a shell fired point-blank at a tank
	// overlapping the gun starts out already past its middle.
	const playerShot = b.owner >= 0 && !c.config.players[b.owner]!.cpu;
	const radius = (b.radius ?? (b.kind === BulletKind.charged ? 9 / TILE_PX : SHELL_R)) + (playerShot ? 1 / TILE_PX : 0);
	const handDamage = b.kind === BulletKind.shell && flight.splash ? 0 : b.damage;
	if (hitRobotHands(s, c, b.owner, b.x, b.y, radius, handDamage)) {
		impact(s, c, b, b.x, b.y);
		return false;
	}
	const hit = shotTarget(s, c, b.team, px, py, radius, b.x - px, b.y - py, b.owner);
	if (hit >= 0) {
		const def = WEAPONS[b.weapon]!;
		const target = s.tanks[hit]!;
		// An ordinary tank is knocked along the shell's flight; on the boss, where the shell lands is what counts.
		if (b.kind !== BulletKind.shell || !def.splash)
			hurtTank(
				s,
				c,
				hit,
				b.damage,
				b.owner,
				false,
				isBoss(c, hit) ? [px, py] : [target.x - b.vx, target.y - b.vy]
			);
		if (b.kind === BulletKind.giant && !s.tanks[hit]!.alive && --b.pierce > 0) return true;
		impact(s, c, b, b.x, b.y);
		return false;
	}
	if (b.life > 0) return true;
	impact(s, c, b, b.x, b.y);
	return false;
}

function tileDamage(b: Bullet): readonly [number, number, number] {
	if (b.kind === BulletKind.charged) return CHARGED_SHOTS[0]!.tileDmg;
	if (b.kind === BulletKind.giant) return CHARGED_SHOTS[CHARGED_SHOTS.length - 1]!.tileDmg;
	if (b.owner < 0 && b.fixedTurret === undefined) return [0, 0, 0];
	return WEAPONS[b.weapon]!.tileDmg;
}

/** What a shell does where it stops: a splash shell blows up. */
function impact(s: TanksState, c: TanksConst, b: Bullet, x: number, y: number): void {
	if (b.kind === BulletKind.charged || b.kind === BulletKind.giant) {
		ev(s, 'discharge', x, y, b.radius ?? 9 / TILE_PX);
		return;
	}
	if (b.kind !== BulletKind.shell || (b.owner < 0 && b.fixedTurret === undefined && b.weapon !== Weapon.nuke)) return;
	const def = WEAPONS[b.weapon]!;
	if (b.weapon === Weapon.nuke) {
		blast(s, c, x, y, def.splash, b.damage, def.tileDmg, b.owner, false, false, true);
		s.nukes.push({ x, y, radius: def.splash, owner: b.owner, start: s.tick });
	} else if (def.kind === 'rocket') blast(s, c, x, y, 1, b.damage, def.tileDmg, b.owner, false, true);
	else if (def.splash) blast(s, c, x, y, def.splash, b.damage, def.tileDmg, b.owner);
}

/** Each blast deals three pulses, one per second, to tanks still within its circle. */
export function stepNukes(s: TanksState, c: TanksConst): void {
	if (!s.nukes.length) return;
	s.nukes = s.nukes.filter(({ x, y, radius, owner, start }) => {
		const age = s.tick - start;
		if (age > 0 && age <= 3 * FPS && age % FPS === 0) {
			const team = teamOf(c, owner);
			s.tanks.forEach((tank, j) => {
				if (!tank.alive || tank.air > 0 || (j !== owner && teamOf(c, j) === team)) return;
				if (j === owner && isBoss(c, j)) return;
				if ((tank.x - x) ** 2 + (tank.y - y) ** 2 < (radius + bulk(c, j)) ** 2)
					hurtTank(s, c, j, 100, owner, false, [x, y], true);
			});
		}
		return age < 3 * FPS;
	});
}

/** A bomb, a charge or a mortar shell goes off. A mortar never hurts the tank that fired it (owner, 2026-12-13). */
function burst(s: TanksState, c: TanksConst, b: Bullet): void {
	const def = WEAPONS[b.weapon]!;
	blast(s, c, b.x, b.y, 1, def.damage, def.tileDmg, b.owner, b.kind === BulletKind.mortar, true);
}

function bounce(s: TanksState, c: TanksConst, b: Bullet, px: number, py: number): void {
	b.bounce--;
	const stops = (x: number, y: number): boolean => {
		const cell = cellAt(c, x, y);
		return cell < 0 || stopsShots(s.tile[cell]!) || crossesWall(s, c, px, py, x, y);
	};
	const blockedX = stops(b.x, py);
	const blockedY = stops(px, b.y);
	if (blockedX || !blockedY) b.vx = -b.vx;
	if (blockedY || !blockedX) b.vy = -b.vy;
	b.dir = dirOf(b.vx, b.vy);
	b.x = px;
	b.y = py;
}

/** Keep the correction relative to launch (or the last bounce), never compound it.
 * At five the maximum slope is 1:5. A shell cannot turn back towards a passed target. */
function guideShot(s: TanksState, c: TanksConst, b: Bullet, level: number): void {
	const ux = DIR_X[b.dir]!;
	const uy = DIR_Y[b.dir]!;
	let nearest = Infinity;
	let slope = 0;
	for (let j = 0; j < s.tanks.length; j++) {
		const t = s.tanks[j]!;
		if (!t.alive || t.air > 0 || teamOf(c, j) === b.team) continue;
		const x = t.x - b.x;
		const y = t.y - b.y;
		const d2 = x * x + y * y;
		if (d2 > 25 || d2 >= nearest) continue;
		const forward = x * ux + y * uy;
		if (forward <= 0) continue;
		nearest = d2;
		slope = (y * ux - x * uy) / forward;
	}
	if (nearest === Infinity) return;
	const limit = Math.min(5, Math.max(0, level)) / 25;
	const side = Math.max(-limit, Math.min(limit, slope));
	const scale = Math.sqrt((b.vx * b.vx + b.vy * b.vy) / ((1 + side * side) * (ux * ux + uy * uy)));
	b.vx = (ux - uy * side) * scale;
	b.vy = (uy + ux * side) * scale;
}

function speedUp(b: Bullet, accel: number): void {
	const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
	if (v <= 0) return;
	const scale = Math.min(MAX_SHELL_SPEED, v + accel) / v;
	b.vx *= scale;
	b.vy *= scale;
}

const EJECT = FPS / 5;
const RAMP = FPS * 2 - EJECT;

function steerMissile(s: TanksState, c: TanksConst, b: Bullet): void {
	const def = WEAPONS[b.weapon]!;
	if (!b.missile) {
		const lateral = frameDraw(
			c.seed,
			s.tick,
			`tank:${b.owner}`,
			`eject:${b.id}`,
			(r) => (r.int(0, 1) ? 1 : -1) * (0.025 + r.next() * 0.045)
		);
		b.missile = { age: 0, lateral };
		// Replace the forward distance lost to ejection and the linear ramp.
		if (b.life > 1) b.life += EJECT + RAMP / 2;
	}
	const age = ++b.missile.age;
	if (age <= EJECT) {
		const v = b.missile.lateral * (1 - age / EJECT);
		b.vx = -DIR_Y[b.dir]! * v;
		b.vy = DIR_X[b.dir]! * v;
		return;
	}
	const n = age - EJECT;
	const speed = def.speed * Math.min(1, n / RAMP);
	// Quantize cumulative turn by distance so slow missiles keep the original turning radius.
	const turn =
		n >= RAMP
			? def.homing
			: Math.round((def.homing * n * (n + 1)) / (2 * RAMP)) - Math.round((def.homing * n * (n - 1)) / (2 * RAMP));
	b.vx = DIR_X[b.dir]! * speed;
	b.vy = DIR_Y[b.dir]! * speed;
	if (!turn) return;
	let best = -1;
	let bestD = 64;
	s.tanks.forEach((t, j) => {
		if (!t.alive || t.air > 0 || teamOf(c, j) === b.team) return;
		const d = (t.x - b.x) ** 2 + (t.y - b.y) ** 2;
		if (d < bestD) {
			bestD = d;
			best = j;
		}
	});
	const target = s.tanks[best];
	if (target) {
		const delta = dirDelta(b.dir, dirOf(target.x - b.x, target.y - b.y));
		b.dir = wrapDir(b.dir + Math.max(-turn, Math.min(turn, delta)));
		b.vx = DIR_X[b.dir]! * speed;
		b.vy = DIR_Y[b.dir]! * speed;
	}
}
