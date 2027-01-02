import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { BossMove, lasersFired, windupOf } from './boss';
import { CAMERA_EASE, cameraTarget } from './camera';
import { TUNE } from './constants';
import { iconImage } from './iconTextures';
import { ITEMS, Item, WEAPONS, Weapon } from './items';
import { SEAT_COLORS, seatCss } from './palette';
import { inOpening, MARK, sweepArc, sweepFrom, sweepHalf, waveAt, waveRadius } from './robot';
import { HAND_SIDES, handIndex, handPosition, shoulder } from './robotHands';
import { nextRing, ringOf } from './shrink';
import { DIR_X, DIR_Y } from './tables';
import { cartPos } from './TanksGame';
import { Effects } from './toon/effects';
import { nightStage, Searchlights } from './toon/lighting';
import { angle, Models } from './toon/models';
import { BulletKind, Tile, type BossState, type Ev, type TanksConst, type TanksState, type TankState } from './types';
import { aimMark, auroraWidth, mortarMark } from './weapons';
import { isGround } from './world';

const tilt = Math.PI / 7;
const squash = Math.cos(tilt);
const lift = Math.sin(tilt);

export class TanksRenderer {
	readonly ready = Promise.resolve();
	focus: number[] = [];
	centered = false;
	zoom = 1;
	private scene = new Scene();
	private camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
	private renderer = new WebGLRenderer({ antialias: true, alpha: true });
	private overlay = document.createElement('canvas');
	private hud = this.overlay.getContext('2d')!;
	private models = new Models(this.scene);
	private effects = new Effects(this.scene);
	private sun = new DirectionalLight();
	private lights: Searchlights;
	private night: boolean;
	private cam = { x: 0, y: 0, scale: 0 };
	private shake = 0;
	private offsetX = 0;
	private offsetY = 0;
	private width = 1;
	private height = 1;
	constructor(
		private host: HTMLElement,
		private c: TanksConst,
		private tags: readonly string[]
	) {
		this.night = nightStage(c.config.stage);
		this.lights = new Searchlights(c, this.models.toon);
		this.sun.color.setHex(this.night ? 0x98bcff : 0xfff3dc);
		this.sun.intensity = this.night ? 1.1 : 2.4;
		this.sun.castShadow = true;
		this.sun.shadow.mapSize.set(1024, 1024);
		this.sun.shadow.normalBias = 0.018;
		this.sun.shadow.bias = -0.0004;
		this.sun.shadow.camera.far = 180;
		this.scene.add(
			this.sun,
			this.sun.target,
			new HemisphereLight(this.night ? 0x789fff : 0xfffaff, 0x6d7090, this.night ? 0.65 : 1.45)
		);
		this.renderer.shadowMap.enabled = true;
		for (const canvas of [this.renderer.domElement, this.overlay]) {
			canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
			host.appendChild(canvas);
		}
		this.resize();
	}
	resize() {
		this.width = Math.max(1, this.host.clientWidth);
		this.height = Math.max(1, this.host.clientHeight);
		const ratio = Math.min(devicePixelRatio, 2);
		this.renderer.setPixelRatio(ratio);
		this.renderer.setSize(this.width, this.height, false);
		this.overlay.width = this.width * ratio;
		this.overlay.height = this.height * ratio;
		this.hud.setTransform(ratio, 0, 0, ratio, 0, 0);
	}
	private move(s: TanksState) {
		const target = cameraTarget(s, this.c, this.width, this.height / squash, this, this.cam);
		const cam = this.cam,
			e = cam.scale ? CAMERA_EASE : 1;
		cam.x += (target.x - cam.x) * e;
		cam.y += (target.y - cam.y) * e;
		cam.scale += (target.scale - cam.scale) * e;
		const shake = (this.shake ** 2 * 12) / cam.scale;
		this.shake = Math.max(0, this.shake - 0.04);
		const x = cam.x + shake * (Math.random() * 2 - 1),
			y = cam.y + shake * (Math.random() * 2 - 1);
		this.offsetX = this.width / 2 - x * cam.scale;
		this.offsetY = this.height / 2 - y * cam.scale * squash;
		const a = this.camera;
		a.right = this.width / 2 / cam.scale;
		a.left = -a.right;
		a.top = this.height / 2 / cam.scale;
		a.bottom = -a.top;
		a.position.set(x, 100 * squash, y + 100 * lift);
		a.lookAt(x, 0, y);
		a.updateProjectionMatrix();
		this.sun.target.position.set(x, 0, y);
		this.sun.position.set(x - 32, 60, y - 23);
		const shadow = this.sun.shadow.camera,
			r = Math.ceil(Math.hypot(a.right, a.top / squash)) + 2;
		shadow.left = shadow.bottom = -r;
		shadow.right = shadow.top = r;
		shadow.updateProjectionMatrix();
	}
	private px(x: number) {
		return this.offsetX + x * this.cam.scale;
	}
	private py(y: number, z = 0) {
		return this.offsetY + (y * squash - z * lift) * this.cam.scale;
	}
	toWorld(clientX: number, clientY: number): [number, number] {
		const rect = this.host.getBoundingClientRect();
		return [
			(((clientX - rect.left) * this.width) / rect.width - this.offsetX) / this.cam.scale,
			(((clientY - rect.top) * this.height) / rect.height - this.offsetY) / this.cam.scale / squash,
		];
	}
	kick(n: number) {
		this.shake = Math.min(1, this.shake + n);
	}
	feel(events: readonly Ev[]) {
		for (const e of events) {
			if (e.k === 'boom' || e.k === 'blast') this.kick(0.36);
			if (this.focus.includes(e.n)) this.kick(e.k === 'hit' ? 0.55 : e.k === 'shot' ? 0.14 : 0);
		}
	}
	consume(events: readonly Ev[], state: TanksState) {
		this.effects.consume(events, state);
	}
	private label(x: number, y: number, text: string, color: string) {
		const g = this.hud;
		g.strokeText(text, this.px(x), this.py(y));
		g.fillStyle = color;
		g.fillText(text, this.px(x), this.py(y));
	}
	private icon(name: string, x: number, y: number, z: number, size: number) {
		const d = size * this.cam.scale;
		this.hud.drawImage(iconImage(name), this.px(x) - d / 2, this.py(y, z) - d / 2, d, d);
	}
	private circle(x: number, y: number, r: number, color: string, z = 0) {
		const g = this.hud;
		g.beginPath();
		g.ellipse(this.px(x), this.py(y, z), r * this.cam.scale, r * this.cam.scale * squash, 0, 0, Math.PI * 2);
		g.save();
		g.lineWidth = 2;
		g.strokeStyle = color;
		g.stroke();
		g.restore();
	}
	private ray(x: number, y: number, dir: number, len: number, width: number, color: number, z = 0.47) {
		const a = angle(dir);
		this.models.part(
			'box',
			color,
			x + (Math.cos(a) * len) / 2,
			y + (Math.sin(a) * len) / 2,
			z,
			len,
			width,
			0.08,
			a,
			true
		);
	}
	private fire(x: number, y: number, tick: number) {
		for (let i = -1; i <= 1; i++) {
			const h = 0.65 + 0.29 * Math.sin(tick * 0.4 + x + i * 2);
			this.models.part('pine', i ? 0xff6420 : 0xffd339, x + i * 0.16, y, 0.25 + h / 2, 0.32, 0.35, h, i, true);
		}
	}
	private terrain(s: TanksState) {
		const m = this.models,
			c = this.c;
		const ring = s.shrinking ? nextRing(c, s.tick) : -1;
		const left = Math.max(0, Math.floor(-this.offsetX / this.cam.scale) - 1);
		const right = Math.min(c.w, Math.ceil((this.width - this.offsetX) / this.cam.scale) + 2);
		const top = Math.max(0, Math.floor(-this.offsetY / this.cam.scale / squash) - 2);
		const bottom = Math.min(c.h, Math.ceil((this.height - this.offsetY) / this.cam.scale / squash) + 2);
		for (let row = top; row < bottom; row++)
			for (let col = left; col < right; col++) {
				const i = row * c.w + col,
					x = col + 0.5,
					y = row + 0.5,
					t = s.tile[i]!;
				m.cell(c, s, i, x, y, ring >= 0 && ringOf(c, i) === ring);
				if (t === Tile.turret) {
					const width = this.cam.scale * 0.8;
					const left = this.px(x) - width / 2;
					const top = this.py(y - 0.62);
					this.hud.fillStyle = '#101727';
					this.hud.fillRect(left - 1, top - 1, width + 2, 6);
					this.hud.fillStyle = '#ff795f';
					this.hud.fillRect(left, top, (width * s.hp[i]!) / TUNE.TURRET_HP, 4);
				}
				if (s.flames[i]! > 0) this.fire(x, y, s.tick);
				if (t === Tile.station && !c.config.score) this.label(x, y - 0.4, '$' + TUNE.CART_FARE, '#ffeb87');
				const id = s.item[i]!;
				if (!id || (!isGround(t) && t !== Tile.stall)) continue;
				const item = ITEMS[id]!;
				if (t === Tile.stall) {
					this.hud.globalAlpha = s.cd[i]! > 0 ? 0.35 : 1;
					this.icon(item.icon, x, y, 0.62, 0.51);
					this.label(x, y + 0.24, '$' + item.price, '#fff2ac');
					this.hud.globalAlpha = 1;
				} else if (id === Item.coin) {
					const z = 0.17 + 0.055 * Math.sin(s.tick * 0.065 + i);
					m.part('drum', 0xbd6a12, x, y, z, 0.41, 0.41, 0.1);
					m.part('drum', 0xffcb22, x, y, z + 0.055, 0.36, 0.36, 0.04, 0, true);
					m.part('box', 0xfff6b4, x, y, z + 0.08, 0.065, 0.2, 0.02, 0.3, true);
				} else if (!s.tanks.some((tank) => tank.alive && Math.hypot(tank.x - x, tank.y - y) < 0.43)) {
					this.icon(item.icon, x, y, 0.24 + 0.06 * Math.sin(s.tick * 0.09), 0.49);
				}
			}
		s.carts.forEach((cart, k) => {
			const [x, y] = cartPos(c, c.lines[k]!, cart.at);
			m.part('box', 0x233248, x, y, 0.22, 0.95, 0.95, 0.22);
			m.part('box', 0xff9c21, x, y, 0.36, 0.87, 0.87, 0.1);
		});
		for (const b of s.turretBeams)
			this.ray(
				(b.cell % c.w) + 0.5,
				Math.floor(b.cell / c.w) + 0.5,
				s.aim[b.cell]!,
				b.len,
				b.warning ? 0.045 : b.weapon === Weapon.beam ? 0.16 : 0.84,
				b.warning ? 0xff514b : b.weapon === Weapon.flame ? 0xff952b : 0x69faff
			);
	}
	private tank(s: TanksState, t: TankState, i: number) {
		const p = this.c.config.players[i]!,
			m = this.models;
		const k = p.robot ? 3.9 : p.boss ? 3 : 1;
		const { x, y } = t;
		const z =
			(t.riding ? 0.42 : 0) +
			Math.sin((Math.PI * t.air) / (p.boss ? TUNE.BOSS_JUMP_FRAMES : TUNE.HOP_FRAMES)) * (p.boss ? 2.5 : 1.5);
		const color = t.hurt > 0 && s.tick % 4 < 2 ? 0xffffff : SEAT_COLORS[p.color % SEAT_COLORS.length]!;
		if (p.robot) {
			m.part('box', 0x202c47, x, y, 0.66, 3.2, 3.2, 1.3, angle(t.body));
			m.part('box', color, x, y, 1.39, 2.6, 2.7, 0.38, angle(t.body));
			for (const side of HAND_SIDES) {
				const [sx, sy] = shoulder(t, side);
				m.part('drum', 0x5f7185, sx, sy, 0.83, 1.3, 1.3, 1.5);
				m.part(
					'box',
					0xff6237,
					x + DIR_X[t.body]! * 0.65 - side * DIR_Y[t.body]! * 0.45,
					y + DIR_Y[t.body]! * 0.65 + side * DIR_X[t.body]! * 0.45,
					1.62,
					0.48,
					0.25,
					0.12,
					angle(t.body),
					true
				);
			}
		} else m.tank(x, y, z, angle(t.body), angle(t.dir), color, k);
		if (t.shield > 0) m.part('ring', 0x69ffff, x, y, 0.23, k * 1.23, k * 1.23, 1, 0, true);
		if (t.burn > 0) this.fire(x, y, s.tick);
		if (t.boost > 0) this.circle(x, y, 0.56, '#ff634b');
		if (t.auroraT > 0 && !t.pillar) {
			const size = 0.16 + 0.46 * Math.min(1, t.auroraT / TUNE.AURORA_WINDUP);
			m.part(
				'stone',
				0x9aeaff,
				x + DIR_X[t.dir]! * 0.68,
				y + DIR_Y[t.dir]! * 0.68,
				0.54,
				size,
				size,
				size,
				s.tick * 0.2,
				true
			);
		}
		if (t.charge > 0 && t.charger) {
			const d = 0.14 + Math.min(0.36, t.charge * 0.002);
			m.part(
				'stone',
				0xff90da,
				x + 0.7 * DIR_X[t.dir]!,
				y + 0.7 * DIR_Y[t.dir]!,
				z + 0.5,
				d,
				d,
				d,
				s.tick * 0.1,
				true
			);
		}
		for (const ray of t.rays)
			this.ray(
				x,
				y,
				ray.dir,
				ray.len,
				ray.kind === 'beam' ? 0.12 : ray.kind === 'flame' ? 0.51 : auroraWidth(t),
				ray.kind === 'flame' ? 0xff851f : 0x8dffff
			);
		if (t.swing > 0)
			this.icon(WEAPONS[t.swingWith]!.icon, x + DIR_X[t.dir]! * 0.81, y + DIR_Y[t.dir]! * 0.81, 0.54, 0.72);
		if (this.focus.includes(i)) {
			const target = aimMark(s, this.c, i),
				lob = mortarMark(s, this.c, i);
			this.circle(
				target.x,
				target.y,
				0.2,
				target.on === 'tank' ? '#ff4747' : target.on === 'block' ? '#ffde52' : '#fff',
				0.46
			);
			if (lob) this.circle(lob.x, lob.y, 0.4, '#ff9d57');
		}
		const g = this.hud,
			w = this.cam.scale * k * 0.91,
			left = this.px(x) - w / 2;
		const bar = y - 0.63 * k - (z * lift) / squash;
		const top = this.py(bar);
		g.fillStyle = '#101727';
		g.fillRect(left - 1, top - 1, w + 2, 8);
		g.fillStyle = '#7afb91';
		g.fillRect(left, top, (w * t.hp) / t.maxHp, 4);
		if (t.maxArmor) {
			g.fillStyle = '#71caff';
			g.fillRect(left, top + 4, (w * t.armor) / t.maxArmor, 2);
		}
		this.label(
			x,
			bar - 0.17,
			(this.tags[i] ?? '') + (t.ai.alert > 0 ? ' !' : ''),
			t.ai.alert > 0 ? '#ff7460' : seatCss(p.color)
		);
		if (s.crown?.wearer === i) this.icon('i-crown', x, bar - 0.54, 0, 0.46);
	}
	private boss(s: TanksState, b: BossState) {
		const t = s.tanks[b.tank]!;
		if (!t.alive) return;
		const { x, y } = t,
			m = this.models,
			far = this.c.w + this.c.h;
		const warn = 0xff514b;
		if (t.pillar > 0) {
			const half = this.c.config.players[b.tank]!.robot ? sweepHalf(b) : TUNE.BOSS_PILLAR_HALF;
			this.ray(x, y, t.dir, t.pillar, half * 2, 0x907aff, 0.57);
			this.ray(x, y, t.dir, t.pillar, half, 0xb4ffff, 0.64);
			this.ray(x, y, t.dir, t.pillar, half * 0.43, 0xffffff, 0.7);
		}
		if (this.c.config.players[b.tank]!.robot) {
			m.part('drum', b.core ? 0xfff098 : 0x243350, x, y, 1.64, 0.84, 0.84, 0.25, 0, b.core);
			for (const side of HAND_SIDES) {
				if (!b.handHp[handIndex(side)]) continue;
				const [hx, hy] = handPosition(t, b, side);
				m.part('box', 0x313d59, hx, hy, 0.93, 1.32, 1.32, 1.55, angle(t.body));
				m.part('box', 0xff6247, hx, hy, 1.73, 0.97, 1, 0.16, angle(t.body));
			}
		} else m.part('drum', 0xffcc43, x - DIR_X[t.body]!, y - DIR_Y[t.body]!, 1.2, 0.56, 0.56, 0.19, 0, true);
		for (const ray of b.handRays)
			this.ray(ray.x, ray.y, ray.dir, ray.len, ray.preview ? 0.05 : 0.27, ray.preview ? warn : 0x84ffff);
		if (b.move === BossMove.lasers)
			for (const dir of b.aims.slice(lasersFired(b))) this.ray(x, y, dir, far, 0.06, warn);
		if (b.move === BossMove.jump && t.air) this.circle(t.lx, t.ly, TUNE.BOSS_SLAM_RADIUS, '#ff5347');
		if (b.move === BossMove.charge || (b.move === BossMove.pillar && !t.pillar))
			this.ray(x, y, b.move === BossMove.charge ? t.body : t.dir, far, 0.12, warn);
		if (b.move === BossMove.broadside)
			for (const side of HAND_SIDES) this.ray(x, y, t.body + side * 64, 7, 0.08, warn);
		if (b.move === BossMove.punch)
			b.aims.forEach((dir, j) => {
				const [sx, sy] = shoulder(t, j ? -b.spin : b.spin);
				this.ray(sx, sy, dir, TUNE.ROBOT_FIST_RANGE, 0.09, warn);
			});
		if (b.move === BossMove.sweep && b.aims.length && b.t <= windupOf(b.move))
			for (let j = 0; j <= 8; j++) this.ray(x, y, sweepFrom(b) + (b.spin * sweepArc(b) * j) / 8, 14, 0.045, warn);
		if (b.move === BossMove.whirl) this.circle(x, y, TUNE.ROBOT_WHIRL_REACH, '#ff6359');
		if (b.move === BossMove.rain)
			for (let j = 0; j < b.marks.length; j += MARK) {
				if (b.t - b.marks[j + 2]! <= TUNE.ROBOT_RAIN_DELAY)
					this.circle(b.marks[j]!, b.marks[j + 1]!, TUNE.ROBOT_RAIN_RADIUS, '#ff6359');
			}
		if (b.move === BossMove.stomp)
			for (let j = 0; j < b.hits.length; j++) {
				const r = waveRadius(b, j),
					preview = b.t < waveAt(j);
				if (r < 0 && !preview) continue;
				const radius = preview ? TUNE.ROBOT_WAVE_REACH : r;
				for (let d = 0; d < 256; d += 2)
					if (!inOpening(b, j, d))
						m.part(
							'box',
							preview ? warn : 0xffda80,
							x + radius * DIR_X[d]!,
							y + radius * DIR_Y[d]!,
							0.24,
							0.12,
							radius * 0.051,
							0.19,
							angle(d),
							true
						);
				if (preview) break;
			}
	}
	draw(s: TanksState) {
		this.move(s);
		const g = this.hud,
			m = this.models;
		g.clearRect(0, 0, this.width, this.height);
		g.font = '900 ' + Math.max(11, Math.min(18, this.cam.scale * 0.235)) + 'px system-ui';
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.lineWidth = 3;
		g.strokeStyle = '#101727';
		g.lineJoin = 'round';
		m.begin();
		this.lights.draw(s, this.night);
		this.terrain(s);
		s.tanks.forEach((t, i) => {
			if (t.alive) this.tank(s, t, i);
		});
		for (const b of s.bosses) this.boss(s, b);
		for (const b of s.bullets) {
			const { x, y, kind } = b;
			if (kind === BulletKind.bomb || kind === BulletKind.c4) {
				m.part(kind === BulletKind.bomb ? 'stone' : 'box', 0x232639, x, y, 0.23, 0.5, 0.5, 0.47);
				m.part('drum', s.tick % 12 > 5 ? 0xff3420 : 0xffed76, x, y, 0.48, 0.19, 0.19, 0.11, 0, true);
				continue;
			}
			if (b.weapon === Weapon.rocket || b.weapon === Weapon.rockets || b.weapon === Weapon.missile) {
				const a = Math.atan2(b.vy, b.vx);
				m.part('box', 0x313b53, x, y, 0.44, 0.56, 0.18, 0.18, a);
				m.part(
					'stone',
					0xff4936,
					x + 0.22 * Math.cos(a),
					y + 0.22 * Math.sin(a),
					0.46,
					0.23,
					0.2,
					0.2,
					a,
					true
				);
				m.part('pine', 0xffca30, x - 0.3 * Math.cos(a), y - 0.3 * Math.sin(a), 0.47, 0.22, 0.22, 0.31, a, true);
				continue;
			}
			const flight =
				kind === BulletKind.lob ? TUNE.BOSS_BOMB_FLIGHT : kind === BulletKind.mortar ? TUNE.MORTAR_FLIGHT : 0;
			const z = 0.45 + (flight ? Math.sin((Math.PI * b.life) / flight) * 2.5 : 0);
			const d = kind === BulletKind.giant ? 2 * b.radius! : kind === BulletKind.charged || flight ? 0.42 : 0.2;
			m.part('stone', b.owner < 0 ? 0xff624b : 0xffe175, x, y, z, d, d, d, s.tick * 0.2, true);
			m.part('stone', 0xffffff, x, y, z + 0.08, d * 0.64, d * 0.64, d * 0.64, 0, true);
		}
		for (const n of s.nukes) this.circle(n.x, n.y, n.radius, '#ff8733');
		this.effects.draw(m, s, (...args) => this.label(...args));
		m.end();
		this.renderer.render(this.scene, this.camera);
	}
	destroy() {
		this.models.dispose();
		this.lights.texture.dispose();
		this.sun.shadow.dispose();
		this.renderer.dispose();
		this.renderer.forceContextLoss();
		this.renderer.domElement.remove();
		this.overlay.remove();
	}
}
