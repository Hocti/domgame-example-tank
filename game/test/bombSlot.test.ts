// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { BulletKind } from '../src/game/types';
import { EAST, RIGHT, health, human, place, run, startGame, FULL } from './helpers';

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
		a!.weapons |= 1 << Weapon.flame;
		a!.weapon = Weapon.flame;
		a!.mp = a!.maxMp = 1000;
		run(game, TUNE.FLAME_IGNITE_FRAMES - 1, { aim: RIGHT, fire: true });
		expect(b!.burn).toBe(0);
		expect(health(b!)).toBeLessThan(FULL);
		run(game, 3, { aim: RIGHT, fire: true });
		expect(b!.burn).toBeGreaterThan(0);
	});

	it('cools a tank that drives out before it catches', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 2.2, 0.5);
		a!.weapons |= 1 << Weapon.flame;
		a!.weapon = Weapon.flame;
		a!.mp = a!.maxMp = 1000;
		run(game, TUNE.FLAME_IGNITE_FRAMES - 5, { aim: RIGHT, fire: true });
		expect(b!.scorch).toBeGreaterThan(0);
		place(b!, 2.5, 2.5);
		run(game, TUNE.FLAME_IGNITE_FRAMES);
		expect([b!.scorch, b!.burn]).toEqual([0, 0]);
	});
});
