// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { CHARGED_SHOTS, Item, STARTING_SPECIAL, WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { BulletKind, Tile } from '../src/game/types';
import { EAST, FULL, RIGHT, arm, health, human, load, place, run, startGame } from './helpers';

const fire = { aim: RIGHT, fire: true } as const;
const special = { aim: RIGHT, special: true } as const;
const open = ['1......2', '........', '3......4'];

describe('the special slot', () => {
	it('starts with the rocket pod, and once that is spent pulling its trigger does nothing', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		expect([t.special, t.rounds]).toEqual([STARTING_SPECIAL, WEAPONS[STARTING_SPECIAL]!.ammo]);
		t.special = -1;
		run(game, 1, special);
		expect(game.fullState.bullets).toHaveLength(0);
		expect(game.fullState.events.some((e) => e.k === 'deny')).toBe(true);
	});

	it('takes a special weapon that is picked up, and leaves the weapon in hand alone', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = weaponItem(Weapon.rail);
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		expect([t.special, t.rounds]).toEqual([Weapon.rail, WEAPONS[Weapon.rail]!.ammo]);
		expect(t.weapon).toBe(Weapon.cannon);
		expect(t.weapons).toBe(1 << Weapon.cannon);
	});

	it('fires on its own trigger, for no energy, alongside the weapon in hand', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.missile);
		t.mp = 0;
		t.regen = 0;
		run(game, 1, special);
		expect(game.fullState.bullets.map((b) => b.weapon)).toEqual([Weapon.missile]);
		expect(t.rounds).toBe(WEAPONS[Weapon.missile]!.ammo - 1);
	});

	it('is empty again once the last round is spent', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.rail);
		let shots = 0;
		for (let f = 0; f < 600 && t.special >= 0; f++) {
			run(game, 1, special);
			shots += game.fullState.events.filter((e) => e.k === 'rail').length;
		}
		expect(shots).toBe(WEAPONS[Weapon.rail]!.ammo);
		expect(t.special).toBe(-1);
		expect(game.fullState.events.some((e) => e.k === 'spent')).toBe(true);
	});

	it('tops up when the same weapon is picked up again, and is swapped out by a different one', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = weaponItem(Weapon.aurora);
		game.fullState.item[3] = weaponItem(Weapon.aurora);
		game.fullState.item[5] = weaponItem(Weapon.nuke);
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		expect([t.special, t.rounds]).toEqual([Weapon.aurora, 100]);
		t.rounds = 10;
		run(game, 40, EAST);
		expect(t.rounds).toBe(110);
		run(game, 40, EAST);
		expect([t.special, t.rounds]).toEqual([Weapon.nuke, WEAPONS[Weapon.nuke]!.ammo]);
	});
});

describe('super aurora cannon', () => {
	it('pours a pillar through every block in the line and burns the tank behind them', () => {
		const game = startGame(['1TBR...2', '........', '3......4'], [human(0), human(1)]);
		const [t, e] = game.fullState.tanks;
		load(t!, Weapon.aurora);
		place(e!, 6.5, 0.5);
		run(game, 30, special);
		expect(game.fullState.tile.slice(1, 4)).toEqual([Tile.floor, Tile.floor, Tile.floor]);
		expect(health(e!)).toBeLessThan(FULL - 40);
	});

	it('stops at steel', () => {
		const game = startGame(['1.#.T..2', '........', '3......4'], [human(0), human(1)]);
		load(game.fullState.tanks[0]!, Weapon.aurora);
		run(game, 30, special);
		expect(game.fullState.tile[4]).toBe(Tile.tree);
		expect(game.fullState.hp[4]).toBe(TUNE.TREE_HP);
	});

	it('runs dry in a few seconds of holding', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.aurora);
		run(game, 100, special);
		expect(t.rounds).toBe(50);
		run(game, 99, special);
		expect(t.special).toBe(Weapon.aurora);
		run(game, 1, special);
		expect(t.special).toBe(-1);
	});
});

describe('upgraded cannon', () => {
	function upgraded(rows: string[]) {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.charger = true;
		t.mp = t.maxMp = 1000;
		return { game, t };
	}

	it('one cannon upgrade is the whole upgrade: a second one is only worth its refund', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = Item.cannonUp;
		game.fullState.item[2] = Item.cannonUp;
		place(t, 0.5, 0.5);
		run(game, 20, { mx: 4 });
		expect([t.charger, t.money]).toEqual([true, 0]);
		run(game, 30, { mx: 4 });
		expect([t.charger, t.money]).toEqual([true, TUNE.DUPLICATE_REFUND]);
	});

	it('fires on the press and again, charged, on the release', () => {
		const { game } = upgraded(['1......2', '........', '3......4']);
		run(game, 1, fire);
		expect(game.fullState.bullets.map((b) => b.kind)).toEqual([BulletKind.shell]);
		run(game, CHARGED_SHOTS[0]!.frames, fire);
		expect(game.fullState.bullets.some((b) => b.kind === BulletKind.charged)).toBe(false);
		run(game, 1);
		expect(game.fullState.bullets.some((b) => b.kind === BulletKind.charged)).toBe(true);
	});

	it('a short tap charges nothing, a longer hold the first stage, a full hold the giant shell', () => {
		const { game } = upgraded(['1......2', '........', '3......4']);
		const kinds = () => game.fullState.bullets.map((b) => b.kind);
		run(game, 10, fire);
		run(game, 1);
		expect(kinds().every((kind) => kind === BulletKind.shell)).toBe(true);
		run(game, 40);
		run(game, CHARGED_SHOTS[1]!.frames - 1, fire);
		run(game, 1);
		expect(kinds()).toContain(BulletKind.charged);
		expect(kinds()).not.toContain(BulletKind.giant);
		run(game, 40);
		run(game, 1 + CHARGED_SHOTS[1]!.frames, fire);
		run(game, 1);
		expect(kinds()).toContain(BulletKind.giant);
	});

	it('the giant shell breaks through three things, then is spent', () => {
		const { game } = upgraded(['1.RTBTT.', '........', '3......4']);
		run(game, 1 + CHARGED_SHOTS[1]!.frames, fire);
		run(game, 60);
		const tile = game.fullState.tile;
		expect([tile[2], tile[3], tile[4]]).toEqual([Tile.floor, Tile.floor, Tile.floor]);
		expect(tile[5]).toBe(Tile.tree);
	});
});

describe('laser sword', () => {
	it('the axe, the hammer and the drill axe become one sword', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= (1 << Weapon.axe) | (1 << Weapon.hammer);
		game.fullState.item[1] = weaponItem(Weapon.drillAxe);
		place(t, 0.5, 0.5);
		run(game, 25, { mx: 4 });
		expect(t.weapon).toBe(Weapon.cannon);
		expect(t.weapons).toBe((1 << Weapon.cannon) | (1 << Weapon.laserSword));
	});

	it('clears rock in one swing, and is swung by itself at a block', () => {
		const game = startGame(['1R..', '....', '3..4'], [human(0), human(1)]);
		game.fullState.tanks[0]!.weapons |= 1 << Weapon.laserSword;
		run(game, 1, fire);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(game.fullState.tanks[0]!.weapon).toBe(Weapon.cannon);
	});

	it('cuts a tank deeper than any tool', () => {
		const tools = [Weapon.axe, Weapon.hammer, Weapon.laserSword].map((w) => WEAPONS[w]!.damage);
		expect(tools[2]).toBeGreaterThan(Math.max(tools[0]!, tools[1]!));
	});

	it('a tool found after the sword is coins', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.laserSword;
		game.fullState.item[1] = weaponItem(Weapon.axe);
		place(t, 0.5, 0.5);
		run(game, 25, { mx: 4 });
		expect(t.weapons & (1 << Weapon.axe)).toBe(0);
		expect(t.money).toBeGreaterThan(0);
	});
});

describe('drill axe', () => {
	it('keeps hurting a tank in front for as long as the trigger is held', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const [t, e] = game.fullState.tanks;
		arm(t!, Weapon.drillAxe);
		place(e!, 1.3, 0.5);
		run(game, 1, fire);
		const once = FULL - health(e!);
		expect(once).toBeGreaterThan(0);
		run(game, 59, fire);
		expect(FULL - health(e!)).toBeGreaterThan(once * 30);
	});
});
