// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { TIRES, Tire, WEAPONS, tireItem } from '../src/game/items';
import { DRIFT_ANGLE } from '../src/game/movement';
import { dirDelta, dirOf } from '../src/game/tables';
import { Wall } from '../src/game/types';
import {
	DOWN,
	EAST,
	FULL,
	LEFT,
	NORTH,
	RIGHT,
	SOUTH,
	UP,
	WEST,
	fit,
	health,
	human,
	place,
	run,
	startGame,
} from './helpers';

const open = ['1......2', '........', '3......4'];

describe('wheels, the tyre every tank starts on', () => {
	it('drive where the stick points, sideways included, without turning first', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5, UP);
		run(game, 30, EAST);
		expect(t.x).toBeGreaterThan(1.5);
		expect(t.y).toBe(1.5);
		expect(t.body).toBe(RIGHT);
	});

	it('point the turret the way the hull faces while nothing aims it, and where the aim says when something does', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5, UP);
		run(game, 5, EAST);
		expect(t.dir).toBe(RIGHT);
		run(game, 5, { ...EAST, aim: UP });
		expect([t.body, t.dir]).toEqual([RIGHT, UP]);
		expect(game.fullState.bullets).toHaveLength(0);
	});

	it('stop at a tree', () => {
		const game = startGame(['1..T', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 120, EAST);
		expect(t.x).toBeGreaterThan(2.5);
		expect(t.x).toBeLessThan(3 - 0.33);
	});

	it('slide round a corner into an open lane', () => {
		const game = startGame(['1.#.', '....', '..#.', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 1.5, 1.2);
		run(game, 120, EAST);
		expect(t.x).toBeGreaterThan(3);
		expect(t.y).toBeGreaterThan(1.33);
	});

	it('lunge two cells the way the stick points on dash, then wait for the cooldown', () => {
		const game = startGame(['1...', '....', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 1, { my: 4, dash: true });
		run(game, 20);
		expect(t.y).toBeGreaterThan(2.3);
		expect(t.y).toBeLessThan(2.7);
		expect(t.dashCd).toBeGreaterThan(0);
		run(game, 1, { my: -4, dash: true });
		run(game, 20);
		expect(t.y).toBeGreaterThan(2.3);
	});
});

describe('tank-steered tyres', () => {
	it('turn the hull by themselves to face the way the stick points, then drive that way', () => {
		const game = startGame(['1......2', '........', '........', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.spiked);
		place(t, 0.5, 0.5, RIGHT);
		run(game, DOWN / TIRES[Tire.spiked]!.turn, SOUTH);
		expect(t.body).toBe(DOWN);
		expect(t.dir).toBe(DOWN);
		run(game, 60, SOUTH);
		expect(t.y).toBeGreaterThan(3);
	});

	it('drive straight off when already facing that way', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.spiked);
		place(t, 0.5, 0.5, RIGHT);
		run(game, 60, EAST);
		expect(t.x).toBeGreaterThan(3);
		expect(t.y).toBe(0.5);
	});

	it('turn about on the spot before driving back', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.spiked);
		place(t, 3.5, 1.5, RIGHT);
		run(game, 12, WEST);
		expect([t.x, t.y]).toEqual([3.5, 1.5]);
		run(game, 80, WEST);
		expect(t.body).toBe(LEFT);
		expect(t.x).toBeLessThan(1.5);
		expect(Math.abs(t.y - 1.5)).toBeLessThan(0.1);
	});

	it('racing tyres slide on sideways through a hard turn at speed; spiked treads never do', () => {
		const slide = (tire: number): number => {
			const game = startGame(
				['1..............2', '................', '................', '................', '3..............4'],
				[human(0), human(1)]
			);
			const t = game.fullState.tanks[0]!;
			fit(t, tire);
			place(t, 1.5, 3.5, RIGHT);
			run(game, 60, EAST);
			let most = 0;
			for (let f = 0; f < 30; f++) {
				run(game, 1, NORTH);
				if (t.vx || t.vy) most = Math.max(most, Math.abs(dirDelta(dirOf(t.vx, t.vy), t.body)));
			}
			return most;
		};
		expect(slide(Tire.racing)).toBeGreaterThan(DRIFT_ANGLE);
		expect(slide(Tire.spiked)).toBe(0);
	});

	it('racing tyres outrun spiked treads on a straight', () => {
		const far = (tire: number): number => {
			const game = startGame(['1..............2', '................', '3..............4'], [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			fit(t, tire);
			place(t, 0.5, 1.5, RIGHT);
			run(game, 90, EAST);
			return t.x;
		};
		expect(far(Tire.racing)).toBeGreaterThan(far(Tire.spiked) + 2);
	});
});

describe('other tyres', () => {
	it('racing tyres build up to a top speed above the wheels', () => {
		const long = ['1' + '.'.repeat(38) + '2', '.'.repeat(40), '3' + '.'.repeat(38) + '4'];
		const game = startGame(long, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5);
		fit(t, Tire.racing);
		run(game, 10, EAST);
		const early = t.vx;
		run(game, 60, EAST);
		expect(early).toBeLessThan(TIRES[Tire.wheels]!.speed);
		expect(t.vx).toBeGreaterThan(TIRES[Tire.wheels]!.speed * 1.8);
	});

	it('spring legs jump over a block onto clear ground, and refuse a blocked landing', () => {
		const game = startGame(['1B...', '.BB..', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.legs);
		place(t, 0.5, 0.5);
		run(game, 1, { dash: true });
		expect(t.air).toBeGreaterThan(0);
		run(game, TUNE.HOP_FRAMES);
		expect(t.x).toBe(2.5);
		expect(t.air).toBe(0);
		place(t, 0.5, 1.5);
		t.dashCd = 0;
		run(game, 1, { dash: true });
		expect(t.air).toBe(0);
		expect(game.fullState.events.some((e) => e.k === 'deny')).toBe(true);
	});

	it('only the hover skirt crosses water', () => {
		const game = startGame(['1.~..', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 90, EAST);
		expect(t.x).toBeLessThan(2);
		fit(t, Tire.hover);
		run(game, 90, EAST);
		expect(t.x).toBeGreaterThan(3);
	});

	it('keeps 40% of its speed in mud on wheels, all of it on a hover skirt', () => {
		const distance = (tire: number, rows: string[]): number => {
			const game = startGame(rows, [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			fit(t, tire);
			place(t, 1.5, 0.5);
			run(game, 40, EAST);
			return t.x - 1.5;
		};
		const floor = ['1........', '.........', '3.......4'];
		const mud = ['1%%%%%%%%', '.........', '3.......4'];
		expect(distance(Tire.wheels, mud)).toBeCloseTo(distance(Tire.wheels, floor) * 0.4, 5);
		expect(distance(Tire.hover, mud)).toBeCloseTo(distance(Tire.hover, floor), 5);
	});

	it('puts a picked-up tyre on, and the gear button changes back', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		game.fullState.item[1] = tireItem(Tire.spiked);
		run(game, 20, EAST);
		expect(t.tire).toBe(Tire.spiked);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.wheels);
		run(game, 1);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.spiked);
	});

	it('never changes to a tyre that would sink where the tank stands', () => {
		const game = startGame(['1~~.', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.hover);
		place(t, 1.5, 0.5);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.hover);
	});
});

describe('tanks and walls', () => {
	it('drive through another tank, slowly', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(a!, 0.5, 0.5);
		place(b!, 2.5, 0.5);
		run(game, 160, EAST);
		expect(a!.x).toBeGreaterThan(b!.x + 0.68);
		expect(health(b!)).toBe(FULL);
	});

	it('spiked treads dig in, then charge five cells straight ahead, the shockwave hitting each enemy it reaches once', () => {
		const game = startGame(['1.........2', '...........', '3.........4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		fit(a!, Tire.spiked);
		place(a!, 1.5, 1.5);
		place(b!, 4.5, 0.5);
		run(game, 1, { dash: true });
		run(game, TUNE.CHARGE_WINDUP - 2);
		expect(a!.x).toBe(1.5);
		run(game, TUNE.CHARGE_FRAMES + 5);
		expect(a!.x).toBeCloseTo(1.5 + TUNE.CHARGE_CELLS, 1);
		expect(a!.y).toBe(1.5);
		expect(FULL - health(b!)).toBeCloseTo(TUNE.CHARGE_DAMAGE, 5);
	});

	it('a hover skirt dash runs at double speed for its length, will not stop, and still steers', () => {
		const game = startGame(
			['1..........2', '............', '............', '............', '3..........4'],
			[human(0), human(1)]
		);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.hover);
		place(t, 1.5, 2.5);
		run(game, 1, { ...EAST, dash: true });
		run(game, 30);
		const speed = Math.hypot(t.vx, t.vy);
		expect(speed).toBeGreaterThan(TIRES[Tire.hover]!.speed * TUNE.BOOST_MULT * 0.9);
		expect(t.vx).toBeGreaterThan(0);
		run(game, 20, SOUTH);
		expect(t.vy).toBeGreaterThan(0);
		run(game, TUNE.BOOST_FRAMES);
		expect(Math.hypot(t.vx, t.vy)).toBeLessThanOrEqual(TIRES[Tire.hover]!.speed + 1e-9);
	});

	it('spiked treads hurt whatever they drive through', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		fit(a!, Tire.spiked);
		place(a!, 0.5, 0.5);
		place(b!, 2.5, 0.5);
		run(game, 100, EAST);
		expect(health(b!)).toBeLessThan(FULL - 5);
	});

	it('stop at an edge wall', () => {
		const walls = new Array<number>(12).fill(0);
		walls[2] = Wall.west;
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)], {}, [], walls);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 120, EAST);
		expect(t.x).toBeLessThanOrEqual(2 - 0.34);
		expect(t.x).toBeGreaterThan(1.5);
	});
});
