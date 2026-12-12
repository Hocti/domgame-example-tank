// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { FPS, TUNE } from '../src/game/constants';
import { Item } from '../src/game/items';
import { campaignConfig, levelConfig } from '../src/game/matchSetup';
import { blankLevel } from '../src/game/levels';
import { collapseTick, ringCount, ringOf, shrinkStart } from '../src/game/shrink';
import { Phase, Tile } from '../src/game/types';
import { cpu, human, place, run, startGame } from './helpers';

const ROWS = ['1.....2', '.......', '.......', '.......', '.......', '.......', '3.....4'];
/** A time limit as long as the collapse itself, so it starts with the match. */
const LIMIT = { timeLimitSec: 30 };

describe('the shrinking arena', () => {
	it('gives a stage and a drawn level two minutes, and a sandbag level no limit', () => {
		expect(campaignConfig(0).timeLimitSec).toBe(TUNE.SOLO_TIME_LIMIT);
		expect(TUNE.SOLO_TIME_LIMIT).toBe(120);
		const level = blankLevel('a', 'A');
		expect(levelConfig(level).timeLimitSec).toBe(TUNE.SOLO_TIME_LIMIT);
		expect(levelConfig({ ...level, options: { sandbag: true } }).timeLimitSec).toBe(0);
	});

	it('starts collapsing SHRINK_FRAMES before the time is up and ends exactly on it', () => {
		const game = startGame(ROWS, [human(0), human(1)], { timeLimitSec: 120 });
		const c = game.fullConst;
		expect(ringCount(c)).toBe(4);
		expect(shrinkStart(c)).toBe(TUNE.READY_FRAMES + 120 * FPS - TUNE.SHRINK_FRAMES);
		expect(collapseTick(c, ringCount(c) - 1)).toBe(TUNE.READY_FRAMES + 120 * FPS);
		expect(collapseTick(c, 0)).toBeGreaterThan(shrinkStart(c));
	});

	it('never collapses without a time limit', () => {
		const game = startGame(ROWS, [human(0), human(1)]);
		run(game, 4000);
		expect(game.fullState.shrinking).toBe(false);
		expect(game.fullState.tile.includes(Tile.gone)).toBe(false);
	});

	it('blows the outer ring away first, with whatever lay there, and destroys a tank standing on it', () => {
		const game = startGame(ROWS, [human(0), human(1)], LIMIT);
		const s = game.fullState;
		const c = game.fullConst;
		const [a, b] = s.tanks;
		place(a!, 3.5, 3.5);
		s.item[1] = Item.gem;
		b!.shield = 9999;
		run(game, collapseTick(c, 0) - s.tick);
		expect(s.shrinking).toBe(true);
		expect(s.tile[0]).not.toBe(Tile.gone);
		run(game, 1);
		for (let cell = 0; cell < s.tile.length; cell++) expect(s.tile[cell] === Tile.gone).toBe(ringOf(c, cell) === 0);
		expect(s.item[1]).toBe(Item.none);
		expect(b!.alive).toBe(false);
		expect(a!.alive).toBe(true);
		expect(s.winner).toBe(0);
	});

	it('cannot be driven onto once gone', () => {
		const game = startGame(ROWS, [human(0), human(1)], LIMIT);
		const s = game.fullState;
		const [a, b] = s.tanks;
		place(a!, 2.5, 3.5);
		place(b!, 3.5, 3.5);
		b!.shield = 99999;
		a!.shield = 99999;
		run(game, collapseTick(game.fullConst, 0) - s.tick + 1);
		run(game, 60, { mx: -4 });
		expect(a!.alive).toBe(true);
		expect(a!.x).toBeGreaterThan(1.3);
	});

	it('does not wedge a tank that was hanging over the edge when it went', () => {
		const game = startGame(ROWS, [human(0), human(1)], LIMIT);
		const s = game.fullState;
		const [a, b] = s.tanks;
		place(a!, 3.5, 1.04);
		place(b!, 3.5, 3.5);
		run(game, collapseTick(game.fullConst, 0) - s.tick + 1);
		expect(a!.alive).toBe(true);
		run(game, 30, { my: 4 });
		expect(a!.y).toBeGreaterThan(1.5);
	});

	it('leaves nobody standing when the time is up: a draw', () => {
		const game = startGame(ROWS, [human(0), human(1)], LIMIT);
		const s = game.fullState;
		place(s.tanks[0]!, 3.5, 3.5);
		place(s.tanks[1]!, 3.5, 3.5);
		run(game, 30 * FPS + 1);
		expect(s.tanks.some((t) => t.alive)).toBe(false);
		expect(s.phase).toBe(Phase.ended);
		expect(s.winner).toBe(-1);
		expect(s.tile.every((tile) => tile === Tile.gone)).toBe(true);
	});

	it('brings a tank with lives left back on ground that is still there', () => {
		const game = startGame(ROWS, [human(0), human(1)], { ...LIMIT, lives: 2 });
		const s = game.fullState;
		const [a, b] = s.tanks;
		place(a!, 3.5, 3.5);
		a!.shield = 99999;
		run(game, collapseTick(game.fullConst, 0) - s.tick + 1);
		expect(b!.alive).toBe(false);
		run(game, TUNE.RESPAWN_FRAMES);
		expect(s.tanks[1]!.alive).toBe(true);
		expect(s.tile[Math.floor(s.tanks[1]!.y) * 7 + Math.floor(s.tanks[1]!.x)]).not.toBe(Tile.gone);
	});

	it('sends a CPU inward before its ring goes', () => {
		const game = startGame(ROWS, [cpu(0, 3), human(1)], LIMIT);
		const s = game.fullState;
		const c = game.fullConst;
		place(s.tanks[1]!, 3.5, 3.5);
		s.tanks[1]!.shield = 99999;
		s.tanks[0]!.shield = 99999;
		run(game, collapseTick(c, 1) - s.tick + 1);
		expect(s.tanks[0]!.alive).toBe(true);
	});
});
