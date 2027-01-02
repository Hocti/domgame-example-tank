// @vitest-environment node
// The owner's 2026-12-14 round: stepping back through weapons and tyres, the boss wading and
// breaking shops and firing its side pods, coins floating up, the rocket pod piling up across
// stages, enemies that must see a player first, stages won on targets, and the shop between stages.
import { describe, it, expect, beforeEach } from 'vitest';
import { BossMove, HERO_ARMS, POD_OUT } from '../src/game/boss';
import { TUNE } from '../src/game/constants';
import { ITEMS, Item, STARTING_SPECIAL, Tire, WEAPONS, Weapon, tireItem, weaponItem } from '../src/game/items';
import { campaignConfig } from '../src/game/matchSetup';
import { buy, maxHpOf, refusal, repair, repairOffer, sell, sellPrice, shopPrice } from '../src/game/shop';
import { campaignStages } from '../src/game/stages';
import { TanksGame } from '../src/game/TanksGame';
import { Phase, SOLO_CONTROLLER, Tile, Wall, type PlayerSetup } from '../src/game/types';
import { chargeUnlocks, keepGear, salvageOptions, freshSeat, recordClear, recordLoss, saveStageSeats, stageSeats, stageStarts } from '../src/store/campaign';
import { collect, permUpgrade, upgrade } from '../src/game/pickups';
import { settings } from '../src/store/settings';
import { EAST, LEFT, RIGHT, arm, cpu, destroy, human, place, run, startGame } from './helpers';
import { seatTag } from '../src/screens/labels';
import { turretWeapon } from '../src/game/TanksGame';

const OPEN = ['1.............2', ...Array.from({ length: 9 }, () => '.'.repeat(15)), '3.............4'];
const hero: PlayerSetup = { controllerIndex: 0, cpu: 0, team: 0, color: 0, hp: 1000, armor: 0, power: 1, boss: true };
const foe = (extra: Partial<PlayerSetup> = {}): PlayerSetup => ({ ...cpu(1, 1), grade: 1, ...extra });

describe('stepping back through weapons and tyres', () => {
	it('steps back one on a press, and held half a second goes back to the cannon and the wheels', () => {
		const game = startGame(OPEN, [human(0), { ...cpu(1), sandbag: true }]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= (1 << Weapon.shotgun) | (1 << Weapon.beam);
		t.weapon = Weapon.beam;
		t.tires |= (1 << Tire.racing) | (1 << Tire.legs);
		t.tire = Tire.legs;
		run(game, 1, { swapBack: true, gearBack: true });
		expect(t.weapon).toBe(Weapon.shotgun);
		expect(t.tire).toBe(Tire.racing);
		run(game, 1);
		run(game, 1, { swap: true, gear: true });
		expect([t.weapon, t.tire]).toEqual([Weapon.beam, Tire.legs]);
		run(game, 1);
		run(game, TUNE.BACK_HOLD_FRAMES, { swapBack: true, gearBack: true });
		expect([t.weapon, t.tire]).toEqual([Weapon.cannon, Tire.wheels]);
	});

	it("steps a boss's armaments back, and held goes back to the main gun", () => {
		const game = startGame(OPEN, [hero, { ...cpu(1), sandbag: true }]);
		const b = game.fullState.bosses[0]!;
		run(game, 1, { swapBack: true });
		expect(b.arm).toBe(HERO_ARMS.length - 1);
		run(game, TUNE.BACK_HOLD_FRAMES, { swapBack: true });
		expect(b.arm).toBe(0);
	});
});

describe('the boss, wading and breaking shops', () => {
	it('drives through water and through a shop: the stall and its walls go, what it sold stays', () => {
		const rows = [...OPEN];
		rows[5] = '.......~~......';
		rows[3] = '...........$...';
		const walls = new Array<number>(15 * 11).fill(0);
		const stall = 3 * 15 + 11;
		walls[stall] |= Wall.north | Wall.west;
		walls[stall + 1] |= Wall.west;
		const game = startGame(rows, [hero, { ...cpu(1), sandbag: true }], {}, [Item.hpUp], walls);
		const s = game.fullState;
		const me = s.tanks[0]!;
		place(me, 4.5, 5.5, RIGHT);
		run(game, Math.ceil(6 / TUNE.HERO_SPEED), EAST);
		expect(me.x).toBeGreaterThan(9.5);
		place(me, 8.5, 3.5, RIGHT);
		run(game, Math.ceil(4 / TUNE.HERO_SPEED), EAST);
		expect(s.tile[stall]).toBe(Tile.floor);
		expect(s.item[stall]).toBe(Item.hpUp);
		expect(s.walls[stall]! & Wall.west).toBe(0);
		expect(s.walls[stall + 1]! & Wall.west).toBe(0);
	});

	it('fires rockets from the far left and far right of its hull, straight ahead: dead ahead is safe', () => {
		const game = startGame(OPEN, [hero, { ...cpu(1), sandbag: true }]);
		const s = game.fullState;
		const me = s.tanks[0]!;
		const b = s.bosses[0]!;
		place(me, 3.5, 5.5, RIGHT);
		b.arm = HERO_ARMS.findIndex((arm) => arm.move === BossMove.pods);
		run(game, 1, { fire: true, aim: RIGHT });
		expect(b.move).toBe(BossMove.pods);
		run(game, TUNE.BOSS_PODS_WINDUP + 2);
		const rockets = s.bullets.filter((k) => k.weapon === Weapon.rockets && k.owner === 0);
		expect(rockets.length).toBeGreaterThanOrEqual(2);
		const lanes = [...new Set(rockets.map((k) => Math.round((k.y - me.y) * 100) / 100))].sort((a, z) => a - z);
		expect(lanes).toEqual([-POD_OUT, POD_OUT]);
		for (const k of rockets) expect(k.vy).toBe(0);
	});

	it('has 1000 HP as the player', () => {
		expect(TUNE.HERO_HP).toBe(1000);
		expect(campaignConfig(0, [SOLO_CONTROLLER], [], 'normal', true).players[0]!.hp).toBe(1000);
	});
});

describe('coins on screen', () => {
	it('reports coins picked up as earned and a stall or a fare as paid, with the amount and the tank', () => {
		const game = startGame(['1$.....2', 'c.......', '........', '3......4'], [human(0), human(1)], {}, [
			Item.heart,
		]);
		const t = game.fullState.tanks[0]!;
		t.money = 50;
		t.hp = 10;
		place(t, 0.5, 1.5);
		t.cell = -1;
		run(game, 1);
		expect(game.fullState.events.find((e) => e.k === 'earn')).toMatchObject({ n: ITEMS[Item.coin]!.money, x2: 0 });
		place(t, 1.5, 0.5);
		t.cell = -1;
		run(game, 1);
		expect(game.fullState.events.find((e) => e.k === 'pay')).toMatchObject({ n: ITEMS[Item.heart]!.price, x2: 0 });

		const cart = startGame(['1X+++X.', '.......', '3.....4'], [human(0), human(1)]);
		const a = cart.fullState.tanks[0]!;
		a.money = TUNE.CART_FARE;
		place(a, 0.5, 0.5);
		const paid: number[] = [];
		for (let k = 0; k < 12; k++) {
			run(cart, 1, EAST);
			for (const e of cart.fullState.events) if (e.k === 'pay') paid.push(e.n);
		}
		expect(paid).toEqual([TUNE.CART_FARE]);
	});
});

describe('the rocket pod across stages', () => {
	it('adds POD_STAGE_BONUS to the rounds carried, stage after stage, with no ceiling', () => {
		const kit = { weapon: Weapon.cannon, special: STARTING_SPECIAL, rounds: 7, tire: Tire.wheels };
		const t = new TanksGame({ ...campaignConfig(2, [SOLO_CONTROLLER], [{ money: 0, kit }]), seed: 'pod' }).fullState
			.tanks[0]!;
		expect(t.special).toBe(STARTING_SPECIAL);
		expect(t.rounds).toBe(7 + TUNE.POD_STAGE_BONUS);
		expect(t.rounds).toBeGreaterThan(WEAPONS[STARTING_SPECIAL]!.ammo * 2);
		const empty = new TanksGame({ ...campaignConfig(2), seed: 'pod' }).fullState.tanks[0]!;
		expect(empty.rounds).toBe(WEAPONS[STARTING_SPECIAL]!.ammo);
	});
});

describe('enemies that must see a player first', () => {
	const rows = ['1..............', '...............', '...............', '...............', '3.............4'];

	it('roams without firing until a player is in its sight, then hunts with a sight 20% longer', () => {
		const game = startGame(rows, [human(0), foe({ sight: 'circle' })]);
		const [me, it] = game.fullState.tanks;
		place(me!, 1.5, 2.5);
		place(it!, 12.5, 2.5, LEFT);
		run(game, 60);
		expect(it!.ai.alert).toBe(0);
		expect(game.fullState.bullets.filter((b) => b.owner === 1)).toHaveLength(0);
		const r = TUNE.SIGHT_CIRCLE_1;
		place(me!, it!.x - r + 0.2, it!.y);
		run(game, 1);
		expect(it!.ai.alert).toBe(TUNE.SIGHT_LOSE_FRAMES);
		place(me!, it!.x - r * TUNE.SIGHT_GROW + 0.1, it!.y);
		run(game, 1);
		expect(it!.ai.alert).toBe(TUNE.SIGHT_LOSE_FRAMES);
		place(me!, 0.5, 0.5);
		place(it!, 14.5, 4.5);
		run(game, TUNE.SIGHT_LOSE_FRAMES + 1);
		expect(it!.ai.alert).toBe(0);
	});

	it('sees along a line out of its hull, not behind it; a hit from out of sight wakes it', () => {
		const game = startGame(rows, [human(0), { ...foe({ sight: 'line' }), sandbag: true }]);
		const [me, it] = game.fullState.tanks;
		game.fullConst.config.players[1]!.sandbag = false;
		place(it!, 10.5, 2.5, LEFT);
		place(me!, 10.5 + 2, 2.5);
		run(game, 1);
		expect(it!.ai.alert).toBe(0);
		place(it!, 10.5, 2.5, LEFT);
		place(me!, 10.5 - TUNE.SIGHT_LINE_1 + 0.5, 2.5);
		run(game, 1);
		expect(it!.ai.alert).toBeGreaterThan(0);

		const other = startGame(rows, [human(0), foe({ sight: 'line' })]);
		const [a, b] = other.fullState.tanks;
		place(b!, 12.5, 0.5, RIGHT);
		place(a!, 1.5, 3.5, RIGHT);
		run(other, 1, { aim: dirTo(a!, b!), fire: true });
		run(other, 80);
		expect(b!.ai.alert).toBeGreaterThan(0);
	});

	it('looks further the higher its grade', () => {
		expect(TUNE.SIGHT_LINE_1).toBeLessThan(TUNE.SIGHT_LINE_2);
		expect(TUNE.SIGHT_LINE_2).toBeLessThan(TUNE.SIGHT_LINE_3);
		expect(TUNE.SIGHT_CIRCLE_1).toBeLessThan(TUNE.SIGHT_CIRCLE_3);
		expect(TUNE.SIGHT_GROW).toBe(1.2);
	});
});

function dirTo(a: { x: number; y: number }, b: { x: number; y: number }): number {
	return ((Math.round((Math.atan2(b.y - a.y, b.x - a.x) / (2 * Math.PI)) * 256) % 256) + 256) % 256;
}

describe('a stage won on targets', () => {
	it('ends when the target falls, whoever else keeps coming back', () => {
		const game = startGame(OPEN, [human(0), foe({ target: true }), foe({ respawn: true })], {
			targets: true,
			solo: true,
		});
		destroy(game, 2, 0);
		run(game, TUNE.RESPAWN_FRAMES + 1);
		expect(game.fullState.tanks[2]!.alive).toBe(true);
		expect(game.fullState.phase).toBe(1);
		destroy(game, 1, 0);
		run(game, 1);
		expect(game.fullState.winner).toBe(0);
	});

	it('is lost when the players fall, though only the ones that come back are left', () => {
		const game = startGame(OPEN, [human(0), foe({ target: true }), foe({ respawn: true })], {
			targets: true,
			solo: true,
		});
		destroy(game, 1, 0);
		run(game, 1);
		expect(game.fullState.winner).toBe(0);
		const lost = startGame(OPEN, [human(0), foe({ respawn: true }), foe({ target: true, after: 5 })], {
			targets: true,
			solo: true,
		});
		destroy(lost, 0, 1);
		run(lost, 1);
		expect(lost.fullState.winner).toBe(1);
	});
});

describe('the campaign, between stages', () => {
	beforeEach(() => settings.set({ campaign: { cleared: 0, runs: [], coop: false } }));

	it('unlocks once per boss stage and carries the latest kit into stage one', () => {
		expect([0, 4, 5, 9, 10, 14, 15].map(chargeUnlocks)).toEqual([0, 0, 1, 1, 2, 2, 3]);
		saveStageSeats(8, [{ ...freshSeat(), money: 50 }, { ...freshSeat(), money: 90 }]);
		const config = campaignConfig(0, [0], stageStarts(0));
		const game = new TanksGame(config);
		const tank = game.fullState.tanks[0]!;
		expect(tank.money).toBe(50);
		collect(game.fullState, game.fullConst, tank, Item.cannonUp);
		expect(tank.charger).toBe(0);
		tank.money = 110;
		recordClear(0, config, game.fullState);
		expect(stageSeats(8).map(s => s.money)).toEqual([110, 90]);
		settings.set({ campaign: { cleared: 15 } });
		expect(stageStarts(0, 3).map(s => s.kit!.ups!.cannon)).toEqual([3, 3, 3]);
	});

	it('sells surplus guns and tyres once at shop prices, preserving tools', () => {
		const tank = new TanksGame(campaignConfig(0)).fullState.tanks[0]!;
		tank.weapons |= (1 << Weapon.burst) | (1 << Weapon.shotgun) | (1 << Weapon.axe);
		tank.tires |= (1 << Tire.racing) | (1 << Tire.spiked);
		expect(salvageOptions(tank, 'weapon').map(o => o.index)).toEqual([Weapon.burst, Weapon.shotgun]);
		const seat = freshSeat();
		seat.kit.weapon = 'shotgun';
		seat.kit.tire = 'racing';
		const money = tank.money + sellPrice(seat, 'weapon') + sellPrice(seat, 'tire');
		keepGear(tank, 'weapon', Weapon.burst);
		keepGear(tank, 'weapon', Weapon.burst);
		keepGear(tank, 'tire', Tire.spiked);
		expect([tank.weapon, tank.tire, tank.money]).toEqual([Weapon.burst, Tire.spiked, money]);
		expect(tank.weapons & (1 << Weapon.axe)).toBeTruthy();
	});

	it('hands every player on: coins, gear, the HP left and the upgrades for good, not the field ones', () => {
		const config = { ...campaignConfig(0, [0, 100]), seed: 'carry' };
		const game = new TanksGame(config);
		const [p1, p2] = game.fullState.tanks;
		p1!.money = 40;
		permUpgrade(p1!, Item.hpUp, 2);
		upgrade(p1!, Item.hpUp);
		p1!.hp = p1!.maxHp;
		p1!.weapons |= (1 << Weapon.shotgun) | (1 << Weapon.axe);
		p1!.weapon = Weapon.shotgun;
		p1!.bomb = Weapon.mortar;
		p2!.tire = Tire.racing;
		p2!.rounds = 1;
		recordClear(0, config, game.fullState);
		const seats = stageSeats(1);
		expect(seats).toHaveLength(2);
		expect(seats[0]).toMatchObject({
			money: 40,
			hp: TUNE.BASE_HP + 2 * ITEMS[Item.hpUp]!.amount * TUNE.PERM_UP_SCALE,
			ups: { hp: 2 },
			kit: { weapon: 'shotgun', bomb: 'mortar', melee: ['axe'] },
		});
		expect(seats[1]).toMatchObject({ kit: { tire: 'racing', special: 'rockets', rounds: 1 } });
		const next = new TanksGame({ ...campaignConfig(1, [0, 100], stageStarts(1)), seed: 'next' });
		const [n1, n2] = next.fullState.tanks;
		const perm = 2 * ITEMS[Item.hpUp]!.amount * TUNE.PERM_UP_SCALE;
		expect([n1!.money, n1!.hp, n1!.maxHp, n1!.weapon, n1!.bomb]).toEqual([
			40,
			TUNE.BASE_HP + perm,
			TUNE.BASE_HP + perm,
			Weapon.shotgun,
			Weapon.mortar,
		]);
		expect(n1!.weapons & (1 << Weapon.axe)).toBeTruthy();
		expect([n2!.tire, n2!.rounds]).toEqual([Tire.racing, 1 + TUNE.POD_STAGE_BONUS]);
		expect(settings.get().campaign.cleared).toBe(1);
	});

	it('loses the bomb and the melee tools on a defeat, keeping the rest', () => {
		const seat = { ...freshSeat(), money: 70, kit: { ...freshSeat().kit, bomb: 'bomb', melee: ['hammer'] } };
		seat.ups.hp = 1;
		saveStageSeats(2, [seat]);
		recordLoss(2);
		expect(stageSeats(2)[0]).toMatchObject({ money: 70, ups: { hp: 1 }, kit: { bomb: '', melee: [] } });
	});

	it('keeps purchased tools and charge levels after a clear and a loss', () => {
		const seat = { ...freshSeat(), money: 500 };
		expect(buy(seat, weaponItem(Weapon.axe))).toBe(true);
		expect(buy(seat, Item.cannonUp)).toBe(false);
		settings.set({ campaign: { cleared: 5 } });
		saveStageSeats(1, [seat]);
		const config = campaignConfig(1, [SOLO_CONTROLLER], stageStarts(1));
		const game = new TanksGame(config);
		const state = game.fullState;
		collect(state, game.fullConst, state.tanks[0]!, weaponItem(Weapon.hammer), true);
		expect(state.tanks[0]!.charger).toBe(1);
		recordClear(1, config, state);
		recordLoss(2);
		expect(stageSeats(2)[0]).toMatchObject({ kit: { melee: ['axe', 'hammer'] }, ups: { cannon: 1 } });
	});

	it('repairs for coins, as much as there is money for', () => {
		const seat = { ...freshSeat(), money: 10, hp: 20 };
		const offer = repairOffer(seat);
		expect(offer.hp).toBe(Math.min(maxHpOf(seat.ups) - 20, Math.floor(10 / TUNE.SHOP_REPAIR_PRICE)));
		expect(repair(seat)).toBe(true);
		expect(seat.money).toBe(10 - offer.price);
		expect(repairOffer({ ...seat, hp: maxHpOf(seat.ups) }).hp).toBe(0);
	});

	it('sells the stage file’s items and the upgrades for good, refuses what cannot be paid or is maxed, and buys gear back', () => {
		const seat = { ...freshSeat(), money: 500 };
		expect(buy(seat, weaponItem(Weapon.shotgun))).toBe(true);
		expect(seat.kit.weapon).toBe('shotgun');
		expect(refusal(seat, weaponItem(Weapon.shotgun))).not.toBe('');
		expect(buy(seat, weaponItem(Weapon.missile))).toBe(true);
		expect(buy(seat, weaponItem(Weapon.missile))).toBe(true);
		expect(seat.kit).toMatchObject({ special: 'missile', rounds: 2 * WEAPONS[Weapon.missile]!.ammo });
		expect(buy(seat, tireItem(Tire.hover))).toBe(true);
		const hp = seat.hp;
		const before = seat.money;
		expect(buy(seat, Item.hpUp)).toBe(true);
		expect([seat.ups.hp, seat.hp]).toEqual([1, hp + ITEMS[Item.hpUp]!.amount * TUNE.PERM_UP_SCALE]);
		expect(before - seat.money).toBe(ITEMS[Item.hpUp]!.campaignPrice);
		const next = shopPrice(seat, Item.hpUp);
		expect(next).toBeGreaterThan(before - seat.money);
		const beforeSecond = seat.money;
		expect(buy(seat, Item.hpUp)).toBe(false);
		expect(seat.money).toBe(beforeSecond);
		expect(seat.ups.hp).toBe(1);
		const maxed = { ...freshSeat(), money: 5000 };
		maxed.ups.armor = TUNE.PERM_UP_MAX;
		expect(refusal(maxed, Item.armorUp)).not.toBe('');
		expect(buy(maxed, Item.armorUp)).toBe(false);
		expect(buy(maxed, Item.regenUp)).toBe(true);
		expect(maxed.ups.regen).toBe(1);
		const coins = seat.money;
		const back = sellPrice(seat, 'weapon');
		expect(back).toBe(Math.floor(ITEMS[weaponItem(Weapon.shotgun)]!.campaignPrice * TUNE.SHOP_SELL_SHARE));
		expect(sell(seat, 'weapon')).toBe(true);
		expect([seat.kit.weapon, seat.money]).toEqual(['cannon', coins + back]);
		expect(sell(seat, 'weapon')).toBe(false);
		expect(buy({ ...freshSeat(), money: 0 }, Item.mpUp)).toBe(false);
	});

	it('makes the opening purchase a choice and raises the cost of stacking attack', () => {
		const seat = { ...freshSeat(), money: 56 };
		expect(shopPrice(seat, Item.hpUp)).toBe(35);
		expect(buy(seat, weaponItem(Weapon.hammer))).toBe(true);
		expect(buy(seat, Item.hpUp)).toBe(false);
		expect(buy(seat, weaponItem(Weapon.axe))).toBe(true);
		expect(shopPrice(seat, Item.atkUp)).toBe(80);
		seat.ups.atk = 1;
		expect(shopPrice(seat, Item.atkUp)).toBe(112);
		expect(ITEMS[weaponItem(Weapon.hammer)]!.price).toBe(8);
	});

	it('sells ten equal upgrade gains with a higher price at each level', () => {
		const seat = { ...freshSeat(), money: 10000 };
		const base = seat.hp;
		let paid = 0;
		for (let level = 1; level <= 10; level++) {
			const price = shopPrice(seat, Item.hpUp);
			expect(price).toBeGreaterThan(paid);
			const money = seat.money;
			expect(buy(seat, Item.hpUp)).toBe(true);
			expect(seat.money).toBe(money - price);
			expect(seat.ups.hp).toBe(level);
			expect(seat.hp).toBe(base + level * ITEMS[Item.hpUp]!.amount * 1.5);
			paid = price;
			delete seat.shopUpgrades;
		}
		expect(buy(seat, Item.hpUp)).toBe(false);
	});

	it('converts an existing campaign save without changing earned stats', () => {
		const { upgradeVersion: _, ...legacy } = freshSeat();
		legacy.ups = { hp: 2, armor: 1, mp: 3, regen: 5, atk: 1, cannon: 1 };
		legacy.hp = TUNE.BASE_HP + ITEMS[Item.hpUp]!.amount * 6;
		settings.set({ campaign: { runs: [null, [legacy]] } });
		const [seat] = stageSeats(1);
		expect(seat!.ups).toEqual({ hp: 4, armor: 2, mp: 6, regen: 10, atk: 1, cannon: 0 });
		expect(maxHpOf(seat!.ups)).toBe(legacy.hp);
		saveStageSeats(1, [seat!]);
		expect(stageSeats(1)).toEqual([seat]);
	});

	it('splits every remaining coin on a clear, including those still under cover', () => {
		const game = startGame(OPEN, [human(0), human(0), { ...cpu(1), sandbag: true }], { stage: 0 });
		const s = game.fullState;
		const [first, second, enemy] = s.tanks;
		const value = ITEMS[Item.coin]!.money;
		for (const cell of [38, 39, 40]) s.item[cell] = Item.coin;
		s.tile[40] = Tile.brick;
		second!.alive = false;
		enemy!.alive = false;
		run(game, 1);
		expect(s.phase).toBe(Phase.ended);
		expect([first!.money, second!.money]).toEqual([Math.ceil(3 * value / 2), Math.floor(3 * value / 2)]);
		expect(s.item.slice(38, 41)).toEqual([Item.none, Item.none, Item.none]);
		expect(s.events.filter((event) => event.k === 'sweepCoin')).toHaveLength(3);
		run(game, 2);
		expect(first!.money + second!.money).toBe(3 * value);
	});

	it('preserves 400 purchased aurora rounds across both an immediate retry and a stage reload', () => {
		const seat = { ...freshSeat(), money: 10000 };
		for (let k = 0; k < 4; k++) expect(buy(seat, weaponItem(Weapon.aurora))).toBe(true);
		saveStageSeats(9, [seat]);
		const config = campaignConfig(9, [SOLO_CONTROLLER], stageStarts(9));
		const play = (starts = config) => new TanksGame({ ...starts, seed: 'aurora' }).fullState.tanks[0]!;
		expect(play().rounds).toBe(400);
		recordLoss(9);
		expect(play().rounds).toBe(400);
		expect(play(campaignConfig(9, [SOLO_CONTROLLER], stageStarts(9))).rounds).toBe(400);
	});

	it('keeps what the shop sold for every later play of the stage', () => {
		const seat = freshSeat();
		seat.money = shopPrice(seat, Item.mpUp);
		expect(buy(seat, Item.mpUp)).toBe(true);
		saveStageSeats(3, [seat]);
		const [reopened] = stageSeats(3);
		expect(buy(reopened!, Item.mpUp)).toBe(false);
		expect(reopened!.shopUpgrades?.mp).toBe(true);
		const start = stageStarts(3)[0]!;
		const t = new TanksGame({ ...campaignConfig(3, [SOLO_CONTROLLER], [start]), seed: 'kept' }).fullState.tanks[0]!;
		expect(t.mpPerm).toBe(1);
		expect(t.maxMp).toBe(TUNE.BASE_MP + ITEMS[Item.mpUp]!.amount * TUNE.PERM_UP_SCALE);
	});
});

describe('playing a stage together', () => {
	it.each([1, 2, 3, 4])('seats %i players at their own controllers, side by side, as one team', (n) => {
		const seats = [0, 1, 100, 101].slice(0, n);
		const config = campaignConfig(0, seats);
		const humans = config.players.filter((p) => !p.cpu);
		expect(humans.map((p) => p.controllerIndex)).toEqual(seats);
		expect(new Set(humans.map((p) => p.team))).toEqual(new Set([0]));
		const game = new TanksGame({ ...config, seed: 'together' });
		const spots = game.fullState.tanks.slice(0, n).map((t) => `${t.x},${t.y}`);
		expect(new Set(spots).size).toBe(n);
		expect(config.players.length - n).toBeGreaterThan(campaignStages()[0]!.foes.length);
	});

	it('is won by the team while one player is still standing', () => {
		const game = startGame(OPEN, [human(0), { ...human(0), controllerIndex: 1 }, foe()], { solo: true });
		destroy(game, 0, 2);
		run(game, 1);
		expect(game.fullState.phase).toBe(1);
		destroy(game, 2, 1);
		run(game, 1);
		expect(game.fullState.winner).toBe(0);
	});
});

describe('fire that stays', () => {
	const rows = ['1..TT.........2', '...............', '...............', '3.............4'];

	it('leaves the ground it passed over burning: a tank that stays in it catches fire after FLAME_IGNITE_FRAMES, not one of the team that lit it', () => {
		const game = startGame(rows, [human(0), human(1), { ...human(0), controllerIndex: 2 }]);
		const s = game.fullState;
		const [me, foeTank, friend] = s.tanks;
		arm(me!, Weapon.flame);
		place(me!, 1.5, 2.5, RIGHT);
		place(foeTank!, 12.5, 0.5);
		place(friend!, 12.5, 3.5);
		run(game, 2, { fire: true, aim: RIGHT });
		expect(me!.rays.find((ray) => ray.kind === 'flame')!.len).toBeGreaterThan(3);
		const cell = 2 * game.fullConst.w + 4;
		expect(s.flames[cell]).toBeGreaterThan(0);
		run(game, 1);
		place(foeTank!, 4.5, 2.5);
		place(friend!, 3.5, 2.5);
		run(game, TUNE.FLAME_IGNITE_FRAMES - 1);
		expect(foeTank!.burn).toBe(0);
		run(game, 2);
		expect(foeTank!.burn).toBeGreaterThan(0);
		expect(friend!.burn).toBe(0);
		run(game, TUNE.GROUND_FIRE_FRAMES);
		expect(s.flames[cell]).toBe(0);
	});

	it('burns a tree down, and it catches the tree beside it on the way', () => {
		const game = startGame(rows, [human(0), { ...cpu(1), sandbag: true }]);
		const s = game.fullState;
		const me = s.tanks[0]!;
		arm(me, Weapon.flame);
		place(me, 1.5, 0.5, RIGHT);
		run(game, 1, { fire: true, aim: RIGHT });
		place(me, 1.5, 3.5, RIGHT);
		const [a, b] = [3, 4];
		expect(s.flames[a]).toBeGreaterThan(0);
		expect(s.flames[b]).toBe(0);
		run(game, TUNE.TREE_SPREAD_FRAMES + 1);
		expect(s.flames[b]).toBeGreaterThan(0);
		run(game, TUNE.TREE_BURN_FRAMES);
		expect(s.tile[a]).toBe(Tile.floor);
		run(game, TUNE.TREE_BURN_FRAMES);
		expect(s.tile[b]).toBe(Tile.floor);
	});
});

describe('a blow reaches across a gap', () => {
	it('lands on an enemy up to MELEE_GAP off the hull in front, and the tool swings by itself', () => {
		const game = startGame(OPEN, [human(0), { ...cpu(1), sandbag: true }]);
		const [me, it] = game.fullState.tanks;
		me!.weapons |= 1 << Weapon.hammer;
		place(me!, 3.5, 5.5, RIGHT);
		place(it!, 3.5 + 0.72 + TUNE.MELEE_GAP - 0.05, 5.5);
		const hp = it!.hp + it!.armor;
		run(game, 1, { fire: true, aim: RIGHT });
		run(game, 20);
		expect(it!.hp + it!.armor).toBeLessThan(hp);
		expect(me!.swingWith).toBe(Weapon.hammer);
	});
});

describe('turrets', () => {
	it('fire what they hold inside when it flies as a shell — a special weapon too — and their cannon otherwise', () => {
		expect(turretWeapon(weaponItem(Weapon.missile))).toBe(Weapon.missile);
		expect(turretWeapon(weaponItem(Weapon.shotgun))).toBe(Weapon.shotgun);
		expect(turretWeapon(weaponItem(Weapon.rail))).toBe(Weapon.cannon);
		expect(turretWeapon(Item.gem)).toBe(Weapon.cannon);
		const game = startGame(['1......', '...@...', '.......', '3.....4'], [human(0), { ...cpu(1), sandbag: true }]);
		const s = game.fullState;
		s.item[1 * 7 + 3] = weaponItem(Weapon.shotgun);
		place(s.tanks[0]!, 3.5, 3.5);
		place(s.tanks[1]!, 6.5, 0.5);
		let shots: number[] = [];
		for (let k = 0; k < 300 && !shots.length; k++) {
			run(game, 1);
			shots = s.bullets.filter((b) => b.owner === -1).map((b) => b.weapon);
		}
		expect(shots).toEqual(new Array(WEAPONS[Weapon.shotgun]!.shots).fill(Weapon.shotgun));
	});
});

describe('the tag over a tank', () => {
	it('reads TARGET over what a stage is won by, BOSS over a boss, nothing over the rest, CPU in versus', () => {
		const all = campaignConfig(0);
		expect(all.players.slice(1).every((_, k) => seatTag(all, k + 1) === 'TARGET')).toBe(true);
		const firebreak = campaignConfig(8);
		firebreak.players.forEach((p, i) => {
			if (p.cpu) expect(seatTag(firebreak, i)).toBe(p.target ? 'TARGET' : '');
		});
		const boss = campaignConfig(4);
		expect(seatTag(boss, 1)).toBe('BOSS');
		expect(seatTag({ mapId: 'meadow', players: [human(0), cpu(1)], timeLimitSec: 0 }, 1)).toBe('CPU');
	});
});
