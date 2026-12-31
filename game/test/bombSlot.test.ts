// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { BulletKind, Tile } from '../src/game/types';
import { spawn, stepBullet } from '../src/game/weapons';
import { EAST, RIGHT, health, human, place, run, startGame, load, FULL } from './helpers';

const drop = { aim: RIGHT, bomb: true } as const;

describe('the bomb slot', () => {
	it('does nothing but deny when it is empty', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		expect(t.bomb).toBe(-1);
		run(game, 1, drop);
		expect(game.fullState.events.some((e) => e.k === 'deny')).toBe(true);
		expect(game.fullState.bullets).toHaveLength(0);
	});

	it('takes the bomb picked up in place of the one before, and never runs out', () => {
		const game = startGame(['1.....', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = weaponItem(Weapon.mortar);
		game.fullState.item[3] = weaponItem(Weapon.bomb);
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		expect(t.bomb).toBe(Weapon.mortar);
		run(game, 40, EAST);
		expect(t.bomb).toBe(Weapon.bomb);
		expect(t.weapon).toBe(Weapon.cannon);
		expect(t.special).not.toBe(Weapon.bomb);
	});

	it('pays in energy, and drops nothing without enough of it', () => {
		const game = startGame(['1.....', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		const cost = WEAPONS[Weapon.bomb]!.cost;
		t.bomb = Weapon.bomb;
		const mp = t.mp;
		run(game, 1, drop);
		expect(game.fullState.bullets.filter((b) => b.kind === BulletKind.bomb)).toHaveLength(1);
		expect(t.mp).toBeLessThan(mp - cost + 1);
		run(game, WEAPONS[Weapon.bomb]!.cooldown);
		t.mp = cost / 2;
		run(game, 1, drop);
		expect(game.fullState.bullets.filter((b) => b.kind === BulletKind.bomb)).toHaveLength(1);
	});

	it('fires one accelerating rocket from the bomb slot for 60 percent of mortar damage', () => {
		const game = startGame(['1.......2', '.........', '3.......4'], [human(0), human(1)]);
		const [a, target] = game.fullState.tanks;
		place(target!, 4.5, 0.5);
		a!.bomb = Weapon.rocket;
		run(game, 1, drop);
		const [rocket] = game.fullState.bullets;
		expect(game.fullState.bullets).toHaveLength(1);
		expect(rocket!.vx).toBeGreaterThan(WEAPONS[Weapon.rocket]!.speed);
		run(game, 45);
		expect(FULL - health(target!)).toBeCloseTo(WEAPONS[Weapon.mortar]!.damage * 0.6, 7);
	});

	it.each([
		[Weapon.bomb, BulletKind.bomb],
		[Weapon.c4, BulletKind.c4],
		[Weapon.mortar, BulletKind.mortar],
		[Weapon.rocket, BulletKind.shell],
	])('bomb-slot weapon %i reaches the diagonal of its square blast', (weapon, kind) => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const { fullState: s, fullConst: c } = game;
		const enemy = s.tanks[1]!;
		place(enemy, 3.5, 2.5);
		const brick = 2 * c.w + 1;
		s.tile[brick] = Tile.brick;
		s.hp[brick] = 1;
		const b = spawn(s, c, 0, weapon, kind, 2.5, 1.5, 0, 0, kind === BulletKind.c4 ? 0 : 1, WEAPONS[weapon]!.damage);
		expect(stepBullet(s, c, b)).toBe(false);
		expect(health(enemy)).toBeLessThan(FULL);
		expect(s.tile[brick]).toBe(Tile.floor);
	});

	it('is a button of its own: the gun in hand fires on the same frame', () => {
		const game = startGame(['1.....', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.bomb = Weapon.bomb;
		run(game, 1, { ...drop, fire: true });
		const kinds = game.fullState.bullets.map((b) => b.kind);
		expect(kinds).toContain(BulletKind.bomb);
		expect(kinds.some((k) => k !== BulletKind.bomb)).toBe(true);
	});
});

describe('the flamethrower', () => {
	it('sets a tank alight only once it has stood in the flame for FLAME_IGNITE_FRAMES', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 2.2, 0.5);
		load(a!, Weapon.flame);
		run(game, TUNE.FLAME_IGNITE_FRAMES - 1, { aim: RIGHT, special: true });
		expect(b!.burn).toBe(0);
		expect(health(b!)).toBeLessThan(FULL);
		run(game, 3, { aim: RIGHT, special: true });
		expect(b!.burn).toBeGreaterThan(0);
		expect(a!.rounds).toBe(WEAPONS[Weapon.flame]!.ammo - TUNE.FLAME_IGNITE_FRAMES - 2);
		expect(a!.mp).toBe(a!.maxMp);
	});

	it('cools a tank that drives out before it catches', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 2.2, 0.5);
		load(a!, Weapon.flame);
		run(game, TUNE.FLAME_IGNITE_FRAMES - 5, { aim: RIGHT, special: true });
		expect(b!.scorch).toBeGreaterThan(0);
		place(b!, 2.5, 2.5);
		run(game, TUNE.FLAME_IGNITE_FRAMES);
		expect([b!.scorch, b!.burn]).toEqual([0, 0]);
	});
});
