// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BASE_HP, LIFE_HP_CUT, RESPAWN_FRAMES, RESPAWN_SHIELD } from '../src/game/constants';
import { Weapon } from '../src/game/items';
import { hurtTank } from '../src/game/rules';
import { Phase } from '../src/game/types';
import { human, run, startGame } from './helpers';

const open = ['1......2', '........', '3......4'];

function destroy(game: ReturnType<typeof startGame>, j: number, by = -1): void {
	const t = game.fullState.tanks[j]!;
	hurtTank(game.fullState, j, t.hp + t.sp + 1, by);
}

describe('lives', () => {
	it('a single life ends the match as before', () => {
		const game = startGame(open, [human(0), human(1)]);
		expect(game.fullState.tanks[0]!.maxHp).toBe(BASE_HP);
		destroy(game, 1);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.ended);
		expect(game.fullState.winner).toBe(0);
	});

	it('with three lives every tank has less HP, and a destroyed one comes back at its corner', () => {
		const game = startGame(open, [human(0), human(1)], { lives: 3 });
		const before = game.fullState.tanks[1]!;
		expect(before.maxHp).toBe(BASE_HP - 2 * LIFE_HP_CUT);
		const corner = [before.x, before.y];
		before.x = 4.5;
		before.weapons |= 1 << Weapon.beam;
		destroy(game, 1);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.play);
		run(game, RESPAWN_FRAMES - 1);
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
		run(game, RESPAWN_FRAMES + 1);
		const t = game.fullState.tanks[1]!;
		hurtTank(game.fullState, 1, 30, 0);
		expect(t.hp).toBe(t.maxHp);
		run(game, RESPAWN_SHIELD);
		hurtTank(game.fullState, 1, 30, 0);
		expect(t.hp).toBe(t.maxHp - 30);
	});

	it('the match ends once the last life is gone, and the killer takes half the money', () => {
		const game = startGame(open, [human(0), human(1)], { lives: 2 });
		game.fullState.tanks[1]!.money = 40;
		destroy(game, 1, 0);
		expect(game.fullState.tanks[1]!.money).toBe(20);
		run(game, RESPAWN_FRAMES + RESPAWN_SHIELD + 2);
		destroy(game, 1, 0);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.ended);
		expect(game.fullState.tanks[0]!.kills).toBe(2);
	});
});
