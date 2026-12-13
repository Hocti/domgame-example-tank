// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { TUNE } from '../src/game/constants';
import { ITEMS, Item, Tire, Weapon, tireItem, weaponItem } from '../src/game/items';
import { campaignConfig } from '../src/game/matchSetup';
import type { PlayerSetup } from '../src/game/types';
import { destroy, human, load, place, run, startGame } from './helpers';

const ROWS = ['1......2', '........', '........', '3......4'];

function foe(grade: number): PlayerSetup {
	return { controllerIndex: -1, cpu: grade, team: 1, color: 1, hp: 40, grade, sandbag: true };
}

/** A sandbag of `grade` standing on `item`: what it holds afterwards, and what is left on the ground. */
function standOn(grade: number, item: number) {
	const game = startGame(ROWS, [human(0), { ...foe(grade), sandbag: false, cpu: 0, controllerIndex: 5 }]);
	const s = game.fullState;
	const t = s.tanks[1]!;
	place(t, 4.5, 1.5);
	s.item[8 + 4] = item;
	run(game, 2);
	return { t, left: s.item[8 + 4]! };
}

function droppedCoins(game: ReturnType<typeof startGame>): number {
	return game.fullState.item.reduce((sum, item) => sum + ITEMS[item]!.money, 0);
}

describe('enemies of a stage', () => {
	it('carry their grade in a campaign config', () => {
		const foes = campaignConfig(6).players.slice(1);
		expect(foes.every((p) => p.grade === p.cpu && p.grade! >= 1)).toBe(true);
		expect(campaignConfig(0).players[0]!.grade).toBeUndefined();
	});

	it('an ordinary one drives over coins and weapons and leaves them lying', () => {
		for (const item of [Item.gem, weaponItem(Weapon.ricochet), tireItem(Tire.spiked), Item.hpUp, Item.heart]) {
			const { t, left } = standOn(1, item);
			expect(left).toBe(item);
			expect([t.money, t.weapons, t.tires, t.hpLv]).toEqual([0, 1 << Weapon.cannon, 1 << Tire.wheels, 0]);
		}
	});

	it('a seasoned one takes a weapon, but neither a special weapon nor money nor anything else', () => {
		const got = standOn(2, weaponItem(Weapon.ricochet));
		expect(got.left).toBe(Item.none);
		expect(got.t.weapon).toBe(Weapon.ricochet);
		for (const item of [weaponItem(Weapon.rail), Item.gem, tireItem(Tire.spiked), Item.atkUp])
			expect(standOn(2, item).left).toBe(item);
	});

	it('an elite takes everything but money', () => {
		expect(standOn(3, Item.gem).left).toBe(Item.gem);
		expect(standOn(3, weaponItem(Weapon.rail)).t.special).toBe(Weapon.rail);
		expect(standOn(3, tireItem(Tire.spiked)).t.tire).toBe(Tire.spiked);
		expect(standOn(3, Item.atkUp).t.atkLv).toBe(1);
	});

	it('never buys: a stall stays shut to an enemy with money', () => {
		const game = startGame(['1$.....2', '........', '........', '3......4'], [foe(3), human(1)], {}, [Item.heart]);
		const t = game.fullState.tanks[0]!;
		game.fullConst.config.players[0]!.sandbag = false;
		game.fullConst.config.players[0]!.cpu = 0;
		t.money = 99;
		t.hp = 5;
		place(t, 1.5, 0.5);
		t.cell = -1;
		run(game, 2);
		expect(t.money).toBe(99);
		expect(t.hp).toBe(5);
	});

	it('leave a reward by grade: 10, 25, 50', () => {
		expect([TUNE.FOE1_REWARD, TUNE.FOE2_REWARD, TUNE.FOE3_REWARD]).toEqual([10, 25, 50]);
		for (const grade of [1, 2, 3]) {
			const game = startGame(ROWS, [human(0), foe(grade)]);
			place(game.fullState.tanks[1]!, 4.5, 1.5);
			destroy(game, 1, 0);
			expect(droppedCoins(game)).toBe(TUNE[`FOE${grade as 1 | 2 | 3}_REWARD`]);
		}
	});
});

describe('a wreck drops what the tank had picked up', () => {
	it('nothing but coins for a tank still on its starting kit', () => {
		const game = startGame(ROWS, [human(0), human(1)]);
		place(game.fullState.tanks[1]!, 4.5, 1.5);
		destroy(game, 1, 0);
		const gear = game.fullState.item.filter(
			(item) => item !== Item.none && !ITEMS[item]!.money && item !== Item.heart
		);
		expect(gear).toEqual([]);
	});

	it('every weapon, the special weapon, every tyre and every upgrade', () => {
		const game = startGame(ROWS, [human(0), human(1)]);
		const t = game.fullState.tanks[1]!;
		place(t, 4.5, 1.5);
		t.weapons |= (1 << Weapon.ricochet) | (1 << Weapon.shotgun);
		t.tires |= 1 << Tire.spiked;
		load(t, Weapon.rail);
		t.hpLv = 2;
		t.atkLv = 1;
		t.charger = true;
		destroy(game, 1, 0);
		const count = (item: number): number => game.fullState.item.filter((it) => it === item).length;
		expect(count(weaponItem(Weapon.ricochet))).toBe(1);
		expect(count(weaponItem(Weapon.shotgun))).toBe(1);
		expect(count(weaponItem(Weapon.rail))).toBe(1);
		expect(count(tireItem(Tire.spiked))).toBe(1);
		expect(count(Item.hpUp)).toBe(2);
		expect(count(Item.atkUp)).toBe(1);
		expect(count(Item.cannonUp)).toBe(1);
	});

	it('a laser sword comes apart into the three tools it was forged from', () => {
		const game = startGame(ROWS, [human(0), human(1)]);
		const t = game.fullState.tanks[1]!;
		place(t, 4.5, 1.5);
		t.weapons |= 1 << Weapon.laserSword;
		destroy(game, 1, 0);
		for (const w of [Weapon.axe, Weapon.hammer, Weapon.drillAxe])
			expect(game.fullState.item.includes(weaponItem(w))).toBe(true);
	});

	it('the player who drives over it has the lot', () => {
		const game = startGame(ROWS, [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 4.5, 1.5);
		b!.weapons |= 1 << Weapon.ricochet;
		destroy(game, 1, 0);
		const cell = game.fullState.item.indexOf(weaponItem(Weapon.ricochet));
		place(a!, (cell % 8) + 0.5, Math.floor(cell / 8) + 0.5);
		run(game, 1);
		expect(a!.weapons & (1 << Weapon.ricochet)).not.toBe(0);
	});
});

describe('a wreck on ground already covered in loot', () => {
	it('puts its gear where coins lay rather than lose it', () => {
		const game = startGame(ROWS, [human(0), human(1)]);
		const s = game.fullState;
		const t = s.tanks[1]!;
		place(t, 4.5, 1.5);
		for (let cell = 0; cell < s.item.length; cell++) if (s.item[cell] === Item.none) s.item[cell] = Item.coin;
		t.weapons |= (1 << Weapon.ricochet) | (1 << Weapon.shotgun);
		t.atkLv = 2;
		destroy(game, 1, 0);
		expect(s.item.includes(weaponItem(Weapon.ricochet))).toBe(true);
		expect(s.item.includes(weaponItem(Weapon.shotgun))).toBe(true);
		expect(s.item.filter((item) => item === Item.atkUp).length).toBe(2);
	});
});
