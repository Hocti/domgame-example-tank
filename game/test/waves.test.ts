// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BASE_SP } from '../src/game/constants';
import { hurtTank } from '../src/game/rules';
import { Phase, type PlayerSetup } from '../src/game/types';
import { human, place, run, startGame } from './helpers';

const open = ['1......2', '........', '........', '3......4'];

function foe(hp: number, after = 0): PlayerSetup {
	return { controllerIndex: -1, cpu: 1, team: 1, color: 1, hp, after };
}

function destroy(game: ReturnType<typeof startGame>, j: number): void {
	const t = game.fullState.tanks[j]!;
	hurtTank(game.fullState, j, t.hp + t.sp + 1, 0);
}

describe('waves of enemies', () => {
	it('gives a weak enemy the HP it was set, and no special supply', () => {
		const game = startGame(open, [human(0), foe(20)]);
		const [me, enemy] = game.fullState.tanks;
		expect([enemy!.hp, enemy!.maxHp, enemy!.sp]).toEqual([20, 20, 0]);
		expect(me!.sp).toBe(BASE_SP);
	});

	it('holds a reinforcement back until enough of its side has fallen', () => {
		const game = startGame(open, [human(0), foe(20), foe(20), foe(60, 2)]);
		const tough = (): boolean => game.fullState.tanks[3]!.alive;
		expect(game.fullState.tanks[3]!.reserve).toBe(true);
		run(game, 60);
		expect(tough()).toBe(false);
		destroy(game, 1);
		run(game, 2);
		expect(tough()).toBe(false);
		destroy(game, 2);
		run(game, 2);
		expect(tough()).toBe(true);
		expect(game.fullState.tanks[3]!.hp).toBe(60);
		expect(game.fullState.tanks[3]!.shield).toBeGreaterThan(0);
		expect(game.fullState.phase).toBe(Phase.play);
	});

	it('rolls a reinforcement out at the corner farthest from every tank', () => {
		const game = startGame(open, [human(0), foe(20), foe(60, 1)]);
		place(game.fullState.tanks[0]!, 6.5, 2.5);
		destroy(game, 1);
		run(game, 2);
		expect(game.fullState.tanks[2]!.home).toBe(0);
	});

	it('is won only once the last reinforcement is destroyed too', () => {
		const game = startGame(open, [human(0), foe(20), foe(60, 1)]);
		destroy(game, 1);
		run(game, 2);
		expect(game.fullState.phase).toBe(Phase.play);
		game.fullState.tanks[2]!.shield = 0;
		destroy(game, 2);
		run(game, 2);
		expect(game.fullState.phase).toBe(Phase.ended);
		expect(game.fullState.winner).toBe(0);
		expect(game.fullState.tanks[0]!.kills).toBe(2);
	});

	it('is lost with enemies still waiting', () => {
		const game = startGame(open, [human(0), foe(20), foe(60, 1)]);
		hurtTank(game.fullState, 0, 999, 1);
		run(game, 2);
		expect(game.fullState.winner).toBe(1);
	});
});
