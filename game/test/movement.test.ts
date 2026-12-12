// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BASE_HP } from '../src/game/constants';
import { HOP_FRAMES, TIRES, Tire, tireItem } from '../src/game/items';
import { Wall } from '../src/game/types';
import { FORWARD, RIGHT, UP, fit, human, place, run, startGame } from './helpers';

const open = ['1......2', '........', '3......4'];

describe('treads', () => {
	it('turn on left / right and drive on up, turret and hull together', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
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

	it('stops at a tree', () => {
		const game = startGame(['1..T', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 120, FORWARD);
		expect(t.x).toBeGreaterThan(2.5);
		expect(t.x).toBeLessThan(3 - 0.33);
	});

	it('slides round a corner into an open lane', () => {
		const game = startGame(['1.#.', '....', '..#.', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 1.5, 1.2);
		run(game, 120, FORWARD);
		expect(t.x).toBeGreaterThan(3);
		expect(t.y).toBeGreaterThan(1.33);
	});

	it('lunge two cells forward on dash, then wait for the cooldown', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 1, { dash: true });
		run(game, 20);
		expect(t.x).toBeGreaterThan(2.3);
		expect(t.x).toBeLessThan(2.7);
		expect(t.dashCd).toBeGreaterThan(0);
		run(game, 1, { dash: true });
		run(game, 20);
		expect(t.x).toBeLessThan(2.7);
	});
});

describe('other tyres', () => {
	it('omni wheels drive sideways without turning first', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5, UP);
		fit(t, Tire.omni);
		run(game, 30, { mx: 4 });
		expect(t.x).toBeGreaterThan(1.5);
		expect(t.y).toBe(1.5);
	});

	it('racing tyres build up to a top speed above the treads', () => {
		const long = ['1' + '.'.repeat(38) + '2', '.'.repeat(40), '3' + '.'.repeat(38) + '4'];
		const game = startGame(long, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 1.5);
		fit(t, Tire.racing);
		run(game, 10, FORWARD);
		const early = t.vx;
		run(game, 60, FORWARD);
		expect(early).toBeLessThan(TIRES[Tire.treads]!.speed);
		expect(t.vx).toBeGreaterThan(TIRES[Tire.treads]!.speed * 1.8);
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
		run(game, 90, FORWARD);
		expect(t.x).toBeLessThan(2);
		fit(t, Tire.hover);
		run(game, 90, { mx: 4 });
		expect(t.x).toBeGreaterThan(3);
	});

	it('mud slows everything but the hover skirt', () => {
		const distance = (tire: number, rows: string[]): number => {
			const game = startGame(rows, [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			fit(t, tire);
			place(t, 1.5, 0.5);
			run(game, 40, tire === Tire.hover ? { mx: 4 } : FORWARD);
			return t.x - 1.5;
		};
		const floor = ['1........', '.........', '3.......4'];
		const mud = ['1%%%%%%%%', '.........', '3.......4'];
		expect(distance(Tire.treads, mud)).toBeLessThan(distance(Tire.treads, floor) * 0.6);
		expect(distance(Tire.hover, mud)).toBeCloseTo(distance(Tire.hover, floor), 5);
	});

	it('puts a picked-up tyre on, and the gear button changes back', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		game.fullState.item[1] = tireItem(Tire.omni);
		run(game, 20, FORWARD);
		expect(t.tire).toBe(Tire.omni);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.treads);
		run(game, 1);
		run(game, 1, { gear: true });
		expect(t.tire).toBe(Tire.omni);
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
		run(game, 160, FORWARD);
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
		run(game, 120, FORWARD);
		expect(t.x).toBeLessThanOrEqual(2 - 0.34);
		expect(t.x).toBeGreaterThan(1.5);
	});
});
