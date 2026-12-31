// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ITEMS, Item, Tire, Weapon, itemKey, itemOfKey, tireItem, weaponItem } from '../src/game/items';
import {
	LEVEL_SIZES,
	blankLevel,
	eraseWalls,
	levelJson,
	orderedTeleporters,
	paintEnemy,
	paintFixedTurret,
	parseLevel,
	levelCells,
	levelMap,
	paintItem,
	paintTile,
	resizeLevel,
	scatterLoot,
	setWall,
} from '../src/game/levels';
import { levelConfig, levelVersusTestConfig, versusConfig } from '../src/game/matchSetup';
import { cpuInput } from '../src/game/ai';
import { TanksGame } from '../src/game/TanksGame';
import { BulletKind, Phase, Tile, Wall } from '../src/game/types';
import { hitTile } from '../src/game/rules';
import { wallBetween } from '../src/game/world';
import { destroy, place, run } from './helpers';
import { FPS, TUNE } from '../src/game/constants';

const fresh = () => blankLevel('a', 'Test', LEVEL_SIZES[0]);

describe('item keys', () => {
	it('name every item, and read back to the same item', () => {
		for (let item = 1; item < ITEMS.length; item++) {
			expect(itemKey(item)).not.toBe('');
			expect(itemOfKey(itemKey(item))).toBe(item);
		}
		expect(new Set(ITEMS.map((_, item) => itemKey(item))).size).toBe(ITEMS.length);
	});

	it('are names, not numbers', () => {
		expect(itemKey(Item.gem)).toBe('gem');
		expect(itemKey(weaponItem(Weapon.axe))).toBe('w.axe');
		expect(itemKey(tireItem(Tire.spiked))).toBe('t.spiked');
		expect(itemOfKey('w.no-such-weapon')).toBe(Item.none);
	});
});

describe('drawing a level', () => {
	it('starts as open floor with a start in each corner', () => {
		const level = fresh();
		expect(level.rows[0]).toBe('1...........2');
		expect(level.rows[level.h - 1]).toBe('3...........4');
		expect(level.rows).toHaveLength(9);
	});

	it('moves a start corner instead of copying it, and never paints over one', () => {
		const level = fresh();
		paintTile(level, 5, '1');
		expect(levelCells(level).filter((ch) => ch === '1')).toHaveLength(1);
		expect(level.rows[0]![5]).toBe('1');
		expect(level.rows[0]![0]).toBe('.');
		paintTile(level, 5, 'T');
		expect(level.rows[0]![5]).toBe('1');
	});

	it('lays items on terrain, but not on steel, a teleporter or a start corner', () => {
		const level = fresh();
		paintTile(level, 1, 'T');
		paintItem(level, 1, 'gem');
		paintItem(level, 0, 'gem');
		paintItem(level, 2, 'gem');
		paintTile(level, 2, '#');
		expect(level.items.slice(0, 3)).toEqual(['', 'gem', '']);
	});

	it('builds edge walls on any side of a cell', () => {
		const level = fresh();
		setWall(level, 14, 'right', true);
		setWall(level, 14, 'bottom', true);
		setWall(level, 0, 'top', true);
		const game = new TanksGame(levelConfig(level));
		const c = game.fullConst;
		expect(wallBetween(game.fullState, c, 14, 15)).toBe(true);
		expect(wallBetween(game.fullState, c, 14, 14 + level.w)).toBe(true);
		expect(level.walls[0]).toBe(0);
		setWall(level, 15, 'left', false);
		expect(level.walls[15]! & Wall.west).toBe(0);
	});

	it('erases each shared edge without touching a neighbouring wall', () => {
		const level = fresh();
		const cell = 14;
		for (const side of ['top', 'left', 'bottom', 'right'] as const) setWall(level, cell, side, true);
		setWall(level, 15, 'bottom', true);
		eraseWalls(level, cell);
		expect(level.walls.flatMap((bits, at) => bits ? [at] : [])).toEqual([15 + level.w]);
	});

	it('keeps all four starts when it is made smaller, and the drawing when made larger', () => {
		const level = blankLevel('a', 'Test', LEVEL_SIZES[2]);
		paintTile(level, 2, 'R');
		resizeLevel(level, LEVEL_SIZES[0]!);
		expect(level.rows).toHaveLength(9);
		expect(level.rows[0]).toHaveLength(13);
		for (const ch of ['1', '2', '3', '4']) expect(levelCells(level).filter((c) => c === ch)).toHaveLength(1);
		expect(level.rows[0]![2]).toBe('R');
		expect(level.items).toHaveLength(13 * 9);
		resizeLevel(level, LEVEL_SIZES[1]!);
		expect(level.rows[0]![2]).toBe('R');
		expect(level.walls).toHaveLength(17 * 13);
	});

	it('fills what is empty with loot, and leaves what was placed', () => {
		const level = fresh();
		paintItem(level, 3, 'w.axe');
		scatterLoot(level, 'seed');
		expect(level.items[3]).toBe('w.axe');
		expect(level.items[0]).toBe('');
		expect(level.items.filter((key) => key === '').length).toBe(4);
	});
});

describe('playing a level', () => {
	it('sells the item on a stall and leaves out an unconnected pad', () => {
		const level = fresh();
		paintTile(level, 3, '$');
		paintItem(level, 3, 'w.rail');
		paintTile(level, 5, 'O');
		const map = levelMap(level);
		expect(map.stalls).toEqual([weaponItem(Weapon.rail)]);
		expect(map.rows[0]).toBe('1..$........2');
		expect(new TanksGame(levelConfig(level)).fullState.tile[3]).toBe(Tile.stall);
	});

	it('warps to the next drawn pad and stays there until the tank enters another pad', () => {
		const level = fresh();
		for (const cell of [6, 4, 8]) paintTile(level, cell, 'O');
		paintEnemy(level, 45, { level: 1, hp: 80, after: 0 });
		const saved = parseLevel(JSON.parse(levelJson(level, 'test', 'now')), 'test');
		const game = new TanksGame(levelConfig(saved));
		expect([...game.fullConst.teleportTo]).toEqual([[6, 4], [4, 8], [8, 6]]);
		run(game, TUNE.READY_FRAMES);
		const tank = game.fullState.tanks[0]!;
		for (const [from, to] of game.fullConst.teleportTo) {
			place(tank, from + 0.5, 0.5);
			tank.cell = -1;
			run(game, 2);
			expect(tank.cell).toBe(to);
		}
		paintTile(saved, 4, '.');
		resizeLevel(saved, LEVEL_SIZES[1]!);
		expect(orderedTeleporters(saved)).toEqual([6, 8]);
	});

	it('uses enemy markers for both timed and kill-triggered deployment, and for respawn', () => {
		const level = fresh();
		paintEnemy(level, 20, { level: 1, hp: 45, power: 1.25, weapon: 'shotgun', after: 0, target: true });
		paintEnemy(level, 44, { level: 2, hp: 70, after: 1, delaySec: 2, target: true });
		paintEnemy(level, 70, { level: 1, hp: 20, after: 0, target: false, respawn: true });
		const saved = parseLevel(JSON.parse(levelJson(level, 'test', 'now')), 'test');
		const game = new TanksGame(levelConfig(saved));
		expect(game.fullState.tanks[1]).toMatchObject({ home: 20, hp: 45, weapon: Weapon.shotgun, power: 1.25 });
		expect(game.fullState.tanks[2]).toMatchObject({ alive: false, reserve: true });
		run(game, TUNE.READY_FRAMES);
		destroy(game, 3, 0);
		run(game, 2 * FPS + 1);
		expect(game.fullState.tanks[2]!.alive).toBe(false);
		destroy(game, 1, 0);
		run(game, 1);
		expect(game.fullState.tanks[2]).toMatchObject({ home: 44, hp: 70, alive: true });
		run(game, TUNE.RESPAWN_FRAMES);
		expect(game.fullState.tanks[3]).toMatchObject({ home: 70, hp: 20, alive: true });
		game.fullState.tanks[2]!.shield = 0;
		destroy(game, 2, 0);
		run(game, 1);
		expect(game.fullState.winner).toBe(0);
	});

	it('keeps enemy settings with the cell on edits and removes them with the cell', () => {
		const level = fresh();
		paintEnemy(level, 20, { level: 1, hp: 50, after: 0 });
		paintEnemy(level, 20, { level: 3, hp: 100, after: 0 });
		resizeLevel(level, LEVEL_SIZES[1]!);
		expect(level.foes).toMatchObject([{ cell: 24, level: 3, hp: 100 }]);
		paintTile(level, 24, 'T');
		expect(level.foes).toEqual([]);
	});

	it('assigns versus test seats to independent or paired teams and gives map enemies a hostile faction', () => {
		const level = fresh();
		paintEnemy(level, 20, { level: 3, hp: 50, after: 0, target: true });
		expect(levelVersusTestConfig(level).players.map((p) => p.team)).toEqual([0, 1, 2, 3, 4]);
		level.options = { versusTeams: 2 };
		const game = new TanksGame(levelVersusTestConfig(level));
		expect(game.fullConst.config.players.map((p) => p.team)).toEqual([0, 1, 0, 1, 4]);
		expect(game.fullState.tanks[4]!.home).toBe(20);
		expect(game.fullState.tanks[1]!.home).not.toBe(20);
		const marker = game.fullState.tanks[4]!;
		place(game.fullState.tanks[1]!, marker.x + 1, marker.y);
		cpuInput(game.fullState, game.fullConst, 4);
		expect(marker.ai.target).toBe(1);
	});

	it('tests with zero CPU players and warns before firing a fixed laser along its set direction', () => {
		const level = fresh();
		level.options = { testCpus: 0 };
		paintFixedTurret(level, 16, { dir: 0, intervalSec: 2 });
		paintItem(level, 16, itemKey(weaponItem(Weapon.aurora)));
		const saved = parseLevel(JSON.parse(levelJson(level, 'test', 'now')), 'test');
		const config = levelVersusTestConfig(saved);
		expect(config.players).toHaveLength(1);
		const game = new TanksGame(config);
		const player = game.fullState.tanks[0]!;
		place(player, 6.5, 1.5);
		const before = player.hp + player.armor;
		run(game, TUNE.READY_FRAMES + 2 * FPS - 1);
		expect(game.fullState.turretBeams[0]).toMatchObject({ cell: 16, warning: true });
		expect(player.hp + player.armor).toBe(before);
		expect(game.fullState.aim[16]).toBe(0);
		run(game, 2);
		expect(game.fullState.turretBeams[0]).toMatchObject({ cell: 16, warning: false });
		expect(player.hp + player.armor).toBeLessThan(before);
		expect(game.fullState.tile[16]).toBe(Tile.turret);
		const campaign = new TanksGame(levelConfig(saved));
		hitTile(campaign.fullState, campaign.fullConst, 16, [0, 0, 0], 10000, 0);
		place(campaign.fullState.tanks[0]!, 3.5, 1.5);
		run(campaign, TUNE.READY_FRAMES + 1);
		expect(campaign.fullState.tanks[0]!.special).toBe(Weapon.aurora);
		resizeLevel(saved, LEVEL_SIZES[1]!);
		expect(saved.fixedTurrets?.[20]).toEqual({ dir: 0, intervalSec: 2 });
		paintTile(saved, 20, '.');
		expect(saved.fixedTurrets).toEqual({});
	});

	it('fires the special weapon painted on a matching fixed turret and leaves that exact item as loot', () => {
		const level = fresh();
		level.options = { testCpus: 0 };
		paintFixedTurret(level, 16, { dir: 0, intervalSec: 1 });
		const weapon = weaponItem(Weapon.rockets);
		paintItem(level, 16, itemKey(weapon));
		const game = new TanksGame(levelVersusTestConfig(level));
		run(game, TUNE.READY_FRAMES + FPS + 1);
		expect(game.fullState.bullets.some((bullet) => bullet.owner === -1 && bullet.weapon === Weapon.rockets)).toBe(true);
		hitTile(game.fullState, game.fullConst, 16, [0, 0, 0], 10000, 0);
		expect(game.fullState.tile[16]).toBe(Tile.floor);
		expect(game.fullState.item[16]).toBe(weapon);
	});

	it('plants its C4 and detonates it at the next firing interval', () => {
		const level = fresh();
		level.options = { testCpus: 0 };
		paintFixedTurret(level, 16, { dir: 0, intervalSec: 1 });
		paintItem(level, 16, itemKey(weaponItem(Weapon.c4)));
		const game = new TanksGame(levelVersusTestConfig(level));
		run(game, TUNE.READY_FRAMES + FPS + 1);
		expect(game.fullState.bullets[0]).toMatchObject({ kind: BulletKind.c4, fixedTurret: 16 });
		run(game, FPS);
		expect(game.fullState.bullets).toHaveLength(0);
		expect(game.fullState.events.some((e) => e.k === 'blast')).toBe(true);
	});

	it('swings an equipped melee weapon and lets the player collect it after breaking the turret', () => {
		const level = fresh();
		level.options = { testCpus: 0 };
		paintFixedTurret(level, 16, { dir: 0, intervalSec: 1 });
		paintItem(level, 16, itemKey(weaponItem(Weapon.axe)));
		const game = new TanksGame(levelVersusTestConfig(level));
		const tank = game.fullState.tanks[0]!;
		place(tank, 4.5, 1.5);
		const before = tank.hp + tank.armor;
		run(game, TUNE.READY_FRAMES + FPS + 1);
		expect(tank.hp + tank.armor).toBeLessThan(before);
		expect(game.fullState.bullets).toHaveLength(0);
		hitTile(game.fullState, game.fullConst, 16, [0, 0, 0], 10000, 0);
		expect(game.fullState.item[16]).toBe(weaponItem(Weapon.axe));
		run(game, TUNE.MELEE_STOP_FRAMES + 1);
		place(tank, 3.5, 1.5);
		run(game, 1);
		expect(tank.weapons & (1 << Weapon.axe)).not.toBe(0);
	});

	it('applies versus sandbags only to versus CPU seats, with ordinary lives', () => {
		const level = fresh();
		level.options = { versusSandbag: true };
		paintEnemy(level, 40, { level: 1, hp: 50, after: 0, target: true });
		const stage = new TanksGame(levelConfig(level));
		expect(stage.fullConst.versusSandbag).toBe(false);
		const versus = new TanksGame(versusConfig('meadow', 0, [
			{ kind: 'pad', controllerIndex: 0 },
			{ kind: 'cpu', level: 3 },
		], 1, level));
		const cpu = versus.fullState.tanks[1]!;
		const start = [cpu.x, cpu.y];
		run(versus, TUNE.READY_FRAMES + 120);
		expect([cpu.x, cpu.y]).toEqual(start);
		destroy(versus, 1);
		run(versus, 1);
		expect(cpu.respawn).toBe(0);
		expect(versus.fullState.winner).toBe(0);
	});

	it('is an arena for a free-for-all too', () => {
		const level = fresh();
		paintTile(level, 20, 'B');
		paintEnemy(level, 40, { level: 1, hp: 50, after: 0, target: true });
		const game = new TanksGame(
			versusConfig(
				'meadow',
				60,
				[
					{ kind: 'cpu', level: 3 },
					{ kind: 'cpu', level: 3 },
				],
				1,
				level
			)
		);
		expect(game.fullConst.w).toBe(13);
		expect(game.fullState.tanks.map((tank) => tank.home)).toEqual([0, 116]);
		expect(game.fullState.tile[20]).toBe(Tile.brick);
		run(game, 60 * 150);
		expect(game.fullState.phase).toBe(Phase.over);
	});
});
