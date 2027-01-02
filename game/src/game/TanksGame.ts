// The match simulation: a pure function of (initial state, one input per seat per frame).
//
// Nothing here reads a clock, a device or `Math.random`. Headings come from `tables.ts`, draws
// from `random.ts`, the map from `mapgen.ts` and the seed, and CPU seats are driven from the
// state by `ai.ts`, so replaying the same inputs from the same seed gives the same state on any
// machine. Driving lives in `movement.ts`, weapons in `weapons.ts`, shared rules in `rules.ts`.
import { FPS, TUNE } from './constants';
import { cpuInput } from './ai';
import { bossHome, buildBosses, crush, inside, stepBosses } from './boss';
import { stepRobots } from './robot';
import {
	ITEMS,
	Item,
	STARTING_SPECIAL,
	SWORD_PARTS,
	TIRES,
	TIRE_COUNT,
	Tire,
	WEAPONS,
	WEAPON_COUNT,
	Weapon,
	isBomb,
	isHeld,
	isSpecial,
	isTool,
} from './items';
import { levelMap } from './levels';
import { generateMap } from './mapgen';
import { ITEM_CHARS, getRecipe, type MapDef } from './maps';
import { driveTank } from './movement';
import { collect, earn, loadBomb, loadSpecial, pay, permUpgrade, takes, upgrade } from './pickups';
import { ev, hitTile, hurtTank, isBoss, teamOf } from './rules';
import { buildCrown, moneyless, stepScore } from './score';
import { standingCell, stepShrink } from './shrink';
import { DIR_X, DIR_Y, dirDelta, dirOf, toward, turns, wrapDir } from './tables';
import {
	BulletKind,
	Dev,
	IDLE_INPUT,
	Phase,
	Tile,
	type Kit,
	type MatchConfig,
	type TankInput,
	type TankState,
	type TanksConst,
	type TanksState,
} from './types';
import { auroraPouring, autoAim, fireBomb, fireSpecial, fireWeapon, fireFixedTurret, stepBullet, stepNukes } from './weapons';
import { blockHp, cellAt, cellCenter, clearShot, isBlock, isGround, stallOffer } from './world';

/** Which corner each seat starts in: two players face each other across the diagonal. */
const SPAWN_ORDER = [0, 3, 1, 2];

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
	const drawn = given ?? (config.level ? levelMap(config.level) : undefined);
	// A score match has no money: a generated arena is built without shops, and whatever map it is loses its coins.
	const base = drawn ?? generateMap({ ...getRecipe(config.mapId), ...(config.score ? { shops: 0 } : {}) }, seed);
	const map = config.score ? moneyless(base) : base;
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
	if (!map.teleporterCycle && teleports.length % 2) throw new Error(`map "${map.id}": teleporters come in pairs`);
	const route = map.teleporterCycle ?? teleports;
	const teleportTo = new Map(route.map((cell, i) => [
		cell, route[map.teleporterCycle ? (i + 1) % route.length : i ^ 1]!,
	]));
	const corners: number[] = [];
	const foeSpawns: number[] = [];
	map.rows.forEach((row, y) => {
		for (let x = 0; x < map.w; x++) {
			if (row[x]! >= '1' && row[x]! <= '4') corners[Number(row[x]) - 1] = y * map.w + x;
			else if (row[x] === 'E') foeSpawns.push(y * map.w + x);
		}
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
		teleportTo,
		versusSandbag: !config.solo && config.level?.options?.versusSandbag === true,
		turrets,
		corners,
		foeSpawns,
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
		const phase = (strips++ * 97) % TUNE.ZAP_PERIOD;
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
	const at = (tick + phase) % TUNE.ZAP_PERIOD;
	if (at < TUNE.ZAP_LIVE) return 2;
	return at >= TUNE.ZAP_PERIOD - TUNE.ZAP_WARN ? 1 : 0;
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

/**
 * A fresh tank on cell `home`, on the one of the eight headings nearest (`faceX`, `faceY`) — the
 * centre of the map, unless told.
 */
function newTank(c: TanksConst, i: number, lives: number, home: number, faceX = c.w / 2, faceY = c.h / 2): TankState {
	const [x, y] = cellCenter(c, home);
	const body = wrapDir(Math.round(dirOf(faceX - x, faceY - y) / 32) * 32);
	const setup = c.config.players[i]!;
	const hp = setup.hp ?? maxHpFor(c);
	// The rocket pod is too strong in a CPU's hands (owner, 2026-12-13): only players start with it.
	const special = setup.cpu ? -1 : STARTING_SPECIAL;
	const armor = setup.armor ?? TUNE.BASE_ARMOR * strength(c);
	return {
		alive: true,
		lives,
		respawn: 0,
		shield: 0,
		reserve: false,
		home,
		x,
		y,
		dir: body,
		body,
		hp,
		maxHp: hp,
		armor,
		maxArmor: armor,
		armorWait: 0,
		power: setup.power ?? 1,
		boost: 0,
		haste: 0,
		twin: 0,
		triple: 0,
		mp: TUNE.BASE_MP,
		maxMp: TUNE.BASE_MP,
		regen: TUNE.BASE_REGEN,
		vx: 0,
		vy: 0,
		kx: 0,
		ky: 0,
		stop: 0,
		sx: 0,
		sy: 0,
		heat: 0,
		scorch: 0,
		singed: false,
		burn: 0,
		riding: false,
		keepGear: false,
		money: setup.money ?? 0,
		kills: 0,
		score: 0,
		weapons: 1 << Weapon.cannon,
		purchasedMelee: 0,
		seenWeapons: (1 << Weapon.cannon) | (special < 0 ? 0 : 1 << special),
		weapon: Weapon.cannon,
		special,
		rounds: special < 0 ? 0 : WEAPONS[special]!.ammo,
		specialCd: 0,
		salvo: 0,
		salvoT: 0,
		salvoW: -1,
		bomb: -1,
		bombCd: 0,
		charger: 0,
		hpLv: 0,
		mpLv: 0,
		regenLv: 0,
		atkLv: 0,
		armorLv: 0,
		hpPerm: 0,
		mpPerm: 0,
		regenPerm: 0,
		armorPerm: 0,
		charge: 0,
		tires: 1 << Tire.wheels,
		seenTires: 1 << Tire.wheels,
		tire: Tire.wheels,
		tireBack: -1,
		cooldown: 0,
		burstLeft: 0,
		burstTimer: 0,
		rays: [],
		pillar: 0,
		auroraT: 0,
		dev: 0,
		swing: 0,
		swingWith: Weapon.cannon,
		windup: 0,
		windupWith: Weapon.cannon,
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
		prevSpecial: false,
		prevBomb: false,
		prevSwap: false,
		prevDash: false,
		prevGear: false,
		prevSwapBack: false,
		prevGearBack: false,
		swapHold: 0,
		gearHold: 0,
		cell: -1,
		ai: { think: 0, step: -1, errand: false, target: -1, strafe: 1, err: 0, dig: -1, alert: 0 },
	};
}

/** Tanks per seat. A score match does not count them: there, every tank comes back. */
export function livesOf(c: TanksConst): number {
	return c.config.score ? 1 : Math.max(1, c.config.lives ?? 1);
}

/** The share of the usual HP and armour a tank of this match has: a score match's own setting. */
function strength(c: TanksConst): number {
	return c.config.score ? c.config.score.hp / 100 : 1;
}

function maxHpFor(c: TanksConst): number {
	return (TUNE.BASE_HP - TUNE.LIFE_HP_CUT * (livesOf(c) - 1)) * strength(c);
}

/** Move exposed supplies in a drawn versus level into available destructible cover. */
function hideLevelLoot(c: TanksConst, tiles: readonly number[], items: number[]): void {
	const cover = tiles.flatMap((tile, cell) => (isBlock(tile) || (tile === Tile.turret && !c.map.fixedTurrets?.[cell]) ? [cell] : []));
	const destinations = [
		...cover.filter((cell) => items[cell] === Item.none),
		...cover.filter((cell) => ITEMS[items[cell]!]!.money > 0),
	];
	let next = 0;
	for (let cell = 0; cell < items.length; cell++) {
		const item = items[cell]!;
		const tile = tiles[cell]!;
		const repairOnDisplay = item === Item.heart && (isGround(tile) || tile === Tile.stall);
		const exposedWeapon = ITEMS[item]!.weapon !== undefined && isGround(tile);
		if (!repairOnDisplay && !exposedWeapon) continue;
		const target = destinations[next++];
		if (target !== undefined) items[target] = item;
		items[cell] = Item.none;
	}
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
			else if ((ch >= '1' && ch <= '4') || ch === 'E') continue;
			else if (ch !== '.' && ITEM_CHARS[ch] === undefined)
				throw new Error(`map "${map.id}" has an unknown cell "${ch}"`);
			hp[cell] = blockHp(tile[cell]!);
			item[cell] = map.items?.[cell] ?? ITEM_CHARS[ch] ?? Item.none;
		}
	}
	c.stalls.forEach((cell, k) => (item[cell] = map.stalls[k] ?? Item.none));
	if (c.config.stage !== undefined) {
		for (let cell = 0; cell < n; cell++) if (item[cell] === Item.cannonUp) item[cell] = Item.cash;
	}
	if (!c.config.solo && c.config.level) hideLevelLoot(c, tile, item);

	let starters = 0;
	const bosses = c.config.players.filter((p) => p.boss && p.cpu).length;
	const corners = SPAWN_ORDER.map((k) => c.corners[k]!);
	let boss = 0;
	let foes = 0;
	// A stage with enemy starts (`E`) puts its players in its four corners in order, P1 in `1`.
	const order = c.foeSpawns.length && (c.config.solo || !c.config.level) ? [0, 1, 2, 3] : SPAWN_ORDER;
	// Unnamed enemies rotate through markers not assigned to another enemy.
	const named = new Set(c.config.players.flatMap((p) => p.cpu ? [p.spawnCell ?? c.foeSpawns[p.spawn ?? -1]] : []));
	const free = c.foeSpawns.filter((cell) => !named.has(cell));
	const nextFree = (): number => (free.length ? free : c.foeSpawns)[foes++ % (free.length || c.foeSpawns.length)]!;
	const tanks = c.config.players.map((p, i) => {
		if (p.boss && !p.cpu) {
			const corner = c.corners[order[starters++]!];
			if (corner === undefined) throw new Error(`map "${map.id}" has no spawn for seat ${i}`);
			const t = newTank(c, i, 0, inside(c, corner));
			t.special = -1;
			t.rounds = 0;
			return t;
		}
		const reserve = Boolean(p.after || p.delaySec);
		// A boss faces the first corner: the player's.
		if (p.boss) {
			const spawn = p.spawnCell ?? c.foeSpawns[p.spawn ?? boss];
			const home = spawn !== undefined ? inside(c, spawn) : bossHome(c, boss, bosses, corners);
			boss++;
			const [fx, fy] = cellCenter(c, corners[0] ?? home);
			const t = newTank(c, i, 0, home, fx, fy);
			return reserve ? { ...t, alive: false, reserve } : t;
		}
		if (reserve)
			return {
				...newTank(c, i, 0, p.spawnCell ?? c.corners.find((cell) => cell !== undefined)!),
				alive: false,
				reserve,
			};
		const spawn = p.spawnCell ?? (p.cpu && (c.config.solo || !c.config.level) && c.foeSpawns.length
			? c.foeSpawns[p.spawn ?? -1] ?? nextFree() : undefined);
		const home = spawn ?? c.corners[order[starters++]!];
		if (home === undefined) throw new Error(`map "${map.id}" has no spawn for seat ${i}`);
		const t = newTank(c, i, livesOf(c) - 1, home);
		if (p.kit) fitKit(t, p.kit);
		return t;
	});

	const state: TanksState = {
		tick: 0,
		phase: Phase.ready,
		phaseTimer: TUNE.READY_FRAMES,
		tile,
		hp,
		item,
		droppedRounds: {},
		cd: new Array<number>(n).fill(0),
		aim: c.turrets.reduce((aim, cell) => {
			const [x, y] = cellCenter(c, cell);
			aim[cell] = map.fixedTurrets?.[cell]?.dir ?? dirOf(map.w / 2 - x, map.h / 2 - y);
			return aim;
		}, new Array<number>(n).fill(0)),
		walls: map.walls ? [...map.walls] : new Array<number>(n).fill(0),
		flames: new Array<number>(n).fill(0),
		flameTeam: new Array<number>(n).fill(-1),
		bore: new Array<number>(n).fill(0),
		wallBore: new Array<number>(n * 2).fill(0),
		tanks,
		bullets: [],
		nukes: [],
		turretBeams: [],
		carts: c.lines.map(() => ({ at: 0, dir: 0, rider: -1, hit: 0 })),
		bosses: buildBosses(c),
		crown: buildCrown(c),
		nextId: 1,
		shrinking: false,
		winner: -1,
		events: [],
	};
	for (const b of state.bosses) if (tanks[b.tank]!.alive) crush(state, c, b.tank, true);
	return state;
}

/**
 * What a tank starts with in place of the starting kit (`Kit`). The rocket pod carried from the
 * stage before gains `POD_STAGE_BONUS` rounds, stage after stage, with no ceiling (owner,
 * 2026-12-14); any other special weapon keeps what it had, including shop purchases. A kit's
 * weapon may be of any slot: an enemy's level file names one weapon.
 */
function fitKit(t: TankState, kit: Kit): void {
	const known = (w: number): boolean => w >= 0 && w < WEAPON_COUNT;
	if (known(kit.weapon) && isHeld(kit.weapon)) {
		t.weapons |= 1 << kit.weapon;
		t.weapon = kit.weapon;
	}
	for (const w of kit.purchasedMelee ?? []) if (known(w) && isTool(w)) t.purchasedMelee |= 1 << w;
	for (const w of [kit.weapon, ...(kit.melee ?? [])]) if (known(w) && isTool(w)) t.weapons |= 1 << w;
	if (SWORD_PARTS.every((w) => t.weapons & (1 << w))) {
		for (const w of SWORD_PARTS) t.weapons &= ~(1 << w);
		t.weapons |= 1 << Weapon.laserSword;
	}
	for (const w of [kit.weapon, kit.bomb ?? -1]) if (known(w) && isBomb(w)) loadBomb(t, w);
	if (kit.weapon === Weapon.flame) loadSpecial(t, Weapon.flame);
	if (known(kit.special) && isSpecial(kit.special) && kit.rounds > 0) {
		t.special = kit.special;
		t.seenWeapons |= 1 << kit.special;
		t.rounds =
			kit.special === STARTING_SPECIAL
				? kit.rounds + TUNE.POD_STAGE_BONUS
				: kit.rounds;
	}
	if (kit.tire >= 0 && kit.tire < TIRE_COUNT) {
		t.tires |= 1 << kit.tire;
		t.tire = kit.tire;
	}
	if (kit.ups) {
		const { hp, mp, regen, atk, armor, cannon } = kit.ups;
		const perm: readonly (readonly [number, number])[] = [
			[Item.hpUp, hp],
			[Item.mpUp, mp],
			[Item.regenUp, regen],
			[Item.armorUp, armor],
		];
		for (const [item, n] of perm) permUpgrade(t, item, Math.min(n, TUNE.PERM_UP_MAX));
		for (let k = 0; k < Math.min(atk, ITEMS[Item.atkUp]!.max); k++) upgrade(t, Item.atkUp);
		t.charger = Math.min(cannon, ITEMS[Item.cannonUp]!.max);
	}
	t.seenWeapons |= t.weapons;
	t.seenTires |= t.tires;
	if (kit.hp !== undefined) t.hp = Math.max(1, Math.min(t.maxHp, kit.hp));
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
	// Every simulated frame is a frame of its own, the last ones included: two frames sharing a
	// tick would be two different states under one name to a machine comparing them.
	if (s.phase === Phase.over) {
		s.tick++;
		return;
	}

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
		const p = c.config.players[i]!;
		if (!t.alive || p.sandbag || (p.cpu && (p.boss || (c.versusSandbag && p.spawnCell === undefined)))) return IDLE_INPUT;
		return p.cpu || t.autopilot ? cpuInput(s, c, i) : (inputs[i] ?? IDLE_INPUT);
	});
	for (let i = 0; i < s.tanks.length; i++) if (s.tanks[i]!.alive && !isBoss(c, i)) stepTank(s, c, i, frame[i]!);
	stepBosses(s, c, frame);
	stepRobots(s, c);
	for (const b of s.bosses) {
		const boss = s.tanks[b.tank]!;
		if (boss.alive && boss.air === 0) stepGround(s, c, b.tank);
	}
	for (const cell of c.stalls) if (s.cd[cell]! > 0) s.cd[cell]!--;
	stepTurrets(s, c);
	stepFires(s, c);
	stepCarts(s, c);
	// What is fired this frame starts flying next frame; while they fly every bullet stays in
	// `s.bullets`, so a blast or a shot finds a bomb or a rocket whether it has moved yet or not.
	stepNukes(s, c);
	const flying = s.bullets.slice();
	const spent = new Set(flying.filter((b) => !stepBullet(s, c, b)));
	s.bullets = s.bullets.filter((b) => !spent.has(b));

	if (s.phase === Phase.play) {
		if (c.config.score) stepScore(s, c);
		else {
			stepShrink(s, c);
			if (!c.config.practice || !s.tanks[0]!.alive) checkWinner(s, c);
		}
	} else if (--s.phaseTimer <= 0) {
		s.phase = Phase.over;
		ev(s, 'end');
	}
	s.tick++;
}

/**
 * Back with the starting kit; what it earned (kills, points, money) it keeps. At its own corner —
 * in a score match, where it happens over and over, at the corner farthest from every tank. With
 * no ground left to stand on it stays down for good.
 */
function respawn(s: TanksState, c: TanksConst, i: number): void {
	const old = s.tanks[i]!;
	const p = c.config.players[i]!;
	const home =
		c.config.score || (p.respawn && p.spawnCell === undefined && c.foeSpawns.length)
			? quietCorner(s, c, p.respawn)
			: standingCell(s, c, old.home);
	if (home < 0) {
		old.lives = 0;
		return;
	}
	const t = newTank(c, i, old.lives, home);
	if (p.spawnCell !== undefined) t.home = old.home;
	t.kills = old.kills;
	t.score = old.score;
	t.seenWeapons |= old.seenWeapons;
	t.seenTires |= old.seenTires;
	t.money = old.money;
	t.dev = old.dev;
	t.shield = TUNE.RESPAWN_SHIELD;
	t.ai.think = 0;
	if (p.cpu && p.kit) fitKit(t, p.kit);
	if (!c.config.solo && s.tanks.length > 1) {
		t.weapons |= old.weapons;
		if (old.weapon !== Weapon.cannon) t.weapon = old.weapon;
		t.tires |= old.tires;
		if (old.tire !== Tire.wheels && (s.tile[home] !== Tile.water || TIRES[old.tire]!.water)) t.tire = old.tire;
	}
	s.tanks[i] = t;
	if (p.boss) {
		const boss = s.bosses.findIndex((b) => b.tank === i);
		s.bosses[boss] = buildBosses(c)[boss]!;
		crush(s, c, i);
	}
	ev(s, 'respawn', t.x, t.y, i);
}

/**
 * A reinforcement rolls out once enough of its own side has been destroyed for good — at the
 * corner farthest from every tank on the field, so it neither lands on its target nor on a friend.
 */
function deploy(s: TanksState, c: TanksConst, i: number): void {
	const p = c.config.players[i]!;
	if (s.tick < TUNE.READY_FRAMES + (p.delaySec ?? 0) * FPS) return;
	const team = teamOf(c, i);
	let fallen = 0;
	s.tanks.forEach((o, j) => {
		if (teamOf(c, j) === team && !o.alive && !o.reserve && o.respawn === 0) fallen++;
	});
	if (fallen < (p.after ?? 0)) return;
	// Boss markers can still be occupied by a three- or five-cell hull.
	const escort = c.config.stage !== undefined && s.bosses.length > 0 && p.target === false;
	const home = p.spawnCell === undefined && !p.boss
		? quietCorner(s, c, !escort)
		: standingCell(s, c, s.tanks[i]!.home);
	if (home < 0) return;
	const { x: fx, y: fy } = s.tanks[0]!;
	const t = p.boss ? newTank(c, i, 0, home, fx, fy) : newTank(c, i, 0, home);
	if (p.spawnCell !== undefined) t.home = s.tanks[i]!.home;
	t.shield = TUNE.RESPAWN_SHIELD;
	if (p.kit) fitKit(t, p.kit);
	s.tanks[i] = t;
	if (p.boss) crush(s, c, i);
	ev(s, 'respawn', t.x, t.y, i);
}

/**
 * The corner farthest from every tank on the field — or the ground nearest it, once it has
 * collapsed — and from a crown lying on the ground: nobody is put down on top of it. With `foe`,
 * the enemy start (`E`) farthest from them, on a map that has any. −1 with none left.
 */
function quietCorner(s: TanksState, c: TanksConst, foe = false): number {
	const busy = s.tanks.flatMap((o) => (o.alive ? [[o.x, o.y] as const] : []));
	if (s.crown && s.crown.cell >= 0) busy.push(cellCenter(c, s.crown.cell));
	let home = -1;
	let clear = -1;
	for (const given of foe && c.foeSpawns.length ? c.foeSpawns : c.corners) {
		const corner = given === undefined ? -1 : standingCell(s, c, given);
		if (corner < 0) continue;
		const [x, y] = cellCenter(c, corner);
		let nearest = Infinity;
		for (const [bx, by] of busy) nearest = Math.min(nearest, (bx - x) ** 2 + (by - y) ** 2);
		if (nearest > clear) {
			clear = nearest;
			home = corner;
		}
	}
	return home;
}

/**
 * The match is over once one side alone is left. An enemy that keeps coming back never holds its
 * side in, and neither, in a match won on targets, does one that is not a target — unless it is
 * all that is left on the field.
 */
function checkWinner(s: TanksState, c: TanksConst): void {
	let team = -1;
	let extra = -1;
	for (let i = 0; i < s.tanks.length; i++) {
		const t = s.tanks[i]!;
		if (!t.alive && t.respawn === 0 && !t.reserve) continue;
		const p = c.config.players[i]!;
		const mine = teamOf(c, i);
		if (p.respawn || (p.cpu && (p.target === false || (c.config.targets && !p.target)))) {
			extra = mine;
			continue;
		}
		if (team >= 0 && team !== mine) return;
		team = mine;
	}
	if (team < 0) team = extra;
	s.phase = Phase.ended;
	s.phaseTimer = TUNE.END_FRAMES;
	s.winner = team;
	if (c.config.stage !== undefined) collectVictoryCoins(s, c, team);
}

/** Pool every remaining coin and share it in campaign seat order, including seats that fell in battle. */
function collectVictoryCoins(s: TanksState, c: TanksConst, winner: number): void {
	const seats = c.config.players.flatMap((p, i) => (!p.cpu && p.team === winner ? [i] : []));
	if (!seats.length) return;
	let total = 0;
	let next = 0;
	for (let cell = 0; cell < s.item.length; cell++) {
		const item = s.item[cell]!;
		const money = ITEMS[item]!.money;
		if (!money || s.tile[cell] === Tile.stall) continue;
		total += money;
		s.item[cell] = Item.none;
		const [x, y] = cellCenter(c, cell);
		ev(s, 'sweepCoin', x, y, item, seats[next++ % seats.length]!);
	}
	seats.forEach((seat, k) => earn(s, s.tanks[seat]!, Math.floor(total / seats.length) + Number(k < total % seats.length)));
}

function stepTank(s: TanksState, c: TanksConst, i: number, inp: TankInput): void {
	const t = s.tanks[i]!;
	t.keepGear = inp.keep;
	// Hit stop: frozen where it was hit, then knocked away. Its buttons are read again afterwards.
	if (t.stop > 0) {
		if (--t.stop > 0) return;
		t.kx += t.sx;
		t.ky += t.sy;
		t.sx = t.sy = 0;
		return;
	}
	const beforeRecovery = t.mp;
	t.mp = Math.min(t.maxMp, t.mp + t.regen);
	const recovered = t.mp - beforeRecovery;
	if (t.cooldown > 0) t.cooldown--;
	if (t.hurt > 0) t.hurt--;
	if (t.swing > 0) t.swing--;
	if (t.stun > 0) t.stun--;
	if (t.dashCd > 0) t.dashCd--;
	if (t.shield > 0) t.shield--;
	if (t.specialCd > 0) t.specialCd--;
	if (t.bombCd > 0) t.bombCd--;
	if (t.boost > 0) t.boost--;
	if (t.haste > 0) t.haste--;
	if (t.twin > 0) t.twin--;
	if (t.triple > 0) t.triple--;
	if (t.armorWait > 0) t.armorWait--;
	else t.armor = Math.min(t.maxArmor, t.armor + TUNE.ARMOR_REGEN);
	t.rays.length = 0;
	t.pillar = 0;

	if (inp.dev >= 0) t.dev = inp.dev;
	if (c.config.armory || t.dev & Dev.armory) armory(t, inp);
	if (inp.swap && !t.prevSwap) cycleWeapon(t, 1);
	if (inp.swapBack && !t.prevSwapBack) cycleWeapon(t, -1);
	t.prevSwap = inp.swap;
	t.prevSwapBack = inp.swapBack;
	t.swapHold = inp.swapBack ? t.swapHold + 1 : 0;
	if (t.swapHold === TUNE.BACK_HOLD_FRAMES) t.weapon = Weapon.cannon;
	const pick = inp.weaponPick;
	if (pick >= 0 && pick < WEAPON_COUNT && isHeld(pick) && t.weapons & (1 << pick)) t.weapon = pick;

	// A tank on the cart is carried: it can still aim and shoot, but not steer or pick things up.
	if (!t.riding) driveTank(s, c, i, inp);
	// With nothing aiming it, the turret faces the way the hull does — or, with auto-aim, stays on
	// the enemy it picks, firing or not, so it never swings back between two shots (owner, 2026-12-13).
	const wanted = inp.aim >= 0 ? wrapDir(inp.aim) : inp.auto ? autoAim(s, c, i) : t.body;
	// While the super aurora cannon pours out, the turret turns `AURORA_TURN` a frame at most (owner, 2026-12-14).
	t.dir = auroraPouring(t) ? toward(t.dir, wanted, turns(s.tick, TUNE.AURORA_TURN)) : wanted;
	const { cooldown, mp, burstTimer, rounds } = t;
	fireWeapon(s, c, i, inp.fire, recovered);
	t.prevFire = inp.fire;
	fireSpecial(s, c, i, inp.special);
	if (
		t.ai.aimTarget !== undefined &&
		t.ai.aimTarget >= 0 &&
		(t.cooldown > cooldown || t.mp < mp || t.burstTimer > burstTimer || t.rounds < rounds)
	)
		t.ai.aimShots = Math.min(3, (t.ai.aimShots ?? 0) + 1);
	fireBomb(s, c, i, inp.bomb);
	if (!t.alive || t.riding || t.air > 0) return;
	// A sandbag would sit on the coins its own wreck left in its corner.
	if (!c.config.players[i]!.sandbag) touchCell(s, c, i);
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
	// Fire and a live strip cannot reach a tank on the cart: `hurtTank` turns them away too.
	if (t.riding) return;
	if (tile === Tile.lava) {
		if (t.heat < TUNE.LAVA_IGNITE_FRAMES) t.heat++;
		else t.burn = TUNE.BURN_FRAMES;
	} else if (t.heat > 0) t.heat--;
	if (t.burn > 0 && besideWater(s, c, cell)) t.burn = 0;
	if (tile === Tile.zap && zapState(c, cell, s.tick) === 2) {
		if (s.tick % 15 === 0) ev(s, 'zap', t.x, t.y);
		hurtTank(s, c, i, TUNE.ZAP_DAMAGE, -1, s.tick % 15 !== 0);
	}
	if (t.burn <= 0 || !t.alive) return;
	t.burn--;
	if (t.burn % 20 === 0) ev(s, 'burn', t.x, t.y);
	hurtTank(s, c, i, TUNE.BURN_DAMAGE, -1, true);
}

/** Whether `cell` or any of the eight round it is water: a burning tank that gets that close is put out. */
function besideWater(s: TanksState, c: TanksConst, cell: number): boolean {
	const x = cell % c.w;
	const y = Math.floor(cell / c.w);
	for (let dy = -1; dy <= 1; dy++) {
		for (let dx = -1; dx <= 1; dx++) {
			const nx = x + dx;
			const ny = y + dy;
			if (nx >= 0 && ny >= 0 && nx < c.w && ny < c.h && s.tile[ny * c.w + nx] === Tile.water) return true;
		}
	}
	return false;
}

/** The armory hands out whatever is picked: a weapon, a full special weapon, a bomb, a tyre. */
function armory(t: TankState, inp: TankInput): void {
	const w = inp.weaponPick;
	if (w >= 0 && w < WEAPON_COUNT) {
		if (isBomb(w)) loadBomb(t, w);
		else if (!isSpecial(w)) t.weapons |= 1 << w;
		else if (t.special !== w) loadSpecial(t, w);
		else t.rounds = WEAPONS[w]!.ammo;
	}
	if (inp.tirePick >= 0 && inp.tirePick < TIRE_COUNT) t.tires |= 1 << inp.tirePick;
}

function cycleWeapon(t: TankState, step: 1 | -1): void {
	for (let k = 1; k <= WEAPON_COUNT; k++) {
		const w = (t.weapon + step * k + WEAPON_COUNT) % WEAPON_COUNT;
		if (isHeld(w) && t.weapons & (1 << w)) {
			t.weapon = w;
			return;
		}
	}
}

//fires=========================================================================

/**
 * Fires on the ground die down, setting alight every tank that drives into one but those of the
 * team that lit it. A burning tree catches its unburnt neighbours `TREE_SPREAD_FRAMES` in and
 * burns down when its fire is out, leaving what it hid.
 */
function stepFires(s: TanksState, c: TanksConst): void {
	for (let cell = 0; cell < s.flames.length; cell++) {
		if (s.flames[cell]! <= 0) continue;
		const tree = s.tile[cell] === Tile.tree;
		if (!tree && !isGround(s.tile[cell]!)) {
			s.flames[cell] = 0;
			continue;
		}
		s.flames[cell]!--;
		if (!tree) continue;
		if (s.flames[cell] === TUNE.TREE_BURN_FRAMES - TUNE.TREE_SPREAD_FRAMES) {
			const x = cell % c.w;
			for (const next of [x > 0 ? cell - 1 : -1, x < c.w - 1 ? cell + 1 : -1, cell - c.w, cell + c.w]) {
				if (next < 0 || next >= s.tile.length || s.tile[next] !== Tile.tree || s.flames[next]! > 0) continue;
				s.flames[next] = TUNE.TREE_BURN_FRAMES;
				s.flameTeam[next] = -1;
			}
		}
		if (s.flames[cell] === 0) hitTile(s, c, cell, [99, 99, 99], 0, -1);
	}
	// A tank catches fire only once it has been in a flame or on burning ground for
	// `FLAME_IGNITE_FRAMES` (owner, 2026-12-14); out of it, it cools a frame at a time.
	s.tanks.forEach((t, i) => {
		const singed = t.singed;
		t.singed = false;
		if (!t.alive || t.air > 0 || t.riding) {
			t.scorch = 0;
			return;
		}
		const cell = cellAt(c, t.x, t.y);
		const onFire =
			cell >= 0 && s.flames[cell]! > 0 && s.tile[cell] !== Tile.tree && s.flameTeam[cell] !== teamOf(c, i);
		if (!singed && !onFire) {
			if (t.scorch > 0) t.scorch--;
			return;
		}
		if (t.scorch < TUNE.FLAME_IGNITE_FRAMES) t.scorch++;
		if (t.scorch >= TUNE.FLAME_IGNITE_FRAMES) t.burn = Math.max(t.burn, TUNE.BURN_FRAMES / 3);
	});
}

//turrets=======================================================================

/**
 * What a turret fires: the weapon it holds inside, when that is one that flies as a shell — a
 * burst, a shotgun, a homing missile, a nuke… (owner, 2026-12-14) — and its own cannon otherwise.
 */
export function turretWeapon(item: number): number {
	const w = ITEMS[item]?.weapon;
	return w !== undefined && WEAPONS[w]!.kind === 'shell' ? w : Weapon.cannon;
}

/** Every turret tracks the nearest tank it can see — whoever's it is — and fires when lined up. */
function stepTurrets(s: TanksState, c: TanksConst): void {
	s.turretBeams.length = 0;
	for (const cell of c.turrets) {
		if (s.tile[cell] !== Tile.turret) continue;
		if (s.cd[cell]! > 0) s.cd[cell]!--;
		const [x, y] = cellCenter(c, cell);
		const fixed = c.map.fixedTurrets?.[cell];
		if (fixed) {
			const weapon = ITEMS[s.item[cell]!]!.weapon;
			if (weapon !== undefined) fireFixedTurret(s, c, cell, weapon, fixed.intervalSec * FPS);
			continue;
		}

		let target = -1;
		let best = TUNE.TURRET_RANGE * TUNE.TURRET_RANGE;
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
		s.aim[cell] = wrapDir(s.aim[cell]! + Math.max(-TUNE.TURRET_TRACK, Math.min(TUNE.TURRET_TRACK, delta)));
		if (s.cd[cell]! > 0 || Math.abs(delta) > 6) continue;
		const dir = s.aim[cell]!;
		const w = turretWeapon(s.item[cell]!);
		const def = WEAPONS[w]!;
		const shots = w === Weapon.cannon ? 1 : Math.max(1, def.shots);
		for (let k = 0; k < shots; k++) {
			const d = wrapDir(dir + Math.round((k - (shots - 1) / 2) * def.spread));
			const speed = w === Weapon.cannon ? TUNE.TURRET_SHELL_SPEED : def.speed;
			s.bullets.push({
				id: s.nextId++,
				kind: BulletKind.shell,
				owner: -1,
				team: -1,
				x: x + DIR_X[d]! * 0.6,
				y: y + DIR_Y[d]! * 0.6,
				vx: DIR_X[d]! * speed,
				vy: DIR_Y[d]! * speed,
				life: w === Weapon.cannon ? Math.ceil(TUNE.TURRET_RANGE / speed) : def.life,
				weapon: w,
				damage: w === Weapon.cannon ? TUNE.TURRET_DAMAGE : def.damage,
				bounce: def.bounce,
				dir: d,
				pierce: 0,
			});
		}
		s.cd[cell] = Math.max(TUNE.TURRET_RELOAD, def.cooldown);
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
	const rounds = s.droppedRounds[cell];
	if (item !== Item.none && isGround(tile) && (rounds === undefined || entered) && takes(c, i, item, c.map.fixedTurrets?.[cell] !== undefined)) {
		s.item[cell] = Item.none;
		delete s.droppedRounds[cell];
		collect(s, c, t, item, false, rounds);
		ev(s, 'pickup', t.x, t.y, item);
	} else if (!entered) return;
	else if (tile === Tile.stall) buy(s, c, i, cell);
	else if (tile === Tile.station) enterStation(s, c, i, cell);
	else if (tile === Tile.teleport) warp(s, c, t, cell);
}

/** A stall's door only lets in a tank that can pay, so arriving inside is the sale. An enemy of a stage never buys. */
function buy(s: TanksState, c: TanksConst, i: number, cell: number): void {
	const t = s.tanks[i]!;
	if (c.config.players[i]!.grade) return;
	const item = stallOffer(s, c, t, cell);
	if (item <= 0) return;
	pay(s, t, ITEMS[item]!.price);
	collect(s, c, t, item, true);
	if (c.config.solo || s.tanks.length < 2 || ITEMS[item]!.weapon === undefined) s.cd[cell] = TUNE.STALL_RESTOCK;
	ev(s, 'buy', t.x, t.y, item);
}

function warp(s: TanksState, c: TanksConst, t: TankState, cell: number): void {
	const to = c.teleportTo.get(cell);
	if (to === undefined) return;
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
		if (cart.at === end) board(s, c, k, i);
		else {
			cart.dir = end === 0 ? -1 : 1;
			cart.hit = 0;
			ev(s, 'ride', s.tanks[i]!.x, s.tanks[i]!.y);
		}
	});
}

/** The fare is paid on boarding; a score match has no money, and the ride is free. */
function board(s: TanksState, c: TanksConst, k: number, i: number): void {
	const t = s.tanks[i]!;
	const cart = s.carts[k]!;
	const fare = c.config.score ? 0 : TUNE.CART_FARE;
	if (t.money < fare) {
		ev(s, 'deny', t.x, t.y);
		return;
	}
	pay(s, t, fare);
	t.riding = true;
	t.vx = t.vy = t.kx = t.ky = 0;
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
		cart.at = Math.max(0, Math.min(last, cart.at + cart.dir * TUNE.CART_SPEED));
		const [x, y] = cartPos(c, line, cart.at);
		const rider = s.tanks[cart.rider];
		if (rider) {
			rider.x = x;
			rider.y = y;
		}
		s.tanks.forEach((t, j) => {
			if (!t.alive || t.air > 0 || j === cart.rider || cart.hit & (1 << j)) return;
			if (Math.abs(t.x - x) >= TUNE.CART_REACH || Math.abs(t.y - y) >= TUNE.CART_REACH) return;
			// A tank on a platform is beside the track, not on it.
			if (s.tile[cellAt(c, t.x, t.y)] === Tile.station) return;
			cart.hit |= 1 << j;
			hurtTank(s, c, j, TUNE.CART_DAMAGE, cart.rider);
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
		if (waiting >= 0) board(s, c, k, waiting);
	});
}
