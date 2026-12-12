// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { STAGES } from '../src/game/maps';
import { campaignConfig, versusConfig, versusProblem } from '../src/game/matchSetup';
import type { SeatChoice } from '../src/store/settings';
import { ANY_CONTROLLER } from '../src/game/types';

const pad = (controllerIndex: number): SeatChoice => ({ kind: 'pad', controllerIndex });
const cpu = (level: number): SeatChoice => ({ kind: 'cpu', level });
const off: SeatChoice = { kind: 'off' };

describe('match setup', () => {
	it('allies every campaign CPU against the one player, who may use any controller', () => {
		const config = campaignConfig(3);
		expect(config.players[0]).toMatchObject({ controllerIndex: ANY_CONTROLLER, cpu: 0, team: 0 });
		expect(config.players.slice(1).map((p) => [p.cpu, p.hp, p.after])).toEqual(
			STAGES[3]!.foes.map((f) => [f.level, f.hp, f.after])
		);
		expect(config.solo).toBe(true);
		expect(new Set(config.players.slice(1).map((p) => p.team))).toEqual(new Set([1]));
	});

	it('gives every versus seat its own team and keeps the seat colour when a seat is empty', () => {
		const config = versusConfig('meadow', 120, [pad(0), off, cpu(3), pad(100)]);
		expect(config.players.map((p) => [p.team, p.color, p.cpu])).toEqual([
			[0, 0, 0],
			[2, 2, 3],
			[3, 3, 0],
		]);
	});

	it('refuses one controller in two seats and a match of one', () => {
		expect(versusProblem([pad(0), pad(0), off, off])).not.toBe('');
		expect(versusProblem([pad(0), off, off, off])).not.toBe('');
		expect(versusProblem([pad(0), cpu(1), off, off])).toBe('');
	});
});
