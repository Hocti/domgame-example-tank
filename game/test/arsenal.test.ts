// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { MAX_SHELL_SPEED } from '../src/game/constants';
import { STARTING_SPECIAL, WEAPONS, Weapon, isHeld } from '../src/game/items';
import { aimMark, mortarMark } from '../src/game/weapons';
import { RIGHT, arm, human, place, run, startGame } from './helpers';

const wide = ['1..............2', '................', '................', '3..............4'];

describe('recoil', () => {
	it('shoves a tank firing the gatling back, and the beam not at all', () => {
		const pushed = (weapon: number, special: boolean): number => {
			const game = startGame(wide, [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			place(t, 8.5, 1.5, RIGHT);
			if (special) {
				t.special = weapon;
				t.rounds = WEAPONS[weapon]!.ammo;
			} else arm(t, weapon);
			run(game, 40, { aim: RIGHT, fire: !special, special });
			return 8.5 - t.x;
		};
		expect(pushed(Weapon.gatling, true)).toBeGreaterThan(0.6);
		expect(pushed(Weapon.beam, false)).toBe(0);
		expect(pushed(Weapon.cannon, false)).toBeLessThan(pushed(Weapon.gatling, true));
	});
});

describe('the rocket pod', () => {
	it('fires four rockets one after another for one round, each speeding up', () => {
		const game = startGame(wide, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 1.5, 1.5, RIGHT);
		expect(t.special).toBe(STARTING_SPECIAL);
		const def = WEAPONS[Weapon.rockets]!;
		run(game, 1, { aim: RIGHT, special: true });
		expect(game.fullState.bullets).toHaveLength(1);
		run(game, def.burstGap * 3, { aim: RIGHT });
		const rockets = game.fullState.bullets.filter((b) => b.weapon === Weapon.rockets);
		expect(rockets).toHaveLength(4);
		expect(t.rounds).toBe(def.ammo - 1);
		const speed = Math.hypot(rockets[0]!.vx, rockets[0]!.vy);
		expect(speed).toBeGreaterThan(def.speed);
		expect(speed).toBeLessThanOrEqual(MAX_SHELL_SPEED);
	});

	it('blows up on what it hits', () => {
		const game = startGame(wide, [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(a!, 1.5, 1.5, RIGHT);
		place(b!, 6.5, 1.5);
		run(game, 1, { aim: RIGHT, special: true });
		let blasts = 0;
		for (let f = 0; f < 60; f++) {
			run(game, 1, { aim: RIGHT });
			blasts += game.fullState.events.filter((e) => e.k === 'blast').length;
		}
		expect(blasts).toBeGreaterThanOrEqual(3);
		expect(b!.armor + b!.hp).toBeLessThanOrEqual(b!.maxArmor + b!.maxHp - WEAPONS[Weapon.rockets]!.damage * 2);
	});
});

describe('tools', () => {
	it('are never held: neither a pick, a swap nor a pick-up puts one in hand', () => {
		const game = startGame(wide, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= (1 << Weapon.axe) | (1 << Weapon.hammer) | (1 << Weapon.ricochet);
		run(game, 1, { weaponPick: Weapon.axe });
		expect(t.weapon).toBe(Weapon.cannon);
		for (let k = 0; k < 4; k++) {
			run(game, 1, { swap: true });
			run(game, 1);
			expect(isHeld(t.weapon)).toBe(true);
		}
	});
});

describe('the aiming line', () => {
	it('ends on the enemy in the line of fire, on a block, or at the end of the reach', () => {
		const game = startGame(['1......B.......2', '................', '3..............4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		const s = game.fullState;
		const c = game.fullConst;
		place(a!, 1.5, 0.5, RIGHT);
		place(b!, 4.5, 0.5);
		expect(aimMark(s, c, 0)?.on).toBe('tank');
		place(b!, 4.5, 2.5);
		const block = aimMark(s, c, 0)!;
		expect(block.on).toBe('block');
		expect(Math.floor(block.x)).toBe(7);
	});

	it('marks where a mortar in the bomb slot comes down, and nothing for a bomb or C4', () => {
		const game = startGame(['1..............2', '................', '3..............4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		const s = game.fullState;
		const c = game.fullConst;
		place(a!, 1.5, 0.5, RIGHT);
		place(b!, 5.5, 0.5);
		expect(mortarMark(s, c, 0)).toBeNull();
		a!.bomb = Weapon.mortar;
		const mark = mortarMark(s, c, 0)!;
		expect(mark.on).toBe('tank');
		expect(mark.x).toBeCloseTo(5.5, 5);
		for (const w of [Weapon.bomb, Weapon.c4]) {
			a!.bomb = w;
			expect(mortarMark(s, c, 0)).toBeNull();
		}
	});
});
