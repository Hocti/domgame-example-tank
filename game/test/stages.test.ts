// @vitest-environment node
// The campaign's stage files (`assets/stages/`): each a drawn level that plays as it is written,
// and together a course that brings in one new thing a stage (owner, 2026-12-14).
import { describe, it, expect } from 'vitest';
import { levelCells, levelJson, levelMap, levelRules, parseLevel } from '../src/game/levels';
import { campaignConfig } from '../src/game/matchSetup';
import { campaignStages, stageKind } from '../src/game/stages';
import { shopItems } from '../src/game/shop';
import { TanksGame } from '../src/game/TanksGame';
import { SOLO_CONTROLLER } from '../src/game/types';
import { cellCenter } from '../src/game/world';

const stages = campaignStages();
const ids = stages.map((_, i) => [i + 1, i] as const);

describe('the campaign files', () => {
	it('are ten stages: seven line-ups, then one boss, three at once, the giant robot', () => {
		expect(stages.length).toBe(10);
		expect(stages.slice(0, 7).every((s) => stageKind(s).bosses === 0)).toBe(true);
		expect(stages.slice(-3).map((s) => [stageKind(s).bosses, stageKind(s).robot])).toEqual([
			[1, false],
			[3, false],
			[1, true],
		]);
	});

	it.each(ids)('stage %i seats four players side by side, apart from where its enemies start', (_, i) => {
		const level = stages[i]!;
		const cells = levelCells(level);
		const at = (ch: string) => cells.indexOf(ch);
		const xy = (cell: number) => [cell % level.w, Math.floor(cell / level.w)] as const;
		const [x1, y1] = xy(at('1'));
		for (const ch of ['2', '3', '4']) {
			const [x, y] = xy(at(ch));
			expect(Math.max(Math.abs(x - x1), Math.abs(y - y1))).toBe(1);
		}
		const spawns = cells.flatMap((ch, cell) => (ch === 'E' ? [cell] : []));
		expect(spawns.length).toBeGreaterThan(0);
		for (const cell of spawns) {
			const [x, y] = xy(cell);
			expect(Math.abs(x - x1) + Math.abs(y - y1)).toBeGreaterThan(6);
		}
	});

	it.each(ids)('stage %i builds for one player and for four, every tank where the file puts it', (_, i) => {
		for (const seats of [[SOLO_CONTROLLER], [0, 1, 2, 3]]) {
			const game = new TanksGame({ ...campaignConfig(i, seats), seed: 'files' });
			const c = game.fullConst;
			expect(c.foeSpawns.length).toBeGreaterThan(0);
			game.fullState.tanks.slice(0, seats.length).forEach((t, k) => {
				expect([t.x, t.y]).toEqual(cellCenter(c, c.corners[k]!));
			});
			expect(c.map.rows).toEqual(levelMap(stages[i]!).rows);
		}
	});

	it.each(ids)('stage %i lists the correct number of valid shop offers', (_, i) => {
		const shop = levelRules(stages[i]!).shop;
		const count = i === stages.length - 1 ? 0 : i === 8 ? 2 : i === 2 ? 4 : 3;
		expect(shopItems(shop)).toHaveLength(count);
		expect(shop).toHaveLength(count);
		if (i === 8) expect(shop).toEqual(['w.aurora', 'w.money']);
	});

	it('brings in one new thing a stage: trees and walls, strips and tools, a shop, a river, boulders, turrets, rails', () => {
		const has = (i: number, ch: string) => stages[i]!.rows.some((r) => r.includes(ch));
		expect(stages[0]!.rows.join('').replace(/[.TB1234E]/g, '')).toBe('');
		const firsts = [
			['=', 1],
			['$', 2],
			['~', 3],
			['R', 4],
			['@', 5],
			['+', 6],
		] as const;
		for (const [ch, at] of firsts) {
			expect(has(at, ch)).toBe(true);
			for (let k = 0; k < at; k++) expect(has(k, ch)).toBe(false);
		}
		const tools = stages[1]!.items;
		expect(tools).toContain('w.axe');
		expect(tools).toContain('w.hammer');
	});

	it('has a stage with more than one cart, on lines that turn', () => {
		const lines = stages.map(
			(level) => new TanksGame({ ...campaignConfig(stages.indexOf(level)), seed: 'r' }).fullConst.lines
		);
		const yard = lines.find((l) => l.length > 1)!;
		expect(yard).toBeDefined();
		const w = stages[lines.indexOf(yard)]!.w;
		for (const line of yard) {
			const rows = new Set(line.map((cell) => Math.floor(cell / w)));
			const cols = new Set(line.map((cell) => cell % w));
			expect(rows.size > 1 && cols.size > 1).toBe(true);
		}
	});

	it('keeps strong weapons out of the early stages', () => {
		const strong = ['w.rail', 'w.nuke', 'w.aurora', 'w.gatling', 'w.missile', 'w.mortar', 'w.beam', 'w.c4'];
		for (const level of stages.slice(0, 3)) {
			for (const key of level.items) expect(strong).not.toContain(key);
			for (const f of level.foes) expect(strong).not.toContain(`w.${f.weapon ?? ''}`);
		}
	});

	it('starts an enemy that names an enemy start on it, and no other enemy there', () => {
		const i = stages.findIndex((s) => s.foes.some((f) => typeof f.spawn === 'number'));
		const game = new TanksGame({ ...campaignConfig(i), seed: 'spawn' });
		const c = game.fullConst;
		stages[i]!.foes.forEach((f, k) => {
			if (typeof f.spawn !== 'number') return;
			const t = game.fullState.tanks[1 + k]!;
			expect([t.x, t.y]).toEqual(cellCenter(c, c.foeSpawns[f.spawn]!));
		});
		const starters = game.fullState.tanks.filter((t, k) => k > 0 && t.alive).map((t) => `${t.x},${t.y}`);
		expect(new Set(starters).size).toBe(starters.length);
	});

	it('has a stage won on a target while the rest keep coming back', () => {
		const level = stages.find((s) => levelRules(s).win === 'targets')!;
		expect(level.foes.some((f) => f.target)).toBe(true);
		expect(level.foes.some((f) => f.respawn)).toBe(true);
	});

	it.each(ids)('stage %i comes back from Export JSON as it went in, a map row to a line', (_, i) => {
		const level = stages[i]!;
		const text = levelJson(level, '0.0.0', '2026-12-14T00:00:00.000Z');
		const back = parseLevel(JSON.parse(text), 'export');
		expect({ ...back, meta: undefined }).toEqual({ ...level, meta: undefined });
		expect(back.meta).toMatchObject({ format: 1, game: 'tanks', version: '0.0.0' });
		for (const row of level.rows) expect(text).toContain(JSON.stringify(row));
	});
});
