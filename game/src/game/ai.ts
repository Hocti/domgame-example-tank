// The CPU driver. It runs inside the simulation and reads nothing but the state, so a CPU seat
// plays the same on every machine and needs no input on the wire. Its only memory is the small
// `AiState` on its own tank, which is part of the snapshot.
//
// Every `think` frames it routes (Dijkstra over the grid, where a tree or a brick wall is a
// slow cell rather than a closed one) to either the nearest enemy or a pickup worth the detour;
// every frame it steers for the next cell of that route, opens whatever block is in the way with
// the best tool it owns, and fights any enemy in view — with its special weapon too, when the
// enemy is at a distance that weapon is good for.
//
// An enemy of a stage with a sight (`PlayerSetup.sight`) does none of that until it has seen a
// player: it roams. Its sight is a line out of its hull or a circle round it, longer the higher
// its grade; once it has seen someone the sight grows by `SIGHT_GROW` and it hunts until nobody
// has been in it for `SIGHT_LOSE_FRAMES`. A boss and a versus CPU always know.
import { TANK_HALF, TANK_HIT_R, TUNE } from './constants';
import { CHARGED_SHOTS, ITEMS, Item, SWORD_PARTS, TIRES, WEAPONS, Weapon } from './items';
import { steeringTire } from './movement';
import { takes } from './pickups';
import { collapseTick, ringOf } from './shrink';
import { frameDraw } from './random';
import { teamOf } from './rules';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import { IDLE_INPUT, Tile, type TankInput, type TankState, type TanksConst, type TanksState } from './types';
import { cellAt, clearShot, crossesWater, isBelt, isBlock, isGround, owns, stallOffer, wallBetween } from './world';

type Level = {
	think: number;
	/** Largest aim error, in headings. */
	err: number;
	/** How far away it notices an enemy. */
	range: number;
	/** Share of the time it actually pulls the trigger with a shot lined up. */
	trigger: number;
	dodge: number;
};

// **tuning** — index is the CPU level; 0 is "not a CPU".
const LEVELS: readonly Level[] = [
	{ think: 0, err: 0, range: 0, trigger: 0, dodge: 0 },
	{ think: 16, err: 20, range: 4.5, trigger: 0.3, dodge: 0 },
	{ think: 9, err: 7, range: 7, trigger: 0.8, dodge: 0.5 },
	{ think: 5, err: 3, range: 8.5, trigger: 1, dodge: 0.9 },
];

export const CPU_LEVEL_MAX = LEVELS.length - 1;

/**
 * Ranged weapons in the order a CPU prefers them, with the distance each is good for.
 */
const RANGED: readonly (readonly [number, number, number])[] = [
	[Weapon.burst, 1, 7],
	[Weapon.shotgun, 0, 4],
	[Weapon.beam, 1, 6],
	[Weapon.ricochet, 1, 8],
	[Weapon.cannon, 0, 99],
];
/** Closer than this, a CPU closing in with a blow weapon stops firing its cannon. **tuning** */
const BRAWL_SHELL_RANGE = 4;
/** Within this, a CPU closing in with a blow weapon dashes at the enemy. **tuning** */
const BRAWL_DASH_RANGE = 3;
/** The tools a tank swings by itself up against an enemy: a CPU owning one closes in to use it. */
const MELEE = [Weapon.laserSword, Weapon.hammer, Weapon.drillAxe, Weapon.axe];
/** The nearest and farthest a CPU fires each special weapon from: never a nuke at its own feet. */
const SPECIAL_RANGE: Record<number, readonly [number, number]> = {
	[Weapon.aurora]: [1, 12],
	[Weapon.rail]: [1.5, 14],
	[Weapon.missile]: [2.5, 9],
	[Weapon.rockets]: [2, 8],
	[Weapon.gatling]: [0, 5],
	[Weapon.flame]: [0, 4],
	[Weapon.nuke]: [4.5, 9],
};

/**
 * Whether a CPU uses its bomb slot on an enemy `d` tiles off: a mortar from its nearest landing
 * to its reach, a bomb up close (it drives on, out of the blast). C4 it leaves alone: it would
 * have to plan where the enemy will be.
 */
function bombsAway(t: TankState, d: number): boolean {
	if (t.bomb < 0 || t.mp < WEAPONS[t.bomb]!.cost + 4) return false;
	const def = WEAPONS[t.bomb]!;
	if (def.kind === 'mortar') return d >= TUNE.MORTAR_MIN_RANGE && d <= def.life;
	if (def.kind === 'rocket') return d >= 2 && d <= 8;
	return def.kind === 'bomb' && d < 1.6;
}

/**
 * What the difficulty takes off how well a CPU plays: headings of extra aim error, and the chance
 * of a blunder in each `BLUNDER_FRAMES` stretch. Nothing on Hard, or with no difficulty (versus).
 */
function slack(c: TanksConst): { aim: number; blunder: number } {
	const d = c.config.difficulty;
	if (d === 'easy') return { aim: TUNE.EASY_AIM_SLOP, blunder: TUNE.EASY_BLUNDER };
	if (d === 'normal') return { aim: TUNE.NORMAL_AIM_SLOP, blunder: TUNE.NORMAL_BLUNDER };
	return { aim: 0, blunder: 0 };
}

/**
 * A blunder: for a stretch of `BLUNDER_FRAMES` the CPU loses the plot — wanders off the way this
 * returns, and neither fires nor dodges. −1 while it has its wits about it.
 */
function blunder(s: TanksState, c: TanksConst, i: number): number {
	const chance = slack(c).blunder;
	if (chance <= 0) return -1;
	const stretch = Math.floor(s.tick / Math.max(1, TUNE.BLUNDER_FRAMES));
	return frameDraw(c.seed, stretch, `cpu:${i}`, 'blunder', (r) => (r.chance(chance) ? r.int(0, DIRS - 1) : -1));
}

const CLOSED = 1e9;
/** How far round a turret a CPU treats as under fire. **tuning** */
const TURRET_WATCH = 4;
/** Ground an enemy's flame set burning: it sets a tank that stays on it alight. */
function hostileFire(s: TanksState, c: TanksConst, i: number, cell: number): boolean {
	return s.flames[cell]! > 0 && s.tile[cell] !== Tile.tree && s.flameTeam[cell] !== teamOf(c, i);
}
/** What a step onto burning ground adds to a route. **tuning** */
const FIRE_COST = 6;
/** A CPU leaves a cell this many frames before the shrinking arena takes it. **tuning** */
const FLEE_FRAMES = 420;
/** Whether `cell` is about to collapse. */
function doomed(s: TanksState, c: TanksConst, cell: number): boolean {
	return collapseTick(c, ringOf(c, cell)) - s.tick < FLEE_FRAMES;
}
/** Whether any corner of the hull is over ground about to collapse. */
function overhangsDoom(s: TanksState, c: TanksConst, t: TankState): boolean {
	for (const ox of [-TANK_HALF, TANK_HALF]) {
		for (const oy of [-TANK_HALF, TANK_HALF]) {
			const cell = cellAt(c, t.x + ox, t.y + oy);
			if (cell >= 0 && doomed(s, c, cell)) return true;
		}
	}
	return false;
}
let dist = new Float64Array(0);
let prev = new Int32Array(0);
let done = new Uint8Array(0);

/** A skirt in the bag goes on by itself at the water's edge (`movement.ts`). */
function ownsSkirt(t: TankState): boolean {
	return TIRES.some((k, n) => k.water && (t.tires & (1 << n)) !== 0);
}

function has(t: TankState, weapon: number): boolean {
	if (SWORD_PARTS.includes(weapon) && t.weapons & (1 << Weapon.laserSword)) return true;
	return (t.weapons & (1 << weapon)) !== 0;
}

function cellCost(s: TanksState, c: TanksConst, t: TankState, cell: number): number {
	const tile = s.tile[cell]!;
	const tire = TIRES[t.tire]!;
	if (tile === Tile.floor) return 1;
	if (tile === Tile.stall) return stallOffer(s, c, t, cell) > 0 ? 3 : CLOSED;
	if (tile === Tile.tree) return has(t, Weapon.axe) ? 2 : 6;
	if (tile === Tile.brick) return has(t, Weapon.hammer) ? 2 : has(t, Weapon.drillAxe) ? 4 : 8;
	if (tile === Tile.rock) return has(t, Weapon.drillAxe) ? 4 : CLOSED;
	if (tile === Tile.water) return crossesWater(t) || ownsSkirt(t) ? 1.5 : CLOSED;
	if (tile === Tile.mud) return 1 / tire.mud + 0.5;
	if (tile === Tile.zap) return 3;
	if (tile === Tile.ice || isBelt(tile)) return 1.5;
	if (tile === Tile.rail) return 2;
	if (tile === Tile.teleport || tile === Tile.station) return 5;
	if (tile === Tile.lava) return 6;
	return CLOSED;
}

// A quiet campaign patrol holds its bend until provoked. Keep the search local on long maps.
// Expand the search back to the tank when a chase has taken it outside that sector.
const PATROL_RADIUS = 3; // **tuning** cells from the authored marker

/** Fills `dist` and `prev` with the cheapest routes from the current cell. */
function route(s: TanksState, c: TanksConst, i: number, start: number, patrol?: number): void {
	const n = c.w * c.h;
	if (dist.length !== n) {
		dist = new Float64Array(n);
		prev = new Int32Array(n);
		done = new Uint8Array(n);
	}
	dist.fill(CLOSED);
	prev.fill(-1);
	done.fill(0);
	dist[start] = 0;
	const t = s.tanks[i]!;
	const hx = t.home % c.w;
	const hy = Math.floor(t.home / c.w);
	const occupied = new Set<number>();
	s.tanks.forEach((o, j) => {
		if (j !== i && o.alive) occupied.add(cellAt(c, o.x, o.y));
	});
	// Cells a live turret covers cost extra, so a route skirts round them when it can.
	const exposed = new Uint8Array(n);
	for (const turret of c.turrets) {
		if (s.tile[turret] !== Tile.turret) continue;
		const tx = turret % c.w;
		const ty = Math.floor(turret / c.w);
		for (let y = Math.max(0, ty - TURRET_WATCH); y <= Math.min(c.h - 1, ty + TURRET_WATCH); y++) {
			for (let x = Math.max(0, tx - TURRET_WATCH); x <= Math.min(c.w - 1, tx + TURRET_WATCH); x++)
				exposed[y * c.w + x] = 1;
		}
	}

	for (;;) {
		let at = -1;
		let best = CLOSED;
		for (let k = 0; k < n; k++) {
			if (!done[k] && dist[k]! < best) {
				best = dist[k]!;
				at = k;
			}
		}
		if (at < 0) return;
		done[at] = 1;
		const x = at % c.w;
		const y = Math.floor(at / c.w);
		for (let d = 0; d < 4; d++) {
			const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
			const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
			if (nx < 0 || ny < 0 || nx >= c.w || ny >= c.h) continue;
			const to = ny * c.w + nx;
			if (wallBetween(s, c, at, to)) continue;
			if (patrol !== undefined) {
				if (Math.abs(nx - hx) + Math.abs(ny - hy) > patrol) continue;
				const tile = s.tile[to]!;
				if (
					isBlock(tile) ||
					tile === Tile.teleport ||
					tile === Tile.station ||
					tile === Tile.lava ||
					tile === Tile.zap
				)
					continue;
			}
			const cost = cellCost(s, c, t, to);
			if (cost >= CLOSED) continue;
			const total =
				best +
				cost +
				(occupied.has(to) ? 4 : 0) +
				exposed[to]! * 3 +
				(doomed(s, c, to) ? 30 : 0) +
				(hostileFire(s, c, i, to) ? FIRE_COST : 0);
			if (total < dist[to]!) {
				dist[to] = total;
				prev[to] = at;
			}
		}
	}
}

/** How much seat `i` wants the item in `cell`, before the walk there is subtracted. Nothing, when it may not have it. */
function itemValue(s: TanksState, c: TanksConst, i: number, cell: number): number {
	const t = s.tanks[i]!;
	const tile = s.tile[cell]!;
	const shop = tile === Tile.stall;
	if (shop && c.config.players[i]!.grade) return 0;
	const item = shop ? Math.max(0, stallOffer(s, c, t, cell)) : isGround(tile) ? s.item[cell]! : 0;
	if (item === Item.none || !takes(c, i, item)) return 0;
	const def = ITEMS[item]!;
	if (item === Item.crown) return 30;
	if (def.money) return 1 + Math.min(12, def.money / 3);
	if (def.weapon !== undefined || def.tire !== undefined) return owns(t, item) ? 0 : 9;
	if (item === Item.heart) return t.hp < t.maxHp * 0.6 ? 14 : 0;
	if (item === Item.battery) return t.mp < t.maxMp * 0.4 ? 6 : 0;
	return owns(t, item) ? 0 : 8;
}

/** How far enemy `i` sees, in tiles: by its grade and its kind of sight, grown once it has seen someone. */
export function sightRange(c: TanksConst, i: number, alert: boolean): number {
	const p = c.config.players[i]!;
	const grade = Math.max(1, Math.min(3, p.grade ?? p.cpu)) as 1 | 2 | 3;
	const base = p.sight === 'line' ? TUNE[`SIGHT_LINE_${grade}`] : TUNE[`SIGHT_CIRCLE_${grade}`];
	return alert ? base * TUNE.SIGHT_GROW : base;
}

/** Half the width of a line sight, in tiles. */
export const SIGHT_LINE_HALF = 0.75;

/**
 * Whether enemy `i` sees tank `o`. A circle sees through anything; a line runs straight out of
 * the hull and stops at what stops a shell. Grown, a line sight is a circle: it turns to follow.
 */
export function spots(s: TanksState, c: TanksConst, i: number, o: TankState): boolean {
	const t = s.tanks[i]!;
	const alert = t.ai.alert > 0;
	const range = sightRange(c, i, alert);
	const dx = o.x - t.x;
	const dy = o.y - t.y;
	if (dx * dx + dy * dy > range * range) return false;
	if (alert || c.config.players[i]!.sight === 'circle') return true;
	const along = dx * DIR_X[t.body]! + dy * DIR_Y[t.body]!;
	const across = Math.abs(dx * DIR_Y[t.body]! - dy * DIR_X[t.body]!);
	return along > 0 && across <= SIGHT_LINE_HALF && clearShot(s, c, t.x, t.y, o.x, o.y);
}

/** Refill or run down enemy `i`'s alert: whether it is hunting this frame. */
function watch(s: TanksState, c: TanksConst, i: number): boolean {
	const t = s.tanks[i]!;
	const team = c.config.players[i]!.team;
	const seen = s.tanks.some((o, j) => o.alive && c.config.players[j]!.team !== team && spots(s, c, i, o));
	if (seen) t.ai.alert = TUNE.SIGHT_LOSE_FRAMES;
	else if (t.ai.alert > 0) t.ai.alert--;
	return t.ai.alert > 0;
}

/**
 * Somewhere to roam to: a reachable cell near a spot drawn afresh every `ROAM_FRAMES`, a little of
 * the way toward the nearest enemy — searching, so a patrol drifts the right way without knowing.
 */
function roamGoal(s: TanksState, c: TanksConst, i: number, start: number, patrol?: number): number {
	const t = s.tanks[i]!;
	const team = c.config.players[i]!.team;
	let near = Infinity;
	let lean = [0, 0];
	if (patrol === undefined)
		s.tanks.forEach((o, j) => {
			if (!o.alive || c.config.players[j]!.team === team) return;
			const d = Math.abs(o.x - t.x) + Math.abs(o.y - t.y);
			if (d < near) {
				near = d;
				lean = [Math.round((o.x - t.x) * ROAM_LEAN), Math.round((o.y - t.y) * ROAM_LEAN)];
			}
		});
	const [ox, oy] = frameDraw(c.seed, Math.floor(s.tick / ROAM_FRAMES), `cpu:${i}`, 'roam', (r) => [
		r.int(-ROAM_REACH, ROAM_REACH),
		r.int(-ROAM_REACH, ROAM_REACH),
	]);
	const origin = patrol === undefined ? start : t.home;
	const returning = patrol !== undefined && patrol > PATROL_RADIUS;
	const gx = (origin % c.w) + (returning ? 0 : ox! + lean[0]!);
	const gy = Math.floor(origin / c.w) + (returning ? 0 : oy! + lean[1]!);
	let goal = -1;
	let best = Infinity;
	const guarded = (cell: number): boolean =>
		c.turrets.some(
			(turret) =>
				s.tile[turret] === Tile.turret &&
				Math.max(
					Math.abs((turret % c.w) - (cell % c.w)),
					Math.abs(Math.floor(turret / c.w) - Math.floor(cell / c.w))
				) < TURRET_WATCH
		);
	for (let cell = 0; cell < c.w * c.h; cell++) {
		if (dist[cell]! >= CLOSED || isBlock(s.tile[cell]!)) continue;
		const d = Math.abs((cell % c.w) - gx) + Math.abs(Math.floor(cell / c.w) - gy) + (guarded(cell) ? 99 : 0);
		if (d < best) {
			best = d;
			goal = cell;
		}
	}
	return goal;
}

/** Frames between two roaming goals, and how far one may be from where it stands. **tuning** */
const ROAM_FRAMES = 200;
const ROAM_REACH = 5;
/** The share of the way toward the nearest enemy each roaming goal is moved. **tuning** */
const ROAM_LEAN = 0.35;

function plan(s: TanksState, c: TanksConst, i: number, lv: Level, hunting = true): void {
	const t = s.tanks[i]!;
	const ai = t.ai;
	const start = cellAt(c, t.x, t.y);
	const team = c.config.players[i]!.team;
	const patrol =
		!hunting && c.config.stage !== undefined && !s.shrinking
			? Math.max(
					PATROL_RADIUS,
					Math.abs((start % c.w) - (t.home % c.w)) +
						Math.abs(Math.floor(start / c.w) - Math.floor(t.home / c.w))
				)
			: undefined;
	route(s, c, i, start, patrol);
	if (!hunting) {
		ai.target = -1;
		ai.errand = true;
		const goal = roamGoal(s, c, i, start, patrol);
		let step = goal;
		while (step >= 0 && step !== start && prev[step] !== start) step = prev[step]!;
		ai.step = step === start ? -1 : step;
		ai.dig = -1;
		return;
	}

	let enemyCell = -1;
	let enemyDist = Infinity;
	ai.target = -1;
	s.tanks.forEach((o, j) => {
		if (!o.alive || c.config.players[j]!.team === team) return;
		const cell = cellAt(c, o.x, o.y);
		// An enemy nobody can drive to still counts, so the CPU keeps a target to shoot at.
		const d = dist[cell]! < CLOSED ? dist[cell]! : CLOSED + Math.abs(o.x - t.x) + Math.abs(o.y - t.y);
		if (d < enemyDist) {
			enemyDist = d;
			enemyCell = cell;
			ai.target = j;
		}
	});

	let goal = enemyDist < CLOSED ? enemyCell : -1;
	let bestScore = 0;
	for (let cell = 0; cell < c.w * c.h; cell++) {
		if (dist[cell]! >= CLOSED) continue;
		const score = itemValue(s, c, i, cell) - dist[cell]! * 1.2;
		if (score > bestScore) {
			bestScore = score;
			goal = cell;
		}
	}

	// Standing where the arena is about to collapse: nothing matters but the nearest ground that will last.
	if (doomed(s, c, start)) {
		let nearest = CLOSED;
		for (let cell = 0; cell < c.w * c.h; cell++) {
			if (dist[cell]! >= nearest || doomed(s, c, cell)) continue;
			nearest = dist[cell]!;
			goal = cell;
		}
	}
	ai.errand = goal >= 0 && goal !== enemyCell;
	let step = goal;
	while (step >= 0 && step !== start && prev[step] !== start) step = prev[step]!;
	ai.step = step === start ? -1 : step;
	ai.dig = ai.step >= 0 && isBlock(s.tile[ai.step]!) ? ai.step : -1;
	const err = lv.err + slack(c).aim;
	ai.err = frameDraw(c.seed, s.tick, `cpu:${i}`, 'aim', (r) => r.int(-err, err));
	ai.strafe = frameDraw(c.seed, Math.floor(s.tick / 50), `cpu:${i}`, 'strafe', (r) => (r.chance() ? 1 : -1));
}

/** Push the stick toward (dx, dy); the tyre does the rest. */
function steer(inp: TankInput, dx: number, dy: number): void {
	const len = Math.sqrt(dx * dx + dy * dy);
	inp.mx = len < 0.06 ? 0 : Math.round((dx / len) * 4);
	inp.my = len < 0.06 ? 0 : Math.round((dy / len) * 4);
}

/** Whether the hull already faces the way the stick points — always, on a tyre that needs no turning. */
function facing(t: TankState, inp: TankInput): boolean {
	if (steeringTire(t).steering === 'direct') return true;
	return Math.abs(dirDelta(t.body, dirOf(inp.mx, inp.my))) <= 8;
}

/** Hold `weapon`, when it is owned and there is energy for it. Tools are never held: they swing by themselves. */
function pick(t: TankState, weapon: number): boolean {
	if (!(t.weapons & (1 << weapon)) || t.mp < WEAPONS[weapon]!.cost + 4) return false;
	t.weapon = weapon;
	return true;
}

function affordable(t: TankState): boolean {
	return t.mp >= WEAPONS[t.weapon]!.cost;
}

/**
 * The weapon for an enemy `d` tiles off, held whether or not there is energy for it now: falling
 * back to the cannon while it recharges would spend the energy the better weapon is waiting for.
 */
function armAgainstTank(t: TankState, d: number): void {
	for (const [w, min, max] of RANGED) {
		if (d >= min && d <= max && t.weapons & (1 << w)) {
			t.weapon = w;
			return;
		}
	}
	t.weapon = Weapon.cannon;
}

/** A weapon for the block in the way. An owned tool that breaks it is swung by itself, whatever is held. */
function armAgainstBlock(t: TankState, tile: number): void {
	t.weapon = Weapon.cannon;
}

/** Step sideways out of the path of an incoming shot. */
function dodge(s: TanksState, c: TanksConst, i: number, lv: Level, inp: TankInput): void {
	const t = s.tanks[i]!;
	const team = c.config.players[i]!.team;
	for (const b of s.bullets) {
		if (b.team === team || (b.vx === 0 && b.vy === 0)) continue;
		const rx = t.x - b.x;
		const ry = t.y - b.y;
		if (rx * rx + ry * ry > 9) continue;
		const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
		if ((rx * b.vx + ry * b.vy) / speed <= 0) continue;
		const side = (b.vx * ry - b.vy * rx) / speed;
		if (Math.abs(side) > 0.7) continue;
		const roll = frameDraw(c.seed, Math.floor(s.tick / 20), `cpu:${i}`, `dodge:${b.id}`, (r) => r.next());
		if (roll >= lv.dodge) continue;
		const sign = side === 0 ? t.ai.strafe : Math.sign(side);
		steer(inp, -b.vy * sign, b.vx * sign);
		return;
	}
}

/** Standing on an enemy's fire: drive for the nearest cell beside it that is not burning. */
function leaveFire(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	const here = cellAt(c, t.x, t.y);
	if (here < 0 || !hostileFire(s, c, i, here)) return;
	const x = here % c.w;
	const y = Math.floor(here / c.w);
	let best = -1;
	let near = Infinity;
	for (let dy = -1; dy <= 1; dy++) {
		for (let dx = -1; dx <= 1; dx++) {
			const nx = x + dx;
			const ny = y + dy;
			if (nx < 0 || ny < 0 || nx >= c.w || ny >= c.h) continue;
			const cell = ny * c.w + nx;
			if (!isGround(s.tile[cell]!) || s.tile[cell] === Tile.water || hostileFire(s, c, i, cell)) continue;
			const d = (nx + 0.5 - t.x) ** 2 + (ny + 0.5 - t.y) ** 2;
			if (d < near) {
				near = d;
				best = cell;
			}
		}
	}
	if (best >= 0) steer(inp, (best % c.w) + 0.5 - t.x, Math.floor(best / c.w) + 0.5 - t.y);
}

// **tuning** — headings out of 256. The initial error persists until a shot leaves the gun.
function mediumAim(s: TanksState, c: TanksConst, i: number, t: TankState, inp: TankInput): number {
	const ai = t.ai;
	if (ai.aimTarget !== ai.target) {
		ai.aimTarget = ai.target;
		ai.aimSince = s.tick;
		ai.aimShots = 0;
	}
	const moving = inp.mx !== 0 || inp.my !== 0 || Math.abs(t.vx) + Math.abs(t.vy) > 0.015;
	const shots = ai.aimShots ?? 0;
	const first = frameDraw(
		c.seed,
		ai.aimSince ?? s.tick,
		`cpu:${i}`,
		'first-shot',
		(draw) => draw.int(10, 17) * (draw.chance() ? 1 : -1)
	);
	const minimum = moving ? 7 : 0;
	const correction = Math.max(minimum, Math.abs(first) - shots * 7);
	const wobble = moving ? Math.trunc(ai.err / 2) : 0;
	return Math.sign(first) * correction + wobble;
}

export function cpuInput(s: TanksState, c: TanksConst, i: number): TankInput {
	const t = s.tanks[i]!;
	const ai = t.ai;
	const lv = LEVELS[Math.min(CPU_LEVEL_MAX, c.config.players[i]!.cpu || 2)]!;
	const sighted = c.config.players[i]!.sight !== undefined;
	const wasHunting = ai.alert > 0;
	const hunting = !sighted || watch(s, c, i);
	if (--ai.think <= 0 || cellAt(c, t.x, t.y) === ai.step || hunting !== (wasHunting || !sighted)) {
		ai.think = lv.think;
		plan(s, c, i, lv, hunting);
	}

	const inp: TankInput = { ...IDLE_INPUT };
	// A dash goes on a press, not a hold, so it is tapped every other frame.
	const tap = (s.tick & 1) === 0;
	const stepX = ai.step >= 0 ? (ai.step % c.w) + 0.5 : t.x;
	const stepY = ai.step >= 0 ? Math.floor(ai.step / c.w) + 0.5 : t.y;

	const e = hunting ? s.tanks[ai.target] : undefined;
	let engaged = false;
	let brawling = false;
	if (e?.alive) {
		const dx = e.x - t.x;
		const dy = e.y - t.y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d < lv.range && clearShot(s, c, t.x, t.y, e.x, e.y)) {
			engaged = true;
			armAgainstTank(t, d);
			const melee = d < TUNE.MELEE_REACH + TUNE.MELEE_RADIUS && MELEE.some((w) => has(t, w));
			inp.aim = wrapDir(dirOf(dx, dy) + ai.err);
			const willing =
				frameDraw(c.seed, Math.floor(s.tick / 20), `cpu:${i}`, 'trigger', (r) => r.next()) < lv.trigger;
			// With nothing better than the cannon to shoot, a tank that owns a blow weapon closes in to use it,
			// and keeps the cannon for long range: a shell's cooldown and energy would hold the blow back.
			const brawler = t.weapon === Weapon.cannon && MELEE.some((w) => has(t, w));
			const closing = brawler && d > TANK_HIT_R * 2 + TUNE.MELEE_GAP && d < BRAWL_SHELL_RANGE;
			brawling = brawler && d < BRAWL_SHELL_RANGE;
			inp.fire = willing && affordable(t) && !closing;
			const reach = SPECIAL_RANGE[t.special];
			inp.special = willing && reach !== undefined && d >= reach[0] && d <= reach[1];
			inp.bomb = willing && bombsAway(t, d);
			if (melee || brawler || TIRES[t.tire]!.ram > 0) steer(inp, dx, dy);
			else if (ai.errand || d > 4.5) steer(inp, stepX - t.x, stepY - t.y);
			else if (d < 2.2) steer(inp, -dx, -dy);
			else {
				steer(inp, -dy * ai.strafe, dx * ai.strafe);
				// Strafing into a wall: go the other way from next frame on.
				if (t.vx === 0 && t.vy === 0 && t.stun === 0 && facing(t, inp)) ai.strafe = -ai.strafe;
			}
			const charge = TIRES[t.tire]!.dash === 'charge';
			if (charge && d < TUNE.CHARGE_CELLS * 0.8 && Math.abs(dirDelta(t.body, dirOf(dx, dy))) < 8) inp.dash = tap;
			// An enemy backing off at the same speed is never caught by driving: the dash closes the gap.
			if (closing && !charge && d < BRAWL_DASH_RANGE && facing(t, inp)) inp.dash = tap;
		}
	}

	if (!engaged) {
		steer(inp, stepX - t.x, stepY - t.y);
		if (ai.dig >= 0 && isBlock(s.tile[ai.dig]!)) {
			armAgainstBlock(t, s.tile[ai.dig]!);
			inp.aim = dirOf(stepX - t.x, stepY - t.y);
			inp.fire = affordable(t);
		}
	}

	// An upgraded cannon fires on release: tap if it has already charged while idle.
	if (
		inp.fire &&
		t.prevFire &&
		t.weapon === Weapon.cannon &&
		t.charger &&
		t.charge >= CHARGED_SHOTS[CHARGED_SHOTS.length - 1]!.frames
	)
		inp.fire = false;
	const lost = blunder(s, c, i);
	if (lost >= 0) {
		inp.fire = inp.special = inp.bomb = inp.dash = false;
		inp.aim = -1;
		steer(inp, DIR_X[lost]!, DIR_Y[lost]!);
	} else {
		dodge(s, c, i, lv, inp);
		// Closing in for a blow is worth the burn.
		if (!brawling) leaveFire(s, c, i, inp);
	}
	// Getting off ground that is about to collapse comes before the fight and before a dodge —
	// the whole hull, not only its middle: recoil shoves a tank that hangs over the edge back in.
	// It is also never left for ground that is.
	const here = cellAt(c, t.x, t.y);
	const ahead = cellAt(c, t.x + inp.mx * 0.15, t.y + inp.my * 0.15);
	if (doomed(s, c, here)) {
		if (ai.step >= 0) steer(inp, stepX - t.x, stepY - t.y);
	} else if (overhangsDoom(s, c, t)) {
		steer(inp, (here % c.w) + 0.5 - t.x, Math.floor(here / c.w) + 0.5 - t.y);
	} else if (ahead >= 0 && doomed(s, c, ahead)) {
		inp.mx = 0;
		inp.my = 0;
	}
	if (lv === LEVELS[2]) {
		if (engaged && e && inp.aim >= 0) inp.aim = wrapDir(dirOf(e.x - t.x, e.y - t.y) + mediumAim(s, c, i, t, inp));
		else ai.aimTarget = -1;
	}
	return inp;
}
