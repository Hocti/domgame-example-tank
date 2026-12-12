// The CPU driver. It runs inside the simulation and reads nothing but the state, so a CPU seat
// plays the same on every machine and needs no input on the wire. Its only memory is the small
// `AiState` on its own tank, which is part of the snapshot.
//
// Every `think` frames it routes (Dijkstra over the grid, where a tree or a brick wall is a
// slow cell rather than a closed one) to either the nearest enemy or a pickup worth the detour;
// every frame it drives to the next cell of that route, shoots open whatever block is in the
// way, and fights any enemy it has a clear shot at.
import { ITEMS, Item, WEAPONS, Weapon } from './items';
import { frameDraw } from './random';
import { DIRS, dirOf, wrapDir } from './tables';
import { Tile, type TankInput, type TankState, type TanksConst, type TanksState } from './types';
import { cellAt, clearShot, hasFloat, isBelt, isBlock, isGround } from './world';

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

const CLOSED = 1e9;
let dist = new Float64Array(0);
let prev = new Int32Array(0);
let done = new Uint8Array(0);

function owns(t: TankState, weapon: number): boolean {
	return (t.weapons & (1 << weapon)) !== 0;
}

function cellCost(s: TanksState, t: TankState, cell: number): number {
	const tile = s.tile[cell]!;
	if (tile === Tile.floor) return 1;
	if (tile === Tile.stall) return 3;
	if (tile === Tile.tree) return owns(t, Weapon.axe) ? 2 : 5;
	if (tile === Tile.brick) return owns(t, Weapon.hammer) ? 2 : 7;
	if (tile === Tile.rock) return owns(t, Weapon.drill) || owns(t, Weapon.claw) ? 4 : CLOSED;
	if (tile === Tile.water) return hasFloat(t) ? 1.5 : CLOSED;
	if (tile === Tile.ice || isBelt(tile)) return 1.5;
	if (tile === Tile.rail) return 2;
	if (tile === Tile.teleport || tile === Tile.station) return 5;
	if (tile === Tile.lava) return 6;
	return CLOSED;
}

/** Fills `dist` / `prev` with the cheapest route from `start` to every cell. */
function route(s: TanksState, c: TanksConst, i: number, start: number): void {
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
	const occupied = new Set<number>();
	s.tanks.forEach((o, j) => {
		if (j !== i && o.alive) occupied.add(cellAt(c, o.x, o.y));
	});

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
			const cost = cellCost(s, t, to);
			if (cost >= CLOSED) continue;
			const total = best + cost + (occupied.has(to) ? 4 : 0);
			if (total < dist[to]!) {
				dist[to] = total;
				prev[to] = at;
			}
		}
	}
}

/** How much a CPU wants the item in `cell`, before the walk there is subtracted. */
function itemValue(s: TanksState, t: TankState, cell: number): number {
	const item = s.item[cell]!;
	if (item === Item.none) return 0;
	const def = ITEMS[item]!;
	const tile = s.tile[cell]!;
	if (tile === Tile.stall) {
		if (s.cd[cell]! > 0 || t.money < def.price) return 0;
	} else if (!isGround(tile)) return 0;
	if (def.weapon !== undefined) return owns(t, def.weapon) ? 0 : 9;
	if (def.wheel !== undefined) return t.wheels & (1 << def.wheel) ? 0 : 9;
	if (item === Item.heart) return t.hp < t.maxHp * 0.6 ? 14 : 0;
	if (item === Item.battery) return t.mp < t.maxMp * 0.4 ? 6 : 0;
	if (item === Item.supply) return t.sp < 50 ? 8 : 0;
	if (item === Item.coin) return 2;
	if (item === Item.gem) return 6;
	return 8;
}

function plan(s: TanksState, c: TanksConst, i: number, lv: Level): void {
	const t = s.tanks[i]!;
	const ai = t.ai;
	const start = cellAt(c, t.x, t.y);
	const team = c.config.players[i]!.team;
	route(s, c, i, start);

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
		const score = itemValue(s, t, cell) - dist[cell]! * 1.2;
		if (score > bestScore) {
			bestScore = score;
			goal = cell;
		}
	}

	let step = goal;
	while (step >= 0 && step !== start && prev[step] !== start) step = prev[step]!;
	ai.step = step === start ? -1 : step;
	ai.dig = ai.step >= 0 && isBlock(s.tile[ai.step]!) ? ai.step : -1;
	ai.err = frameDraw(c.seed, s.tick, `cpu:${i}`, 'aim', (r) => r.int(-lv.err, lv.err));
	ai.strafe = frameDraw(c.seed, Math.floor(s.tick / 50), `cpu:${i}`, 'strafe', (r) => (r.chance() ? 1 : -1));
}

function steer(inp: TankInput, dx: number, dy: number): void {
	const len = Math.sqrt(dx * dx + dy * dy);
	if (len < 0.06) return;
	inp.mx = Math.round((dx / len) * 4);
	inp.my = Math.round((dy / len) * 4);
}

function pick(t: TankState, weapon: number): void {
	if (owns(t, weapon)) t.weapon = weapon;
}

function affordable(t: TankState): boolean {
	return t.carrying || t.mp >= WEAPONS[t.weapon]!.cost;
}

function armAgainstTank(t: TankState, d: number): void {
	if (d < 1.3 && owns(t, Weapon.hammer)) pick(t, Weapon.hammer);
	else if (d < 1.3 && owns(t, Weapon.axe)) pick(t, Weapon.axe);
	else if (d < 6 && owns(t, Weapon.beam) && t.mp > 30) pick(t, Weapon.beam);
	else if (owns(t, Weapon.burst) && t.mp >= WEAPONS[Weapon.burst]!.cost) pick(t, Weapon.burst);
	else if (owns(t, Weapon.triple)) pick(t, Weapon.triple);
	else pick(t, Weapon.cannon);
}

function armAgainstBlock(t: TankState, tile: number): void {
	if (tile === Tile.tree && owns(t, Weapon.axe)) pick(t, Weapon.axe);
	else if (tile === Tile.brick && owns(t, Weapon.hammer)) pick(t, Weapon.hammer);
	else if (tile === Tile.rock) pick(t, owns(t, Weapon.drill) ? Weapon.drill : Weapon.claw);
	else pick(t, Weapon.cannon);
}

/** Step sideways out of the path of an incoming shot. Returns true when it took the wheel. */
function dodge(s: TanksState, c: TanksConst, i: number, lv: Level, inp: TankInput): boolean {
	const t = s.tanks[i]!;
	const team = c.config.players[i]!.team;
	for (const b of s.bullets) {
		if (b.team === team) continue;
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
		return true;
	}
	return false;
}

export function cpuInput(s: TanksState, c: TanksConst, i: number): TankInput {
	const t = s.tanks[i]!;
	const ai = t.ai;
	const lv = LEVELS[Math.min(CPU_LEVEL_MAX, c.config.players[i]!.cpu)]!;
	if (--ai.think <= 0 || cellAt(c, t.x, t.y) === ai.step) {
		ai.think = lv.think;
		plan(s, c, i, lv);
	}

	const inp: TankInput = { mx: 0, my: 0, aim: -1, turn: 0, fire: false, swap: false };
	// The claw acts on a press, not a hold, so the trigger is tapped every other frame.
	const tap = (s.tick & 1) === 0;
	const stepX = ai.step >= 0 ? (ai.step % c.w) + 0.5 : t.x;
	const stepY = ai.step >= 0 ? Math.floor(ai.step / c.w) + 0.5 : t.y;

	const e = s.tanks[ai.target];
	let engaged = false;
	if (e?.alive) {
		const dx = e.x - t.x;
		const dy = e.y - t.y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d < lv.range && clearShot(s, c, t.x, t.y, e.x, e.y)) {
			engaged = true;
			if (!t.carrying) armAgainstTank(t, d);
			const melee = WEAPONS[t.weapon]!.kind === 'melee';
			inp.aim = wrapDir(dirOf(dx, dy) + ai.err);
			const willing =
				frameDraw(c.seed, Math.floor(s.tick / 20), `cpu:${i}`, 'trigger', (r) => r.next()) < lv.trigger;
			// A CPU never pays for a shot out of its special supply.
			inp.fire = willing && affordable(t) && (t.carrying || WEAPONS[t.weapon]!.kind === 'claw' ? tap : true);
			if (melee || d > 4.5) steer(inp, melee ? dx : stepX - t.x, melee ? dy : stepY - t.y);
			else if (d < 2.2) steer(inp, -dx, -dy);
			else steer(inp, -dy * ai.strafe, dx * ai.strafe);
		}
	}

	if (!engaged) {
		steer(inp, stepX - t.x, stepY - t.y);
		if (t.carrying) {
			// Nothing to throw it at: toss the rock back the way it came, out of the route.
			inp.aim = wrapDir(t.body + DIRS / 2);
			inp.fire = tap;
		} else if (ai.dig >= 0 && isBlock(s.tile[ai.dig]!)) {
			armAgainstBlock(t, s.tile[ai.dig]!);
			inp.aim = dirOf(stepX - t.x, stepY - t.y);
			inp.fire = affordable(t) && (WEAPONS[t.weapon]!.kind === 'claw' ? tap : true);
		}
	}

	dodge(s, c, i, lv, inp);
	return inp;
}
