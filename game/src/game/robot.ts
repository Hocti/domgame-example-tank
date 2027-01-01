// The giant robot of the final stage: five cells across, alone against the player.
//
// Like the bosses of `boss.ts` it is a `TankState` (`hull` its body, `dir` its head) whose
// attack in progress is its `BossState`, and it shares their plating, bulk and rage. Its weak point
// is its chest, open only through the eye beam and the stomp (`BossState.core`). Its moves are its
// own, and each one shows itself on the ground first:
//
// - **punch** — an arm draws back along a lane, then the fist flies down it, breaking what it
//   meets, and flies home again; in a rage both fists go, one after the other;
// - **sweep** — the eyes glow, the arc is drawn, then the eye beam crosses it from end to end;
// - **stomp** — a foot comes down three times, and each time a ring of shock spreads out with
//   three openings in it: stand in one, or be in the air, and the ring passes;
// - **rain** — marks appear round the target one after another, and a missile lands on each;
// - **whirl** — only for a tank near it, on any side: both arms stretched out, it turns round
//   three times.
//
// Between them it walks at its target and fires gatling bursts from its eyes.
import { FPS, ROBOT_HALF, TANK_HIT_R, TUNE } from './constants';
import { WEAPONS, Weapon } from './items';
import { frameDraw } from './random';
import { blast, ev, hitRadius, hitTile, hullHalf, hurtTank, isRobot, teamOf } from './rules';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, toward, turns, wrapDir } from './tables';
import { BulletKind, Tile, type BossState, type Fist, type TankState, type TanksConst, type TanksState } from './types';
import { AURORA_HALF, lightPillar, spawn } from './weapons';
import { cellAt, cellCenter, crossesWall, isBlock, stopsShots } from './world';
import { BossMove, begin, blocked, crush, nearestEnemy, nth, tickBoss, trample } from './boss';

import { FIST_R, HAND_SIDES, handIndex, handPosition, shoulder } from './robotHands';
export { FIST_R, SHOULDER, shoulder } from './robotHands';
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
const PUNCH_ARC = Math.floor((70 / 360) * DIRS);
const HAND_WARNING = FPS;
const HAND_STAGGER = Math.round(1.5 * FPS);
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
	b.handRays.length = 0;
	const e = s.tanks[nearestEnemy(s, c, b.tank)];
	const move = b.move;
	if (move === BossMove.idle) idle(s, c, b, t, e);
	else if (e && move === BossMove.rain) walk(s, c, b.tank, e);
	const detached = b.fists[0]?.free !== undefined;
	if (detached && (b.move === BossMove.punch || b.move === BossMove.whirl)) {
		// Start the wind-up only once the surviving hands have docked.
		b.t = 0;
		for (const f of b.fists) if (!f.back) turnBack(s, f);
		stepFists(s, c, b, t);
	} else {
		if (b.move === move) attack(s, c, b, t, e);
		if (b.fists[0]?.free !== undefined) patrol(s, c, b, t, e);
	}
	b.handReach = whirlStretch(b);
	crush(s, c, b.tank);
	trample(s, c, b.tank);
}

function attack(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (b.move === BossMove.punch) punch(s, c, b, t, e);
	else if (b.move === BossMove.sweep) sweep(s, c, b, t, e);
	else if (b.move === BossMove.stomp) stomp(s, c, b, t);
	else if (b.move === BossMove.rain) rain(s, c, b, t, e);
	else if (b.move === BossMove.whirl) whirl(s, c, b, t, e);
	else if (b.move === BossMove.robotMissiles) missileSalvo(s, c, b, t, e);
	else if (b.move === BossMove.fingerLasers) fingerLasers(s, c, b, t, e);
	else if (b.move === BossMove.fistLasers) fistLasers(s, c, b, t, e);
}

function rage(t: TankState): boolean {
	return t.hp < t.maxHp * TUNE.BOSS_RAGE_HP;
}

//between attacks===============================================================

function idle(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	if (!e) return;
	walk(s, c, b.tank, e);
	fireEyes(s, c, b, t, e);
	if (b.t >= TUNE.ROBOT_IDLE_FRAMES * (rage(t) ? 0.5 : 1)) begin(s, b, t, pickMove(s, c, b, t, e));
}

function fireEyes(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState): void {
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	if (
		b.salvo === 0 &&
		b.reload === 0 &&
		Math.abs(dirDelta(t.dir, dirOf(dx, dy))) <= EYES_LINED_UP &&
		dx * dx + dy * dy > 9
	)
		b.salvo = Math.max(1, Math.round(TUNE.ROBOT_GATLING_SHOTS));
	if (b.salvo > 0 && b.reload === 0) eyes(s, c, b, t);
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

/**
 * One shell of the eyes' gatling burst (owner, 2026-12-15): the gatling's (`weapons.csv`) speed,
 * damage and jitter, each eye in turn, its cooldown apart; `ROBOT_EYE_RELOAD` after the last.
 */
function eyes(s: TanksState, c: TanksConst, b: BossState, t: TankState): void {
	const def = WEAPONS[Weapon.gatling]!;
	const side = b.salvo % 2 ? -1 : 1;
	const jitter = frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'gatling', (r) => r.int(-def.jitter, def.jitter));
	const dir = wrapDir(t.dir + jitter);
	const x = t.x + DIR_X[t.dir]! * EYE_OUT - DIR_Y[t.dir]! * side * EYE_APART;
	const y = t.y + DIR_Y[t.dir]! * EYE_OUT + DIR_X[t.dir]! * side * EYE_APART;
	spawn(
		s,
		c,
		b.tank,
		Weapon.gatling,
		BulletKind.shell,
		x,
		y,
		DIR_X[dir]! * def.speed,
		DIR_Y[dir]! * def.speed,
		def.life
	);
	b.salvo--;
	b.reload = b.salvo > 0 ? Math.max(1, def.cooldown) : TUNE.ROBOT_EYE_RELOAD;
	ev(s, 'shot', x, y, b.tank);
}

/**
 * The next move, from the match seed, weighted by where the target stands: the whirl only for one
 * within its arms' reach, the stomp for one near or behind, the fists and the rain for one far off.
 * Never the same move twice running.
 */
function pickMove(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState): number {
	const dx = e.x - t.x;
	const dy = e.y - t.y;
	const d = Math.sqrt(dx * dx + dy * dy);
	const off = Math.abs(dirDelta(t.body, dirOf(dx, dy)));
	const behind = off >= 88;
	const hasHand = b.handHp.some((hp) => hp > 0);
	const weights: readonly (readonly [number, number])[] = [
		[BossMove.whirl, d < TUNE.ROBOT_WHIRL_REACH + 0.5 ? 8 : 0],
		[BossMove.punch, hasHand && off <= PUNCH_ARC ? (d > 4 ? 4 : 1) : 0],
		[BossMove.robotMissiles, d > 4 ? 4 : 2],
		[BossMove.fingerLasers, hasHand && !b.fists.length ? 3 : 0],
		[BossMove.fistLasers, hasHand && !b.fists.length && t.hp < t.maxHp / 2 ? 3 : 0],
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
	if (b.t === 1) {
		const side = e ? sideOf(t, dirOf(e.x - t.x, e.y - t.y)) : 1;
		b.spin = b.handHp[handIndex(side)] > 0 ? side : -side;
	}
	const two = rage(t) && b.handHp[handIndex(-b.spin)] > 0;
	const aimFrom = (side: number) => {
		const [sx, sy] = shoulder(t, side);
		const delta = e ? dirDelta(t.body, dirOf(e.x - sx, e.y - sy)) : 0;
		return wrapDir(t.body + Math.max(-PUNCH_ARC, Math.min(PUNCH_ARC, delta)));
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
	if (b.handHp[handIndex(side)] <= 0) return;
	const [x, y] = shoulder(t, side);
	b.fists.push({ x, y, dir, side, out: 0, back: false, hit: 0 });
	ev(s, 'charged', x, y, b.tank, 1);
}

/**
 * Each fist in flight moves on: out down its lane, smashing every block it passes, until its range
 * is spent or something it cannot break stops it; then home to its shoulder. Each leg hurts a tank
 * once.
 */
function stepFists(s: TanksState, c: TanksConst, b: BossState, t: TankState, park = false): void {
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
		if (cell < 0 || tile === Tile.steel || tile === Tile.stall || crossesWall(s, c, f.x, f.y, x, y)) {
			if (!park) turnBack(s, f);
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
		if (f.out >= TUNE.ROBOT_FIST_RANGE && !park) turnBack(s, f);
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
	return wrapDir(b.aims[0]! - (b.wideSweep ? 0 : b.spin * TUNE.ROBOT_SWEEP_ARC));
}

export function sweepArc(b: BossState): number {
	return b.wideSweep ? DIRS : 2 * TUNE.ROBOT_SWEEP_ARC;
}

export function sweepHalf(b: BossState): number {
	return b.wideSweep ? AURORA_HALF * 8 : TUNE.ROBOT_SWEEP_HALF;
}

/**
 * The eye beam: the head follows the target through the first part of the wind-up, then the arc
 * is fixed round where it was — `ROBOT_SWEEP_ARC` headings either side — and the beam crosses it
 * from one end to the other, the way drawn from the seed.
 */
function sweep(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_SWEEP_WINDUP;
	if (b.t <= wind && t.hp < t.maxHp * 0.1) b.wideSweep = true;
	if (b.t <= wind * WINDUP_TRACK) {
		b.aims[0] = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
		b.spin = frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'sweep', (r) => r.int(0, 1)) ? 1 : -1;
		t.dir = toward(t.dir, sweepFrom(b), turns(s.tick, TUNE.ROBOT_HEAD_TURN * 1.4));
		return;
	}
	const since = b.t - wind;
	if (since < 1) {
		t.dir = toward(t.dir, sweepFrom(b), turns(s.tick, TUNE.ROBOT_HEAD_TURN * 1.4));
		return;
	}
	const arc = sweepArc(b);
	const duration = Math.ceil((TUNE.ROBOT_SWEEP_FRAMES * arc) / (2 * TUNE.ROBOT_SWEEP_ARC));
	if (since <= duration) {
		const progress = (since - 1) / Math.max(1, duration - 1);
		t.dir = wrapDir(Math.round(sweepFrom(b) + b.spin * arc * progress));
		lightPillar(
			s,
			c,
			b.tank,
			{ ...WEAPONS[Weapon.aurora]!, damage: TUNE.ROBOT_SWEEP_DAMAGE },
			sweepHalf(b)
		);
		return;
	}
	if (since >= duration + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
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

/** Where arm `side` (−1 left, 1 right) of a whirling robot reaches to, its fist: `ROBOT_WHIRL_REACH` straight out from its middle. */
export function whirlFist(t: TankState, side: number): [number, number] {
	const r = TUNE.ROBOT_WHIRL_REACH;
	return [t.x - DIR_Y[t.body]! * side * r, t.y + DIR_X[t.body]! * side * r];
}

/** How far a whirl's arms are stretched out, 0..1: out through the wind-up, in again once it is over. */
export function whirlStretch(b: BossState): number {
	const wind = TUNE.ROBOT_WHIRL_WINDUP;
	if (b.move !== BossMove.whirl) return 0;
	if (b.t <= wind) return Math.min(1, b.t / Math.max(1, wind));
	const after = b.t - wind - whirlDuration();
	return after <= 0 ? 1 : Math.max(0, 1 - after / 10);
}

/**
 * The whirl (owner, 2026-12-15): both arms stretch out sideways through the wind-up, then the body
 * turns round `ROBOT_WHIRL_TURNS` times in `ROBOT_WHIRL_FRAMES`, the way drawn from the seed. Each
 * arm hurts a tank it passes over — from the shoulder to the fist — once a turn, and smashes the
 * blocks its fist goes through. Below half health it advances while turning.
 */
function whirlTurns(): number {
	return Math.max(1, Math.round(TUNE.ROBOT_WHIRL_TURNS));
}

function whirlTurnFrames(): number {
	return Math.max(1, Math.round(TUNE.ROBOT_WHIRL_FRAMES / whirlTurns()));
}

/** Each revolution has a gap one turn long before the next layer starts. */
export function whirlDuration(): number {
	return whirlTurnFrames() * (whirlTurns() * 2 - 1);
}

function whirl(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_WHIRL_WINDUP;
	const frames = whirlTurnFrames();
	const cycle = frames * 2;
	if (b.t === 1) {
		b.spin = frameDraw(c.seed, s.tick, `boss:${b.tank}`, 'whirl', (r) => r.int(0, 1)) ? 1 : -1;
		b.aims = [t.body];
		b.hits = Array.from({ length: whirlTurns() }, () => 0);
	}
	const since = b.t - wind - 1;
	if (since >= 0 && since < whirlDuration()) {
		if (t.hp < t.maxHp / 2 && e) {
			const heading = dirOf(e.x - t.x, e.y - t.y);
			const x = t.x + DIR_X[heading]! * TUNE.ROBOT_SPEED;
			const y = t.y + DIR_Y[heading]! * TUNE.ROBOT_SPEED;
			if (!blocked(s, c, x, t.y, b.tank)) t.x = x;
			if (!blocked(s, c, t.x, y, b.tank)) t.y = y;
		}
		const turn = Math.floor(since / cycle);
		const progress = since % cycle;
		if (progress < frames) {
			t.body = wrapDir(b.aims[0]! + Math.round((b.spin * DIRS * (progress + 1)) / frames));
			t.dir = t.body;
			for (const side of HAND_SIDES) if (b.handHp[handIndex(side)] > 0) sweepArm(s, c, b, t, side, turn);
			if (progress % 12 === 0) ev(s, 'swing', t.x, t.y, b.tank);
		}
	}
	if (since >= whirlDuration() + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
}

function missileSalvo(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_RAIN_WINDUP;
	if (b.t <= wind && e) {
		b.aims[0] = dirOf(e.x - t.x, e.y - t.y);
		t.dir = toward(t.dir, b.aims[0], turns(s.tick, TUNE.ROBOT_HEAD_TURN));
	}
	const count = Math.max(1, Math.round(TUNE.ROBOT_MISSILE_COUNT));
	const duration = Math.round(1.5 * FPS);
	const elapsed = b.t - wind - 1;
	for (let k = 0; k < count; k++) {
		if (elapsed !== Math.round((k * duration) / Math.max(1, count - 1))) continue;
		const side = k % 2 ? 1 : -1;
		const [x, y] = shoulder(t, side);
		const dir = wrapDir((b.aims[0] ?? t.dir) + side * (3 + 6 * Math.floor(k / 2)));
		const def = WEAPONS[Weapon.missile]!;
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
			def.damage * 0.5
		);
		ev(s, 'shot', x, y, b.tank);
	}
	if (elapsed >= duration + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
}

function fan(
	s: TanksState,
	c: TanksConst,
	b: BossState,
	x: number,
	y: number,
	aim: number,
	hit: Set<number>,
	preview = false
): void {
	for (let finger = -2; finger <= 2; finger++) {
		const dir = aim;
		const sx = x - DIR_Y[aim]! * finger * 0.17;
		const sy = y + DIR_X[aim]! * finger * 0.17;
		robotLaser(s, c, b, sx, sy, dir, 15, TUNE.ROBOT_SWEEP_DAMAGE / 5, hit, preview);
	}
}

function fingerLasers(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_HAND_LASER_WINDUP;
	if (b.t <= wind * WINDUP_TRACK) b.aims[0] = e ? dirOf(e.x - t.x, e.y - t.y) : t.dir;
	if (b.t > wind && b.t <= wind + TUNE.ROBOT_HAND_LASER_FRAMES) {
		const hit = new Set<number>();
		const aim = b.aims[0] ?? t.dir;
		for (const side of HAND_SIDES) {
			if (!b.handHp[handIndex(side)]) continue;
			const [x, y] = handPosition(t, b, side);
			fan(s, c, b, x, y, wrapDir(aim + side * 13), hit);
		}
		if (s.tick % 6 === 0) ev(s, 'beam', t.x, t.y);
	}
	if (b.t > wind + TUNE.ROBOT_HAND_LASER_FRAMES + TUNE.ROBOT_RECOVER) begin(s, b, t, BossMove.idle);
}

const FIST_FLIGHT_FRAMES = 16;

function fistLasers(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const wind = TUNE.ROBOT_PUNCH_WINDUP;
	if (e) {
		walk(s, c, b.tank, e);
		fireEyes(s, c, b, t, e);
	}
	if (b.t === wind + 1) {
		for (const side of HAND_SIDES) launch(s, b, t, side, wrapDir(t.dir + side * 14));
		for (const f of b.fists) f.free = 0;
		b.salvo = Math.max(b.salvo, TUNE.ROBOT_GATLING_SHOTS);
		b.reload = 0;
	}
	if (b.t >= wind + FIST_FLIGHT_FRAMES + TUNE.ROBOT_HAND_LASER_FRAMES) begin(s, b, t, BossMove.idle);
}

/** After deployment the hands move between firing positions independently of the body's attack clock. */
function patrol(s: TanksState, c: TanksConst, b: BossState, t: TankState, e: TankState | undefined): void {
	const hit = new Set<number>();
	const firing = TUNE.ROBOT_HAND_LASER_FRAMES;
	const deploying = b.fists[0]!.free! < FIST_FLIGHT_FRAMES;
	if (deploying) stepFists(s, c, b, t, true);
	for (const f of b.fists) {
		f.free = f.free! + 1;
		if (deploying) continue;
		const drawFor = `hand:${b.tank}:${f.side}`;
		if (f.beamAt && s.tick >= f.beamAt + firing) {
			f.beamAt = 0;
			const delay = frameDraw(c.seed, s.tick, drawFor, 'cooldown', (r) => r.int(2 * FPS, 4 * FPS));
			f.readyAt = s.tick + delay - HAND_WARNING;
			const target = e ?? t;
			const to = dirOf(target.x - f.x, target.y - f.y);
			const offset = frameDraw(c.seed, s.tick, drawFor, 'patrol', (r) => r.int(32, 85));
			f.dir = wrapDir(to + f.side * offset);
		}
		if (!f.beamAt && e && s.tick >= (f.readyAt ?? 0) && s.tick >= b.nextHandWarning) {
			f.dir = dirOf(e.x - f.x, e.y - f.y);
			f.beamAt = s.tick + HAND_WARNING;
			b.nextHandWarning = s.tick + HAND_STAGGER;
		}
		if (f.beamAt) {
			fan(s, c, b, f.x, f.y, f.dir, hit, s.tick < f.beamAt);
			continue;
		}
		const v = TUNE.ROBOT_FIST_SPEED / 2;
		const x = f.x + DIR_X[f.dir]! * v;
		const y = f.y + DIR_Y[f.dir]! * v;
		const tile = s.tile[cellAt(c, x, y)];
		if (tile === undefined || tile === Tile.steel || tile === Tile.stall || crossesWall(s, c, f.x, f.y, x, y)) {
			f.dir = dirOf(t.x - f.x, t.y - f.y);
		} else {
			f.x = x;
			f.y = y;
		}
	}
	if (s.tick % 6 === 0 && b.handRays.some((ray) => !ray.preview)) ev(s, 'beam', t.x, t.y);
}

/** An attack beam is clipped by terrain. Intersecting rays hit each enemy once per frame. */
function robotLaser(
	s: TanksState,
	c: TanksConst,
	b: BossState,
	x: number,
	y: number,
	dir: number,
	range: number,
	damage: number,
	hit: Set<number>,
	preview: boolean
): void {
	const ux = DIR_X[dir]!;
	const uy = DIR_Y[dir]!;
	let px = x;
	let py = y;
	let len = 0;
	for (let d = 0.2; d <= range; d += 0.2) {
		const nx = x + ux * d;
		const ny = y + uy * d;
		const cell = cellAt(c, nx, ny);
		if (cell < 0 || crossesWall(s, c, px, py, nx, ny)) break;
		len = d;
		if (stopsShots(s.tile[cell]!) || s.tile[cell] === Tile.stall) {
			if (!preview) hitTile(s, c, cell, [0.2, 0.2, 0.2], damage, b.tank, true);
			break;
		}
		px = nx;
		py = ny;
	}
	b.handRays.push({ x, y, dir, len, preview });
	if (preview || len === 0) return;
	const team = teamOf(c, b.tank);
	s.tanks.forEach((o, j) => {
		if (!o.alive || o.air > 0 || teamOf(c, j) === team || hit.has(j)) return;
		const r = 0.16 + hitRadius(c, j);
		if (toSegment(o.x, o.y, x, y, x + ux * len, y + uy * len) >= r * r) return;
		hit.add(j);
		hurtTank(s, c, j, damage, b.tank, s.tick % 10 !== 0, [x, y]);
	});
}

/** Arm `side` of a whirling robot, from shoulder to fist, on every tank under it not yet hit this turn, and on the block under its fist. */
function sweepArm(s: TanksState, c: TanksConst, b: BossState, t: TankState, side: number, turn: number): void {
	const [sx, sy] = shoulder(t, side);
	const [fx, fy] = whirlFist(t, side);
	const team = teamOf(c, b.tank);
	s.tanks.forEach((o, j) => {
		if (!o.alive || o.air > 0 || teamOf(c, j) === team || b.hits[turn]! & (1 << j)) return;
		const r = FIST_R + hitRadius(c, j);
		if (toSegment(o.x, o.y, sx, sy, fx, fy) >= r * r) return;
		b.hits[turn]! |= 1 << j;
		hurtTank(s, c, j, TUNE.ROBOT_WHIRL_DAMAGE, b.tank, false, [t.x, t.y]);
	});
	const cell = cellAt(c, fx, fy);
	const tile = cell < 0 ? -1 : s.tile[cell]!;
	if (!(isBlock(tile) || tile === Tile.turret)) return;
	s.tile[cell] = Tile.floor;
	s.hp[cell] = 0;
	const [cx, cy] = cellCenter(c, cell);
	ev(s, 'break', cx, cy, tile);
}

/** The squared distance from (px, py) to the segment (ax, ay)–(bx, by). */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
	const vx = bx - ax;
	const vy = by - ay;
	const len = vx * vx + vy * vy;
	const k = len > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len)) : 0;
	const dx = px - ax - vx * k;
	const dy = py - ay - vy * k;
	return dx * dx + dy * dy;
}
