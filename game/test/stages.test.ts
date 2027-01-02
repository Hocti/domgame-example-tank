// @vitest-environment node
// The campaign's stage files (`assets/stages/`): each a drawn level that plays as it is written,
// and together a course that brings in one new thing a stage (owner, 2026-12-14).
import { describe, it, expect } from 'vitest';
import { levelCells, levelJson, levelMap, levelRules, parseLevel } from '../src/game/levels';
import { campaignConfig } from '../src/game/matchSetup';
import { campaignStages, stageKind } from '../src/game/stages';
import { ITEMS, gearKind, itemOfKey } from '../src/game/items';
import { shopItems, shopPrice } from '../src/game/shop';
import { destroyTank } from '../src/game/rules';
import { TUNE } from '../src/game/constants';
import { TanksGame } from '../src/game/TanksGame';
import { freshSeat } from '../src/store/campaign';
import { IDLE_INPUT, Phase, SOLO_CONTROLLER, Tile } from '../src/game/types';
import { cellCenter, wallBetween } from '../src/game/world';

const stages = campaignStages();
const ids = stages.map((_, i) => [i + 1, i] as const);

describe('the campaign files', () => {
	it('are fifteen stages: a boss encounter every fifth stage', () => {
		expect(stages.length).toBe(15);
		expect(stages.flatMap((s, i) => (stageKind(s).bosses ? [i + 1] : []))).toEqual([5, 10, 15]);
		expect(stages.filter((s) => stageKind(s).bosses).map((s) => [stageKind(s).bosses, stageKind(s).robot])).toEqual(
			[
				[1, false],
				[3, false],
				[1, true],
			]
		);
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

	it('previews a new counter before every stage after the starting rocket pod', () => {
		const counters = [
			'w.axe',
			't.legs',
			't.racing',
			'w.gatling',
			't.hover',
			'w.drillAxe',
			't.spiked',
			'w.c4',
			'w.nuke',
			'w.missile',
			'w.beam',
			'w.ricochet',
			'w.rockets',
			'w.aurora',
		];
		const previous = new Set<string>();
		stages.forEach((level, i) => {
			const { shop } = levelRules(level);
			expect(level.meta?.note).toBeTruthy();
			if (i === stages.length - 1) return expect(shop).toEqual([]);
			expect(shop[0]).toBe(counters[i]);
			expect(previous.has(shop[0]!)).toBe(false);
			expect(shopItems(shop)).toHaveLength(shop.length);
			expect(new Set(shop).size).toBe(shop.length);
			for (const key of shop) {
				expect(shopPrice(freshSeat(), itemOfKey(key))).toBeGreaterThan(0);
				previous.add(key);
			}
		});
	});

	it.each(ids)('stage %i gates gear behind combat or payment', (_, i) => {
		const level = stages[i]!;
		const cells = levelCells(level);
		level.items.forEach((key, cell) => {
			if (!key) return;
			const id = itemOfKey(key);
			expect(id).toBeGreaterThan(0);
			if (gearKind(id) && key !== 'hpUp' && !(stageKind(level).bosses && ['hpUp', 'mpUp', 'armorUp', 'regenUp'].includes(key)))
				expect(['@', '$']).toContain(cells[cell]);
			if (cells[cell] === '@') expect(ITEMS[id]!.weapon).toBeDefined();
			if (cells[cell] === '$') expect(ITEMS[id]!.price).toBeGreaterThan(0);
		});
		expect(cells.filter((ch) => ch === '$').length).toBeGreaterThanOrEqual(2);
		for (const key of ['heart', 'battery', 'power', 'hpUp'])
			expect(level.items.filter((k) => k === key).length).toBeGreaterThanOrEqual(2);
		if (stageKind(level).bosses)
			cells.forEach((ch, k) => {
				if (ch === '.') expect(level.items[k]).toBeTruthy();
			});
		else expect(level.foes.length).toBeGreaterThanOrEqual(6);
		for (const foe of level.foes) if (foe.weapon || foe.special) expect(foe.level).toBeGreaterThanOrEqual(2);
	});

	it('introduces hazards in order and keeps the authored rail and turret settings', () => {
		for (const [ch, stage] of Object.entries({
			'=': 3,
			'%': 4,
			$: 1,
			'@': 4,
			I: 5,
			'~': 6,
			R: 5,
			'>': 8,
			L: 9,
			X: 6,
			O: 10,
		})) {
			expect(stages.findIndex((s) => s.rows.join('').includes(ch)) + 1).toBe(stage);
		}
		for (const level of stages) {
			const map = levelMap(level);
			expect(map.rows).toEqual(level.rows);
			expect(map.fixedTurrets).toEqual(level.fixedTurrets ?? {});
		}
		expect(stages.filter((s) => s.fixedTurrets)).toHaveLength(9);
		expect(levelMap(stages[10]!).teleporterCycle).toHaveLength(4);
	});

	// Walk on stock wheels without buying, jumping, warping, riding or breaking steel.
	// Only destructible cover may need to be cleared. Even an empty wallet must have a route.
	it.each(ids)('stage %i has a free route to every enemy marker', (_, i) => {
		const { fullState: s, fullConst: c } = new TanksGame({ ...campaignConfig(i), seed: 'route' });
		const blocked = new Set<number>([
			Tile.steel,
			Tile.water,
			Tile.rock,
			Tile.stall,
			Tile.turret,
			Tile.station,
			Tile.teleport,
		]);
		const queue = [c.corners[0]!];
		const distance = new Map([[queue[0]!, 0]]);
		for (const cell of queue) {
			for (const next of [cell - 1, cell + 1, cell - c.w, cell + c.w]) {
				if (next < 0 || next >= s.tile.length || Math.abs((next % c.w) - (cell % c.w)) > 1) continue;
				if (distance.has(next) || blocked.has(s.tile[next]!) || wallBetween(s, c, cell, next)) continue;
				distance.set(next, distance.get(cell)! + 1);
				queue.push(next);
			}
		}
		for (const cell of c.foeSpawns) expect(distance.has(cell), 'marker ' + cell).toBe(true);
		for (const cell of c.stalls) {
			expect(distance.has(cell + c.w) && !wallBetween(s, c, cell, cell + c.w), 'shop ' + cell).toBe(true);
		}
		if ([1, 3, 6, 8, 11, 12, 13].includes(i))
			expect(Math.max(...c.foeSpawns.map((cell) => distance.get(cell)!))).toBeGreaterThan(40);
	});

	it('keeps distant patrols in their sector and fixed guns armed before contact', () => {
		const game = new TanksGame({ ...campaignConfig(11), seed: 'patrol' });
		const { fullState: s, fullConst: c } = game;
		for (let tick = 0; tick < 1200; tick++) game.processFrame([IDLE_INPUT]);
		expect(s.phase).toBe(Phase.play);
		expect(s.tanks[0]!.armor).toBe(s.tanks[0]!.maxArmor);
		for (const cell of c.turrets) expect(s.tile[cell]).toBe(Tile.turret);
		for (const t of s.tanks.slice(1).filter((t) => t.alive)) {
			const [x, y] = cellCenter(c, t.home);
			expect(Math.abs(t.x - x) + Math.abs(t.y - y)).toBeLessThan(6);
		}
	});

	it('protects the starting bay and pairs each northbound battery with triple shot', () => {
		const game = new TanksGame({ ...campaignConfig(12), seed: 'ice' });
		const { fullState: s, fullConst: c } = game;
		expect(c.turrets).toHaveLength(24);
		for (let y = 72; y >= 9; y -= 9) {
			expect(c.map.rows[y]!.slice(4, 9)).toBe('@I@I@');
			expect(stages[12]!.items[(y + 5) * c.w + 6]).toBe('tripleShot');
		}
		for (let tick = 0; tick < 600; tick++) game.processFrame([IDLE_INPUT]);
		for (const cell of c.turrets) expect(s.tile[cell]).toBe(Tile.turret);
		expect(s.tanks[0]!.armor).toBe(s.tanks[0]!.maxArmor);
	});

	it('rewards an elite kill with an attack upgrade', () => {
		const game = new TanksGame({ ...campaignConfig(11), seed: 'elite' });
		const { fullState: s, fullConst: c } = game;
		const elite = c.config.players.findIndex((p) => p.grade === 3);
		expect(s.item).not.toContain(itemOfKey('atkUp'));
		destroyTank(s, c, elite, 0);
		expect(s.item).toContain(itemOfKey('atkUp'));
	});

	it('has a stage with more than one cart, on lines that turn', () => {
		const lines = stages.map(
			(level) => new TanksGame({ ...campaignConfig(stages.indexOf(level)), seed: 'r' }).fullConst.lines
		);
		expect(TUNE.CART_FARE).toBe(1);
		const yard = lines[5]!;
		expect(yard).toHaveLength(6);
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

	it.each(ids)('stage %i reserves distinct markers and can deploy every wave', (_, i) => {
		const game = new TanksGame({ ...campaignConfig(i), seed: 'spawn' });
		const c = game.fullConst;
		const level = stages[i]!;
		expect(level.foes.map((f) => f.cell).sort()).toEqual([...c.foeSpawns].sort());
		let fallen = 0;
		level.foes.forEach((f, k) => {
			expect(f.after).toBeLessThanOrEqual(fallen);
			if (!f.respawn) fallen++;
			const t = game.fullState.tanks[1 + k]!;
			expect([t.x, t.y]).toEqual(cellCenter(c, f.cell!));
		});
	});

	// Exercise the real reserve, win, wreck and coin sweep code. Take no turret bounties,
	// sell no equipment and never farm a respawning escort.
	it.each(ids)('stage %i can finish its waves and fund the next featured item solo', (_, i) => {
		const game = new TanksGame({ ...campaignConfig(i), seed: 'payout' });
		const { fullState: s, fullConst: c } = game;
		for (let tick = 0; tick < TUNE.READY_FRAMES + 1200 && s.phase !== Phase.ended; tick++) {
			if (s.phase === Phase.play) {
				for (const [k, tank] of s.tanks.entries()) {
					const p = c.config.players[k]!;
					if (p.cpu && !p.respawn && tank.alive && tank.shield === 0) destroyTank(s, c, k, 0);
				}
			}
			game.processFrame([IDLE_INPUT]);
		}
		expect(s.winner).toBe(0);
		const first = levelRules(stages[i]!).shop[0];
		if (first) expect(s.tanks[0]!.money).toBeGreaterThanOrEqual(shopPrice(freshSeat(), itemOfKey(first)));
		expect(s.tanks[0]!.money).toBeGreaterThanOrEqual(stageKind(stages[i]!).bosses ? 240 : 120);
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
