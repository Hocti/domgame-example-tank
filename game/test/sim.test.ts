// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TanksGame, zapState } from '../src/game/TanksGame';
import { TUNE } from '../src/game/constants';
import { ITEMS, Item, Tire, WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { hurtTank } from '../src/game/rules';
import { Phase, Tile, Wall } from '../src/game/types';
import {
	EAST,
	FULL,
	LEFT,
	NORTH,
	RIGHT,
	UP,
	WEST,
	arm,
	cpu,
	fit,
	health,
	human,
	place,
	run,
	startGame,
} from './helpers';

describe('pickups and the shop', () => {
	it('adds up coins of every size and switches to a weapon the moment it is picked up', () => {
		const game = startGame(['1cng..', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[4] = weaponItem(Weapon.shotgun);
		place(t, 0.5, 0.5);
		run(game, 80, EAST);
		expect(t.money).toBe(1 + 5 + 40);
		expect(t.weapon).toBe(Weapon.shotgun);
		expect(game.fullState.item[1]).toBe(Item.none);
	});

	// A one-stall shop facing down: walls on both sides of it, its door on the south edge.
	const shopRows = ['1.$..', '.....', '3...4'];
	const shopWalls = (): number[] => {
		const walls = new Array<number>(15).fill(0);
		walls[2] = Wall.west;
		walls[3] = Wall.west;
		return walls;
	};

	it('keeps the shop door shut to a tank that cannot pay, and sells on walking in', () => {
		const game = startGame(shopRows, [human(0), human(1)], {}, [Item.hpUp], shopWalls());
		const t = game.fullState.tanks[0]!;
		place(t, 2.5, 1.5, UP);
		run(game, 60, NORTH);
		expect(t.y).toBeGreaterThan(1.3);
		expect(t.maxHp).toBe(TUNE.BASE_HP);

		const price = ITEMS[Item.hpUp]!.price;
		t.money = price * 3;
		run(game, 60, NORTH);
		expect(t.y).toBeLessThan(1);
		expect(t.maxHp).toBe(TUNE.BASE_HP + ITEMS[Item.hpUp]!.amount);
		expect(t.money).toBe(price * 2);
		run(game, 200, NORTH);
		expect(t.money).toBe(price * 2);
	});

	it.each([Weapon.shotgun, Weapon.aurora, Weapon.c4])(
		'keeps weapon %i in stock for every buyer without it',
		(weapon) => {
			const offer = weaponItem(weapon);
			const game = startGame(shopRows, [human(0), human(1)], {}, [offer], shopWalls());
			const { tanks, cd, events } = game.fullState;
			const price = ITEMS[offer]!.price;
			const [a, b] = tanks;
			a!.money = price * 2;
			b!.money = price;
			place(a!, 2.5, 0.5, UP);
			run(game, 1);
			expect(events).toContainEqual(expect.objectContaining({ k: 'buy', n: offer }));
			expect(a!.money).toBe(price);
			expect(cd[2]).toBe(0);

			place(a!, 2.5, 1.5, UP);
			run(game, 24, NORTH);
			expect(a!.y).toBeGreaterThan(1);
			expect(a!.money).toBe(price);

			place(b!, 2.5, 0.5, UP);
			run(game, 1);
			expect(events).toContainEqual(expect.objectContaining({ k: 'buy', n: offer }));
			expect(b!.money).toBe(0);
			expect(cd[2]).toBe(0);
		}
	);

	it('only lets a tank into a shop through its door', () => {
		const game = startGame(shopRows, [human(0), human(1)], {}, [Item.hpUp], shopWalls());
		const t = game.fullState.tanks[0]!;
		t.money = 999;
		place(t, 0.5, 0.5, RIGHT);
		run(game, 60, EAST);
		expect(t.x).toBeLessThan(2);
		expect(t.maxHp).toBe(TUNE.BASE_HP);
	});

	it('drops the old special with its remaining ammo and swaps it back only upon entering its cell again', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const s = game.fullState;
		const t = s.tanks[0]!;
		t.special = Weapon.aurora;
		t.rounds = 387.5;
		s.item[1] = weaponItem(Weapon.rail);
		place(t, 1.5, 0.5);
		run(game, 2);
		expect(t.special).toBe(Weapon.rail);
		expect([s.item[1], s.droppedRounds[1]]).toEqual([weaponItem(Weapon.aurora), 387.5]);
		place(t, 2.5, 0.5);
		run(game, 1);
		place(t, 1.5, 0.5);
		run(game, 2);
		expect([t.special, t.rounds]).toEqual([Weapon.aurora, 387.5]);
		expect([s.item[1], s.droppedRounds[1]]).toEqual([weaponItem(Weapon.rail), WEAPONS[Weapon.rail]!.ammo]);
	});

	it('announces an actual temporary boost or permanent upgrade by its item id', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const s = game.fullState;
		const t = s.tanks[0]!;
		place(t, 1.5, 0.5);
		for (const item of [Item.power, Item.cannonUp, Item.cannonUp, Item.cannonUp]) {
			s.item[1] = item;
			run(game, 1);
			expect(s.events).toContainEqual(expect.objectContaining({ k: 'upgrade', n: item }));
		}
		s.item[1] = Item.cannonUp;
		run(game, 1);
		expect(s.events.some((event) => event.k === 'upgrade')).toBe(false);
	});

	it('hides loot inside blocks until they break', () => {
		const game = startGame(['1T..', '....', '3..4'], [human(0), human(1)]);
		game.fullState.item[1] = Item.gem;
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.axe;
		place(t, 0.5, 0.5);
		run(game, 1, { aim: RIGHT, fire: true });
		expect(game.fullState.item[1]).toBe(Item.gem);
		run(game, 40, EAST);
		expect(t.money).toBe(ITEMS[Item.gem]!.money);
	});

	it('lets a tank on a hover skirt pick up what lies on the water', () => {
		const game = startGame(['1.~..', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[2] = Item.gem;
		fit(t, Tire.hover);
		run(game, 60, { mx: 4 });
		expect(game.fullState.item[2]).toBe(Item.none);
		expect(t.money).toBe(ITEMS[Item.gem]!.money);
	});
});

describe('HP', () => {
	it('is all a tank has once its armour is gone: at 0 the tank is destroyed', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const b = game.fullState.tanks[1]!;
		place(b, 2.5, 0.5);
		b.hp = 4;
		b.armor = b.maxArmor = 0;
		run(game, 20, { aim: RIGHT, fire: true });
		expect(b.hp).toBe(0);
		expect(b.alive).toBe(false);
	});
});

describe('hazards', () => {
	it('has turrets shoot at any tank in sight, and pays whoever destroys one', () => {
		const game = startGame(['1..@...2', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(a!, 0.5, 0.5);
		place(b!, 6.5, 0.5);
		run(game, 120);
		expect(health(a!) + health(b!)).toBeLessThanOrEqual(FULL * 2 - TUNE.TURRET_DAMAGE);
		a!.mp = 1000;
		a!.maxMp = 1000;
		run(game, 400, { aim: RIGHT, fire: true });
		expect(game.fullState.tile[3]).toBe(Tile.floor);
		expect(a!.money).toBe(TUNE.TURRET_REWARD);
	});

	it('hurts a tank on an electric strip only while the strip is live', () => {
		const game = startGame(['1=..', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		const c = game.fullConst;
		place(t, 1.5, 0.5);
		while (zapState(c, 1, game.fullState.tick) !== 0) run(game, 1);
		run(game, 1);
		expect(health(t)).toBe(FULL);
		run(game, TUNE.ZAP_PERIOD);
		expect(health(t)).toBeLessThan(FULL - 20);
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
		place(t, 0.5, 0.5);
		run(game, 36, EAST);
		const x = t.x;
		expect(x).toBeGreaterThan(2);
		run(game, 30);
		expect(t.x).toBeGreaterThan(x + 0.8);
	});

	it('sets a tank alight only after it lingers on lava, and water beside it puts the fire out', () => {
		const game = startGame(['1L..~', '.....', '3...4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		fit(t, Tire.hover);
		t.x = 1.5;
		run(game, TUNE.LAVA_IGNITE_FRAMES - 5);
		expect(t.burn).toBe(0);
		run(game, 20);
		expect(t.burn).toBeGreaterThan(0);
		t.x = 2.5;
		run(game, 30);
		expect(t.burn).toBeGreaterThan(0);
		expect(t.burn).toBeLessThan(TUNE.BURN_FRAMES);
		expect(t.armor).toBeLessThan(TUNE.BASE_ARMOR);
		t.x = 3.5;
		t.y = 1.5;
		run(game, 2);
		expect(t.burn).toBe(0);
	});

	it('sends a tank from one teleporter to its partner, and not straight back', () => {
		const game = startGame(['1O..O.', '......', '3....4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		place(t, 0.5, 0.5);
		run(game, 14, EAST);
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
		a!.money = TUNE.CART_FARE + 3;
		place(a!, 0.5, 0.5);
		place(b!, 3.5, 0.5);
		run(game, 12, EAST);
		expect(a!.riding).toBe(true);
		expect(a!.money).toBe(3);
		run(game, 20);
		expect(a!.riding).toBe(false);
		expect(a!.x).toBeCloseTo(5.5, 5);
		expect(health(b!)).toBe(FULL - TUNE.CART_DAMAGE);
	});

	it('nothing hurts a tank while it rides', () => {
		const game = startGame(['1X++++++X', '.........', '3.......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		a!.money = TUNE.CART_FARE;
		place(a!, 0.5, 0.5);
		place(b!, 4.5, 1.5, UP);
		run(game, 12, EAST);
		expect(a!.riding).toBe(true);
		a!.burn = TUNE.BURN_FRAMES;
		hurtTank(game.fullState, game.fullConst, 0, 50, 1);
		run(game, 8);
		expect(a!.riding).toBe(true);
		expect(health(a!)).toBe(FULL);
		run(game, 30);
		expect(a!.riding).toBe(false);
		hurtTank(game.fullState, game.fullConst, 0, 50, 1);
		expect(health(a!)).toBeLessThan(FULL);
	});

	it('does not move for a tank that cannot pay', () => {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.money = 0;
		place(t, 0.5, 0.5);
		run(game, 40, EAST);
		expect(t.riding).toBe(false);
		expect(game.fullState.carts[0]!.at).toBe(0);
	});

	it('comes when called from the other station, then picks the caller up', () => {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.money = TUNE.CART_FARE;
		place(t, 6.5, 0.5, LEFT);
		run(game, 15, WEST);
		expect(game.fullState.carts[0]!.dir).toBe(1);
		expect(t.riding).toBe(false);
		run(game, 60);
		expect(t.money).toBe(0);
		expect(t.x).toBeCloseTo(1.5, 5);
		expect(health(t)).toBe(FULL);
	});
});

describe('match flow', () => {
	it('ignores input during the countdown', () => {
		const game = new TanksGame({ mapId: 'meadow', players: [human(0), human(1)], timeLimitSec: 0, seed: 'a' });
		const x = game.fullState.tanks[0]!.x;
		run(game, TUNE.READY_FRAMES - 1, EAST);
		expect(game.fullState.phase).toBe(Phase.ready);
		expect(game.fullState.tanks[0]!.x).toBe(x);
		run(game, 1);
		expect(game.fullState.phase).toBe(Phase.play);
	});

	it('ends when one team is left, and the wreck leaves its reward on the ground', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 2.5, 0.5);
		b!.money = 20;
		run(game, 600, { aim: RIGHT, fire: true });
		expect(b!.alive).toBe(false);
		expect(a!.kills).toBe(1);
		expect(a!.money).toBe(0);
		const dropped = game.fullState.item.reduce((sum, item) => sum + (ITEMS[item]!.money ?? 0), 0);
		expect(dropped).toBe(TUNE.KILL_REWARD + 10);
		expect(game.fullState.winner).toBe(0);
		run(game, 200);
		expect(game.fullState.phase).toBe(Phase.over);
	});

	it('does not let allies shoot each other', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), { ...human(1), team: 0 }, human(2)]);
		const b = game.fullState.tanks[1]!;
		place(b, 2.5, 0.5);
		run(game, 200, { aim: RIGHT, fire: true });
		expect(health(b)).toBe(FULL);
	});

	it('replays identically from the same seed and inputs', () => {
		const play = (): string => {
			const game = new TanksGame({
				mapId: 'factory',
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
		const config = { mapId: 'inferno', players: [cpu(0, 2), cpu(1, 3)], timeLimitSec: 60, seed: 'snap' };
		const a = new TanksGame(config);
		run(a, 600);
		const b = new TanksGame(config);
		b.restore(a.fullState);
		run(a, 600);
		run(b, 600);
		expect(JSON.stringify(b.fullState)).toBe(JSON.stringify(a.fullState));
	});
});
