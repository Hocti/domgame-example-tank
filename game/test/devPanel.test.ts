// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { TIRES, WEAPONS, Weapon } from '../src/game/items';
import { hurtTank } from '../src/game/rules';
import { Dev } from '../src/game/types';
import { FULL, RIGHT, health, human, run, startGame } from './helpers';

const open = ['1......2', '........', '3......4'];

function match() {
	const game = startGame(open, [human(0), human(1)]);
	return { game, s: game.fullState, c: game.fullConst, t: game.fullState.tanks[0]! };
}

describe('the developer panel (pause, F1)', () => {
	it('hands out nothing until its armory switch is on, then any weapon, special weapon, bomb and tyre', () => {
		const { game, t } = match();
		const hover = TIRES.findIndex((def) => def.name === 'Hover skirt');
		run(game, 1, { weaponPick: Weapon.aurora });
		expect(t.special).not.toBe(Weapon.aurora);
		run(game, 1, { dev: Dev.armory });
		expect(t.dev).toBe(Dev.armory);
		for (const pick of [Weapon.shotgun, Weapon.aurora, Weapon.mortar]) run(game, 1, { weaponPick: pick });
		run(game, 1, { tirePick: hover });
		expect([t.weapon, t.special, t.rounds, t.bomb, t.tire]).toEqual([
			Weapon.shotgun,
			Weapon.aurora,
			WEAPONS[Weapon.aurora]!.ammo,
			Weapon.mortar,
			hover,
		]);
		run(game, 1, { dev: 0 });
		expect(t.dev).toBe(0);
	});

	it('endless HP: no hit takes HP or armour', () => {
		const { game, s, c, t } = match();
		run(game, 1, { dev: Dev.hp });
		hurtTank(s, c, 0, 10_000, 1);
		expect([t.alive, health(t)]).toEqual([true, FULL]);
	});

	it('endless special: the special weapon is loaded again when its last round is spent, and the aurora pours only while held', () => {
		const { game, t } = match();
		run(game, 1, { dev: Dev.armory | Dev.rounds, weaponPick: Weapon.aurora });
		const pour = Math.ceil(WEAPONS[Weapon.aurora]!.ammo / TUNE.AURORA_DRAIN);
		run(game, TUNE.AURORA_WINDUP + pour + 5, { aim: RIGHT, special: true });
		expect(t.special).toBe(Weapon.aurora);
		expect(t.pillar).toBeGreaterThan(0);
		run(game, 1);
		expect(t.pillar).toBe(0);
	});
});
