// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TIRES, Tire, Weapon } from '../src/game/items';
import { Tile } from '../src/game/types';
import { FORWARD, RIGHT, fit, human, place, run, startGame } from './helpers';

const fire = { fire: true } as const;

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

	it('puts the skirt on when driving into water, and the treads back on across it', () => {
		const game = startGame(river, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.tires |= 1 << Tire.hover;
		place(t, 1.5, 0.5, RIGHT);
		run(game, 20, FORWARD);
		expect(t.tire).toBe(Tire.hover);
		expect(t.y).toBe(0.5);
		run(game, 140, FORWARD);
		expect(t.x).toBeGreaterThan(4.4);
		run(game, 20);
		expect(t.tire).toBe(Tire.treads);
	});

	it('stops at the bank without a skirt', () => {
		const game = startGame(river, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 1.5, 0.5, RIGHT);
		run(game, 60, FORWARD);
		expect(t.tire).toBe(Tire.treads);
		expect(t.x).toBeLessThan(2);
	});

	it('keeps a tyre the player chose on purpose', () => {
		const game = startGame(river, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.hover);
		t.tires |= 1 << Tire.treads;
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
		t.tires |= (1 << Tire.omni) | (1 << Tire.hover);
		run(game, 1, { tirePick: Tire.omni });
		expect(t.tire).toBe(Tire.omni);
		fit(t, Tire.hover);
		place(t, 1.5, 0.5);
		run(game, 1, { tirePick: Tire.treads });
		expect(TIRES[t.tire]!.water).toBe(true);
	});
});
