// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BossMove, HERO_ARMS, inside } from '../src/game/boss';
import { cellCenter } from '../src/game/world';
import { BOSS_HALF, TUNE } from '../src/game/constants';
import { ITEMS, Item, WEAPONS, Weapon } from '../src/game/items';
import { campaignStages, stageKind } from '../src/game/stages';
import { SOLO_CONTROLLER } from '../src/game/types';
import { campaignConfig } from '../src/game/matchSetup';
import { hurtTank } from '../src/game/rules';
import { dirDelta } from '../src/game/tables';
import { TanksGame } from '../src/game/TanksGame';
import { BulletKind, Tile, type PlayerSetup, type TankInput } from '../src/game/types';
import { DOWN, EAST, RIGHT, UP, cpu, place, run, startGame } from './helpers';

const hero: PlayerSetup = { controllerIndex: 0, cpu: 0, team: 0, color: 0, hp: 1500, armor: 0, power: 1, boss: true };
const cpuBoss: PlayerSetup = {
	controllerIndex: -1,
	cpu: 3,
	team: 1,
	color: 1,
	hp: 1000,
	armor: 0,
	power: 1,
	boss: true,
};

/** 15 × 11, open. */
const ARENA = ['1.............2', ...Array.from({ length: 9 }, () => '.'.repeat(15)), '3.............4'];

/** The player as a boss against one ordinary enemy that only stands there. */
function asBoss(rows = ARENA) {
	const game = startGame(rows, [hero, { ...cpu(1), sandbag: true }]);
	const s = game.fullState;
	return { game, s, c: game.fullConst, me: s.tanks[0]!, b: s.bosses[0]! };
}

function press(game: TanksGame, input: Partial<TankInput>): void {
	run(game, 1, input);
	run(game, 1);
}

describe('F1: the player as a boss', () => {
	it('is the player seat of any stage, against the stage as it is; the stage of three bosses has them too', () => {
		const first = campaignConfig(0, [SOLO_CONTROLLER], [{ money: 50 }], 'normal', true);
		expect(first.players[0]).toMatchObject({ cpu: 0, boss: true, hp: TUNE.HERO_HP, armor: TUNE.HERO_ARMOR });
		expect(first.players[0]!.money).toBeUndefined();
		expect(first.players.slice(1)).toEqual(campaignConfig(0).players.slice(1));

		const three = campaignStages().findIndex((stage) => stageKind(stage).bosses === 3);
		const last = new TanksGame({
			...campaignConfig(three, [SOLO_CONTROLLER], [{ money: 0 }], 'normal', true),
			seed: 'f1',
		});
		const s = last.fullState;
		const c = last.fullConst;
		expect(s.bosses.map((b) => b.tank)).toEqual([0, 1, 2, 3]);
		expect([s.tanks[0]!.x, s.tanks[0]!.y]).toEqual(cellCenter(c, inside(c, c.corners[0]!)));
		for (const k of [1, 2, 3]) expect(s.tanks[k]!.maxHp).toBe(TUNE.BOSS_GROUP_HP);
	});

	it('starts in its own corner, a cell in; the enemies keep theirs', () => {
		const game = new TanksGame({
			...campaignConfig(0, [SOLO_CONTROLLER], [{ money: 0 }], 'normal', true),
			seed: 'corner',
		});
		const [me, ...foes] = game.fullState.tanks;
		for (const foe of foes.filter((t) => t.alive))
			expect(Math.max(Math.abs(foe.x - me!.x), Math.abs(foe.y - me!.y))).toBeGreaterThan(BOSS_HALF + 1);
	});

	it('turns toward the stick, then drives; flattens the blocks it meets and picks up the money it drives over', () => {
		const rows = [...ARENA];
		rows[1] = '.......BBB.....';
		const { game, s, c, me } = asBoss(rows);
		place(me, 3.5, 5.5, UP);
		run(game, 20, EAST);
		expect(me.x).toBeCloseTo(3.5, 5);
		expect(me.body).not.toBe(UP);
		const coin = 5 * c.w + 9;
		s.item[coin] = Item.coin;
		place(me, 4.5, 5.5, RIGHT);
		run(game, Math.ceil(6 / TUNE.HERO_SPEED), EAST);
		expect(me.x).toBeGreaterThan(9.5);
		expect(s.item[coin]).toBe(Item.none);
		expect(me.money).toBe(ITEMS[Item.coin]!.money);
		place(me, 8.5, 3.5, UP);
		run(game, 10, { my: -4 });
		expect(s.tile[1 * c.w + 8]).toBe(Tile.floor);
	});

	it('swap steps through its own armaments; fire uses the one picked', () => {
		const { game, s, me, b } = asBoss();
		place(me, 5.5, 5.5, RIGHT);
		expect(HERO_ARMS[b.arm]!.move).toBe(BossMove.idle);
		run(game, 1, { fire: true, aim: RIGHT });
		expect(s.bullets.filter((k) => k.kind === BulletKind.charged && k.owner === 0)).toHaveLength(1);
		run(game, 5, { fire: true, aim: RIGHT });
		expect(s.bullets.filter((k) => k.kind === BulletKind.charged && k.owner === 0)).toHaveLength(1);
		for (let k = 1; k < HERO_ARMS.length; k++) {
			run(game, 1, { swap: true });
			expect(s.events.some((e) => e.k === 'arm' && e.n === k)).toBe(true);
			run(game, 1);
		}
		expect(HERO_ARMS[b.arm]!.move).toBe(BossMove.jump);
		run(game, 1, { swap: true });
		expect(b.arm).toBe(0);
		run(game, 1);
		run(game, 1, { swap: true });
		run(game, 1, { fire: true });
		expect(b.move).toBe(BossMove.broadside);
	});

	it('fires fifty shells per flank with twice the range and reloads the main gun three times as fast', () => {
		const { game, s, me, b } = asBoss();
		place(me, 5.5, 5.5, RIGHT);
		run(game, 1, { fire: true, aim: RIGHT });
		expect(b.reload).toBe(Math.round(TUNE.BOSS_GUN_RELOAD / 3));
		b.arm = HERO_ARMS.findIndex((arm) => arm.move === BossMove.broadside);
		const firstId = s.nextId;
		run(game, 1, { fire: true, aim: RIGHT });
		run(game, TUNE.BOSS_BROADSIDE_WINDUP);
		const def = WEAPONS[Weapon.burst]!;
		const first = s.bullets.filter((bullet) => bullet.weapon === Weapon.burst);
		expect(first).toHaveLength(10);
		expect(first.every((bullet) => bullet.life === def.life * 2 - 1)).toBe(true);
		run(game, def.burstGap * 9);
		expect(s.nextId - firstId).toBe(100);
	});

	it('a tapped icon (weaponPick) picks an armament directly, as touch has no swap button', () => {
		const { game, b } = asBoss();
		run(game, 1, { weaponPick: 3 });
		expect(b.arm).toBe(3);
		run(game, 1, { weaponPick: HERO_ARMS.length });
		expect(b.arm).toBe(3);
	});

	it('the jump is an armament: it leaps along the aim, and not again for HERO_JUMP_COOLDOWN', () => {
		const { game, me, b } = asBoss();
		place(me, 4.5, 5.5, RIGHT);
		b.arm = HERO_ARMS.findIndex((arm) => arm.move === BossMove.jump);
		run(game, 1, { fire: true, aim: RIGHT });
		expect(b.move).toBe(BossMove.jump);
		const from = me.x;
		run(game, TUNE.BOSS_JUMP_WINDUP, { aim: RIGHT });
		expect(me.air).toBeGreaterThan(0);
		expect(me.x).toBe(from);
		expect(me.lx).toBeCloseTo(from + TUNE.HERO_JUMP_RANGE, 5);
		run(game, TUNE.BOSS_JUMP_FRAMES + TUNE.HERO_RECOVER * 2);
		expect(b.move).toBe(BossMove.idle);
		press(game, { fire: true });
		expect(b.move).toBe(BossMove.idle);
		run(game, b.cool);
		press(game, { fire: true });
		expect(b.move).toBe(BossMove.jump);
	});

	it('dash is a charge straight ahead after a short wind-up, on HERO_CHARGE_COOLDOWN', () => {
		const { game, me, b } = asBoss();
		place(me, 3.5, 5.5, RIGHT);
		run(game, 1, { dash: true });
		expect(b.move).toBe(BossMove.charge);
		expect(me.dashCd).toBe(TUNE.HERO_CHARGE_COOLDOWN);
		run(game, TUNE.HERO_CHARGE_WINDUP);
		expect(me.x).toBe(3.5);
		run(game, 20);
		expect(me.x).toBeGreaterThan(3.5 + 15 * TUNE.BOSS_CHARGE_SPEED);
		expect(me.y).toBeCloseTo(5.5, 5);
		run(game, TUNE.BOSS_CHARGE_FRAMES + TUNE.HERO_RECOVER + 2);
		expect(b.move).toBe(BossMove.idle);
		press(game, { dash: true });
		expect(b.move).toBe(BossMove.idle);
	});

	it('has HERO_HP and HERO_ARMOR; the armour takes hits first and grows back', () => {
		const seat = campaignConfig(0, [SOLO_CONTROLLER], [{ money: 0 }], 'normal', true).players[0]!;
		const game = startGame(ARENA, [seat, { ...cpu(1), sandbag: true }]);
		const s = game.fullState;
		const me = s.tanks[0]!;
		expect([me.maxHp, me.maxArmor, me.armor]).toEqual([TUNE.HERO_HP, TUNE.HERO_ARMOR, TUNE.HERO_ARMOR]);
		hurtTank(s, game.fullConst, 0, 40, -1);
		expect(me.hp).toBe(TUNE.HERO_HP);
		expect(me.armor).toBe(TUNE.HERO_ARMOR - 40);
		run(game, TUNE.ARMOR_REGEN_WAIT + Math.ceil(40 / TUNE.ARMOR_REGEN) + 5);
		expect(me.armor).toBe(TUNE.HERO_ARMOR);
	});

	it('the special weapon is the pillar of light, on HERO_PILLAR_COOLDOWN', () => {
		const { game, me, b } = asBoss();
		place(me, 5.5, 5.5, RIGHT);
		run(game, 1, { special: true });
		expect(b.move).toBe(BossMove.pillar);
		expect(me.specialCd).toBe(TUNE.HERO_PILLAR_COOLDOWN);
		run(game, TUNE.BOSS_PILLAR_WINDUP + 2, { aim: RIGHT });
		expect(me.pillar).toBeGreaterThan(0);
	});
});

describe('the pillar of light picks its way once', () => {
	it("the player's: aimed one way and then back, it does not come back", () => {
		const { game, me, b } = asBoss();
		place(me, 5.5, 5.5, RIGHT);
		run(game, 1, { special: true });
		run(game, TUNE.BOSS_PILLAR_WINDUP + 1, { aim: RIGHT });
		run(game, 30, { aim: DOWN });
		expect(b.spin).toBe(1);
		const swept = me.dir;
		expect(dirDelta(RIGHT, swept)).toBeGreaterThan(0);
		run(game, 30, { aim: UP });
		expect(me.dir).toBe(swept);
	});

	it("the CPU's: a player who gets past it to the other side leaves it standing", () => {
		const game = startGame(ARENA, [{ controllerIndex: 0, cpu: 0, team: 0, color: 0 }, cpuBoss]);
		const s = game.fullState;
		const me = s.tanks[0]!;
		const it = s.tanks[1]!;
		const b = s.bosses[0]!;
		place(it, 7.5, 5.5, RIGHT);
		place(me, 13.5, 5.5);
		b.move = BossMove.pillar;
		b.t = TUNE.BOSS_PILLAR_WINDUP;
		me.shield = 99999;
		place(me, 13.5, 9.5);
		run(game, 20);
		expect(b.spin).toBe(1);
		const swept = it.dir;
		place(me, 13.5, 1.5);
		run(game, 20);
		expect(it.dir).toBe(swept);
	});
});
