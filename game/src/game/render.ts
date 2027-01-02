import { t as translate } from '../i18n';
import { HAND_SIDES, handIndex, handPosition } from './robotHands';
// Pixi renderer for a match. It reads `TanksState` and writes nothing back; the art is the icons
// of `assets/icons/` and flat shapes, drawn in tile units scaled by PX.
//
// The camera shows the whole arena when it fits at a readable cell size, and otherwise follows
// the tanks in `focus` (this machine's players), zooming out as far as it takes to keep all of
// them on screen but never past the whole arena. Shake, flash and shockwaves are feedback for
// those same tanks.
//
// `autoStart: false`: the game loop is the only loop, and `draw()` presents the frame it just
// simulated. Particles and popups are presentation only, so `Math.random()` is fine here.
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import {
	BossMove,
	HERO_ARMS,
	MUZZLE,
	PORT_GAP,
	PORT_TILT,
	POD_OUT,
	chargeWindup,
	charging,
	lasersFired,
	windupOf,
} from './boss';
import { TILE_PX, BOSS_HALF, ROBOT_HALF, TUNE } from './constants';
import { SIGHT_LINE_HALF, sightRange } from './ai';
import {
	EYE_APART,
	EYE_OUT,
	FIST_R,
	MARK,
	SHOULDER,
	WAVE_HALF,
	inOpening,
	shoulder,
	sweepFrom,
	sweepArc,
	sweepHalf,
	waveAt,
	waveRadius,
	whirlStretch,
	whirlDuration,
} from './robot';
import { bossResource, iconTexture } from './iconTextures';
import { giantRadius, CHARGED_SHOTS, ITEMS, Item, TIRES, Tire, WEAPONS, Weapon, gearKind, isTool, type GearKind } from './items';
import { SEAT_COLORS } from './palette';
import { DRIFT_ANGLE } from './movement';
import { DIRS, DIR_X, DIR_Y, dirDelta, dirOf, wrapDir } from './tables';
import { collapseTick, nextRing, ringOf } from './shrink';
import { cartPos, turretWeapon, zapState } from './TanksGame';
import {
	BulletKind,
	Phase,
	Tile,
	Wall,
	type BossState,
	type Ev,
	type TankState,
	type TanksConst,
	type TanksState,
} from './types';
import { aimMark, auroraWidth, mortarMark, type AimMark } from './weapons';
import { blockHp, isGround } from './world';

const PX = TILE_PX;
/** Which way each conveyor character pushes. */
const BELT_ARROWS: Record<string, readonly [number, number]> = { '^': [0, -1], '>': [1, 0], v: [0, 1], '<': [-1, 0] };
/** How many looks a block has, from whole to nearly broken. */
const WEAR_STAGES = 4;
/** The frame round an item that is lasting gear, by kind. */
const GEAR_FRAME: Record<GearKind, number> = {
	weapon: 0xff4d4d,
	special: 0x40e070,
	bomb: 0xffa94d,
	tire: 0x4dabf7,
	upgrade: 0xffd43b,
	'': 0,
};
const DEBRIS: Record<number, number> = {
	[Tile.tree]: 0x3f9b4b,
	[Tile.brick]: 0xc0603a,
	[Tile.rock]: 0x9aa0a8,
	[Tile.turret]: 0x5c6470,
};
const GROUND_COLORS: Record<string, readonly [number, number]> = {
	'~': [0x3a8ce0, 0x2f7fd0],
	I: [0xd6f3ff, 0xc4ecff],
	L: [0xe8590c, 0xd9480f],
	'%': [0x6d4c2f, 0x664629],
	'=': [0x3d434d, 0x373d46],
};

const textures = new Map<string, Texture>();

/** Leaves of a tree, biggest first: a worn tree keeps the first few. */
const LEAVES: readonly (readonly [number, number, number])[] = [
	[48, 40, 24],
	[30, 50, 19],
	[66, 50, 19],
	[40, 26, 17],
	[60, 28, 16],
	[24, 34, 13],
	[74, 36, 12],
	[48, 60, 15],
];
const LEAVES_LEFT = [8, 5, 3, 1];
/** Bricks of a wall as [column, row] of a 3 × 4 bond, in the order they fall out. */
const BRICK_FALL: readonly (readonly [number, number])[] = [
	[2, 0],
	[0, 2],
	[1, 1],
	[0, 0],
	[2, 3],
	[1, 3],
	[2, 1],
	[0, 3],
	[1, 0],
];
const BRICKS_GONE = [0, 3, 6, 9];
/** Cracks across a rock, in the order they open. */
const CRACKS: readonly (readonly number[])[] = [
	[30, 20, 42, 38, 36, 52, 46, 70],
	[66, 24, 58, 40, 68, 54],
	[20, 50, 34, 56, 30, 72],
	[46, 30, 58, 40],
	[58, 60, 70, 72],
	[40, 14, 50, 26],
];
const CRACKS_OPEN = [0, 1, 3, 6];

function drawTree(g: CanvasRenderingContext2D, stage: number): void {
	g.strokeStyle = '#5b3a1e';
	g.lineCap = 'round';
	g.lineWidth = 10;
	g.beginPath();
	g.moveTo(48, 90);
	g.lineTo(48, 50);
	g.stroke();
	g.lineWidth = 5;
	for (const [x, y] of [
		[30, 36],
		[66, 34],
		[48, 24],
	] as const) {
		g.beginPath();
		g.moveTo(48, 58);
		g.lineTo(x, y);
		g.stroke();
	}
	for (const [x, y, r] of LEAVES.slice(0, LEAVES_LEFT[stage])) {
		g.beginPath();
		g.arc(x, y, r, 0, Math.PI * 2);
		g.fillStyle = '#2f8a3e';
		g.fill();
		g.lineWidth = 3;
		g.strokeStyle = '#1b5e2a';
		g.stroke();
		g.beginPath();
		g.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, Math.PI * 2);
		g.fillStyle = '#57b865';
		g.fill();
	}
}

function drawBrick(g: CanvasRenderingContext2D, stage: number): void {
	const gone = new Set(BRICK_FALL.slice(0, BRICKS_GONE[stage]).map(([col, row]) => `${col},${row}`));
	g.lineWidth = 3;
	g.strokeStyle = '#5a2414';
	for (let row = 0; row < 4; row++) {
		const shift = row % 2 ? -15 : 0;
		for (let col = 0; col < (row % 2 ? 4 : 3); col++) {
			if (gone.has(`${Math.min(col, 2)},${row}`)) continue;
			const x0 = Math.max(4, 4 + shift + col * 30);
			const x1 = Math.min(92, 4 + shift + col * 30 + 28);
			g.fillStyle = (col + row) % 2 ? '#c0603a' : '#b24f2e';
			g.beginPath();
			g.roundRect(x0, 5 + row * 22, x1 - x0, 20, 3);
			g.fill();
			g.stroke();
		}
	}
}

function drawRock(g: CanvasRenderingContext2D, stage: number): void {
	g.beginPath();
	g.moveTo(20, 30);
	g.lineTo(44, 10);
	g.lineTo(72, 16);
	g.lineTo(88, 44);
	g.lineTo(78, 78);
	g.lineTo(44, 88);
	g.lineTo(14, 70);
	g.closePath();
	g.fillStyle = '#9aa0a8';
	g.fill();
	g.lineWidth = 4;
	g.strokeStyle = '#4a4f57';
	g.lineJoin = 'round';
	g.stroke();
	g.beginPath();
	g.moveTo(28, 32);
	g.lineTo(44, 18);
	g.lineTo(62, 22);
	g.lineTo(40, 40);
	g.closePath();
	g.fillStyle = '#c3c8cf';
	g.fill();
	g.strokeStyle = '#23262b';
	g.lineWidth = 3.5;
	g.lineCap = 'round';
	for (const crack of CRACKS.slice(0, CRACKS_OPEN[stage])) {
		g.beginPath();
		g.moveTo(crack[0]!, crack[1]!);
		for (let k = 2; k < crack.length; k += 2) g.lineTo(crack[k]!, crack[k + 1]!);
		g.stroke();
	}
}

const BLOCK_ART: Record<number, (g: CanvasRenderingContext2D, stage: number) => void> = {
	[Tile.tree]: drawTree,
	[Tile.brick]: drawBrick,
	[Tile.rock]: drawRock,
};

/** A tree, a brick wall or a rock at one stage of wear: leaves fall, bricks drop out, cracks open. */
function blockTexture(tile: number, stage: number): Texture {
	const key = `block:${tile}:${stage}`;
	let tex = textures.get(key);
	if (!tex) {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 96;
		BLOCK_ART[tile]!(canvas.getContext('2d')!, stage);
		tex = Texture.from(canvas);
		textures.set(key, tex);
	}
	return tex;
}

export function prepareBlocks(): void {
	for (const tile of Object.keys(BLOCK_ART)) {
		for (let stage = 0; stage < WEAR_STAGES; stage++) blockTexture(Number(tile), stage);
	}
}

type CoreData = Record<'tank' | 'robot', { pulse: number; radius: number }>;

function drawCore(g: Graphics, x: number, radius: number, flash: boolean): void {
	const size = radius * 1.12;
	g.texture(bossResource<Texture>('core.svg'), 0xffffff, x - size, -size, 2 * size, 2 * size);
	if (flash) g.circle(x, 0, radius - 1).fill({ color: 0xffffff });
}

/** Which look a block of `tile` shows with `hp` left. */
function wearStage(tile: number, hp: number): number {
	const max = blockHp(tile);
	return Math.max(0, Math.min(WEAR_STAGES - 1, Math.floor((1 - hp / max) * WEAR_STAGES)));
}

/** A sprite of the icon `name` (`assets/icons/`), `size` tiles across. */
function iconSprite(name: string, size: number): Sprite {
	const sprite = new Sprite(iconTexture(name));
	sprite.anchor.set(0.5);
	sprite.setSize(size * PX);
	return sprite;
}

/** The hull's nose: a bright wedge on its front edge, so the way a tank faces reads at a glance. */
const NOSE = 0xffe066;
const OUTLINE = 0x1c2430;

/**
 * How an enemy's grade shows in its hull, so a glance says how hard it is: an ordinary one is
 * small and bare, a seasoned one has a band across it, an elite is broad and plated. Half-sizes
 * along and across the hull, in tiles, and the turret's scale. 0 is a player or a versus CPU.
 * The look only: every tank collides as the same box.
 */
const GRADE_LOOK: readonly { long: number; wide: number; turret: number }[] = [
	{ long: 0.34, wide: 0.34, turret: 1 },
	{ long: 0.28, wide: 0.27, turret: 0.8 },
	{ long: 0.34, wide: 0.34, turret: 1 },
	{ long: 0.39, wide: 0.43, turret: 1.25 },
];
const radians = (dir: number): number => (dir / DIRS) * Math.PI * 2;

type TankView = {
	root: Container;
	shadow: Graphics;
	body: Container;
	hull: Graphics;
	turret: Graphics;
	weapon: Sprite;
	tire: Sprite;
	flame: Sprite;
	/** Over the head of whoever leads a score match. */
	crown: Sprite;
	bars: Graphics;
	shownWeapon: number;
	shownTire: number;
};

type TurretView = { root: Container; barrel: Graphics; bar: Graphics; cell: number };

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
type CoinFlight = { sprite: Sprite; tank: number; fromX: number; fromY: number; age: number; duration: number };
type Popup = { sprite: Sprite | Text; life: number };
type Ring = { x: number; y: number; r: number; life: number; max: number; color: number; width: number; square: boolean };

/** A cell's size on screen at zoom 1, in CSS pixels of the host. **tuning** */
const CELL_PX = 64;
/** Cells kept clear around the tanks the camera follows. **tuning** */
const FOCUS_MARGIN = 3.5;
/** How far the camera moves toward its target each frame. **tuning** */
const CAMERA_EASE = 0.12;
/** How far above the map the camera may look, in cells: the bars and the tag of a tank in the top row. */
const HEADROOM = 0.75;
/** The largest shake, in CSS pixels, at full trauma. **tuning** */
const SHAKE_PX = 22;
const SHAKE_DECAY = 0.035;
type Streak = { x: number; y: number; x2: number; y2: number; life: number };
/** The flame at a barrel's mouth for a few frames after a shot. */
type Flash = { x: number; y: number; dir: number; life: number; max: number; size: number };
/** A damage number floating up from a tank: hits close together add up in one number. */
type DamageNumber = { tank: number; text: Text; value: number; age: number; life: number; weak: boolean };
/** Frames a damage number keeps adding the next hit on the same tank instead of starting another. **tuning** */
const DAMAGE_MERGE = 10;
const DAMAGE_LIFE = 48;
/**
 * Coins in or out of a tank's pocket, floating up beside it: a coin and "+n" for money picked up,
 * a winged banknote and "−n" for money paid (a stall, a fare). Payments close together add up.
 */
type MoneyFloat = { tank: number; box: Container; text: Text; value: number; age: number; life: number; pay: boolean };
const MONEY_LIFE = 60;
/** How far a tank in a hit stop shakes either way, in tiles. **tuning** */
const HIT_SHAKE = 0.07;

/** The living boss nearest tank `t`, other than `t` itself — any living one, with nobody to measure from. */
function nearestBoss(state: TanksState, t: TankState | undefined): TankState | undefined {
	let best: TankState | undefined;
	let near = Infinity;
	for (const b of state.bosses) {
		const o = state.tanks[b.tank]!;
		if (!o.alive || o === t) continue;
		const d = t ? (o.x - t.x) ** 2 + (o.y - t.y) ** 2 : 0;
		if (d < near) {
			near = d;
			best = o;
		}
	}
	return best;
}
/** With the touch controls, the camera keeps the followed tank inside this middle share of the screen. **tuning** */
const CENTRE_BOX = 0.5;

export class TanksRenderer {
	private app = new Application();
	private world = new Container();
	private tileLayer = new Container();
	private fixtureLayer = new Container();
	private itemLayer = new Container();
	private cartLayer = new Container();
	private tankLayer = new Container();
	private toolLayer = new Container();
	private popupLayer = new Container();
	private gZap = new Graphics();
	private gFrames = new Graphics();
	private gWalls = new Graphics();
	/** The sum of the wall bits last drawn: walls only ever go, so a change in it is a change. */
	private wallCount = -1;
	private gGone = new Graphics();
	private gWarn = new Graphics();
	private goneShown = 0;
	private gBeams = new Graphics();
	private gShots = new Graphics();
	/** The robot's fists in flight, over the tanks. */
	private gFists = new Graphics();
	private gParticles = new Graphics();

	private tileSprites: Sprite[] = [];
	private itemSprites: Sprite[] = [];
	private shownTile: number[] = [];
	private shownWear: number[] = [];
	private shownItem: number[] = [];
	private tanks: TankView[] = [];
	private turrets: TurretView[] = [];
	private fixtures: { cell: number; tile: number; view: Container }[] = [];
	private pool = new Map<string, Sprite[]>();
	private used = new Map<string, number>();
	private carts: Sprite[] = [];
	private particles: Particle[] = [];
	private popups: Popup[] = [];
	private coinFlights: CoinFlight[] = [];
	private streaks: Streak[] = [];
	private flashes: Flash[] = [];
	private numbers: DamageNumber[] = [];
	private money: MoneyFloat[] = [];
	private rings: Ring[] = [];
	private discharges: { x: number; y: number; radius: number; color: number; age: number }[] = [];
	private zapCells: number[] = [];
	private flash = new Graphics();
	private flashAlpha = 0;
	/** Frames the boss's core still shows white after a hit on it. */
	private weakFlash = 0;
	private trauma = 0;
	private cam = { x: 0, y: 0, scale: 0 };
	/** Seats the camera follows and whose shots and hits shake the screen. */
	focus: number[] = [];
	/** Multiplies the default cell size. */
	zoom = 1;
	/**
	 * Keep the followed tank in the middle half of the screen, the map's edge as near the screen's
	 * as that allows. For a touch screen: the controls cover the corners, so a tank there is not
	 * left under a thumb, yet near a corner the arena still fills the view.
	 */
	centered = false;
	/** True once the canvas and the icons are loaded and the scene is built: nothing is drawn before. */
	private built = false;
	readonly ready: Promise<void>;

	/** `tags` is the short label drawn over each tank, by seat: which player it is, or that it is a CPU. */
	constructor(
		private host: HTMLElement,
		private cnst: TanksConst,
		private tags: readonly string[]
	) {
		this.ready = this.app
			.init({ backgroundAlpha: 0, antialias: true, resizeTo: host, autoDensity: true, autoStart: false })
			.then(() => {
				if (this.disposed) return;
				prepareBlocks();
				host.appendChild(this.app.canvas);
				this.build();
				this.built = true;
				this.resize();
			});
	}

	private build(): void {
		const { w, h, map, config } = this.cnst;
		const ground = new Graphics();
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) this.drawGroundCell(ground, x, y);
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
			this.shownWear.push(-1);
			this.shownItem.push(-1);

			const ch = map.rows[Math.floor(cell / w)]![cell % w];
			if (ch === '=') this.zapCells.push(cell);
			if (ch !== 'O' && ch !== 'X') continue;
			const mark = iconSprite(ch === 'O' ? 'o-teleport' : 'o-station', ch === 'O' ? 0.8 : 0.56);
			mark.position.set(x, ch === 'O' ? y : y - 0.08 * PX);
			this.itemLayer.addChild(mark);
			// A score match has no money: there the ride is free.
			if (ch === 'X' && !config.score) this.itemLayer.addChild(this.priceTag(TUNE.CART_FARE, cell));
		}

		for (let cell = 0; cell < w * h; cell++) {
			const ch = map.rows[Math.floor(cell / w)]![cell % w];
			if (ch === '#') this.fixtures.push({ cell, tile: Tile.steel, view: this.steelView(cell) });
		}
		this.cnst.stalls.forEach((cell, k) => {
			const view = this.stallView(cell);
			const item = map.stalls[k];
			if (item) view.addChild(this.priceTag(ITEMS[item]!.price, cell));
			this.fixtures.push({ cell, tile: Tile.stall, view });
		});

		for (const cell of this.cnst.turrets) {
			const root = new Container();
			root.position.set(((cell % w) + 0.5) * PX, (Math.floor(cell / w) + 0.5) * PX);
			const base = new Graphics()
				.roundRect(-0.42 * PX, -0.42 * PX, 0.84 * PX, 0.84 * PX, 10)
				.fill({ color: 0x4a515c })
				.stroke({ color: 0x1c2430, width: 4 });
			const barrel = new Graphics()
				.roundRect(0, -6, 0.55 * PX, 12, 3)
				.fill({ color: 0x1c2430 });
			const fixed = this.cnst.map.fixedTurrets?.[cell];
			const head = new Graphics();
			if (fixed) head.rect(-15, -15, 30, 30);
			else head.circle(0, 0, 0.22 * PX);
			head.fill({ color: fixed ? 0xff922b : 0xc92a2a }).stroke({ color: 0x1c2430, width: 3 });
			const bar = new Graphics();
			root.addChild(base, barrel, head, bar);
			this.tileLayer.addChild(root);
			this.turrets.push({ root, barrel, bar, cell });
		}

		for (let k = 0; k < this.cnst.lines.length; k++) {
			const cart = iconSprite('o-cart', 1.1);
			this.carts.push(cart);
			this.cartLayer.addChild(cart);
		}

		config.players.forEach((p, i) => {
			const color = SEAT_COLORS[p.color % SEAT_COLORS.length]!;
			const big = p.boss === true;
			const robot = p.robot === true;
			const look = GRADE_LOOK[p.grade ?? 0] ?? GRADE_LOOK[0]!;
			const tag = new Text({
				text: this.tags[i] ?? '',
				style: {
					fontFamily: 'system-ui,sans-serif',
					fontSize: big ? 26 : 17,
					fontWeight: '900',
					fill: color,
					stroke: { color: 0x10141c, width: 5, join: 'round' },
				},
			});
			tag.anchor.set(0.5, 1);
			tag.position.set(0, (robot ? -2.95 : big ? -1.85 : -0.7) * PX);
			const view: TankView = {
				root: new Container(),
				shadow: robot
					? new Graphics().ellipse(0, 0, 2.3 * PX, 2.1 * PX).fill({ color: 0x000000, alpha: 0.4 })
					: big
						? new Graphics()
								.roundRect(-1.3 * PX, -1.3 * PX, 2.6 * PX, 2.6 * PX, 30)
								.fill({ color: 0x000000, alpha: 0.4 })
						: new Graphics()
								.ellipse(0, 0.3 * PX, 0.36 * PX, 0.14 * PX)
								.fill({ color: 0x000000, alpha: 0.35 }),
				body: new Container(),
				hull: new Graphics(),
				turret: new Graphics(),
				weapon: iconSprite(WEAPONS[Weapon.cannon]!.icon, 0.34),
				tire: iconSprite(TIRES[Tire.wheels]!.icon, 0.3),
				flame: iconSprite('fx-fire', big ? 1.4 : 0.6),
				crown: iconSprite('i-crown', 0.44),
				bars: new Graphics(),
				shownWeapon: -1,
				shownTire: -1,
			};
			if (robot) view.weapon.visible = view.tire.visible = false;
			else if (big) {
				view.turret
					.roundRect(0, -13, MUZZLE * PX, 26, 5)
					.fill({ color: 0x868e96 })
					.stroke({ color: OUTLINE, width: 3 })
					.roundRect((MUZZLE - 0.3) * PX, -18, 0.34 * PX, 36, 6)
					.fill({ color: 0x343a40 })
					.stroke({ color: OUTLINE, width: 3 })
					.circle(0, 0, 0.62 * PX)
					.fill({ color })
					.stroke({ color: OUTLINE, width: 5 })
					.circle(0, 0, 0.3 * PX)
					.fill({ color: OUTLINE, alpha: 0.4 });
				view.weapon.visible = view.tire.visible = false;
			} else {
				view.turret
					.roundRect(0, -5, 0.52 * PX, 10, 3)
					.fill({ color: OUTLINE })
					.circle(0, 0, 0.2 * PX)
					.fill({ color })
					.stroke({ color: OUTLINE, width: 3 });
				view.turret.scale.set(look.turret);
			}
			view.tire.position.set(-0.3 * PX, 0.3 * PX);
			view.flame.position.set(0, -0.22 * PX);
			view.body.addChild(view.hull, view.turret, view.weapon, view.tire, view.flame);
			view.crown.visible = false;
			view.root.addChild(view.shadow, view.body, view.bars, tag, view.crown);
			this.tanks.push(view);
			this.tankLayer.addChild(view.root);
		});

		this.world.addChild(
			ground,
			this.fixtureLayer,
			this.gZap,
			this.itemLayer,
			this.gFrames,
			this.tileLayer,
			this.gWalls,
			this.gGone,
			this.gWarn,
			this.cartLayer,
			this.gBeams,
			this.tankLayer,
			this.gFists,
			this.toolLayer,
			this.gShots,
			this.gParticles,
			this.popupLayer
		);
		this.flash.alpha = 0;
		this.app.stage.addChild(this.world, this.flash);
	}

	private charAt(x: number, y: number): string {
		return this.cnst.map.rows[y]?.[x] ?? '';
	}

	/** The part of a cell that never changes during a match. */
	private drawGroundCell(g: Graphics, cx: number, cy: number): void {
		const ch = this.charAt(cx, cy);
		const x = cx * PX;
		const y = cy * PX;
		const odd = (cx + cy) & 1;
		const belt = BELT_ARROWS[ch];
		const base = GROUND_COLORS[ch] ?? (belt ? [0x545a66, 0x4a4f5a] : [0x58994f, 0x4e8f4a]);
		g.rect(x, y, PX, PX).fill({ color: base[odd]! });
		const mx = x + PX / 2;
		const my = y + PX / 2;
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
		} else if (ch === '%') {
			g.ellipse(x + 20, y + 24, 11, 7).fill({ color: 0x4f3620, alpha: 0.8 });
			g.ellipse(x + 44, y + 44, 9, 6).fill({ color: 0x4f3620, alpha: 0.8 });
			g.circle(x + 46, y + 18, 3).fill({ color: 0x8a6a48 });
		} else if (ch === '=') {
			const across = this.charAt(cx - 1, cy) === '=' || this.charAt(cx + 1, cy) === '=';
			for (let k = 0; k < 2; k++) {
				const o = k * 32 + 8;
				if (across) g.rect(x + o, my - 3, 18, 6).fill({ color: 0xd4b82a, alpha: 0.6 });
				else g.rect(mx - 3, y + o, 6, 18).fill({ color: 0xd4b82a, alpha: 0.6 });
			}
		} else if (belt) {
			const [dx, dy] = belt;
			for (const o of [-12, 28]) {
				const tx = mx + dx * o;
				const ty = my + dy * o;
				g.moveTo(tx - dx * 12 - dy * 14, ty - dy * 12 + dx * 14)
					.lineTo(tx, ty)
					.lineTo(tx - dx * 12 + dy * 14, ty - dy * 12 - dx * 14)
					.stroke({ color: 0xffd43b, width: 5 });
			}
		} else if (ch === 'X') {
			g.roundRect(x + 4, y + 4, PX - 8, PX - 8, 10)
				.fill({ color: 0xcdb892 })
				.stroke({ color: 0x6b5637, width: 3 });
		} else if (ch === 'O') g.circle(mx, my, 26).fill({ color: 0x7048e8, alpha: 0.45 });
	}

	/** Edge walls: a thick black line along the border between two cells. Redrawn when a boss breaks one. */
	private drawWalls(s: TanksState): void {
		const { w, h } = this.cnst;
		const walls = s.walls;
		const count = walls.reduce((n, bits) => n + bits, 0);
		if (count === this.wallCount) return;
		this.wallCount = count;
		this.gWalls.clear();
		for (let cell = 0; cell < w * h; cell++) {
			const x = (cell % w) * PX;
			const y = Math.floor(cell / w) * PX;
			if (walls[cell]! & Wall.north) this.gWalls.moveTo(x - 3, y).lineTo(x + PX + 3, y);
			if (walls[cell]! & Wall.west) this.gWalls.moveTo(x, y - 3).lineTo(x, y + PX + 3);
		}
		this.gWalls.stroke({ color: 0x0b0d10, width: 9, cap: 'round' });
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

	/**
	 * Steel and a stall are drawn apart from the ground, which is painted once: the super aurora
	 * cannon burns through both, and then they must go.
	 */
	private steelView(cell: number): Graphics {
		const [x, y] = this.cellCorner(cell);
		const g = new Graphics()
			.roundRect(x + 3, y + 3, PX - 6, PX - 6, 8)
			.fill({ color: 0x59606c })
			.stroke({ color: 0x2c313a, width: 4 });
		this.fixtureLayer.addChild(g);
		return g;
	}

	private stallView(cell: number): Container {
		const [x, y] = this.cellCorner(cell);
		const root = new Container();
		root.addChild(
			new Graphics()
				.rect(x, y, PX, PX)
				.fill({ color: 0x3a3226 })
				.roundRect(x + 6, y + 6, PX - 12, PX - 12, 10)
				.fill({ color: 0xe8d9a8 })
				.stroke({ color: 0x9b7a3c, width: 3 })
		);
		this.fixtureLayer.addChild(root);
		return root;
	}

	private cellCorner(cell: number): [number, number] {
		return [(cell % this.cnst.w) * PX, Math.floor(cell / this.cnst.w) * PX];
	}

	private priceTag(price: number, cell: number): Text {
		const tag = new Text({
			text: `${price}`,
			style: { fontFamily: 'system-ui,sans-serif', fontSize: 17, fontWeight: '800', fill: 0x4a3310 },
		});
		tag.anchor.set(0.5, 1);
		tag.position.set(((cell % this.cnst.w) + 0.5) * PX, (Math.floor(cell / this.cnst.w) + 1) * PX - 7);
		return tag;
	}

	/** Hull pointing along +x, dressed for its tyre and — an enemy of a stage — for its grade (`GRADE_LOOK`). */
	private drawHull(g: Graphics, color: number, tire: number, grade: number): void {
		const look = GRADE_LOOK[grade] ?? GRADE_LOOK[0]!;
		const long = look.long * PX;
		const wide = look.wide * PX;
		const k = look.wide / GRADE_LOOK[0]!.wide;
		g.clear();
		if (tire === Tire.hover) {
			g.ellipse(0, 0, long + 6, wide + 2)
				.fill({ color: 0x2a2f38 })
				.stroke({ color: 0x9ad0ff, width: 3 });
		} else if (tire === Tire.wheels) {
			for (const [x, y] of [
				[-1, -1],
				[1, -1],
				[-1, 1],
				[1, 1],
			] as const) {
				g.circle(x * (long - 6), y * (wide - 6), 9 * k)
					.fill({ color: 0x2a2f38 })
					.stroke({ color: 0xbfc5cf, width: 2 });
			}
		} else if (tire === Tire.legs) {
			for (const [x, y] of [
				[-1, -1],
				[1, -1],
				[-1, 1],
				[1, 1],
			] as const) {
				g.moveTo(x * 6, y * 6)
					.lineTo(x * (long + 4), y * (wide + 4))
					.stroke({ color: 0x2a2f38, width: 6, cap: 'round' });
			}
		} else {
			const tread = tire === Tire.racing ? 0xe03131 : 0x2a2f38;
			g.roundRect(-long, -wide, long * 2, 9, 3).fill({ color: tread });
			g.roundRect(-long, wide - 9, long * 2, 9, 3).fill({ color: tread });
			if (tire === Tire.spiked) {
				for (let n = -2; n <= 2; n++) {
					for (const side of [-1, 1]) {
						const x = n * 8;
						const y = side * wide;
						g.moveTo(x - 4, y)
							.lineTo(x, y + side * 8)
							.lineTo(x + 4, y)
							.fill({ color: 0xdee2e6 });
					}
				}
			}
		}
		g.roundRect(-long + 3, -wide + 6, long * 2 - 6, wide * 2 - 12, 5)
			.fill({ color })
			.stroke({ color: OUTLINE, width: grade === 3 ? 4 : 3 });
		if (grade === 2)
			g.rect(-long * 0.42, -wide + 7, long * 0.36, wide * 2 - 14).fill({ color: OUTLINE, alpha: 0.5 });
		if (grade === 3) {
			for (const side of [-1, 1]) {
				g.roundRect(-long + 1, side > 0 ? wide - 12 : -wide + 1, long * 2 - 10, 11, 3)
					.fill({ color: 0x868e96 })
					.stroke({ color: OUTLINE, width: 2.5 });
				for (const x of [-0.55, 0, 0.55]) g.circle(x * long - 3, side * (wide - 6), 2).fill({ color: OUTLINE });
			}
			g.rect(-long * 0.62, -wide + 12, long * 0.26, wide * 2 - 24).fill({ color: OUTLINE, alpha: 0.5 });
			g.rect(-long * 0.2, -wide + 12, long * 0.26, wide * 2 - 24).fill({ color: OUTLINE, alpha: 0.5 });
		}
		g.moveTo(long + 13 * k, 0)
			.lineTo(long - 5, -15 * k)
			.lineTo(long - 5, 15 * k)
			.closePath()
			.fill({ color: NOSE })
			.stroke({ color: OUTLINE, width: 3, join: 'round' });
		if (tire === Tire.racing) g.rect(-long + 4, -3, long * 2 - 8, 6).fill({ color: 0xffffff, alpha: 0.85 });
	}

	/** How far out the boss's spikes are, 0..1: they come out over the first half of a charge's wind-up. */
	private spikes(b: BossState): number {
		return b.move === BossMove.charge ? Math.min(1, b.t / (chargeWindup(this.cnst, b) * 0.5)) : 0;
	}

	/**
	 * The boss's hull, pointing along +x: tracks, plating with a steel prow, five guns along each
	 * flank, a missile rack, and at its back the glowing core that is its weak point. Redrawn
	 * every frame: the core pulses, the side guns light up before a broadside, the spikes come out.
	 */
	private drawBossHull(g: Graphics, state: TanksState, b: BossState, color: number): void {
		const H = BOSS_HALF * PX;
		const stroke = { color: OUTLINE, width: 3, join: 'round' } as const;
		g.clear();
		const out = this.spikes(b);
		if (out > 0) {
			for (let n = -2; n <= 2; n++) {
				const y = n * 0.5 * PX;
				g.moveTo(H - 8, y - 13)
					.lineTo(H - 8 + 46 * out, y)
					.lineTo(H - 8, y + 13)
					.closePath()
					.fill({ color: 0xf1f3f5 })
					.stroke(stroke);
			}
			for (const side of [-1, 1]) {
				for (let n = -1; n <= 1; n++) {
					const x = n * 0.75 * PX;
					g.moveTo(x - 12, side * (H - 8))
						.lineTo(x, side * (H - 8 + 30 * out))
						.lineTo(x + 12, side * (H - 8))
						.closePath()
						.fill({ color: 0xf1f3f5 })
						.stroke(stroke);
				}
			}
		}
		for (const side of [-1, 1]) {
			const y = side > 0 ? H - 26 : -H;
			g.roundRect(-H, y, H * 2, 26, 9)
				.fill({ color: 0x23272e })
				.stroke({ color: 0x0b0d10, width: 3 });
			for (let x = -H + 10; x < H - 8; x += 18) g.rect(x, y + 3, 7, 20).fill({ color: 0x3d434d });
		}
		const lit = b.move === BossMove.broadside ? Math.min(1, b.t / TUNE.BOSS_BROADSIDE_WINDUP) : 0;
		for (const side of [-1, 1]) {
			for (let n = -2; n <= 2; n++) {
				const x = n * PORT_GAP * PX;
				g.roundRect(x - 7, side > 0 ? H - 40 : -H - 6, 14, 46, 4)
					.fill({ color: 0x343a40 })
					.stroke(stroke);
				if (lit > 0) g.circle(x, side * (H + 8), 4 + 7 * lit).fill({ color: 0xffd43b, alpha: 0.4 + 0.6 * lit });
			}
		}
		g.roundRect(-H + 8, -H + 22, H * 2 - 16, H * 2 - 44, 16)
			.fill({ color: 0x495057 })
			.stroke({ color: OUTLINE, width: 5 });
		g.roundRect(-H + 34, -H + 34, H * 2 - 84, H * 2 - 68, 10)
			.fill({ color })
			.stroke(stroke);
		g.texture(bossResource<Texture>('prow.svg'), 0xffffff, H - 49, -66, 70, 132);
		for (const y of [-34, 0, 34]) {
			g.roundRect(-H + 40, y - 12, 44, 24, 6)
				.fill({ color: 0x343a40 })
				.stroke(stroke);
			g.circle(-H + 74, y, 7).fill({ color: b.move === BossMove.rockets ? 0xff6b6b : 0x868e96 });
		}
		const core = bossResource<CoreData>('core.json').tank;
		const pulse = 0.5 + 0.5 * Math.sin(state.tick * core.pulse);
		g.roundRect(-H - 6, -40, 34, 80, 9)
			.fill({ color: 0x212529 })
			.stroke({ color: OUTLINE, width: 4 });
		g.circle(-H + 10, 0, 24 + 5 * pulse).fill({ color: 0xff922b, alpha: 0.4 });
		drawCore(g, -H + 10, core.radius, this.weakFlash > 0);
		g.circle(-H + 10, 0, 7 + 2 * pulse).fill({ color: 0xfff3bf });
		for (const y of [-30, 30]) g.rect(-H - 2, y - 3, 24, 6).fill({ color: 0xff922b, alpha: 0.5 + 0.5 * pulse });
	}

	/**
	 * The giant robot's body, pointing along +x: two feet that step as it walks (one raised before
	 * a stomp), the torso with its chest plate in the seat's colour, a shoulder and an arm each side
	 * ending in a fist — gone while that fist flies, drawn back before a punch — missile racks on
	 * the shoulders that open before the rain, and at its back the reactor that is its weak point.
	 */
	private drawRobotBody(g: Graphics, state: TanksState, b: BossState, t: TankState, color: number): void {
		const stroke = { color: OUTLINE, width: 4, join: 'round' } as const;
		const steel = 0x5c6470;
		const dark = 0x343a40;
		g.clear();
		const step = Math.sin((t.x + t.y) * 2.2) * 0.42 * PX;
		const raised = b.move === BossMove.stomp ? this.stompFoot(b) : 0;
		for (const side of [-1, 1]) {
			const lift = side === 1 ? raised : 0;
			const fx = side * step;
			const fy = side * 1.05 * PX;
			const grow = 1 + lift * 0.25;
			g.roundRect(fx - 0.75 * PX * grow, fy - 0.42 * PX * grow, 1.5 * PX * grow, 0.84 * PX * grow, 14)
				.fill({ color: lift > 0 ? 0x6c757d : dark })
				.stroke(stroke);
			g.rect(fx + 0.45 * PX * grow, fy - 0.3 * PX * grow, 0.2 * PX * grow, 0.6 * PX * grow).fill({ color: NOSE });
		}
		g.roundRect(-1.15 * PX, -1.55 * PX, 2.1 * PX, 3.1 * PX, 26)
			.fill({ color: steel })
			.stroke({ color: OUTLINE, width: 6 });
		g.roundRect(-0.55 * PX, -0.95 * PX, 1.25 * PX, 1.9 * PX, 16)
			.fill({ color })
			.stroke(stroke);
		for (const y of [-0.5, 0, 0.5])
			g.rect(-0.35 * PX, y * PX - 3, 0.85 * PX, 6).fill({ color: OUTLINE, alpha: 0.35 });
		const flying = new Set(b.fists.map((f) => f.side));
		const drawn = b.move === BossMove.punch && b.t <= windupOf(BossMove.punch) ? Math.min(1, b.t / 12) : 0;
		const stretch = whirlStretch(b);
		const racks =
			b.move === BossMove.rain || b.move === BossMove.robotMissiles
				? Math.min(1, b.t / Math.max(1, TUNE.ROBOT_RAIN_WINDUP))
				: 0;
		for (const side of HAND_SIDES) {
			const sy = side * SHOULDER * PX;
			const back = side === b.spin ? drawn : 0;
			const fx = (0.95 - back * 1.2) * PX;
			const fy = sy;
			if (b.handHp[handIndex(side)] && stretch > 0) {
				// The whirl: the arm swings out sideways and reaches `ROBOT_WHIRL_REACH` from the middle.
				const a = (stretch * Math.PI) / 2;
				const len = (0.95 + stretch * (TUNE.ROBOT_WHIRL_REACH - SHOULDER - 0.95)) * PX;
				const ex = Math.cos(a) * len;
				const ey = sy + side * Math.sin(a) * len;
				g.moveTo(0, sy)
					.lineTo(ex, ey)
					.stroke({ color: OUTLINE, width: 0.44 * PX + 8, cap: 'round' });
				g.moveTo(0, sy)
					.lineTo(ex, ey)
					.stroke({ color: dark, width: 0.44 * PX, cap: 'round' });
				this.fist(g, ex, ey, color, true);
			} else if (b.handHp[handIndex(side)]) {
				g.roundRect(-0.2 * PX, sy - 0.22 * PX, fx + 0.2 * PX, 0.44 * PX, 8)
					.fill({ color: dark })
					.stroke(stroke);
				if (flying.has(side)) {
					g.circle(fx, fy, 0.3 * PX).fill({ color: 0xff922b, alpha: 0.6 + 0.4 * Math.random() });
					g.circle(fx, fy, 0.16 * PX).fill({ color: 0xfff3bf });
				} else this.fist(g, fx, fy, color, back > 0);
			}
			g.circle(0, sy, 0.62 * PX)
				.fill({ color: steel })
				.stroke({ color: OUTLINE, width: 5 });
			g.roundRect(-0.42 * PX, sy - 0.3 * PX, 0.6 * PX, 0.6 * PX, 8)
				.fill({ color: dark })
				.stroke({ color: OUTLINE, width: 3 });
			for (let n = 0; n < 4; n++) {
				const rx = -0.3 * PX + (n % 2) * 0.28 * PX;
				const ry = sy - 0.16 * PX + Math.floor(n / 2) * 0.3 * PX;
				g.circle(rx + 0.06 * PX, ry, 6 + 3 * racks).fill({ color: racks > 0 ? 0xff6b6b : 0x868e96 });
			}
		}
		// The core, on its chest (owner, 2026-12-15): behind a shut hatch, but for the eye beam and the stomp.
		const core = bossResource<CoreData>('core.json').robot;
		const pulse = 0.5 + 0.5 * Math.sin(state.tick * core.pulse);
		const cx = 1.05 * PX;
		g.roundRect(cx - 0.32 * PX, -0.6 * PX, 0.64 * PX, 1.2 * PX, 12)
			.fill({ color: 0x212529 })
			.stroke({ color: OUTLINE, width: 5 });
		if (!b.core) {
			for (const y of [-0.3, 0, 0.3]) g.rect(cx - 0.22 * PX, y * PX - 4, 0.44 * PX, 8).fill({ color: dark });
			return;
		}
		g.circle(cx, 0, 0.55 * PX + 8 * pulse).fill({ color: 0xff922b, alpha: 0.45 });
		drawCore(g, cx, core.radius, this.weakFlash > 0);
		g.circle(cx, 0, 0.14 * PX + 3 * pulse).fill({ color: 0xfff3bf });
	}

	/** How far the stomping foot is raised, 0..1: up through the wind-up, and again before each later ring. */
	private stompFoot(b: BossState): number {
		const rings = Math.max(1, Math.round(TUNE.ROBOT_WAVES));
		for (let k = 0; k < rings; k++) {
			const until = waveAt(k) - b.t;
			const lead = k === 0 ? windupOf(BossMove.stomp) : TUNE.ROBOT_WAVE_GAP * 0.7;
			if (until >= 0 && until < lead) return 1 - until / lead;
		}
		return 0;
	}

	/** A fist, knuckles along +x. `hot`: its thruster lit, about to fly or swing. */
	private fist(g: Graphics, x: number, y: number, color: number, hot: boolean): void {
		const r = FIST_R * PX;
		if (hot) g.circle(x - r * 0.9, y, r * 0.6).fill({ color: 0xff922b, alpha: 0.5 + 0.5 * Math.random() });
		g.roundRect(x - r, y - r * 0.85, r * 1.9, r * 1.7, 14)
			.fill({ color: 0x868e96 })
			.stroke({ color: OUTLINE, width: 4 });
		for (let n = -2; n <= 2; n++)
			g.roundRect(x + r * 0.45, y + n * 0.17 * PX - r * 0.1, r * 0.5, r * 0.2, 5).fill({ color });
	}

	/** The head, looking along +x: a dome with a visor and two eyes that burn brighter before the sweep. */
	private drawRobotHead(g: Graphics, state: TanksState, b: BossState, color: number): void {
		g.clear();
		const glow =
			b.move === BossMove.sweep
				? Math.min(1, b.t / Math.max(1, TUNE.ROBOT_SWEEP_WINDUP))
				: b.reload > TUNE.ROBOT_EYE_RELOAD - 6
					? 0.6
					: 0;
		g.circle(0.1 * PX, 0, 0.72 * PX)
			.fill({ color: 0x495057 })
			.stroke({ color: OUTLINE, width: 5 });
		g.moveTo(0.1 * PX, -0.72 * PX)
			.lineTo(-0.2 * PX, -0.95 * PX)
			.lineTo(-0.3 * PX, -0.6 * PX)
			.closePath()
			.fill({ color })
			.stroke({ color: OUTLINE, width: 3 });
		g.moveTo(0.1 * PX, 0.72 * PX)
			.lineTo(-0.2 * PX, 0.95 * PX)
			.lineTo(-0.3 * PX, 0.6 * PX)
			.closePath()
			.fill({ color })
			.stroke({ color: OUTLINE, width: 3 });
		g.roundRect(0.35 * PX, -0.55 * PX, 0.5 * PX, 1.1 * PX, 10)
			.fill({ color: 0x212529 })
			.stroke({ color: OUTLINE, width: 3 });
		for (const side of [-1, 1]) {
			const ey = side * EYE_APART * PX;
			const ex = (EYE_OUT - 0.45) * PX;
			if (glow > 0) g.circle(ex, ey, 12 + 16 * glow).fill({ color: 0xff2d2d, alpha: 0.25 + 0.3 * glow });
			g.circle(ex, ey, 9).fill({ color: glow > 0 ? 0xffffff : 0xff6b6b });
		}
		const blink = 0.5 + 0.5 * Math.sin(state.tick * 0.3);
		g.circle(-0.25 * PX, 0, 5).fill({ color: 0x69db7c, alpha: blink });
	}

	/** Every fist in flight, with the chain of flame behind it back to its shoulder. */
	private drawFists(b: BossState, t: TankState): void {
		const g = this.gFists;
		const color = SEAT_COLORS[this.cnst.config.players[b.tank]!.color % SEAT_COLORS.length]!;
		for (const f of b.fists) {
			const [hx, hy] = shoulder(t, f.side);
			if (f.free === undefined || f.back)
				g.moveTo(hx * PX, hy * PX)
					.lineTo(f.x * PX, f.y * PX)
					.stroke({ color: 0xffa94d, width: 6, alpha: 0.35 });
			const trail = f.back ? 1 : -1;
			for (let n = 1; n <= 3; n++) {
				this.particles.push({
					x: f.x + trail * DIR_X[f.dir]! * 0.6 * n * 0.5,
					y: f.y + trail * DIR_Y[f.dir]! * 0.6 * n * 0.5,
					vx: (Math.random() - 0.5) * 0.03,
					vy: (Math.random() - 0.5) * 0.03,
					life: 12,
					max: 12,
					color: n === 1 ? 0xffe066 : 0xff8a2b,
					size: 5,
				});
			}
			g.circle(f.x * PX, f.y * PX, FIST_R * PX + 6).fill({ color: 0xff922b, alpha: 0.25 });
			const a = radians(f.dir);
			const cos = Math.cos(a);
			const sin = Math.sin(a);
			const r = FIST_R * PX;
			const corner = (lx: number, ly: number): [number, number] => [
				f.x * PX + lx * cos - ly * sin,
				f.y * PX + lx * sin + ly * cos,
			];
			const pts = [
				corner(-r, -r * 0.85),
				corner(r * 0.9, -r * 0.85),
				corner(r * 0.9, r * 0.85),
				corner(-r, r * 0.85),
			];
			g.poly(pts.flat()).fill({ color: 0x868e96 }).stroke({ color: OUTLINE, width: 4 });
			for (let n = -2; n <= 2; n++) {
				const [kx, ky] = corner(r * 0.7, n * 0.17 * PX);
				g.circle(kx, ky, r * 0.11).fill({ color });
			}
		}
	}

	/** What the robot is about to do, on the ground: a fist's lane, the eye beam's arc, the stomp's rings and openings, the rain's marks, the whirl's reach. */
	private drawRobotSign(state: TanksState, b: BossState): void {
		const t = state.tanks[b.tank];
		if (!t?.alive) return;
		const g = this.gBeams;
		const x = t.x * PX;
		const y = t.y * PX;
		const wind = windupOf(b.move);
		const p = wind > 0 ? Math.min(1, b.t / wind) : 0;
		const blink = 0.5 + 0.5 * Math.sin(state.tick * (0.25 + p * 0.5));
		for (const { x: sx, y: sy, dir, len, preview } of b.handRays) {
			const ex = sx + DIR_X[dir]! * len;
			const ey = sy + DIR_Y[dir]! * len;
			if (preview) {
				g.moveTo(sx * PX, sy * PX)
					.lineTo(ex * PX, ey * PX)
					.stroke({ color: 0xff8275, width: 2.5, alpha: 0.65 + 0.25 * blink });
				continue;
			}
			g.moveTo(sx * PX, sy * PX)
				.lineTo(ex * PX, ey * PX)
				.stroke({ color: 0xff4739, width: 13, alpha: 0.45 });
			g.moveTo(sx * PX, sy * PX)
				.lineTo(ex * PX, ey * PX)
				.stroke({ color: 0xffefbe, width: 4 });
		}
		for (const side of HAND_SIDES) {
			const hp = b.handHp[handIndex(side)];
			if (!hp) continue;
			const [sx, sy] = handPosition(t, b, side);
			const width = 0.95 * PX;
			g.rect(sx * PX - width / 2 - 2, (sy - 0.82) * PX, width + 4, 10).fill({ color: 0x15191a });
			g.rect(sx * PX - width / 2, (sy - 0.82) * PX + 2, (width * hp) / TUNE.ROBOT_HAND_HP, 6).fill({
				color: 0xff9e70,
			});
		}
		if ((b.move === BossMove.robotMissiles || b.move === BossMove.fistLasers) && b.t <= wind) {
			const r = (1 + p * 1.5) * PX;
			g.circle(x, y, r).stroke({ color: 0xffa34d, width: 3 + 3 * blink, alpha: 0.55 });
		}
		if (b.move === BossMove.fingerLasers && b.t <= wind && b.aims.length) {
			for (const side of HAND_SIDES) {
				if (!b.handHp[handIndex(side)]) continue;
				const [sx, sy] = handPosition(t, b, side);
				for (let n = -2; n <= 2; n++) {
					const angle = (b.aims[0]! + side * 13 + n * 4 + DIRS) % DIRS;
					const len = 15 * PX;
					g.moveTo(sx * PX, sy * PX)
						.lineTo(sx * PX + DIR_X[angle]! * len, sy * PX + DIR_Y[angle]! * len)
						.stroke({ color: 0xff4739, width: 2, alpha: 0.2 + 0.3 * p * blink });
				}
			}
		}
		if (b.move === BossMove.punch) {
			const lanes = b.aims.map((dir, k) => ({ dir, side: k === 0 ? b.spin : -b.spin }));
			lanes.forEach(({ dir, side }, k) => {
				const gone =
					!b.handHp[handIndex(side)] ||
					b.fists.some((f) => f.side === side) ||
					(k === 0 && b.t > wind) ||
					(k === 1 && b.t > wind + TUNE.ROBOT_FIST_GAP);
				if (gone) return;
				const [sx, sy] = shoulder(t, side);
				const ux = DIR_X[dir]!;
				const uy = DIR_Y[dir]!;
				const len = TUNE.ROBOT_FIST_RANGE * PX;
				const half = FIST_R * PX;
				const ax = sx * PX;
				const ay = sy * PX;
				g.moveTo(ax - uy * half, ay + ux * half)
					.lineTo(ax - uy * half + ux * len, ay + ux * half + uy * len)
					.lineTo(ax + uy * half + ux * len, ay - ux * half + uy * len)
					.lineTo(ax + uy * half, ay - ux * half)
					.closePath()
					.fill({ color: 0xff2d2d, alpha: 0.08 + 0.22 * blink * (k === 0 ? p : 1) });
				g.moveTo(ax, ay)
					.lineTo(ax + ux * len, ay + uy * len)
					.stroke({ color: b.t > wind * 0.6 || k > 0 ? 0xffffff : 0xff6b6b, width: 3, alpha: 0.8 });
			});
		} else if (b.move === BossMove.sweep && b.t <= wind && b.aims.length) {
			const from = sweepFrom(b);
			const to = from + b.spin * sweepArc(b);
			const a = radians(Math.min(from, to));
			const z = radians(Math.max(from, to));
			const r = 14 * PX;
			g.moveTo(x, y)
				.arc(x, y, r, a, z)
				.closePath()
				.fill({ color: 0xff2d2d, alpha: 0.06 + 0.18 * p * blink });
			const fa = radians(from);
			g.moveTo(x, y)
				.lineTo(x + Math.cos(fa) * r, y + Math.sin(fa) * r)
				.stroke({ color: 0xffffff, width: 3, alpha: 0.5 + 0.5 * blink });
			const tip = radians(to);
			const ax = x + Math.cos(tip) * r * 0.5;
			const ay = y + Math.sin(tip) * r * 0.5;
			g.circle(ax, ay, 10).fill({ color: 0xffffff, alpha: 0.7 * blink });
		} else if (b.move === BossMove.stomp && b.aims.length) {
			const rings = b.hits.length;
			const reach = TUNE.ROBOT_WAVE_REACH * PX;
			let shown = false;
			for (let k = 0; k < rings; k++) {
				const r = waveRadius(b, k);
				if (r >= 0) this.drawRing(g, b, k, x, y, r * PX, 0xffd8a8, 0.85);
				else if (!shown && b.t < waveAt(k)) {
					shown = true;
					// The next ring's openings: where to stand.
					for (let n = 0; n < 3; n++) {
						const at = b.aims[k * 3 + n]!;
						const a = radians(at - TUNE.ROBOT_WAVE_OPENING);
						const z = radians(at + TUNE.ROBOT_WAVE_OPENING);
						g.moveTo(x, y)
							.arc(x, y, reach, a, z)
							.closePath()
							.fill({ color: 0xd0ebff, alpha: 0.22 + 0.18 * blink });
					}
					this.drawRing(g, b, k, x, y, reach, 0xff2d2d, 0.25 + 0.3 * blink);
				}
			}
		} else if (b.move === BossMove.rain) {
			for (let m = 0; m < b.marks.length; m += MARK) {
				const left = TUNE.ROBOT_RAIN_DELAY - (b.t - b.marks[m + 2]!);
				if (left < 0) continue;
				const q = 1 - left / TUNE.ROBOT_RAIN_DELAY;
				const mx = b.marks[m]! * PX;
				const my = b.marks[m + 1]! * PX;
				const r = TUNE.ROBOT_RAIN_RADIUS * PX;
				g.circle(mx, my, r)
					.fill({ color: 0xff2d2d, alpha: 0.08 + 0.2 * q })
					.stroke({ color: 0xff2d2d, width: 3, alpha: 0.9 });
				g.circle(mx, my, r * q).stroke({ color: 0xffffff, width: 3, alpha: 0.7 });
				g.moveTo(mx - 12, my)
					.lineTo(mx + 12, my)
					.stroke({ color: 0xffffff, width: 2 });
				g.moveTo(mx, my - 12)
					.lineTo(mx, my + 12)
					.stroke({ color: 0xffffff, width: 2 });
			}
		} else if (b.move === BossMove.whirl && b.t <= wind + whirlDuration()) {
			const r = (TUNE.ROBOT_WHIRL_REACH + FIST_R) * PX;
			const whirling = b.t > wind;
			g.circle(x, y, r).fill({ color: 0xff2d2d, alpha: whirling ? 0.12 : 0.06 + 0.2 * p * blink });
			g.circle(x, y, r).stroke({ color: 0xff2d2d, width: 4, alpha: whirling ? 0.5 : 0.4 + 0.5 * blink });
		}
	}

	/** Ring `k` of a stomp at radius `r` (pixels): drawn everywhere but its three openings. */
	private drawRing(
		g: Graphics,
		b: BossState,
		k: number,
		x: number,
		y: number,
		r: number,
		color: number,
		alpha: number
	): void {
		const steps = 64;
		let open = true;
		for (let n = 0; n <= steps; n++) {
			const dir = (n * 256) / steps;
			const a = radians(dir);
			const px = x + Math.cos(a) * r;
			const py = y + Math.sin(a) * r;
			const gap = inOpening(b, k, Math.round(dir) % 256);
			if (gap) {
				if (!open) g.stroke({ color, width: WAVE_HALF * 2 * PX * 0.6, alpha });
				open = true;
				continue;
			}
			if (open) g.moveTo(px, py);
			else g.lineTo(px, py);
			open = false;
		}
		if (!open) g.stroke({ color, width: WAVE_HALF * 2 * PX * 0.6, alpha });
	}

	/**
	 * What the boss is about to do, drawn on the ground before it happens: the sectors its side
	 * guns cover, the three laser lines, where it will land, the lane of its charge, the pillar
	 * of light gathering at the main gun.
	 */
	/** Ground still burning where a flame passed, and trees on fire: a flickering flame on each. */
	private drawFires(state: TanksState): void {
		const { w } = this.cnst;
		state.flames.forEach((left, cell) => {
			if (left <= 0) return;
			const tree = state.tile[cell] === Tile.tree;
			const flicker = 0.85 + 0.15 * Math.sin(state.tick * 0.5 + cell * 1.7);
			const fade = tree ? 1 : Math.min(1, left / 40);
			const flame = this.sprite('fx-fire', (tree ? 0.85 : 0.55) * flicker);
			flame.position.set(((cell % w) + 0.5) * PX, (Math.floor(cell / w) + (tree ? 0.4 : 0.55)) * PX);
			flame.alpha = 0.9 * fade;
		});
	}

	/** The flamethrower's tongue of fire, as long as the flame really reaches this frame. */
	private drawFlame(t: TankState, dir: number, len: number): void {
		const g = this.gBeams;
		const ux = DIR_X[dir]!;
		const uy = DIR_Y[dir]!;
		const cone = (from: number, to: number, w0: number, w1: number, color: number, alpha: number) => {
			const ax = t.x + ux * from;
			const ay = t.y + uy * from;
			const bx = t.x + ux * to;
			const by = t.y + uy * to;
			g.moveTo((ax - uy * w0) * PX, (ay + ux * w0) * PX)
				.lineTo((bx - uy * w1) * PX, (by + ux * w1) * PX)
				.lineTo((bx + uy * w1) * PX, (by - ux * w1) * PX)
				.lineTo((ax + uy * w0) * PX, (ay - ux * w0) * PX)
				.closePath()
				.fill({ color, alpha });
		};
		cone(0.45, len, 0.12, 0.5, 0xff6b1a, 0.35);
		cone(0.45, len * 0.75, 0.08, 0.3, 0xffa94d, 0.45);
		cone(0.45, len * 0.45, 0.05, 0.16, 0xfff3bf, 0.55);
	}

	/**
	 * What an enemy with a sight sees: a faint lane out of its hull or a ring round it while it is
	 * roaming, and a red mark over it once it has seen somebody and is hunting (`ai.ts`'s `spots`).
	 */
	private drawSights(state: TanksState): void {
		const g = this.gBeams;
		state.tanks.forEach((t, i) => {
			const sight = this.cnst.config.players[i]!.sight;
			if (!sight || !t.alive) return;
			const x = t.x * PX;
			const y = t.y * PX;
			if (t.ai.alert > 0) {
				// Beside the tag and the bar over the tank, not on them.
				const mx = x + 0.72 * PX;
				const my = y - 0.78 * PX;
				g.circle(mx, my, 0.2 * PX)
					.fill({ color: 0xff3b3b })
					.stroke({ color: 0x10141c, width: 3 });
				g.rect(mx - 2.5, my - 0.12 * PX, 5, 0.15 * PX).fill({ color: 0xffffff });
				g.circle(mx, my + 0.09 * PX, 2.8).fill({ color: 0xffffff });
				return;
			}
			const range = sightRange(this.cnst, i, false) * PX;
			if (sight === 'circle') {
				g.circle(x, y, range)
					.fill({ color: 0xffe066, alpha: 0.06 })
					.stroke({ color: 0xffe066, width: 2, alpha: 0.35 });
				return;
			}
			const ux = DIR_X[t.body]!;
			const uy = DIR_Y[t.body]!;
			const half = SIGHT_LINE_HALF * PX;
			g.moveTo(x - uy * half, y + ux * half)
				.lineTo(x - uy * half + ux * range, y + ux * half + uy * range)
				.lineTo(x + uy * half + ux * range, y - ux * half + uy * range)
				.lineTo(x + uy * half, y - ux * half)
				.closePath()
				.fill({ color: 0xffe066, alpha: 0.07 })
				.stroke({ color: 0xffe066, width: 2, alpha: 0.35 });
		});
	}

	private drawBossSigns(state: TanksState): void {
		for (const b of state.bosses) {
			if (this.cnst.config.players[b.tank]!.robot) this.drawRobotSign(state, b);
			else this.drawBossSign(state, b);
		}
	}

	private drawBossSign(state: TanksState, b: BossState): void {
		const t = state.tanks[b.tank];
		if (!t?.alive) return;
		const g = this.gBeams;
		const x = t.x * PX;
		const y = t.y * PX;
		const wind = windupOf(b.move);
		const p = wind > 0 ? Math.min(1, b.t / wind) : 0;
		const blink = 0.5 + 0.5 * Math.sin(state.tick * (0.25 + p * 0.5));
		const far = (this.cnst.w + this.cnst.h) * PX;
		if (b.move === BossMove.broadside && b.t <= wind + 30) {
			for (const side of [-1, 1]) {
				const a = radians(t.body + side * (DIRS / 4 - PORT_TILT - 5));
				const z = radians(t.body + side * (DIRS / 4 + PORT_TILT + 5));
				g.moveTo(x, y)
					.arc(x, y, 7 * PX, Math.min(a, z), Math.max(a, z))
					.closePath()
					.fill({ color: 0xff2d2d, alpha: 0.08 + 0.2 * p * blink });
			}
		} else if (b.move === BossMove.pods && b.t <= wind + 20) {
			const ux = DIR_X[t.body]!;
			const uy = DIR_Y[t.body]!;
			const reach = 9 * PX;
			for (const side of [-1, 1]) {
				const px = x - uy * side * POD_OUT * PX;
				const py = y + ux * side * POD_OUT * PX;
				g.moveTo(px, py)
					.lineTo(px + ux * reach, py + uy * reach)
					.stroke({ color: 0xff2d2d, width: 0.6 * PX, alpha: 0.1 + 0.25 * p * blink });
				g.moveTo(px, py)
					.lineTo(px + ux * reach, py + uy * reach)
					.stroke({ color: 0xff6b6b, width: 3, alpha: 0.8 });
			}
		} else if (b.move === BossMove.lasers) {
			const fired = lasersFired(b);
			const hot = b.t > wind - 20;
			b.aims.forEach((dir, k) => {
				if (k < fired) return;
				const x1 = x + DIR_X[dir]! * far;
				const y1 = y + DIR_Y[dir]! * far;
				if (hot)
					g.moveTo(x, y)
						.lineTo(x1, y1)
						.stroke({ color: 0xff2d2d, width: 14, alpha: 0.25 * blink });
				g.moveTo(x, y)
					.lineTo(x1, y1)
					.stroke({ color: hot ? 0xffffff : 0xff4d4d, width: 3, alpha: 0.9 });
			});
		} else if (b.move === BossMove.jump && t.air > 0) {
			const q = 1 - t.air / TUNE.BOSS_JUMP_FRAMES;
			const lx = t.lx * PX;
			const ly = t.ly * PX;
			const r = TUNE.BOSS_SLAM_RADIUS * PX;
			g.circle(lx, ly, r)
				.fill({ color: 0xff2d2d, alpha: 0.1 + 0.25 * q })
				.stroke({ color: 0xff2d2d, width: 4, alpha: 0.9 });
			g.circle(lx, ly, r * q).stroke({ color: 0xffffff, width: 3, alpha: 0.7 });
		} else if (b.move === BossMove.charge && (b.t <= chargeWindup(this.cnst, b) || charging(this.cnst, b))) {
			const ux = DIR_X[t.body]!;
			const uy = DIR_Y[t.body]!;
			const half = BOSS_HALF * PX;
			g.moveTo(x - uy * half, y + ux * half)
				.lineTo(x - uy * half + ux * far, y + ux * half + uy * far)
				.lineTo(x + uy * half + ux * far, y - ux * half + uy * far)
				.lineTo(x + uy * half, y - ux * half)
				.closePath()
				.fill({ color: 0xff2d2d, alpha: 0.06 + 0.2 * p * blink });
		} else if (b.move === BossMove.pillar && b.t <= wind) {
			const ux = DIR_X[t.dir]!;
			const uy = DIR_Y[t.dir]!;
			const mx = x + ux * MUZZLE * PX;
			const my = y + uy * MUZZLE * PX;
			const locked = b.t > wind * 0.6;
			g.moveTo(mx, my)
				.lineTo(mx + ux * far, my + uy * far)
				.stroke({
					color: locked ? 0xff2d2d : 0xffe066,
					width: TUNE.BOSS_PILLAR_HALF * 2 * PX * p,
					alpha: 0.1 + 0.14 * blink,
				});
			g.moveTo(mx, my)
				.lineTo(mx + ux * far, my + uy * far)
				.stroke({ color: 0xffffff, width: 2, alpha: 0.5 + 0.5 * blink });
			const r = (8 + 34 * p) * (1 + 0.12 * Math.sin(state.tick * 0.8));
			g.circle(mx, my, r + 10).fill({ color: 0x4dabf7, alpha: 0.35 });
			g.circle(mx, my, r).fill({ color: 0xb197fc, alpha: 0.8 });
			g.circle(mx, my, r * 0.55).fill({ color: 0xffffff });
			// Light drawn in to the gun's mouth from all round it.
			const a = Math.random() * Math.PI * 2;
			const d = 1.2 + Math.random();
			this.particles.push({
				x: mx / PX + Math.cos(a) * d,
				y: my / PX + Math.sin(a) * d,
				vx: -Math.cos(a) * d * 0.075,
				vy: -Math.sin(a) * d * 0.075,
				life: 22,
				max: 22,
				color: [0xff6b6b, 0xffd43b, 0x69db7c, 0x4dabf7, 0xb197fc][state.tick % 5]!,
				size: 5,
			});
		}
	}

	resize(): void {
		if (!this.built) return;
		this.flash.clear().rect(0, 0, this.host.clientWidth, this.host.clientHeight).fill({ color: 0xffffff });
		this.cam.scale = 0;
	}

	/** A point of the page, in viewport pixels, as a place on the map, in cells. */
	toWorld(clientX: number, clientY: number): [number, number] {
		const rect = this.host.getBoundingClientRect();
		const k = rect.width > 0 ? this.host.clientWidth / rect.width : 1;
		const scale = (this.world.scale.x || 1) * PX;
		return [
			((clientX - rect.left) * k - this.world.position.x) / scale,
			((clientY - rect.top) * k - this.world.position.y) / scale,
		];
	}

	/** Where the camera wants to be: the scale, and the world point at the centre of the view. */
	private cameraTarget(state: TanksState): { x: number; y: number; scale: number } {
		const { w, h } = this.cnst;
		const cw = this.host.clientWidth;
		const ch = this.host.clientHeight;
		// A margin round the map: the bars and the tag over a tank in the top row are drawn above it.
		const whole = Math.min(cw / ((w + 0.5) * PX), ch / ((h + 1) * PX));
		const wanted = (CELL_PX * this.zoom) / PX;
		const alive = state.tanks.filter((t) => t.alive);
		const followed = this.focus.map((i) => state.tanks[i]!).filter((t) => t.alive);
		const clamp = (mid: number, view: number, size: number, lead = 0): number =>
			view >= size + lead ? (size - lead) / 2 : Math.max(view / 2 - lead, Math.min(size - view / 2, mid));
		// Against a boss the camera holds the player and the nearest one: its attacks are read off the ground round it.
		const boss = nearestBoss(state, followed[0]);
		const fight = boss && followed.length ? [...followed, boss] : undefined;
		if (this.centered && !fight) {
			const t = followed[0];
			if (!t)
				return this.cam.scale
					? { ...this.cam, scale: wanted }
					: { x: (w * PX) / 2, y: (h * PX) / 2, scale: wanted };
			const vw = cw / wanted;
			const vh = ch / wanted;
			const keep = (mid: number, at: number, view: number): number =>
				Math.max(at - (view * CENTRE_BOX) / 2, Math.min(at + (view * CENTRE_BOX) / 2, mid));
			return {
				x: keep(clamp(t.x * PX, vw, w * PX), t.x * PX, vw),
				y: keep(clamp(t.y * PX, vh, h * PX, HEADROOM * PX), t.y * PX, vh),
				scale: wanted,
			};
		}
		if (whole >= wanted) return { x: (w * PX) / 2, y: (h * PX) / 2, scale: whole };

		const points = fight ?? (followed.length ? followed : alive);
		let x0 = w / 2;
		let x1 = w / 2;
		let y0 = h / 2;
		let y1 = h / 2;
		if (points.length) {
			x0 = Math.min(...points.map((t) => t.x)) - FOCUS_MARGIN;
			x1 = Math.max(...points.map((t) => t.x)) + FOCUS_MARGIN;
			y0 = Math.min(...points.map((t) => t.y)) - FOCUS_MARGIN;
			y1 = Math.max(...points.map((t) => t.y)) + FOCUS_MARGIN;
		}
		const scale = Math.max(whole, Math.min(wanted, cw / ((x1 - x0) * PX), ch / ((y1 - y0) * PX)));
		return {
			x: clamp(((x0 + x1) / 2) * PX, cw / scale, w * PX),
			y: clamp(((y0 + y1) / 2) * PX, ch / scale, h * PX, HEADROOM * PX),
			scale,
		};
	}

	private moveCamera(state: TanksState): void {
		const goal = this.cameraTarget(state);
		const ease = this.cam.scale === 0 ? 1 : CAMERA_EASE;
		this.cam.x += (goal.x - this.cam.x) * ease;
		this.cam.y += (goal.y - this.cam.y) * ease;
		this.cam.scale += (goal.scale - this.cam.scale) * ease;
		const shake = this.trauma * this.trauma * SHAKE_PX;
		this.trauma = Math.max(0, this.trauma - SHAKE_DECAY);
		this.world.scale.set(this.cam.scale);
		this.world.position.set(
			this.host.clientWidth / 2 - this.cam.x * this.cam.scale + (Math.random() * 2 - 1) * shake,
			this.host.clientHeight / 2 - this.cam.y * this.cam.scale + (Math.random() * 2 - 1) * shake
		);
		this.flash.alpha = this.flashAlpha;
		this.flashAlpha = Math.max(0, this.flashAlpha - 0.05);
	}

	/** Add screen shake, 0..1; it adds up and dies away by itself. */
	kick(amount: number): void {
		this.trauma = Math.min(1, this.trauma + amount);
	}

	private flashScreen(alpha: number): void {
		this.flashAlpha = Math.max(this.flashAlpha, alpha);
	}

	private ring(x: number, y: number, r: number, color: number, life = 22, width = 6, square = false): void {
		this.rings.push({ x, y, r, life, max: life, color, width, square });
	}

	/** How close a point is to the nearest followed tank, in cells. */
	private nearFocus(state: TanksState, x: number, y: number): number {
		let best = Infinity;
		for (const i of this.focus) {
			const t = state.tanks[i];
			if (t?.alive) best = Math.min(best, Math.hypot(t.x - x, t.y - y));
		}
		return best;
	}

	/** Shake and flash for what happened to — or was done by — the tanks this machine plays. */
	feel(events: readonly Ev[], state: TanksState): void {
		for (const e of events) {
			const mine = this.focus.includes(e.n);
			if (e.k === 'shot' && mine) this.kick(0.22);
			else if (e.k === 'charged' && mine) this.kick(e.x2 ? 0.75 : 0.4);
			else if (e.k === 'swing' && mine) this.kick(0.18);
			else if (e.k === 'rail' && this.nearFocus(state, e.x, e.y) < 0.5) this.kick(0.45);
			else if (e.k === 'hit' && mine) this.kick(0.6);
			else if (e.k === 'windup') this.kick(e.n === BossMove.pillar ? 0.5 : 0.2);
			else if (e.k === 'land' && state.bosses.length) this.kick(e.n ? 0.3 : 0.7);
			else if (e.k === 'boom') {
				this.kick(mine ? 1 : 0.5);
				this.flashScreen(mine ? 0.75 : 0.35);
			} else if (e.k === 'blast') {
				const r = e.n / 10;
				const d = this.nearFocus(state, e.x, e.y);
				if (d < r + 4) this.kick(Math.min(1, 0.25 + r * 0.2) * (1 - d / (r + 4)));
				if (r >= 2.5) this.flashScreen(0.6);
			} else if (e.k === 'collapse') {
				this.kick(0.8);
				this.flashScreen(0.3);
			}
		}
	}

	/** Turn one simulated frame's events into particles and popups; `state` is that frame. */
	consume(events: readonly Ev[], state: TanksState): void {
		if (!this.built) return;
		const bosses = new Set(state.bosses.map((b) => b.tank));
		// How far from a tank's middle its gun's mouth is.
		const mouth = (seat: number, usual: number): number => (bosses.has(seat) ? MUZZLE + 0.1 : usual);
		const weak = new Set(events.filter((e) => e.k === 'weak').map((e) => e.n));
		for (const e of events) {
			if (e.k === 'break') this.burst(e.x, e.y, DEBRIS[e.n] ?? 0xffffff, 10, 0.07);
			else if (e.k === 'chip') this.burst(e.x, e.y, DEBRIS[e.n] ?? 0xffffff, 1, 0.05);
			else if (e.k === 'clink') this.burst(e.x, e.y, 0xd0d6de, 2, 0.04);
			else if (e.k === 'hit') {
				this.burst(e.x, e.y, 0xffffff, 6, 0.07);
				this.burst(e.x, e.y, 0xffd43b, 6, 0.05);
				this.ring(e.x, e.y, 0.7, 0xffffff, 12, 4);
			} else if (e.k === 'dmg') this.damage(state, e.x2, e.n, weak.has(e.x2));
			else if (e.k === 'earn' || e.k === 'pay') this.coins(state, e.x2, e.n, e.k === 'pay');
			else if (e.k === 'weak') {
				this.weakFlash = 8;
				this.burst(e.x, e.y, 0xffe066, 10, 0.1);
				this.burst(e.x, e.y, 0xff922b, 8, 0.07);
				this.ring(e.x, e.y, 1, 0xffe066, 14, 6);
			} else if (e.k === 'windup') {
				this.ring(e.x, e.y, 2.4, 0xff2d2d, 26, 8);
				if (e.n === BossMove.pillar) this.ring(e.x, e.y, 4, 0xb197fc, 40, 10);
			} else if (e.k === 'lock') this.ring(e.x, e.y, 1.8, 0xff4d4d, 12, 4);
			else if (e.k === 'crown') {
				this.ring(e.x, e.y, 1.6, 0xffd43b, 28, 8);
				this.burst(e.x, e.y - 0.8, 0xffd43b, 14, 0.06);
			} else if (e.k === 'shot') {
				const t = state.tanks[e.n];
				if (t) {
					const mx = t.x + DIR_X[t.dir]! * 0.55;
					const my = t.y + DIR_Y[t.dir]! * 0.55;
					this.muzzle(mx, my, t.dir, 1);
					if (t.twin > 0)
						this.muzzle(
							t.x - DIR_X[t.dir]! * 0.55,
							t.y - DIR_Y[t.dir]! * 0.55,
							wrapDir(t.dir + DIRS / 2),
							1
						);
					this.burst(mx, my, 0xffe066, 4, 0.04);
					this.ring(mx, my, 0.3, 0xfff3bf, 8, 3);
				}
			} else if (e.k === 'charged') {
				const t = state.tanks[e.n];
				if (t) {
					const mx = t.x + DIR_X[t.dir]! * mouth(e.n, 0.6);
					const my = t.y + DIR_Y[t.dir]! * mouth(e.n, 0.6);
					this.muzzle(mx, my, t.dir, e.x2 ? 2.2 : 1.5);
					this.ring(mx, my, e.x2 ? 1.2 : 0.6, e.x2 ? 0xf783ac : 0xffe066, 16, e.x2 ? 8 : 5);
					this.burst(mx, my, e.x2 ? 0xf783ac : 0xffe066, e.x2 ? 16 : 8, 0.07);
				}
			} else if (e.k === 'discharge') {
				const color = e.n > 0.4 ? 0xf783ac : 0xffe066;
				const size = Math.max(0.5, e.n);
				this.discharges.push({ x: e.x, y: e.y, radius: e.n, color, age: 0 });
				this.ring(e.x, e.y, size * 1.3, color, 24, 8 + size * 3);
				this.ring(e.x, e.y, size, 0xffffff, 13, 5);
				this.burst(e.x, e.y, color, 12 + Math.round(size * 8), 0.08 + size * 0.06);
				this.burst(e.x, e.y, 0xfff3bf, 8, 0.06);
			} else if (e.k === 'spent') {
				this.popup('fx-smoke', e.x, e.y - 0.4, 0.7);
				this.burst(e.x, e.y, 0xb197fc, 12, 0.06);
			} else if (e.k === 'fuse') {
				this.popup(WEAPONS[e.n]!.icon, e.x, e.y - 0.5, 1.2);
				this.ring(e.x, e.y, 1.6, 0x66d9ff, 30, 8);
				this.burst(e.x, e.y, 0x66d9ff, 24, 0.08);
			} else if (e.k === 'drop') this.burst(e.x, e.y, 0xffd43b, 5, 0.04);
			else if (e.k === 'respawn') {
				this.ring(e.x, e.y, 1.4, 0x9ad0ff, 30, 6);
				this.burst(e.x, e.y, 0x9ad0ff, 16, 0.07);
			} else if (e.k === 'land') this.burst(e.x, e.y, DEBRIS[Tile.rock]!, e.n ? 4 : 12, 0.06);
			else if (e.k === 'boom') {
				this.burst(e.x, e.y, 0xff8a2b, 40, 0.14);
				this.burst(e.x, e.y, 0xffe066, 24, 0.09);
				this.burst(e.x, e.y, 0x495057, 18, 0.05);
				this.ring(e.x, e.y, 2.6, 0xffe066, 30, 10);
				this.ring(e.x, e.y, 1.6, 0xff8a2b, 22, 8);
				this.popup('fx-boom', e.x, e.y, 2);
				if (bosses.has(e.n))
					this.bossWreck(e.x, e.y, this.cnst.config.players[e.n]!.robot ? ROBOT_HALF : BOSS_HALF);
			} else if (e.k === 'upgrade') {
				const label = new Text({
					text: translate(ITEMS[e.n]!.name),
					style: {
						fontFamily: 'system-ui,sans-serif',
						fontSize: 28,
						fontWeight: '800',
						fill: 0xffdeb2,
						stroke: { color: 0x10141c, width: 5 },
					},
				});
				label.anchor.set(0.5, 1);
				label.position.set(e.x * PX, (e.y - 0.85) * PX);
				this.popupLayer.addChild(label);
				this.popups.push({ sprite: label, life: 80 });
			} else if (e.k === 'sweepCoin') {
				const sprite = iconSprite(ITEMS[e.n]!.icon, 0.45);
				sprite.position.set(e.x * PX, e.y * PX);
				this.popupLayer.addChild(sprite);
				const tank = state.tanks[e.x2]!;
				const duration = Math.min(72, 24 + Math.hypot(e.x - tank.x, e.y - tank.y) * 2);
				this.coinFlights.push({ sprite, tank: e.x2, fromX: e.x, fromY: e.y, age: 0, duration });
			} else if (e.k === 'pickup' || e.k === 'buy') this.popup(ITEMS[e.n]!.icon, e.x, e.y - 0.4, 0.5);
			else if (e.k === 'deny') this.popup('fx-deny', e.x, e.y - 0.4, 0.5);
			else if (e.k === 'gear') this.popup(TIRES[e.n]!.icon, e.x, e.y - 0.4, 0.55);
			else if (e.k === 'arm') this.popup(HERO_ARMS[e.n]!.icon, e.x, e.y - 1.9, 0.8);
			else if (e.k === 'blast') {
				const r = Math.max(0.5, e.n / 10);
				this.burst(e.x, e.y, 0xff8a2b, Math.round(20 * r), 0.1 * r);
				this.burst(e.x, e.y, 0xffe066, Math.round(10 * r), 0.06 * r);
				this.popup(r >= 2.5 ? 'w-nuke' : 'fx-boom', e.x, e.y, 1.6 * r);
				this.ring(e.x, e.y, e.x2 ? r : r + 0.4, 0xffe066, 20, 6, e.x2 === 1);
			} else if (e.k === 'warp') this.burst(e.x, e.y, 0x9775fa, 14, 0.07);
			else if (e.k === 'burn') this.burst(e.x, e.y, 0xff922b, 3, 0.04);
			else if (e.k === 'zap') this.burst(e.x, e.y, 0xfff3a0, 8, 0.09);
			else if (e.k === 'dash' || e.k === 'jump') this.burst(e.x, e.y, 0xe9ecef, 10, 0.06);
			else if (e.k === 'wave') {
				this.ring(e.x, e.y, TUNE.CHARGE_WAVE, 0xffa94d, 14, 6);
				this.burst(e.x, e.y, 0xffd8a8, 4, 0.06);
			} else if (e.k === 'turret') {
				this.muzzle(e.x + DIR_X[e.n]! * 0.6, e.y + DIR_Y[e.n]! * 0.6, e.n, 0.9);
				this.burst(e.x + DIR_X[e.n]! * 0.6, e.y + DIR_Y[e.n]! * 0.6, 0xffd43b, 5, 0.05);
			} else if (e.k === 'rail') {
				this.muzzle(e.x + DIR_X[e.n]! * 0.55, e.y + DIR_Y[e.n]! * 0.55, e.n, 1.8);
				this.streaks.push({ x: e.x, y: e.y, x2: e.x2, y2: e.y2, life: 18 });
			} else if (e.k === 'flame') {
				// Fast enough to reach as far as the flame does (`x2`): a particle covers about 12× its first speed.
				const reach = Math.max(1, e.x2);
				for (let k = 0; k < 6; k++) {
					const spread = (Math.random() - 0.5) * 0.5;
					const a = (e.n / DIRS) * Math.PI * 2 + spread;
					const v = (reach / 12) * (0.6 + Math.random() * 0.45);
					this.particles.push({
						x: e.x + Math.cos(a) * 0.4,
						y: e.y + Math.sin(a) * 0.4,
						vx: Math.cos(a) * v,
						vy: Math.sin(a) * v,
						life: 26,
						max: 26,
						color: Math.random() < 0.5 ? 0xff922b : 0xffd43b,
						size: 7 + Math.random() * 6,
					});
				}
			}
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

	/** The boss goes up piece by piece: blasts all over where its hull was. */
	private bossWreck(x: number, y: number, half: number): void {
		for (let n = 0; n < (half > BOSS_HALF ? 16 : 9); n++) {
			const bx = x + (Math.random() * 2 - 1) * half;
			const by = y + (Math.random() * 2 - 1) * half;
			this.burst(bx, by, 0xff8a2b, 24, 0.16);
			this.burst(bx, by, 0x495057, 12, 0.08);
			this.ring(bx, by, 1.5 + Math.random() * 2, n % 2 ? 0xffe066 : 0xff8a2b, 24 + n * 5, 9);
			this.popup('fx-boom', bx, by, 1.5 + Math.random());
		}
		this.ring(x, y, 6, 0xffffff, 50, 14);
	}

	private muzzle(x: number, y: number, dir: number, size: number): void {
		this.flashes.push({ x, y, dir, life: 7, max: 7, size });
	}

	/**
	 * A hit on tank `tank` for `value`: added to its number still on screen, or a new number. A hit
	 * on the boss's weak point (`weak`) shows larger and orange, so it is plain which hits count.
	 */
	private damage(state: TanksState, tank: number, value: number, weak: boolean): void {
		const live = this.numbers.find((d) => d.tank === tank && d.weak === weak && d.age < DAMAGE_MERGE);
		if (live) {
			live.value += value;
			live.age = 0;
			live.life = DAMAGE_LIFE;
			this.showDamage(live);
			return;
		}
		const t = state.tanks[tank];
		if (!t) return;
		const mine = this.focus.includes(tank);
		const text = new Text({
			text: '',
			style: {
				fontFamily: 'system-ui,sans-serif',
				fontSize: weak ? 44 : 30,
				fontWeight: '900',
				fill: mine ? 0xff6b6b : weak ? 0xff922b : 0xffe066,
				stroke: { color: 0x10141c, width: 6, join: 'round' },
			},
		});
		text.anchor.set(0.5, 1);
		const big = state.bosses.some((b) => b.tank === tank);
		text.position.set((t.x + (big ? (weak ? -0.9 : 0.9) : 0.25)) * PX, (t.y - (big ? 1.9 : 0.75)) * PX);
		this.popupLayer.addChild(text);
		const number = { tank, text, value, age: 0, life: DAMAGE_LIFE, weak };
		this.numbers.push(number);
		this.showDamage(number);
	}

	private coins(state: TanksState, tank: number, value: number, pay: boolean): void {
		const live = this.money.find((m) => m.tank === tank && m.pay === pay && m.age < DAMAGE_MERGE * 3);
		if (live) {
			live.value += value;
			live.age = 0;
			live.life = MONEY_LIFE;
			live.text.text = `${pay ? '−' : '+'}${live.value}`;
			live.box.scale.set(1.3);
			return;
		}
		const t = state.tanks[tank];
		if (!t) return;
		const box = new Container();
		const mark = iconSprite(pay ? 'fx-cashWing' : 'i-coin', pay ? 0.8 : 0.5);
		mark.position.set(0, -0.3 * PX);
		const text = new Text({
			text: `${pay ? '−' : '+'}${value}`,
			style: {
				fontFamily: 'system-ui,sans-serif',
				fontSize: 26,
				fontWeight: '900',
				fill: pay ? 0xff8787 : 0xffd43b,
				stroke: { color: 0x10141c, width: 6, join: 'round' },
			},
		});
		text.anchor.set(0, 0.5);
		text.position.set((pay ? 0.4 : 0.28) * PX, -0.3 * PX);
		box.addChild(mark, text);
		const big = state.bosses.some((b) => b.tank === tank);
		box.position.set((t.x - (big ? 1.2 : 0.55)) * PX, (t.y - (big ? 1.5 : 0.55)) * PX);
		this.popupLayer.addChild(box);
		this.money.push({ tank, box, text, value, age: 0, life: MONEY_LIFE, pay });
	}

	private showDamage(d: DamageNumber): void {
		d.text.text = d.value < 1 ? d.value.toFixed(1) : String(Math.round(d.value));
		d.text.scale.set(1.45);
	}

	private popup(icon: string, x: number, y: number, size: number): void {
		const sprite = iconSprite(icon, size);
		sprite.position.set(x * PX, y * PX);
		this.popupLayer.addChild(sprite);
		this.popups.push({ sprite, life: 40 });
	}

	draw(state: TanksState): void {
		if (!this.built) return;
		this.moveCamera(state);
		this.used.clear();
		this.drawWalls(state);
		this.drawCells(state);
		this.drawFires(state);
		this.drawFrames(state);
		this.drawShrink(state);
		this.drawZap(state);
		this.drawTurrets(state);
		this.drawTanks(state);
		this.drawShots(state);
		this.drawEffects(state);
		for (const [icon, sprites] of this.pool) {
			for (let k = this.used.get(icon) ?? 0; k < sprites.length; k++) sprites[k]!.visible = false;
		}
		this.app.render();
	}

	/** A pooled icon sprite on the tool layer, valid for this frame. */
	private sprite(icon: string, size: number): Sprite {
		const list = this.pool.get(icon) ?? [];
		this.pool.set(icon, list);
		const k = this.used.get(icon) ?? 0;
		this.used.set(icon, k + 1);
		let sprite = list[k];
		if (!sprite) {
			sprite = iconSprite(icon, size);
			list.push(sprite);
			this.toolLayer.addChild(sprite);
		}
		sprite.visible = true;
		sprite.alpha = 1;
		sprite.rotation = 0;
		sprite.setSize(size * PX);
		return sprite;
	}

	private drawCells(state: TanksState): void {
		const pulse = 0.48 + 0.04 * Math.sin(state.tick / 9);
		for (let cell = 0; cell < state.tile.length; cell++) {
			const tile = state.tile[cell]!;
			const sprite = this.tileSprites[cell]!;
			const block = tile in BLOCK_ART;
			const wear = block ? wearStage(tile, state.hp[cell]!) : -1;
			if (tile !== this.shownTile[cell] || wear !== this.shownWear[cell]) {
				if (tile === Tile.gone && this.shownTile[cell]! >= 0) this.blowUp(cell);
				this.shownTile[cell] = tile;
				this.shownWear[cell] = wear;
				sprite.visible = block;
				if (block) {
					sprite.texture = blockTexture(tile, wear);
					sprite.setSize(0.98 * PX);
				}
			}
			const lying = isGround(tile) || tile === Tile.stall ? state.item[cell]! : Item.none;
			const item = this.itemSprites[cell]!;
			if (lying !== this.shownItem[cell]) {
				this.shownItem[cell] = lying;
				item.visible = lying !== Item.none;
				if (item.visible) item.texture = iconTexture(ITEMS[lying]!.icon);
			}
			if (!item.visible) continue;
			if (tile === Tile.stall) {
				item.setSize(0.5 * PX);
				item.y = (Math.floor(cell / this.cnst.w) + 0.4) * PX;
				item.alpha = state.cd[cell]! > 0 ? 0.2 : 1;
			} else {
				item.setSize(pulse * PX);
				// A crown about to vanish from the ground blinks.
				const going = lying === Item.crown && state.crown !== null && state.crown.left < 150;
				item.alpha = going && state.tick % 12 < 5 ? 0.3 : 1;
			}
		}
	}

	/** A cell the shrinking arena takes goes up in fire. */
	private blowUp(cell: number): void {
		const x = (cell % this.cnst.w) + 0.5;
		const y = Math.floor(cell / this.cnst.w) + 0.5;
		this.burst(x, y, 0xff8a2b, 5, 0.09);
		this.burst(x, y, 0x495057, 3, 0.05);
		if ((cell + Math.floor(cell / this.cnst.w)) % 3 === 0) this.popup('fx-boom', x, y, 1.1);
	}

	/**
	 * A frame round every item that is lasting gear — weapon red, special weapon green, tyre blue,
	 * upgrade yellow — breathing between one and three pixels thick on screen.
	 */
	private drawFrames(state: TanksState): void {
		this.gFrames.clear();
		const px = 1 / (this.cam.scale || 1);
		const width = (2 + Math.sin(state.tick * 0.12)) * px;
		for (let cell = 0; cell < this.shownItem.length; cell++) {
			const item = this.shownItem[cell]!;
			if (item === Item.crown) {
				const at = this.itemSprites[cell]!;
				this.gFrames
					.circle(at.x, at.y, (0.36 + 0.05 * Math.sin(state.tick * 0.15)) * PX)
					.fill({ color: 0xffd43b, alpha: 0.22 })
					.stroke({ color: 0xffd43b, width: 3 * px });
				continue;
			}
			const color = item > Item.none ? GEAR_FRAME[gearKind(item)] : 0;
			if (!color) continue;
			const sprite = this.itemSprites[cell]!;
			const half = (state.tile[cell] === Tile.stall ? 0.3 : 0.33) * PX;
			this.gFrames
				.roundRect(sprite.x - half, sprite.y - half, half * 2, half * 2, 8)
				.fill({ color, alpha: 0.16 })
				.stroke({ color, width });
		}
	}

	/** The cells the shrinking arena has taken, and a red warning on the ring that goes next. */
	private drawShrink(state: TanksState): void {
		const { w } = this.cnst;
		const gone = state.shrinking ? state.tile.reduce((n, tile) => n + (tile === Tile.gone ? 1 : 0), 0) : 0;
		if (gone !== this.goneShown) {
			this.goneShown = gone;
			this.gGone.clear();
			for (let cell = 0; cell < state.tile.length; cell++) {
				if (state.tile[cell] !== Tile.gone) continue;
				this.gGone
					.rect((cell % w) * PX - 1, Math.floor(cell / w) * PX - 1, PX + 2, PX + 2)
					.fill({ color: 0x06080c });
			}
		}
		this.gWarn.clear();
		for (const { cell, len, warning, weapon } of state.turretBeams) {
			const x = (cell % w + 0.5) * PX;
			const y = (Math.floor(cell / w) + 0.5) * PX;
			const dir = state.aim[cell]!;
			if (isTool(weapon)) {
				const angle = dir * Math.PI * 2 / DIRS;
				const sweep = Math.PI / 5;
				this.gWarn.arc(x, y, len * PX, angle - sweep, angle + sweep)
					.stroke({ color: 0xffe1a1, width: 5, alpha: 0.82 });
				continue;
			}
			const endX = x + DIR_X[dir]! * len * PX;
			const endY = y + DIR_Y[dir]! * len * PX;
			const color = weapon === Weapon.flame ? 0xff9c42 : 0x54bfff;
			const width = weapon === Weapon.beam ? PX * 0.2 : PX * 0.9;
			this.gWarn.moveTo(x, y).lineTo(endX, endY)
				.stroke({ color: warning ? 0xff4d72 : color, width: warning ? 3 : width, alpha: warning ? 0.65 : 0.5 });
			if (!warning) this.gWarn.moveTo(x, y).lineTo(endX, endY)
				.stroke({ color: 0xe8fcff, width: width * 0.4, alpha: 0.93 });
		}
		for (const zone of state.nukes) {
			const age = state.tick - zone.start;
			const flash = Math.max(0, 1 - age / 18);
			const pulse = 0.5 + 0.5 * Math.cos(age * 0.21);
			const x = zone.x * PX;
			const y = zone.y * PX;
			const r = zone.radius * PX;
			this.gWarn.circle(x, y, r * 1.035).fill({ color: 0xffb63a, alpha: 0.13 + flash * 0.3 });
			this.gWarn.circle(x, y, r).fill({ color: 0xffed9c, alpha: 0.16 + flash * 0.55 + pulse * 0.08 });
			this.gWarn.circle(x, y, r).stroke({ color: 0xfff7bd, width: 3 + flash * 6, alpha: 0.65 + pulse * 0.3 });
		}
		const ring = state.shrinking ? nextRing(this.cnst, state.tick) : -1;
		if (ring < 0) return;
		const left = collapseTick(this.cnst, ring) - state.tick;
		const beat = left < TUNE.SHRINK_WARN ? 0.9 : 0.25;
		const alpha = 0.2 + 0.3 * (0.5 + 0.5 * Math.sin(state.tick * beat));
		for (let cell = 0; cell < state.tile.length; cell++) {
			if (ringOf(this.cnst, cell) !== ring) continue;
			this.gWarn.rect((cell % w) * PX, Math.floor(cell / w) * PX, PX, PX).fill({ color: 0xff2d2d, alpha });
		}
	}

	/** Electric strips: a flicker before they go live, then a crackle along the whole strip. */
	private drawZap(state: TanksState): void {
		this.gZap.clear();
		for (const cell of this.zapCells) {
			const zap = zapState(this.cnst, cell, state.tick);
			if (zap === 0 || (zap === 1 && (state.tick >> 2) % 2 === 0)) continue;
			const x = (cell % this.cnst.w) * PX;
			const y = Math.floor(cell / this.cnst.w) * PX;
			if (zap === 1) {
				this.gZap.rect(x + 4, y + 4, PX - 8, PX - 8).stroke({ color: 0xfff3a0, width: 3, alpha: 0.6 });
				continue;
			}
			this.gZap.rect(x, y, PX, PX).fill({ color: 0x74c0fc, alpha: 0.35 });
			this.gZap.moveTo(x + 4, y + PX / 2);
			for (let k = 1; k <= 6; k++) this.gZap.lineTo(x + 4 + k * 9.5, y + PX / 2 + (Math.random() - 0.5) * 30);
			this.gZap.stroke({ color: 0xffffff, width: 3 });
		}
	}

	private drawTurrets(state: TanksState): void {
		for (const f of this.fixtures) f.view.visible = state.tile[f.cell] === f.tile;
		for (const view of this.turrets) {
			const alive = state.tile[view.cell] === Tile.turret;
			view.root.visible = alive;
			if (!alive) continue;
			view.barrel.rotation = (state.aim[view.cell]! / DIRS) * Math.PI * 2;
			// Its HP, as a bar like a tank's (owner, 2026-12-14).
			const share = Math.max(0, Math.min(1, state.hp[view.cell]! / Math.max(1, TUNE.TURRET_HP)));
			const bw = 0.8 * PX;
			const by = -0.62 * PX;
			view.bar
				.clear()
				.rect(-bw / 2 - 2, by - 2, bw + 4, 12)
				.fill({ color: 0x10141c })
				.rect(-bw / 2, by, bw * share, 8)
				.fill({ color: share > 0.35 ? 0xffa94d : 0xff4d4d });
			// A turret that fires something other than its cannon shows what, on its base.
			const fixed = this.cnst.map.fixedTurrets?.[view.cell];
			const w = fixed ? (ITEMS[state.item[view.cell]!]!.weapon ?? Weapon.cannon) : turretWeapon(state.item[view.cell]!);
			if (w === Weapon.cannon) continue;
			const mark = this.sprite(WEAPONS[w]!.icon, 0.42);
			mark.position.set(
				((view.cell % this.cnst.w) + 0.78) * PX,
				(Math.floor(view.cell / this.cnst.w) + 0.78) * PX
			);
		}
	}

	private drawTanks(state: TanksState): void {
		this.gBeams.clear();
		this.gFists.clear();
		this.drawSights(state);
		this.drawBossSigns(state);
		if (this.weakFlash > 0) this.weakFlash--;
		state.tanks.forEach((t, i) => {
			const view = this.tanks[i]!;
			view.root.visible = t.alive;
			if (!t.alive) return;
			const setup = this.cnst.config.players[i]!;
			const color = SEAT_COLORS[setup.color % SEAT_COLORS.length]!;
			const boss = state.bosses.find((b) => b.tank === i) ?? null;
			const robot = setup.robot === true;
			// How far from its middle the tank's gun ends, and how big it is on screen next to an ordinary one.
			const reach = robot ? EYE_OUT : boss ? MUZZLE : 0.5;
			const bulk = robot ? ROBOT_HALF / 0.34 : boss ? BOSS_HALF / 0.34 : 1;
			// A spiked charge digging in shakes as hard as a hit.
			const digging = t.dashT >= TUNE.CHARGE_FRAMES && TIRES[t.tire]!.dash === 'charge';
			const shake = t.stop > 0 || digging ? HIT_SHAKE * PX : 0;
			view.root.position.set(
				t.x * PX + (Math.random() * 2 - 1) * shake,
				t.y * PX + (Math.random() * 2 - 1) * shake
			);
			view.root.alpha = t.hurt > 0 && t.hurt % 4 < 2 ? 0.45 : 1;
			const flight = boss ? TUNE.BOSS_JUMP_FRAMES : TUNE.HOP_FRAMES;
			const hop = t.air > 0 ? Math.sin((1 - t.air / flight) * Math.PI) : 0;
			// The boss crouches before it leaps.
			const crouch =
				boss?.move === BossMove.jump && t.air === 0 && boss.t < TUNE.BOSS_JUMP_WINDUP
					? 0.12 * (boss.t / TUNE.BOSS_JUMP_WINDUP)
					: 0;
			view.body.scale.set(1 + hop * (boss ? 0.3 : 0.45) - crouch);
			view.body.y = -hop * (boss ? 1.6 : 0.5) * PX;
			view.shadow.visible = t.air > 0 || t.tire === Tire.hover;
			view.hull.rotation = (t.body / DIRS) * Math.PI * 2;
			view.turret.rotation = (t.dir / DIRS) * Math.PI * 2;
			view.flame.visible = t.burn > 0;
			view.crown.visible = state.crown?.wearer === i;
			view.crown.y = (-1.22 + 0.04 * Math.sin(state.tick * 0.12)) * PX;

			if (boss && robot) {
				this.drawRobotBody(view.hull, state, boss, t, color);
				this.drawRobotHead(view.turret, state, boss, color);
				this.drawFists(boss, t);
				if (t.hp < t.maxHp * TUNE.BOSS_RAGE_HP && state.tick % 4 === 0)
					this.burst(t.x + Math.random() * 3 - 1.5, t.y + Math.random() * 3 - 1.5, 0x343a40, 1, 0.03);
			} else if (boss) {
				this.drawBossHull(view.hull, state, boss, color);
				if (t.hp < t.maxHp * TUNE.BOSS_RAGE_HP && state.tick % 5 === 0)
					this.burst(t.x + Math.random() * 2 - 1, t.y + Math.random() * 2 - 1, 0x343a40, 1, 0.03);
			} else if (t.tire !== view.shownTire) {
				view.shownTire = t.tire;
				this.drawHull(view.hull, color, t.tire, setup.grade ?? 0);
				view.tire.texture = iconTexture(TIRES[t.tire]!.icon);
			}
			if (t.weapon !== view.shownWeapon) {
				view.shownWeapon = t.weapon;
				view.weapon.texture = iconTexture(WEAPONS[t.weapon]!.icon);
			}
			if ((t.dashT > 0 || t.haste > 0) && state.tick % 2 === 0) this.burst(t.x, t.y, 0xe9ecef, 1, 0.02);
			if (t.stun > 0 && state.tick % 6 === 0) this.burst(t.x, t.y - 0.3, 0xadb5bd, 1, 0.02);
			const grip = TIRES[t.tire]!.grip;
			const v = Math.hypot(t.vx, t.vy);
			if (
				grip > 0 &&
				v > TIRES[t.tire]!.speed * 0.4 &&
				Math.abs(dirDelta(dirOf(t.vx, t.vy), t.body)) > DRIFT_ANGLE
			) {
				const bx = -DIR_X[t.body]! * 0.35;
				const by = -DIR_Y[t.body]! * 0.35;
				for (const side of [-0.28, 0.28])
					this.burst(t.x + bx - DIR_Y[t.body]! * side, t.y + by + DIR_X[t.body]! * side, 0xced4da, 1, 0.012);
			}

			// One row: HP on the left, armour after it — so the armour is seen to go before the HP does.
			const bw = (robot ? 4.2 : boss ? 2.6 : 0.9) * PX;
			const by = (robot ? -2.8 : boss ? -1.74 : -0.64) * PX;
			const bh = boss ? 12 : 8;
			const hpW = (bw * t.maxHp) / (t.maxHp + t.maxArmor);
			view.bars.clear();
			view.bars.rect(-bw / 2 - 2, by - 2, bw + 4, bh + 4).fill({ color: 0x10141c });
			view.bars
				.rect(-bw / 2, by, (hpW * Math.max(0, t.hp)) / t.maxHp, bh)
				.fill({ color: boss ? 0xff6b6b : 0x5fe07a });
			if (t.maxArmor > 0) {
				view.bars.rect(-bw / 2 + hpW, by, ((bw - hpW) * t.armor) / t.maxArmor, bh).fill({ color: 0xdee2e6 });
				view.bars.rect(-bw / 2 + hpW - 1, by - 2, 2, bh + 4).fill({ color: 0x10141c });
			}

			const ux = DIR_X[t.dir]!;
			const uy = DIR_Y[t.dir]!;
			const x0 = (t.x + ux * reach) * PX;
			const y0 = (t.y + uy * reach) * PX;
			for (const { kind, dir, len } of t.rays) {
				const rx = DIR_X[dir]!;
				const ry = DIR_Y[dir]!;
				const startX = (t.x + rx * reach) * PX;
				const startY = (t.y + ry * reach) * PX;
				const endX = (t.x + rx * len) * PX;
				const endY = (t.y + ry * len) * PX;
				if (kind === 'flame') this.drawFlame(t, dir, len);
				else if (kind === 'beam') {
					this.gBeams
						.moveTo(startX, startY)
						.lineTo(endX, endY)
						.stroke({ color: 0xfff2a8, width: 16, alpha: 0.35 });
					this.gBeams.moveTo(startX, startY).lineTo(endX, endY).stroke({ color: 0xffffff, width: 5 });
				} else {
					const wide = auroraWidth(t) * 0.95;
					this.drawAurora(startX, startY, endX, endY, state.tick, wide * PX);
					this.spray(startX / PX, startY / PX, dir + DIRS / 2, wide);
					this.spray(endX / PX, endY / PX, dir + DIRS / 2, wide);
				}
			}
			if ((boss || robot) && t.pillar > 0) {
				const attack = robot ? state.bosses.find((b) => b.tank === i) : undefined;
				const wide = (attack ? sweepHalf(attack) : TUNE.BOSS_PILLAR_HALF) * 2 * PX;
				this.drawAurora(x0, y0, (t.x + ux * t.pillar) * PX, (t.y + uy * t.pillar) * PX, state.tick, wide);
			} else if (!t.pillar && t.auroraT > 0 && t.special >= 0 && WEAPONS[t.special]!.kind === 'aurora') {
				this.drawGather(x0, y0, t.auroraT / Math.max(1, TUNE.AURORA_WINDUP), state.tick);
			}
			if (t.boost > 0 && (t.boost > 90 || state.tick % 8 < 5)) {
				this.gBeams
					.circle(t.x * PX, t.y * PX, (0.5 + 0.03 * Math.sin(state.tick * 0.4)) * PX)
					.stroke({ color: 0xff6b6b, width: 4, alpha: 0.85 });
			}
			if (t.charge > 0 && t.charger) {
				const full = CHARGED_SHOTS[0]!.frames;
				const giant = t.charge >= CHARGED_SHOTS[1]!.frames;
				const mx = (t.x + ux * 0.3) * PX;
				const my = (t.y + uy * 0.3) * PX;
				const color = giant ? 0xf783ac : 0xffe066;
				const r = giant ? giantRadius(t.charge) * PX : Math.min(9, 9 * t.charge / full);
				const pulse = Math.sin(state.tick * 0.35);
				if (giant) {
					// Keep the exact rim readable over terrain without hiding incoming fire.
					this.gBeams.circle(mx, my, r).fill({ color, alpha: 0.09 })
						.stroke({ color, width: 3, alpha: 0.65 + 0.2 * pulse });
					for (let k = 0; k < 6; k++) {
						const angle = state.tick * 0.04 + k * Math.PI / 3;
						this.gBeams
							.moveTo(mx + Math.cos(angle) * (r - 5), my + Math.sin(angle) * (r - 5))
							.arc(mx, my, r - 5, angle, angle + 0.38)
							.stroke({ color: 0xfff0f6, width: 3, alpha: 0.8 });
					}
				}
				const core = Math.min(r, 14) + pulse;
				this.gBeams.circle(mx, my, core + 6).fill({ color, alpha: 0.32 });
				this.gBeams.circle(mx, my, Math.max(1, core)).fill({ color: giant ? 0xffffff : color });
			}
			// Nothing hurts a tank behind a barrier, or one riding the cart.
			if (t.riding || (t.shield > 0 && (t.shield > 40 || state.tick % 8 < 5))) {
				this.gBeams
					.circle(t.x * PX, t.y * PX, 0.56 * bulk * PX)
					.fill({ color: 0x9ad0ff, alpha: 0.18 })
					.stroke({ color: 0xd0ebff, width: 3, alpha: 0.8 });
			}
			if (t.windup > 0) {
				const tool = WEAPONS[t.windupWith]!;
				const sprite = this.sprite(tool.icon, 0.7);
				const lift = 1 - t.windup / Math.max(1, tool.windup);
				sprite.position.set((t.x - ux * 0.25 * lift) * PX, (t.y - uy * 0.25 * lift) * PX);
				sprite.rotation = -1.2 * lift;
			}
			if (t.swing > 0) {
				const tool = WEAPONS[t.swingWith]!;
				const sprite = this.sprite(tool.icon, 0.7);
				sprite.position.set((t.x + ux * TUNE.MELEE_REACH) * PX, (t.y + uy * TUNE.MELEE_REACH) * PX);
				sprite.rotation = tool.kind === 'drill' ? state.tick * 0.9 : (t.swing - 5) * 0.16;
				if (t.swingWith === Weapon.laserSword) {
					const a = (t.dir / DIRS) * Math.PI * 2;
					this.gBeams
						.arc(
							t.x * PX,
							t.y * PX,
							TUNE.MELEE_REACH * PX,
							a - 0.9 + t.swing * 0.08,
							a + 0.4 + t.swing * 0.08
						)
						.stroke({ color: 0x66d9ff, width: 10, alpha: t.swing / 10 });
				}
			}
		});

		if (state.phase === Phase.play) for (const i of this.focus) this.drawAim(state, i);

		state.carts.forEach((cart, k) => {
			const [x, y] = cartPos(this.cnst, this.cnst.lines[k]!, cart.at);
			this.carts[k]!.position.set(x * PX, y * PX);
		});
	}

	/** A thin line out of the barrel of one of this machine's tanks, to a sight on what the shot would hit. */
	private drawAim(state: TanksState, i: number): void {
		const t = state.tanks[i]!;
		if (!t.alive || this.cnst.config.players[i]!.cpu) return;
		this.drawMark(t, aimMark(state, this.cnst, i));
		// A mortar in the bomb slot: where it would come down, a dashed ring of its own.
		const lob = mortarMark(state, this.cnst, i);
		if (!lob) return;
		const r = WEAPONS[t.bomb]!.splash * PX;
		const color = lob.on === 'tank' ? 0xff4d4d : 0xffa94d;
		for (let k = 0; k < 12; k += 2) {
			const a0 = (k / 12) * Math.PI * 2 + state.tick * 0.02;
			this.gBeams
				.moveTo(lob.x * PX + Math.cos(a0) * r, lob.y * PX + Math.sin(a0) * r)
				.arc(lob.x * PX, lob.y * PX, r, a0, a0 + Math.PI / 6)
				.stroke({ color, width: 2.5, alpha: 0.8 });
		}
	}

	private drawMark(t: TankState, mark: AimMark): void {
		const color = mark.on === 'tank' ? 0xff4d4d : mark.on === 'block' ? 0xffd43b : 0xffffff;
		const x0 = (t.x + DIR_X[t.dir]! * 0.5) * PX;
		const y0 = (t.y + DIR_Y[t.dir]! * 0.5) * PX;
		const x1 = mark.x * PX;
		const y1 = mark.y * PX;
		const r = 0.2 * PX;
		const len = Math.hypot(x1 - x0, y1 - y0);
		if (len > r) {
			const k = (len - r) / len;
			this.gBeams
				.moveTo(x0, y0)
				.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)
				.stroke({ color, width: 1.5, alpha: 0.55 });
		}
		this.gBeams.circle(x1, y1, r).stroke({ color, width: 2.5, alpha: 0.9 });
		for (const [dx, dy] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		] as const) {
			this.gBeams
				.moveTo(x1 + dx * r * 0.45, y1 + dy * r * 0.45)
				.lineTo(x1 + dx * r * 1.45, y1 + dy * r * 1.45)
				.stroke({ color, width: 2.5, alpha: 0.9 });
		}
	}

	/** Light gathering for the super aurora cannon: a great ring closing on the muzzle at (x, y) as `p` goes 0 → 1. */
	private drawGather(x: number, y: number, p: number, tick: number): void {
		const bands = [0xff6b6b, 0xffd43b, 0x69db7c, 0x4dabf7, 0xb197fc];
		const r = (0.25 + 3.2 * (1 - p)) * PX;
		for (let k = 0; k < 3; k++) {
			this.gBeams.circle(x, y, r * (1 + k * 0.22)).stroke({
				color: bands[(k + Math.floor(tick / 3)) % bands.length]!,
				width: 6 - k * 1.5,
				alpha: (0.35 + 0.6 * p) * (1 - k * 0.25),
			});
		}
		this.gBeams.circle(x, y, (0.08 + 0.22 * p) * PX).fill({ color: 0xffffff, alpha: 0.6 + 0.4 * p });
		for (let n = 0; n < 2; n++) {
			const a = Math.random() * Math.PI * 2;
			const d = r / PX;
			this.particles.push({
				x: x / PX + Math.cos(a) * d,
				y: y / PX + Math.sin(a) * d,
				vx: -Math.cos(a) * d * 0.09,
				vy: -Math.sin(a) * d * 0.09,
				life: 16,
				max: 16,
				color: bands[Math.floor(Math.random() * bands.length)]!,
				size: 4,
			});
		}
	}

	/**
	 * Light thrown out like water bursting at (x, y): a fan of drops round heading `back`, the
	 * widest `wide` tiles across, white and the aurora's colours.
	 */
	private spray(x: number, y: number, back: number, wide: number): void {
		const colors = [0xffffff, 0xffffff, 0xd0f4ff, 0xffd43b, 0xb197fc, 0x69db7c];
		const along = ((back % DIRS) / DIRS) * Math.PI * 2;
		for (let n = 0; n < 5; n++) {
			const a = along + (Math.random() * 2 - 1) * 1.25;
			const v = 0.05 + Math.random() * 0.11;
			const max = 10 + Math.random() * 12;
			const side = (Math.random() * 2 - 1) * wide * 0.4;
			this.particles.push({
				x: x - Math.sin(along) * side,
				y: y + Math.cos(along) * side,
				vx: Math.cos(a) * v,
				vy: Math.sin(a) * v,
				life: max,
				max,
				color: colors[Math.floor(Math.random() * colors.length)]!,
				size: 3 + Math.random() * 5,
			});
		}
	}

	/** The aurora's pillar, `width` pixels across: bands of colour that ripple along it, round a white-hot core. */
	private drawAurora(x0: number, y0: number, x1: number, y1: number, tick: number, width: number): void {
		const bands = [0xff6b6b, 0xffd43b, 0x69db7c, 0x4dabf7, 0xb197fc];
		const wide = width * (1 + 0.08 * Math.sin(tick * 0.5));
		for (let k = 0; k < bands.length; k++) {
			const color = bands[(k + Math.floor(tick / 4)) % bands.length]!;
			this.gBeams
				.moveTo(x0, y0)
				.lineTo(x1, y1)
				.stroke({ color, width: wide * (1 - k / bands.length), alpha: 0.35 });
		}
		this.gBeams
			.moveTo(x0, y0)
			.lineTo(x1, y1)
			.stroke({ color: 0xffffff, width: width * 0.23 });
	}

	private drawShots(state: TanksState): void {
		this.gShots.clear();
		for (const b of state.bullets) {
			const x = b.x * PX;
			const y = b.y * PX;
			if (b.kind === BulletKind.bomb) {
				const urgency = 1 - b.life / TUNE.BOMB_FUSE_FRAMES;
				this.sprite('w-bomb', 0.6 + 0.12 * Math.sin(b.life * (0.2 + urgency * 0.6))).position.set(x, y);
			} else if (b.kind === BulletKind.c4) {
				this.gShots
					.roundRect(x - 14, y - 10, 28, 20, 4)
					.fill({ color: 0xe9d8a6 })
					.stroke({ color: 0x10141c, width: 3 });
				this.gShots.rect(x - 9, y - 4, 18, 8).fill({ color: 0x5c4b2a });
				if (state.tick % 40 < 20) this.gShots.circle(x + 9, y - 9, 4).fill({ color: 0xff2020 });
			} else if (b.kind === BulletKind.lob) {
				// A bomb a boss throws: up out of its back and down where it will tick.
				const p = 1 - b.life / Math.max(1, TUNE.BOSS_BOMB_FLIGHT);
				const lift = Math.sin(p * Math.PI) * 2.2 * PX;
				this.gShots
					.ellipse(x, y, 12 * (0.5 + p * 0.5), 6 * (0.5 + p * 0.5))
					.fill({ color: 0x000000, alpha: 0.35 });
				const sprite = this.sprite('w-bomb', 0.6 + 0.25 * Math.sin(p * Math.PI));
				sprite.position.set(x, y - lift);
				sprite.rotation = p * Math.PI * 3;
			} else if (b.kind === BulletKind.mortar) {
				const p = 1 - b.life / TUNE.MORTAR_FLIGHT;
				const lift = Math.sin(p * Math.PI) * 1.4 * PX;
				this.gShots.ellipse(x, y, 10, 5).fill({ color: 0x000000, alpha: 0.35 });
				this.gShots
					.circle(x, y - lift, 9)
					.fill({ color: 0x343a40 })
					.stroke({ color: 0x10141c, width: 3 });
			} else if (b.kind === BulletKind.charged) {
				this.gShots.circle(x, y, 15).fill({ color: 0xffe066, alpha: 0.35 });
				this.gShots.circle(x, y, 9).fill({ color: 0xfff3bf });
			} else if (b.kind === BulletKind.giant) {
				const pulse = 1 + 0.12 * Math.sin(state.tick * 0.7);
				const radius = b.radius! * PX;
				this.gShots.circle(x, y, radius * 1.25 * pulse).fill({ color: 0xf783ac, alpha: 0.3 });
				this.gShots.circle(x, y, radius).fill({ color: 0xf06595, alpha: 0.7 }).stroke({ color: 0xffffff, width: 6 });
				this.gShots.circle(x, y, 13.5).fill({ color: 0xffffff });
			} else if (b.weapon === Weapon.missile && (b.owner >= 0 || b.fixedTurret !== undefined)) {
				const sprite = this.sprite('w-missile', 0.5);
				sprite.position.set(x, y);
				sprite.rotation = (b.dir / DIRS) * Math.PI * 2 + Math.PI / 4;
			} else if ((b.weapon === Weapon.rockets || b.weapon === Weapon.rocket) && (b.owner >= 0 || b.fixedTurret !== undefined)) {
				const a = Math.atan2(b.vy, b.vx);
				const ux = Math.cos(a);
				const uy = Math.sin(a);
				this.gShots
					.moveTo(x - ux * 22, y - uy * 22)
					.lineTo(x - ux * 6, y - uy * 6)
					.stroke({ color: 0xffa94d, width: 7, alpha: 0.75 });
				this.gShots
					.moveTo(x - ux * 8, y - uy * 8)
					.lineTo(x + ux * 9, y + uy * 9)
					.stroke({ color: 0xdee2e6, width: 7 });
				this.gShots.circle(x + ux * 9, y + uy * 9, 3.5).fill({ color: 0xe03131 });
			} else if (b.weapon === Weapon.money && (b.owner >= 0 || b.fixedTurret !== undefined)) {
				const sprite = this.sprite('i-coin', 0.42);
				sprite.position.set(x, y);
				sprite.scale.x *= Math.cos(state.tick * 0.5);
			} else if (b.weapon === Weapon.nuke) {
				const sprite = this.sprite('w-nuke', 0.55);
				sprite.position.set(x, y);
				sprite.rotation = state.tick * 0.15;
			} else {
				const color =
					b.owner < 0
						? 0xc92a2a
						: SEAT_COLORS[this.cnst.config.players[b.owner]!.color % SEAT_COLORS.length]!;
				this.gShots.circle(x, y, 7).fill({ color: 0x10141c });
				this.gShots.circle(x, y, 5).fill({ color });
			}
		}
	}

	private drawEffects(state: TanksState): void {
		this.coinFlights = this.coinFlights.filter((coin) => {
			const tank = state.tanks[coin.tank]!;
			const progress = ++coin.age / coin.duration;
			if (progress >= 1) {
				coin.sprite.destroy();
				return false;
			}
			const t = progress * progress;
			coin.sprite.position.set(
				(coin.fromX + (tank.x - coin.fromX) * t) * PX,
				(coin.fromY + (tank.y - coin.fromY) * t - Math.sin(progress * Math.PI) * 0.8) * PX
			);
			return true;
		});
		this.gParticles.clear();
		this.streaks = this.streaks.filter((s) => {
			s.life--;
			const a = s.life / 18;
			this.gParticles
				.moveTo(s.x * PX, s.y * PX)
				.lineTo(s.x2 * PX, s.y2 * PX)
				.stroke({ color: 0x74c0fc, width: 18 * a, alpha: 0.5 * a });
			this.gParticles
				.moveTo(s.x * PX, s.y * PX)
				.lineTo(s.x2 * PX, s.y2 * PX)
				.stroke({ color: 0xffffff, width: 5 * a });
			return s.life > 0;
		});
		this.flashes = this.flashes.filter((f) => {
			const p = f.life / f.max;
			const ux = DIR_X[f.dir]!;
			const uy = DIR_Y[f.dir]!;
			const x = f.x * PX;
			const y = f.y * PX;
			const len = 0.8 * PX * f.size * (0.55 + 0.45 * p);
			const wide = 0.26 * PX * f.size * (0.4 + 0.6 * p);
			for (const [scale, color] of [
				[1, 0xff922b],
				[0.62, 0xffe066],
				[0.3, 0xffffff],
			] as const) {
				this.gParticles
					.moveTo(x - uy * wide * scale, y + ux * wide * scale)
					.lineTo(x + ux * len * scale, y + uy * len * scale)
					.lineTo(x + uy * wide * scale, y - ux * wide * scale)
					.closePath()
					.fill({ color, alpha: Math.min(1, p * 1.4) });
				this.gParticles.circle(x, y, wide * scale * 1.15).fill({ color, alpha: Math.min(1, p * 1.4) });
			}
			f.life--;
			return f.life > 0;
		});
		this.money = this.money.filter((m) => {
			m.age++;
			m.life--;
			m.box.y -= 0.7;
			const s = m.box.scale.x;
			m.box.scale.set(Math.max(1, s - (s - 1) * 0.2));
			m.box.alpha = Math.min(1, m.life / 14);
			if (m.life > 0) return true;
			m.box.destroy({ children: true });
			return false;
		});
		this.numbers = this.numbers.filter((d) => {
			d.age++;
			d.life--;
			d.text.y -= 0.9;
			const s = d.text.scale.x;
			d.text.scale.set(Math.max(1, s - (s - 1) * 0.25));
			d.text.alpha = Math.min(1, d.life / 14);
			if (d.life > 0) return true;
			d.text.destroy();
			return false;
		});
		this.discharges = this.discharges.filter((d) => {
			const p = d.age++ / 18;
			this.gParticles.circle(d.x * PX, d.y * PX, d.radius * PX * (1 + 0.35 * p))
				.fill({ color: d.color, alpha: 0.45 * (1 - p) ** 2 })
				.stroke({ color: 0xffffff, width: 5 * (1 - p), alpha: 0.85 * (1 - p) });
			return d.age < 18;
		});
		this.rings = this.rings.filter((r) => {
			r.life--;
			const p = 1 - r.life / r.max;
			const extent = (r.square ? 0.2 + p * (r.r - 0.2) : 0.2 + p * r.r) * PX;
			if (r.square) this.gParticles.rect(r.x * PX - extent, r.y * PX - extent, extent * 2, extent * 2);
			else this.gParticles.circle(r.x * PX, r.y * PX, extent);
			this.gParticles.stroke({ color: r.color, width: r.width * (1 - p) + 1, alpha: 1 - p });
			return r.life > 0;
		});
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

	private disposed = false;

	destroy(): void {
		this.disposed = true;
		void this.ready
			.finally(() => {
				if (this.app.renderer) this.app.destroy(true, { children: true });
			})
			.catch((error) => console.error('[renderer]', error));
	}
}
