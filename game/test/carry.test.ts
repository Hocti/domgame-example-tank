// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { TUNE } from '../src/game/constants';
import { ITEMS, SHOP_ONLY, Tire, WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { RECIPES } from '../src/game/maps';
import { campaignStages, stageKind } from '../src/game/stages';
import { SOLO_CONTROLLER } from '../src/game/types';
import { campaignConfig, enemyStrength, levelConfig } from '../src/game/matchSetup';
import { blankLevel } from '../src/game/levels';
import { TanksGame } from '../src/game/TanksGame';
import { IDLE_INPUT, type Difficulty } from '../src/game/types';
import { destroy, human, place, run, startGame } from './helpers';

describe('a stage hands the next the gear that was on', () => {
	it('starts the player with the weapon in hand, the special weapon and its rounds, and the tyres', () => {
		const kit = { weapon: Weapon.shotgun, special: Weapon.rail, rounds: 2, tire: Tire.racing };
		const t = new TanksGame({ ...campaignConfig(3, [SOLO_CONTROLLER], [{ money: 12, kit }]), seed: 'kit' })
			.fullState.tanks[0]!;
		expect([t.weapon, t.special, t.rounds, t.tire, t.money]).toEqual([
			Weapon.shotgun,
			Weapon.rail,
			2,
			Tire.racing,
			12,
		]);
		expect(t.weapons & (1 << Weapon.cannon)).not.toBe(0);
	});

	it('starts with the usual kit when nothing was carried, or the slot was empty', () => {
		const plain = new TanksGame({ ...campaignConfig(1), seed: 'kit' }).fullState.tanks[0]!;
		const empty = { weapon: Weapon.cannon, special: -1, rounds: 0, tire: Tire.wheels };
		const after = new TanksGame({
			...campaignConfig(1, [SOLO_CONTROLLER], [{ money: 0, kit: empty }]),
			seed: 'kit',
		}).fullState.tanks[0]!;
		for (const t of [plain, after])
			expect([t.weapon, t.special, t.rounds, t.tire]).toEqual([
				Weapon.cannon,
				Weapon.rockets,
				WEAPONS[Weapon.rockets]!.ammo,
				Tire.wheels,
			]);
	});
});

describe('difficulty', () => {
	const foesOf = (d: Difficulty) => campaignConfig(5, [SOLO_CONTROLLER], [{ money: 0 }], d).players.slice(1);

	it('scales every enemy of a stage, the bosses included: 70% on easy, as written on normal, 125% on hard', () => {
		expect([enemyStrength('easy'), enemyStrength('normal'), enemyStrength('hard')]).toEqual([
			TUNE.EASY_POWER,
			1,
			TUNE.HARD_POWER,
		]);
		const normal = foesOf('normal');
		for (const d of ['easy', 'hard'] as const) {
			const k = enemyStrength(d);
			foesOf(d).forEach((p, i) => {
				expect(p.hp).toBeCloseTo(normal[i]!.hp! * k, 9);
				expect(p.armor).toBeCloseTo(normal[i]!.armor! * k, 9);
				expect(p.power).toBeCloseTo(normal[i]!.power! * k, 9);
			});
		}
		const three = campaignStages().findIndex((stage) => stageKind(stage).bosses === 3);
		const bosses = campaignConfig(three, [SOLO_CONTROLLER], [{ money: 0 }], 'easy').players.filter((p) => p.boss);
		for (const p of bosses)
			expect([p.hp, p.power]).toEqual([TUNE.BOSS_GROUP_HP * TUNE.EASY_POWER, TUNE.BOSS_POWER * TUNE.EASY_POWER]);
		expect(levelConfig({ ...blankLevel('l', 'l') }, 'hard').difficulty).toBe('hard');
	});

	it('makes the CPUs play worse on easy and normal, and as well as their level allows on hard', () => {
		// The same stage and seed, the enemies equally strong: only how the CPUs play can differ.
		const after = (difficulty: Difficulty | undefined): string => {
			const config = campaignConfig(0, [SOLO_CONTROLLER], [{ money: 0 }], difficulty ?? 'hard');
			const game = new TanksGame({ ...config, difficulty, players: campaignConfig(0).players, seed: 'same' });
			for (let f = 0; f < 1500; f++) game.processFrame(game.fullConst.config.players.map(() => IDLE_INPUT));
			return JSON.stringify(game.fullState.tanks.map((t) => [t.x, t.y, t.hp]));
		};
		const [easy, normal, hard, none] = [after('easy'), after('normal'), after('hard'), after(undefined)];
		expect(hard).toBe(none);
		expect(new Set([easy, normal, hard]).size).toBe(3);
	});
});

describe('weapons out of the way', () => {
	it('never puts a hidden weapon or a shop-only one on the ground, and only shops sell the money cannon', () => {
		const ground = new Set<number>();
		const stalls = new Set<number>();
		for (const recipe of RECIPES)
			for (const seed of ['a', 'b', 'c', 'd']) {
				const game = new TanksGame({ mapId: recipe.id, players: [human(0), human(1)], timeLimitSec: 0, seed });
				const { fullState: s, fullConst: c } = game;
				s.item.forEach((item, cell) => (c.stalls.includes(cell) ? stalls : ground).add(item));
			}
		for (const w of SHOP_ONLY) expect(ground.has(weaponItem(w))).toBe(false);
		expect(stalls.has(weaponItem(Weapon.money))).toBe(true);
		expect(ITEMS[weaponItem(Weapon.money)]!.price).toBe(WEAPONS[Weapon.money]!.price);
	});

	it('cannot pick the money cannon up, and a wreck never leaves it', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		game.fullState.item[1] = weaponItem(Weapon.money);
		place(a!, 0.5, 0.5);
		run(game, 30, { mx: 4 });
		expect(a!.weapons & (1 << Weapon.money)).toBe(0);
		expect(game.fullState.item[1]).toBe(weaponItem(Weapon.money));
		b!.weapons |= 1 << Weapon.money;
		destroy(game, 1, 0);
		expect(game.fullState.item.filter((item) => item === weaponItem(Weapon.money))).toHaveLength(1);
	});
});
