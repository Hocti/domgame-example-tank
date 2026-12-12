// The match simulation: a pure function of (initial state, one input per seat per frame).
//
// Nothing here reads a clock, a device or `Math.random`. Headings come from `tables.ts`, draws
// from `random.ts`, and CPU seats are driven from the state by `ai.ts`, so replaying the same
// inputs from the same seed gives the same state on any machine.
import { Rng } from 'utils/rng';
import {
	BASE_HP,
	BASE_MP,
	BASE_REGEN,
	BASE_SP,
	BELT_SPEED,
	BOMB_FUSE_FRAMES,
	BOMB_RADIUS,
	BURN_DAMAGE,
	BURN_FRAMES,
	CART_DAMAGE,
	CART_FARE,
	CART_REACH,
	CART_SPEED,
	BEAM_RANGE,
	BRICK_HP,
	CARRY_SLOWDOWN,
	COIN_VALUE,
	DUPLICATE_REFUND,
	END_FRAMES,
	FPS,
	GEM_VALUE,
	HEART_HEAL,
	HP_UP,
	ICE_GRIP,
	ICE_MIN_SPEED,
	KILL_REWARD,
	LANE_ASSIST,
	LAVA_IGNITE_FRAMES,
	MELEE_RADIUS,
	MELEE_REACH,
	MP_UP,
	OVERTIME_DAMAGE,
	OVERTIME_INTERVAL,
	READY_FRAMES,
	REGEN_UP,
	ROCK_DAMAGE,
	ROCK_HP,
	ROCK_R,
	ROCK_RANGE_FRAMES,
	ROCK_SPEED,
	SHELL_R,
	SPEED_FLOAT,
	SPEED_TRACK,
	SPEED_TURBO,
	SUPPLY_SP,
	TANK_HALF,
	TANK_HIT_R,
	TREE_HP,
	TURN_RATE,
} from './constants';
import { cpuInput } from './ai';
import { ITEMS, Item, WEAPONS, WEAPON_COUNT, Weapon, Wheel, type WeaponDef } from './items';
import { ITEM_CHARS, getMap, type MapDef } from './maps';
import { DIR_X, DIR_Y, dirOf, wrapDir } from './tables';
import {
	BulletKind,
	IDLE_INPUT,
	Phase,
	Tile,
	type Bullet,
	type EvKind,
	type MatchConfig,
	type TankInput,
	type TankState,
	type TanksConst,
	type TanksState,
} from './types';
import { cellAt, isBlock, isGround, solidForTank, stopsShots, tankOverlapsCell } from './world';

/** Which corner each seat starts in: two players face each other across the diagonal. */
const SPAWN_ORDER = [0, 3, 1, 2];
const SPEEDS = [SPEED_TRACK, SPEED_FLOAT, SPEED_TURBO];
const TILE_HP = [0, TREE_HP, BRICK_HP, ROCK_HP];

const BRICK_GEAR = [Item.triple, Item.axe, Item.hammer, Item.drill, Item.claw, Item.turbo, Item.bomb];
const ROCK_GEAR = [Item.burst, Item.beam, Item.heavy, Item.turbo];

const TILE_CHARS: Record<string, number> = {
	T: Tile.tree,
	B: Tile.brick,
	R: Tile.rock,
	'~': Tile.water,
	'#': Tile.steel,
	S: Tile.shop,
	$: Tile.stall,
	I: Tile.ice,
	L: Tile.lava,
	'+': Tile.rail,
	X: Tile.station,
	'^': Tile.beltUp,
	'>': Tile.beltRight,
	v: Tile.beltDown,
	'<': Tile.beltLeft,
	O: Tile.teleport,
};

/** The push of each conveyor tile, as a unit step. */
const BELT: Record<number, readonly [number, number]> = {
	[Tile.beltUp]: [0, -1],
	[Tile.beltRight]: [1, 0],
	[Tile.beltDown]: [0, 1],
	[Tile.beltLeft]: [-1, 0],
};

/** What a block hides. Never nothing: no cell of a map starts empty. */
function rollLoot(tile: number, rng: Rng, hasWater: boolean): number {
	const r = rng.next();
	if (tile === Tile.tree) return r < 0.07 ? Item.heart : r < 0.12 ? Item.battery : Item.coin;
	if (tile === Tile.brick) {
		if (r < 0.06) return Item.heart;
		if (r < 0.1) return Item.battery;
		if (r < 0.14) return Item.supply;
		if (r < 0.18) return Item.regenUp;
		if (r < 0.22) return Item.mpUp;
		if (r < 0.32) return rng.pick(hasWater ? [...BRICK_GEAR, Item.float] : BRICK_GEAR);
		return Item.coin;
	}
	if (r < 0.4) return Item.gem;
	if (r < 0.65) return rng.pick(ROCK_GEAR);
	if (r < 0.8) return rng.pick([Item.regenUp, Item.mpUp]);
	return Item.supply;
}

/** What lies on open ground the map left bare — water, ice and lava included. */
function rollGround(rng: Rng): number {
	const r = rng.next();
	return r < 0.04 ? Item.gem : r < 0.08 ? Item.heart : r < 0.12 ? Item.battery : r < 0.14 ? Item.supply : Item.coin;
}

export function buildConst(config: MatchConfig, map: MapDef = getMap(config.mapId)): TanksConst {
	const stalls: number[] = [];
	const teleports: number[] = [];
	const stations: number[] = [];
	const track = new Set<number>();
	map.rows.forEach((row, y) => {
		for (let x = 0; x < map.w; x++) {
			const cell = y * map.w + x;
			if (row[x] === '$') stalls.push(cell);
			else if (row[x] === 'O') teleports.push(cell);
			else if (row[x] === 'X') stations.push(cell);
			if (row[x] === 'X' || row[x] === '+') track.add(cell);
		}
	});
	if (teleports.length % 2) throw new Error(`map "${map.id}": teleporters come in pairs`);
	const lines = railLines(map, stations, track);
	return { config, seed: config.seed ?? 'tanks', map, w: map.w, h: map.h, stalls, lines, teleports };
}

/** Follow each run of track from one station to the next. A line is a single path, never a fork. */
function railLines(map: MapDef, stations: readonly number[], track: ReadonlySet<number>): number[][] {
	const lines: number[][] = [];
	const used = new Set<number>();
	for (const start of stations) {
		if (used.has(start)) continue;
		const line = [start];
		used.add(start);
		for (;;) {
			const at = line[line.length - 1]!;
			const x = at % map.w;
			const y = Math.floor(at / map.w);
			const next = [
				[x + 1, y],
				[x - 1, y],
				[x, y + 1],
				[x, y - 1],
			]
				.filter(([nx, ny]) => nx! >= 0 && ny! >= 0 && nx! < map.w && ny! < map.h)
				.map(([nx, ny]) => ny! * map.w + nx!)
				.find((cell) => track.has(cell) && !used.has(cell));
			if (next === undefined) break;
			line.push(next);
			used.add(next);
			if (stations.includes(next)) break;
		}
		if (line.length < 2 || !stations.includes(line[line.length - 1]!)) {
			throw new Error(`map "${map.id}": a rail line must run from one station to another`);
		}
		lines.push(line);
	}
	return lines;
}

/** Where a cart `at` cells along `line` is, in tile units. */
export function cartPos(c: TanksConst, line: readonly number[], at: number): [number, number] {
	const i = Math.floor(at);
	const a = line[i]!;
	const b = line[Math.min(line.length - 1, i + 1)]!;
	const f = at - i;
	const x = ((a % c.w) + 0.5) * (1 - f) + ((b % c.w) + 0.5) * f;
	const y = (Math.floor(a / c.w) + 0.5) * (1 - f) + (Math.floor(b / c.w) + 0.5) * f;
	return [x, y];
}

function newTank(x: number, y: number, dir: number): TankState {
	return {
		alive: true,
		x,
		y,
		dir,
		body: dir,
		hp: BASE_HP,
		maxHp: BASE_HP,
		mp: BASE_MP,
		maxMp: BASE_MP,
		regen: BASE_REGEN,
		sp: BASE_SP,
		vx: 0,
		vy: 0,
		heat: 0,
		burn: 0,
		riding: false,
		money: 0,
		kills: 0,
		weapons: 1 << Weapon.cannon,
		weapon: Weapon.cannon,
		wheels: 1 << Wheel.track,
		wheel: Wheel.track,
		cooldown: 0,
		burstLeft: 0,
		burstTimer: 0,
		carrying: false,
		beamLen: 0,
		drilling: false,
		swing: 0,
		hurt: 0,
		prevFire: false,
		prevSwap: false,
		cell: -1,
		ai: { think: 0, step: -1, target: -1, strafe: 1, err: 0, dig: -1 },
	};
}

export function buildState(c: TanksConst): TanksState {
	const map: MapDef = c.map;
	const rng = new Rng(`${c.seed}|map`);
	const hasWater = map.rows.some((row) => row.includes('~'));
	const n = map.w * map.h;
	const tile = new Array<number>(n).fill(Tile.floor);
	const hp = new Array<number>(n).fill(0);
	const item = new Array<number>(n).fill(Item.none);
	const spawns: number[] = [];
	let stall = 0;

	for (let y = 0; y < map.h; y++) {
		const row = map.rows[y]!;
		if (row.length !== map.w) throw new Error(`map "${map.id}" row ${y} is ${row.length} wide, expected ${map.w}`);
		for (let x = 0; x < map.w; x++) {
			const cell = y * map.w + x;
			const ch = row[x]!;
			const spawn = ch >= '1' && ch <= '4';
			if (ch in TILE_CHARS) tile[cell] = TILE_CHARS[ch]!;
			else if (ch === '?') {
				const r = rng.next();
				if (r < 0.42) tile[cell] = Tile.tree;
				else if (r < 0.72) tile[cell] = Tile.brick;
			} else if (spawn) spawns[Number(ch) - 1] = cell;
			else if (ch !== '.') {
				const it = ITEM_CHARS[ch];
				if (it === undefined) throw new Error(`map "${map.id}" has an unknown cell "${ch}"`);
				item[cell] = it;
			}

			if (tile[cell] === Tile.stall) item[cell] = map.stalls[stall++] ?? Item.none;
			else if (isBlock(tile[cell]!)) {
				hp[cell] = TILE_HP[tile[cell]!]!;
				item[cell] = rollLoot(tile[cell]!, rng, hasWater);
			} else if (isGround(tile[cell]!) && item[cell] === Item.none && !spawn) item[cell] = rollGround(rng);
		}
	}

	const tanks = c.config.players.map((_, i) => {
		const cell = spawns[SPAWN_ORDER[i]!];
		if (cell === undefined) throw new Error(`map "${map.id}" has no spawn for seat ${i}`);
		const x = (cell % map.w) + 0.5;
		const y = Math.floor(cell / map.w) + 0.5;
		return newTank(x, y, dirOf(map.w / 2 - x, map.h / 2 - y));
	});

	return {
		tick: 0,
		phase: Phase.ready,
		phaseTimer: READY_FRAMES,
		tile,
		hp,
		item,
		cd: new Array<number>(n).fill(0),
		tanks,
		bullets: [],
		carts: c.lines.map(() => ({ at: 0, dir: 0, rider: -1, hit: 0 })),
		nextId: 1,
		overtime: false,
		winner: -1,
		events: [],
	};
}

export class TanksGame {
	readonly fullConst: TanksConst;
	fullState: TanksState;

	constructor(config: MatchConfig, map?: MapDef) {
		this.fullConst = buildConst(config, map);
		this.fullState = buildState(this.fullConst);
	}

	restore(state: TanksState): void {
		this.fullState = structuredClone(state);
	}

	processFrame(inputs: readonly TankInput[]): void {
		stepFrame(this.fullState, this.fullConst, inputs);
	}
}

function ev(s: TanksState, k: EvKind, x = 0, y = 0, n = 0): void {
	s.events.push({ k, x, y, n });
}

function teamOf(c: TanksConst, i: number): number {
	return c.config.players[i]!.team;
}

function stepFrame(s: TanksState, c: TanksConst, inputs: readonly TankInput[]): void {
	s.events.length = 0;
	if (s.phase === Phase.over) return;

	if (s.phase === Phase.ready) {
		if (s.phaseTimer % FPS === 0) ev(s, 'count', 0, 0, s.phaseTimer / FPS);
		if (--s.phaseTimer <= 0) {
			s.phase = Phase.play;
			ev(s, 'go');
		}
		s.tick++;
		return;
	}

	const frame = s.tanks.map((t, i) => {
		if (!t.alive) return IDLE_INPUT;
		return c.config.players[i]!.cpu ? cpuInput(s, c, i) : (inputs[i] ?? IDLE_INPUT);
	});
	for (let i = 0; i < s.tanks.length; i++) if (s.tanks[i]!.alive) stepTank(s, c, i, frame[i]!);
	for (const cell of c.stalls) if (s.cd[cell]! > 0) s.cd[cell]!--;
	stepCarts(s, c);
	s.bullets = s.bullets.filter((b) => stepBullet(s, c, b));

	if (s.phase === Phase.play) {
		stepOvertime(s, c);
		checkWinner(s, c);
	} else if (--s.phaseTimer <= 0) {
		s.phase = Phase.over;
		ev(s, 'end');
	}
	s.tick++;
}

function stepOvertime(s: TanksState, c: TanksConst): void {
	const limit = c.config.timeLimitSec * FPS;
	const played = s.tick - READY_FRAMES;
	if (limit <= 0 || played < limit) return;
	if (!s.overtime) {
		s.overtime = true;
		ev(s, 'overtime');
	}
	if ((played - limit) % OVERTIME_INTERVAL !== 0) return;
	for (let j = 0; j < s.tanks.length; j++) hurtTank(s, j, OVERTIME_DAMAGE, -1);
}

function checkWinner(s: TanksState, c: TanksConst): void {
	let team = -1;
	for (let i = 0; i < s.tanks.length; i++) {
		if (!s.tanks[i]!.alive) continue;
		const mine = teamOf(c, i);
		if (team >= 0 && team !== mine) return;
		team = mine;
	}
	s.phase = Phase.ended;
	s.phaseTimer = END_FRAMES;
	s.winner = team;
}

function stepTank(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	t.mp = Math.min(t.maxMp, t.mp + t.regen);
	if (t.cooldown > 0) t.cooldown--;
	if (t.hurt > 0) t.hurt--;
	if (t.swing > 0) t.swing--;
	t.beamLen = 0;
	t.drilling = false;

	if (inp.swap && !t.prevSwap) cycleWeapon(t);
	t.prevSwap = inp.swap;

	if (inp.aim >= 0) t.dir = wrapDir(inp.aim);
	else if (inp.turn) t.dir = wrapDir(t.dir + Math.sign(inp.turn) * TURN_RATE);

	// A tank on the cart is carried: it can still aim and shoot, but not steer or pick things up.
	if (!t.riding) moveTank(s, c, i, inp);
	fireWeapon(s, c, i, inp.fire);
	t.prevFire = inp.fire;
	if (t.alive && !t.riding) touchCell(s, c, i);
	if (t.alive) stepHeat(s, c, i);
}

/** Lava sets a tank alight once it has stood there too long; the fire outlasts the lava, and water puts it out. */
function stepHeat(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const tile = s.tile[cellAt(c, t.x, t.y)];
	if (tile === Tile.lava && !t.riding) {
		if (t.heat < LAVA_IGNITE_FRAMES) t.heat++;
		else t.burn = BURN_FRAMES;
	} else if (t.heat > 0) t.heat--;
	if (tile === Tile.water) t.burn = 0;
	if (t.burn <= 0) return;
	t.burn--;
	if (t.burn % 20 === 0) ev(s, 'burn', t.x, t.y);
	hurtTank(s, i, BURN_DAMAGE, -1, true);
}

function cycleWeapon(t: TankState): void {
	for (let k = 1; k <= WEAPON_COUNT; k++) {
		const w = (t.weapon + k) % WEAPON_COUNT;
		if (t.weapons & (1 << w)) {
			t.weapon = w;
			return;
		}
	}
}

//movement======================================================================

function moveTank(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	const tile = s.tile[cellAt(c, t.x, t.y)]!;
	t.wheel = tile === Tile.water ? Wheel.float : t.wheels & (1 << Wheel.turbo) ? Wheel.turbo : Wheel.track;
	const speed = SPEEDS[t.wheel]! * (t.carrying ? CARRY_SLOWDOWN : 1);

	let mx = inp.mx / 4;
	let my = inp.my / 4;
	const len = Math.sqrt(mx * mx + my * my);
	if (len < 0.1) {
		mx = 0;
		my = 0;
	} else {
		if (len > 1) {
			mx /= len;
			my /= len;
		}
		t.body = dirOf(mx, my);
	}

	if (tile === Tile.ice) {
		// No grip: the stick only nudges the momentum, and the tank never drops below a crawl.
		t.vx += mx * ICE_GRIP;
		t.vy += my * ICE_GRIP;
		let v = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
		if (v < 0.0001) {
			t.vx = DIR_X[t.body]!;
			t.vy = DIR_Y[t.body]!;
			v = 1;
		}
		const scale = Math.max(ICE_MIN_SPEED, Math.min(speed, v)) / v;
		t.vx *= scale;
		t.vy *= scale;
	} else {
		t.vx = mx * speed;
		t.vy = my * speed;
	}

	const x = t.x;
	const y = t.y;
	slide(s, c, i, t.vx, 0);
	slide(s, c, i, 0, t.vy);
	if (t.x === x) t.vx = 0;
	if (t.y === y) t.vy = 0;

	const belt = BELT[tile];
	if (belt) {
		slide(s, c, i, belt[0] * BELT_SPEED, 0);
		slide(s, c, i, 0, belt[1] * BELT_SPEED);
	}
}

function blocked(s: TanksState, c: TanksConst, i: number, x: number, y: number): boolean {
	const t = s.tanks[i]!;
	for (const ox of [-TANK_HALF, TANK_HALF]) {
		for (const oy of [-TANK_HALF, TANK_HALF]) {
			const cell = cellAt(c, x + ox, y + oy);
			if (cell < 0 || solidForTank(s.tile[cell]!, t)) return true;
		}
	}
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (j === i || !o.alive) continue;
		const after = Math.max(Math.abs(x - o.x), Math.abs(y - o.y));
		if (after >= TANK_HALF * 2) continue;
		// Two tanks already touching may always move apart, or they would be stuck for good.
		if (after < Math.max(Math.abs(t.x - o.x), Math.abs(t.y - o.y))) return true;
	}
	return false;
}

/**
 * Move along one axis. When a wall corner is in the way but the lane straight ahead is open,
 * drift sideways into that lane instead of stopping dead.
 */
function slide(s: TanksState, c: TanksConst, i: number, dx: number, dy: number): void {
	if (dx === 0 && dy === 0) return;
	const t = s.tanks[i]!;
	if (!blocked(s, c, i, t.x + dx, t.y + dy)) {
		t.x += dx;
		t.y += dy;
		return;
	}
	const cx = Math.floor(t.x);
	const cy = Math.floor(t.y);
	const ahead = cellAt(c, cx + 0.5 + Math.sign(dx), cy + 0.5 + Math.sign(dy));
	if (ahead < 0 || solidForTank(s.tile[ahead]!, t)) return;
	const off = dx !== 0 ? cy + 0.5 - t.y : cx + 0.5 - t.x;
	const step = Math.max(-LANE_ASSIST, Math.min(LANE_ASSIST, off));
	if (step === 0) return;
	if (dx !== 0 && !blocked(s, c, i, t.x, t.y + step)) t.y += step;
	if (dy !== 0 && !blocked(s, c, i, t.x + step, t.y)) t.x += step;
}

//weapons=======================================================================

function fireWeapon(s: TanksState, c: TanksConst, i: number, fire: boolean): void {
	const t = s.tanks[i]!;
	if (t.carrying) {
		if (fire && !t.prevFire && t.cooldown === 0) throwRock(s, c, i);
	} else if (fire && t.burstLeft === 0) trigger(s, c, i);
	if (t.burstLeft > 0) stepBurst(s, c, i);
}

/** Pay for a shot from energy, and from special supply once energy runs short. */
function spend(t: TankState, cost: number): boolean {
	if (t.mp >= cost) {
		t.mp -= cost;
		return true;
	}
	const short = cost - t.mp;
	if (t.sp < short) return false;
	t.sp -= short;
	t.mp = 0;
	return true;
}

function trigger(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[t.weapon]!;
	const held = def.kind === 'beam' || def.kind === 'drill';
	if (!held && t.cooldown > 0) return;
	if (def.kind === 'claw' && t.prevFire) return;
	if (!spend(t, def.cost)) return;

	if (def.kind === 'shell') {
		if (def.burst > 1) {
			t.burstLeft = def.burst;
			t.burstTimer = 0;
		} else {
			volley(s, c, i, def);
			t.cooldown = def.cooldown;
		}
	} else if (def.kind === 'beam') fireBeam(s, c, i, def);
	else if (def.kind === 'drill') {
		t.drilling = true;
		strike(s, c, i, def);
	} else if (def.kind === 'bomb') {
		s.bullets.push({
			id: s.nextId++,
			kind: BulletKind.bomb,
			owner: i,
			team: teamOf(c, i),
			x: Math.floor(t.x) + 0.5,
			y: Math.floor(t.y) + 0.5,
			vx: 0,
			vy: 0,
			life: BOMB_FUSE_FRAMES,
			weapon: t.weapon,
		});
		t.cooldown = def.cooldown;
		ev(s, 'throw', t.x, t.y);
	} else if (def.kind === 'claw' && grabRock(s, c, i)) t.cooldown = 12;
	else {
		strike(s, c, i, def);
		t.swing = 10;
		t.cooldown = def.cooldown;
		ev(s, 'swing', t.x, t.y, t.weapon);
	}
}

/** A bomb takes out every block around it and hurts every enemy in reach — and whoever dropped it. */
function explode(s: TanksState, c: TanksConst, b: Bullet): void {
	const def = WEAPONS[b.weapon]!;
	for (let dy = -1; dy <= 1; dy++) {
		for (let dx = -1; dx <= 1; dx++) {
			const cell = cellAt(c, b.x + dx, b.y + dy);
			if (cell >= 0 && isBlock(s.tile[cell]!)) hitTile(s, c, cell, def.tileDmg);
		}
	}
	for (let j = 0; j < s.tanks.length; j++) {
		const t = s.tanks[j]!;
		if (j !== b.owner && teamOf(c, j) === b.team) continue;
		const dx = t.x - b.x;
		const dy = t.y - b.y;
		if (dx * dx + dy * dy < BOMB_RADIUS * BOMB_RADIUS) hurtTank(s, j, def.damage, b.owner);
	}
	ev(s, 'blast', b.x, b.y);
}

function stepBurst(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const def = WEAPONS[Weapon.burst]!;
	if (--t.burstTimer > 0) return;
	volley(s, c, i, def);
	t.burstTimer = def.burstGap;
	if (--t.burstLeft === 0) t.cooldown = def.cooldown;
}

function volley(s: TanksState, c: TanksConst, i: number, def: WeaponDef): void {
	const t = s.tanks[i]!;
	const weapon = WEAPONS.indexOf(def);
	for (let k = 0; k < def.shots; k++) {
		const dir = wrapDir(t.dir + Math.round((k - (def.shots - 1) / 2) * def.spread));
		s.bullets.push({
			id: s.nextId++,
			kind: BulletKind.shell,
			owner: i,
			team: teamOf(c, i),
			x: t.x + DIR_X[dir]! * 0.3,
			y: t.y + DIR_Y[dir]! * 0.3,
			vx: DIR_X[dir]! * def.speed,
			vy: DIR_Y[dir]! * def.speed,
			life: 90,
			weapon,
		});
	}
	ev(s, 'shot', t.x, t.y, weapon);
}

function enemyNear(s: TanksState, c: TanksConst, team: number, x: number, y: number, r: number): number {
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || teamOf(c, j) === team) continue;
		const dx = o.x - x;
		const dy = o.y - y;
		if (dx * dx + dy * dy < r * r) return j;
	}
	return -1;
}

function fireBeam(s: TanksState, c: TanksConst, i: number, def: WeaponDef): void {
	const t = s.tanks[i]!;
	const ux = DIR_X[t.dir]!;
	const uy = DIR_Y[t.dir]!;
	t.beamLen = BEAM_RANGE;
	for (let k = 2; k * 0.2 <= BEAM_RANGE; k++) {
		const d = k * 0.2;
		const x = t.x + ux * d;
		const y = t.y + uy * d;
		const cell = cellAt(c, x, y);
		const hit = cell < 0 || stopsShots(s.tile[cell]!) ? -2 : enemyNear(s, c, teamOf(c, i), x, y, TANK_HIT_R);
		if (hit === -1) continue;
		if (hit >= 0) hurtTank(s, hit, def.damage, i);
		else if (cell >= 0 && isBlock(s.tile[cell]!)) hitTile(s, c, cell, def.tileDmg);
		t.beamLen = d;
		break;
	}
	if (s.tick % 6 === 0) ev(s, 'beam', t.x, t.y);
}

/** A melee hit: the block in front of the turret, and every enemy within reach of that point. */
function strike(s: TanksState, c: TanksConst, i: number, def: WeaponDef): void {
	const t = s.tanks[i]!;
	const px = t.x + DIR_X[t.dir]! * MELEE_REACH;
	const py = t.y + DIR_Y[t.dir]! * MELEE_REACH;
	const cell = cellAt(c, px, py);
	if (cell >= 0 && isBlock(s.tile[cell]!)) hitTile(s, c, cell, def.tileDmg);
	for (let j = 0; j < s.tanks.length; j++) {
		const o = s.tanks[j]!;
		if (!o.alive || teamOf(c, j) === teamOf(c, i)) continue;
		const dx = o.x - px;
		const dy = o.y - py;
		if (dx * dx + dy * dy < MELEE_RADIUS * MELEE_RADIUS) hurtTank(s, j, def.damage, i);
	}
}

function grabRock(s: TanksState, c: TanksConst, i: number): boolean {
	const t = s.tanks[i]!;
	const cell = cellAt(c, t.x + DIR_X[t.dir]! * MELEE_REACH, t.y + DIR_Y[t.dir]! * MELEE_REACH);
	if (cell < 0 || s.tile[cell] !== Tile.rock) return false;
	s.tile[cell] = Tile.floor;
	s.hp[cell] = 0;
	t.carrying = true;
	ev(s, 'grab', t.x, t.y);
	return true;
}

function throwRock(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	s.bullets.push({
		id: s.nextId++,
		kind: BulletKind.rock,
		owner: i,
		team: teamOf(c, i),
		x: t.x + DIR_X[t.dir]! * 0.45,
		y: t.y + DIR_Y[t.dir]! * 0.45,
		vx: DIR_X[t.dir]! * ROCK_SPEED,
		vy: DIR_Y[t.dir]! * ROCK_SPEED,
		life: ROCK_RANGE_FRAMES,
		weapon: Weapon.claw,
	});
	t.carrying = false;
	t.cooldown = 20;
	ev(s, 'throw', t.x, t.y);
}

function hitTile(s: TanksState, c: TanksConst, cell: number, tileDmg: readonly [number, number, number]): void {
	const tile = s.tile[cell]!;
	const x = (cell % c.w) + 0.5;
	const y = Math.floor(cell / c.w) + 0.5;
	const dmg = tileDmg[tile - 1] ?? 0;
	if (dmg <= 0) {
		ev(s, 'clink', x, y);
		return;
	}
	s.hp[cell]! -= dmg;
	if (s.hp[cell]! > 0) {
		ev(s, 'chip', x, y, tile);
		return;
	}
	s.tile[cell] = Tile.floor;
	s.hp[cell] = 0;
	ev(s, 'break', x, y, tile);
}

/** `quiet` damage (burning) neither flashes the tank nor raises a hit event. */
function hurtTank(s: TanksState, j: number, dmg: number, by: number, quiet = false): void {
	const t = s.tanks[j]!;
	if (!t.alive) return;
	t.hp -= dmg;
	if (t.hp < 0) {
		t.sp += t.hp;
		t.hp = 0;
	}
	if (!quiet) {
		t.hurt = 8;
		ev(s, 'hit', t.x, t.y, j);
	}
	if (t.hp > 0 || t.sp > 0) return;
	t.sp = 0;
	t.alive = false;
	t.carrying = false;
	t.riding = false;
	t.burstLeft = 0;
	t.burn = 0;
	ev(s, 'boom', t.x, t.y, j);
	const killer = s.tanks[by];
	if (killer && by !== j) {
		killer.kills++;
		killer.money += KILL_REWARD + Math.floor(t.money / 2);
	}
}

//bullets=======================================================================

/** Returns false when the bullet is spent. */
function stepBullet(s: TanksState, c: TanksConst, b: Bullet): boolean {
	if (b.kind === BulletKind.bomb) {
		if (--b.life > 0) return true;
		explode(s, c, b);
		return false;
	}
	const from = cellAt(c, b.x, b.y);
	b.x += b.vx;
	b.y += b.vy;
	b.life--;
	const rock = b.kind === BulletKind.rock;
	const cell = cellAt(c, b.x, b.y);

	if (cell < 0 || stopsShots(s.tile[cell]!)) {
		if (rock) landRock(s, c, from, b);
		else if (cell >= 0 && isBlock(s.tile[cell]!)) hitTile(s, c, cell, WEAPONS[b.weapon]!.tileDmg);
		else ev(s, 'clink', b.x - b.vx, b.y - b.vy);
		return false;
	}
	const hit = enemyNear(s, c, b.team, b.x, b.y, TANK_HIT_R + (rock ? ROCK_R : SHELL_R));
	if (hit >= 0) {
		hurtTank(s, hit, rock ? ROCK_DAMAGE : WEAPONS[b.weapon]!.damage, b.owner);
		if (rock) ev(s, 'land', b.x, b.y, 0);
		return false;
	}
	if (b.life > 0) return true;
	if (rock) landRock(s, c, cell, b);
	return false;
}

/** A thrown rock comes to rest as a rock again, unless something is already in that cell. */
function landRock(s: TanksState, c: TanksConst, cell: number, b: Bullet): void {
	const free =
		cell >= 0 && s.tile[cell] === Tile.floor && !s.tanks.some((t) => t.alive && tankOverlapsCell(t, c, cell));
	if (free) {
		s.tile[cell] = Tile.rock;
		s.hp[cell] = ROCK_HP;
	}
	ev(s, 'land', b.x - b.vx, b.y - b.vy, free ? 1 : 0);
}

//pickups and the shop==========================================================

function touchCell(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const cell = cellAt(c, t.x, t.y);
	const tile = s.tile[cell]!;
	const item = s.item[cell]!;
	const entered = cell !== t.cell;
	t.cell = cell;
	if (item !== Item.none && isGround(tile)) {
		s.item[cell] = Item.none;
		collect(t, item);
		ev(s, 'pickup', t.x, t.y, item);
	} else if (!entered) return;
	else if (tile === Tile.stall && item !== Item.none && s.cd[cell] === 0) buy(s, t, cell, item);
	else if (tile === Tile.station) enterStation(s, c, i, cell);
	else if (tile === Tile.teleport) warp(s, c, t, cell);
}

function warp(s: TanksState, c: TanksConst, t: TankState, cell: number): void {
	const to = c.teleports[c.teleports.indexOf(cell) ^ 1]!;
	t.x = (to % c.w) + 0.5;
	t.y = Math.floor(to / c.w) + 0.5;
	// Arriving is not entering: the far pad must not send the tank straight back.
	t.cell = to;
	t.vx = 0;
	t.vy = 0;
	ev(s, 'warp', t.x, t.y);
}

//the transport cart============================================================

/** Driving onto a station boards the cart if it is parked there, and calls it over if it is not. */
function enterStation(s: TanksState, c: TanksConst, i: number, cell: number): void {
	c.lines.forEach((line, k) => {
		const end = line[0] === cell ? 0 : line[line.length - 1] === cell ? line.length - 1 : -1;
		const cart = s.carts[k]!;
		if (end < 0 || cart.dir !== 0) return;
		if (cart.at === end) board(s, k, i);
		else {
			cart.dir = end === 0 ? -1 : 1;
			cart.hit = 0;
			ev(s, 'ride', s.tanks[i]!.x, s.tanks[i]!.y);
		}
	});
}

function board(s: TanksState, k: number, i: number): void {
	const t = s.tanks[i]!;
	const cart = s.carts[k]!;
	if (t.money < CART_FARE) {
		ev(s, 'deny', t.x, t.y);
		return;
	}
	t.money -= CART_FARE;
	t.riding = true;
	cart.rider = i;
	cart.dir = cart.at === 0 ? 1 : -1;
	cart.hit = 0;
	ev(s, 'ride', t.x, t.y);
}

/** Run each moving cart down its line: carry the rider, and run over whoever is on the track. */
function stepCarts(s: TanksState, c: TanksConst): void {
	c.lines.forEach((line, k) => {
		const cart = s.carts[k]!;
		if (cart.dir === 0) return;
		if (cart.rider >= 0 && !s.tanks[cart.rider]!.alive) cart.rider = -1;
		const last = line.length - 1;
		cart.at = Math.max(0, Math.min(last, cart.at + cart.dir * CART_SPEED));
		const [x, y] = cartPos(c, line, cart.at);
		const rider = s.tanks[cart.rider];
		if (rider) {
			rider.x = x;
			rider.y = y;
		}
		s.tanks.forEach((t, j) => {
			if (!t.alive || j === cart.rider || cart.hit & (1 << j)) return;
			if (Math.abs(t.x - x) >= CART_REACH || Math.abs(t.y - y) >= CART_REACH) return;
			// A tank on a platform is beside the track, not on it.
			if (s.tile[cellAt(c, t.x, t.y)] === Tile.station) return;
			cart.hit |= 1 << j;
			hurtTank(s, j, CART_DAMAGE, cart.rider);
		});

		if (cart.at !== 0 && cart.at !== last) return;
		cart.dir = 0;
		const station = line[cart.at]!;
		if (rider) {
			rider.riding = false;
			rider.cell = station;
			cart.rider = -1;
			return;
		}
		const waiting = s.tanks.findIndex((t) => t.alive && cellAt(c, t.x, t.y) === station);
		if (waiting >= 0) board(s, k, waiting);
	});
}

function owns(t: TankState, item: number): boolean {
	const def = ITEMS[item]!;
	if (def.weapon !== undefined) return (t.weapons & (1 << def.weapon)) !== 0;
	if (def.wheel !== undefined) return (t.wheels & (1 << def.wheel)) !== 0;
	return false;
}

/** A stall sells on the frame a tank drives onto it, so parking there does not drain a wallet. */
function buy(s: TanksState, t: TankState, cell: number, item: number): void {
	const price = ITEMS[item]!.price;
	if (owns(t, item) || t.money < price) {
		ev(s, 'deny', t.x, t.y, item);
		return;
	}
	t.money -= price;
	collect(t, item);
	s.cd[cell] = 120;
	ev(s, 'buy', t.x, t.y, item);
}

function collect(t: TankState, item: number): void {
	const def = ITEMS[item]!;
	if (owns(t, item)) {
		t.money += DUPLICATE_REFUND;
		return;
	}
	if (def.weapon !== undefined) {
		t.weapons |= 1 << def.weapon;
		t.weapon = def.weapon;
	} else if (def.wheel !== undefined) t.wheels |= 1 << def.wheel;
	else if (item === Item.coin) t.money += COIN_VALUE;
	else if (item === Item.gem) t.money += GEM_VALUE;
	else if (item === Item.heart) t.hp = Math.min(t.maxHp, t.hp + HEART_HEAL);
	else if (item === Item.battery) t.mp = t.maxMp;
	else if (item === Item.supply) t.sp = Math.min(BASE_SP * 2, t.sp + SUPPLY_SP);
	else if (item === Item.regenUp) t.regen += REGEN_UP;
	else if (item === Item.mpUp) {
		t.maxMp += MP_UP;
		t.mp += MP_UP;
	} else if (item === Item.hpUp) {
		t.maxHp += HP_UP;
		t.hp += HP_UP;
	}
}
