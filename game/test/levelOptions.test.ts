// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { ITEMS, Item, Tire, WEAPONS, Weapon } from '../src/game/items';
import { blankLevel } from '../src/game/levels';
import { FOE_PRESETS } from '../src/game/maps';
import { levelConfig } from '../src/game/matchSetup';
import { hurtTank } from '../src/game/rules';
import { Phase, type PlayerSetup } from '../src/game/types';
import { EAST, FULL, destroy, health, human, place, run, startGame } from './helpers';

const open = ['1......2', '........', '........', '3......4'];
const sandbag = (hp = 20): PlayerSetup => ({ controllerIndex: -1, cpu: 2, team: 1, color: 1, hp, sandbag: true });

/** The item `item` lying right in front of tank 0, which then drives over it. */
function pickUp(game: ReturnType<typeof startGame>, item: number): void {
	const t = game.fullState.tanks[0]!;
	place(t, 1.5, 1.5);
	game.fullState.item[1 * 8 + 2] = item;
	run(game, 30, EAST);
}

describe('a drawn level’s rules', () => {
	it('turns its enemies into sandbags, and leaves out the ones that would roll out later', () => {
		const level = blankLevel('x', 'x');
		level.foes = FOE_PRESETS[1]!.foes.map((f) => ({ ...f }));
		level.options = { sandbag: true };
		const config = levelConfig(level);
		expect(config.players.slice(1).every((p) => p.sandbag && !p.after)).toBe(true);
		expect(config.players.length).toBe(1 + level.foes.filter((f) => !f.after).length);
	});

	it('starts the player with the level’s coins and opens the armory', () => {
		const level = blankLevel('x', 'x');
		level.options = { coins: 100, armory: true };
		const config = levelConfig(level);
		expect(config.players[0]!.money).toBe(100);
		expect(config.armory).toBe(true);
		expect(levelConfig(blankLevel('y', 'y')).armory).toBeUndefined();
	});
});

describe('a sandbag', () => {
	it('never moves or shoots', () => {
		const game = startGame(open, [human(0), sandbag()]);
		const bag = game.fullState.tanks[1]!;
		const [x, y] = [bag.x, bag.y];
		run(game, 300);
		expect([bag.x, bag.y]).toEqual([x, y]);
		expect(game.fullState.bullets.length).toBe(0);
	});

	it('comes back at its corner whenever it is destroyed, and the match goes on', () => {
		const game = startGame(open, [human(0), sandbag()]);
		for (let k = 0; k < 3; k++) {
			game.fullState.tanks[1]!.shield = 0;
			destroy(game, 1, 0);
			expect(game.fullState.tanks[1]!.alive).toBe(false);
			run(game, TUNE.RESPAWN_FRAMES + 1);
			const bag = game.fullState.tanks[1]!;
			expect(bag.alive).toBe(true);
			expect(bag.hp).toBe(20);
			expect(bag.home).toBe(game.fullConst.corners[3]);
			expect(bag.money).toBe(0);
		}
		expect(game.fullState.item[game.fullConst.corners[3]!]).not.toBe(Item.none);
		expect(game.fullState.phase).toBe(Phase.play);
		expect(game.fullState.tanks[0]!.kills).toBe(3);
	});
});

describe('the armory', () => {
	it('hands out a weapon nobody owns when the match allows it', () => {
		const game = startGame(open, [human(0), human(1)], { armory: true });
		const t = game.fullState.tanks[0]!;
		run(game, 1, { weaponPick: Weapon.shotgun });
		expect(t.weapons & (1 << Weapon.shotgun)).not.toBe(0);
		expect(t.weapon).toBe(Weapon.shotgun);
	});

	it('hands out nothing in an ordinary match', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 1, { weaponPick: Weapon.shotgun, tirePick: Tire.spiked });
		expect(t.weapons & (1 << Weapon.shotgun)).toBe(0);
		expect(t.tire).toBe(Tire.wheels);
	});

	it('fills the special slot with a full load, and puts tyres on', () => {
		const game = startGame(open, [human(0), human(1)], { armory: true });
		const t = game.fullState.tanks[0]!;
		run(game, 1, { weaponPick: Weapon.missile });
		expect([t.special, t.rounds, t.weapon]).toEqual([Weapon.missile, WEAPONS[Weapon.missile]!.ammo, Weapon.cannon]);
		run(game, 1, { tirePick: Tire.hover });
		expect(t.tire).toBe(Tire.hover);
	});
});

describe('upgrades', () => {
	it('stop at their item’s max; past it a pick-up is worth coins', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		const hull = ITEMS[Item.hpUp]!;
		for (let k = 0; k < hull.max; k++) pickUp(game, Item.hpUp);
		expect(t.maxHp).toBe(TUNE.BASE_HP + hull.max * hull.amount);
		const money = t.money;
		pickUp(game, Item.hpUp);
		expect(t.maxHp).toBe(TUNE.BASE_HP + hull.max * hull.amount);
		expect(t.money).toBe(money + TUNE.DUPLICATE_REFUND);
	});

	it('make every hit land harder with an attack upgrade', () => {
		const game = startGame(open, [human(0), human(1)]);
		pickUp(game, Item.atkUp);
		hurtTank(game.fullState, game.fullConst, 1, 10, 0);
		expect(FULL - health(game.fullState.tanks[1]!)).toBeCloseTo(10 * (1 + ITEMS[Item.atkUp]!.amount), 5);
	});

	it('add armour that grows back with armour plating', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		pickUp(game, Item.armorUp);
		expect(t.maxArmor).toBe(TUNE.BASE_ARMOR + ITEMS[Item.armorUp]!.amount);
		expect(t.armor).toBe(t.maxArmor);
	});
});
