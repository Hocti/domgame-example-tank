// The giant robot of stage 10: five cells across, alone against the player.
//
// Like the bosses of `boss.ts` it is a `TankState` (`hull` its body, `dir` its head) whose
// attack in progress is its `BossState`, and it shares their plating, weak point (its back),
// bulk and rage. Its moves are its own, and each one shows itself on the ground first:
//
// - **punch** — an arm draws back along a lane, then the fist flies down it, breaking what it
//   meets, and flies home again; in a rage both fists go, one after the other;
// - **sweep** — the eyes glow, the arc is drawn, then the eye beam crosses it from end to end;
// - **stomp** — a foot comes down three times, and each time a ring of shock spreads out with
//   three openings in it: stand in one, or be in the air, and the ring passes;
// - **rain** — marks appear round the target one after another, and a missile lands on each;
// - **swipe** — only for a tank close in front: an arm sweeps the ground there.
//
// Between them it walks at its target and fires pairs of shells from its eyes.
import { ROBOT_HALF, TANK_HIT_R, TUNE } from './constants';
import { CHARGED_SHOTS, WEAPONS, Weapon } from './items';
import { frameDraw } from './random';
import { blast, ev, hitRadius, hullHalf, hurtTank, isRobot, teamOf } from './rules';
import { DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import { BulletKind, Tile, type BossState, type Fist, type TankState, type TanksConst, type TanksState } from './types';
import { fireAurora, spawn } from './weapons';
import { cellAt, cellCenter, crossesWall, isBlock } from './world';
import { BossMove, begin, blocked, crush, nearestEnemy, nth, tickBoss, toward, trample, turns, windupOf } from './boss';

/** How far out to either side of its middle the shoulders are, where a fist leaves and comes home. */
export const SHOULDER = 1.95;
/** A fist as a shot sees it. */
export const FIST_R = 0.7;
/** How far ahead of its middle the eyes are, and how far apart. */
export const EYE_OUT = 1.1;
export const EYE_APART = 0.36;
/** It stops walking this close to its target. */
const KEEP_OFF = 4.5;
/** It walks only while its body faces within this many headings of its target. */
const WALK_FACING = 28;
/** The eyes fire when the head is within this many headings of the target. */
const EYES_LINED_UP = 4;
/** The share of a wind-up during which the aim still follows the target. */
const WINDUP_TRACK = 0.6;
/** Where a ring of a stomp starts, from its middle: at its feet. */
export const WAVE_START = ROBOT_HALF * 0.6;
/** How thick a ring is, either side of its radius. */
export const WAVE_HALF = 0.4;
const OPENINGS = 3;
/** Missiles of the rain break trees and walls; not rock. */
const RAIN_TILE = [3, 3, 0] as const;

/** Every robot of the match takes its frame. */
export function stepRobots(s: TanksState, c: TanksConst): void {
	for (const b of s.bosses) if (isRobot(c, b.tank)) stepRobot(s, c, b);
}

function stepRobot(s: TanksState, c: TanksConst, b: BossState): void {
	const t = s.tanks[b.tank];
	if (!t?.alive) return;
	tickBoss(s, b, t);
	const e = s.tanks[nearestEnemy(s, c, b.tank)];
	const move = b.move;
	if (move === BossMove.idle) idle(s, c, b, t, e);
	else if (e && move === BossMove.rain) walk(s, c, b.tank, e);
	if (b.move === move) attack(s, c, b, t, e);
	crush(s, c, b.tank);
	trample(s, c, b.tank);
}

function attack(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (b.move === BossMove.punch) punch(s, c, b, t, e);
	else if (b.move === BossMove.sweep) sweep(s, c, b, t, e);
	else if (b.move === BossMove.stomp) stomp(s, c, b, t);
	else if (b.move === BossMove.rain) rain(s, c, b, t, e);
	else if (b.move === BossMove.swipe) swipe(s, c, b, t, e);
}

function rage(t: TankState): boolean {
	return t.hp < t.maxHp * TUNE.BOSS_RAGE_HP;
}

//between attacks===============================================================

function idle(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (!e) return;
	walk(s, c, b.tank, e);
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	if (b.reload === 0 && Math.abs(dirDelta(t.dir, dirOf(dx, dy))) <= EYES_LINED_UP && dx * dx + dy * dy > 9)
		eyes(s, c, b, t);
	if (b.t >= TUNE.ROBOT_IDLE_FRAMES * (rage(t) ? 0.5 : 1)) begin(s, b, t, pickMove(s, c, b, t, e));
}

/** The body turns toward its target and walks at it while it roughly faces that way; the head follows faster. */
function walk(s: TanksState, c: TanksConst, i: number, e: TankState): void {
	const t = s.tanks[i]!;
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const to = dirOf(dx, dy);
	t.body = toward(t.body, to, turns(s.tick, TUNE.ROBOT_TURN));
	t.dir = toward(t.dir, to, turns(s.tick, TUNE.ROBOT_HEAD_TURN));
	if (Math.abs(dirDelta(t.body, to)) > WALK_FACING || dx * dx + dy * dy < KEEP_OFF * KEEP_OFF) return;
	const vx = DIR_X[t.body]! * TUNE.ROBOT_SPEED;
	const vy = DIR_Y[t.body]! * TUNE.ROBOT_SPEED;
	if (!blocked(s, c, t.x + vx, t.y, i)) t.x += vx;
	if (!blocked(s, c, t.x, t.y + vy, i)) t.y += vy;
}

/** A shell from each eye, along the head. */
function eyes(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	const shot = CHARGED_SHOTS[0]!;
	const ux = DIR_X[t.dir]!;
	const uy = DIR_Y[t.dir]!;
	for (const side of [-1, 1]) {
		const x = t.x + ux * EYE_OUT - uy * side * EYE_APART;
		const y = t.y + uy * EYE_OUT + ux * side * EYE_APART;
		const life = WEAPONS[Weapon.cannon]!.life;
		spawn(
			s,
			c,
			b.tank,
			Weapon.cannon,
			BulletKind.shell,
			x,
			y,
			ux * shot.speed,
			uy * shot.speed,
			life,
			TUNE.ROBOT_EYE_DAMAGE
		);
	}
	b.reload = TUNE.ROBOT_EYE_RELOAD;
	ev(s, 'shot', t.x, t.y, b.tank);
}

/**
 * The next move, from the match seed, weighted by where the target stands: the swipe only for one
 * close in front, the stomp for one near or behind, the fists and the rain for one far off. Never
 * the same move twice running.
 */
function pickMove(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState): number {
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const d = Math.sqrt(dx * dx + dy * dy);
	const off = Math.abs(dirDelta(t.body, dirOf(dx, dy)));
	const behind = off >= 88;
	const weights: readonly (readonly [number, number])[] = [
		[BossMove.swipe, d < TUNE.ROBOT_SWIPE_REACH + 0.3 && off <= TUNE.ROBOT_SWIPE_ARC ? 8 : 0],
		[BossMove.punch, d > 4 ? 4 : 1],
		[BossMove.sweep, d > 3 ? 3 : 1],
		[BossMove.stomp, behind ? 6 : d < 7 ? 3 : 1],
		[BossMove.rain, d > 5 ? 4 : 2],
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

/** Where shoulder `side` (−1 left, 1 right) of robot `t` is. */
export function shoulder(t: TankState, side: number): [number, number] {
	return [t.x - DIR_Y[t.body]! * side * SHOULDER, t.y + DIR_X[t.body]! * side * SHOULDER];
}

/** The side of the body heading `to` is on: the arm that punches that way. */
function sideOf(t: TankState, to: number): number {
	return dirDelta(t.body, to) >= 0 ? 1 : -1;
}

/**
 * The rocket fist: the arm on the target's side draws back while its lane (`aims[0]`) follows the
 * target, then holds; the fist flies down it and comes home. In a rage the other fist follows,
 * `ROBOT_FIST_GAP` frames later, down a lane (`aims[1]`) fixed on the target as the first one flew.
 * The robot stands meanwhile; the move is over once every fist is home.
 */
function punch(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_PUNCH_WINDUP;
	const two = rage(t);
	if (b.t === 1) b.spin = e ? sideOf(t, dirOf(e.x - t.x, e.y - t.y)) : 1;
	const aimFrom = (side: number) => {
		const [sx, sy] = shoulder(t, side);
		return e ? dirOf(e.x - sx, e.y - sy) : t.body;
	};
	if (b.t <= wind * WINDUP_TRACK) b.aims[0] = aimFrom(b.spin);
	if (b.t === wind + 1) {
		launch(s, b, t, b.spin, b.aims[0]!);
		if (two) b.aims[1] = aimFrom(-b.spin);
	}
	if (two && b.t === wind + TUNE.ROBOT_FIST_GAP + 1) launch(s, b, t, -b.spin, b.aims[1]!);
	stepFists(s, c, b, t);
	const launched = b.t > wind + (two ? TUNE.ROBOT_FIST_GAP : 0) + 1;
	if (launched && b.fists.length === 0) begin(s, b, t, BossMove.idle);
}

function launch(s: TanksState, b: BossState, t: TankState, side: number, dir: number): void {
	const [x, y] = shoulder(t, side);
	b.fists.push({ x, y, dir, side, out: 0, back: false, hit: 0 });
	ev(s, 'charged', x, y, b.tank, 1);
}

/**
 * Each fist in flight moves on: out down its lane, smashing every block it passes, until its range
 * is spent or something it cannot break stops it; then home to its shoulder. Each leg hurts a tank
 * once.
 */
function stepFists(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	b.fists = b.fists.filter((f) => {
		if (f.back) {
			const [hx, hy] = shoulder(t, f.side);
			const dx = hx - f.x;
			const dy = hy - f.y;
			const d = Math.sqrt(dx * dx + dy * dy);
			const v = TUNE.ROBOT_FIST_SPEED * 1.2;
			if (d <= v) return false;
			f.x += (dx / d) * v;
			f.y += (dy / d) * v;
			punchThrough(s, c, b, f);
			return true;
		}
		const x = f.x + DIR_X[f.dir]! * TUNE.ROBOT_FIST_SPEED;
		const y = f.y + DIR_Y[f.dir]! * TUNE.ROBOT_FIST_SPEED;
		const cell = cellAt(c, x, y);
		const tile = cell < 0 ? -1 : s.tile[cell]!;
		if (cell < 0 || tile === Tile.steel || tile === Tile.stall || crossesWall(c, f.x, f.y, x, y)) {
			turnBack(s, f);
			return true;
		}
		f.x = x;
		f.y = y;
		f.out += TUNE.ROBOT_FIST_SPEED;
		if (isBlock(tile) || tile === Tile.turret) {
			s.tile[cell] = Tile.floor;
			s.hp[cell] = 0;
			const [cx, cy] = cellCenter(c, cell);
			ev(s, 'break', cx, cy, tile);
		}
		punchThrough(s, c, b, f);
		if (f.out >= TUNE.ROBOT_FIST_RANGE) turnBack(s, f);
		return true;
	});
}

function turnBack(s: TanksState, f: Fist): void {
	f.back = true;
	f.hit = 0;
	ev(s, 'land', f.x, f.y, 1);
}

function punchThrough(s: TanksState, c: TanksConst, b: BossState, f: Fist): void {
	const team = teamOf(c, b.tank);
	s.tanks.forEach((o, j) => {
		if (!o.alive || o.air > 0 || teamOf(c, j) === team || f.hit & (1 << j)) return;
		const r = FIST_R + hitRadius(c, j);
		if ((o.x - f.x) ** 2 + (o.y - f.y) ** 2 >= r * r) return;
		f.hit |= 1 << j;
		hurtTank(s, c, j, TUNE.ROBOT_FIST_DAMAGE, b.tank, false, [f.x - DIR_X[f.dir]!, f.y - DIR_Y[f.dir]!]);
	});
}

/** Where the eye beam starts and which way it turns: `aims[0]` the middle of its arc, `spin` the way it goes. */
export function sweepFrom(b: BossState): number {
	return wrapDir(b.aims[0]! - b.spin * TUNE.ROBOT_SWEEP_ARC);
}

/**
 * The eye beam: the head follows the target through the first part of the wind-up, then the arc
 * is fixed round where it was — `ROBOT_SWEEP_ARC` headings either side — and the beam crosses it
 * from one end to the other, the way drawn from the seed.
 */
function sweep(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_SWEEP_WINDUP;
	if (b.t <= wind * WINDUP_TRACK) {
		b.aims[0] = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
		b.spin = frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'sweep', (r) => r.int(0, 1)) ? 1 : -1;
		t.dir = toward(t.dir, sweepFrom(b), turns(s.tick, TUNE.ROBOT_HEAD_TURN * 2));
		return;
	}
	const since = b.t - wind;
	if (since < 1) {
		t.dir = toward(t.dir, sweepFrom(b), turns(s.tick, TUNE.ROBOT_HEAD_TURN * 2));
		return;
	}
	if (since <= TUNE.ROBOT_SWEEP_FRAMES) {
		const p = since / TUNE.ROBOT_SWEEP_FRAMES;
		t.dir = wrapDir(Math.round(sweepFrom(b) + b.spin * 2 * TUNE.ROBOT_SWEEP_ARC * p));
		fireAurora(s, c, b.tank, WEAPONS[Weapon.aurora]!, TUNE.ROBOT_SWEEP_HALF);
		return;
	}
	if (since >= TUNE.ROBOT_SWEEP_FRAMES + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
}

/** The frame of a stomp ring `k` goes out on. */
export function waveAt(k: number): number {
	return TUNE.ROBOT_STOMP_WINDUP + k * TUNE.ROBOT_WAVE_GAP;
}

/** How far out ring `k` of the stomp under way is, or −1 while it has not gone out or has died out. */
export function waveRadius(b: BossState, k: number): number {
	const since = b.t - waveAt(k);
	if (since < 0) return -1;
	const r = WAVE_START + since * TUNE.ROBOT_WAVE_SPEED;
	return r > TUNE.ROBOT_WAVE_REACH ? -1 : r;
}

/** Whether heading `dir` from the robot's middle passes through an opening of ring `k`. */
export function inOpening(b: BossState, k: number, dir: number): boolean {
	for (let n = 0; n < OPENINGS; n++) {
		const at = b.aims[k * OPENINGS + n];
		if (at !== undefined && Math.abs(dirDelta(at, dir)) <= TUNE.ROBOT_WAVE_OPENING) return true;
	}
	return false;
}

/**
 * The stomp: the openings of every ring are drawn from the seed as the foot goes up (and shown
 * from then on), then each ring goes out in turn and hurts, once, each tank on the ground it
 * passes under — unless the tank stands in one of that ring's openings.
 */
function stomp(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	const waves = Math.max(1, Math.round(TUNE.ROBOT_WAVES));
	if (b.t === 1) {
		b.aims = frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'stomp', (r) =>
			Array.from({ length: waves }, () => {
				const base = r.int(0, 255);
				return Array.from({ length: OPENINGS }, (_, n) => wrapDir(base + n * 85 + r.int(-12, 12)));
			}).flat()
		);
		b.hits = Array.from({ length: waves }, () => 0);
	}
	const team = teamOf(c, b.tank);
	for (let k = 0; k < waves; k++) {
		if (b.t === waveAt(k)) ev(s, 'land', t.x, t.y, 0);
		const r = waveRadius(b, k);
		if (r < 0) continue;
		s.tanks.forEach((o, j) => {
			if (!o.alive || o.air > 0 || o.riding || teamOf(c, j) === team || b.hits[k]! & (1 << j)) return;
			const dx = o.x - t.x;
			const dy = o.y - t.y;
			const d = Math.sqrt(dx * dx + dy * dy);
			if (Math.abs(d - r) > WAVE_HALF + TANK_HIT_R * 0.5 || inOpening(b, k, dirOf(dx, dy))) return;
			b.hits[k]! |= 1 << j;
			hurtTank(s, c, j, TUNE.ROBOT_WAVE_DAMAGE, b.tank, false, [t.x, t.y]);
		});
	}
	const over = waveAt(waves - 1) + (TUNE.ROBOT_WAVE_REACH - WAVE_START) / TUNE.ROBOT_WAVE_SPEED + 1;
	if (b.t >= over) begin(s, b, t, BossMove.idle);
}

/** The missile rain's marks: x, y and the frame each appeared, three numbers a mark. */
export const MARK = 3;

/**
 * The missile rain: once the racks are open a mark appears every `ROBOT_RAIN_GAP` frames — the
 * first on the target, the rest scattered round it — and `ROBOT_RAIN_DELAY` frames after each, a
 * missile lands on it. It keeps walking meanwhile.
 */
function rain(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const count = Math.max(1, Math.round(TUNE.ROBOT_RAIN_COUNT));
	const k = nth(b.t - TUNE.ROBOT_RAIN_WINDUP, TUNE.ROBOT_RAIN_GAP, count);
	if (k >= 0) {
		const [ox, oy] =
			k === 0
				? [0, 0]
				: frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'rain', (r) => {
						const reach = Math.round(TUNE.ROBOT_RAIN_SCATTER * 10);
						return [r.int(-reach, reach) / 10, r.int(-reach, reach) / 10] as const;
					});
		const x = Math.max(0.5, Math.min(c.w - 0.5, (e ? e.x : t.x) + ox));
		const y = Math.max(0.5, Math.min(c.h - 0.5, (e ? e.y : t.y) + oy));
		b.marks.push(x, y, b.t);
		ev(s, 'lock', x, y, 0);
	}
	for (let m = 0; m < b.marks.length; m += MARK) {
		if (b.t - b.marks[m + 2]! !== TUNE.ROBOT_RAIN_DELAY) continue;
		blast(s, c, b.marks[m]!, b.marks[m + 1]!, TUNE.ROBOT_RAIN_RADIUS, TUNE.ROBOT_RAIN_DAMAGE, RAIN_TILE, b.tank);
	}
	const last = TUNE.ROBOT_RAIN_WINDUP + (count - 1) * Math.max(1, TUNE.ROBOT_RAIN_GAP);
	if (b.t >= last + TUNE.ROBOT_RAIN_DELAY + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
}

/** Whether (x, y) is in the ground the swipe covers: in front of the robot, within its reach and arc. */
export function inSwipe(t: TankState, x: number, y: number, reach: number): boolean {
	const dx = x - t.x;
	const dy = y - t.y;
	if (dx * dx + dy * dy >= reach * reach) return false;
	return Math.abs(dirDelta(t.body, dirOf(dx, dy))) <= TUNE.ROBOT_SWIPE_ARC;
}

/** The swipe: the body squares up to the target while the arm is raised, then the ground in front is swept — blocks and tanks alike. */
function swipe(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = windupOf(BossMove.swipe);
	if (b.t <= wind * WINDUP_TRACK && e)
		t.body = toward(t.body, dirOf(e.x - t.x, e.y - t.y), turns(s.tick, TUNE.ROBOT_TURN * 3));
	if (b.t === wind + 1) {
		const reach = TUNE.ROBOT_SWIPE_REACH;
		const team = teamOf(c, b.tank);
		s.tanks.forEach((o, j) => {
			if (!o.alive || o.air > 0 || teamOf(c, j) === team) return;
			if (inSwipe(t, o.x, o.y, reach + hitRadius(c, j))) hurtTank(s, c, j, TUNE.ROBOT_SWIPE_DAMAGE, b.tank);
		});
		const span = Math.ceil(reach + hullHalf(c, b.tank));
		for (let dy = -span; dy <= span; dy++) {
			for (let dx = -span; dx <= span; dx++) {
				const cell = cellAt(c, t.x + dx, t.y + dy);
				if (cell < 0) continue;
				const tile = s.tile[cell]!;
				const [cx, cy] = cellCenter(c, cell);
				if (!(isBlock(tile) || tile === Tile.turret) || !inSwipe(t, cx, cy, reach)) continue;
				s.tile[cell] = Tile.floor;
				s.hp[cell] = 0;
				ev(s, 'break', cx, cy, tile);
			}
		}
		ev(s, 'swing', t.x, t.y, b.tank);
	}
	if (b.t >= wind + 1 + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
}
