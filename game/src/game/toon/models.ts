import {
	BoxGeometry,
	Color,
	CylinderGeometry,
	DataTexture,
	DodecahedronGeometry,
	InstancedMesh,
	MeshBasicMaterial,
	MeshToonMaterial,
	NearestFilter,
	Object3D,
	RedFormat,
	TorusGeometry,
	type Scene,
} from 'three';
import { Tile, Wall, type TanksConst, type TanksState } from '../types';
import { blockHp } from '../world';
import { zapState } from '../TanksGame';
import { DIRS } from '../tables';

export const angle = (dir: number) => (dir * Math.PI * 2) / DIRS;
const shapes = () => ({
	box: new BoxGeometry(),
	drum: new CylinderGeometry(0.5, 0.5, 1, 12),
	pine: new CylinderGeometry(0.06, 0.5, 1, 7),
	stone: new DodecahedronGeometry(0.5),
	ring: new TorusGeometry(0.47, 0.03, 6, 36).rotateX(Math.PI / 2),
});
type Shape = keyof ReturnType<typeof shapes>;
const ink = 0x192537,
	metal = 0x8698ac;

// World X/Z are the simulation's x/y. Heights are in cells. Batches grow
// only when needed and are reused across frames, including after a rollback.
export class Models {
	private geometry = shapes();
	private ramp = new DataTexture(new Uint8Array([60, 116, 176, 255]), 4, 1, RedFormat);
	readonly toon = new MeshToonMaterial({ gradientMap: this.ramp });
	private luminous = new MeshBasicMaterial();
	private batches = new Map<string, InstancedMesh>();
	private transform = new Object3D();
	private color = new Color();
	constructor(private scene: Scene) {
		this.ramp.minFilter = this.ramp.magFilter = NearestFilter;
		this.ramp.needsUpdate = true;
	}
	begin() {
		for (const mesh of this.batches.values()) mesh.count = 0;
	}
	end() {
		for (const mesh of this.batches.values()) {
			mesh.instanceMatrix.needsUpdate = true;
			if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		}
	}
	dispose() {
		for (const mesh of this.batches.values()) mesh.dispose();
		for (const geo of Object.values(this.geometry)) geo.dispose();
		this.ramp.dispose();
		this.toon.dispose();
		this.luminous.dispose();
	}
	part(
		shape: Shape,
		color: number,
		x: number,
		y: number,
		z: number,
		w: number,
		d: number,
		h: number,
		a = 0,
		lit = false
	) {
		const key = lit ? 'lit' + shape : shape;
		let batch = this.batches.get(key);
		if (!batch || batch.count === batch.instanceMatrix.count) {
			const next = new InstancedMesh(
				this.geometry[shape],
				lit ? this.luminous : this.toon,
				batch ? batch.count * 2 : 128
			);
			next.count = batch?.count ?? 0;
			next.castShadow = next.receiveShadow = !lit;
			next.frustumCulled = false;
			if (batch) {
				next.instanceMatrix.array.set(batch.instanceMatrix.array);
				next.setColorAt(0, this.color);
				next.instanceColor!.array.set(batch.instanceColor!.array);
				this.scene.remove(batch);
				batch.dispose();
			}
			this.scene.add(next);
			this.batches.set(key, next);
			batch = next;
		}
		const m = this.transform;
		m.position.set(x, z, y);
		m.rotation.y = -a;
		m.scale.set(w, h, d);
		m.updateMatrix();
		batch.setMatrixAt(batch.count, m.matrix);
		batch.setColorAt(batch.count++, this.color.setHex(color));
	}
	barrel(x: number, y: number, z: number, a: number, size: number) {
		const dx = Math.cos(a) * size,
			dy = Math.sin(a) * size;
		this.part('box', ink, x + 0.35 * dx, y + 0.35 * dy, z, 0.63 * size, 0.145 * size, 0.14 * size, a);
		this.part(
			'box',
			metal,
			x + 0.39 * dx,
			y + 0.39 * dy,
			z + 0.04 * size,
			0.35 * size,
			0.09 * size,
			0.08 * size,
			a
		);
		this.part('box', ink, x + 0.64 * dx, y + 0.64 * dy, z, 0.16 * size, 0.2 * size, 0.19 * size, a);
	}
	tank(x: number, y: number, z: number, body: number, dir: number, color: number, k: number) {
		const dx = Math.cos(body) * k,
			dy = Math.sin(body) * k;
		for (const sign of [-1, 1]) {
			const tx = x - sign * dy * 0.31,
				ty = y + sign * dx * 0.31;
			this.part('box', ink, tx, ty, z + 0.16 * k, 0.87 * k, 0.21 * k, 0.31 * k, body);
			for (let i = -2; i <= 2; i++)
				this.part(
					'box',
					0x49576a,
					tx + dx * i * 0.16,
					ty + dy * i * 0.16,
					z + 0.32 * k,
					0.09 * k,
					0.17 * k,
					0.035 * k,
					body
				);
			this.part(
				'box',
				0xffefac,
				x + 0.39 * dx - sign * 0.2 * dy,
				y + 0.39 * dy + sign * 0.2 * dx,
				z + 0.31 * k,
				0.075 * k,
				0.105 * k,
				0.09 * k,
				body,
				true
			);
		}
		this.part('box', color, x, y, z + 0.24 * k, 0.76 * k, 0.55 * k, 0.26 * k, body);
		this.part('drum', ink, x, y, z + 0.39 * k, 0.54 * k, 0.54 * k, 0.09 * k);
		this.part('drum', color, x, y, z + 0.49 * k, 0.49 * k, 0.49 * k, 0.2 * k);
		this.part('drum', ink, x - 0.07 * dx, y - 0.07 * dy, z + 0.6 * k, 0.2 * k, 0.2 * k, 0.04 * k);
		this.barrel(x, y, z + 0.48 * k, dir, k);
	}
	cell(c: TanksConst, s: TanksState, i: number, x: number, y: number, warn: boolean) {
		const t = s.tile[i]!;
		if (t === Tile.gone) return;
		const tick = s.tick;
		const check = (x + y) % 2 === 0;
		let floor = check ? 0x99b99b : 0x91b194;
		if (t === Tile.water) floor = 0x2899c9;
		if (t === Tile.mud) floor = 0x966445;
		if (t === Tile.ice) floor = 0x99e2f5;
		if (t === Tile.lava) floor = 0xe84018;
		if (t === Tile.zap) floor = 0x46536b;
		if (warn && tick % 30 < 16) floor = 0xef5941;
		this.part('box', floor, x, y, -0.135, 0.997, 0.997, 0.27);
		const hp = blockHp(t);
		const wear = hp ? Math.max(0.45, s.hp[i]! / hp) : 1;
		switch (t) {
			case Tile.tree:
				this.part('drum', 0x704332, x, y, 0.23, 0.28, 0.28, 0.46);
				this.part('pine', 0x116448, x, y, 0.5, 0.99, 0.99, 0.7 * wear, i);
				this.part('pine', 0x229557, x, y, 0.78, 0.82, 0.82, 0.7 * wear, i + 0.4);
				if (wear > 0.6) this.part('pine', 0x62c552, x, y, 1.04, 0.59, 0.59, 0.63, i);
				break;
			case Tile.brick:
				this.part('box', 0x653739, x, y, 0.27 * wear, 0.94, 0.94, 0.54 * wear);
				for (const side of [-1, 1]) {
					this.part('box', 0xc5593b, x + side * 0.24, y, 0.21 * wear, 0.45, 0.96, 0.35 * wear);
					for (const row of [-1, 1])
						this.part(
							'box',
							row === side ? 0xf68b51 : 0xe16b45,
							x + side * 0.24,
							y + row * 0.24,
							0.55 * wear,
							0.45,
							0.45,
							0.29 * wear
						);
				}
				break;
			case Tile.rock:
				this.part('stone', 0x667380, x, y, 0.32, 0.99, 1.04, 0.91 * wear, i);
				this.part('stone', 0xa3afbd, x - 0.11, y - 0.06, 0.52 * wear, 0.81, 0.82, 0.7 * wear, i + 0.4);
				this.part('stone', 0x8795a0, x + 0.28, y + 0.24, 0.19, 0.45, 0.5, 0.5);
				break;
			case Tile.steel:
				this.part('box', ink, x, y, 0.38, 0.99, 0.99, 0.76);
				this.part('box', 0x536379, x, y, 0.77, 0.87, 0.87, 0.08);
				for (const a of [-0.32, 0.32])
					for (const b of [-0.32, 0.32]) this.part('drum', metal, x + a, y + b, 0.83, 0.085, 0.085, 0.06);
				break;
			case Tile.stall:
				this.part('box', 0x804330, x, y, 0.22, 0.94, 0.9, 0.44);
				this.part('box', 0xffc363, x, y, 0.46, 0.99, 0.95, 0.08);
				for (let j = -2; j <= 2; j++)
					this.part('box', j % 2 ? 0xfff3c9 : 0xe33e38, x + j * 0.19, y - 0.32, 0.73, 0.19, 0.33, 0.19);
				break;
			case Tile.turret: {
				const fixed = c.map.fixedTurrets?.[i];
				this.part('box', ink, x, y, 0.15, 0.88, 0.88, 0.3);
				this.part('box', metal, x, y, 0.32, 0.76, 0.76, 0.12);
				this.barrel(x, y, 0.51, angle(s.aim[i]!), 1);
				this.part(fixed ? 'box' : 'drum', fixed ? 0xff902b : 0xe23333, x, y, 0.55, 0.55, 0.55, 0.34);
				break;
			}
			case Tile.rail:
			case Tile.station: {
				const vertical = c.lines.some((line) => {
					const j = line.indexOf(i);
					return j >= 0 && (Math.abs(line[j - 1]! - i) === c.w || Math.abs(line[j + 1]! - i) === c.w);
				});
				const a = vertical ? Math.PI / 2 : 0;
				for (const offset of [-0.24, 0.24]) {
					this.part(
						'box',
						0x754f41,
						x + (vertical ? 0 : offset),
						y + (vertical ? offset : 0),
						0.034,
						0.18,
						0.91,
						0.068,
						a
					);
					this.part(
						'box',
						ink,
						x + (vertical ? offset : 0),
						y + (vertical ? 0 : offset),
						0.09,
						1,
						0.085,
						0.075,
						a
					);
				}
				if (t === Tile.station) this.part('ring', 0xffce38, x, y, 0.15, 0.88, 0.88, 0.8, 0, true);
				break;
			}
			case Tile.teleport:
				this.part('drum', 0x502591, x, y, 0.045, 0.95, 0.95, 0.09);
				this.part('ring', 0xea95ff, x, y, 0.11, 0.85, 0.85, 1, 0, true);
				this.part('ring', 0x8afcff, x, y, 0.16 + 0.08 * Math.sin(tick * 0.1), 0.5, 0.5, 0.7, 0, true);
				break;
			case Tile.zap: {
				const power = zapState(c, i, tick);
				for (let j = -1; j <= 1; j++)
					this.part(
						'box',
						power === 2 ? 0x75efff : power ? 0xffdf47 : metal,
						x + 0.28 * j,
						y,
						0.05,
						0.12,
						0.7,
						0.1,
						0.23,
						power > 0
					);
				break;
			}
			case Tile.mud:
			case Tile.ice:
			case Tile.water:
			case Tile.lava:
				for (const side of [-1, 1]) {
					const hot = t === Tile.lava;
					this.part(
						t === Tile.mud ? 'drum' : 'box',
						hot ? 0xffbb28 : t === Tile.mud ? 0x734326 : 0xd6ffff,
						x + side * 0.13,
						y + side * 0.21,
						0.018,
						0.36 + 0.11 * Math.sin(i + tick * 0.09),
						t === Tile.mud ? 0.16 : 0.045,
						0.036,
						t === Tile.ice ? -0.75 : 0.14,
						hot
					);
				}
				break;
			case Tile.beltUp:
			case Tile.beltRight:
			case Tile.beltDown:
			case Tile.beltLeft: {
				const a = ((t - Tile.beltRight) * Math.PI) / 2;
				this.part('box', ink, x, y, 0.047, 1, 0.88, 0.094, a);
				for (const side of [-1, 1]) {
					const slide = (tick % 30) / 60 - 0.25;
					this.part(
						'box',
						0xffc94a,
						x + Math.cos(a) * slide - side * 0.15 * Math.sin(a),
						y + Math.sin(a) * slide + side * 0.15 * Math.cos(a),
						0.11,
						0.44,
						0.1,
						0.04,
						a - side * 0.77
					);
				}
				break;
			}
		}
		if (s.walls[i]! & Wall.north) this.part('box', 0x111726, x, y - 0.5, 0.36, 1.08, 0.13, 0.72);
		if (s.walls[i]! & Wall.west) this.part('box', 0x111726, x - 0.5, y, 0.36, 0.13, 1.08, 0.72);
	}
}
