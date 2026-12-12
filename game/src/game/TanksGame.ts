// The match simulation: a pure function of (initial state, one input per seat per frame).
//
// Nothing here reads a clock, a device or `Math.random`. Headings come from `tables.ts`, draws
// from `random.ts`, the map from `mapgen.ts` and the seed, and CPU seats are driven from the
// state by `ai.ts`, so replaying the same inputs from the same seed gives the same state on any
// machine. Driving lives in `movement.ts`, weapons in `weapons.ts`, shared rules in `rules.ts`.
import {
	BASE_HP,
	BASE_MP,
	BASE_REGEN,
	BASE_SP,
	BRICK_HP,
	BURN_DAMAGE,
	BURN_FRAMES,
	CART_DAMAGE,
	CART_FARE,
	CART_REACH,
	CART_SPEED,
	DUPLICATE_REFUND,
	END_FRAMES,
	FPS,
	HEART_HEAL,
	HP_UP,
	LAVA_IGNITE_FRAMES,
	MP_UP,
	OVERTIME_DAMAGE,
	OVERTIME_INTERVAL,
	LIFE_HP_CUT,
	READY_FRAMES,
	RESPAWN_SHIELD,
	REGEN_UP,
	ROCK_HP,
	STALL_RESTOCK,
	SUPPLY_SP,
	TREE_HP,
	TURRET_DAMAGE,
	TURRET_HP,
	TURRET_RANGE,
	TURRET_RELOAD,
	TURRET_SHELL_SPEED,
	TURRET_SWING,
	TURRET_TRACK,
	ZAP_DAMAGE,
	ZAP_LIVE,
	ZAP_PERIOD,
	ZAP_WARN,
} from './constants';
import { cpuInput } from './ai';
import { ITEMS, Item, SWORD_PARTS, TIRES, Tire, WEAPONS, WEAPON_COUNT, Weapon } from './items';
import { levelMap } from './levels';
import { generateMap } from './mapgen';
import { ITEM_CHARS, getRecipe, type MapDef } from './maps';
import { driveTank } from './movement';
import { MAX_SP, ev, hurtTank, teamOf } from './rules';
import { DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import {
	BulletKind,
	IDLE_INPUT,
	Phase,
	Tile,
	type MatchConfig,
	type TankInput,
	type TankState,
	type TanksConst,
	type TanksState,
} from './types';
import { fireWeapon, stepBullet } from './weapons';
import { cellAt, cellCenter, clearShot, isGround, owns, stallOffer } from './world';

/** Which corner each seat starts in: two players face each other across the diagonal. */
const SPAWN_ORDER = [0, 3, 1, 2];
const TILE_HP: Record<number, number> = {
	[Tile.tree]: TREE_HP,
	[Tile.brick]: BRICK_HP,
	[Tile.rock]: ROCK_HP,
	[Tile.turret]: TURRET_HP,
};

const TILE_CHARS: Record<string, number> = {
	T: Tile.tree,
	B: Tile.brick,
	R: Tile.rock,
	'~': Tile.water,
	'#': Tile.steel,
	'@': Tile.turret,
	$: Tile.stall,
	I: Tile.ice,
	L: Tile.lava,
	'%': Tile.mud,
	'=': Tile.zap,
	'+': Tile.rail,
	X: Tile.station,
	'^': Tile.beltUp,
	'>': Tile.beltRight,
	v: Tile.beltDown,
	'<': Tile.beltLeft,
	O: Tile.teleport,
};

export function buildConst(config: MatchConfig, given?: MapDef): TanksConst {
	const seed = config.seed ?? 'tanks';
	const map = given ?? (config.level ? levelMap(config.level) : generateMap(getRecipe(config.mapId), seed));
	const n = map.w * map.h;
	const stalls: number[] = [];
	const teleports: number[] = [];
	const stations: number[] = [];
	const turrets: number[] = [];
	const track = new Set<number>();
	map.rows.forEach((row, y) => {
		if (row.length !== map.w) throw new Error(`map "${map.id}" row ${y} is ${row.length} wide, expected ${map.w}`);
		for (let x = 0; x < map.w; x++) {
			const cell = y * map.w + x;
			const ch = row[x];
			if (ch === '$') stalls.push(cell);
			else if (ch === 'O') teleports.push(cell);
			else if (ch === 'X') stations.push(cell);
			else if (ch === '@') turrets.push(cell);
			if (ch === 'X' || ch === '+') track.add(cell);
		}
	});
	if (teleports.length % 2) throw new Error(`map "${map.id}": teleporters come in pairs`);
	const corners: number[] = [];
	map.rows.forEach((row, y) => {
		for (let x = 0; x < map.w; x++)
			if (row[x]! >= '1' && row[x]! <= '4') corners[Number(row[x]) - 1] = y * map.w + x;
	});
	const lines = railLines(map, stations, track);
	return {
		config,
		seed,
		map,
		w: map.w,
		h: map.h,
		stalls,
		lines,
		teleports,
		turrets,
		corners,
		walls: map.walls ? [...map.walls] : new Array<number>(n).fill(0),
		zap: zapPhases(map),
	};
}

/** Each electric strip — a connected run of `=` — gets its own place in the shared cycle. */
function zapPhases(map: MapDef): number[] {
	const zap = new Array<number>(map.w * map.h).fill(-1);
	const at = (cell: number): string => map.rows[Math.floor(cell / map.w)]![cell % map.w]!;
	let strips = 0;
	for (let cell = 0; cell < zap.length; cell++) {
		if (at(cell) !== '=' || zap[cell]! >= 0) continue;
		const phase = (strips++ * 97) % ZAP_PERIOD;
		const queue = [cell];
		zap[cell] = phase;
		while (queue.length) {
			const c = queue.pop()!;
			const x = c % map.w;
			for (const nb of [x > 0 ? c - 1 : -1, x < map.w - 1 ? c + 1 : -1, c - map.w, c + map.w]) {
				if (nb < 0 || nb >= zap.length || zap[nb]! >= 0 || at(nb) !== '=') continue;
				zap[nb] = phase;
				queue.push(nb);
			}
		}
	}
	return zap;
}

/** 0 idle, 1 about to go live (flickering), 2 live. */
export function zapState(c: TanksConst, cell: number, tick: number): number {
	const phase = c.zap[cell]!;
	if (phase < 0) return 0;
	const at = (tick + phase) % ZAP_PERIOD;
	if (at < ZAP_LIVE) return 2;
	return at >= ZAP_PERIOD - ZAP_WARN ? 1 : 0;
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

/** A fresh tank at seat `i`'s corner, hull on one of the eight headings, turret on the centre of the map. */
function newTank(c: TanksConst, i: number, lives: number, home: number): TankState {
	const [x, y] = cellCenter(c, home);
	const dir = dirOf(c.w / 2 - x, c.h / 2 - y);
	const body = wrapDir(Math.round(dir / 32) * 32);
	const weak = c.config.players[i]!.hp;
	const hp = weak ?? maxHpFor(c);
	return {
		alive: true,
		lives,
		respawn: 0,
		shield: 0,
		reserve: false,
		home,
		x,
		y,
		dir,
		body,
		hp,
		maxHp: hp,
		mp: BASE_MP,
		maxMp: BASE_MP,
		regen: BASE_REGEN,
		sp: weak === undefined ? BASE_SP : 0,
		vx: 0,
		vy: 0,
		heat: 0,
		burn: 0,
		riding: false,
		money: 0,
		kills: 0,
		weapons: 1 << Weapon.cannon,
		weapon: Weapon.cannon,
		ammo: new Array<number>(WEAPON_COUNT).fill(0),
		cannonLv: 0,
		charge: 0,
		tires: 1 << Tire.wheels,
		tire: Tire.wheels,
		tireBack: -1,
		cooldown: 0,
		burstLeft: 0,
		burstTimer: 0,
		carrying: false,
		beamLen: 0,
		flaming: false,
		swing: 0,
		swingWith: Weapon.cannon,
		hurt: 0,
		stun: 0,
		dashCd: 0,
		dashT: 0,
		dashHit: 0,
		air: 0,
		jx: 0,
		jy: 0,
		lx: 0,
		ly: 0,
		prevFire: false,
		prevSwap: false,
		prevDash: false,
		prevGear: false,
		cell: -1,
		ai: { think: 0, step: -1, errand: false, target: -1, strafe: 1, err: 0, dig: -1 },
	};
}

export function livesOf(c: TanksConst): number {
	return Math.max(1, c.config.lives ?? 1);
}

function maxHpFor(c: TanksConst): number {
	return BASE_HP - LIFE_HP_CUT * (livesOf(c) - 1);
}

export function buildState(c: TanksConst): TanksState {
	const map = c.map;
	const n = map.w * map.h;
	const tile = new Array<number>(n).fill(Tile.floor);
	const hp = new Array<number>(n).fill(0);
	const item = new Array<number>(n).fill(Item.none);

	for (let y = 0; y < map.h; y++) {
		const row = map.rows[y]!;
		for (let x = 0; x < map.w; x++) {
			const cell = y * map.w + x;
			const ch = row[x]!;
			if (ch in TILE_CHARS) tile[cell] = TILE_CHARS[ch]!;
			else if (ch >= '1' && ch <= '4') continue;
			else if (ch !== '.' && ITEM_CHARS[ch] === undefined)
				throw new Error(`map "${map.id}" has an unknown cell "${ch}"`);
			hp[cell] = TILE_HP[tile[cell]!] ?? 0;
			item[cell] = map.items?.[cell] ?? ITEM_CHARS[ch] ?? Item.none;
		}
	}
	c.stalls.forEach((cell, k) => (item[cell] = map.stalls[k] ?? Item.none));

	let starters = 0;
	const tanks = c.config.players.map((p, i) => {
		if (p.after)
			return {
				...newTank(
					c,
					i,
					0,
					c.corners.find((cell) => cell !== undefined)!
				),
				alive: false,
				reserve: true,
			};
		const home = c.corners[SPAWN_ORDER[starters++]!];
		if (home === undefined) throw new Error(`map "${map.id}" has no spawn for seat ${i}`);
		return newTank(c, i, livesOf(c) - 1, home);
	});

	return {
		tick: 0,
		phase: Phase.ready,
		phaseTimer: READY_FRAMES,
		tile,
		hp,
		item,
		cd: new Array<number>(n).fill(0),
		aim: c.turrets.reduce((aim, cell) => {
			const [x, y] = cellCenter(c, cell);
			aim[cell] = dirOf(map.w / 2 - x, map.h / 2 - y);
			return aim;
		}, new Array<number>(n).fill(0)),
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

	/** `map` replaces the generated one — tests draw their own. */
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

	for (let i = 0; i < s.tanks.length; i++) {
		const t = s.tanks[i]!;
		if (!t.alive && t.respawn > 0 && --t.respawn === 0) respawn(s, c, i);
		else if (t.reserve) deploy(s, c, i);
	}
	const frame = s.tanks.map((t, i) => {
		if (!t.alive) return IDLE_INPUT;
		return c.config.players[i]!.cpu ? cpuInput(s, c, i) : (inputs[i] ?? IDLE_INPUT);
	});
	for (let i = 0; i < s.tanks.length; i++) if (s.tanks[i]!.alive) stepTank(s, c, i, frame[i]!);
	for (const cell of c.stalls) if (s.cd[cell]! > 0) s.cd[cell]!--;
	stepTurrets(s, c);
	stepCarts(s, c);
	// Shrapnel spawned by an impact this frame starts flying next frame.
	const flying = s.bullets;
	s.bullets = [];
	const kept = flying.filter((b) => stepBullet(s, c, b));
	s.bullets = kept.concat(s.bullets);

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

/** Back at its corner with the starting kit; what it earned (kills, money) it keeps. */
function respawn(s: TanksState, c: TanksConst, i: number): void {
	const old = s.tanks[i]!;
	const t = newTank(c, i, old.lives, old.home);
	t.kills = old.kills;
	t.money = old.money;
	t.shield = RESPAWN_SHIELD;
	t.ai.think = 0;
	s.tanks[i] = t;
	ev(s, 'respawn', t.x, t.y, i);
}

/**
 * A reinforcement rolls out once enough of its own side has been destroyed for good — at the
 * corner farthest from every tank on the field, so it neither lands on its target nor on a friend.
 */
function deploy(s: TanksState, c: TanksConst, i: number): void {
	const team = teamOf(c, i);
	let fallen = 0;
	s.tanks.forEach((o, j) => {
		if (teamOf(c, j) === team && !o.alive && !o.reserve && o.respawn === 0) fallen++;
	});
	if (fallen < (c.config.players[i]!.after ?? 0)) return;
	let home = s.tanks[i]!.home;
	let clear = -1;
	for (const corner of c.corners) {
		if (corner === undefined) continue;
		const [x, y] = cellCenter(c, corner);
		let nearest = Infinity;
		for (const o of s.tanks) if (o.alive) nearest = Math.min(nearest, (o.x - x) ** 2 + (o.y - y) ** 2);
		if (nearest > clear) {
			clear = nearest;
			home = corner;
		}
	}
	const t = newTank(c, i, 0, home);
	t.shield = RESPAWN_SHIELD;
	s.tanks[i] = t;
	ev(s, 'respawn', t.x, t.y, i);
}

function checkWinner(s: TanksState, c: TanksConst): void {
	let team = -1;
	for (let i = 0; i < s.tanks.length; i++) {
		const t = s.tanks[i]!;
		if (!t.alive && t.respawn === 0 && !t.reserve) continue;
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
	if (t.stun > 0) t.stun--;
	if (t.dashCd > 0) t.dashCd--;
	if (t.shield > 0) t.shield--;
	t.beamLen = 0;
	t.flaming = false;

	if (inp.swap && !t.prevSwap) cycleWeapon(t);
	t.prevSwap = inp.swap;
	if (inp.weaponPick >= 0 && inp.weaponPick < WEAPON_COUNT && t.weapons & (1 << inp.weaponPick))
		t.weapon = inp.weaponPick;

	if (inp.aim >= 0) t.dir = wrapDir(inp.aim);
	else if (inp.turn) t.dir = wrapDir(t.dir + Math.sign(inp.turn) * TURRET_SWING);

	// A tank on the cart is carried: it can still aim and shoot, but not steer or pick things up.
	if (!t.riding) driveTank(s, c, i, inp);
	fireWeapon(s, c, i, inp.fire);
	t.prevFire = inp.fire;
	if (!t.alive || t.riding || t.air > 0) return;
	touchCell(s, c, i);
	if (t.alive) stepGround(s, c, i);
}

/**
 * What the ground does to a tank standing on it: lava sets it alight once it lingers (the fire
 * outlasts the lava, and water puts it out), and an electric strip hurts while it is live.
 */
function stepGround(s: TanksState, c: TanksConst, i: number): void {
	const t = s.tanks[i]!;
	const cell = cellAt(c, t.x, t.y);
	const tile = s.tile[cell];
	if (tile === Tile.lava) {
		if (t.heat < LAVA_IGNITE_FRAMES) t.heat++;
		else t.burn = BURN_FRAMES;
	} else if (t.heat > 0) t.heat--;
	if (tile === Tile.water) t.burn = 0;
	if (tile === Tile.zap && zapState(c, cell, s.tick) === 2) {
		if (s.tick % 15 === 0) ev(s, 'zap', t.x, t.y);
		hurtTank(s, i, ZAP_DAMAGE, -1, s.tick % 15 !== 0);
	}
	if (t.burn <= 0 || !t.alive) return;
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

//turrets=======================================================================

/** Every turret tracks the nearest tank it can see — whoever's it is — and fires when lined up. */
function stepTurrets(s: TanksState, c: TanksConst): void {
	for (const cell of c.turrets) {
		if (s.tile[cell] !== Tile.turret) continue;
		if (s.cd[cell]! > 0) s.cd[cell]!--;
		const [x, y] = cellCenter(c, cell);
		let target = -1;
		let best = TURRET_RANGE * TURRET_RANGE;
		s.tanks.forEach((t, j) => {
			if (!t.alive || t.air > 0) return;
			const d = (t.x - x) ** 2 + (t.y - y) ** 2;
			if (d < best && clearShot(s, c, x, y, t.x, t.y)) {
				best = d;
				target = j;
			}
		});
		const t = s.tanks[target];
		if (!t) continue;
		const delta = dirDelta(s.aim[cell]!, dirOf(t.x - x, t.y - y));
		s.aim[cell] = wrapDir(s.aim[cell]! + Math.max(-TURRET_TRACK, Math.min(TURRET_TRACK, delta)));
		if (s.cd[cell]! > 0 || Math.abs(delta) > 6) continue;
		const dir = s.aim[cell]!;
		s.bullets.push({
			id: s.nextId++,
			kind: BulletKind.shell,
			owner: -1,
			team: -1,
			x: x + DIR_X[dir]! * 0.6,
			y: y + DIR_Y[dir]! * 0.6,
			vx: DIR_X[dir]! * TURRET_SHELL_SPEED,
			vy: DIR_Y[dir]! * TURRET_SHELL_SPEED,
			life: Math.ceil(TURRET_RANGE / TURRET_SHELL_SPEED),
			weapon: Weapon.cannon,
			damage: TURRET_DAMAGE,
			bounce: 0,
			dir,
			pierce: 0,
		});
		s.cd[cell] = TURRET_RELOAD;
		ev(s, 'turret', x, y, dir);
	}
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
		collect(s, c, t, item);
		ev(s, 'pickup', t.x, t.y, item);
	} else if (!entered) return;
	else if (tile === Tile.stall) buy(s, c, t, cell);
	else if (tile === Tile.station) enterStation(s, c, i, cell);
	else if (tile === Tile.teleport) warp(s, c, t, cell);
}

/** A stall's door only lets in a tank that can pay, so arriving inside is the sale. */
function buy(s: TanksState, c: TanksConst, t: TankState, cell: number): void {
	const item = stallOffer(s, t, cell);
	if (item <= 0) return;
	t.money -= ITEMS[item]!.price;
	collect(s, c, t, item);
	s.cd[cell] = STALL_RESTOCK;
	ev(s, 'buy', t.x, t.y, item);
}

function collect(s: TanksState, c: TanksConst, t: TankState, item: number): void {
	const def = ITEMS[item]!;
	if (owns(t, item)) {
		t.money += DUPLICATE_REFUND;
		return;
	}
	if (def.money) t.money += def.money;
	else if (def.weapon !== undefined) {
		t.weapons |= 1 << def.weapon;
		t.weapon = def.weapon;
		t.ammo[def.weapon] = WEAPONS[def.weapon]!.ammo;
		forgeSword(s, t);
	} else if (item === Item.cannonUp) {
		t.cannonLv++;
		t.charge = 0;
	} else if (def.tire !== undefined) {
		t.tires |= 1 << def.tire;
		// Never swap onto a tyre that would sink where the tank stands.
		const onWater = s.tile[cellAt(c, t.x, t.y)] === Tile.water;
		if (!onWater || TIRES[def.tire]!.water) {
			t.tire = def.tire;
			t.dashT = 0;
		}
	} else if (item === Item.heart) t.hp = Math.min(t.maxHp, t.hp + HEART_HEAL);
	else if (item === Item.battery) t.mp = t.maxMp;
	else if (item === Item.supply) t.sp = Math.min(MAX_SP, t.sp + SUPPLY_SP);
	else if (item === Item.regenUp) t.regen += REGEN_UP;
	else if (item === Item.mpUp) {
		t.maxMp += MP_UP;
		t.mp += MP_UP;
	} else if (item === Item.hpUp) {
		t.maxHp += HP_UP;
		t.hp += HP_UP;
	}
}

/** The axe, the hammer and the drill axe, all owned, become the laser sword. */
function forgeSword(s: TanksState, t: TankState): void {
	if (!SWORD_PARTS.every((w) => t.weapons & (1 << w))) return;
	for (const w of SWORD_PARTS) t.weapons &= ~(1 << w);
	t.weapons |= 1 << Weapon.laserSword;
	t.weapon = Weapon.laserSword;
	ev(s, 'fuse', t.x, t.y, Weapon.laserSword);
}

function warp(s: TanksState, c: TanksConst, t: TankState, cell: number): void {
	const to = c.teleports[c.teleports.indexOf(cell) ^ 1]!;
	[t.x, t.y] = cellCenter(c, to);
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
	t.vx = 0;
	t.vy = 0;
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
			if (!t.alive || t.air > 0 || j === cart.rider || cart.hit & (1 << j)) return;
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
