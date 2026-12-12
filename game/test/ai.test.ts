// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TanksGame } from '../src/game/TanksGame';
import { RECIPES, STAGES } from '../src/game/maps';
import { Phase } from '../src/game/types';
import { DOWN, LEFT, cpu, human, place, run, startGame } from './helpers';

describe('CPU', () => {
	it('shoots through the wall between itself and its target', () => {
		const game = startGame(['1.B.2', '..B..', '3.B.4'], [human(0), cpu(1, 2)]);
		place(game.fullState.tanks[1]!, 4.5, 0.5, LEFT);
		run(game, 2400);
		expect(game.fullState.tanks[0]!.alive).toBe(false);
	});

	it('goes for a repair kit when it is hurt', () => {
		const game = startGame(['1....2', '......', '3...h4'], [human(0), cpu(1, 2)]);
		const b = game.fullState.tanks[1]!;
		place(b, 5.5, 0.5, DOWN);
		b.hp = 30;
		run(game, 120);
		expect(b.hp).toBeGreaterThan(30);
	});

	it.each(STAGES.map((stage, i) => [i + 1, stage] as const))(
		'wins stage %i against a player who never moves',
		(_, stage) => {
			const game = new TanksGame({
				mapId: stage.mapId,
				players: [human(0), ...stage.cpus.map((level) => ({ ...cpu(1, level) }))],
				timeLimitSec: 0,
				seed: 'idle',
			});
			run(game, 60 * 150);
			expect(game.fullState.tanks[0]!.alive).toBe(false);
			expect(game.fullState.winner).toBe(1);
		}
	);

	it.each(RECIPES.map((m) => m.id))('finishes a four-way free-for-all on %s', (mapId) => {
		const game = new TanksGame({
			mapId,
			players: [cpu(0, 3), cpu(1, 2), cpu(2, 2), cpu(3, 1)],
			timeLimitSec: 120,
			seed: 'ffa',
		});
		run(game, 60 * 200);
		expect(game.fullState.phase).toBe(Phase.over);
	});
});
