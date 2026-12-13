// The bosses of the last two stages: tanks three cells across — one alone against the player,
// then three at once.
//
// It is a `TankState` like any other — shells, blasts and blows find it through the same rules —
// but nothing drives it through `TankInput`. Each frame it either closes in on the player or is
// part-way through one attack (`BossMove`), and every attack shows itself before anything comes
// out: `windupOf` frames in which the renderer draws what is about to happen. Its weapons are the
// game's own (`weapons.csv`): the burst from both flanks, homing missiles, railgun lasers, bombs,
// the aurora as a pillar of light, a charged cannon shell from the main gun between attacks.
//
// Its plating takes most of a hit; its back does not (`rules.ts`'s `hurtTank`). It turns slowly,
// so getting behind it is the fight — and bombs, the jump and the charge are its answers to that.
import { BOSS_HALF, BOSS_HIT_R, TANK_HIT_R, TUNE } from './constants';
import { CHARGED_SHOTS, WEAPONS, Weapon } from './items';
import { slide } from './movement';
import { frameDraw } from './random';
import { blast, ev, hurtTank, teamOf } from './rules';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import { BulletKind, Tile, type BossState, type TankState, type TanksConst, type TanksState } from './types';
import { fireAurora, railShot, spawn } from './weapons';
import { boxHitsWall, cellAt, cellCenter, isBlock } from './world';

export const BossMove = {
	/** Between attacks: it drives at the player, and the main gun fires when it is lined up. */
	idle: 0,
	/** Five volleys out of both flanks at once. */
	broadside: 1,
	/** Three homing missiles. */
	rockets: 2,
	/** Three lasers, each along a line shown beforehand. */
	lasers: 3,
	/** Bombs dropped behind it, where its weak point is. */
	bombs: 4,
	/** A leap onto where the player stood, and a blast where it lands. */
	jump: 5,
	/** Spikes out, then straight ahead until something stops it. */
	charge: 6,
	/** The pillar of light, after the longest wind-up of all. */
	pillar: 7,
} as const;

const LASERS = 3;
const ROCKETS = 3;
/** Headings between two missiles as they leave the rack. */
const ROCKET_FAN = 28;
/** How far apart along a flank two side guns sit, and how far from the middle of the hull. */
export const PORT_GAP = 0.5;
const PORT_OUT = 1.25;
/** Headings the foremost side gun points forward of straight out, and the rearmost backward. */
export const PORT_TILT = 12;
/** How far from its middle the main gun's mouth is. */
export const MUZZLE = 1.55;
/** It stops driving once this close to the player, and keeps turning. */
const KEEP_OFF = 3.2;
/** It drives only while its hull faces within this many headings of the player. */
const DRIVE_FACING = 24;
/** The main gun fires when the turret is within this many headings of the player. */
const GUN_LINED_UP = 3;
/** The main gun cannot be brought down onto a tank nearer than this: up close, only its attacks reach. */
const GUN_NEAR = 3.6;
/** The share of a wind-up during which the hull (a charge) or the turret (the pillar) still follows the player. */
const WINDUP_TRACK = 0.6;
const CRUSH_TILE = [99, 99, 99] as const;

/** Frames of a move's wind-up: what the player is shown before anything comes out. */
export function windupOf(move: number): number {
	switch (move) {
		case BossMove.broadside:
			return TUNE.BOSS_BROADSIDE_WINDUP;
		case BossMove.rockets:
			return TUNE.BOSS_ROCKET_WINDUP;
		case BossMove.lasers:
			return (LASERS - 1) * TUNE.BOSS_LASER_LOCK_GAP + TUNE.BOSS_LASER_WINDUP;
		case BossMove.bombs:
			return TUNE.BOSS_BOMB_GAP;
		case BossMove.jump:
			return TUNE.BOSS_JUMP_WINDUP;
		case BossMove.charge:
			return TUNE.BOSS_CHARGE_WINDUP;
		case BossMove.pillar:
			return TUNE.BOSS_PILLAR_WINDUP;
	}
	return 0;
}

/** How many of the lasers' lines have fired already. */
export function lasersFired(b: BossState): number {
	const since = b.t - windupOf(BossMove.lasers);
	return since < 1 ? 0 : Math.min(LASERS, 1 + Math.floor((since - 1) / Math.max(1, TUNE.BOSS_LASER_GAP)));
}

/** Whether the charge is under way: past its wind-up and not yet stopped. */
export function charging(b: BossState): boolean {
	const since = b.t - TUNE.BOSS_CHARGE_WINDUP;
	return b.move === BossMove.charge && since >= 1 && since <= TUNE.BOSS_CHARGE_FRAMES && !b.rammed;
}

/** One `BossState` per boss of the match, in seat order. */
export function buildBosses(c: TanksConst): BossState[] {
	return c.config.players.flatMap((p, tank, all) => {
		if (!p.boss) return [];
		const k = all.slice(0, tank).filter((q) => q.boss).length;
		return [
			{
				tank,
				move: BossMove.idle,
				// The first attack waits twice as long: the player starts in a corner with nowhere to
				// dodge to. With several, each waits its own turn more, so they do not all strike at once.
				t: -TUNE.BOSS_IDLE_FRAMES * (1 + k),
				last: BossMove.idle,
				sincePillar: 0,
				reload: TUNE.BOSS_GUN_RELOAD * (1 + k),
				aims: [],
				rammed: false,
			},
		];
	});
}

/**
 * The cell the `k`th of `count` bosses starts on: alone, the middle of the arena; one of several,
 * a corner the player does not start in (`corners` in the order seats take them), one cell in so
 * the whole hull is on the map.
 */
export function bossHome(c: TanksConst, k: number, count: number, corners: readonly number[]): number {
	const corner = count > 1 ? corners[k + 1] : undefined;
	if (corner === undefined) return Math.floor(c.h / 2) * c.w + Math.floor(c.w / 2);
	const x = Math.max(1, Math.min(c.w - 2, corner % c.w));
	const y = Math.max(1, Math.min(c.h - 2, Math.floor(corner / c.w)));
	return y * c.w + x;
}

export function stepBosses(s: TanksState, c: TanksConst): void {
	for (const b of s.bosses) stepBoss(s, c, b);
}

function stepBoss(s: TanksState, c: TanksConst, b: BossState): void {
	const t = s.tanks[b.tank];
	if (!t?.alive) return;
	if (t.hurt > 0) t.hurt--;
	if (t.shield > 0) t.shield--;
	if (b.reload > 0) b.reload--;
	t.pillar = 0;
	b.t++;
	const e = s.tanks[nearestEnemy(s, c, b.tank)];
	if (b.move === BossMove.idle) idle(s, c, b, t, e);
	else if (b.move === BossMove.broadside) broadside(s, c, b, t);
	else if (b.move === BossMove.rockets) rockets(s, c, b, t, e);
	else if (b.move === BossMove.lasers) lasers(s, c, b, t, e);
	else if (b.move === BossMove.bombs) bombs(s, c, b, t, e);
	else if (b.move === BossMove.jump) jump(s, c, b, t, e);
	else if (b.move === BossMove.charge) charge(s, c, b, t, e);
	else pillar(s, c, b, t, e);
	if (t.air > 0) return;
	crush(s, c, t);
	trample(s, c, b.tank);
}

function nearestEnemy(s: TanksState, c: TanksConst, i: number): number {
	const t = s.tanks[i]!;
	const team = teamOf(c, i);
	let best = -1;
	let near = Infinity;
	s.tanks.forEach((o, j) => {
		if (!o.alive || teamOf(c, j) === team) return;
		const d = (o.x - t.x) ** 2 + (o.y - t.y) ** 2;
		if (d < near) {
			near = d;
			best = j;
		}
	});
	return best;
}

/** Whole headings to turn this frame at `rate` headings a frame: a rate under 1 turns on some frames only. */
function turns(tick: number, rate: number): number {
	return Math.floor((tick + 1) * rate) - Math.floor(tick * rate);
}

function toward(from: number, to: number, most: number): number {
	return wrapDir(from + Math.max(-most, Math.min(most, dirDelta(from, to))));
}

/** Which of `count` things, `gap` frames apart, happens `at` frames after the first was due — or −1 for none this frame. */
function nth(at: number, gap: number, count: number): number {
	if (at < 0) return -1;
	const every = Math.max(1, gap);
	const k = Math.floor(at / every);
	return k < count && (at < 1 || Math.floor((at - 1) / every) < k) ? k : -1;
}

function begin(s: TanksState, b: BossState, t: TankState, move: number): void {
	if (b.move !== BossMove.idle) b.last = b.move;
	b.move = move;
	b.t = 0;
	b.aims = [];
	b.rammed = false;
	if (move === BossMove.idle) return;
	b.sincePillar = move === BossMove.pillar ? 0 : b.sincePillar + 1;
	ev(s, 'windup', t.x, t.y, move);
}

//between attacks===============================================================

function idle(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (!e) return;
	approach(s, c, t, e);
	gun(s, c, b, t, e);
	const rage = t.hp < t.maxHp * TUNE.BOSS_RAGE_HP;
	if (b.t >= TUNE.BOSS_IDLE_FRAMES * (rage ? 0.5 : 1)) begin(s, b, t, pickMove(s, c, b, t, e));
}

/** Turn the hull and the turret toward the player, and drive at them while the hull roughly faces that way. */
function approach(s: TanksState, c: TanksConst, t: TankState, e: TankState): void {
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const to = dirOf(dx, dy);
	t.body = toward(t.body, to, turns(s.tick, TUNE.BOSS_HULL_TURN));
	t.dir = toward(t.dir, to, turns(s.tick, TUNE.BOSS_AIM_TURN));
	if (Math.abs(dirDelta(t.body, to)) > DRIVE_FACING || dx * dx + dy * dy < KEEP_OFF * KEEP_OFF) return;
	const vx = DIR_X[t.body]! * TUNE.BOSS_SPEED;
	const vy = DIR_Y[t.body]! * TUNE.BOSS_SPEED;
	if (!blocked(s, c, t.x + vx, t.y, t)) t.x += vx;
	if (!blocked(s, c, t.x, t.y + vy, t)) t.y += vy;
}

/** The main gun: a charged cannon shell whenever the slow turret has the player lined up, from `GUN_NEAR` out. */
function gun(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState): void {
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	if (b.reload > 0 || dx * dx + dy * dy < GUN_NEAR * GUN_NEAR) return;
	if (Math.abs(dirDelta(t.dir, dirOf(dx, dy))) > GUN_LINED_UP) return;
	const shot = CHARGED_SHOTS[0]!;
	const ux = DIR_X[t.dir]!;
	const uy = DIR_Y[t.dir]!;
	spawn(
		s,
		c,
		b.tank,
		Weapon.cannon,
		BulletKind.charged,
		t.x + ux * MUZZLE,
		t.y + uy * MUZZLE,
		ux * shot.speed,
		uy * shot.speed,
		WEAPONS[Weapon.cannon]!.life,
		shot.damage
	);
	b.reload = TUNE.BOSS_GUN_RELOAD;
	ev(s, 'charged', t.x, t.y, b.tank, 0);
}

/**
 * The next attack, drawn from the match seed and weighted by where the player stands: a broadside
 * for one at its side, bombs and the jump for one behind it, the charge for one dead ahead. Never
 * the same attack twice running; the pillar only once it is hurt, and not before three others.
 */
function pickMove(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState): number {
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const d = Math.sqrt(dx * dx + dy * dy);
	const off = Math.abs(dirDelta(t.body, dirOf(dx, dy)));
	const beside = off > 40 && off < 88;
	const behind = off >= 88;
	const hurt = t.hp < t.maxHp * TUNE.BOSS_PILLAR_HP;
	const weights: readonly (readonly [number, number])[] = [
		[BossMove.lasers, 3],
		[BossMove.rockets, d > 4 ? 3 : 1],
		[BossMove.broadside, beside ? 6 : 1],
		[BossMove.bombs, behind ? 6 : d < 3.5 ? 2 : 0.5],
		[BossMove.jump, behind || d > 6 ? 3 : 1],
		[BossMove.charge, off < 24 && d > 2.5 ? 5 : off < 48 ? 2 : 0],
		[BossMove.pillar, hurt && b.sincePillar >= 3 ? 5 : 0],
	];
	const open = weights.filter(([move, weight]) => move !== b.last && weight > 0);
	const total = open.reduce((sum, [, weight]) => sum + weight, 0);
	let roll = frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'move', (r) => r.next()) * total;
	for (const [move, weight] of open) {
		roll -= weight;
		if (roll < 0) return move;
	}
	return open[0]![0];
}

//attacks=======================================================================

/** Both flanks fire the burst at once: five side guns each, front to back, fanned out a little. */
function broadside(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	const def = WEAPONS[Weapon.burst]!;
	const k = nth(b.t - TUNE.BOSS_BROADSIDE_WINDUP, def.burstGap, def.burst);
	if (k >= 0) {
		const centred = (def.burst - 1) / 2 - k;
		for (const side of [-1, 1]) {
			const out = wrapDir(t.body + side * (DIRS / 4));
			const tilt = Math.round((centred / Math.max(1, (def.burst - 1) / 2)) * PORT_TILT);
			const dir = wrapDir(t.body + side * (DIRS / 4 - tilt));
			const x = t.x + DIR_X[t.body]! * centred * PORT_GAP + DIR_X[out]! * PORT_OUT;
			const y = t.y + DIR_Y[t.body]! * centred * PORT_GAP + DIR_Y[out]! * PORT_OUT;
			spawn(
				s,
				c,
				b.tank,
				Weapon.burst,
				BulletKind.shell,
				x,
				y,
				DIR_X[dir]! * def.speed,
				DIR_Y[dir]! * def.speed,
				def.life,
				def.damage
			);
			ev(s, 'turret', x, y, dir);
		}
	}
	const done = TUNE.BOSS_BROADSIDE_WINDUP + (def.burst - 1) * Math.max(1, def.burstGap) + TUNE.BOSS_RECOVER;
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/** Three homing missiles, fanned out as they leave; it keeps driving meanwhile. */
function rockets(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (e) approach(s, c, t, e);
	const def = WEAPONS[Weapon.missile]!;
	const k = nth(b.t - TUNE.BOSS_ROCKET_WINDUP, TUNE.BOSS_ROCKET_GAP, ROCKETS);
	if (k >= 0) {
		const dir = wrapDir(t.dir + (k - (ROCKETS - 1) / 2) * ROCKET_FAN);
		const x = t.x + DIR_X[dir]! * 0.7;
		const y = t.y + DIR_Y[dir]! * 0.7;
		spawn(
			s,
			c,
			b.tank,
			Weapon.missile,
			BulletKind.shell,
			x,
			y,
			DIR_X[dir]! * def.speed,
			DIR_Y[dir]! * def.speed,
			def.life,
			def.damage
		);
		ev(s, 'turret', x, y, dir);
	}
	const done = TUNE.BOSS_ROCKET_WINDUP + (ROCKETS - 1) * Math.max(1, TUNE.BOSS_ROCKET_GAP) + TUNE.BOSS_RECOVER;
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/**
 * Three lines appear one after another, each fixed on where the player is at that moment; then a
 * rail fires along each, in the same order. It stands still throughout.
 */
function lasers(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (nth(b.t - 1, TUNE.BOSS_LASER_LOCK_GAP, LASERS) >= 0) {
		const dir = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
		b.aims.push(dir);
		ev(s, 'lock', t.x, t.y, dir);
	}
	const fire = windupOf(BossMove.lasers) + 1;
	const k = nth(b.t - fire, TUNE.BOSS_LASER_GAP, LASERS);
	if (k >= 0) railShot(s, c, b.tank, b.aims[k]!, WEAPONS[Weapon.rail]!);
	if (b.t >= fire + (LASERS - 1) * Math.max(1, TUNE.BOSS_LASER_GAP) + TUNE.BOSS_RECOVER)
		begin(s, b, t, BossMove.idle);
}

/** Bombs out of the back, scattered over the ground behind it — where anyone after its weak point stands. */
function bombs(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (e) approach(s, c, t, e);
	const k = nth(b.t - TUNE.BOSS_BOMB_GAP, TUNE.BOSS_BOMB_GAP, TUNE.BOSS_BOMBS);
	if (k >= 0) {
		const [back, across] = frameDraw(
			c.seed,
			s.tick,
			`boss:${b.tank}`,
			'bomb',
			(r) => [r.int(20, 30) / 10, r.int(-14, 14) / 10] as const
		);
		const hx = DIR_X[t.body]!;
		const hy = DIR_Y[t.body]!;
		const x = Math.max(0.3, Math.min(c.w - 0.3, t.x - hx * back - hy * across));
		const y = Math.max(0.3, Math.min(c.h - 0.3, t.y - hy * back + hx * across));
		spawn(s, c, b.tank, Weapon.bomb, BulletKind.bomb, x, y, 0, 0, TUNE.BOMB_FUSE_FRAMES);
		ev(s, 'throw', x, y);
	}
	const done = TUNE.BOSS_BOMB_GAP * TUNE.BOSS_BOMBS + TUNE.BOSS_RECOVER;
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/**
 * It crouches, leaps to where the player stood as it left the ground, and the landing is a blast.
 * In the air nothing reaches it, as with any jumping tank.
 */
function jump(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (t.air > 0) {
		t.air--;
		const p = 1 - t.air / TUNE.BOSS_JUMP_FRAMES;
		t.x = t.jx + (t.lx - t.jx) * p;
		t.y = t.jy + (t.ly - t.jy) * p;
		if (t.air > 0) return;
		t.x = t.lx;
		t.y = t.ly;
		crush(s, c, t);
		blast(s, c, t.x, t.y, TUNE.BOSS_SLAM_RADIUS, TUNE.BOSS_SLAM_DAMAGE, CRUSH_TILE, b.tank);
		ev(s, 'land', t.x, t.y, 0);
		return;
	}
	if (b.t >= TUNE.BOSS_JUMP_WINDUP && b.t < TUNE.BOSS_JUMP_WINDUP + 1) {
		const lx = Math.max(BOSS_HALF + 0.05, Math.min(c.w - BOSS_HALF - 0.05, e ? e.x : t.x));
		const ly = Math.max(BOSS_HALF + 0.05, Math.min(c.h - BOSS_HALF - 0.05, e ? e.y : t.y));
		const clear = !blocked(s, c, lx, ly, t);
		t.jx = t.x;
		t.jy = t.y;
		t.lx = clear ? lx : t.x;
		t.ly = clear ? ly : t.y;
		t.air = TUNE.BOSS_JUMP_FRAMES;
		ev(s, 'jump', t.x, t.y, b.tank);
		return;
	}
	if (b.t >= TUNE.BOSS_JUMP_WINDUP + TUNE.BOSS_JUMP_FRAMES + TUNE.BOSS_RECOVER * 1.5) begin(s, b, t, BossMove.idle);
}

/**
 * Spikes out while the hull lines up, then straight ahead: through every block, over every tank
 * in the way, until the charge is spent or it rams something it cannot break — which leaves it
 * stuck for a while, back turned.
 */
function charge(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const since = b.t - TUNE.BOSS_CHARGE_WINDUP;
	if (since < 1) {
		if (e && b.t <= TUNE.BOSS_CHARGE_WINDUP * WINDUP_TRACK)
			t.body = toward(t.body, dirOf(e.x - t.x, e.y - t.y), turns(s.tick, TUNE.BOSS_HULL_TURN * 2));
		return;
	}
	if (since < 2) {
		t.dashHit = 0;
		ev(s, 'dash', t.x, t.y, b.tank);
	}
	if (charging(b)) {
		const x = t.x + DIR_X[t.body]! * TUNE.BOSS_CHARGE_SPEED;
		const y = t.y + DIR_Y[t.body]! * TUNE.BOSS_CHARGE_SPEED;
		if (blocked(s, c, x, y, t)) {
			b.rammed = true;
			b.t = TUNE.BOSS_CHARGE_WINDUP + TUNE.BOSS_CHARGE_FRAMES;
			ev(s, 'land', t.x + DIR_X[t.body]! * BOSS_HALF, t.y + DIR_Y[t.body]! * BOSS_HALF, 0);
			return;
		}
		t.x = x;
		t.y = y;
		const team = teamOf(c, b.tank);
		s.tanks.forEach((o, j) => {
			if (!o.alive || o.air > 0 || teamOf(c, j) === team || t.dashHit & (1 << j)) return;
			if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 >= (BOSS_HIT_R + TANK_HIT_R) ** 2) return;
			t.dashHit |= 1 << j;
			hurtTank(s, c, j, TUNE.BOSS_CHARGE_DAMAGE, b.tank);
		});
		return;
	}
	const rest = b.rammed ? TUNE.BOSS_CHARGE_STUCK : TUNE.BOSS_RECOVER;
	if (b.t >= TUNE.BOSS_CHARGE_WINDUP + TUNE.BOSS_CHARGE_FRAMES + rest) begin(s, b, t, BossMove.idle);
}

/**
 * The main gun gathers light — the turret following the player for the first part of the wind-up,
 * then fixed — and pours out the aurora as a wide pillar that sweeps after them, slower than they
 * can run round it up close.
 */
function pillar(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const since = b.t - TUNE.BOSS_PILLAR_WINDUP;
	const to = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
	if (since < 1) {
		if (b.t <= TUNE.BOSS_PILLAR_WINDUP * WINDUP_TRACK) t.dir = toward(t.dir, to, turns(s.tick, TUNE.BOSS_AIM_TURN));
		return;
	}
	if (since <= TUNE.BOSS_PILLAR_FRAMES) {
		t.dir = toward(t.dir, to, turns(s.tick, TUNE.BOSS_PILLAR_TURN));
		fireAurora(s, c, b.tank, WEAPONS[Weapon.aurora]!, TUNE.BOSS_PILLAR_HALF);
		return;
	}
	if (since >= TUNE.BOSS_PILLAR_FRAMES + TUNE.BOSS_RECOVER * 1.5) begin(s, b, t, BossMove.idle);
}

//its bulk======================================================================

/** The cells the hull covers when its middle is at (x, y): −1 for one off the map. */
function footprint(c: TanksConst, x: number, y: number): number[] {
	const cells: number[] = [];
	for (let cy = Math.floor(y - BOSS_HALF); cy <= Math.floor(y + BOSS_HALF - 1e-9); cy++) {
		for (let cx = Math.floor(x - BOSS_HALF); cx <= Math.floor(x + BOSS_HALF - 1e-9); cx++)
			cells.push(cellAt(c, cx + 0.5, cy + 0.5));
	}
	return cells;
}

/**
 * Whether hull `t` cannot stand with its middle at (x, y): off the map, over what it cannot
 * break, or pushing further into another boss — two hulls never close in on each other.
 */
function blocked(s: TanksState, c: TanksConst, x: number, y: number, t: TankState): boolean {
	for (const cell of footprint(c, x, y)) {
		if (cell < 0) return true;
		const tile = s.tile[cell];
		if (tile === Tile.steel || tile === Tile.water || tile === Tile.stall || tile === Tile.gone) return true;
	}
	for (const b of s.bosses) {
		const o = s.tanks[b.tank]!;
		if (o === t || !o.alive) continue;
		// One in the air is where it will come down.
		const ox = o.air > 0 ? o.lx : o.x;
		const oy = o.air > 0 ? o.ly : o.y;
		if (Math.abs(ox - x) >= BOSS_HALF * 2 || Math.abs(oy - y) >= BOSS_HALF * 2) continue;
		if ((ox - x) ** 2 + (oy - y) ** 2 < (ox - t.x) ** 2 + (oy - t.y) ** 2) return true;
	}
	return boxHitsWall(c, x, y, BOSS_HALF);
}

/** Every tree, wall, rock and turret under the hull is flattened; what it hid is left lying there. */
export function crush(s: TanksState, c: TanksConst, t: TankState, quiet = false): void {
	for (const cell of footprint(c, t.x, t.y)) {
		if (cell < 0) continue;
		const tile = s.tile[cell]!;
		if (!isBlock(tile) && tile !== Tile.turret) continue;
		s.tile[cell] = Tile.floor;
		s.hp[cell] = 0;
		if (quiet) continue;
		const [x, y] = cellCenter(c, cell);
		ev(s, 'break', x, y, tile);
	}
}

/** A tank under the hull is hurt for as long as it is there, and pushed out the nearest way. */
function trample(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const team = teamOf(c, i);
	s.tanks.forEach((o, j) => {
		if (!o.alive || o.air > 0 || o.riding || teamOf(c, j) === team) return;
		const dx = o.x - t.x;
		const dy = o.y - t.y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d >= BOSS_HIT_R) return;
		const ux = d > 1e-6 ? dx / d : DIR_X[t.body]!;
		const uy = d > 1e-6 ? dy / d : DIR_Y[t.body]!;
		slide(s, c, j, ux * TUNE.BOSS_SHOVE, 0);
		slide(s, c, j, 0, uy * TUNE.BOSS_SHOVE);
		hurtTank(s, c, j, TUNE.BOSS_TOUCH_DAMAGE, i, s.tick % 12 !== 0);
	});
}
