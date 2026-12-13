// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { generateMap } from '../src/game/mapgen';
import { RECIPES, STAGES, getRecipe } from '../src/game/maps';
import { ITEMS, Item } from '../src/game/items';
import { TUNE } from '../src/game/constants';
import { buildConst, buildState } from '../src/game/TanksGame';
import { Tile } from '../src/game/types';
import { wallBetween } from '../src/game/world';
import { cpu } from './helpers';

const four = [cpu(0), cpu(1), cpu(2), cpu(3)];
const SEEDS = ['a', 'b', 'c', 'd', 'e'];
const cases = RECIPES.flatMap((r) => SEEDS.map((seed) => [r.id, seed] as const));

describe.each(cases)('map %s, seed %s', (mapId, seed) => {
	const c = buildConst({ mapId, players: four, timeLimitSec: 0, seed });
	const s = buildState(c);
	const n = c.w * c.h;
	const spawns = s.tanks.map((t) => Math.floor(t.y) * c.w + Math.floor(t.x));

	it('is rectangular, with four spawns and a price tag on every stall', () => {
		expect(c.map.rows.every((row) => row.length === c.w)).toBe(true);
		expect(s.tanks).toHaveLength(4);
		expect(c.stalls).toHaveLength(c.map.stalls.length);
		for (const cell of c.stalls) expect(ITEMS[s.item[cell]!]!.price).toBeGreaterThan(0);
	});

	it('keeps trees, walls, rocks and turrets to half the map at most', () => {
		const blocks = s.tile.filter(
			(t) => t === Tile.tree || t === Tile.brick || t === Tile.rock || t === Tile.steel || t === Tile.turret
		);
		expect(blocks.length / n).toBeLessThanOrEqual(0.5);
	});

	it('hands out power-ups in about a fifth of all cells, and coins of different sizes', () => {
		const power = s.item.filter((item) => item !== Item.none && !ITEMS[item]!.money);
		expect(power.length / n).toBeGreaterThanOrEqual(0.15);
		const coins = new Set(s.item.filter((item) => ITEMS[item]?.money));
		expect(coins.size).toBeGreaterThanOrEqual(3);
	});

	it('leaves nothing empty but the spawns, the track, the teleporters and steel', () => {
		const bare = s.tile.flatMap((tile, cell) =>
			s.item[cell] === Item.none &&
			!spawns.includes(cell) &&
			![Tile.rail, Tile.station, Tile.teleport, Tile.steel].includes(tile as never)
				? [cell]
				: []
		);
		expect(bare).toEqual([]);
	});

	// Rock, water, steel and turrets are what a starting tank cannot shoot or drive through.
	it('joins every spawn to every other without crossing rock, water, steel, a turret or a wall', () => {
		const open = (cell: number): boolean => {
			const tile = s.tile[cell]!;
			return ![Tile.rock, Tile.water, Tile.steel, Tile.turret, Tile.stall].includes(tile as never);
		};
		const seen = new Set([spawns[0]!]);
		const queue = [spawns[0]!];
		while (queue.length) {
			const at = queue.pop()!;
			const x = at % c.w;
			for (const to of [x > 0 ? at - 1 : -1, x < c.w - 1 ? at + 1 : -1, at - c.w, at + c.w]) {
				if (to < 0 || to >= n || seen.has(to) || !open(to) || wallBetween(c, at, to)) continue;
				seen.add(to);
				queue.push(to);
			}
		}
		for (const cell of spawns) expect(seen.has(cell)).toBe(true);
	});

	it('generates the same arena from the same seed, and another from another', () => {
		const again = generateMap(getRecipe(mapId), seed);
		expect(again.rows).toEqual(c.map.rows);
		expect(generateMap(getRecipe(mapId), `${seed}!`).rows).not.toEqual(c.map.rows);
	});
});

describe('campaign', () => {
	it('names a real map for every stage, opens with at most three weak enemies, and grows more dangerous', () => {
		for (const stage of STAGES) expect(getRecipe(stage.mapId)).toBeDefined();
		const lineUps = STAGES.filter((stage) => !stage.bosses);
		for (const stage of lineUps) {
			const starters = stage.foes.filter((f) => f.after === 0);
			expect(starters.length).toBeGreaterThan(0);
			expect(starters.length).toBeLessThanOrEqual(3);
			for (const f of starters) expect(f.hp).toBeLessThanOrEqual(TUNE.BASE_HP * 0.4);
			const last = stage.foes[stage.foes.length - 1]!;
			expect(last.after).toBeGreaterThan(0);
			expect(last.hp).toBeGreaterThan(starters[0]!.hp);
			expect(last.after).toBeLessThan(stage.foes.length);
		}
		const turrets = lineUps.map((stage) => getRecipe(stage.mapId).turrets);
		expect(turrets[0]).toBe(0);
		expect(turrets[turrets.length - 1]).toBe(Math.max(...turrets));
	});

	it('ends with the bosses: one alone, then three at once, then the giant robot', () => {
		expect(STAGES.slice(-3).map((stage) => [stage.bosses, stage.foes.length, stage.robot ?? false])).toEqual([
			[1, 0, false],
			[3, 0, false],
			[1, 0, true],
		]);
		expect(STAGES.slice(0, -3).every((stage) => !stage.bosses)).toBe(true);
	});
});
