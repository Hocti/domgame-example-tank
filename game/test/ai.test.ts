// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TanksGame } from '../src/game/TanksGame';
import { RECIPES } from '../src/game/maps';
import { campaignStages, stageKind } from '../src/game/stages';
import { campaignConfig } from '../src/game/matchSetup';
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

	// Enemies with a sight roam until they find the player: one hidden where they never look is
	// still undone by the clock, as the arena collapses under it.
	it.each(campaignStages().map((_, i) => [i + 1, i] as const))(
		'wins stage %i against a player who never moves',
		(_, stage) => {
			const config = { ...campaignConfig(stage), seed: 'idle' };
			const game = new TanksGame(config);
			for (let k = 0; k < (config.timeLimitSec || 150) + 10 && game.fullState.tanks[0]!.alive; k++) run(game, 60);
			expect(game.fullState.tanks[0]!.alive).toBe(false);
			run(game, 60 * 5);
			expect(game.fullState.winner).toBe(1);
		},
		30_000 // Simulate all nine minutes of the labyrinth, including collapse.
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
