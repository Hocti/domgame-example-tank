// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { FPS, TUNE } from '../src/game/constants';
import { ITEMS, Item, Tire, Weapon, tireItem, weaponItem } from '../src/game/items';
import { tanksMatchGame } from '../src/game/matchGame';
import { scoreRules, versusConfig } from '../src/game/matchSetup';
import { collapseTick } from '../src/game/shrink';
import { TanksGame } from '../src/game/TanksGame';
import { Phase, Tile, type MatchConfig, type ScoreRules } from '../src/game/types';
import { EAST, FULL, arm, cpu, destroy, fit, health, human, place, run, startGame } from './helpers';

const OPEN = ['1.......2', '.........', '.........', '.........', '3.......4'];
const three = [human(0), human(1), human(2)];

function match(score: Partial<ScoreRules> = {}, extra: Partial<MatchConfig> = {}, rows = OPEN) {
	const game = startGame(rows, three, { score: { target: 10, hp: 50, ...score }, ...extra });
	const s = game.fullState;
	return { game, s, c: game.fullConst, a: () => s.tanks[0]!, b: () => s.tanks[1]!, k: () => s.tanks[2]! };
}

/** Tank `j` destroyed by tank `by`, whatever shield it came back with. */
function kill(game: TanksGame, j: number, by: number): void {
	game.fullState.tanks[j]!.shield = 0;
	destroy(game, j, by);
}

describe('a score match', () => {
	it('starts every tank on the share of HP and armour its setup asks for', () => {
		expect(health(match().a())).toBe(FULL / 2);
		expect(health(match({ hp: 100 }).a())).toBe(FULL);
		const t = match({ hp: 25 }).a();
		expect([t.maxHp, t.maxArmor]).toEqual([TUNE.BASE_HP / 4, TUNE.BASE_ARMOR / 4]);
	});

	it('gives a point for a kill, and brings the wreck back three seconds later with its points', () => {
		const { game, s, a, b } = match();
		kill(game, 1, 0);
		expect([a().score, a().kills]).toEqual([1, 1]);
		expect(b().alive).toBe(false);
		run(game, TUNE.SCORE_RESPAWN_FRAMES - 1);
		expect(b().alive).toBe(false);
		run(game, 1);
		expect(b().alive).toBe(true);
		expect(health(b())).toBe(FULL / 2);
		expect(b().shield).toBeGreaterThan(0);
		kill(game, 0, 1);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		// Not on top of the crown it lost in its old corner.
		expect(s.crown!.cell).toBe(0);
		expect([a().x, a().y]).not.toEqual([0.5, 0.5]);
		expect([a().alive, a().score, b().score]).toEqual([true, 1, 1]);
		for (let n = 0; n < 5; n++) {
			kill(game, 1, 0);
			run(game, TUNE.SCORE_RESPAWN_FRAMES);
			expect(b().alive).toBe(true);
		}
		expect(s.phase).toBe(Phase.play);
		expect(TUNE.SCORE_RESPAWN_FRAMES).toBe(3 * FPS);
	});

	it.each([
		{ seat: 0, weaponDropped: true, tiresDropped: true },
		{ seat: 1, weaponDropped: false, tiresDropped: true },
		{ seat: 2, weaponDropped: false, tiresDropped: false },
	])('drops gear using the rank of seat $seat before the kill', ({ seat, weaponDropped, tiresDropped }) => {
		const { game, s } = match();
		s.tanks.forEach((t, i) => (t.score = 2 - i));
		s.crown!.wearer = 0;
		const t = s.tanks[seat]!;
		place(t, 4.5, 2.5);
		arm(t, Weapon.shotgun);
		t.weapons |= 1 << Weapon.ricochet;
		fit(t, Tire.spiked);
		t.tires |= 1 << Tire.hover;
		t.boost = t.shield = t.haste = t.twin = t.triple = 10;
		kill(game, seat, (seat + 1) % 3);
		const dropped = s.events.filter((event) => event.k === 'drop').map((event) => event.n);
		expect(dropped).toContain(weaponItem(Weapon.ricochet));
		expect(dropped.includes(weaponItem(Weapon.shotgun))).toBe(weaponDropped);
		for (const tire of [Tire.spiked, Tire.hover]) expect(dropped.includes(tireItem(tire))).toBe(tiresDropped);
		for (const item of [Item.heart, Item.power, Item.barrier, Item.haste, Item.twinShot, Item.tripleShot])
			expect(dropped).not.toContain(item);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		expect(s.tanks[seat]!.weapon).toBe(weaponDropped ? Weapon.cannon : Weapon.shotgun);
		expect(s.tanks[seat]!.tire).toBe(tiresDropped ? Tire.wheels : Tire.spiked);
	});

	it('comes back at the corner farthest from everybody', () => {
		const { game, a, b, k } = match();
		place(a(), 7.5, 0.5);
		place(k(), 0.5, 3.5);
		kill(game, 1, 0);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		expect([b().x, b().y]).toEqual([8.5, 4.5]);
	});

	it('gives no point for destroying oneself', () => {
		const { game, a } = match();
		kill(game, 0, 0);
		expect(a().score).toBe(0);
	});

	it('has no money: no coins or shops on the map, none from a wreck, a turret or a spare upgrade', () => {
		const rows = ['1cng$@..2', '.h.......', '.........', '.........', '3.......4'];
		const game = startGame(rows, three, { score: { target: 10, hp: 50 } }, [Item.heart]);
		const { fullState: s, fullConst: c } = game;
		expect(c.stalls).toEqual([]);
		expect(s.tile[4]).toBe(Tile.floor);
		expect([s.item[1], s.item[2], s.item[3], s.item[4]]).toEqual([Item.none, Item.none, Item.none, Item.none]);
		expect(s.item[c.w + 1]).toBe(Item.heart);
		const a = s.tanks[0]!;
		a.atkLv = ITEMS[Item.atkUp]!.max;
		s.item[c.w] = Item.atkUp;
		place(a, 0.5, 1.5);
		s.hp[5] = 1;
		run(game, 1, { aim: 0, fire: true });
		place(a, 3.5, 0.5);
		run(game, 30, { aim: 0, fire: true });
		expect(s.tile[5]).toBe(Tile.floor);
		kill(game, 1, 0);
		run(game, 2);
		expect(a.money).toBe(0);
		expect(s.item.filter((item) => ITEMS[item]!.money > 0)).toEqual([]);
	});

	it('plays a generated arena without shops, coins or the money cannon', () => {
		const config = { mapId: 'river', players: [cpu(0), cpu(1)], timeLimitSec: 0, seed: 'score' };
		const usual = new TanksGame(config).fullState;
		expect(usual.tile).toContain(Tile.stall);
		expect(usual.crown).toBeNull();
		const s = new TanksGame({ ...config, score: { target: 10, hp: 50 } }).fullState;
		expect(s.tile).not.toContain(Tile.stall);
		expect(s.item.filter((item) => ITEMS[item]!.money > 0 || item === weaponItem(Weapon.money))).toEqual([]);
		expect(s.item.filter((item) => item !== Item.none).length).toBeGreaterThan(20);
	});

	it('lets a tank ride the cart for nothing', () => {
		const { game, a } = match({}, {}, ['1X+++X..2', '.........', '.........', '.........', '3.......4']);
		run(game, 12, EAST);
		expect(a().riding).toBe(true);
	});

	it('keeps power-ups coming onto empty ground, never money, up to a share of it', () => {
		const { game, s } = match();
		const lying = () => s.item.filter((item) => item !== Item.none);
		expect(lying()).toEqual([]);
		run(game, TUNE.SCORE_RESTOCK_FRAMES * 3);
		expect(lying().length).toBeGreaterThanOrEqual(2);
		run(game, TUNE.SCORE_RESTOCK_FRAMES * 40);
		const open = s.tile.length;
		expect(lying().length).toBe(Math.ceil(open * TUNE.SCORE_RESTOCK_SHARE));
		expect(
			lying().filter(
				(item) =>
					ITEMS[item]!.money > 0 ||
					ITEMS[item]!.weapon !== undefined ||
					item === Item.heart ||
					item === Item.crown
			)
		).toEqual([]);
		s.tanks.forEach((t) => expect(s.item[Math.floor(t.y) * 9 + Math.floor(t.x)]).toBe(Item.none));
	});
});

describe('the crown', () => {
	it('is worn by whoever leads alone, and stays put while others only draw level', () => {
		const { game, s } = match();
		expect(s.crown).toEqual({ wearer: -1, cell: -1, left: 0 });
		kill(game, 2, 0);
		expect(s.crown!.wearer).toBe(0);
		expect(s.events.some((e) => e.k === 'crown' && e.n === 0)).toBe(true);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		kill(game, 2, 1);
		expect(s.crown!.wearer).toBe(0);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		kill(game, 2, 1);
		expect(s.crown!.wearer).toBe(1);
	});

	it('falls where its wearer is destroyed, and is points for whoever picks it up', () => {
		const { game, s, c, a, b, k } = match();
		kill(game, 2, 0);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		place(a(), 4.5, 2.5);
		place(b(), 2.5, 2.5);
		place(k(), 8.5, 4.5);
		kill(game, 0, 1);
		const cell = 2 * c.w + 4;
		expect(s.item[cell]).toBe(Item.crown);
		// One point each now: the kill of the wearer counts like any other, and nobody wears the crown while it lies there.
		expect([a().score, b().score]).toEqual([1, 1]);
		expect(s.crown).toMatchObject({ wearer: -1, cell, left: ITEMS[Item.crown]!.frames });
		run(game, 60, EAST, 1);
		expect(s.item[cell]).toBe(Item.none);
		expect(b().score).toBe(1 + ITEMS[Item.crown]!.amount);
		expect(s.crown).toMatchObject({ wearer: 1, cell: -1 });
	});

	it('goes back to the leader when nobody picks it up in time', () => {
		const { game, s, c, a } = match();
		kill(game, 2, 0);
		kill(game, 1, 0);
		place(a(), 4.5, 2.5);
		kill(game, 0, -1);
		const cell = 2 * c.w + 4;
		expect(s.item[cell]).toBe(Item.crown);
		run(game, ITEMS[Item.crown]!.frames - 1);
		expect(s.crown!.cell).toBe(cell);
		// Its old wearer is back by now, and stays away from it.
		place(a(), 0.5, 0.5);
		run(game, 1);
		expect(s.item[cell]).toBe(Item.none);
		expect(s.crown).toMatchObject({ wearer: 0, cell: -1 });
	});

	it('does not exist in any other match', () => {
		const game = startGame(OPEN, three);
		destroy(game, 1, 0);
		expect(game.fullState.crown).toBeNull();
		expect(game.fullState.tanks[0]!.score).toBe(0);
	});
});

describe('how a score match ends', () => {
	it('is won by the first to the target', () => {
		const { game, s } = match({ target: 2 });
		kill(game, 1, 0);
		run(game, 1);
		expect(s.phase).toBe(Phase.play);
		kill(game, 2, 0);
		run(game, 1);
		expect([s.phase, s.winner]).toEqual([Phase.ended, 0]);
	});

	it('adds allied tanks’ points toward one win target', () => {
		const game = startGame(OPEN, [human(0), human(0), human(1)], { score: { target: 5, hp: 50 } });
		const s = game.fullState;
		s.tanks[0]!.score = 2;
		s.tanks[1]!.score = 2;
		s.tanks[2]!.score = 4;
		run(game, 1);
		expect(s.phase).toBe(Phase.play);
		kill(game, 2, 1);
		run(game, 1);
		expect([s.phase, s.winner]).toEqual([Phase.ended, 0]);
	});

	it('is won on time by whoever leads, with nothing collapsing', () => {
		const { game, s, c } = match({}, { timeLimitSec: 2 });
		expect(collapseTick(c, 0)).toBe(Infinity);
		kill(game, 0, 1);
		run(game, 2 * FPS);
		expect(s.phase).toBe(Phase.play);
		run(game, 1);
		expect([s.phase, s.winner]).toEqual([Phase.ended, 1]);
		expect(s.shrinking).toBe(false);
		expect(s.tile).not.toContain(Tile.gone);
	});

	it('goes on past the time while the lead is shared, until somebody leads alone', () => {
		const { game, s } = match({}, { timeLimitSec: 1 });
		run(game, 3 * FPS);
		expect(s.phase).toBe(Phase.play);
		kill(game, 1, 0);
		kill(game, 0, 1);
		run(game, 30);
		expect(s.phase).toBe(Phase.play);
		run(game, TUNE.SCORE_RESPAWN_FRAMES);
		kill(game, 0, 2);
		run(game, 1);
		expect(s.tanks.map((t) => t.score)).toEqual([1, 1, 1]);
		expect(s.phase).toBe(Phase.play);
		kill(game, 1, 2);
		run(game, 1);
		expect([s.phase, s.winner]).toEqual([Phase.ended, 2]);
	});
});

describe('setting a score match up', () => {
	it('turns the setup into rules only when the mode says so, and mends a value no list offers', () => {
		expect(scoreRules({ mode: 'last', scoreTarget: 10, scoreHp: 50 })).toBeUndefined();
		expect(scoreRules({ mode: 'score', scoreTarget: 15, scoreHp: 75 })).toEqual({ target: 15, hp: 75 });
		expect(scoreRules({ mode: 'score', scoreTarget: 7, scoreHp: 0 })).toEqual({ target: 10, hp: 50 });
		const seats = [{ kind: 'pad', controllerIndex: 0 } as const, { kind: 'cpu', level: 2 } as const];
		expect(versusConfig('meadow', 180, seats, 1, undefined, { target: 5, hp: 50 }).score).toEqual({
			target: 5,
			hp: 50,
		});
		expect('score' in versusConfig('meadow', 180, seats)).toBe(false);
	});

	it('travels with the config, and a broken one is refused', () => {
		const config: MatchConfig = { mapId: 'meadow', players: [human(0), human(1)], timeLimitSec: 0, seed: 's' };
		const decode = (score: unknown) => tanksMatchGame.configCodec.decode({ ...config, score });
		expect(decode({ target: 10, hp: 50 })).toBeDefined();
		expect(decode({ target: 0, hp: 50 })).toBeUndefined();
		expect(decode({ target: 10 })).toBeUndefined();
		expect(decode('yes')).toBeUndefined();
	});
});
