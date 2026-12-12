// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BASE_HP } from '../src/game/constants';
import { HOP_FRAMES, TIRES, Tire, WEAPONS, tireItem } from '../src/game/items';
import { Wall } from '../src/game/types';
import { EAST, FORWARD, RIGHT, UP, fit, human, place, run, startGame } from './helpers';

const open = ['1......2', '........', '3......4'];

describe('wheels, the tyre every tank starts on', () => {
	it('drive where the stick points, sideways included, without turning first', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5, UP);
		run(game, 30, EAST);
		expect(t.x).toBeGreaterThan(1.5);
		expect(t.y).toBe(1.5);
		expect(t.dir).toBe(UP);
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

describe('treads, an upgrade', () => {
	it('turn on left / right and drive on up, turret and hull together', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.treads);
		place(t, 0.5, 0.5, RIGHT);
		run(game, 10, { mx: 4 });
		expect(t.x).toBe(0.5);
		expect(t.body).toBe(40);
		expect(t.dir).toBe(40);
		place(t, 0.5, 0.5, RIGHT);
		run(game, 60, FORWARD);
		expect(t.x).toBeGreaterThan(3);
		expect(t.y).toBe(0.5);
	});

	it('turn faster the further the stick is pushed, while driving', () => {
		const turned = (mx: number): number => {
			const game = startGame(open, [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			fit(t, Tire.treads);
			place(t, 3.5, 1.5, UP);
			run(game, 8, { mx, my: -4 });
			expect(t.y).toBeLessThan(1.5);
			return t.body - UP;
		};
		expect(turned(-4)).toBeLessThan(turned(-2));
		expect(turned(-2)).toBeLessThan(0);
	});

	it('take a quarter less from every hit', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 2.5, 0.5);
		fit(b!, Tire.treads);
		run(game, 1, { aim: RIGHT, fire: true });
		run(game, 20);
		expect(b!.hp).toBe(BASE_HP - WEAPONS[a!.weapon]!.damage * 0.75);
	});
});

describe('other tyres', () => {
	it('racing tyres build up to a top speed above the wheels', () => {
		const long = ['1' + '.'.repeat(38) + '2', '.'.repeat(40), '3' + '.'.repeat(38) + '4'];
		const game = startGame(long, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5);
		fit(t, Tire.racing);
		run(game, 10, FORWARD);
		const early = t.vx;
		run(game, 60, FORWARD);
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
		run(game, HOP_FRAMES);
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

	it('keeps 40% of its speed in mud on wheels, 80% on treads, all of it on a hover skirt', () => {
		const distance = (tire: number, rows: string[]): number => {
			const game = startGame(rows, [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			fit(t, tire);
			place(t, 1.5, 0.5);
			run(game, 40, TIRES[tire]!.steering === 'tank' ? FORWARD : EAST);
			return t.x - 1.5;
		};
		const floor = ['1........', '.........', '3.......4'];
		const mud = ['1%%%%%%%%', '.........', '3.......4'];
		expect(distance(Tire.wheels, mud)).toBeCloseTo(distance(Tire.wheels, floor) * 0.4, 5);
		expect(distance(Tire.treads, mud)).toBeCloseTo(distance(Tire.treads, floor) * 0.8, 5);
		expect(distance(Tire.hover, mud)).toBeCloseTo(distance(Tire.hover, floor), 5);
	});

	it('puts a picked-up tyre on, and the gear button changes back', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		game.fullState.item[1] = tireItem(Tire.treads);
		run(game, 20, EAST);
		expect(t.tire).toBe(Tire.treads);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.wheels);
		run(game, 1);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.treads);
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
		expect(b!.hp).toBe(BASE_HP);
	});

	it('spiked treads hurt whatever they drive through', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		fit(a!, Tire.spiked);
		place(a!, 0.5, 0.5);
		place(b!, 2.5, 0.5);
		run(game, 100, FORWARD);
		expect(b!.hp).toBeLessThan(BASE_HP - 5);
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
