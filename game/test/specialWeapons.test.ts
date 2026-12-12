// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TREE_HP } from '../src/game/constants';
import { CHARGED_SHOTS, Item, WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { BulletKind, Tile } from '../src/game/types';
import { RIGHT, arm, human, place, run, startGame } from './helpers';

const fire = { aim: RIGHT, fire: true } as const;

describe('super aurora cannon', () => {
	it('pours a pillar through every block in the line and burns the tank behind them', () => {
		const game = startGame(['1TBR...2', '........', '3......4'], [human(0), human(1)]);
		const [t, e] = game.fullState.tanks;
		arm(t!, Weapon.aurora);
		t!.ammo[Weapon.aurora] = WEAPONS[Weapon.aurora]!.ammo;
		place(e!, 6.5, 0.5);
		run(game, 30, fire);
		expect(game.fullState.tile.slice(1, 4)).toEqual([Tile.floor, Tile.floor, Tile.floor]);
		expect(e!.hp).toBeLessThan(e!.maxHp - 40);
	});

	it('stops at steel', () => {
		const game = startGame(['1.#.T..2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		arm(t, Weapon.aurora);
		t.ammo[Weapon.aurora] = 100;
		run(game, 30, fire);
		expect(game.fullState.tile[4]).toBe(Tile.tree);
		expect(game.fullState.hp[4]).toBe(TREE_HP);
	});

	it('runs dry in a few seconds of holding, and the gun is gone', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		arm(t, Weapon.aurora);
		t.ammo[Weapon.aurora] = 100;
		run(game, 100, fire);
		expect(t.ammo[Weapon.aurora]).toBe(50);
		run(game, 99, fire);
		expect(t.weapon).toBe(Weapon.aurora);
		run(game, 1, fire);
		expect(game.fullState.events.some((e) => e.k === 'spent')).toBe(true);
		expect(t.weapon).toBe(Weapon.cannon);
		expect(t.weapons & (1 << Weapon.aurora)).toBe(0);
	});

	it('comes full when picked up, and refills when picked up again', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = weaponItem(Weapon.aurora);
		game.fullState.item[3] = weaponItem(Weapon.aurora);
		place(t, 0.5, 0.5);
		run(game, 20, { my: -4 });
		expect(t.weapon).toBe(Weapon.aurora);
		expect(t.ammo[Weapon.aurora]).toBe(100);
		t.ammo[Weapon.aurora] = 10;
		run(game, 40, { my: -4 });
		expect(t.ammo[Weapon.aurora]).toBe(100);
	});
});

describe('upgraded cannon', () => {
	function upgraded(rows: string[], level: number) {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.cannonLv = level;
		t.mp = t.maxMp = 1000;
		return { game, t };
	}

	it('a cannon upgrade lying on the ground raises the level, up to two', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = Item.cannonUp;
		game.fullState.item[2] = Item.cannonUp;
		game.fullState.item[3] = Item.cannonUp;
		place(t, 0.5, 0.5);
		run(game, 70, { my: -4 });
		expect(t.cannonLv).toBe(2);
	});

	it('fires on the press and again, charged, on the release', () => {
		const { game } = upgraded(['1......2', '........', '3......4'], 1);
		run(game, 1, fire);
		expect(game.fullState.bullets.map((b) => b.kind)).toEqual([BulletKind.shell]);
		run(game, CHARGED_SHOTS[0]!.frames, fire);
		expect(game.fullState.bullets.some((b) => b.kind === BulletKind.charged)).toBe(false);
		run(game, 1);
		expect(game.fullState.bullets.some((b) => b.kind === BulletKind.charged)).toBe(true);
	});

	it('a short tap charges nothing, and level 1 never reaches the giant shell', () => {
		const { game } = upgraded(['1......2', '........', '3......4'], 1);
		run(game, 10, fire);
		run(game, 1);
		expect(game.fullState.bullets.every((b) => b.kind === BulletKind.shell)).toBe(true);
		run(game, 30);
		run(game, 200, fire);
		run(game, 1);
		expect(game.fullState.bullets.some((b) => b.kind === BulletKind.giant)).toBe(false);
	});

	it('the giant shell breaks through three things, then is spent', () => {
		const { game } = upgraded(['1.RTBTT.', '........', '3......4'], 2);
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
		run(game, 25, { my: -4 });
		expect(t.weapon).toBe(Weapon.laserSword);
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
		run(game, 25, { my: -4 });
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
		const once = e!.maxHp - e!.hp;
		run(game, 59, fire);
		expect(e!.maxHp - e!.hp).toBeGreaterThan(once * 30);
	});
});
