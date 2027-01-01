// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BossMove, begin as startMove, inside } from '../src/game/boss';
import { cellCenter } from '../src/game/world';
import { FPS, ROBOT_HALF, TUNE } from '../src/game/constants';
import { campaignStages, stageKind } from '../src/game/stages';
import { campaignConfig } from '../src/game/matchSetup';
import { WEAPONS, Weapon } from '../src/game/items';
import { MARK, inOpening, sweepHalf, waveAt, whirlDuration } from '../src/game/robot';
import { handPosition, shoulder } from '../src/game/robotHands';
import { hitRobotHands, hurtTank } from '../src/game/rules';
import { DIR_X, DIR_Y, dirDelta, wrapDir } from '../src/game/tables';
import { TanksGame } from '../src/game/TanksGame';
import { IDLE_INPUT, Tile, type PlayerSetup } from '../src/game/types';
import { FULL, LEFT, RIGHT, cpu, health, human, place, run, startGame } from './helpers';

const robot: PlayerSetup = {
	controllerIndex: -1,
	cpu: 3,
	team: 1,
	color: 1,
	hp: 3000,
	armor: 0,
	power: 1,
	boss: true,
	robot: true,
};

/** 25 × 21, open: the robot stands on (12.5, 10.5). */
const ARENA = [
	'1.......................2',
	...Array.from({ length: 19 }, () => '.'.repeat(25)),
	'3.......................4',
];
const MID = [12.5, 10.5] as const;
const ROBOT_STAGE = campaignStages().findIndex((stage) => stageKind(stage).robot);

/** The player and a sandbag on the player's side against the robot, which faces right. */
function fight() {
	const game = startGame(ARENA, [human(0), robot, { ...cpu(0), sandbag: true }]);
	const s = game.fullState;
	const it = s.tanks[1]!;
	place(it, MID[0], MID[1], RIGHT);
	return { game, s, c: game.fullConst, me: s.tanks[0]!, it, ally: s.tanks[2]!, b: s.bosses[0]! };
}

/** The robot starts `move` now. */
function begin(game: TanksGame, move: number): void {
	const s = game.fullState;
	const b = s.bosses[0]!;
	startMove(s, b, s.tanks[b.tank]!, move);
}

/** Tank `t` with `hp` HP, enough to live through several of the robot's blows. */
function sturdy(t: { hp: number; maxHp: number; armor: number; maxArmor: number }, hp = 5000): void {
	t.hp = t.maxHp = hp;
	t.armor = t.maxArmor = 0;
}

describe('the final stage: the giant robot', () => {
	it('is the last stage: the robot alone, ROBOT_HP, on the enemy start of the foundry, five cells across and flattening them', () => {
		expect(ROBOT_STAGE).toBe(campaignStages().length - 1);
		const game = new TanksGame({ ...campaignConfig(ROBOT_STAGE), seed: 'robot' });
		const { fullState: s, fullConst: c } = game;
		expect([c.w, c.h]).toEqual([25, 21]);
		expect(s.bosses.map((b) => b.tank)).toEqual([1]);
		const it = s.tanks[1]!;
		expect([it.maxHp, it.maxArmor]).toEqual([7000, 0]);
		expect([it.x, it.y]).toEqual(cellCenter(c, inside(c, c.foeSpawns[0]!)));
		for (let y = Math.floor(it.y - ROBOT_HALF); y <= Math.floor(it.y + ROBOT_HALF); y++)
			for (let x = Math.floor(it.x - ROBOT_HALF); x <= Math.floor(it.x + ROBOT_HALF); x++)
				expect([Tile.tree, Tile.brick, Tile.rock]).not.toContain(s.tile[y * c.w + x]);
	});

	it('plays the same from the same seed', () => {
		const games = [0, 1].map(() => new TanksGame({ ...campaignConfig(ROBOT_STAGE), seed: 'same' }));
		for (let f = 0; f < 2400; f++) {
			const input = { ...IDLE_INPUT, mx: f % 300 < 150 ? 4 : -4, my: f % 200 < 100 ? 4 : -4, fire: f % 40 < 5 };
			for (const game of games) game.processFrame([input, IDLE_INPUT]);
		}
		expect(JSON.stringify(games[1]!.fullState)).toBe(JSON.stringify(games[0]!.fullState));
	});

	it('has no weak back: its chest takes ROBOT_CORE_TAKEN times over, and only while the eye beam or the stomp has it open', () => {
		const { game, s, c, it } = fight();
		const front: [number, number] = [it.x + 4, it.y];
		const back: [number, number] = [it.x - 4, it.y];
		const taken = (from: [number, number]): number => {
			const before = it.hp;
			hurtTank(s, c, 1, 10, 0, false, from);
			return before - it.hp;
		};
		expect([taken(front), taken(back)]).toEqual([10 * TUNE.BOSS_FRONT_TAKEN, 10 * TUNE.BOSS_FRONT_TAKEN]);
		for (const move of [BossMove.sweep, BossMove.stomp]) {
			begin(game, move);
			expect([taken(front), taken(back)]).toEqual([30, 10 * TUNE.BOSS_FRONT_TAKEN]);
		}
		for (const move of [BossMove.punch, BossMove.rain, BossMove.whirl, BossMove.idle]) {
			begin(game, move);
			expect(taken(front)).toBe(10 * TUNE.BOSS_FRONT_TAKEN);
		}
	});

	it("fires gatling bursts from its eyes between attacks: ROBOT_GATLING_SHOTS of the gatling's shells", () => {
		const { game, s, b, me } = fight();
		place(me, MID[0] + 9, MID[1]);
		sturdy(me);
		b.t = -10_000;
		b.reload = 0;
		const def = WEAPONS[Weapon.gatling]!;
		const shells = new Set<number>();
		for (let f = 0; f < TUNE.ROBOT_GATLING_SHOTS * Math.max(1, def.cooldown) + 4; f++) {
			run(game, 1);
			for (const shot of s.bullets)
				if (shot.owner === 1) {
					expect(shot.weapon).toBe(Weapon.gatling);
					shells.add(shot.id);
				}
		}
		expect(shells.size).toBe(TUNE.ROBOT_GATLING_SHOTS);
		expect(b.reload).toBeGreaterThan(TUNE.ROBOT_EYE_RELOAD - Math.max(1, def.cooldown) - 5);
	});
});

describe('its moves', () => {
	it('punch: a fist flies down the lane on the target side, hits once on the way out, and comes home', () => {
		const { game, b, me } = fight();
		place(me, 22.5, MID[1] - 1.95);
		sturdy(me);
		begin(game, BossMove.punch);
		run(game, TUNE.ROBOT_PUNCH_WINDUP + 1);
		expect(b.fists).toHaveLength(1);
		expect(b.fists[0]!.side).toBe(-1);
		expect(b.aims[0]).toBe(RIGHT);
		run(game, Math.ceil(10 / TUNE.ROBOT_FIST_SPEED));
		expect(me.hp).toBe(me.maxHp - TUNE.ROBOT_FIST_DAMAGE);
		for (let f = 0; f < 200 && b.fists.length; f++) run(game, 1);
		expect(b.fists).toHaveLength(0);
		expect(b.move).toBe(BossMove.idle);
	});

	it('limits the punch to 70 degrees either side of the hull heading', () => {
		const { game, b, me } = fight();
		place(me, MID[0] - 8, MID[1]);
		begin(game, BossMove.punch);
		run(game, TUNE.ROBOT_PUNCH_WINDUP + 1);
		expect(b.fists).toHaveLength(1);
		expect(Math.abs(dirDelta(RIGHT, b.fists[0]!.dir)) * 360 / 256).toBeLessThanOrEqual(70);
	});

	it('punch: in a rage both fists fly, one after the other', () => {
		const { game, b, it, me } = fight();
		place(me, 22.5, MID[1]);
		it.hp = it.maxHp * TUNE.BOSS_RAGE_HP * 0.5;
		begin(game, BossMove.punch);
		run(game, TUNE.ROBOT_PUNCH_WINDUP + TUNE.ROBOT_FIST_GAP + 1);
		expect(new Set(b.fists.map((f) => f.side))).toEqual(new Set([-1, 1]));
	});

	it('stomp: a ring passes a tank standing in one of its openings, and hurts one that is not', () => {
		const { game, b, me, ally } = fight();
		begin(game, BossMove.stomp);
		run(game, 1);
		const open = b.aims[0]!;
		const shut = wrapDir(open + 42);
		expect(inOpening(b, 0, shut)).toBe(false);
		place(me, MID[0] + DIR_X[open]! * 4, MID[1] + DIR_Y[open]! * 4);
		place(ally, MID[0] + DIR_X[shut]! * 4, MID[1] + DIR_Y[shut]! * 4);
		run(game, waveAt(1) - 2);
		expect(health(me)).toBe(FULL);
		expect(health(ally)).toBe(FULL - TUNE.ROBOT_WAVE_DAMAGE);
	});

	it('rain: a mark on the target first, the rest round it, and a missile on each ROBOT_RAIN_DELAY later', () => {
		const { game, b, me } = fight();
		place(me, 3.5, 3.5);
		begin(game, BossMove.rain);
		run(game, TUNE.ROBOT_RAIN_WINDUP + 1);
		expect(b.marks.slice(0, 2)).toEqual([3.5, 3.5]);
		expect(health(me)).toBe(FULL);
		run(game, TUNE.ROBOT_RAIN_DELAY);
		expect(health(me)).toBeLessThanOrEqual(FULL - TUNE.ROBOT_RAIN_DAMAGE);
		run(game, TUNE.ROBOT_RAIN_COUNT * TUNE.ROBOT_RAIN_GAP);
		expect(b.marks.length / MARK).toBe(TUNE.ROBOT_RAIN_COUNT);
	});

	it('whirl: both arms out, ROBOT_WHIRL_TURNS whole turns, an arm hitting a tank in reach on any side and the blocks under its fists', () => {
		const { game, s, c, b, it, me, ally } = fight();
		place(me, MID[0] - 3.5, MID[1]);
		place(ally, MID[0] + TUNE.ROBOT_WHIRL_REACH + 2.5, MID[1]);
		sturdy(me);
		const wall = Math.floor(MID[1] - TUNE.ROBOT_WHIRL_REACH) * c.w + Math.floor(MID[0]);
		s.tile[wall] = Tile.brick;
		s.hp[wall] = 99;
		begin(game, BossMove.whirl);
		run(game, TUNE.ROBOT_WHIRL_WINDUP);
		expect([me.hp, it.body]).toEqual([me.maxHp, RIGHT]);
		run(game, Math.ceil(TUNE.ROBOT_WHIRL_FRAMES / TUNE.ROBOT_WHIRL_TURNS));
		expect(me.hp).toBeLessThanOrEqual(me.maxHp - TUNE.ROBOT_WHIRL_DAMAGE);
		expect(s.tile[wall]).toBe(Tile.floor);
		run(game, whirlDuration() - Math.ceil(TUNE.ROBOT_WHIRL_FRAMES / TUNE.ROBOT_WHIRL_TURNS));
		expect(it.body).toBe(RIGHT);
		expect(health(ally)).toBe(FULL);
		run(game, TUNE.ROBOT_RECOVER + 2);
		expect(b.move).toBe(BossMove.idle);
	});

	it('launches six homing missiles per shoulder over 90 frames', () => {
		const { game, s, it } = fight();
		begin(game, BossMove.robotMissiles);
		run(game, TUNE.ROBOT_RAIN_WINDUP);
		expect(s.bullets).toHaveLength(0);
		const shots: number[] = [];
		for (let frame = 0; frame <= 90; frame++) {
			run(game, 1);
			for (const e of s.events.filter((e) => e.k === 'shot' && e.n === 1)) {
				expect([e.x, e.y]).toEqual(shoulder(it, shots.length % 2 ? 1 : -1));
				shots.push(frame);
			}
		}
		expect(shots).toEqual(Array.from({ length: 12 }, (_, i) => Math.round((i * 90) / 11)));
		const missiles = s.bullets.filter((b) => b.weapon === Weapon.missile);
		expect(missiles).toHaveLength(12);
		expect(missiles.every((b) => b.damage === WEAPONS[Weapon.missile]!.damage / 2)).toBe(true);
	});

	it('each finger fires a beam, and a destroyed hand cannot fire or launch', () => {
		const { game, s, c, it, b } = fight();
		expect(b.handHp).toEqual([2000, 2000]);
		begin(game, BossMove.fingerLasers);
		run(game, TUNE.ROBOT_HAND_LASER_WINDUP + 1);
		expect(b.handRays).toHaveLength(10);
		const [x, y] = handPosition(it, b, -1);
		const bodyHp = it.hp;
		expect(hitRobotHands(s, c, 0, x, y, 0.2, 2000)).toBe(true);
		expect(b.handHp).toEqual([0, 2000]);
		expect(it.hp).toBe(bodyHp);
		run(game, 1);
		expect(b.handRays).toHaveLength(5);
		begin(game, BossMove.fistLasers);
		run(game, TUNE.ROBOT_PUNCH_WINDUP + 1);
		expect(b.fists.map(({ side }) => side)).toEqual([1]);
	});

	it('only chooses to detach below half health', () => {
		const { game, b, it, me } = fight();
		sturdy(me);
		place(me, MID[0] + 8, MID[1]);
		for (const hp of [it.maxHp / 2, it.maxHp / 2 - 1]) {
			it.hp = hp;
			const moves = new Set<number>();
			for (let n = 0; n < 100; n++) {
				begin(game, BossMove.idle);
				b.t = TUNE.ROBOT_IDLE_FRAMES;
				run(game, 1);
				moves.add(b.move);
			}
			expect(moves.has(BossMove.fistLasers)).toBe(hp < it.maxHp / 2);
		}
	});

	it('warns with five fixed parallel lanes and staggers detached hand warnings and firing', () => {
		const { game, b, me, s } = fight();
		place(me, MID[0] + 10, MID[1]);
		sturdy(me);
		begin(game, BossMove.fistLasers);
		run(game, TUNE.ROBOT_PUNCH_WINDUP + 17);
		expect(b.fists).toHaveLength(2);
		const [left, right] = b.fists;
		const warning = b.handRays.slice();
		expect(warning).toHaveLength(5);
		expect(warning.every((ray) => ray.preview && ray.dir === warning[0]!.dir)).toBe(true);
		expect(s.bullets.some((bullet) => bullet.owner === 1 && bullet.weapon === Weapon.gatling)).toBe(true);
		const first = left!.beamAt!;
		run(game, FPS - 1);
		expect(b.handRays).toEqual(warning);
		expect(right!.beamAt).toBeUndefined();
		run(game, 1);
		expect(b.handRays).toEqual(warning.map((ray) => ({ ...ray, preview: false })));
		if (b.move === BossMove.idle) b.t = -10000;
		run(game, FPS / 2);
		expect(right!.beamAt).toBe(first + FPS * 1.5);
		run(game, Math.max(0, TUNE.ROBOT_HAND_LASER_FRAMES - FPS / 2));
		expect(left!.beamAt).toBe(0);
		const wait = left!.readyAt! + FPS - first - TUNE.ROBOT_HAND_LASER_FRAMES;
		expect(wait).toBeGreaterThanOrEqual(2 * FPS);
		expect(wait).toBeLessThanOrEqual(4 * FPS);
	});

	it('keeps detached hands across body attacks and recalls them before a punch or whirl', () => {
		for (const move of [BossMove.punch, BossMove.whirl]) {
			const { game, b, it, me } = fight();
			place(me, MID[0] + 10, MID[1]);
			sturdy(me);
			it.hp = it.maxHp / 2 - 1;
			begin(game, BossMove.fistLasers);
			run(game, TUNE.ROBOT_PUNCH_WINDUP + 16 + TUNE.ROBOT_HAND_LASER_FRAMES);
			expect(it.x).toBeGreaterThan(MID[0]);
			const positions = b.fists.map((f) => [f.x, f.y]);
			begin(game, BossMove.robotMissiles);
			run(game, TUNE.ROBOT_HAND_LASER_WINDUP + 1);
			expect(b.fists.map((f) => [f.x, f.y])).not.toEqual(positions);
			expect(b.handRays.length).toBeGreaterThan(0);
			begin(game, move);
			run(game, 1);
			expect(b.handRays).toHaveLength(0);
			expect(b.t).toBe(0);
			for (let i = 0; i < 90 && b.fists.length; i++) run(game, 1);
			expect(b.fists).toHaveLength(0);
			run(game, 1);
			expect(b.t).toBe(1);
		}
	});

	it('whirls through three layers with a pause between layers and moves below half HP', () => {
		const { game, b, it, me } = fight();
		place(me, MID[0] + 7.5, MID[1]);
		it.hp = it.maxHp / 2 - 1;
		begin(game, BossMove.whirl);
		run(game, TUNE.ROBOT_WHIRL_WINDUP);
		const start = it.x;
		const turn = TUNE.ROBOT_WHIRL_FRAMES / TUNE.ROBOT_WHIRL_TURNS;
		run(game, turn);
		expect(it.x).toBeGreaterThan(start);
		expect(b.handRays).toHaveLength(0);
		run(game, turn);
		expect(b.handRays).toHaveLength(0);
		run(game, 1);
		expect(b.handRays).toHaveLength(0);
	});

	it('sweep: the eye beam does ROBOT_SWEEP_DAMAGE a frame', () => {
		const { game, s, me } = fight();
		place(me, MID[0] + 6, MID[1]);
		sturdy(me);
		begin(game, BossMove.sweep);
		let worst = 0;
		for (let f = 0; f < TUNE.ROBOT_SWEEP_WINDUP + TUNE.ROBOT_SWEEP_FRAMES + 1; f++) {
			run(game, 1);
			for (const e of s.events) if (e.k === 'dmg' && e.x2 === 0) worst = Math.max(worst, e.n);
		}
		expect(worst).toBe(TUNE.ROBOT_SWEEP_DAMAGE);
	});

	it('sweeps a whole turn with a wider pillar below ten percent HP', () => {
		const { game, b, it: robotTank, me, ally } = fight();
		place(me, MID[0] + 8, MID[1]);
		place(ally, MID[0] - 8, MID[1]);
		sturdy(me, 50_000);
		sturdy(ally, 50_000);
		robotTank.hp = robotTank.maxHp * 0.1 - 1;
		begin(game, BossMove.sweep);
		run(game, TUNE.ROBOT_SWEEP_WINDUP + 1);
		expect(sweepHalf(b)).toBe(TUNE.ROBOT_SWEEP_HALF * 8);
		let turn = 0;
		let heading = robotTank.dir;
		while (robotTank.pillar > 0) {
			run(game, 1);
			turn += dirDelta(heading, robotTank.dir);
			heading = robotTank.dir;
		}
		expect(Math.abs(turn)).toBe(256);
		expect(ally.hp).toBeLessThan(ally.maxHp);
	});

	it('sweep: the eye beam crosses its arc through the target; a tank behind it is never touched', () => {
		const { game, me, ally } = fight();
		place(me, MID[0] + 6, MID[1]);
		place(ally, MID[0] - 6, MID[1], LEFT);
		begin(game, BossMove.sweep);
		run(game, TUNE.ROBOT_SWEEP_WINDUP + TUNE.ROBOT_SWEEP_FRAMES + 1);
		expect(health(me)).toBeLessThan(FULL);
		expect(health(ally)).toBe(FULL);
	});
});
