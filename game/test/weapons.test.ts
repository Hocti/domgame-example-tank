// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { BASE_HP, BASE_SP, MINE_ARM_FRAMES, SHRAPNEL_LIFE } from '../src/game/constants';
import { WEAPONS, Weapon } from '../src/game/items';
import { BulletKind, Tile, Wall } from '../src/game/types';
import { DOWN, RIGHT, arm, human, place, run, startGame } from './helpers';

const fire = (dir = RIGHT) => ({ aim: dir, fire: true });

describe('blocks and tools', () => {
	it('takes ten cannon shells to fell a tree, and ten to break a brick wall', () => {
		for (const ch of ['T', 'B']) {
			const game = startGame([`1.${ch}.`, '....', '3..4'], [human(0), human(1)]);
			const t = game.fullState.tanks[0]!;
			t.mp = 1000;
			t.maxMp = 1000;
			let shots = 0;
			while (game.fullState.tile[2] !== Tile.floor && shots < 20) {
				run(game, 1, fire());
				shots += game.fullState.events.filter((e) => e.k === 'shot').length;
				run(game, 30);
			}
			expect(shots).toBe(10);
		}
	});

	it('fells a tree with one axe blow, breaks bricks with one hammer blow', () => {
		const cases = [
			['T', Weapon.axe],
			['B', Weapon.hammer],
		] as const;
		for (const [ch, weapon] of cases) {
			const game = startGame([`1${ch}..`, '....', '3..4'], [human(0), human(1)]);
			arm(game.fullState.tanks[0]!, weapon);
			run(game, 1, fire());
			expect(game.fullState.tile[1]).toBe(Tile.floor);
		}
	});

	it('cannot dent rock with shells', () => {
		const game = startGame(['1R..', '....', '3..4'], [human(0), human(1)]);
		run(game, 200, fire());
		expect(game.fullState.tile[1]).toBe(Tile.rock);
	});

	it('picks a rock up with the claw and throws it at an enemy', () => {
		const game = startGame(['1R....2', '.......', '3.....4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 5.5, 0.5);
		arm(a!, Weapon.claw);
		run(game, 1, fire());
		expect(a!.carrying).toBe(true);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		run(game, 20);
		run(game, 1, fire());
		expect(a!.carrying).toBe(false);
		run(game, 60);
		expect(b!.hp).toBeLessThan(BASE_HP - 40);
	});
});

describe('guns', () => {
	it('fires a fan of three with the triple shot and two side by side with the twin', () => {
		for (const [weapon, count] of [
			[Weapon.triple, 3],
			[Weapon.twin, 2],
			[Weapon.shotgun, 6],
		] as const) {
			const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
			arm(game.fullState.tanks[0]!, weapon);
			run(game, 1, fire());
			expect(game.fullState.bullets).toHaveLength(count);
		}
	});

	it('fires five shells in a burst, then needs a long reload', () => {
		const game = startGame(['1.......', '........', '3......4'], [human(0), human(1)]);
		arm(game.fullState.tanks[0]!, Weapon.burst);
		let shots = 0;
		for (let f = 0; f < 90; f++) {
			run(game, 1, fire());
			shots += game.fullState.events.filter((e) => e.k === 'shot').length;
		}
		expect(shots).toBe(5);
	});

	it('bounces a ricochet shell off a wall and back', () => {
		const game = startGame(['1..#', '....', '3..4'], [human(0), human(1)]);
		arm(game.fullState.tanks[0]!, Weapon.ricochet);
		run(game, 1, fire());
		run(game, 14);
		const b = game.fullState.bullets[0]!;
		expect(b.vx).toBeLessThan(0);
		expect(b.bounce).toBe(2);
	});

	it('scatters shrapnel where a cluster shell lands', () => {
		const game = startGame(['1..T', '....', '3..4'], [human(0), human(1)]);
		arm(game.fullState.tanks[0]!, Weapon.cluster);
		run(game, 1, fire());
		let most = 0;
		for (let f = 0; f < 20; f++) {
			run(game, 1);
			most = Math.max(most, game.fullState.bullets.filter((b) => b.kind === BulletKind.shrapnel).length);
		}
		expect(most).toBe(WEAPONS[Weapon.cluster]!.cluster);
		run(game, SHRAPNEL_LIFE);
		expect(game.fullState.bullets).toHaveLength(0);
	});

	it('steers a homing missile toward the enemy', () => {
		const game = startGame(['1.......', '........', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 5.5, 3.5);
		arm(a!, Weapon.missile);
		run(game, 1, fire());
		run(game, 20);
		expect(game.fullState.bullets[0]!.vy).toBeGreaterThan(0);
	});

	it('stops shells at an edge wall', () => {
		const walls = new Array<number>(12).fill(0);
		walls[2] = Wall.west;
		const game = startGame(['1..2', '....', '3..4'], [human(0), human(1)], {}, [], walls);
		const b = game.fullState.tanks[1]!;
		run(game, 120, fire());
		expect(b.hp).toBe(BASE_HP);
	});
});

describe('heavy weapons pay for their power', () => {
	it('fires the railgun through every tank and tree in the line, and the recoil pins the tank', () => {
		const game = startGame(['1.2.T.3.', '........', '.......4'], [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		place(b!, 2.5, 0.5);
		place(c!, 6.5, 0.5);
		arm(a!, Weapon.rail);
		run(game, 1, fire());
		const dmg = WEAPONS[Weapon.rail]!.damage;
		expect(b!.hp).toBe(BASE_HP - dmg);
		expect(c!.hp).toBe(BASE_HP - dmg);
		expect(game.fullState.tile[4]).toBe(Tile.floor);
		expect(a!.mp).toBeLessThan(40);
		expect(a!.stun).toBeGreaterThan(20);
		run(game, 10, { my: -4 });
		expect(a!.x).toBe(0.5);
	});

	it('flattens rock with a nuke, and does not spare the tank that fired it', () => {
		const game = startGame(['1.R.', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		arm(t, Weapon.nuke);
		run(game, 1, fire());
		run(game, 30);
		expect(game.fullState.tile[2]).toBe(Tile.floor);
		expect(t.hp).toBe(BASE_HP - WEAPONS[Weapon.nuke]!.damage);
	});

	it('lobs a mortar over a wall onto a tank behind it', () => {
		const game = startGame(['1.BB.2..', '........', '3......4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		place(b!, 5.5, 0.5);
		arm(a!, Weapon.mortar);
		run(game, 1, fire());
		run(game, 50);
		expect(b!.hp).toBe(BASE_HP - WEAPONS[Weapon.mortar]!.damage);
		expect(game.fullState.tile[2]).toBe(Tile.brick);
	});

	it('sets a tank alight with the flamethrower', () => {
		const game = startGame(['1.2.', '....', '3..4'], [human(0), human(1)]);
		const b = game.fullState.tanks[1]!;
		place(b!, 2.2, 0.5);
		arm(game.fullState.tanks[0]!, Weapon.flame);
		run(game, 30, fire());
		expect(b.burn).toBeGreaterThan(0);
		expect(b.hp).toBeLessThan(BASE_HP);
	});

	it('arms a mine, which then goes off under whoever drives onto it', () => {
		const game = startGame(['1....2', '......', '3....4'], [human(0), human(1)]);
		const [a, b] = game.fullState.tanks;
		arm(a!, Weapon.mine);
		run(game, 1, { fire: true });
		place(a!, 4.5, 2.5);
		place(b!, 0.5, 0.5);
		run(game, MINE_ARM_FRAMES - 5);
		expect(b!.hp).toBe(BASE_HP);
		run(game, 10);
		expect(b!.hp).toBe(BASE_HP - WEAPONS[Weapon.mine]!.damage);
	});

	it('blows up the blocks around a bomb and hurts whoever stays next to it', () => {
		const game = startGame(['1B..', 'T...', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		arm(t, Weapon.bomb);
		run(game, 1, { fire: true });
		run(game, 120);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(game.fullState.tile[4]).toBe(Tile.floor);
		expect(t.hp).toBe(BASE_HP - WEAPONS[Weapon.bomb]!.damage);
	});
});

describe('energy', () => {
	it('burns a tank with the beam only while there is energy, and a wall stops it', () => {
		const game = startGame(['1..2B.', '......', '3....4'], [human(0), human(1), human(2)]);
		const [a, b, c] = game.fullState.tanks;
		place(b!, 3.5, 0.5);
		place(c!, 5.5, 0.5);
		arm(a!, Weapon.beam);
		run(game, 30, fire());
		expect(b!.hp).toBeLessThan(BASE_HP);
		expect(a!.beamLen).toBeLessThan(3.1);
		expect(c!.hp).toBe(BASE_HP);
		a!.mp = 0;
		a!.regen = 0;
		a!.sp = 0;
		const hp = b!.hp;
		run(game, 30, fire());
		expect(b!.hp).toBe(hp);
	});

	it('spends energy on shots and wins it back over time', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		run(game, 300, fire());
		const low = t.mp;
		expect(low).toBeLessThan(t.maxMp - 20);
		run(game, 120);
		expect(t.mp).toBeGreaterThan(low + 15);
	});

	it('pays for shots from special supply once energy is gone, and refuses when both are', () => {
		const game = startGame(['1...', '....', '3..4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.mp = 0;
		t.regen = 0;
		run(game, 1, fire());
		expect(t.sp).toBe(BASE_SP - WEAPONS[Weapon.cannon]!.cost);
		t.sp = 0;
		run(game, 60, fire(DOWN));
		expect(game.fullState.bullets.filter((b) => b.life > 60)).toHaveLength(0);
	});
});
