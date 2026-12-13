// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HIDDEN_ITEMS, ITEMS, Item, Tire, Weapon, itemKey, itemOfKey, tireItem, weaponItem } from '../src/game/items';
import {
	LEVEL_SIZES,
	blankLevel,
	levelCells,
	levelMap,
	paintItem,
	paintTile,
	resizeLevel,
	scatterLoot,
	setWall,
} from '../src/game/levels';
import { levelConfig, versusConfig } from '../src/game/matchSetup';
import { TanksGame } from '../src/game/TanksGame';
import { Phase, Tile, Wall } from '../src/game/types';
import { wallBetween } from '../src/game/world';
import { run } from './helpers';

const fresh = () => blankLevel('a', 'Test', LEVEL_SIZES[0]);

describe('item keys', () => {
	it('name every item, and read back to the same item — or to none, for one out of the game for now', () => {
		for (let item = 1; item < ITEMS.length; item++) {
			expect(itemKey(item)).not.toBe('');
			expect(itemOfKey(itemKey(item))).toBe(HIDDEN_ITEMS.includes(item) ? Item.none : item);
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
		const c = new TanksGame(levelConfig(level)).fullConst;
		expect(wallBetween(c, 14, 15)).toBe(true);
		expect(wallBetween(c, 14, 14 + level.w)).toBe(true);
		expect(level.walls[0]).toBe(0);
		setWall(level, 15, 'left', false);
		expect(level.walls[15]! & Wall.west).toBe(0);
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
	it('is read as a map: stalls sell the item laid on them, a lone teleporter is left out', () => {
		const level = fresh();
		paintTile(level, 3, '$');
		paintItem(level, 3, 'w.rail');
		paintTile(level, 5, 'O');
		paintTile(level, 6, 'O');
		paintTile(level, 7, 'O');
		const map = levelMap(level);
		expect(map.stalls).toEqual([weaponItem(Weapon.rail)]);
		expect(map.rows[0]).toBe('1..$.OO.....2');
		const game = new TanksGame(levelConfig(level));
		expect(game.fullConst.teleports).toEqual([5, 6]);
		expect(game.fullState.tile[3]).toBe(Tile.stall);
	});

	it('pits one player against the enemies the level names', () => {
		const level = fresh();
		const config = levelConfig(level);
		expect(config.solo).toBe(true);
		expect(config.players.slice(1).map((p) => p.hp)).toEqual(level.foes.map((f) => f.hp));
		const game = new TanksGame(config);
		run(game, 60 * 240);
		expect(game.fullState.winner).toBe(1);
	});

	it('is an arena for a free-for-all too', () => {
		const level = fresh();
		paintTile(level, 20, 'B');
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
		expect(game.fullState.tile[20]).toBe(Tile.brick);
		run(game, 60 * 150);
		expect(game.fullState.phase).toBe(Phase.over);
	});
});
