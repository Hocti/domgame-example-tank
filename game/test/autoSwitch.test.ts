// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { Item, TIRES, Tire, WEAPONS, Weapon, tireItem, weaponItem } from '../src/game/items';
import { Tile } from '../src/game/types';
import { EAST, FULL, RIGHT, arm, fit, health, human, place, run, startGame } from './helpers';

const fire = { aim: RIGHT, fire: true } as const;

describe('a tool is drawn for one blow on a block', () => {
	it('swings the axe at a tree while the cannon stays in hand', () => {
		const game = startGame(['1T..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.axe;
		run(game, 1, fire);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(t.swingWith).toBe(Weapon.axe);
		expect(t.weapon).toBe(Weapon.cannon);
	});

	it('drills through rock while the trigger is held, which a shell cannot touch', () => {
		const game = startGame(['1R..', '....', '3..4'], [human(0), human(1)]);
		game.fullState.tanks[0]!.weapons |= 1 << Weapon.drillAxe;
		run(game, 5, fire);
		expect(game.fullState.tile[1]).toBe(Tile.rock);
		run(game, 20, fire);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(game.fullState.tanks[0]!.weapon).toBe(Weapon.cannon);
	});

	it('picks the tool that suits the block: the hammer for bricks, not the axe', () => {
		const game = startGame(['1B..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= (1 << Weapon.axe) | (1 << Weapon.hammer);
		run(game, 1, fire);
		expect(t.swingWith).toBe(Weapon.hammer);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
	});

	it('shoots as usual when nothing is in front, and with no tool owned', () => {
		const open = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		open.fullState.tanks[0]!.weapons |= 1 << Weapon.axe;
		run(open, 1, fire);
		expect(open.fullState.events.some((e) => e.k === 'shot')).toBe(true);

		const bare = startGame(['1T..', '....', '3..4'], [human(0), human(1)]);
		run(bare, 1, fire);
		expect(bare.fullState.events.some((e) => e.k === 'shot')).toBe(true);
		expect(bare.fullState.tile[1]).toBe(Tile.tree);
	});
});

describe('the hover skirt goes on at the water', () => {
	const river = ['1.~~..2', '.......', '3.....4'];

	it('puts the skirt on when driving into water, and the wheels back on across it', () => {
		const game = startGame(river, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.tires |= 1 << Tire.hover;
		place(t, 1.5, 0.5, RIGHT);
		run(game, 20, EAST);
		expect(t.tire).toBe(Tire.hover);
		expect(t.y).toBe(0.5);
		run(game, 140, EAST);
		expect(t.x).toBeGreaterThan(4.4);
		run(game, 20);
		expect(t.tire).toBe(Tire.wheels);
	});

	it('stops at the bank without a skirt', () => {
		const game = startGame(river, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 1.5, 0.5, RIGHT);
		run(game, 60, EAST);
		expect(t.tire).toBe(Tire.wheels);
		expect(t.x).toBeLessThan(2);
	});

	it('keeps a tyre the player chose on purpose', () => {
		const game = startGame(river, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.hover);
		t.tires |= 1 << Tire.spiked;
		place(t, 4.5, 1.5, RIGHT);
		run(game, 30, { mx: 4 });
		expect(t.tire).toBe(Tire.hover);
	});
});

describe('picking directly', () => {
	it('holds the weapon named by weaponPick, only if owned', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 1, { weaponPick: Weapon.beam });
		expect(t.weapon).toBe(Weapon.cannon);
		t.weapons |= 1 << Weapon.beam;
		run(game, 1, { weaponPick: Weapon.beam });
		expect(t.weapon).toBe(Weapon.beam);
	});

	it('puts on the tyre named by tirePick, but never one that sinks', () => {
		const game = startGame(['1~..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.tires |= (1 << Tire.spiked) | (1 << Tire.hover);
		run(game, 1, { tirePick: Tire.spiked });
		expect(t.tire).toBe(Tire.spiked);
		fit(t, Tire.hover);
		place(t, 1.5, 0.5);
		run(game, 1, { tirePick: Tire.wheels });
		expect(TIRES[t.tire]!.water).toBe(true);
	});
});

describe('a blow weapon is drawn against an enemy within reach', () => {
	it('swings the owned axe at a tank it is up against, the cannon staying in hand', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		a!.weapons |= 1 << Weapon.axe;
		place(b!, 1.3, 0.5);
		run(game, 1, fire);
		expect(a!.swingWith).toBe(Weapon.axe);
		expect(a!.swing).toBeGreaterThan(0);
		expect(a!.weapon).toBe(Weapon.cannon);
		expect(health(b!)).toBe(FULL - WEAPONS[Weapon.axe]!.damage);
		expect(game.fullState.bullets.length).toBe(0);
	});

	it('picks the one that hits a tank hardest', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		a!.weapons |= (1 << Weapon.axe) | (1 << Weapon.laserSword);
		place(b!, 1.3, 0.5);
		run(game, 1, fire);
		expect(a!.swingWith).toBe(Weapon.laserSword);
	});

	it('shoots as usual at an enemy out of reach, and with no blow weapon owned', () => {
		const far = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		far.fullState.tanks[0]!.weapons |= 1 << Weapon.axe;
		place(far.fullState.tanks[1]!, 3.5, 0.5);
		run(far, 1, fire);
		expect(far.fullState.bullets.length).toBe(1);
		const bare = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		place(bare.fullState.tanks[1]!, 1.3, 0.5);
		run(bare, 1, fire);
		expect(bare.fullState.tanks[0]!.swing).toBe(0);
	});
});

describe('the claw takes what lies one cell ahead', () => {
	it('lifts an item off the next cell, across water', () => {
		const game = startGame(['1~..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		arm(t, Weapon.claw);
		game.fullState.item[1] = weaponItem(Weapon.ricochet);
		run(game, 1, fire);
		expect(game.fullState.item[1]).toBe(Item.none);
		expect(t.weapons & (1 << Weapon.ricochet)).not.toBe(0);
		expect(t.x).toBeCloseTo(0.5, 5);
	});

	it('still lifts a rock first', () => {
		const game = startGame(['1R..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		arm(t, Weapon.claw);
		run(game, 1, fire);
		expect(t.carrying).toBe(true);
	});

	it('reaches neither through an edge wall nor into a block', () => {
		const walled = startGame(
			['1...', '....', '3..4'],
			[human(0), human(1)],
			{},
			[],
			[0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
		);
		arm(walled.fullState.tanks[0]!, Weapon.claw);
		walled.fullState.item[1] = Item.gem;
		run(walled, 1, fire);
		expect(walled.fullState.item[1]).toBe(Item.gem);
		const block = startGame(['1T..', '....', '3..4'], [human(0), human(1)]);
		arm(block.fullState.tanks[0]!, Weapon.claw);
		block.fullState.item[1] = Item.gem;
		run(block, 1, fire);
		expect(block.fullState.item[1]).toBe(Item.gem);
	});
});

describe('gear picked up', () => {
	const rows = ['1....', '.....', '3...4'];
	const lay = () => {
		const game = startGame(rows, [human(0), human(1)]);
		game.fullState.item[1] = weaponItem(Weapon.ricochet);
		game.fullState.item[2] = tireItem(Tire.legs);
		game.fullState.item[3] = weaponItem(Weapon.rail);
		return { game, t: game.fullState.tanks[0]! };
	};

	it('is put on at once, unless the player set otherwise', () => {
		const { game, t } = lay();
		run(game, 60, EAST);
		expect([t.weapon, t.tire, t.special]).toEqual([Weapon.ricochet, Tire.legs, Weapon.rail]);
	});

	it('is owned but left off with the keep setting, and a swap still reaches it', () => {
		const { game, t } = lay();
		run(game, 60, { ...EAST, keep: true });
		expect([t.weapon, t.tire]).toEqual([Weapon.cannon, Tire.wheels]);
		expect(t.weapons & (1 << Weapon.ricochet)).not.toBe(0);
		expect(t.tires & (1 << Tire.legs)).not.toBe(0);
		// A special weapon has one slot and nothing to change away from: it loads either way.
		expect(t.special).toBe(Weapon.rail);
		run(game, 1, { keep: true, swap: true, gear: true });
		expect([t.weapon, t.tire]).toEqual([Weapon.ricochet, Tire.legs]);
	});
});
