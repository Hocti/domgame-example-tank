// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { ITEMS, Weapon } from '../src/game/items';
import { hurtTank } from '../src/game/rules';
import { Phase } from '../src/game/types';
import { destroy, human, run, startGame } from './helpers';

const open = ['1......2', '........', '3......4'];

describe('lives', () => {
	it('a single life ends the match as before', () => {
		const game = startGame(open, [human(0), human(1)]);
		expect(game.fullState.tanks[0]!.maxHp).toBe(TUNE.BASE_HP);
		destroy(game, 1);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.ended);
		expect(game.fullState.winner).toBe(0);
	});

	it('with three lives every tank has less HP, and a destroyed one comes back at its corner', () => {
		const game = startGame(open, [human(0), human(1)], { lives: 3 });
		const before = game.fullState.tanks[1]!;
		expect(before.maxHp).toBe(TUNE.BASE_HP - 2 * TUNE.LIFE_HP_CUT);
		const corner = [before.x, before.y];
		before.x = 4.5;
		before.weapons |= 1 << Weapon.beam;
		destroy(game, 1);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.play);
		run(game, TUNE.RESPAWN_FRAMES - 1);
		const back = game.fullState.tanks[1]!;
		expect(back.alive).toBe(true);
		expect([back.x, back.y]).toEqual(corner);
		expect(back.lives).toBe(1);
		expect(back.weapons).toBe(1 << Weapon.cannon);
		expect(game.fullState.events.some((e) => e.k === 'respawn')).toBe(true);
	});

	it('a respawned tank is shielded for a while', () => {
		const game = startGame(open, [human(0), human(1)], { lives: 2 });
		destroy(game, 1);
		run(game, TUNE.RESPAWN_FRAMES + 1);
		const t = game.fullState.tanks[1]!;
		hurtTank(game.fullState, game.fullConst, 1, 20, 0);
		expect(t.armor).toBe(t.maxArmor);
		run(game, TUNE.RESPAWN_SHIELD);
		hurtTank(game.fullState, game.fullConst, 1, 20, 0);
		expect(t.armor).toBe(t.maxArmor - 20);
	});

	it('the match ends once the last life is gone, and a wreck leaves half its money on the ground', () => {
		const game = startGame(open, [human(0), human(1)], { lives: 2 });
		game.fullState.tanks[1]!.money = 40;
		destroy(game, 1, 0);
		expect(game.fullState.tanks[1]!.money).toBe(20);
		expect(game.fullState.tanks[0]!.money).toBe(0);
		const dropped = game.fullState.item.reduce((sum, item) => sum + (ITEMS[item]!.money ?? 0), 0);
		expect(dropped).toBe(TUNE.KILL_REWARD + 20);
		run(game, TUNE.RESPAWN_FRAMES + TUNE.RESPAWN_SHIELD + 2);
		destroy(game, 1, 0);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.ended);
		expect(game.fullState.tanks[0]!.kills).toBe(2);
	});
});
