// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { FPS, TUNE } from '../src/game/constants';
import { cannonChargeLimit, giantRadius, CHARGED_SHOTS, Item, STARTING_SPECIAL, WEAPONS, Weapon, weaponItem } from '../src/game/items';
import { BulletKind, Tile, Wall } from '../src/game/types';
import { loadSpecial } from '../src/game/pickups';
import { auroraWidth } from '../src/game/weapons';
import { DOWN, EAST, FULL, RIGHT, arm, health, human, load, place, run, startGame } from './helpers';

const fire = { aim: RIGHT, fire: true } as const;
const special = { aim: RIGHT, special: true } as const;
const open = ['1......2', '........', '3......4'];

describe('the special slot', () => {
	it('starts with the rocket pod, and once that is spent pulling its trigger does nothing', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		expect([t.special, t.rounds]).toEqual([STARTING_SPECIAL, WEAPONS[STARTING_SPECIAL]!.ammo]);
		t.special = -1;
		run(game, 1, special);
		expect(game.fullState.bullets).toHaveLength(0);
		expect(game.fullState.events.some((e) => e.k === 'deny')).toBe(true);
	});

	it('adds every new load to the same special without capping ammunition', () => {
		const game = startGame(open, [human(0), human(1)]);
		const tank = game.fullState.tanks[0]!;
		for (let i = 0; i < 4; i++) loadSpecial(tank, Weapon.gatling);
		expect(tank.rounds).toBe(480);
		expect(WEAPONS[Weapon.gatling]!.damage).toBe(3.75);
		expect(WEAPONS[Weapon.rockets]!.damage).toBe(20);
		loadSpecial(tank, Weapon.flame);
		run(game, 8 * FPS - 1, special);
		expect(tank.rounds).toBe(1);
		run(game, 1, special);
		expect(tank.special).toBe(-1);
	});

	it('fans each barrel of a rocket pod while using a single round for the salvo', () => {
		const map = ['1..............', ...Array<string>(7).fill('...............'), '..............4'];
		const game = startGame(map, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		const rockets = WEAPONS[STARTING_SPECIAL]!;
		place(t, 7.5, 4.5);
		t.triple = 100;
		run(game, 1, special);
		run(game, (rockets.burst - 1) * rockets.burstGap);
		expect(game.fullState.bullets.filter((bullet) => bullet.weapon === STARTING_SPECIAL)).toHaveLength(
			3 * rockets.burst
		);
		expect(t.rounds).toBe(rockets.ammo - 1);
	});

	it('takes a special weapon that is picked up, and leaves the weapon in hand alone', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = weaponItem(Weapon.rail);
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		expect([t.special, t.rounds]).toEqual([Weapon.rail, WEAPONS[Weapon.rail]!.ammo]);
		expect(t.weapon).toBe(Weapon.cannon);
		expect(t.weapons).toBe(1 << Weapon.cannon);
	});

	it('fires on its own trigger, for no energy, alongside the weapon in hand', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.missile);
		t.mp = 0;
		t.regen = 0;
		run(game, 1, special);
		expect(game.fullState.bullets.map((b) => b.weapon)).toEqual([Weapon.missile]);
		expect(t.rounds).toBe(WEAPONS[Weapon.missile]!.ammo - 1);
	});

	it('is empty again once the last round is spent', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.rail);
		let shots = 0;
		for (let f = 0; f < 600 && t.special >= 0; f++) {
			run(game, 1, special);
			shots += game.fullState.events.filter((e) => e.k === 'rail').length;
		}
		expect(shots).toBe(WEAPONS[Weapon.rail]!.ammo);
		expect(t.special).toBe(-1);
		expect(game.fullState.events.some((e) => e.k === 'spent')).toBe(true);
	});

	it('tops up when the same weapon is picked up again, and is swapped out by a different one', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		game.fullState.item[1] = weaponItem(Weapon.aurora);
		game.fullState.item[3] = weaponItem(Weapon.aurora);
		game.fullState.item[5] = weaponItem(Weapon.nuke);
		place(t, 0.5, 0.5);
		run(game, 20, EAST);
		expect([t.special, t.rounds]).toEqual([Weapon.aurora, 100]);
		t.rounds = 10;
		run(game, 40, EAST);
		expect(t.rounds).toBe(110);
		run(game, 40, EAST);
		expect([t.special, t.rounds]).toEqual([Weapon.nuke, WEAPONS[Weapon.nuke]!.ammo]);
	});
});

describe('super aurora cannon', () => {
	const wind = TUNE.AURORA_WINDUP;
	const bore = TUNE.AURORA_BORE_FRAMES;

	it('gathers light for AURORA_WINDUP frames, spending nothing, and lets go of it if the trigger comes up first', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.aurora);
		run(game, wind, special);
		expect([t.auroraT, t.rounds, t.pillar]).toEqual([wind, WEAPONS[Weapon.aurora]!.ammo, 0]);
		run(game, 1);
		expect([t.auroraT, t.pillar]).toEqual([0, 0]);
		run(game, wind + 1, special);
		expect(t.pillar).toBeGreaterThan(0);
	});

	it('once fired, pours until the last round is spent with the trigger let go, widening at AURORA_THICK_2, _4 and _8 rounds left', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.aurora);
		run(game, wind + 1, special);
		const widths: number[] = [];
		let frames = 1;
		while (t.special === Weapon.aurora && frames < 1000) {
			expect(t.pillar).toBeGreaterThan(0);
			const w = auroraWidth(t);
			if (widths.at(-1) !== w) widths.push(w);
			expect(w).toBe(
				t.rounds <= TUNE.AURORA_THICK_8
					? 8
					: t.rounds <= TUNE.AURORA_THICK_4
						? 4
						: t.rounds <= TUNE.AURORA_THICK_2
							? 2
							: 1
			);
			run(game, 1);
			frames++;
		}
		expect(widths).toEqual([1, 2, 4, 8]);
		expect(frames).toBe(Math.ceil(WEAPONS[Weapon.aurora]!.ammo / TUNE.AURORA_DRAIN));
		expect(t.auroraT).toBe(0);
	});

	it('burns through one block every AURORA_BORE_FRAMES, then burns the tank behind them', () => {
		const game = startGame(['1TBR...2', '........', '3......4'], [human(0), human(1)]);
		const [t, e] = game.fullState.tanks;
		load(t!, Weapon.aurora);
		place(e!, 6.5, 0.5);
		const tiles = () => game.fullState.tile.slice(1, 4);
		run(game, wind + bore - 1, special);
		expect(tiles()).toEqual([Tile.tree, Tile.brick, Tile.rock]);
		run(game, 1, special);
		expect(tiles()).toEqual([Tile.floor, Tile.brick, Tile.rock]);
		run(game, 2 * bore, special);
		expect(tiles()).toEqual([Tile.floor, Tile.floor, Tile.floor]);
		expect(health(e!)).toBe(FULL);
		run(game, 10, special);
		expect(health(e!)).toBeLessThan(FULL);
	});

	it('burns through steel and an edge wall the same way', () => {
		const walls = new Array(8 * 3).fill(0);
		walls[4] = Wall.west;
		const game = startGame(['1.#.T..2', '........', '3......4'], [human(0), human(1)], {}, [], walls);
		load(game.fullState.tanks[0]!, Weapon.aurora);
		run(game, wind + bore, special);
		expect(game.fullState.tile[2]).toBe(Tile.floor);
		expect(game.fullState.walls[4]! & Wall.west).toBe(Wall.west);
		run(game, bore, special);
		expect(game.fullState.walls[4]! & Wall.west).toBe(0);
		expect(game.fullState.tile[4]).toBe(Tile.tree);
		run(game, bore, special);
		expect(game.fullState.tile[4]).toBe(Tile.floor);
	});

	it('turns the turret AURORA_TURN headings a frame at most while it pours', () => {
		const game = startGame(open, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		load(t, Weapon.aurora);
		run(game, wind + 1, special);
		expect(t.dir).toBe(RIGHT);
		const frames = 10;
		run(game, frames, { aim: DOWN, special: true });
		expect(t.dir).toBeGreaterThan(RIGHT);
		expect(t.dir).toBeLessThanOrEqual(Math.ceil(frames * TUNE.AURORA_TURN));
		const turned = t.dir;
		run(game, 1, { aim: DOWN });
		expect(t.dir - turned).toBeLessThanOrEqual(Math.ceil(TUNE.AURORA_TURN));
	});
});

describe('upgraded cannon', () => {
	function upgraded(rows: string[]) {
		const game = startGame(rows, [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.charger = 2;
		t.mp = t.maxMp = 1000;
		return { game, t };
	}

	it('stacks cannon upgrades up to three before refunding duplicates', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.charger = 2;
		game.fullState.item[1] = Item.cannonUp;
		game.fullState.item[2] = Item.cannonUp;
		place(t, 0.5, 0.5);
		run(game, 20, { mx: 4 });
		expect([t.charger, t.money]).toEqual([3, 0]);
		run(game, 30, { mx: 4 });
		expect([t.charger, t.money]).toEqual([3, TUNE.DUPLICATE_REFUND]);
	});

	it('doubles only the final growth interval and previews the fired radius', () => {
		expect([1, 2, 3].map(cannonChargeLimit)).toEqual([28, 76, 172]);
		const { game, t } = upgraded(open);
		t.charger = 3;
		run(game, 124);
		expect(giantRadius(t.charge)).toBeCloseTo(1.49);
		run(game, 1, fire);
		expect(game.fullState.bullets[0]!.radius).toBeCloseTo(1.49);
	});

	it('limits each charge level and grows to five cells without raising piercing damage', () => {
		const shot = (level: number, frames: number) => {
			const { game, t } = upgraded(open);
			t.charger = level;
			run(game, frames);
			run(game, 1, fire);
			return game.fullState.bullets[0]!;
		};
		expect(shot(1, 180).kind).toBe(BulletKind.charged);
		const base = shot(2, 180);
		const growing = shot(3, 100);
		const full = shot(3, 180);
		expect(growing.radius).toBeGreaterThan(base.radius!);
		expect(growing.radius).toBeLessThan(full.radius!);
		expect(full).toMatchObject({ radius: 2.5, damage: base.damage, pierce: base.pierce });
	});

	it('hits terrain two lanes away only after the third charge', () => {
		for (const level of [2, 3]) {
			const { game, t } = upgraded(['1......2', '........', '3...T..4']);
			t.charger = level;
			run(game, 150);
			run(game, 1, fire);
			run(game, 22);
			expect(game.fullState.tile[20]).toBe(level === 3 ? Tile.floor : Tile.tree);
		}
	});

	it('holds ordinary fire without charging and starts charging only on release', () => {
		const { game, t } = upgraded(['1.........', '..........', '.........4']);
		const cooldown = WEAPONS[Weapon.cannon]!.cooldown;
		let shots = 0;
		for (let f = 0; f <= cooldown * 4; f++) {
			run(game, 1, fire);
			shots += game.fullState.events.filter((event) => event.k === 'shot').length;
			expect(t.charge).toBe(0);
		}
		expect(shots).toBe(5);
		run(game, 1);
		expect(t.charge).toBe(1);
		expect(game.fullState.events.some((e) => e.k === 'shot' || e.k === 'charged')).toBe(false);
	});

	it.each(CHARGED_SHOTS.map((shot, i) => [shot.frames, i] as const))(
		'builds a charge of %i frames while idle, then fires stage %i on press',
		(frames, stage) => {
			const { game, t } = upgraded(['1......2', '........', '3......4']);
			run(game, frames);
			expect(t.charge).toBe(frames);
			expect(game.fullState.bullets).toEqual([]);
			run(game, 1, fire);
			expect(game.fullState.bullets.map((b) => b.kind)).toEqual([
				stage === 0 ? BulletKind.charged : BulletKind.giant,
			]);
			expect(t.charge).toBe(0);
		}
	);

	it('the giant shell breaks through three things, then is spent', () => {
		const { game } = upgraded(['1.RTBTT.', '........', '3......4']);
		run(game, CHARGED_SHOTS[1]!.frames);
		run(game, 1, fire);
		run(game, 60);
		const tile = game.fullState.tile;
		expect([tile[2], tile[3], tile[4]]).toEqual([Tile.floor, Tile.floor, Tile.floor]);
		expect(tile[5]).toBe(Tile.tree);
	});
});

describe('laser sword', () => {
	it('the axe, the hammer and the drill axe become one sword', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= (1 << Weapon.axe) | (1 << Weapon.hammer);
		game.fullState.item[1] = weaponItem(Weapon.drillAxe);
		place(t, 0.5, 0.5);
		run(game, 25, { mx: 4 });
		expect(t.weapon).toBe(Weapon.cannon);
		expect(t.weapons).toBe((1 << Weapon.cannon) | (1 << Weapon.laserSword));
	});

	it('clears rock in one swing, and is swung by itself at a block', () => {
		const game = startGame(['1R..', '....', '3..4'], [human(0), human(1)]);
		game.fullState.tanks[0]!.weapons |= 1 << Weapon.laserSword;
		run(game, 1, fire);
		expect(game.fullState.tile[1]).toBe(Tile.floor);
		expect(game.fullState.tanks[0]!.weapon).toBe(Weapon.cannon);
	});

	it('cuts a tank faster than any tool', () => {
		const perSecond = (w: number): number => {
			const def = WEAPONS[w]!;
			return def.kind === 'drill' ? def.damage * 60 : (def.damage * 60) / (def.cooldown + def.windup);
		};
		const tools = [Weapon.axe, Weapon.hammer, Weapon.drillAxe].map(perSecond);
		expect(perSecond(Weapon.laserSword)).toBeGreaterThan(Math.max(...tools));
	});

	it('a tool found after the sword is coins', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const t = game.fullState.tanks[0]!;
		t.weapons |= 1 << Weapon.laserSword;
		game.fullState.item[1] = weaponItem(Weapon.axe);
		place(t, 0.5, 0.5);
		run(game, 25, { mx: 4 });
		expect(t.weapons & (1 << Weapon.axe)).toBe(0);
		expect(t.money).toBeGreaterThan(0);
	});
});

describe('drill axe', () => {
	it('keeps hurting a tank in front for as long as the trigger is held', () => {
		const game = startGame(['1......2', '........', '3......4'], [human(0), human(1)]);
		const [t, e] = game.fullState.tanks;
		arm(t!, Weapon.drillAxe);
		place(e!, 1.3, 0.5);
		run(game, 1, fire);
		const once = FULL - health(e!);
		expect(once).toBeGreaterThan(0);
		run(game, 59, fire);
		expect(FULL - health(e!)).toBeGreaterThan(once * 30);
	});
});
