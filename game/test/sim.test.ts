// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TanksGame } from '../src/game/TanksGame';
import {
	BASE_HP,
	BASE_SP,
	BURN_FRAMES,
	CART_DAMAGE,
	CART_FARE,
	COIN_VALUE,
	HP_UP,
	KILL_REWARD,
	LAVA_IGNITE_FRAMES,
	READY_FRAMES,
} from '../src/game/constants';
import { ITEMS, Item, WEAPONS, Weapon, Wheel } from '../src/game/items';
import { MAPS } from '../src/game/maps';
import { isBlock, isGround } from '../src/game/world';
import { Phase, Tile } from '../src/game/types';
import { cpu, human, run, startGame } from './helpers';

const RIGHT = 0;
const DOWN = 64;

describe('movement', () => {
	it('drives on floor and stops at a tree', () => {
		const game = startGame(['1..T', '....', '....', '3..4'], [human(0), human(1)]);
		run(game, 120, { mx: 4 });
		const t = game.fullState.tanks[0]!;
		expect(t.x).toBeGreaterThan(2.5);
		expect(t.x).toBeLessThan(3 - 0.33);
	});

	it('slides round a corner into an open lane', () => {
		const game = startGame(['1.#.', '....', '..#.', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.x = 1.5;
		t.y = 1.2;
		run(game, 120, { mx: 4 });
		expect(t.x).toBeGreaterThan(3);
		expect(t.y).toBeGreaterThan(1.33);
	});

	it('cannot enter water without floats, and switches to them by itself with', () => {
		const game = startGame(['1.~..', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 90, { mx: 4 });
		expect(t.x).toBeLessThan(2);
		t.wheels |= 1 << Wheel.float;
		run(game, 20, { mx: 4 });
		expect(t.wheel).toBe(Wheel.float);
		run(game, 60, { mx: 4 });
		expect(t.x).toBeGreaterThan(3);
		expect(t.wheel).toBe(Wheel.track);
	});

	it('does not drive through another tank', () => {
		const game = startGame(['1..2', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		b!.x = 2.5;
		b!.y = 0.5;
		run(game, 120, { mx: 4 });
		expect(a!.x).toBeLessThan(b!.x - 0.67);
	});
});

describe('terrain and tools', () => {
	const rows = ['1.T.', '....', '....', '3..4'];

	it('takes three cannon shells to fell a tree', () => {
		const game = startGame(rows, [human(0), human(1)]);
		const cell = 2;
		run(game, 30, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[cell]).toBe(Tile.tree);
		run(game, 40, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[cell]).toBe(Tile.floor);
	});

	it('fells a tree with one axe swing', () => {
		const game = startGame(['1T..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.axe;
		t.weapon = Weapon.axe;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[1]).toBe(Tile.floor);
	});

	it('breaks a brick wall with one hammer swing, but a shell cannot dent rock', () => {
		const game = startGame(['1B..', 'R...', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.hammer;
		t.weapon = Weapon.hammer;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		t.weapon = Weapon.cannon;
		run(game, 200, { aim: DOWN, fire: true });
		expect(game.fullState.tile[4]).toBe(Tile.rock);
	});

	it('drills through rock', () => {
		const game = startGame(['1R..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.drill;
		t.weapon = Weapon.drill;
		run(game, 40, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[1]).toBe(Tile.floor);
	});

	it('picks a rock up with the claw and throws it at an enemy', () => {
		const game = startGame(['1R....2', '.......', '3.....4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		b!.x = 5.5;
		b!.y = 0.5;
		a!.weapons |= 1 << Weapon.claw;
		a!.weapon = Weapon.claw;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(a!.carrying).toBe(true);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		run(game, 20);
		run(game, 1, { aim: RIGHT, fire: true });
		expect(a!.carrying).toBe(false);
		run(game, 60);
		expect(b!.hp).toBeLessThan(BASE_HP - 40);
	});

	it('lands a thrown rock as a rock when it hits nothing', () => {
		const game = startGame(['1R.......', '.........', '3.......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.claw;
		t.weapon = Weapon.claw;
		run(game, 1, { aim: RIGHT, fire: true });
		run(game, 20);
		run(game, 1, { aim: RIGHT, fire: true });
		run(game, 60);
		expect(game.fullState.tile.filter((tile) => tile === Tile.rock)).toHaveLength(1);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
	});

	it('fires three shells at once with the triple shot', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.triple;
		t.weapon = Weapon.triple;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(game.fullState.bullets).toHaveLength(3);
	});

	it('fires five shells in a burst, then needs a long reload', () => {
		const game = startGame(['1.......', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.burst;
		t.weapon = Weapon.burst;
		let shots = 0;
		for (let f = 0; f < 100; f++) {
			run(game, 1, { aim: RIGHT, fire: true });
			shots += game.fullState.events.filter((e) => e.k === 'shot').length;
		}
		expect(shots).toBe(5);
	});

	it('burns a tank with the beam only while there is energy, and a wall stops it', () => {
		const game = startGame(['1..2B.', '......', '3....4'], [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		b!.x = 3.5;
		b!.y = 0.5;
		c!.x = 5.5;
		c!.y = 0.5;
		a!.weapons |= 1 << Weapon.beam;
		a!.weapon = Weapon.beam;
		run(game, 30, { aim: RIGHT, fire: true });
		expect(b!.hp).toBeLessThan(BASE_HP);
		expect(a!.beamLen).toBeLessThan(3.1);
		expect(c!.hp).toBe(BASE_HP);
		a!.mp = 0;
		a!.regen = 0;
		a!.sp = 0;
		const hp = b!.hp;
		run(game, 30, { aim: RIGHT, fire: true });
		expect(b!.hp).toBe(hp);
	});

	it('spends energy on shots and wins it back over time', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 300, { aim: RIGHT, fire: true });
		const low = t.mp;
		expect(low).toBeLessThan(t.maxMp - 20);
		run(game, 120);
		expect(t.mp).toBeGreaterThan(low + 15);
	});
});

describe('pickups and the shop', () => {
	it('collects a coin and switches to a weapon the moment it is picked up', () => {
		const game = startGame(['1cx.', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 40, { mx: 4 });
		expect(t.money).toBe(COIN_VALUE);
		expect(t.weapon).toBe(Weapon.triple);
		expect(game.fullState.item[1]).toBe(Item.none);
	});

	it('sells on entering a stall, once, and only to a tank that can pay', () => {
		const game = startGame(['1.$.', '....', '3..4'], [human(0), human(1)], {}, [Item.hpUp]);
		const t = game.fullState.tanks[0]!;
		run(game, 60, { mx: 4 });
		expect(t.maxHp).toBe(BASE_HP);

		t.x = 0.5;
		t.money = ITEMS[Item.hpUp]!.price * 3;
		run(game, 60, { mx: 4 });
		run(game, 200);
		expect(t.maxHp).toBe(BASE_HP + HP_UP);
		expect(t.money).toBe(ITEMS[Item.hpUp]!.price * 2);
	});

	it('hides loot inside blocks until they break', () => {
		const game = startGame(['1T..', '....', '3..4'], [human(0), human(1)]);
		game.fullState.item[1] = Item.gem;
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.axe;
		t.weapon = Weapon.axe;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(game.fullState.item[1]).toBe(Item.gem);
		run(game, 40, { mx: 4 });
		expect(t.money).toBeGreaterThan(0);
	});
});

describe('nothing starts empty', () => {
	it.each(MAPS.map((m) => m.id))('fills every open cell and every block of %s', (mapId) => {
		const game = new TanksGame({
			mapId,
			players: [human(0), human(1), human(2), human(3)],
			timeLimitSec: 0,
			seed: 'full',
		});
		const s = game.fullState;
		const spawns = new Set(s.tanks.map((t) => Math.floor(t.y) * game.fullConst.w + Math.floor(t.x)));
		const bare = s.tile.flatMap((tile, cell) =>
			(isGround(tile) || isBlock(tile)) && !spawns.has(cell) && s.item[cell] === Item.none ? [cell] : []
		);
		expect(bare).toEqual([]);
	});

	it('lets a tank on floats pick up what lies on the water', () => {
		const game = startGame(['1.~..', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[2] = Item.gem;
		t.wheels |= 1 << Wheel.float;
		const before = t.money;
		run(game, 60, { mx: 4 });
		expect(game.fullState.item[2]).toBe(Item.none);
		expect(t.money).toBeGreaterThanOrEqual(before + 10);
	});
});

describe('special supply', () => {
	it('pays for shots once energy is gone, and refuses when both are', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.mp = 0;
		t.regen = 0;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(t.sp).toBe(BASE_SP - WEAPONS[Weapon.cannon]!.cost);
		t.sp = 0;
		run(game, 60, { aim: RIGHT, fire: true });
		expect(game.fullState.bullets.filter((b) => b.life > 60)).toHaveLength(0);
	});

	it('absorbs damage once HP is gone, and the tank dies only when both are', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1), human(2)]);
		const b = game.fullState.tanks[1]!;
		b.x = 2.5;
		b.y = 0.5;
		b.hp = 4;
		run(game, 20, { aim: RIGHT, fire: true });
		expect(b.hp).toBe(0);
		expect(b.sp).toBe(BASE_SP - 4);
		expect(b.alive).toBe(true);
	});
});

describe('special terrain', () => {
	it('carries an idle tank along a conveyor', () => {
		const game = startGame(['1>>>.', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.x = 1.5;
		run(game, 60);
		expect(t.x).toBeGreaterThan(3);
	});

	it('keeps a tank sliding on ice after the stick is let go', () => {
		const game = startGame(['1.IIII.', '.......', '3.....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 36, { mx: 4 });
		const x = t.x;
		expect(x).toBeGreaterThan(2);
		run(game, 30);
		expect(t.x).toBeGreaterThan(x + 0.8);
	});

	it('sets a tank alight only after it lingers on lava, and water puts the fire out', () => {
		const game = startGame(['1L.~', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.wheels |= 1 << Wheel.float;
		t.x = 1.5;
		run(game, LAVA_IGNITE_FRAMES - 5);
		expect(t.burn).toBe(0);
		run(game, 20);
		expect(t.burn).toBeGreaterThan(0);
		t.x = 2.5;
		run(game, 30);
		expect(t.burn).toBeGreaterThan(0);
		expect(t.burn).toBeLessThan(BURN_FRAMES);
		expect(t.hp).toBeLessThan(BASE_HP);
		t.x = 3.5;
		run(game, 2);
		expect(t.burn).toBe(0);
	});

	it('sends a tank from one teleporter to its partner, and not straight back', () => {
		const game = startGame(['1O..O.', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 14, { mx: 4 });
		expect(t.x).toBeGreaterThan(4);
		run(game, 20);
		expect(t.x).toBeGreaterThan(4);
	});
});

describe('the transport cart', () => {
	const rows = ['1X+++X.', '.......', '3.....4'];

	it('takes the fare, carries the tank to the far station and runs over a tank on the track', () => {
		const game = startGame(rows, [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		a!.money = CART_FARE + 3;
		b!.x = 3.5;
		b!.y = 0.5;
		run(game, 12, { mx: 4 });
		expect(a!.riding).toBe(true);
		expect(a!.money).toBe(3);
		run(game, 20);
		expect(a!.riding).toBe(false);
		expect(a!.x).toBeCloseTo(5.5, 5);
		expect(b!.hp).toBe(BASE_HP - CART_DAMAGE);
	});

	it('does not move for a tank that cannot pay', () => {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.money = 0;
		run(game, 40, { mx: 4 });
		expect(t.riding).toBe(false);
		expect(game.fullState.carts[0]!.at).toBe(0);
	});

	it('comes when called from the other station, then picks the caller up', () => {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.money = CART_FARE;
		t.x = 6.5;
		game.fullState.item[6] = Item.none;
		run(game, 15, { mx: -4 });
		expect(game.fullState.carts[0]!.dir).toBe(1);
		expect(t.riding).toBe(false);
		run(game, 60);
		expect(t.money).toBe(0);
		expect(t.x).toBeCloseTo(1.5, 5);
		expect(t.hp).toBe(BASE_HP);
	});
});

describe('bombs and the heavy cannon', () => {
	it('blows up the blocks around a bomb and hurts whoever stays next to it', () => {
		const game = startGame(['1B..', 'T...', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.bomb;
		t.weapon = Weapon.bomb;
		run(game, 1, { fire: true });
		run(game, 120);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(game.fullState.tile[4]).toBe(Tile.floor);
		expect(t.hp).toBe(BASE_HP - WEAPONS[Weapon.bomb]!.damage);
	});

	it('fells a tree with one heavy shell', () => {
		const game = startGame(['1.T.', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.heavy;
		t.weapon = Weapon.heavy;
		run(game, 20, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[2]).toBe(Tile.floor);
	});
});

describe('match flow', () => {
	it('ignores input during the countdown', () => {
		const game = new TanksGame({ mapId: 'field', players: [human(0), human(1)], timeLimitSec: 0, seed: 'a' });
		const x = game.fullState.tanks[0]!.x;
		run(game, READY_FRAMES - 1, { mx: 4 });
		expect(game.fullState.phase).toBe(Phase.ready);
		expect(game.fullState.tanks[0]!.x).toBe(x);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.play);
	});

	it('ends when one team is left and pays the killer', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		b!.x = 2.5;
		b!.y = 0.5;
		b!.money = 20;
		run(game, 400, { aim: RIGHT, fire: true });
		expect(b!.alive).toBe(false);
		expect(a!.money).toBe(KILL_REWARD + 10);
		expect(game.fullState.winner).toBe(0);
		run(game, 200);
		expect(game.fullState.phase).toBe(Phase.over);
	});

	it('does not let allies shoot each other', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), { ...human(1), team: 0 }, human(2)]);
		const b = game.fullState.tanks[1]!;
		b.x = 2.5;
		b.y = 0.5;
		run(game, 200, { aim: RIGHT, fire: true });
		expect(b.hp).toBe(BASE_HP);
	});

	it('wears everyone down once the time limit passes', () => {
		const game = startGame(['1..2', '....', '3..4'], [human(0), human(1)], { timeLimitSec: 1 });
		run(game, 200);
		expect(game.fullState.overtime).toBe(true);
		expect(game.fullState.tanks[0]!.hp).toBeLessThan(BASE_HP);
	});

	it('replays identically from the same seed and inputs', () => {
		const play = (): string => {
			const game = new TanksGame({
				mapId: 'crossroads',
				players: [cpu(0, 3), cpu(1, 2), cpu(2, 1), cpu(3, 3)],
				timeLimitSec: 60,
				seed: 'replay',
			});
			run(game, 2400);
			return JSON.stringify(game.fullState);
		};
		expect(play()).toBe(play());
	});

	it('restores a snapshot and continues to the same future', () => {
		const config = { mapId: 'river', players: [cpu(0, 2), cpu(1, 3)], timeLimitSec: 60, seed: 'snap' };
		const a = new TanksGame(config);
		run(a, 600);
		const b = new TanksGame(config);
		b.restore(a.fullState);
		run(a, 600);
		run(b, 600);
		expect(JSON.stringify(b.fullState)).toBe(JSON.stringify(a.fullState));
	});
});
