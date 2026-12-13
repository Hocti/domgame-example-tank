// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BossMove } from '../src/game/boss';
import { ROBOT_HALF, TUNE } from '../src/game/constants';
import { STAGES } from '../src/game/maps';
import { campaignConfig } from '../src/game/matchSetup';
import { MARK, inOpening, waveAt } from '../src/game/robot';
import { hurtTank } from '../src/game/rules';
import { DIR_X, DIR_Y, wrapDir } from '../src/game/tables';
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
const ROBOT_STAGE = STAGES.findIndex((stage) => stage.robot);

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
	const b = game.fullState.bosses[0]!;
	b.move = move;
	b.t = 0;
	b.aims = [];
	b.marks = [];
	b.hits = [];
}

describe('stage 10: the giant robot', () => {
	it('is the last stage: the robot alone, ROBOT_HP, in the middle of the foundry, five cells across and flattening them', () => {
		expect(ROBOT_STAGE).toBe(STAGES.length - 1);
		const game = new TanksGame({ ...campaignConfig(ROBOT_STAGE), seed: 'robot' });
		const { fullState: s, fullConst: c } = game;
		expect([c.w, c.h]).toEqual([25, 21]);
		expect(s.bosses.map((b) => b.tank)).toEqual([1]);
		const it = s.tanks[1]!;
		expect([it.maxHp, it.maxArmor]).toEqual([TUNE.ROBOT_HP, 0]);
		expect([it.x, it.y]).toEqual(MID);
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

	it('takes a hit on its back BOSS_REAR_TAKEN times over, and one on its front as it is', () => {
		const { s, c, it } = fight();
		hurtTank(s, c, 1, 10, 0, false, [it.x + 4, it.y]);
		expect(it.hp).toBe(it.maxHp - 10 * TUNE.BOSS_FRONT_TAKEN);
		hurtTank(s, c, 1, 10, 0, false, [it.x - 4, it.y]);
		expect(it.hp).toBe(it.maxHp - 10 * TUNE.BOSS_FRONT_TAKEN - 10 * TUNE.BOSS_REAR_TAKEN);
	});
});

describe('its moves', () => {
	it('punch: a fist flies down the lane on the target side, hits once on the way out, and comes home', () => {
		const { game, b, me } = fight();
		place(me, 22.5, MID[1] - 1.95);
		begin(game, BossMove.punch);
		run(game, TUNE.ROBOT_PUNCH_WINDUP + 1);
		expect(b.fists).toHaveLength(1);
		expect(b.fists[0]!.side).toBe(-1);
		expect(b.aims[0]).toBe(RIGHT);
		run(game, Math.ceil(10 / TUNE.ROBOT_FIST_SPEED));
		expect(health(me)).toBe(FULL - TUNE.ROBOT_FIST_DAMAGE);
		for (let f = 0; f < 200 && b.fists.length; f++) run(game, 1);
		expect(b.fists).toHaveLength(0);
		expect(b.move).toBe(BossMove.idle);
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

	it('swipe: the ground in front is swept, a tank and a wall there alike; behind it nothing is touched', () => {
		const { game, s, c, b, me, ally } = fight();
		place(me, MID[0] + 3.5, MID[1]);
		place(ally, MID[0] - 3.5, MID[1]);
		const wall = 9 * c.w + 16;
		s.tile[wall] = Tile.brick;
		s.hp[wall] = 99;
		begin(game, BossMove.swipe);
		run(game, TUNE.ROBOT_SWIPE_WINDUP + 1);
		expect(health(me)).toBe(FULL - TUNE.ROBOT_SWIPE_DAMAGE);
		expect(health(ally)).toBe(FULL);
		expect(s.tile[wall]).toBe(Tile.floor);
		run(game, TUNE.ROBOT_RECOVER + 2);
		expect(b.move).toBe(BossMove.idle);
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
