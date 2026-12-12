// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { MAPS, STAGES, getMap } from '../src/game/maps';
import { buildConst, buildState } from '../src/game/TanksGame';
import { Tile } from '../src/game/types';
import { cpu } from './helpers';

const four = [cpu(0), cpu(1), cpu(2), cpu(3)];

describe.each(MAPS.map((m) => [m.id, m] as const))('map %s', (_, map) => {
	const c = buildConst({ mapId: map.id, players: four, timeLimitSec: 0, seed: 's' });
	const s = buildState(c);

	it('is rectangular, with four spawns and a price tag on every stall', () => {
		expect(map.rows.every((row) => row.length === map.w)).toBe(true);
		expect(s.tanks).toHaveLength(4);
		expect(c.stalls).toHaveLength(map.stalls.length);
	});

	// Rocks, water and steel are what a starting tank cannot shoot through.
	it('joins every spawn to every other without crossing rock, water or steel', () => {
		const open = (cell: number): boolean => {
			const tile = s.tile[cell]!;
			return tile !== Tile.rock && tile !== Tile.water && tile !== Tile.steel && tile !== Tile.shop;
		};
		const start = Math.floor(s.tanks[0]!.y) * c.w + Math.floor(s.tanks[0]!.x);
		const seen = new Set([start]);
		const queue = [start];
		while (queue.length) {
			const at = queue.pop()!;
			const x = at % c.w;
			const y = Math.floor(at / c.w);
			for (const [nx, ny] of [
				[x + 1, y],
				[x - 1, y],
				[x, y + 1],
				[x, y - 1],
			] as const) {
				if (nx < 0 || ny < 0 || nx >= c.w || ny >= c.h) continue;
				const to = ny * c.w + nx;
				if (seen.has(to) || !open(to)) continue;
				seen.add(to);
				queue.push(to);
			}
		}
		for (const t of s.tanks) expect(seen.has(Math.floor(t.y) * c.w + Math.floor(t.x))).toBe(true);
	});
});

describe('campaign', () => {
	it('names a real map for every stage and never more than three CPUs', () => {
		for (const stage of STAGES) {
			expect(getMap(stage.mapId)).toBeDefined();
			expect(stage.cpus.length).toBeGreaterThan(0);
			expect(stage.cpus.length).toBeLessThanOrEqual(3);
		}
	});
});
