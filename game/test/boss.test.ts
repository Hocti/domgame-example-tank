// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { cellCenter } from '../src/game/world';
import { BossMove, bossHome, inside, lasersFired, windupOf } from '../src/game/boss';
import { BOSS_HALF, BOSS_HIT_R, TUNE } from '../src/game/constants';
import { ITEMS, Item, WEAPONS, Weapon } from '../src/game/items';
import { campaignStages, stageKind } from '../src/game/stages';
import { campaignConfig } from '../src/game/matchSetup';
import { hurtTank } from '../src/game/rules';
import { DIRS, dirDelta } from '../src/game/tables';
import { TanksGame } from '../src/game/TanksGame';
import { BulletKind, IDLE_INPUT, Phase, Tile, type Ev, type PlayerSetup } from '../src/game/types';
import { DOWN, FULL, LEFT, RIGHT, health, human, place, run, startGame } from './helpers';

const boss: PlayerSetup = { controllerIndex: -1, cpu: 3, team: 1, color: 1, hp: 1000, armor: 0, power: 1, boss: true };

/** 15 × 11, open: the boss stands on (7.5, 5.5). */
const ARENA = ['1.............2', ...Array.from({ length: 9 }, () => '.'.repeat(15)), '3.............4'];
const MID = [7.5, 5.5] as const;
const ONE_BOSS = campaignStages().findIndex((stage) => stageKind(stage).bosses === 1);

function fight(rows = ARENA) {
	const game = startGame(rows, [human(0), boss]);
	const s = game.fullState;
	return { game, s, c: game.fullConst, me: s.tanks[0]!, it: s.tanks[1]!, b: s.bosses[0]! };
}

/** Start `move` now, and collect every event of the next `frames` frames. */
function play(game: TanksGame, move: number, frames: number): Ev[] {
	const b = game.fullState.bosses[0]!;
	b.move = move;
	b.t = 0;
	b.aims = [];
	b.rammed = false;
	const events: Ev[] = [];
	for (let f = 0; f < frames; f++) {
		run(game, 1);
		events.push(...game.fullState.events.map((e) => ({ ...e })));
	}
	return events;
}

describe('the stage of three bosses', () => {
	const last = campaignStages().findIndex((stage) => stageKind(stage).bosses === 3);

	it('is three bosses of BOSS_GROUP_HP on a 25 × 25 arena, one on each enemy start of the file', () => {
		const game = new TanksGame({ ...campaignConfig(last), seed: 'three' });
		const { fullState: s, fullConst: c } = game;
		expect([c.w, c.h]).toEqual([25, 25]);
		expect(s.bosses.map((b) => b.tank)).toEqual([1, 2, 3]);
		const me = s.tanks[0]!;
		expect([me.x, me.y]).toEqual(cellCenter(c, c.corners[0]!));
		const spots = s.bosses.map((b) => [s.tanks[b.tank]!.x, s.tanks[b.tank]!.y]);
		expect(c.foeSpawns).toHaveLength(3);
		expect(spots).toEqual(c.foeSpawns.map((cell) => cellCenter(c, inside(c, cell))));
		for (const b of s.bosses) expect(s.tanks[b.tank]!.maxHp).toBe(TUNE.BOSS_GROUP_HP);
	});

	it('plays the same from the same seed; the bosses never drive into each other, and do not all strike at once', () => {
		const games = [0, 1].map(() => new TanksGame({ ...campaignConfig(last), seed: 'crowd' }));
		const firsts = new Set<number>();
		for (let f = 0; f < 2400; f++) {
			const input = { ...IDLE_INPUT, mx: f % 300 < 150 ? 4 : -4, my: f % 200 < 100 ? 4 : -4 };
			for (const game of games) game.processFrame([input, IDLE_INPUT, IDLE_INPUT, IDLE_INPUT]);
			const s = games[0]!.fullState;
			for (const e of s.events) if (e.k === 'windup' && firsts.size < 3) firsts.add(s.tick);
			const hulls = s.bosses.map((b) => s.tanks[b.tank]!).filter((t) => t.alive && t.air === 0);
			for (const a of hulls)
				for (const o of hulls)
					if (a !== o)
						expect(Math.max(Math.abs(a.x - o.x), Math.abs(a.y - o.y))).toBeGreaterThan(BOSS_HALF * 2 - 0.2);
		}
		expect(games[0]!.fullState).toEqual(games[1]!.fullState);
		expect(firsts.size).toBe(3);
	});
});

describe('the boss stage', () => {
	it('starts with one boss in the middle of the arena, facing the player, on ground it has flattened', () => {
		const stage = ONE_BOSS;
		const game = new TanksGame({ ...campaignConfig(stage), seed: 'boss' });
		const { fullState: s, fullConst: c } = game;
		expect(s.tanks.filter(t => t.alive)).toHaveLength(2);
		expect(c.config.players[2]).toMatchObject({ target: false, delaySec: 5 });
		expect(s.bosses.map((b) => b.tank)).toEqual([1]);
		const it = s.tanks[1]!;
		expect([it.x, it.y]).toEqual([Math.floor(c.w / 2) + 0.5, Math.floor(c.h / 2) + 0.5]);
		expect([it.maxHp, it.maxArmor, it.power]).toEqual([TUNE.BOSS_HP, 0, TUNE.BOSS_POWER]);
		expect(it.special).toBe(-1);
		const home = bossHome(c, 0, 1, []);
		for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) expect(s.tile[home + dy * c.w + dx]).toBe(Tile.floor);
		const me = s.tanks[0]!;
		const toMe = Math.abs(
			dirDelta(it.body, Math.round((Math.atan2(me.y - it.y, me.x - it.x) / (Math.PI * 2)) * DIRS))
		);
		expect(toMe).toBeLessThanOrEqual(DIRS / 16);
		expect(c.config.timeLimitSec).toBe(0);
	});

	it('has no boss anywhere else', () => {
		expect(new TanksGame({ ...campaignConfig(0), seed: 'x' }).fullState.bosses).toEqual([]);
		expect(startGame(ARENA, [human(0), human(1)]).fullState.bosses).toEqual([]);
	});

	it('plays the same from the same seed, and its state is plain JSON', () => {
		const stage = ONE_BOSS;
		const games = [0, 1].map(() => new TanksGame({ ...campaignConfig(stage), seed: 'twice' }));
		for (let f = 0; f < 1500; f++) {
			const input = {
				...IDLE_INPUT,
				mx: f % 200 < 100 ? 4 : -4,
				my: f % 140 < 70 ? 4 : -2,
				fire: f % 9 < 5,
				aim: f % DIRS,
			};
			for (const game of games) game.processFrame([input, IDLE_INPUT]);
		}
		expect(games[0]!.fullState).toEqual(games[1]!.fullState);
		expect(JSON.parse(JSON.stringify(games[0]!.fullState))).toEqual(games[0]!.fullState);
		expect(games[0]!.fullState.bosses[0]!.last).not.toBe(BossMove.idle);
	});

	it('is won by destroying it, and its wreck leaves the reward', () => {
		const { game, s, c, me, it } = fight();
		place(me, 1.5, 9.5);
		it.hp = 1;
		hurtTank(s, c, 1, 50, 0, false, [it.x - 3, it.y]);
		expect(it.alive).toBe(false);
		const coins = s.item.reduce((sum, item) => sum + ITEMS[item]!.money, 0);
		expect(coins).toBe(TUNE.BOSS_REWARD);
		expect(TUNE.BOSS_REWARD).toBeLessThanOrEqual(TUNE.DROP_COINS * ITEMS[Item.gem]!.money);
		run(game, 1);
		expect(s.phase).toBe(Phase.ended);
		expect(s.winner).toBe(0);
	});
});

describe("the boss's hull", () => {
	it('takes a fraction of a hit on its plating and more than all of it on its back', () => {
		const { s, c, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		const from = (x: number, y: number): number => {
			const before = it.hp;
			hurtTank(s, c, 1, 20, -1, false, [x, y]);
			return before - it.hp;
		};
		expect(from(MID[0] + 3, MID[1])).toBeCloseTo(20 * TUNE.BOSS_FRONT_TAKEN, 5);
		expect(from(MID[0], MID[1] - 3)).toBeCloseTo(20 * TUNE.BOSS_FRONT_TAKEN, 5);
		expect(from(MID[0] - 3, MID[1])).toBeCloseTo(20 * TUNE.BOSS_REAR_TAKEN, 5);
		expect(from(MID[0] - 3, MID[1] + 1)).toBeCloseTo(20 * TUNE.BOSS_REAR_TAKEN, 5);
	});

	it('is hit by a shell at its edge, and a shell into its back is the one that hurts', () => {
		const shoot = (x: number, aim: number): { lost: number; weak: boolean } => {
			const { game, s, me, it, b } = fight();
			place(it, MID[0], MID[1], RIGHT);
			place(me, x, MID[1], aim);
			b.t = -1000;
			run(game, 1, { aim, fire: true });
			let weak = false;
			for (let f = 0; f < 40 && s.bullets.length; f++) {
				run(game, 1, { aim });
				weak ||= s.events.some((e) => e.k === 'weak');
			}
			expect(s.bullets).toHaveLength(0);
			return { lost: 1000 - it.hp, weak };
		};
		const dmg = WEAPONS[Weapon.cannon]!.damage;
		expect(shoot(MID[0] + 4, LEFT)).toEqual({ lost: dmg * TUNE.BOSS_FRONT_TAKEN, weak: false });
		expect(shoot(MID[0] - 4, RIGHT)).toEqual({ lost: dmg * TUNE.BOSS_REAR_TAKEN, weak: true });
	});

	it('is never frozen or knocked back by a hit', () => {
		const { game, s, c, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		s.bosses[0]!.t = -1000;
		hurtTank(s, c, 1, 80, 0, false, [it.x - 3, it.y]);
		expect(it.stop).toBe(0);
		run(game, 10);
		expect([it.x, it.y]).toEqual([MID[0], MID[1]]);
	});

	it('turns no faster than its hull allows, toward the player', () => {
		const { game, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, MID[0], 9.5);
		run(game, 40);
		expect(it.body).toBeGreaterThan(RIGHT);
		expect(it.body).toBeLessThanOrEqual(Math.ceil(40 * TUNE.BOSS_HULL_TURN));
	});

	it('flattens every block it drives over and leaves what they hid', () => {
		const rows = [...ARENA];
		rows[5] = '.........TBR...';
		const { game, s, me, it } = fight(rows);
		const cell = 5 * 15 + 10;
		s.item[cell] = Item.heart;
		place(it, MID[0], MID[1], RIGHT);
		place(me, 14.5, 5.5);
		run(game, 120);
		expect(it.x).toBeGreaterThan(MID[0] + 1);
		expect([s.tile[cell - 1], s.tile[cell]]).toEqual([Tile.floor, Tile.floor]);
		expect(s.item[cell]).toBe(Item.heart);
	});

	it('hurts a tank under it and pushes it out', () => {
		const { game, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, MID[0], MID[1] + 0.6, DOWN);
		game.fullState.bosses[0]!.t = -1000;
		run(game, 30);
		expect(health(me)).toBeLessThan(FULL);
		expect(Math.hypot(me.x - it.x, me.y - it.y)).toBeGreaterThanOrEqual(BOSS_HIT_R);
	});

	it('stops at the edge of the arena', () => {
		const { game, me, it } = fight();
		place(it, 13.2, MID[1], RIGHT);
		place(me, 14.5, MID[1]);
		run(game, 200);
		expect(it.x).toBeLessThanOrEqual(15 - BOSS_HALF);
	});
});

describe("the boss's attacks", () => {
	it('fires its main gun between attacks at a tank its turret has lined up, but not at one right beside it', () => {
		const shells = (x: number): number => {
			const { game, s, me, it, b } = fight();
			place(it, MID[0], MID[1], RIGHT);
			place(me, x, MID[1]);
			me.shield = 1e6;
			b.reload = 0;
			run(game, 3);
			return s.bullets.filter((k) => k.kind === BulletKind.charged && k.owner === 1).length;
		};
		expect(shells(13.5)).toBe(1);
		expect(shells(10)).toBe(0);
	});

	it('fires five volleys out of both flanks, after its wind-up and not before', () => {
		const { game, s, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, 1.5, 5.5);
		expect(play(game, BossMove.broadside, TUNE.BOSS_BROADSIDE_WINDUP - 1).some((e) => e.k === 'turret')).toBe(
			false
		);
		expect(s.bullets).toHaveLength(0);
		const def = WEAPONS[Weapon.burst]!;
		const shots = play(game, BossMove.broadside, TUNE.BOSS_BROADSIDE_WINDUP + (def.burst - 1) * def.burstGap);
		const guns = shots.filter((e) => e.k === 'turret');
		expect(guns).toHaveLength(def.burst * 2);
		expect(guns.filter((e) => e.y < it.y)).toHaveLength(def.burst);
		expect(guns.filter((e) => e.y > it.y)).toHaveLength(def.burst);
		for (const k of s.bullets) expect(k.weapon).toBe(Weapon.burst);
	});

	it('launches three homing missiles', () => {
		const { game, s, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, 1.5, 1.5);
		const b = s.bosses[0]!;
		b.move = BossMove.rockets;
		b.t = 0;
		const launched = new Set<number>();
		for (let f = 0; f <= TUNE.BOSS_ROCKET_WINDUP + 2 * TUNE.BOSS_ROCKET_GAP; f++) {
			run(game, 1);
			for (const k of s.bullets) if (k.weapon === Weapon.missile) launched.add(k.id);
		}
		expect(launched.size).toBe(3);
	});

	it('shows three laser lines before it fires along them, and only those lines hurt', () => {
		const { game, s, me, it, b } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, 12.5, 5.5);
		const before = play(game, BossMove.lasers, windupOf(BossMove.lasers));
		expect(before.filter((e) => e.k === 'lock')).toHaveLength(3);
		expect(before.some((e) => e.k === 'rail')).toBe(false);
		expect(b.aims).toEqual([RIGHT, RIGHT, RIGHT]);
		expect(lasersFired(b)).toBe(0);
		expect(health(me)).toBe(FULL);
		// Out of the first line, back into the third.
		place(me, 12.5, 2.5);
		run(game, 1);
		expect(lasersFired(b)).toBe(1);
		expect(s.events.some((e) => e.k === 'rail')).toBe(true);
		expect(health(me)).toBe(FULL);
		run(game, TUNE.BOSS_LASER_GAP);
		expect(lasersFired(b)).toBe(2);
		place(me, 12.5, 5.5);
		run(game, TUNE.BOSS_LASER_GAP);
		expect(lasersFired(b)).toBe(3);
		expect(health(me)).toBe(FULL - WEAPONS[Weapon.rail]!.damage);
	});

	it('throws its bombs behind itself — each in the air before it ticks — and is not hurt by them', () => {
		const { game, s, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, 14.5, 5.5);
		play(game, BossMove.bombs, TUNE.BOSS_BOMB_GAP + 1);
		const first = s.bullets.find((k) => k.kind === BulletKind.lob)!;
		expect(first.x).toBeGreaterThan(it.x - BOSS_HALF);
		expect(s.bullets.some((k) => k.kind === BulletKind.bomb)).toBe(false);
		run(game, TUNE.BOSS_BOMB_GAP * (TUNE.BOSS_BOMBS - 1) + TUNE.BOSS_BOMB_FLIGHT);
		const bombs = s.bullets.filter((k) => k.kind === BulletKind.bomb);
		expect(bombs).toHaveLength(TUNE.BOSS_BOMBS);
		for (const bomb of bombs) expect(bomb.x).toBeLessThan(it.x - BOSS_HALF);
		run(game, TUNE.BOMB_FUSE_FRAMES + 5);
		expect(s.bullets.filter((k) => k.kind === BulletKind.bomb)).toHaveLength(0);
		expect(it.hp).toBe(1000);
	});

	it('jumps to where the player stood, out of reach in the air, and the landing is a blast', () => {
		const { game, s, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, 3.5, 3.5);
		play(game, BossMove.jump, TUNE.BOSS_JUMP_WINDUP);
		expect(it.air).toBe(TUNE.BOSS_JUMP_FRAMES);
		expect([it.lx, it.ly]).toEqual([3.5, 3.5]);
		run(game, 10);
		run(game, 1, { aim: dirTo(me, it), fire: true });
		expect(s.bullets).toHaveLength(1);
		run(game, TUNE.BOSS_JUMP_FRAMES - 11);
		expect(it.air).toBe(0);
		expect([it.x, it.y]).toEqual([3.5, 3.5]);
		expect(it.hp).toBe(1000);
		expect(health(me)).toBeLessThanOrEqual(FULL - TUNE.BOSS_SLAM_DAMAGE);
	});

	it('lands inside the arena when the player stands in a corner', () => {
		const { game, me, it } = fight();
		place(me, 0.5, 0.5);
		play(game, BossMove.jump, TUNE.BOSS_JUMP_WINDUP);
		expect(it.lx).toBeGreaterThanOrEqual(BOSS_HALF);
		expect(it.ly).toBeGreaterThanOrEqual(BOSS_HALF);
	});

	it('charges straight ahead after its wind-up, runs the player over once, and is stuck when it rams the edge', () => {
		const { game, s, me, it, b } = fight();
		place(it, 3.5, MID[1], RIGHT);
		place(me, 9.5, MID[1]);
		play(game, BossMove.charge, TUNE.BOSS_CHARGE_WINDUP);
		expect(it.x).toBe(3.5);
		expect(it.body).toBe(RIGHT);
		for (let f = 0; f < TUNE.BOSS_CHARGE_FRAMES && !b.rammed; f++) run(game, 1);
		expect(b.rammed).toBe(true);
		expect(it.x).toBeGreaterThan(13);
		expect(health(me)).toBeLessThanOrEqual(FULL - TUNE.BOSS_CHARGE_DAMAGE);
		expect(health(me)).toBeGreaterThan(FULL - TUNE.BOSS_CHARGE_DAMAGE * 2);
		const at = it.x;
		run(game, TUNE.BOSS_CHARGE_STUCK - 2);
		expect(b.move).toBe(BossMove.charge);
		expect(it.x).toBe(at);
		run(game, 3);
		expect(b.move).toBe(BossMove.idle);
		expect(s.bosses[0]!.last).toBe(BossMove.charge);
	});

	it('pours out the pillar only after its long wind-up, and it burns what stands in it', () => {
		const { game, me, it } = fight();
		place(it, MID[0], MID[1], RIGHT);
		place(me, 12.5, 5.5);
		play(game, BossMove.pillar, TUNE.BOSS_PILLAR_WINDUP);
		expect(it.pillar).toBe(0);
		expect(health(me)).toBe(FULL);
		run(game, 5);
		expect(it.pillar).toBeGreaterThan(5);
		expect(health(me)).toBeCloseTo(FULL - 5 * WEAPONS[Weapon.aurora]!.damage, 5);
	});

	it('never makes the same attack twice running, and keeps the pillar until it is hurt', () => {
		const { game, me, it, b } = fight();
		place(me, 1.5, 9.5);
		me.shield = 1e6;
		const made: number[] = [];
		for (let f = 0; f < 6000; f++) {
			const was = b.move;
			run(game, 1);
			if (b.move !== was && b.move !== BossMove.idle) made.push(b.move);
		}
		expect(made.length).toBeGreaterThan(8);
		for (let k = 1; k < made.length; k++) expect(made[k]).not.toBe(made[k - 1]);
		expect(made).not.toContain(BossMove.pillar);
		it.hp = it.maxHp * TUNE.BOSS_PILLAR_HP - 1;
		for (let f = 0; f < 6000; f++) {
			const was = b.move;
			run(game, 1);
			if (b.move !== was && b.move !== BossMove.idle) made.push(b.move);
		}
		expect(made).toContain(BossMove.pillar);
	});
});

function dirTo(from: { x: number; y: number }, to: { x: number; y: number }): number {
	const turns = Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI * 2);
	return ((Math.round(turns * DIRS) % DIRS) + DIRS) % DIRS;
}
