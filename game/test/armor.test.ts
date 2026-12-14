// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { ITEMS, Item, WEAPONS, Weapon } from '../src/game/items';
import { foeGrade } from '../src/game/maps';
import { campaignStages, stageKind } from '../src/game/stages';
import { campaignConfig } from '../src/game/matchSetup';
import { hurtTank } from '../src/game/rules';
import { TanksGame } from '../src/game/TanksGame';
import { EAST, FULL, RIGHT, destroy, health, human, place, run, startGame } from './helpers';

const open = ['1......2', '........', '3......4'];
const duel = ['1.2.', '....', '3..4'];

describe('armour', () => {
	it('takes a hit before HP does, and only what is left over reaches the HP', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[1]!;
		expect([t.hp, t.armor]).toEqual([TUNE.BASE_HP, TUNE.BASE_ARMOR]);
		hurtTank(game.fullState, game.fullConst, 1, 10, 0);
		expect([t.hp, t.armor]).toEqual([TUNE.BASE_HP, TUNE.BASE_ARMOR - 10]);
		hurtTank(game.fullState, game.fullConst, 1, 30, 0);
		expect([t.hp, t.armor]).toEqual([TUNE.BASE_HP - 10, 0]);
	});

	it('grows back once the tank has gone unhurt for a while, and HP does not', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[1]!;
		hurtTank(game.fullState, game.fullConst, 1, TUNE.BASE_ARMOR + 10, 0);
		run(game, TUNE.ARMOR_REGEN_WAIT);
		expect(t.armor).toBe(0);
		run(game, 60);
		expect(t.armor).toBeGreaterThan(0);
		run(game, 600);
		expect([t.hp, t.armor]).toEqual([TUNE.BASE_HP - 10, TUNE.BASE_ARMOR]);
	});

	it("gives an ordinary enemy none, a seasoned one a little and an elite a player's", () => {
		expect([1, 2, 3].map((g) => foeGrade(g).armor)).toEqual([0, 10, TUNE.BASE_ARMOR]);
		const stage = campaignStages().findLastIndex((def) => !stageKind(def).bosses);
		const game = new TanksGame({ ...campaignConfig(stage), seed: 'grades' });
		game.fullState.tanks.slice(1).forEach((t, k) => {
			expect(t.maxArmor).toBe(foeGrade(campaignStages()[stage]!.foes[k]!.level).armor);
		});
	});
});

describe('enemy grades', () => {
	it("an ordinary enemy does half a player's damage with the same cannon, a seasoned one three quarters", () => {
		const dealt = (power: number | undefined): number => {
			const game = startGame(duel, [{ ...human(0), power }, human(1)]);
			const b = game.fullState.tanks[1]!;
			place(b, 2.5, 0.5);
			run(game, 1, { aim: RIGHT, fire: true });
			run(game, 20);
			return FULL - health(b);
		};
		const full = WEAPONS[Weapon.cannon]!.damage;
		expect(dealt(undefined)).toBe(full);
		expect(dealt(foeGrade(1).power)).toBe(full * 0.5);
		expect(dealt(foeGrade(2).power)).toBe(full * 0.75);
		expect(foeGrade(3).power).toBe(1);
	});

	it('keeps elites for the last two stages before the boss', () => {
		const first = campaignStages().findIndex((stage) => stage.foes.some((f) => f.level === 3));
		expect(first).toBe(campaignStages().filter((stage) => !stageKind(stage).bosses).length - 2);
	});
});

describe('what a wreck leaves', () => {
	it('lies on the ground for whoever drives over it first', () => {
		const game = startGame(open, [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		place(b!, 3.5, 1.5);
		place(c!, 2.5, 1.5);
		b!.money = 30;
		destroy(game, 1, 0);
		expect(a!.money).toBe(0);
		run(game, 40, EAST, 2);
		expect(c!.money).toBeGreaterThan(0);
		expect(a!.kills).toBe(1);
	});

	it('is never dropped across an edge wall or onto a block', () => {
		const game = startGame(['1T..', 'T2..', '3..4'], [human(0), human(1)]);
		const b = game.fullState.tanks[1]!;
		place(b, 1.5, 1.5);
		b.money = 400;
		destroy(game, 1, 0);
		const s = game.fullState;
		expect(s.item[1]).toBe(Item.none);
		expect(s.item[4]).toBe(Item.none);
		expect(s.item[5]).not.toBe(Item.none);
	});
});

describe('boosts', () => {
	const pick = (item: number) => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = item;
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		return { game, t };
	};

	it('overdrive doubles the damage of every hit, for a while', () => {
		const { game, t } = pick(Item.power);
		expect(t.boost).toBeGreaterThan(0);
		const b = game.fullState.tanks[1]!;
		hurtTank(game.fullState, game.fullConst, 1, 10, 0);
		expect(FULL - health(b)).toBe(10 * ITEMS[Item.power]!.amount);
		run(game, t.boost);
		hurtTank(game.fullState, game.fullConst, 1, 10, 0);
		expect(t.boost).toBe(0);
	});

	it('turbo makes the tank faster', () => {
		const dash = (item: number): number => {
			const { game, t } = pick(item);
			const x = t.x;
			run(game, 30, EAST);
			return t.x - x;
		};
		expect(dash(Item.haste)).toBeCloseTo(dash(Item.coin) * ITEMS[Item.haste]!.amount, 5);
	});

	it('a barrier lets nothing through until it runs out', () => {
		const { game, t } = pick(Item.barrier);
		hurtTank(game.fullState, game.fullConst, 0, 50, 1);
		expect(health(t)).toBe(FULL);
		run(game, ITEMS[Item.barrier]!.frames);
		hurtTank(game.fullState, game.fullConst, 0, 50, 1);
		expect(health(t)).toBe(FULL - 50);
	});

	it('every boost has a name and says what it does', () => {
		for (const item of [Item.power, Item.haste, Item.barrier]) {
			expect(ITEMS[item]!.name).not.toBe('');
			expect(ITEMS[item]!.help).not.toBe('');
		}
	});
});
