// Pixi renderer for a match. It reads `TanksState` and writes nothing back; the art is emoji and
// flat shapes, drawn in tile units scaled by PX and contain-fitted into the host element.
//
// `autoStart: false`: the game loop is the only loop, and `draw()` presents the frame it just
// simulated. Particles and popups are presentation only, so `Math.random()` is fine here.
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { BASE_SP, BEAM_RANGE, BOMB_FUSE_FRAMES, BRICK_HP, CART_FARE, MELEE_REACH, ROCK_HP, TREE_HP } from './constants';
import { ITEMS, Item, WEAPONS, Weapon, Wheel } from './items';
import { SEAT_COLORS } from './palette';
import { DIRS, DIR_X, DIR_Y } from './tables';
import { cartPos } from './TanksGame';
import { BulletKind, Tile, type Ev, type TanksConst, type TanksState } from './types';
import { isGround } from './world';

const PX = 64;
/** Which way each conveyor character pushes. */
const BELT_ARROWS: Record<string, readonly [number, number]> = { '^': [0, -1], '>': [1, 0], v: [0, 1], '<': [-1, 0] };
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const TILE_EMOJI: Record<number, string> = {
	[Tile.tree]: '🌳',
	[Tile.brick]: '🧱',
	[Tile.rock]: '🪨',
	[Tile.shop]: '🏪',
};
const TILE_MAX_HP: Record<number, number> = { [Tile.tree]: TREE_HP, [Tile.brick]: BRICK_HP, [Tile.rock]: ROCK_HP };
const DEBRIS: Record<number, number> = { [Tile.tree]: 0x3f9b4b, [Tile.brick]: 0xc0603a, [Tile.rock]: 0x9aa0a8 };

const textures = new Map<string, Texture>();

function emojiTexture(emoji: string): Texture {
	let tex = textures.get(emoji);
	if (!tex) {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 96;
		const g = canvas.getContext('2d')!;
		g.font = `72px ${EMOJI_FONT}`;
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.fillText(emoji, 48, 52);
		tex = Texture.from(canvas);
		textures.set(emoji, tex);
	}
	return tex;
}

function emojiSprite(emoji: string, size: number): Sprite {
	const sprite = new Sprite(emojiTexture(emoji));
	sprite.anchor.set(0.5);
	sprite.setSize(size * PX);
	return sprite;
}

type TankView = {
	root: Container;
	float: Sprite;
	hull: Graphics;
	turret: Graphics;
	weapon: Sprite;
	carried: Sprite;
	flame: Sprite;
	bars: Graphics;
	shownWeapon: number;
	shownTurbo: boolean;
};

type Particle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	max: number;
	color: number;
	size: number;
};
type Popup = { sprite: Sprite; life: number };

export class TanksRenderer {
	private app = new Application();
	private world = new Container();
	private tileLayer = new Container();
	private itemLayer = new Container();
	private cartLayer = new Container();
	private tankLayer = new Container();
	private toolLayer = new Container();
	private popupLayer = new Container();
	private gBeams = new Graphics();
	private gShots = new Graphics();
	private gParticles = new Graphics();

	private tileSprites: Sprite[] = [];
	private itemSprites: Sprite[] = [];
	private shownTile: number[] = [];
	private shownItem: number[] = [];
	private tanks: TankView[] = [];
	private rocks: Sprite[] = [];
	private bombs: Sprite[] = [];
	private carts: Sprite[] = [];
	private tools: Sprite[] = [];
	private particles: Particle[] = [];
	private popups: Popup[] = [];
	readonly ready: Promise<void>;

	constructor(
		private host: HTMLElement,
		private cnst: TanksConst
	) {
		this.ready = this.app
			.init({ backgroundAlpha: 0, antialias: true, resizeTo: host, autoDensity: true, autoStart: false })
			.then(() => {
				host.appendChild(this.app.canvas);
				this.build();
				this.resize();
			});
	}

	private build(): void {
		const { w, h, map, config } = this.cnst;
		const ground = new Graphics();
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				this.drawGroundCell(ground, map.rows[y]![x]!, x * PX, y * PX, (x + y) & 1);
			}
		}
		this.drawRails(ground);
		ground.rect(0, 0, w * PX, h * PX).stroke({ color: 0x1c2430, width: 6 });

		for (let cell = 0; cell < w * h; cell++) {
			const x = ((cell % w) + 0.5) * PX;
			const y = (Math.floor(cell / w) + 0.5) * PX;
			const tile = new Sprite();
			tile.anchor.set(0.5);
			tile.position.set(x, y);
			tile.visible = false;
			this.tileSprites.push(tile);
			this.tileLayer.addChild(tile);
			const item = new Sprite();
			item.anchor.set(0.5);
			item.position.set(x, y);
			item.visible = false;
			this.itemSprites.push(item);
			this.itemLayer.addChild(item);
			this.shownTile.push(-1);
			this.shownItem.push(-1);

			const ch = map.rows[Math.floor(cell / w)]![cell % w];
			if (ch !== 'O' && ch !== 'X') continue;
			const mark = emojiSprite(ch === 'O' ? '🌀' : '🚉', ch === 'O' ? 0.8 : 0.56);
			mark.position.set(x, ch === 'O' ? y : y - 0.08 * PX);
			this.itemLayer.addChild(mark);
			if (ch === 'X') this.itemLayer.addChild(this.priceTag(CART_FARE, cell));
		}

		this.cnst.stalls.forEach((cell, k) => {
			const item = map.stalls[k];
			if (item) this.itemLayer.addChild(this.priceTag(ITEMS[item]!.price, cell));
		});

		for (let k = 0; k < this.cnst.lines.length; k++) {
			const cart = emojiSprite('🚃', 1.2);
			this.carts.push(cart);
			this.cartLayer.addChild(cart);
		}

		config.players.forEach((p) => {
			const color = SEAT_COLORS[p.color % SEAT_COLORS.length]!;
			const view: TankView = {
				root: new Container(),
				float: emojiSprite('🛟', 1.05),
				hull: new Graphics(),
				turret: new Graphics(),
				weapon: emojiSprite(WEAPONS[Weapon.cannon]!.emoji, 0.34),
				carried: emojiSprite('🪨', 0.5),
				flame: emojiSprite('🔥', 0.6),
				bars: new Graphics(),
				shownWeapon: -1,
				shownTurbo: false,
			};
			this.drawHull(view.hull, color, false);
			view.turret
				.roundRect(0, -5, 0.52 * PX, 10, 3)
				.fill({ color: 0x1c2430 })
				.circle(0, 0, 0.2 * PX)
				.fill({ color })
				.stroke({ color: 0x1c2430, width: 3 });
			view.carried.position.set(0, -0.55 * PX);
			view.flame.position.set(0, -0.22 * PX);
			view.root.addChild(view.float, view.hull, view.turret, view.weapon, view.flame, view.carried, view.bars);
			this.tanks.push(view);
			this.tankLayer.addChild(view.root);
		});

		this.world.addChild(
			ground,
			this.itemLayer,
			this.tileLayer,
			this.cartLayer,
			this.gBeams,
			this.tankLayer,
			this.toolLayer,
			this.gShots,
			this.gParticles,
			this.popupLayer
		);
		this.app.stage.addChild(this.world);
	}

	/** The part of a cell that never changes during a match. */
	private drawGroundCell(g: Graphics, ch: string, x: number, y: number, odd: number): void {
		const belt = BELT_ARROWS[ch];
		const base =
			ch === '~'
				? [0x3a8ce0, 0x2f7fd0]
				: ch === 'I'
					? [0xd6f3ff, 0xc4ecff]
					: ch === 'L'
						? [0xe8590c, 0xd9480f]
						: belt
							? [0x545a66, 0x4a4f5a]
							: [0x58994f, 0x4e8f4a];
		g.rect(x, y, PX, PX).fill({ color: base[odd]! });
		const cx = x + PX / 2;
		const cy = y + PX / 2;
		if (ch === '~') {
			g.moveTo(x + 10, y + 24)
				.quadraticCurveTo(x + 22, y + 12, x + 34, y + 24)
				.quadraticCurveTo(x + 44, y + 34, x + 54, y + 24)
				.stroke({ color: 0xbfe3ff, width: 3, alpha: 0.7 });
		} else if (ch === 'I') {
			g.moveTo(x + 12, y + 44)
				.lineTo(x + 30, y + 26)
				.stroke({ color: 0xffffff, width: 3, alpha: 0.9 });
			g.moveTo(x + 36, y + 52)
				.lineTo(x + 52, y + 36)
				.stroke({ color: 0xffffff, width: 3, alpha: 0.9 });
		} else if (ch === 'L') {
			g.circle(x + 20, y + 22, 7).fill({ color: 0xffd43b, alpha: 0.85 });
			g.circle(x + 44, y + 42, 5).fill({ color: 0xffd43b, alpha: 0.85 });
		} else if (belt) {
			const [dx, dy] = belt;
			for (const o of [-12, 28]) {
				const tx = cx + dx * o;
				const ty = cy + dy * o;
				g.moveTo(tx - dx * 12 - dy * 14, ty - dy * 12 + dx * 14)
					.lineTo(tx, ty)
					.lineTo(tx - dx * 12 + dy * 14, ty - dy * 12 - dx * 14)
					.stroke({ color: 0xffd43b, width: 5 });
			}
		} else if (ch === '#') {
			g.roundRect(x + 3, y + 3, PX - 6, PX - 6, 8)
				.fill({ color: 0x59606c })
				.stroke({ color: 0x2c313a, width: 4 });
		} else if (ch === '$') {
			g.roundRect(x + 4, y + 4, PX - 8, PX - 8, 10)
				.fill({ color: 0xe8d9a8 })
				.stroke({ color: 0x9b7a3c, width: 3 });
		} else if (ch === 'X') {
			g.roundRect(x + 4, y + 4, PX - 8, PX - 8, 10)
				.fill({ color: 0xcdb892 })
				.stroke({ color: 0x6b5637, width: 3 });
		} else if (ch === 'O') g.circle(cx, cy, 26).fill({ color: 0x7048e8, alpha: 0.45 });
	}

	/** Sleepers and two rails along every line, drawn over the ground. */
	private drawRails(g: Graphics): void {
		for (const line of this.cnst.lines) {
			for (let k = 0; k + 1 < line.length; k++) {
				const [ax, ay] = cartPos(this.cnst, line, k);
				const [bx, by] = cartPos(this.cnst, line, k + 1);
				const px = (by - ay) * 14;
				const py = (ax - bx) * 14;
				for (let f = 0; f < 1; f += 0.25) {
					const x = (ax + (bx - ax) * f) * PX;
					const y = (ay + (by - ay) * f) * PX;
					g.moveTo(x - px * 1.5, y - py * 1.5)
						.lineTo(x + px * 1.5, y + py * 1.5)
						.stroke({ color: 0x7a5a36, width: 6 });
				}
				for (const side of [-1, 1]) {
					g.moveTo(ax * PX + px * side, ay * PX + py * side)
						.lineTo(bx * PX + px * side, by * PX + py * side)
						.stroke({ color: 0x2c313a, width: 4 });
				}
			}
		}
	}

	private priceTag(price: number, cell: number): Text {
		const tag = new Text({
			text: String(price),
			style: { fontFamily: 'system-ui,sans-serif', fontSize: 17, fontWeight: '800', fill: 0x4a3310 },
		});
		tag.anchor.set(0.5, 1);
		tag.position.set(((cell % this.cnst.w) + 0.5) * PX, (Math.floor(cell / this.cnst.w) + 1) * PX - 5);
		return tag;
	}

	/** Hull pointing along +x: two treads and a body. Turbo wheels get orange treads. */
	private drawHull(g: Graphics, color: number, turbo: boolean): void {
		const half = 0.34 * PX;
		const tread = turbo ? 0xff9c2b : 0x2a2f38;
		g.clear();
		g.roundRect(-half, -half, half * 2, 9, 3).fill({ color: tread });
		g.roundRect(-half, half - 9, half * 2, 9, 3).fill({ color: tread });
		g.roundRect(-half + 3, -half + 6, half * 2 - 6, half * 2 - 12, 5)
			.fill({ color })
			.stroke({ color: 0x1c2430, width: 3 });
	}

	resize(): void {
		if (!this.app.renderer) return;
		const { w, h } = this.cnst;
		const cw = this.host.clientWidth;
		const ch = this.host.clientHeight;
		// Half a tile of margin: the bars over a tank in the top row are drawn above the map.
		const scale = Math.min(cw / ((w + 0.5) * PX), ch / ((h + 0.5) * PX));
		this.world.scale.set(scale);
		this.world.position.set((cw - w * PX * scale) / 2, (ch - h * PX * scale) / 2);
		this.app.render();
	}

	/** Turn one simulated frame's events into particles and popups. */
	consume(events: readonly Ev[]): void {
		for (const e of events) {
			if (e.k === 'break') this.burst(e.x, e.y, DEBRIS[e.n] ?? 0xffffff, 10, 0.07);
			else if (e.k === 'chip') this.burst(e.x, e.y, DEBRIS[e.n] ?? 0xffffff, 1, 0.05);
			else if (e.k === 'clink') this.burst(e.x, e.y, 0xd0d6de, 2, 0.04);
			else if (e.k === 'hit') this.burst(e.x, e.y, 0xffffff, 3, 0.05);
			else if (e.k === 'land') this.burst(e.x, e.y, DEBRIS[Tile.rock]!, e.n ? 4 : 12, 0.06);
			else if (e.k === 'boom') {
				this.burst(e.x, e.y, 0xff8a2b, 26, 0.11);
				this.burst(e.x, e.y, 0xffe066, 14, 0.07);
				this.popup('💥', e.x, e.y, 1.3);
			} else if (e.k === 'pickup' || e.k === 'buy') this.popup(ITEMS[e.n]!.emoji, e.x, e.y - 0.4, 0.5);
			else if (e.k === 'deny') this.popup('🚫', e.x, e.y - 0.4, 0.5);
			else if (e.k === 'blast') {
				this.burst(e.x, e.y, 0xff8a2b, 40, 0.16);
				this.burst(e.x, e.y, 0xffe066, 20, 0.1);
				this.popup('💥', e.x, e.y, 2.6);
			} else if (e.k === 'warp') this.burst(e.x, e.y, 0x9775fa, 14, 0.07);
			else if (e.k === 'burn') this.burst(e.x, e.y, 0xff922b, 3, 0.04);
		}
	}

	private burst(x: number, y: number, color: number, count: number, speed: number): void {
		for (let i = 0; i < count; i++) {
			const a = Math.random() * Math.PI * 2;
			const v = speed * (0.4 + Math.random());
			const max = 14 + Math.random() * 16;
			this.particles.push({
				x,
				y,
				vx: Math.cos(a) * v,
				vy: Math.sin(a) * v,
				life: max,
				max,
				color,
				size: 3 + Math.random() * 4,
			});
		}
	}

	private popup(emoji: string, x: number, y: number, size: number): void {
		const sprite = emojiSprite(emoji, size);
		sprite.position.set(x * PX, y * PX);
		this.popupLayer.addChild(sprite);
		this.popups.push({ sprite, life: 40 });
	}

	draw(state: TanksState): void {
		if (!this.app.renderer) return;
		this.drawCells(state);
		this.drawTanks(state);
		this.drawShots(state);
		this.drawEffects();
		this.app.render();
	}

	private drawCells(state: TanksState): void {
		const pulse = 0.48 + 0.04 * Math.sin(state.tick / 9);
		for (let cell = 0; cell < state.tile.length; cell++) {
			const tile = state.tile[cell]!;
			const sprite = this.tileSprites[cell]!;
			if (tile !== this.shownTile[cell]) {
				this.shownTile[cell] = tile;
				const emoji = TILE_EMOJI[tile];
				sprite.visible = !!emoji;
				if (emoji) {
					sprite.texture = emojiTexture(emoji);
					sprite.setSize(0.98 * PX);
				}
			}
			const maxHp = TILE_MAX_HP[tile];
			if (maxHp) sprite.alpha = 0.5 + (0.5 * state.hp[cell]!) / maxHp;

			const lying = isGround(tile) || tile === Tile.stall ? state.item[cell]! : Item.none;
			const item = this.itemSprites[cell]!;
			if (lying !== this.shownItem[cell]) {
				this.shownItem[cell] = lying;
				item.visible = lying !== Item.none;
				if (item.visible) item.texture = emojiTexture(ITEMS[lying]!.emoji);
			}
			if (!item.visible) continue;
			if (tile === Tile.stall) {
				item.setSize(0.56 * PX);
				item.y = (Math.floor(cell / this.cnst.w) + 0.42) * PX;
				item.alpha = state.cd[cell]! > 0 ? 0.25 : 1;
			} else item.setSize(pulse * PX);
		}
	}

	private drawTanks(state: TanksState): void {
		this.gBeams.clear();
		let tool = 0;
		state.tanks.forEach((t, i) => {
			const view = this.tanks[i]!;
			view.root.visible = t.alive;
			if (!t.alive) return;
			view.root.position.set(t.x * PX, t.y * PX);
			view.root.alpha = t.hurt > 0 && t.hurt % 4 < 2 ? 0.45 : 1;
			view.hull.rotation = (t.body / DIRS) * Math.PI * 2;
			view.turret.rotation = (t.dir / DIRS) * Math.PI * 2;
			view.float.visible = t.wheel === Wheel.float;
			view.carried.visible = t.carrying;
			view.flame.visible = t.burn > 0;

			const turbo = t.wheel === Wheel.turbo;
			if (turbo !== view.shownTurbo) {
				view.shownTurbo = turbo;
				this.drawHull(view.hull, SEAT_COLORS[this.cnst.config.players[i]!.color % SEAT_COLORS.length]!, turbo);
			}
			if (t.weapon !== view.shownWeapon) {
				view.shownWeapon = t.weapon;
				view.weapon.texture = emojiTexture(WEAPONS[t.weapon]!.emoji);
			}

			const bw = 0.8 * PX;
			view.bars.clear();
			view.bars.rect(-bw / 2, -0.62 * PX, bw, 6).fill({ color: 0x000000, alpha: 0.55 });
			view.bars.rect(-bw / 2, -0.62 * PX, (bw * t.hp) / t.maxHp, 6).fill({ color: 0x5fe07a });
			view.bars.rect(-bw / 2, -0.62 * PX + 7, bw, 4).fill({ color: 0x000000, alpha: 0.55 });
			view.bars.rect(-bw / 2, -0.62 * PX + 7, (bw * t.mp) / t.maxMp, 4).fill({ color: 0x59c7ff });
			view.bars
				.rect(-bw / 2, -0.62 * PX + 12, (bw * Math.min(t.sp, BASE_SP)) / BASE_SP, 3)
				.fill({ color: 0xffa94d });

			const ux = DIR_X[t.dir]!;
			const uy = DIR_Y[t.dir]!;
			if (t.beamLen > 0) {
				const len = Math.min(t.beamLen, BEAM_RANGE) * PX;
				const x0 = (t.x + ux * 0.5) * PX;
				const y0 = (t.y + uy * 0.5) * PX;
				const x1 = t.x * PX + ux * len;
				const y1 = t.y * PX + uy * len;
				this.gBeams.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0xfff2a8, width: 16, alpha: 0.35 });
				this.gBeams.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0xffffff, width: 5 });
			}
			if (t.swing > 0 || t.drilling) {
				const sprite = this.toolSprite(tool++);
				sprite.texture = emojiTexture(WEAPONS[t.weapon]!.emoji);
				sprite.position.set((t.x + ux * MELEE_REACH) * PX, (t.y + uy * MELEE_REACH) * PX);
				sprite.rotation = t.drilling ? Math.sin(state.tick * 1.3) * 0.3 : (t.swing - 5) * 0.16;
			}
		});
		for (let k = tool; k < this.tools.length; k++) this.tools[k]!.visible = false;

		state.carts.forEach((cart, k) => {
			const [x, y] = cartPos(this.cnst, this.cnst.lines[k]!, cart.at);
			this.carts[k]!.position.set(x * PX, y * PX);
		});
	}

	private toolSprite(k: number): Sprite {
		let sprite = this.tools[k];
		if (!sprite) {
			sprite = emojiSprite('🪓', 0.7);
			this.tools.push(sprite);
			this.toolLayer.addChild(sprite);
		}
		sprite.visible = true;
		return sprite;
	}

	private drawShots(state: TanksState): void {
		this.gShots.clear();
		let rock = 0;
		let bomb = 0;
		for (const b of state.bullets) {
			if (b.kind === BulletKind.bomb) {
				let sprite = this.bombs[bomb];
				if (!sprite) {
					sprite = emojiSprite('💣', 0.6);
					this.bombs.push(sprite);
					this.toolLayer.addChild(sprite);
				}
				sprite.visible = true;
				sprite.position.set(b.x * PX, b.y * PX);
				// The fuse: the bomb swells faster as it runs out.
				const urgency = 1 - b.life / BOMB_FUSE_FRAMES;
				sprite.setSize((0.6 + 0.12 * Math.sin(b.life * (0.2 + urgency * 0.6))) * PX);
				bomb++;
				continue;
			}
			if (b.kind === BulletKind.rock) {
				let sprite = this.rocks[rock];
				if (!sprite) {
					sprite = emojiSprite('🪨', 0.7);
					this.rocks.push(sprite);
					this.toolLayer.addChild(sprite);
				}
				sprite.visible = true;
				sprite.position.set(b.x * PX, b.y * PX);
				sprite.rotation = b.life * 0.3;
				rock++;
				continue;
			}
			const color = SEAT_COLORS[this.cnst.config.players[b.owner]!.color % SEAT_COLORS.length]!;
			this.gShots.circle(b.x * PX, b.y * PX, 7).fill({ color: 0x10141c });
			this.gShots.circle(b.x * PX, b.y * PX, 5).fill({ color });
		}
		for (let k = rock; k < this.rocks.length; k++) this.rocks[k]!.visible = false;
		for (let k = bomb; k < this.bombs.length; k++) this.bombs[k]!.visible = false;
	}

	private drawEffects(): void {
		this.gParticles.clear();
		this.particles = this.particles.filter((p) => p.life > 0);
		for (const p of this.particles) {
			p.x += p.vx;
			p.y += p.vy;
			p.vx *= 0.93;
			p.vy *= 0.93;
			p.life--;
			this.gParticles
				.rect(p.x * PX - p.size / 2, p.y * PX - p.size / 2, p.size, p.size)
				.fill({ color: p.color, alpha: p.life / p.max });
		}
		this.popups = this.popups.filter((p) => {
			p.life--;
			p.sprite.y -= 0.8;
			p.sprite.alpha = Math.min(1, p.life / 15);
			if (p.life > 0) return true;
			p.sprite.destroy();
			return false;
		});
	}

	destroy(): void {
		void this.ready.then(() => this.app.destroy(true, { children: true }));
	}
}
