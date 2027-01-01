// The tank bosses before the final robot: tanks three cells across — one alone against the player,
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
//
// The player can be a boss too (F1 held as a campaign stage starts): the same tank and the same
// moves, driven by `TankInput` instead of `pickMove` — see `hero`.
import { t2 } from '../i18n';
import { BOSS_HALF, TANK_HIT_R, TUNE } from './constants';
import { CHARGED_SHOTS, ITEMS, Item, WEAPONS, Weapon } from './items';
import { slide } from './movement';
import { earn } from './pickups';
import { frameDraw } from './random';
import { blast, ev, hitRadius, hullHalf, hurtTank, isRobot, teamOf } from './rules';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, toward, turns, wrapDir } from './tables';
import {
	BulletKind,
	Tile,
	Wall,
	type BossState,
	type TankInput,
	type TankState,
	type TanksConst,
	type TanksState,
} from './types';
import { autoAim, lightPillar, railShot, spawn } from './weapons';
import { cellAt, cellCenter, isBlock, isGround } from './world';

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
	/** The robot: a rocket fist out along a lane and back (both, in a rage). */
	punch: 8,
	/** The robot: its eye beam sweeps an arc through where the target stands. */
	sweep: 9,
	/** The robot: a stomp, and rings of shock spreading out, each with three openings. */
	stomp: 10,
	/** The robot: marks on the ground round the target, then a missile on each. */
	rain: 11,
	/** The robot: both arms stretched out, it turns round three times. */
	whirl: 12,
	/** Rocket pods on the far left and far right of the hull fire straight ahead: the lane between them is safe. */
	pods: 13,
	robotMissiles: 14,
	fingerLasers: 15,
	fistLasers: 16,
} as const;

const LASERS = 3;
const ROCKETS = 3;
/** How far out from the middle of the hull, to each side, the rocket pods sit. */
export const POD_OUT = 1.35;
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

/** A point on the field an attack is aimed at: the CPU's is the nearest enemy, the player's where they point. */
type Spot = { readonly x: number; readonly y: number };

/** What fire does for the player as a boss, in the order swap steps through them: its own armaments. */
export const HERO_ARMS: readonly { move: number; icon: string; name: string }[] = [
	{ move: BossMove.idle, icon: 'w-cannon', name: t2('Main gun') },
	{ move: BossMove.broadside, icon: 'w-burst', name: t2('Broadside') },
	{ move: BossMove.rockets, icon: 'w-missile', name: t2('Rockets') },
	{ move: BossMove.lasers, icon: 'w-rail', name: t2('Lasers') },
	{ move: BossMove.bombs, icon: 'w-bomb', name: t2('Bombs') },
	{ move: BossMove.pods, icon: 'w-rockets', name: t2('Rocket pods') },
	{ move: BossMove.jump, icon: 't-legs', name: t2('Jump') },
];
/** The moves the player may drive through as a boss: the rest stand it still, or move it themselves. */
const HERO_DRIVES: ReadonlySet<number> = new Set([
	BossMove.idle,
	BossMove.broadside,
	BossMove.rockets,
	BossMove.bombs,
	BossMove.pods,
]);
/** How far ahead of the turret the player's aimed attacks are pointed. */
const HERO_REACH = 8;

/** Frames of a move's wind-up: what the player is shown before anything comes out. */
export function windupOf(move: number): number {
	switch (move) {
		case BossMove.broadside:
			return TUNE.BOSS_BROADSIDE_WINDUP;
		case BossMove.rockets:
			return TUNE.BOSS_ROCKET_WINDUP;
		case BossMove.pods:
			return TUNE.BOSS_PODS_WINDUP;
		case BossMove.lasers:
			return (LASERS - 1) * TUNE.BOSS_LASER_LOCK_GAP + TUNE.BOSS_LASER_WINDUP;
		case BossMove.bombs:
			return TUNE.BOSS_BOMB_GAP;
		case BossMove.jump:
			return TUNE.BOSS_JUMP_WINDUP;
		case BossMove.charge:
			return TUNE.BOSS_CHARGE_WINDUP;
		case BossMove.fingerLasers:
			return TUNE.ROBOT_HAND_LASER_WINDUP;
		case BossMove.fistLasers:
		case BossMove.punch:
			return TUNE.ROBOT_PUNCH_WINDUP;
		case BossMove.robotMissiles:
			return TUNE.ROBOT_RAIN_WINDUP;
		case BossMove.sweep:
			return TUNE.ROBOT_SWEEP_WINDUP;
		case BossMove.stomp:
			return TUNE.ROBOT_STOMP_WINDUP;
		case BossMove.rain:
			return TUNE.ROBOT_RAIN_WINDUP;
		case BossMove.whirl:
			return TUNE.ROBOT_WHIRL_WINDUP;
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

/** Frames boss `b`'s spikes are out before it charges: the player's own charge is a dash, and quicker. */
export function chargeWindup(c: TanksConst, b: BossState): number {
	return isHero(c, b.tank) ? TUNE.HERO_CHARGE_WINDUP : TUNE.BOSS_CHARGE_WINDUP;
}

/** Whether the charge is under way: past its wind-up and not yet stopped. */
export function charging(c: TanksConst, b: BossState): boolean {
	const since = b.t - chargeWindup(c, b);
	return b.move === BossMove.charge && since >= 1 && since <= TUNE.BOSS_CHARGE_FRAMES && !b.rammed;
}

/** One `BossState` per boss of the match, in seat order. */
export function buildBosses(c: TanksConst): BossState[] {
	return c.config.players.flatMap((p, tank, all) => {
		if (!p.boss) return [];
		// The first attack waits twice as long: the player starts in a corner with nowhere to dodge
		// to. With several, each waits its own turn more, so they do not all strike at once. The
		// player's own boss is ready at once.
		const k = p.cpu ? 1 + all.slice(0, tank).filter((q) => q.boss && q.cpu).length : 0;
		return [
			{
				tank,
				move: BossMove.idle,
				t: -TUNE.BOSS_IDLE_FRAMES * k,
				last: BossMove.idle,
				sincePillar: 0,
				reload: TUNE.BOSS_GUN_RELOAD * k,
				aims: [],
				rammed: false,
				arm: 0,
				spin: 0,
				cool: 0,
				fists: [],
				handHp: p.robot ? [TUNE.ROBOT_HAND_HP, TUNE.ROBOT_HAND_HP] : [0, 0],
				handReach: 0,
				handRays: [],
				nextHandWarning: 0,
				wideSweep: false,
				marks: [],
				hits: [],
				core: false,
				salvo: 0,
			},
		];
	});
}

/** Whether boss `b` is the player's: driven by its seat's input rather than by `pickMove`. */
export function isHero(c: TanksConst, tank: number): boolean {
	const p = c.config.players[tank];
	return p?.boss === true && !p.cpu;
}

/**
 * The cell the `k`th of `count` bosses starts on: alone, the middle of the arena; one of several,
 * a corner the player does not start in (`corners` in the order seats take them), one cell in so
 * the whole hull is on the map.
 */
export function bossHome(c: TanksConst, k: number, count: number, corners: readonly number[]): number {
	const corner = count > 1 ? corners[k + 1] : undefined;
	if (corner === undefined) return Math.floor(c.h / 2) * c.w + Math.floor(c.w / 2);
	return inside(c, corner);
}

/** Cell `cell`, moved a cell in from the arena's edge where it is on one: where a hull three cells across fits. */
export function inside(c: TanksConst, cell: number): number {
	const x = Math.max(1, Math.min(c.w - 2, cell % c.w));
	const y = Math.max(1, Math.min(c.h - 2, Math.floor(cell / c.w)));
	return y * c.w + x;
}

/** `inputs` are this frame's, one per seat: the player's boss reads its own. The robot is `robot.ts`'s. */
export function stepBosses(s: TanksState, c: TanksConst, inputs: readonly TankInput[]): void {
	for (const b of s.bosses)
		if (!isRobot(c, b.tank)) stepBoss(s, c, b, isHero(c, b.tank) ? inputs[b.tank] : undefined);
}

/** What every boss does each frame before anything else: timers run down, and armour it has grows back. */
export function tickBoss(s: TanksState, b: BossState, t: TankState): void {
	if (t.hurt > 0) t.hurt--;
	if (t.shield > 0) t.shield--;
	if (b.reload > 0) b.reload--;
	if (b.cool > 0) b.cool--;
	if (t.armorWait > 0) t.armorWait--;
	else t.armor = Math.min(t.maxArmor, t.armor + TUNE.ARMOR_REGEN);
	t.pillar = 0;
	b.t++;
}

function stepBoss(s: TanksState, c: TanksConst, b: BossState, input: TankInput | undefined): void {
	const t = s.tanks[b.tank];
	if (!t?.alive) return;
	tickBoss(s, b, t);
	const e = s.tanks[nearestEnemy(s, c, b.tank)];
	// A move begun this frame starts on the next.
	const move = b.move;
	let goal: Spot | undefined = e;
	if (input) goal = hero(s, c, b, t, input);
	else if (move === BossMove.idle) idle(s, c, b, t, e);
	else if (e && (move === BossMove.rockets || move === BossMove.bombs || move === BossMove.pods))
		approach(s, c, b.tank, e);
	if (b.move === move) attack(s, c, b, t, goal);
	if (t.air > 0) return;
	crush(s, c, b.tank);
	trample(s, c, b.tank);
	if (input) gatherCoins(s, c, b.tank);
}

/** One frame of the attack under way, aimed at `goal`. */
function attack(s: TanksState, c: TanksConst, b: BossState, t: TankState, goal: Spot | undefined): void {
	if (b.move === BossMove.broadside) broadside(s, c, b, t);
	else if (b.move === BossMove.rockets) rockets(s, c, b, t);
	else if (b.move === BossMove.pods) pods(s, c, b, t);
	else if (b.move === BossMove.lasers) lasers(s, c, b, t, goal);
	else if (b.move === BossMove.bombs) bombs(s, c, b, t);
	else if (b.move === BossMove.jump) jump(s, c, b, t, goal);
	else if (b.move === BossMove.charge) charge(s, c, b, t, goal);
	else if (b.move === BossMove.pillar) pillar(s, c, b, t, goal);
}

export function nearestEnemy(s: TanksState, c: TanksConst, i: number): number {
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

/** Which of `count` things, `gap` frames apart, happens `at` frames after the first was due — or −1 for none this frame. */
export function nth(at: number, gap: number, count: number): number {
	if (at < 0) return -1;
	const every = Math.max(1, gap);
	const k = Math.floor(at / every);
	return k < count && (at < 1 || Math.floor((at - 1) / every) < k) ? k : -1;
}

export function begin(s: TanksState, b: BossState, t: TankState, move: number): void {
	if (b.move !== BossMove.idle) b.last = b.move;
	b.move = move;
	b.t = 0;
	b.aims = [];
	b.handReach = 0;
	b.rammed = false;
	b.spin = 0;
	b.marks = [];
	b.hits = [];
	b.wideSweep = false;
	b.core = move === BossMove.sweep || move === BossMove.stomp;
	if (move === BossMove.idle) return;
	b.sincePillar = move === BossMove.pillar ? 0 : b.sincePillar + 1;
	ev(s, 'windup', t.x, t.y, move);
}

//between attacks===============================================================

/** Frames it stands still once an attack is over: the player's own boss is not kept waiting as long. */
function rest(c: TanksConst, b: BossState): number {
	return isHero(c, b.tank) ? TUNE.HERO_RECOVER : TUNE.BOSS_RECOVER;
}

function idle(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (!e) return;
	approach(s, c, b.tank, e);
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const lined = Math.abs(dirDelta(t.dir, dirOf(dx, dy))) <= GUN_LINED_UP;
	if (b.reload === 0 && lined && dx * dx + dy * dy >= GUN_NEAR * GUN_NEAR) mainGun(s, c, b, t);
	const rage = t.hp < t.maxHp * TUNE.BOSS_RAGE_HP;
	if (b.t >= TUNE.BOSS_IDLE_FRAMES * (rage ? 0.5 : 1)) begin(s, b, t, pickMove(s, c, b, t, e));
}

/** Turn the hull and the turret toward the player, and drive at them while the hull roughly faces that way. */
function approach(s: TanksState, c: TanksConst, i: number, e: TankState): void {
	const t = s.tanks[i]!;
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const to = dirOf(dx, dy);
	t.body = toward(t.body, to, turns(s.tick, TUNE.BOSS_HULL_TURN));
	t.dir = toward(t.dir, to, turns(s.tick, TUNE.BOSS_AIM_TURN));
	if (Math.abs(dirDelta(t.body, to)) > DRIVE_FACING || dx * dx + dy * dy < KEEP_OFF * KEEP_OFF) return;
	const vx = DIR_X[t.body]! * TUNE.BOSS_SPEED;
	const vy = DIR_Y[t.body]! * TUNE.BOSS_SPEED;
	if (!blocked(s, c, t.x + vx, t.y, i)) t.x += vx;
	if (!blocked(s, c, t.x, t.y + vy, i)) t.y += vy;
}

/** The main gun: a charged cannon shell along the turret. The CPU fires it when the slow turret has the player lined up, from `GUN_NEAR` out. */
function mainGun(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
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
	b.reload = isHero(c, b.tank) ? Math.max(1, Math.round(TUNE.BOSS_GUN_RELOAD / 3)) : TUNE.BOSS_GUN_RELOAD;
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
		[BossMove.pods, off < 40 && d > 3 ? 4 : 1],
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

/** The five flanking guns fire in sequence on a CPU boss and in ten full volleys on the player's boss. */
function broadside(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	const def = WEAPONS[Weapon.burst]!;
	const hero = isHero(c, b.tank);
	const gap = Math.max(1, def.burstGap);
	const rounds = hero ? 10 : def.burst;
	const k = nth(b.t - TUNE.BOSS_BROADSIDE_WINDUP, gap, rounds);
	if (k >= 0) {
		const ports = hero ? Array.from({ length: def.burst }, (_, port) => port) : [k];
		for (const side of [-1, 1]) {
			const out = wrapDir(t.body + side * (DIRS / 4));
			const flankX = t.x + DIR_X[out]! * PORT_OUT;
			const flankY = t.y + DIR_Y[out]! * PORT_OUT;
			for (const port of ports) {
				const centred = (def.burst - 1) / 2 - port;
				const tilt = Math.round((centred / Math.max(1, (def.burst - 1) / 2)) * PORT_TILT);
				const dir = wrapDir(out - side * tilt);
				const x = flankX + DIR_X[t.body]! * centred * PORT_GAP;
				const y = flankY + DIR_Y[t.body]! * centred * PORT_GAP;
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
					def.life * (hero ? 2 : 1),
					def.damage
				);
				if (!hero) ev(s, 'turret', x, y, dir);
			}
			if (hero) ev(s, 'turret', flankX, flankY, out);
		}
	}
	const done = TUNE.BOSS_BROADSIDE_WINDUP + (rounds - 1) * gap + rest(c, b);
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/**
 * The rocket pods: a rocket from the far left and the far right of the hull at once, straight along
 * it, `BOSS_PODS_VOLLEYS` times. A tank dead ahead, between the two lanes, is not touched.
 */
function pods(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	const def = WEAPONS[Weapon.rockets]!;
	const gap = Math.max(1, def.burstGap);
	const k = nth(b.t - TUNE.BOSS_PODS_WINDUP, gap, TUNE.BOSS_PODS_VOLLEYS);
	if (k >= 0) {
		for (const side of [-1, 1]) {
			const out = wrapDir(t.body + side * (DIRS / 4));
			const x = t.x + DIR_X[out]! * POD_OUT + DIR_X[t.body]! * 0.6;
			const y = t.y + DIR_Y[out]! * POD_OUT + DIR_Y[t.body]! * 0.6;
			spawn(
				s,
				c,
				b.tank,
				Weapon.rockets,
				BulletKind.shell,
				x,
				y,
				DIR_X[t.body]! * def.speed,
				DIR_Y[t.body]! * def.speed,
				def.life,
				def.damage
			);
			ev(s, 'turret', x, y, t.body);
		}
	}
	const done = TUNE.BOSS_PODS_WINDUP + (TUNE.BOSS_PODS_VOLLEYS - 1) * gap + rest(c, b);
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/** Three homing missiles, fanned out as they leave; it keeps driving meanwhile. */
function rockets(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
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
	const done = TUNE.BOSS_ROCKET_WINDUP + (ROCKETS - 1) * Math.max(1, TUNE.BOSS_ROCKET_GAP) + rest(c, b);
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/**
 * Three lines appear one after another, each fixed on where the player is at that moment; then a
 * rail fires along each, in the same order. It stands still throughout.
 */
function lasers(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: Spot | undefined): void {
	if (nth(b.t - 1, TUNE.BOSS_LASER_LOCK_GAP, LASERS) >= 0) {
		const dir = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
		b.aims.push(dir);
		ev(s, 'lock', t.x, t.y, dir);
	}
	const fire = windupOf(BossMove.lasers) + 1;
	const k = nth(b.t - fire, TUNE.BOSS_LASER_GAP, LASERS);
	if (k >= 0) railShot(s, c, b.tank, b.aims[k]!, WEAPONS[Weapon.rail]!);
	if (b.t >= fire + (LASERS - 1) * Math.max(1, TUNE.BOSS_LASER_GAP) + rest(c, b)) begin(s, b, t, BossMove.idle);
}

/**
 * Bombs thrown out of the back, scattered over the ground behind it — where anyone after its weak
 * point stands. Each flies `BOSS_BOMB_FLIGHT` frames before it lands and starts ticking.
 */
function bombs(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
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
		const flight = Math.max(1, TUNE.BOSS_BOMB_FLIGHT);
		const sx = t.x - hx * BOSS_HALF * 0.8;
		const sy = t.y - hy * BOSS_HALF * 0.8;
		spawn(s, c, b.tank, Weapon.bomb, BulletKind.lob, sx, sy, (x - sx) / flight, (y - sy) / flight, flight);
		ev(s, 'throw', sx, sy);
	}
	const done = TUNE.BOSS_BOMB_GAP * TUNE.BOSS_BOMBS + rest(c, b);
	if (b.t >= done) begin(s, b, t, BossMove.idle);
}

/**
 * It crouches, leaps to where the player stood as it left the ground, and the landing is a blast.
 * In the air nothing reaches it, as with any jumping tank.
 */
function jump(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: Spot | undefined): void {
	if (t.air > 0) {
		t.air--;
		const p = 1 - t.air / TUNE.BOSS_JUMP_FRAMES;
		t.x = t.jx + (t.lx - t.jx) * p;
		t.y = t.jy + (t.ly - t.jy) * p;
		if (t.air > 0) return;
		t.x = t.lx;
		t.y = t.ly;
		crush(s, c, b.tank);
		blast(s, c, t.x, t.y, TUNE.BOSS_SLAM_RADIUS, TUNE.BOSS_SLAM_DAMAGE, CRUSH_TILE, b.tank);
		ev(s, 'land', t.x, t.y, 0);
		return;
	}
	if (b.t >= TUNE.BOSS_JUMP_WINDUP && b.t < TUNE.BOSS_JUMP_WINDUP + 1) {
		const lx = Math.max(BOSS_HALF + 0.05, Math.min(c.w - BOSS_HALF - 0.05, e ? e.x : t.x));
		const ly = Math.max(BOSS_HALF + 0.05, Math.min(c.h - BOSS_HALF - 0.05, e ? e.y : t.y));
		const clear = !blocked(s, c, lx, ly, b.tank);
		t.jx = t.x;
		t.jy = t.y;
		t.lx = clear ? lx : t.x;
		t.ly = clear ? ly : t.y;
		t.air = TUNE.BOSS_JUMP_FRAMES;
		ev(s, 'jump', t.x, t.y, b.tank);
		return;
	}
	if (b.t >= TUNE.BOSS_JUMP_WINDUP + TUNE.BOSS_JUMP_FRAMES + rest(c, b) * 1.5) begin(s, b, t, BossMove.idle);
}

/**
 * Spikes out while the hull lines up, then straight ahead: through every block, over every tank
 * in the way, until the charge is spent or it rams something it cannot break — which leaves it
 * stuck for a while, back turned.
 */
function charge(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: Spot | undefined): void {
	const wind = chargeWindup(c, b);
	const since = b.t - wind;
	if (since < 1) {
		if (e && b.t <= wind * WINDUP_TRACK)
			t.body = toward(t.body, dirOf(e.x - t.x, e.y - t.y), turns(s.tick, TUNE.BOSS_HULL_TURN * 2));
		return;
	}
	if (since < 2) {
		t.dashHit = 0;
		ev(s, 'dash', t.x, t.y, b.tank);
	}
	if (charging(c, b)) {
		const x = t.x + DIR_X[t.body]! * TUNE.BOSS_CHARGE_SPEED;
		const y = t.y + DIR_Y[t.body]! * TUNE.BOSS_CHARGE_SPEED;
		if (blocked(s, c, x, y, b.tank)) {
			b.rammed = true;
			b.t = wind + TUNE.BOSS_CHARGE_FRAMES;
			ev(s, 'land', t.x + DIR_X[t.body]! * BOSS_HALF, t.y + DIR_Y[t.body]! * BOSS_HALF, 0);
			return;
		}
		t.x = x;
		t.y = y;
		const team = teamOf(c, b.tank);
		s.tanks.forEach((o, j) => {
			if (!o.alive || o.air > 0 || teamOf(c, j) === team || t.dashHit & (1 << j)) return;
			if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 >= (hitRadius(c, b.tank) + TANK_HIT_R) ** 2) return;
			t.dashHit |= 1 << j;
			hurtTank(s, c, j, TUNE.BOSS_CHARGE_DAMAGE, b.tank);
		});
		return;
	}
	const stand = b.rammed && !isHero(c, b.tank) ? TUNE.BOSS_CHARGE_STUCK : rest(c, b);
	if (b.t >= wind + TUNE.BOSS_CHARGE_FRAMES + stand) begin(s, b, t, BossMove.idle);
}

/**
 * The main gun gathers light — the turret following its target for the first part of the wind-up,
 * then fixed — and pours out the aurora as a wide pillar that sweeps after it, slower than a tank
 * can run round it up close. **The sweep picks a way once** (owner, 2026-12-13): the first turn it
 * makes, left or right, is `spin`, and from then on it only ever turns that way — a target that
 * gets past it to the other side leaves it standing.
 */
function pillar(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: Spot | undefined): void {
	const since = b.t - TUNE.BOSS_PILLAR_WINDUP;
	const to = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
	if (since < 1) {
		if (b.t <= TUNE.BOSS_PILLAR_WINDUP * WINDUP_TRACK) t.dir = toward(t.dir, to, turns(s.tick, aimTurn(c, b)));
		return;
	}
	if (since <= TUNE.BOSS_PILLAR_FRAMES) {
		const off = dirDelta(t.dir, to);
		if (b.spin === 0 && off !== 0) b.spin = Math.sign(off);
		if (off * b.spin > 0) t.dir = toward(t.dir, to, turns(s.tick, TUNE.BOSS_PILLAR_TURN));
		lightPillar(s, c, b.tank, WEAPONS[Weapon.aurora]!, TUNE.BOSS_PILLAR_HALF);
		return;
	}
	if (since >= TUNE.BOSS_PILLAR_FRAMES + rest(c, b) * 1.5) begin(s, b, t, BossMove.idle);
}

/** Headings a frame its turret turns: the player's boss answers the aim faster than the CPU's. */
function aimTurn(c: TanksConst, b: BossState): number {
	return isHero(c, b.tank) ? TUNE.HERO_AIM_TURN : TUNE.BOSS_AIM_TURN;
}

//the player as the boss========================================================

/**
 * One frame of the player's boss: the stick drives it (tank-steered, like spiked treads), the aim
 * turns the turret, fire uses the armament picked (`HERO_ARMS`, stepped by swap or picked by
 * `weaponPick` — a tapped icon; the jump among them, on a cooldown of its own), dash is the charge straight ahead and the special weapon the
 * pillar of light, each on a cooldown. It picks nothing up and buys nothing — it never runs
 * `stepTank`, and a stall stops its hull — and flattens every block it drives into, as every boss
 * does. Returns the spot its attack this frame is aimed at.
 */
function hero(s: TanksState, c: TanksConst, b: BossState, t: TankState, input: TankInput): Spot | undefined {
	if (t.dashCd > 0) t.dashCd--;
	if (t.specialCd > 0) t.specialCd--;
	const aim = input.aim >= 0 ? input.aim : input.auto ? autoAim(s, c, b.tank) : t.body;
	const steering = input.mx !== 0 || input.my !== 0;
	const stick = steering ? dirOf(input.mx, input.my) : t.body;
	if (b.move !== BossMove.pillar) t.dir = toward(t.dir, aim, turns(s.tick, TUNE.HERO_AIM_TURN));
	if (HERO_DRIVES.has(b.move) && steering) drive(s, c, b.tank, stick, input);

	t.swapHold = input.swapBack ? t.swapHold + 1 : 0;
	const held = t.swapHold === TUNE.BACK_HOLD_FRAMES ? 0 : -1;
	const picked = input.weaponPick >= 0 && input.weaponPick < HERO_ARMS.length ? input.weaponPick : held;
	const step = input.swap && !t.prevSwap ? 1 : input.swapBack && !t.prevSwapBack ? -1 : 0;
	if (step || (picked >= 0 && picked !== b.arm)) {
		b.arm = picked >= 0 ? picked : (b.arm + step + HERO_ARMS.length) % HERO_ARMS.length;
		ev(s, 'arm', t.x, t.y, b.arm);
	}
	const move = HERO_ARMS[b.arm]!.move;
	const fresh = (now: boolean, before: boolean) => now && !before;
	if (b.move === BossMove.idle) {
		if (fresh(input.dash, t.prevDash) && t.dashCd === 0) {
			begin(s, b, t, BossMove.charge);
			t.dashCd = TUNE.HERO_CHARGE_COOLDOWN;
		} else if (fresh(input.special, t.prevSpecial) && t.specialCd === 0) {
			begin(s, b, t, BossMove.pillar);
			t.specialCd = TUNE.HERO_PILLAR_COOLDOWN;
		} else if (input.fire && move === BossMove.jump) {
			if (b.cool === 0) {
				begin(s, b, t, BossMove.jump);
				b.cool = TUNE.HERO_JUMP_COOLDOWN;
			} else if (!t.prevFire) ev(s, 'deny', t.x, t.y);
		} else if (input.fire) {
			if (move !== BossMove.idle) begin(s, b, t, move);
			else if (b.reload === 0) mainGun(s, c, b, t);
		}
	}
	if (fresh(input.dash, t.prevDash) && b.move !== BossMove.charge && t.dashCd > 0) ev(s, 'deny', t.x, t.y);
	t.prevFire = input.fire;
	t.prevSwap = input.swap;
	t.prevSwapBack = input.swapBack;
	t.prevDash = input.dash;
	t.prevSpecial = input.special;
	if (b.move === BossMove.jump) return landing(s, c, b.tank, aim);
	// The charge goes the way the hull faces; the stick may still bring it round while the spikes come out.
	if (b.move === BossMove.charge)
		return steering ? { x: t.x + DIR_X[stick]! * HERO_REACH, y: t.y + DIR_Y[stick]! * HERO_REACH } : undefined;
	return { x: t.x + DIR_X[aim]! * HERO_REACH, y: t.y + DIR_Y[aim]! * HERO_REACH };
}

/** The hull turns toward the stick and drives once it nearly faces that way, as far as the stick is pushed. */
function drive(s: TanksState, c: TanksConst, i: number, to: number, input: TankInput): void {
	const t = s.tanks[i]!;
	t.body = toward(t.body, to, turns(s.tick, TUNE.HERO_HULL_TURN));
	if (Math.abs(dirDelta(t.body, to)) > DRIVE_FACING) return;
	const push = Math.min(1, Math.max(Math.abs(input.mx), Math.abs(input.my)) / 4);
	const vx = DIR_X[t.body]! * TUNE.HERO_SPEED * push;
	const vy = DIR_Y[t.body]! * TUNE.HERO_SPEED * push;
	if (!blocked(s, c, t.x + vx, t.y, i)) t.x += vx;
	if (!blocked(s, c, t.x, t.y + vy, i)) t.y += vy;
}

/** Where the player's jump comes down: `HERO_JUMP_RANGE` tiles along heading `dir`, nearer when that is somewhere the hull cannot stand. */
function landing(s: TanksState, c: TanksConst, i: number, dir: number): Spot {
	const t = s.tanks[i]!;
	for (let d = TUNE.HERO_JUMP_RANGE; d > 0; d -= 0.5) {
		const x = Math.max(BOSS_HALF + 0.05, Math.min(c.w - BOSS_HALF - 0.05, t.x + DIR_X[dir]! * d));
		const y = Math.max(BOSS_HALF + 0.05, Math.min(c.h - BOSS_HALF - 0.05, t.y + DIR_Y[dir]! * d));
		if (!blocked(s, c, x, y, i)) return { x, y };
	}
	return t;
}

//its bulk======================================================================

/** The cells a hull `half` tiles either way of (x, y) covers: −1 for one off the map. */
function footprint(c: TanksConst, x: number, y: number, half: number): number[] {
	const cells: number[] = [];
	for (let cy = Math.floor(y - half); cy <= Math.floor(y + half - 1e-9); cy++) {
		for (let cx = Math.floor(x - half); cx <= Math.floor(x + half - 1e-9); cx++)
			cells.push(cellAt(c, cx + 0.5, cy + 0.5));
	}
	return cells;
}

/**
 * Whether boss `i` cannot stand with its middle at (x, y): off the map, over steel or ground the
 * arena has lost, or pushing further into another boss — two hulls never close in on each other.
 * It wades through water, and breaks a shop's stalls and walls as it goes (owner, 2026-12-14).
 */
export function blocked(s: TanksState, c: TanksConst, x: number, y: number, i: number): boolean {
	const t = s.tanks[i]!;
	const half = hullHalf(c, i);
	for (const cell of footprint(c, x, y, half)) {
		if (cell < 0) return true;
		const tile = s.tile[cell];
		if (tile === Tile.steel || tile === Tile.gone) return true;
	}
	for (const b of s.bosses) {
		const o = s.tanks[b.tank]!;
		if (o === t || !o.alive) continue;
		// One in the air is where it will come down.
		const ox = o.air > 0 ? o.lx : o.x;
		const oy = o.air > 0 ? o.ly : o.y;
		const apart = half + hullHalf(c, b.tank);
		if (Math.abs(ox - x) >= apart || Math.abs(oy - y) >= apart) continue;
		if ((ox - x) ** 2 + (oy - y) ** 2 < (ox - t.x) ** 2 + (oy - t.y) ** 2) return true;
	}
	return false;
}

/**
 * Every tree, wall, rock, turret and stall under boss `i` is flattened — what it hid, or sold, is
 * left lying there — and so is every edge wall its hull reaches across.
 */
export function crush(s: TanksState, c: TanksConst, i: number, quiet = false): void {
	const t = s.tanks[i]!;
	const under = footprint(c, t.x, t.y, hullHalf(c, i));
	for (const cell of under) {
		if (cell < 0) continue;
		const tile = s.tile[cell]!;
		const north = under.includes(cell - c.w) ? Wall.north : 0;
		const west = cell % c.w > 0 && under.includes(cell - 1) ? Wall.west : 0;
		if (s.walls[cell]! & (north | west)) {
			s.walls[cell] = s.walls[cell]! & ~(north | west);
			if (!quiet) ev(s, 'break', (cell % c.w) + 0.5, Math.floor(cell / c.w) + 0.5, Tile.brick);
		}
		if (!isBlock(tile) && tile !== Tile.turret && tile !== Tile.stall) continue;
		s.tile[cell] = Tile.floor;
		s.hp[cell] = 0;
		if (quiet) continue;
		const [x, y] = cellCenter(c, cell);
		ev(s, 'break', x, y, tile === Tile.stall ? Tile.brick : tile);
	}
}

/** The player's boss picks up the money it drives over, coins of every size; nothing else. */
function gatherCoins(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	for (const cell of footprint(c, t.x, t.y, hullHalf(c, i))) {
		if (cell < 0 || !isGround(s.tile[cell]!)) continue;
		const money = ITEMS[s.item[cell]!]?.money ?? 0;
		if (money <= 0) continue;
		s.item[cell] = Item.none;
		delete s.droppedRounds[cell];
		earn(s, t, money);
	}
}

/** A tank under the hull is hurt for as long as it is there, and pushed out the nearest way. */
export function trample(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const team = teamOf(c, i);
	s.tanks.forEach((o, j) => {
		if (!o.alive || o.air > 0 || o.riding || teamOf(c, j) === team) return;
		const dx = o.x - t.x;
		const dy = o.y - t.y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d >= hitRadius(c, i)) return;
		const ux = d > 1e-6 ? dx / d : DIR_X[t.body]!;
		const uy = d > 1e-6 ? dy / d : DIR_Y[t.body]!;
		slide(s, c, j, ux * TUNE.BOSS_SHOVE, 0);
		slide(s, c, j, 0, uy * TUNE.BOSS_SHOVE);
		hurtTank(s, c, j, TUNE.BOSS_TOUCH_DAMAGE, i, s.tick % 12 !== 0);
	});
}
