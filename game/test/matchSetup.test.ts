// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { foeGrade } from '../src/game/maps';
import { campaignStages, stageKind } from '../src/game/stages';
import { campaignConfig, versusConfig, versusProblem, versusSeats } from '../src/game/matchSetup';
import type { SeatChoice } from '../src/game/matchSetup';
import { SOLO_CONTROLLER } from '../src/game/types';

const pad = (controllerIndex: number): SeatChoice => ({ kind: 'pad', controllerIndex });
const cpu = (level: number): SeatChoice => ({ kind: 'cpu', level });
const off: SeatChoice = { kind: 'off' };

describe('match setup', () => {
	it('allies every campaign CPU against the one player, who may use any controller', () => {
		const config = campaignConfig(3);
		expect(config.players[0]).toMatchObject({ controllerIndex: SOLO_CONTROLLER, cpu: 0, team: 0 });
		expect(config.players.slice(1, 1 + campaignStages()[3]!.foes.length).map((p) => [p.cpu, p.hp, p.after])).toEqual(
			campaignStages()[3]!.foes.map((f) => [f.level, f.hp, f.after])
		);
		expect(config.players.slice(1, 1 + campaignStages()[3]!.foes.length).map((p) => [p.armor, p.power])).toEqual(
			campaignStages()[3]!.foes.map((f) => [foeGrade(f.level).armor, foeGrade(f.level).power])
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

	it('seats the players in the order they joined, then as many CPUs as there is room for', () => {
		expect(versusSeats([100, 0], 3, 2)).toEqual([pad(100), pad(0), cpu(2), cpu(2)]);
		expect(versusSeats([100, 0, 1, 103], 3, 2)).toEqual([pad(100), pad(0), pad(1), pad(103)]);
		expect(versusSeats([0], 0, 2)).toEqual([pad(0)]);
		const config = versusConfig('meadow', 0, versusSeats([100, 0], 1, 3));
		expect(config.players.map((p) => [p.controllerIndex, p.cpu, p.team])).toEqual([
			[100, 0, 0],
			[0, 0, 1],
			[-1, 3, 2],
		]);
	});

	it('refuses one controller in two seats and a match of one', () => {
		expect(versusProblem([pad(0), pad(0), off, off])).not.toBe('');
		expect(versusProblem([pad(0), off, off, off])).not.toBe('');
		expect(versusProblem([pad(0), cpu(1), off, off])).toBe('');
	});
});
