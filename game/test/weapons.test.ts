// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { FPS, TUNE } from '../src/game/constants';
import { ITEMS, Item, WEAPONS, Weapon } from '../src/game/items';
import { DIR_X, DIR_Y, dirOf, wrapDir } from '../src/game/tables';
import { BulletKind, Tile, Wall } from '../src/game/types';
import { permUpgrade } from '../src/game/pickups';
import { spawn, stepBullet } from '../src/game/weapons';
import { blockHp } from '../src/game/world';
import type { TanksGame } from '../src/game/TanksGame';
import { DOWN, EAST, FULL, RIGHT, arm, cpu, health, human, load, place, run, startGame } from './helpers';

const fire = (dir = RIGHT) => ({ aim: dir, fire: true });
const special = { aim: RIGHT, special: true } as const;
const drop = (dir = RIGHT) => ({ aim: dir, bomb: true });

describe('campaign guidance', () => {
	function shot(level: number, weapon = Number(Weapon.cannon), stage: number | null = 0, owner = 0, distance = 3) {
		const game = startGame(['1.........2', '...........', '3.........4'], [human(0), cpu(1), cpu(1)],
			{ guidance: level, stage: stage ?? undefined });
		const s = game.fullState;
		place(s.tanks[owner ? 0 : 1]!, 2 + distance, 2.5);
		place(s.tanks[2]!, 3 + distance, 0.5);
		const b = spawn(s, game.fullConst, owner, weapon, BulletKind.shell, 2, 1.5, 0.2, 0, 20, 1);
		stepBullet(s, game.fullConst, b);
		return b;
	}

	it('tracks the nearer enemy at a bounded slope, including accelerating pod rockets', () => {
		for (const level of [0, 1, 2, 3, 4, 5]) {
			for (const weapon of [Weapon.cannon, Weapon.rockets]) {
				const b = shot(level, weapon);
				expect(b.vy / b.vx).toBeCloseTo(level / 25, 8);
				expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(0.2 + WEAPONS[weapon]!.accel);
			}
		}
	});

	it('leaves distant shots, other modes and enemy fire straight', () => {
		expect(shot(5, Weapon.cannon, 0, 0, 5).vy).toBe(0);
		expect(shot(5, Weapon.cannon, null).vy).toBe(0);
		expect(shot(5, Weapon.cannon, 0, 1).vy).toBe(0);
	});

	it('emits one sized effect when an expanding shot expires', () => {
		const game = startGame(['1.........2', '...........', '3.........4'], [human(0), cpu(1)]);
		const s = game.fullState;
		const b = spawn(s, game.fullConst, 0, Weapon.cannon, BulletKind.giant, 4, 1, 0.2, 0, 1);
		b.radius = 2.5;
		expect(stepBullet(s, game.fullConst, b)).toBe(false);
		expect(s.events.filter(e => e.k === 'discharge').map(e => e.n)).toEqual([2.5]);
	});
});

describe('shell contact at the native 64 pixels per tile', () => {
	function hits(owner: number, x: number, y: number): boolean {
		const game = startGame(['1......2', '........', '3......4'], [human(0), cpu(1)]);
		const s = game.fullState;
		const c = game.fullConst;
		place(s.tanks[1 - owner]!, 3.5, 1.5);
		const shot = spawn(s, c, owner, Weapon.cannon, BulletKind.shell, 3.5 + x, 1.5 + y, 0, 0, 10, 10);
		return !stepBullet(s, c, shot);
	}

	it('includes CPU wheel corners and one extra pixel on each side of a player shot', () => {
		expect(hits(0, 0.45, 0.45)).toBe(true);
		expect(hits(0, 0.41 + 7.9 / 64, 0)).toBe(true);
		expect(hits(0, 0.41 + 8.1 / 64, 0)).toBe(false);
	});

	it('excludes player wheels and gives incoming shots exactly their seven pixel radius', () => {
		expect(hits(1, 0.4, 0)).toBe(false);
		expect(hits(1, 0.28 + 6.9 / 64, 0)).toBe(true);
		expect(hits(1, 0.28 + 7.1 / 64, 0)).toBe(false);
		expect(hits(1, 0.34, 0.34)).toBe(true);
	});
});

describe('blows against a tank', () => {
	const duel = (tool: number): { game: TanksGame; me: ReturnType<typeof tank>; it: ReturnType<typeof tank> } => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const me = tank(game, 0);
		const it = tank(game, 1);
		place(me, 2.5, 1.5);
		place(it, 4.5, 1.5);
		me.weapons |= 1 << tool;
		return { game, me, it };
	};
	const tank = (game: TanksGame, i: number) => game.fullState.tanks[i]!;

	it('reaches across one empty cell and freezes the enemy it lands on', () => {
		const { game, it } = duel(Weapon.axe);
		run(game, 1, fire());
		expect(health(it)).toBe(FULL - WEAPONS[Weapon.axe]!.damage);
		expect(it.stop).toBeGreaterThanOrEqual(TUNE.MELEE_STOP_FRAMES - 1);
	});

	it('brings the hammer down only after its wind-up, and nothing freezes or knocks back the tank winding it up', () => {
		const { game, me, it } = duel(Weapon.hammer);
		run(game, 1, fire());
		expect(me.windup).toBeGreaterThan(0);
		expect(health(it)).toBe(FULL);
		const at = me.x;
		arm(it, Weapon.cannon);
		place(it, 4.5, 1.5, 128);
		run(game, 1, fire(128), 1);
		expect(me.stop).toBe(0);
		run(game, WEAPONS[Weapon.hammer]!.windup);
		expect(me.x).toBe(at);
		expect(health(it)).toBe(FULL - WEAPONS[Weapon.hammer]!.damage);
	});

	it('holds the enemy frozen for as long as the drill grinds', () => {
		const { game, it } = duel(Weapon.drillAxe);
		run(game, 30, fire());
		expect(health(it)).toBeCloseTo(FULL - 30 * WEAPONS[Weapon.drillAxe]!.damage, 5);
		expect(it.stop).toBeGreaterThan(0);
	});
});

describe('blocks and tools', () => {
	it("wears a tree, a brick wall and a rock down by the cannon shell's own wear on each", () => {
		const wear = WEAPONS[Weapon.cannon]!.tileDmg;
		for (const [ch, tile] of [
			['T', Tile.tree],
			['B', Tile.brick],
			['R', Tile.rock],
		] as const) {
			const game = startGame([`1.${ch}.`, '....', '3..4'], [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			t.mp = 1000;
			t.maxMp = 1000;
			let shots = 0;
			while (game.fullState.tile[2] !== Tile.floor && shots < 40) {
				run(game, 1, fire());
				shots += game.fullState.events.filter((e) => e.k === 'shot').length;
				run(game, 30);
			}
			const per = wear[tile - 1]!;
			if (per === 0) expect(game.fullState.tile[2]).toBe(tile);
			else expect(shots).toBe(Math.ceil(blockHp(tile) / per));
		}
	});

	it('draws a melee tool by itself against the block it breaks, keeping the cannon in hand', () => {
		const cases = [
			['T', Tile.tree, Weapon.axe],
			['B', Tile.brick, Weapon.hammer],
		] as const;
		for (const [ch, tile, weapon] of cases) {
			const game = startGame([`1${ch}..`, '....', '3..4'], [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			t.weapons |= 1 << weapon;
			let blows = 0;
			while (game.fullState.tile[1] !== Tile.floor && blows < 10) {
				run(game, 1, fire());
				run(game, WEAPONS[weapon]!.windup + WEAPONS[weapon]!.cooldown, { aim: RIGHT });
				blows++;
			}
			expect(blows).toBe(Math.ceil(blockHp(tile) / WEAPONS[weapon]!.tileDmg[tile - 1]!));
			expect(t.weapon).toBe(Weapon.cannon);
		}
	});
});

describe('guns', () => {
	it('fires three pellets three ways with the shotgun', () => {
		const game = startGame(['1....', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 2.5, 1.5);
		arm(t, Weapon.shotgun);
		run(game, 1, fire());
		expect(game.fullState.bullets).toHaveLength(9);
	});

	it('fires at 30-degree intervals with triple shot, in four directions with four-way shot, and in twelve with both', () => {
		const volley = (weapon: number, twin: boolean, triple: boolean): number[] => {
			const game = startGame(['1....', '.....', '3...4'], [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			place(t, 2.5, 1.5);
			arm(t, weapon);
			t.twin = twin ? 100 : 0;
			t.triple = triple ? 100 : 0;
			const aim = 250;
			run(game, 1, fire(aim));
			return game.fullState.bullets.map((b) => wrapDir(dirOf(b.vx, b.vy) - aim)).sort((a, b) => a - b);
		};
		expect(volley(Weapon.cannon, false, true)).toEqual([0, 21, 235]);
		expect(volley(Weapon.cannon, true, false)).toEqual([0, 64, 128, 192]);
		expect(volley(Weapon.cannon, true, true)).toEqual([0, 21, 43, 64, 85, 107, 128, 149, 171, 192, 213, 235]);
		expect(volley(Weapon.shotgun, false, true)).toHaveLength(27);
	});

	it('keeps the directional boosts timed and applies both to a special volley for one round', () => {
		const game = startGame(['1h......', '........', '........', '...4....', '........'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = Item.twinShot;
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		expect(t.twin).toBeGreaterThan(ITEMS[Item.twinShot]!.frames - 30);
		place(t, 3.5, 2.5);
		const opponent = game.fullState.tanks[1]!;
		place(opponent, 7.5, 4.5);
		opponent.shield = ITEMS[Item.twinShot]!.frames + 1;
		t.triple = 100;
		load(t, Weapon.missile);
		run(game, 1, special);
		expect(game.fullState.bullets).toHaveLength(12);
		expect(t.rounds).toBe(WEAPONS[Weapon.missile]!.ammo - 1);
		run(game, ITEMS[Item.twinShot]!.frames);
		expect([t.twin, t.triple]).toEqual([0, 0]);
	});

	it.each([
		{ weapon: Weapon.beam, kind: 'beam', button: fire() },
		{ weapon: Weapon.flame, kind: 'flame', button: special },
		{ weapon: Weapon.rail, kind: 'rail', button: special },
		{ weapon: Weapon.aurora, kind: 'aurora', button: special },
	])('the triple $kind hits off-axis and renders its real directions', ({ weapon, kind, button }) => {
		const game = startGame(['1........', '.........', '.........', '.........', '........4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		const spread = ITEMS[Item.tripleShot]!.amount;
		place(a!, 2.5, 2.5);
		place(b!, 2.5 + DIR_X[spread]! * 3, 2.5 + DIR_Y[spread]! * 3);
		a!.triple = TUNE.AURORA_WINDUP + 10;
		if (button === special) load(a!, weapon);
		else arm(a!, weapon);
		run(game, kind === 'aurora' ? TUNE.AURORA_WINDUP + 1 : 1, button);
		expect(health(b!)).toBeLessThan(FULL);
		const headings =
			kind === 'rail'
				? game.fullState.events.filter((event) => event.k === 'rail').map((event) => event.n)
				: a!.rays.filter((ray) => ray.kind === kind).map((ray) => ray.dir);
		expect(headings).toEqual([0, wrapDir(-spread), spread]);
		if (kind === 'aurora') expect(a!.rounds).toBe(WEAPONS[weapon]!.ammo - TUNE.AURORA_DRAIN);
	});

	it('fires a whole burst, then waits out the cooldown before the next', () => {
		const game = startGame(['1.......', '........', '3......4'], [human(0), human(1)]);
		arm(game.fullState.tanks[0]!, Weapon.burst);
		const def = WEAPONS[Weapon.burst]!;
		let shots = 0;
		for (let f = 0; f < (def.burst - 1) * def.burstGap + def.cooldown - 1; f++) {
			run(game, 1, fire());
			shots += game.fullState.events.filter((e) => e.k === 'shot').length;
		}
		expect(shots).toBe(def.burst);
	});

	it('bounces a ricochet shell off a wall and back', () => {
		const game = startGame(['1..#', '....', '3..4'], [human(0), human(1)]);
		arm(game.fullState.tanks[0]!, Weapon.ricochet);
		run(game, 1, fire());
		run(game, 14);
		const b = game.fullState.bullets[0]!;
		expect(b.vx).toBeLessThan(0);
		expect(b.bounce).toBe(2);
	});

	it('ejects sideways, settles, and reaches cruise speed after two seconds', () => {
		const game = startGame(
			['1.......................2', '.........................', '3.......................4'],
			[human(0), human(1)]
		);
		const def = WEAPONS[Weapon.missile]!;
		const b = spawn(
			game.fullState,
			game.fullConst,
			0,
			Weapon.missile,
			BulletKind.shell,
			2,
			1.5,
			def.speed,
			0,
			def.life
		);
		run(game, 12);
		expect(b.x).toBe(2);
		expect(b.y).not.toBe(1.5);
		expect(Math.hypot(b.vx, b.vy)).toBe(0);
		run(game, 54);
		expect(b.vx).toBeCloseTo(def.speed / 2);
		run(game, 54);
		expect(b.vx).toBeCloseTo(def.speed);
		expect(b.x + b.life * def.speed).toBeCloseTo(2 + def.life * def.speed, 0);
	});

	it('steers a homing missile toward the enemy', () => {
		const game = startGame(['1.......', '........', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 5.5, 3.5);
		load(a!, Weapon.missile);
		run(game, 1, special);
		run(game, 20);
		expect(game.fullState.bullets[0]!.vy).toBeGreaterThan(0);
	});

	it('stops shells at an edge wall', () => {
		const walls = new Array<number>(12).fill(0);
		walls[2] = Wall.west;
		const game = startGame(['1..2', '....', '3..4'], [human(0), human(1)], {}, [], walls);
		const b = game.fullState.tanks[1]!;
		run(game, 120, fire());
		expect(health(b)).toBe(FULL);
	});
});

describe('heavy weapons', () => {
	it('fires the railgun through every tank and tree in the line, and the recoil pins the tank', () => {
		const game = startGame(['1.2.T.3.', '........', '.......4'], [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		place(b!, 2.5, 0.5);
		place(c!, 6.5, 0.5);
		load(a!, Weapon.rail);
		run(game, 1, special);
		const dmg = WEAPONS[Weapon.rail]!.damage;
		expect(health(b!)).toBe(FULL - dmg);
		expect(health(c!)).toBe(FULL - dmg);
		expect(game.fullState.tile[4]).toBe(Tile.floor);
		expect(a!.mp).toBe(a!.maxMp);
		expect(a!.stun).toBeGreaterThan(10);
		run(game, 10, { mx: 4 });
		expect(a!.x).toBe(0.5);
	});

	it('flattens rock on impact and deals 100 damage per second for three seconds, including to its owner', () => {
		const game = startGame(['1.R.....', '........', '3......4'], [{ ...human(0), hp: 500, armor: 0 }, human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.nuke);
		run(game, 1, special);
		while (!game.fullState.nukes.length && game.fullState.tick < TUNE.READY_FRAMES + 30) run(game, 1);
		expect(game.fullState.tile[2]).toBe(Tile.floor);
		expect(t.hp).toBe(500);
		for (let n = 1; n <= 3; n++) {
			run(game, FPS);
			expect(t.hp).toBe(500 - 100 * n);
		}
		expect(game.fullState.nukes).toHaveLength(0);
		run(game, FPS);
		expect(t.hp).toBe(200);
	});

	it('lobs a mortar over a wall onto a tank behind it', () => {
		const game = startGame(['1.BB.2..', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 5.5, 0.5);
		a!.bomb = Weapon.mortar;
		run(game, 1, drop());
		run(game, 50);
		expect(health(b!)).toBe(FULL - WEAPONS[Weapon.mortar]!.damage);
		expect(game.fullState.tile[2]).toBe(Tile.brick);
	});

	it('lands a mortar on the enemy its line crosses within MORTAR_MIN_RANGE..reach, before any block', () => {
		const game = startGame(['1..B...2....', '............', '3..........4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 5.5, 0.5);
		a!.bomb = Weapon.mortar;
		run(game, 1, drop());
		const shell = game.fullState.bullets.find((k) => k.kind === BulletKind.mortar)!;
		expect(shell.vx * TUNE.MORTAR_FLIGHT).toBeCloseTo(5, 5);
		run(game, TUNE.MORTAR_FLIGHT + 2);
		expect(health(b!)).toBe(FULL - WEAPONS[Weapon.mortar]!.damage);
		expect(game.fullState.tile[3]).toBe(Tile.brick);
	});

	it('with no enemy in line, lands a mortar on the first block from MORTAR_MIN_RANGE out; with neither, at full reach', () => {
		const game = startGame(
			[
				'1..B.B......',
				'............',
				'............',
				'............',
				'............',
				'............',
				'............',
				'3..........4',
			],
			[human(0), human(1)]
		);
		const a = game.fullState.tanks[0]!;
		a.bomb = Weapon.mortar;
		run(game, 1, drop());
		const shell = game.fullState.bullets.find((k) => k.kind === BulletKind.mortar)!;
		expect(shell.vx * TUNE.MORTAR_FLIGHT).toBeCloseTo(TUNE.MORTAR_MIN_RANGE, 5);
		run(game, TUNE.MORTAR_FLIGHT + 2);
		expect(game.fullState.tile[3]).toBe(Tile.floor);
		expect(game.fullState.tile[5]).toBe(Tile.brick);
		run(game, WEAPONS[Weapon.mortar]!.cooldown);
		run(game, 1, drop(DOWN));
		const down = game.fullState.bullets.find((k) => k.kind === BulletKind.mortar)!;
		expect(down.vy * TUNE.MORTAR_FLIGHT).toBeCloseTo(WEAPONS[Weapon.mortar]!.life, 5);
	});

	it('never hurts the tank that fired a mortar, even standing where it lands', () => {
		const game = startGame(['1.......2...', '............', '3..........4'], [human(0), human(1)]);
		const a = game.fullState.tanks[0]!;
		a.bomb = Weapon.mortar;
		run(game, 1, drop());
		place(a, 0.5 + WEAPONS[Weapon.mortar]!.life, 0.5);
		run(game, TUNE.MORTAR_FLIGHT + 2);
		expect(game.fullState.events.some((e) => e.k === 'blast')).toBe(false);
		expect(health(a)).toBe(FULL);
	});

	it('never hurts the tank that fired a ricochet, bouncing straight back through it', () => {
		const game = startGame(['1..#', '....', '3..4'], [human(0), human(1)]);
		const a = game.fullState.tanks[0]!;
		arm(a, Weapon.ricochet);
		run(game, 1, fire());
		run(game, 60);
		expect(health(a)).toBe(FULL);
	});

	it('sets a tank alight with the flamethrower', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const b = game.fullState.tanks[1]!;
		place(b!, 2.2, 0.5);
		load(game.fullState.tanks[0]!, Weapon.flame);
		run(game, TUNE.FLAME_IGNITE_FRAMES, special);
		expect(b.burn).toBeGreaterThan(0);
		expect(health(b)).toBeLessThan(FULL);
	});

	it('plants C4 on the first press and sets it off on the next, wherever the tank is by then', () => {
		const game = startGame(['1....2', '......', '3....4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		a!.bomb = Weapon.c4;
		run(game, 1, { bomb: true });
		run(game, 1);
		place(a!, 4.5, 2.5);
		place(b!, 0.5, 0.5);
		run(game, 300);
		expect(health(b!)).toBe(FULL);
		expect(game.fullState.bullets.filter((x) => x.kind === BulletKind.c4)).toHaveLength(1);
		const mp = a!.mp;
		run(game, 1, { bomb: true });
		expect(health(b!)).toBe(FULL - WEAPONS[Weapon.c4]!.damage);
		expect(a!.mp).toBeGreaterThanOrEqual(mp);
		expect(game.fullState.bullets).toHaveLength(0);
	});

	it('drops bombs quickly, at most four of them ticking at once', () => {
		const game = startGame(['1.....', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.bomb = Weapon.bomb;
		for (let k = 0; k < 6; k++) {
			run(game, 1, { bomb: true });
			run(game, WEAPONS[Weapon.bomb]!.cooldown);
		}
		expect(game.fullState.bullets.filter((x) => x.kind === BulletKind.bomb)).toHaveLength(TUNE.BOMBS_PER_TANK);
	});

	it('blows up the blocks around a bomb and hurts whoever stays next to it', () => {
		const game = startGame(['1B..', 'T...', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.bomb = Weapon.bomb;
		run(game, 1, { bomb: true });
		run(game, 120);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(game.fullState.tile[4]).toBe(Tile.floor);
		expect(health(t)).toBe(FULL - WEAPONS[Weapon.bomb]!.damage);
	});
});

describe('shooting down', () => {
	const lane = ['1.......2', '.........', '3.......4'];
	/** Frames until the first blast, up to `most`; −1 for none. */
	const blastIn = (game: TanksGame, most: number, input = {}): number => {
		for (let f = 1; f <= most; f++) {
			run(game, 1, input);
			if (game.fullState.events.some((e) => e.k === 'blast')) return f;
		}
		return -1;
	};

	it('a shot sets off an enemy bomb at once, long before its fuse', () => {
		const game = startGame(lane, [human(0), human(1)]);
		place(game.fullState.tanks[0]!, 0.5, 0.5);
		spawn(game.fullState, game.fullConst, 1, Weapon.bomb, BulletKind.bomb, 3.5, 0.5, 0, 0, TUNE.BOMB_FUSE_FRAMES);
		const at = blastIn(game, TUNE.BOMB_FUSE_FRAMES, fire());
		expect(at).toBeGreaterThan(0);
		expect(at).toBeLessThan(TUNE.BOMB_FUSE_FRAMES / 3);
	});

	it('a tank does not set off its own bombs with a shot, but a blast sets off every bomb beside it', () => {
		const own = startGame(lane, [human(0), human(1)]);
		place(own.fullState.tanks[0]!, 0.5, 0.5);
		spawn(own.fullState, own.fullConst, 0, Weapon.bomb, BulletKind.bomb, 3.5, 0.5, 0, 0, TUNE.BOMB_FUSE_FRAMES);
		expect(blastIn(own, 40, fire())).toBe(-1);

		const chain = startGame(lane, [human(0), human(1)]);
		const { fullState: s, fullConst: c } = chain;
		spawn(s, c, 0, Weapon.bomb, BulletKind.bomb, 4.5, 2.5, 0, 0, 3);
		spawn(s, c, 0, Weapon.bomb, BulletKind.bomb, 5.5, 2.5, 0, 0, TUNE.BOMB_FUSE_FRAMES);
		run(chain, 6);
		expect(s.bullets.filter((b) => b.kind === BulletKind.bomb)).toHaveLength(0);
	});

	it('a shot brings down a homing missile before it arrives', () => {
		const game = startGame(lane, [human(0), human(1)]);
		const a = game.fullState.tanks[0]!;
		place(a, 0.5, 0.5);
		place(game.fullState.tanks[1]!, 8.5, 2.5);
		const def = WEAPONS[Weapon.missile]!;
		spawn(
			game.fullState,
			game.fullConst,
			1,
			Weapon.missile,
			BulletKind.shell,
			7.5,
			0.5,
			-def.speed,
			0,
			def.life,
			def.damage
		);
		run(game, 40, fire());
		expect(game.fullState.bullets.some((b) => b.weapon === Weapon.missile)).toBe(false);
		expect(health(a)).toBe(FULL);
	});
});

describe('energy', () => {
	it('burns a tank with the beam only while there is energy, and a wall stops it', () => {
		const game = startGame(['1..2B.', '......', '3....4'], [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		place(b!, 3.5, 0.5);
		place(c!, 5.5, 0.5);
		arm(a!, Weapon.beam);
		run(game, 30, fire());
		expect(health(b!)).toBeLessThan(FULL);
		expect(a!.rays.find((ray) => ray.kind === 'beam')!.len).toBeLessThan(3.1);
		expect(health(c!)).toBe(FULL);
		a!.mp = 0;
		a!.regen = 0;
		const left = health(b!);
		run(game, 30, fire());
		expect(health(b!)).toBe(left);
	});

	it.each([
		{ weapon: Weapon.beam, kind: 'beam' },
		{ weapon: Weapon.drillAxe, kind: 'drill' },
	])('nets at least 0.1 energy per firing frame for $kind with a maxed generator', ({ weapon, kind }) => {
		const game = startGame(['1R......', '........', '.......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		if (kind === 'drill') t.weapons |= 1 << weapon;
		else arm(t, weapon);
		permUpgrade(t, Item.regenUp, TUNE.PERM_UP_MAX);
		t.mp = t.maxMp;
		for (let frame = 0; frame < 8; frame++) {
			const before = t.mp;
			run(game, 1, fire());
			expect(before - t.mp).toBeGreaterThanOrEqual(0.1 - 1e-9);
			if (kind === 'drill') expect(t.swingWith).toBe(weapon);
			else expect(t.rays[0]?.kind).toBe(kind);
		}
		t.mp = 0;
		run(game, 1, fire());
		expect(t.mp).toBeCloseTo(t.regen);
		expect(t.rays).toEqual([]);
	});

	it.each([[5, 1], [6, 0.95], [15, 0.5], [24, 0.05], [25, 0], [26, 0]])(
		'attenuates the standard beam at %i tiles',
		(distance, share) => {
			const game = startGame(['1...........................2', '.............................', '3...........................4'], [human(0), human(1)]);
			const [a, b] = game.fullState.tanks;
			arm(a!, Weapon.beam);
			place(b!, a!.x + distance, a!.y);
			run(game, 1, fire());
			expect(FULL - health(b!)).toBeCloseTo(WEAPONS[Weapon.beam]!.damage * share, 8);
		}
	);

	it('spends energy on shots and wins it back over time', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 300, fire());
		const low = t.mp;
		expect(low).toBeLessThan(t.maxMp - 20);
		run(game, 120);
		expect(t.mp).toBeGreaterThan(low + 15);
	});

	it('refuses a shot there is not the energy for', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.mp = WEAPONS[Weapon.cannon]!.cost - 1;
		t.regen = 0;
		run(game, 60, fire(DOWN));
		expect(game.fullState.bullets).toHaveLength(0);
		expect(t.hp).toBe(t.maxHp);
	});
});
