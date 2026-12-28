// Driving: the stick says which way to go, and the tyre decides how the tank gets going that
// way and what the dash button does.
//
// Tanks are never walls to each other. Driving into one slows both down and eases them apart;
// spiked treads hurt whatever they drive through.
import { TANK_HALF, TUNE } from './constants';
import { ITEMS, Item, TIRES, TIRE_COUNT, Tire, type TireDef } from './items';
import { bulk, ev, hurtTank, isBoss, shootDown, teamOf } from './rules';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import { Tile, type TankInput, type TankState, type TanksConst, type TanksState } from './types';
import { boxHitsWall, cellAt, cellCenter, solidForTank, tankOverlapsCell, wallBetween } from './world';

/** The push of each conveyor tile, as a unit step. */
const BELT: Record<number, readonly [number, number]> = {
	[Tile.beltUp]: [0, -1],
	[Tile.beltRight]: [1, 0],
	[Tile.beltDown]: [0, 1],
	[Tile.beltLeft]: [-1, 0],
};
/** Dashes that take the wheel for their whole length. */
const FIXED_DASHES = new Set(['lunge']);
/** A hull left alone settles onto the nearest of eight headings, so lanes line up. */
const SETTLE = DIRS / 8;
/** A tank-steered hull drives at full speed while it faces within this many headings of the way it is steered… */
const DRIVE_ALIGNED = DIRS / 32;
/** …slower the further off it faces, and from here on it turns on the spot — so a turn at a corner stays in its lane. **tuning** */
const DRIVE_PIVOT = DIRS / 8;
/** A drifting tyre keeps driving through a turn above this share of its top speed; below it, it turns like any tank. */
const DRIFT_FROM = 0.3;
/** Headings between the way a drifting tank goes and the way it faces before it counts as sliding. */
export const DRIFT_ANGLE = 10;

export function driveTank(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	if (inp.gear && !t.prevGear) switchTire(s, c, t, 1);
	if (inp.gearBack && !t.prevGearBack) switchTire(s, c, t, -1);
	t.prevGear = inp.gear;
	t.prevGearBack = inp.gearBack;
	t.gearHold = inp.gearBack ? t.gearHold + 1 : 0;
	if (t.gearHold === TUNE.BACK_HOLD_FRAMES && t.tire !== Tire.wheels) putOn(s, c, t, Tire.wheels);
	if (inp.tirePick >= 0 && inp.tirePick !== t.tire) putOn(s, c, t, inp.tirePick);
	if (t.air > 0) {
		t.prevDash = inp.dash;
		t.kx = t.ky = 0;
		stepJump(s, t);
		return;
	}
	if (inp.dash && !t.prevDash && t.dashCd === 0 && t.stun === 0) startDash(s, c, i, inp);
	t.prevDash = inp.dash;
	if (t.air > 0) return;
	if (t.dashT === 0) autoTire(s, c, t, inp);

	const tire = TIRES[t.tire]!;
	const tile = s.tile[cellAt(c, t.x, t.y)]!;
	const dash = t.dashT > 0 ? tire.dash : '';
	if (t.dashT > 0) t.dashT--;

	if (dash === 'charge') charge(s, c, i, inp);
	else if (!FIXED_DASHES.has(dash)) {
		let speed = tire.speed;
		if (tile === Tile.mud) speed *= tire.mud;
		if (t.haste > 0) speed *= ITEMS[Item.haste]!.amount;
		if (dash === 'nitro') speed *= TUNE.NITRO_BOOST;
		if (dash === 'boost') speed *= TUNE.BOOST_MULT;
		if (crowded(s, c, i) && tire.ram === 0) speed *= TUNE.TANK_PUSH_SLOW;
		let [tx, ty] = t.stun > 0 ? [0, 0] : wanted(t, inp, speed);
		// The hover skirt's thrust cannot be stopped: let go of the stick and it carries on the way it is going.
		if (dash === 'boost' && tx === 0 && ty === 0) {
			const dir = t.vx !== 0 || t.vy !== 0 ? dirOf(t.vx, t.vy) : t.body;
			tx = DIR_X[dir]! * speed;
			ty = DIR_Y[dir]! * speed;
		}
		const quick = dash === 'nitro' || dash === 'boost' ? 3 : 1;
		if (tile === Tile.ice && !tire.water) slip(t, tx, ty, speed);
		else if (tire.grip > 0) drift(t, tx, ty, tire.accel * quick, tire.grip);
		else if (tire.accel > 0) approach(t, tx, ty, tire.accel * quick, speed);
		else {
			t.vx = tx;
			t.vy = ty;
		}
	}

	const x = t.x;
	const y = t.y;
	slide(s, c, i, t.vx, 0);
	slide(s, c, i, 0, t.vy);
	if (t.x === x) t.vx = 0;
	if (t.y === y) t.vy = 0;

	const belt = BELT[tile];
	if (belt && !tire.water) {
		slide(s, c, i, belt[0] * TUNE.BELT_SPEED, 0);
		slide(s, c, i, 0, belt[1] * TUNE.BELT_SPEED);
	}
	recoil(s, c, i);
	jostle(s, c, i);
}

/**
 * The spiked treads' charge: `CHARGE_WINDUP` frames dug in on the spot, the hull still turning
 * toward the stick, then `CHARGE_CELLS` cells straight ahead in `CHARGE_FRAMES` — a shockwave
 * round the tank hurting every enemy it reaches once, and setting off bombs and rockets.
 */
function charge(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	if (t.dashT >= TUNE.CHARGE_FRAMES) {
		t.vx = t.vy = 0;
		wanted(t, inp, 0);
		return;
	}
	const speed = TUNE.CHARGE_CELLS / Math.max(1, TUNE.CHARGE_FRAMES);
	t.vx = DIR_X[t.body]! * speed;
	t.vy = DIR_Y[t.body]! * speed;
	shootDown(s, i, t.x, t.y, TUNE.CHARGE_WAVE);
	const team = teamOf(c, i);
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (j === i || !o.alive || o.air > 0 || teamOf(c, j) === team || t.dashHit & (1 << j)) continue;
		if ((o.x - t.x) ** 2 + (o.y - t.y) ** 2 >= (TUNE.CHARGE_WAVE + bulk(c, j)) ** 2) continue;
		t.dashHit |= 1 << j;
		hurtTank(s, c, j, TUNE.CHARGE_DAMAGE, i);
	}
	if (t.dashT % 4 === 0) ev(s, 'wave', t.x, t.y, i);
}

/** The push of the tank's own shots, dying away; a wall in the way stops it on that axis. */
function recoil(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	if (t.kx === 0 && t.ky === 0) return;
	const x = t.x;
	const y = t.y;
	slide(s, c, i, t.kx, 0);
	slide(s, c, i, 0, t.ky);
	t.kx = t.x === x || Math.abs(t.kx) < 1e-4 ? 0 : t.kx * TUNE.RECOIL_DECAY;
	t.ky = t.y === y || Math.abs(t.ky) < 1e-4 ? 0 : t.ky * TUNE.RECOIL_DECAY;
}

/**
 * The tyre whose steering reads the stick: a skirt put on by itself at the water's edge keeps the
 * steering of the tyre it replaced, so the controls do not change under the player's thumbs.
 */
export function steeringTire(t: TankState): TireDef {
	return TIRES[t.tireBack >= 0 ? t.tireBack : t.tire]!;
}

/**
 * The velocity the stick asks for. A direct tyre goes that way at once. A tank-steered one turns
 * its hull toward it, as fast as the tyre turns, and drives forward only as far as it already
 * faces that way — so a small correction is a curve, and a turn-about is a turn on the spot.
 */
function wanted(t: TankState, inp: TankInput, speed: number): [number, number] {
	let mx = inp.mx / 4;
	let my = inp.my / 4;
	const len = Math.sqrt(mx * mx + my * my);
	const tire = steeringTire(t);
	if (tire.steering === 'direct') {
		if (len < 0.1) return [0, 0];
		if (len > 1) {
			mx /= len;
			my /= len;
		}
		t.body = dirOf(mx, my);
		return [mx * speed, my * speed];
	}
	if (len < 0.1) {
		const settle = dirDelta(t.body, Math.round(t.body / SETTLE) * SETTLE);
		t.body = wrapDir(t.body + Math.max(-1, Math.min(1, settle)));
		return [0, 0];
	}
	const to = dirOf(mx, my);
	t.body = wrapDir(t.body + Math.max(-tire.turn, Math.min(tire.turn, dirDelta(t.body, to))));
	const off = Math.abs(dirDelta(t.body, to));
	// A tyre that drifts keeps its foot down through the turn once it is going: the slide is the turn.
	const sliding = tire.grip > 0 && t.vx * t.vx + t.vy * t.vy > (speed * DRIFT_FROM) ** 2;
	const facing = sliding
		? off <= DIRS / 4
			? 1
			: 0
		: Math.max(0, Math.min(1, (DRIVE_PIVOT - off) / (DRIVE_PIVOT - DRIVE_ALIGNED)));
	const v = speed * Math.min(1, len) * facing;
	return [DIR_X[t.body]! * v, DIR_Y[t.body]! * v];
}

/** No grip: the stick only nudges the momentum, and the tank never drops below a crawl. */
function slip(t: TankState, tx: number, ty: number, speed: number): void {
	const len = Math.sqrt(tx * tx + ty * ty);
	if (len > 0) {
		t.vx += (tx / len) * TUNE.ICE_GRIP;
		t.vy += (ty / len) * TUNE.ICE_GRIP;
	}
	let v = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
	if (v < 0.0001) {
		t.vx = DIR_X[t.body]!;
		t.vy = DIR_Y[t.body]!;
		v = 1;
	}
	const scale = Math.max(TUNE.ICE_MIN_SPEED, Math.min(speed, v)) / v;
	t.vx *= scale;
	t.vy *= scale;
}

/**
 * A tyre with little grip: the momentum swings round toward the way the hull faces by at most
 * `grip` headings a frame, so a hull turned hard slides on sideways — a drift — and holds a little
 * less speed while it does. The speed itself goes up or down toward the target by `accel`.
 */
function drift(t: TankState, tx: number, ty: number, accel: number, grip: number): void {
	const v = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
	const want = Math.sqrt(tx * tx + ty * ty);
	let heading = v > 1e-4 ? dirOf(t.vx, t.vy) : t.body;
	const slip = dirDelta(heading, t.body);
	heading = wrapDir(heading + Math.max(-grip, Math.min(grip, slip)));
	const target = Math.abs(slip) > DRIFT_ANGLE ? want * TUNE.DRIFT_KEEP : want;
	const next = v < target ? Math.min(target, v + accel) : Math.max(target, v - accel * 1.5);
	t.vx = DIR_X[heading]! * next;
	t.vy = DIR_Y[heading]! * next;
}

/** Move the momentum toward the target by at most `accel`, then hold it under `cap`. */
function approach(t: TankState, tx: number, ty: number, accel: number, cap: number): void {
	const dx = tx - t.vx;
	const dy = ty - t.vy;
	const d = Math.sqrt(dx * dx + dy * dy);
	if (d <= accel) {
		t.vx = tx;
		t.vy = ty;
	} else {
		t.vx += (dx / d) * accel;
		t.vy += (dy / d) * accel;
	}
	const v = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
	if (v > cap) {
		t.vx *= cap / v;
		t.vy *= cap / v;
	}
}

/** The direction a dash goes: where the stick points for a direct tyre, else straight ahead. */
function dashDir(t: TankState, inp: TankInput): number {
	if (steeringTire(t).steering === 'direct' && (inp.mx !== 0 || inp.my !== 0)) return dirOf(inp.mx, inp.my);
	return t.body;
}

function startDash(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	const tire = TIRES[t.tire]!;
	const dir = dashDir(t, inp);
	if (tire.dash === 'hop' && !startHop(s, c, i, dir)) {
		ev(s, 'deny', t.x, t.y);
		return;
	}
	t.dashCd = tire.dashCd;
	if (tire.dash === 'lunge') launch(t, dir, TUNE.LUNGE_SPEED, TUNE.LUNGE_FRAMES);
	else if (tire.dash === 'charge') {
		t.vx = t.vy = 0;
		t.dashT = TUNE.CHARGE_WINDUP + TUNE.CHARGE_FRAMES;
		t.dashHit = 0;
	} else if (tire.dash === 'nitro') t.dashT = TUNE.NITRO_FRAMES;
	else if (tire.dash === 'boost') launch(t, dir, tire.speed * TUNE.BOOST_MULT, TUNE.BOOST_FRAMES);
	ev(s, tire.dash === 'hop' ? 'jump' : 'dash', t.x, t.y, i);
}

function launch(t: TankState, dir: number, speed: number, frames: number): void {
	t.vx = DIR_X[dir]! * speed;
	t.vy = DIR_Y[dir]! * speed;
	t.dashT = frames;
}

/** Spring legs: two cells along the nearest of eight directions, over anything, onto clear ground. */
function startHop(s: TanksState, c: TanksConst, i: number, dir: number): boolean {
	const t = s.tanks[i]!;
	const octant = wrapDir(Math.round(dir / SETTLE) * SETTLE);
	const sx = Math.round(DIR_X[octant]!);
	const sy = Math.round(DIR_Y[octant]!);
	const [cx, cy] = cellCenter(c, cellAt(c, t.x, t.y));
	const lx = cx + sx * TUNE.HOP_CELLS;
	const ly = cy + sy * TUNE.HOP_CELLS;
	const cell = cellAt(c, lx, ly);
	if (cell < 0) return false;
	const tile = s.tile[cell]!;
	if (tile === Tile.stall || solidForTank(s, c, cell, t)) return false;
	if (
		s.tanks.some(
			(o, j) => j !== i && o.alive && tankOverlapsCell(o, c, cell) && Math.abs(o.x - lx) + Math.abs(o.y - ly) < 1
		)
	) {
		return false;
	}
	t.air = TUNE.HOP_FRAMES;
	t.jx = t.x;
	t.jy = t.y;
	t.lx = lx;
	t.ly = ly;
	t.vx = 0;
	t.vy = 0;
	return true;
}

function stepJump(s: TanksState, t: TankState): void {
	t.air--;
	const p = 1 - t.air / TUNE.HOP_FRAMES;
	t.x = t.jx + (t.lx - t.jx) * p;
	t.y = t.jy + (t.ly - t.jy) * p;
	if (t.air > 0) return;
	t.x = t.lx;
	t.y = t.ly;
	// Landing counts as arriving: whatever lies there is picked up.
	t.cell = -1;
	ev(s, 'land', t.x, t.y, 1);
}

/** The next tyre the tank owns. Never one that would sink it where it stands. */
function switchTire(s: TanksState, c: TanksConst, t: TankState, step: 1 | -1): void {
	for (let k = 1; k < TIRE_COUNT; k++) {
		if (putOn(s, c, t, (t.tire + step * k + TIRE_COUNT) % TIRE_COUNT)) return;
	}
}

/** A tyre the player chose. Refused when not owned, or when it would sink the tank where it stands. */
function putOn(s: TanksState, c: TanksConst, t: TankState, tire: number): boolean {
	if (!(t.tires & (1 << tire)) || (touchesWater(s, c, t) && !TIRES[tire]!.water)) return false;
	t.tireBack = -1;
	fitTire(s, t, tire);
	return true;
}

function fitTire(s: TanksState, t: TankState, tire: number): void {
	t.tire = tire;
	t.dashT = 0;
	ev(s, 'gear', t.x, t.y, tire);
}

function touchesWater(s: TanksState, c: TanksConst, t: TankState): boolean {
	for (const ox of [-TANK_HALF, TANK_HALF]) {
		for (const oy of [-TANK_HALF, TANK_HALF]) {
			if (s.tile[cellAt(c, t.x + ox, t.y + oy)] === Tile.water) return true;
		}
	}
	return false;
}

/**
 * Driving into water with a hover skirt in the bag puts the skirt on; once the tank is clear of
 * the water again, the tyre it came with goes back on.
 */
function autoTire(s: TanksState, c: TanksConst, t: TankState, inp: TankInput): void {
	if (TIRES[t.tire]!.water) {
		const back = t.tireBack;
		if (back < 0 || !(t.tires & (1 << back)) || touchesWater(s, c, t) || drivingIntoWater(s, c, t, inp)) return;
		t.tireBack = -1;
		fitTire(s, t, back);
		return;
	}
	const skirt = TIRES.findIndex((k, n) => k.water && t.tires & (1 << n));
	if (skirt < 0 || t.stun > 0 || !drivingIntoWater(s, c, t, inp)) return;
	t.tireBack = t.tire;
	fitTire(s, t, skirt);
}

function drivingIntoWater(s: TanksState, c: TanksConst, t: TankState, inp: TankInput): boolean {
	const dir = pushDir(t, inp);
	if (dir < 0) return false;
	const reach = TANK_HALF + 0.2;
	const ahead = cellAt(c, t.x + DIR_X[dir]! * reach, t.y + DIR_Y[dir]! * reach);
	return ahead >= 0 && s.tile[ahead] === Tile.water && !wallBetween(s, c, cellAt(c, t.x, t.y), ahead);
}

/** The heading the stick is driving the tank along, or −1 when it is not driving. */
function pushDir(t: TankState, inp: TankInput): number {
	if (inp.mx === 0 && inp.my === 0) return -1;
	return steeringTire(t).steering === 'tank' ? t.body : dirOf(inp.mx, inp.my);
}

function crowded(s: TanksState, c: TanksConst, i: number): boolean {
	const t = s.tanks[i]!;
	return s.tanks.some(
		(o, j) =>
			j !== i &&
			!isBoss(c, j) &&
			o.alive &&
			o.air === 0 &&
			Math.abs(o.x - t.x) < TANK_HALF * 2 &&
			Math.abs(o.y - t.y) < TANK_HALF * 2
	);
}

/**
 * A tank standing still is shoved out of the way of one driving through it; spikes do their
 * damage. A tank that is driving is never pushed back, or neither could get past. The boss is not
 * jostled: what happens under its hull is its own doing (`boss.ts`).
 */
function jostle(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const tire = TIRES[t.tire]!;
	const still = t.vx === 0 && t.vy === 0;
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (j === i || !o.alive || o.air > 0 || isBoss(c, j)) continue;
		const dx = t.x - o.x;
		const dy = t.y - o.y;
		if (Math.abs(dx) >= TANK_HALF * 2 || Math.abs(dy) >= TANK_HALF * 2) continue;
		if (still && Math.abs(dx) >= Math.abs(dy))
			slide(s, c, i, dx >= 0 ? TUNE.TANK_SEPARATE : -TUNE.TANK_SEPARATE, 0);
		else if (still) slide(s, c, i, 0, dy >= 0 ? TUNE.TANK_SEPARATE : -TUNE.TANK_SEPARATE);
		if (teamOf(c, j) === teamOf(c, i)) continue;
		if (tire.ram > 0) hurtTank(s, c, j, tire.ram, i, s.tick % 12 !== 0);
	}
}

function blocked(s: TanksState, c: TanksConst, i: number, x: number, y: number): boolean {
	const t = s.tanks[i]!;
	const under = cellAt(c, x, y);
	if (under >= 0 && s.tile[under] === Tile.gone) return true;
	for (const ox of [-TANK_HALF, TANK_HALF]) {
		for (const oy of [-TANK_HALF, TANK_HALF]) {
			const cell = cellAt(c, x + ox, y + oy);
			if (cell < 0) return true;
			// A stall the tank is already inside never shuts it in — nor does a cell that collapsed
			// under its edge: it may hang over the hole, never drive its middle into it.
			const tile = s.tile[cell];
			if ((tile === Tile.stall || tile === Tile.gone) && tankOverlapsCell(t, c, cell)) continue;
			if (solidForTank(s, c, cell, t)) return true;
		}
	}
	return boxHitsWall(s, c, x, y, TANK_HALF);
}

/**
 * Move along one axis. When a corner is in the way but the lane straight ahead is open, drift
 * sideways into that lane instead of stopping dead.
 */
export function slide(s: TanksState, c: TanksConst, i: number, dx: number, dy: number): void {
	if (dx === 0 && dy === 0) return;
	const t = s.tanks[i]!;
	if (!blocked(s, c, i, t.x + dx, t.y + dy)) {
		t.x += dx;
		t.y += dy;
		return;
	}
	const cx = Math.floor(t.x);
	const cy = Math.floor(t.y);
	const here = cy * c.w + cx;
	const ahead = cellAt(c, cx + 0.5 + Math.sign(dx), cy + 0.5 + Math.sign(dy));
	if (ahead < 0 || solidForTank(s, c, ahead, t) || wallBetween(s, c, here, ahead)) return;
	const off = dx !== 0 ? cy + 0.5 - t.y : cx + 0.5 - t.x;
	const step = Math.max(-TUNE.LANE_ASSIST, Math.min(TUNE.LANE_ASSIST, off));
	if (step === 0) return;
	if (dx !== 0 && !blocked(s, c, i, t.x, t.y + step)) t.y += step;
	if (dy !== 0 && !blocked(s, c, i, t.x + step, t.y)) t.x += step;
}
