// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { TUNE } from '../src/game/constants';
import { WEAPONS, Weapon } from '../src/game/items';
import { LEFT, RIGHT, UP, arm, human, place, run, startGame } from './helpers';

const wide = ['1..............2', '................', '................', '3..............4'];

/** Tank 1 parked in the path of tank 0's cannon, 3 cells to the right. */
function shotAt(): ReturnType<typeof startGame> {
	const game = startGame(wide, [human(0), human(1)]);
	const [a, b] = game.fullState.tanks;
	place(a!, 2.5, 1.5, RIGHT);
	place(b!, 5.5, 1.5, LEFT);
	return game;
}

/** Run until tank 1 is hit; the frame's events are still in the state. */
function untilHit(game: ReturnType<typeof startGame>): void {
	run(game, 1, { aim: RIGHT, fire: true });
	for (let f = 0; f < 60 && !game.fullState.events.some((e) => e.k === 'hit'); f++) run(game, 1);
}

describe('hit stop', () => {
	it('freezes the tank it hits, then knocks it back the way the shell flew', () => {
		const game = shotAt();
		const b = game.fullState.tanks[1]!;
		untilHit(game);
		expect(b.stop).toBe(TUNE.HIT_STOP_FRAMES);
		const x = b.x;
		for (let f = 1; f < TUNE.HIT_STOP_FRAMES; f++) {
			run(game, 1, { mx: -4 }, 1);
			expect(b.x).toBe(x);
		}
		run(game, 1, {}, 1);
		expect(b.stop).toBe(0);
		run(game, 8, {}, 1);
		expect(b.x).toBeGreaterThan(x + 0.05);
	});

	it('leaves a light tick alone: a beam neither freezes nor knocks', () => {
		const game = shotAt();
		const [a, b] = game.fullState.tanks;
		arm(a!, Weapon.beam);
		run(game, 30, { aim: RIGHT, fire: true });
		expect(b!.stop).toBe(0);
		expect(b!.x).toBe(5.5);
	});

	it('says how much each hit took off, for the number that floats up', () => {
		const game = shotAt();
		untilHit(game);
		const dmg = game.fullState.events.find((e) => e.k === 'dmg');
		expect(dmg?.x2).toBe(1);
		expect(dmg?.n).toBe(WEAPONS[Weapon.cannon]!.damage);
	});
});

describe('the money cannon', () => {
	it('costs coins a shot and hits for a share of every coin carried', () => {
		const game = shotAt();
		const [a, b] = game.fullState.tanks;
		arm(a!, Weapon.money);
		a!.money = 60;
		untilHit(game);
		expect(a!.money).toBe(60 - TUNE.MONEY_SHOT_COST);
		expect(b!.maxHp + b!.maxArmor - (b!.hp + b!.armor)).toBe(Math.floor(60 / TUNE.MONEY_DAMAGE_DIV));
	});

	it('does not fire without the coins for a shot', () => {
		const game = shotAt();
		const a = game.fullState.tanks[0]!;
		arm(a, Weapon.money);
		a.money = TUNE.MONEY_SHOT_COST - 1;
		run(game, 1, { aim: RIGHT, fire: true });
		expect(game.fullState.bullets).toHaveLength(0);
		expect(game.fullState.events.some((e) => e.k === 'deny')).toBe(true);
		expect(a.money).toBe(TUNE.MONEY_SHOT_COST - 1);
	});
});

describe('auto-aim', () => {
	const three = (): ReturnType<typeof startGame> => {
		const game = startGame(wide, [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		place(a!, 7.5, 1.5, UP);
		place(b!, 2.5, 1.5);
		place(c!, 12.5, 1.5);
		return game;
	};

	it('turns a firing turret with nothing aiming to the enemy with the least HP', () => {
		const game = three();
		const [a, b, c] = game.fullState.tanks;
		b!.hp = 50;
		c!.hp = 20;
		run(game, 1, { fire: true, auto: true });
		expect(a!.dir).toBe(RIGHT);
		c!.hp = 70;
		run(game, 20, { auto: true });
		run(game, 1, { special: true, auto: true });
		expect(a!.dir).toBe(LEFT);
	});

	it('skips an enemy behind a block, gives way to an aim, and faces the hull with nobody to aim at', () => {
		const game = three();
		const [a, b, c] = game.fullState.tanks;
		b!.hp = 20;
		game.fullState.tile[1 * 16 + 4] = 3;
		run(game, 1, { fire: true, auto: true });
		expect(a!.dir).toBe(RIGHT);
		run(game, 1, { fire: true, auto: true, aim: UP });
		expect(a!.dir).toBe(UP);
		c!.alive = false;
		run(game, 1, { fire: true, auto: true });
		expect(a!.dir).toBe(a!.body);
	});

	it('stays on its target between shots rather than swinging back to the hull', () => {
		const game = three();
		const [a, , c] = game.fullState.tanks;
		c!.hp = 20;
		run(game, 1, { fire: true, auto: true });
		expect(a!.dir).toBe(RIGHT);
		run(game, 30, { auto: true });
		expect(a!.dir).toBe(RIGHT);
		expect(a!.body).toBe(UP);
	});

	it('is off unless the input asks for it', () => {
		const game = three();
		const a = game.fullState.tanks[0]!;
		run(game, 1, { fire: true });
		expect(a.dir).toBe(UP);
	});
});
