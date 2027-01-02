import { InstancedMesh, PointLight, Scene } from 'three';
import { expect, it } from 'vitest';
import { Effects } from '../src/game/toon/effects';
import { laneBoundary, nightStage } from '../src/game/toon/lighting';
import { Models } from '../src/game/toon/models';
import { Tile, Wall } from '../src/game/types';
import { human, startGame } from './helpers';

function field() {
	return startGame(['........2', '.1.....3.', '........4'], [human(0), human(1)]);
}

it('draws every tile and removes collapsed geometry on the next frame', () => {
	const game = field(),
		s = game.fullState,
		scene = new Scene(),
		m = new Models(scene);
	for (const tile of Object.values(Tile)) {
		s.tile[0] = tile;
		m.begin();
		m.cell(game.fullConst, s, 0, 0.5, 0.5, false);
		m.end();
		const count = scene.children.reduce((sum, obj) => sum + (obj as InstancedMesh).count, 0);
		if (tile === Tile.gone) expect(count).toBe(0);
		else if (tile === Tile.floor) expect(count).toBe(1);
		else expect(count).toBeGreaterThan(1);
	}
	m.dispose();
});

it('clips patrol lights to solid blocks and edge walls, restoring full reach after destruction', () => {
	const game = field(),
		s = game.fullState;
	s.tanks[0]!.body = 0;
	const reach = () => Math.max(...laneBoundary(s, game.fullConst, 0, 5).map(([d]) => d));
	expect(reach()).toBe(5);
	s.tile[13] = Tile.steel;
	expect(reach()).toBeLessThan(2.8);
	s.tile[13] = Tile.floor;
	s.walls[13] = Wall.west;
	expect(reach()).toBeLessThan(2.8);
	s.walls[13] = 0;
	expect(reach()).toBe(5);
	expect(nightStage(3)).toBe(true);
	expect(nightStage()).toBe(false);
});

it('flashes, throws debris and clears a blast without changing simulation state', () => {
	const s = field().fullState,
		scene = new Scene(),
		m = new Models(scene),
		effects = new Effects(scene);
	const before = structuredClone(s);
	effects.consume([{ k: 'blast', x: 1, y: 1, n: 14, x2: 0, y2: 0 }], s);
	const frame = (age: number) => {
		m.begin();
		effects.draw(m, { ...s, tick: s.tick + age }, () => {});
		m.end();
		return scene.children.filter((obj) => obj instanceof InstancedMesh && obj.count > 0);
	};
	const flash = scene.children.find((obj) => obj instanceof PointLight)!;
	expect(frame(0).length).toBeGreaterThan(0);
	expect(flash.intensity).toBeGreaterThan(0);
	expect(frame(26).length).toBeGreaterThan(0);
	expect(flash.intensity).toBe(0);
	expect(frame(45)).toHaveLength(0);
	expect(s).toEqual(before);
	m.dispose();
});
