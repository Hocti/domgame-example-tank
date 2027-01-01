// The level editor: a grid to draw on and a palette of brushes.
//
// It holds no `domgameui` controls — the grid has its own cursor, moved like any menu cursor, so
// the whole editor works on a pad alone: the d-pad moves, confirm paints (hold it and move to
// draw a line), cancel erases, the shoulder buttons pick the brush, `info` the kind of brush, and
// escape opens the menu with everything else. A mouse or a finger paints by pressing cells and
// picks brushes by pressing them. Every change is saved as it is made.
import { register, html, UIMaster } from 'domgameui';
import { CANCEL, PAUSE, YES, pressing, tap, tapOrRepeat, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { ITEMS, Item, MADE_ITEMS, WEAPONS, Weapon, itemKey, itemOfKey, weaponItem } from '../game/items';
import {
	LEVEL_TILES,
	SPAWN_CHARS,
	enemyAt,
	eraseWalls,
	levelCells,
	isPlayerStart,
	orderedTeleporters,
	paintEnemy,
	paintFixedTurret,
	paintItem,
	paintTile,
	setWall,
	type LevelDef,
	type WallSide,
} from '../game/levels';
import { seatCss } from '../game/palette';
import { Wall } from '../game/types';
import { loadLevel, saveLevel } from '../store/levels';
import { EditorTurretPanel } from './EditorTurretPanel';
import { EditorEnemyPanel } from './EditorEnemyPanel';
import { CELL_COLORS, CELL_ICONS, CELL_NAMES, SPAWN_SEAT } from './cellLook';
import { AnimScreen } from './transitions';
import '../components';

type Brush = {
	/** Its picture, an icon of `assets/icons/` — or, for a start corner, its number. */
	icon?: string;
	label?: string;
	/** Untranslated. */
	name: string;
	color?: string;
	editEnemy?: boolean;
	editTurret?: boolean;
	group?: string;
	paint: (level: LevelDef, cell: number) => void;
	erase: (level: LevelDef, cell: number) => void;
};

const WALL_SIDES: readonly { side: WallSide; icon: string; name: string }[] = [
	{ side: 'top', icon: 'ui-up', name: t2('Wall on the top edge') },
	{ side: 'left', icon: 'ui-left', name: t2('Wall on the left edge') },
	{ side: 'bottom', icon: 'ui-down', name: t2('Wall on the bottom edge') },
	{ side: 'right', icon: 'ui-right', name: t2('Wall on the right edge') },
];

const WALL_ERASER: Brush = {
	icon: 'ui-trash',
	name: t2('Delete all walls around this cell'),
	paint: eraseWalls,
	erase: eraseWalls,
};

const clearTile = (level: LevelDef, cell: number): void => paintTile(level, cell, '.');
const clearItem = (level: LevelDef, cell: number): void => { level.items[cell] = ''; };

const ITEM_GROUPS = [
	{ name: t2('Currency'), has: (k: number) => ITEMS[k]!.money > 0 },
	{ name: t2('Recovery'), has: (k: number) => k === Item.heart || k === Item.battery },
	{ name: t2('Temporary boosts'), has: (k: number) => ITEMS[k]!.frames > 0 },
	{ name: t2('Upgrades'), has: (k: number) => [Item.regenUp, Item.mpUp, Item.hpUp, Item.cannonUp, Item.atkUp, Item.armorUp].some((id) => id === k) },
	{ name: t2('Weapons'), has: (k: number) => WEAPONS[ITEMS[k]!.weapon ?? -1]?.slot === 'attack' },
	{ name: t2('Special weapons'), has: (k: number) => WEAPONS[ITEMS[k]!.weapon ?? -1]?.slot === 'special' },
	{ name: t2('Bombs'), has: (k: number) => WEAPONS[ITEMS[k]!.weapon ?? -1]?.slot === 'bomb' },
	{ name: t2('Melee weapons'), has: (k: number) => WEAPONS[ITEMS[k]!.weapon ?? -1]?.slot === 'melee' },
	{ name: t2('Tyres'), has: (k: number) => ITEMS[k]!.tire !== undefined },
	{ name: t2('Other items'), has: () => true },
];
function itemBrushes(): Brush[] {
const groupedItems = ITEM_GROUPS.map((): Brush[] => []);
ITEMS.forEach((item, k) => {
	if (k === Item.none || MADE_ITEMS.includes(k)) return;
	const group = ITEM_GROUPS.findIndex(({ has }) => has(k));
	groupedItems[group]!.push({
		icon: item.icon,
		name: item.name,
		group: ITEM_GROUPS[group]!.name,
		paint: (level, cell) => paintItem(level, cell, itemKey(k)),
		erase: clearItem,
	});
});
return [{ name: t2('Clear item'), icon: 'ui-trash', paint: clearItem, erase: clearItem }, ...groupedItems.flat()];
}

/** The palette: each kind of brush, and the brushes of that kind. */
const makeKinds = (): readonly { name: string; brushes: readonly Brush[] }[] => [
	{
		name: t2('Terrain'),
		brushes: [...LEVEL_TILES.map((ch): Brush => ({
			icon: CELL_ICONS[ch],
			name: CELL_NAMES[ch]!,
			color: CELL_COLORS[ch],
			editEnemy: ch === 'E',
			paint: (level, cell) => paintTile(level, cell, ch),
			erase: clearTile,
		})), { name: t2('Fixed turret'), icon: 'o-fixedTurret', editTurret: true,
			paint: () => {}, erase: clearTile }],
	},
	{
		name: t2('Items'),
		brushes: itemBrushes(),
	},
	{
		name: t2('Walls'),
		brushes: [...WALL_SIDES.map(({ side, icon, name }): Brush => ({
			icon,
			name,
			paint: (level, cell) => setWall(level, cell, side, true),
			erase: (level, cell) => setWall(level, cell, side, false),
		})), WALL_ERASER],
	},
	{
		name: t2('Start corners'),
		brushes: SPAWN_CHARS.map((ch, k) => ({
			label: ch,
			name: t2('Move this start corner here'),
			color: seatCss(SPAWN_SEAT[k]!),
			paint: (level, cell) => paintTile(level, cell, ch),
			erase: () => {},
		})),
	},
];

export class EditorScreen extends AnimScreen {
	static readonly tag = 'app-editor';
	static suspendOnExit = false;

	levelId = '';
	level!: LevelDef;
	private cursor = 0;
	private kind = 0;
	/** The brush last used of each kind. */
	private kinds = makeKinds();
	private picked = this.kinds.map(() => 0);
	/** The pointer button a drag across the grid is painting with, or −1. */
	private dragging = -1;

	connectedCallback(): void {
		const level = loadLevel(this.levelId);
		if (!level) {
			nav.toLevels();
			return;
		}
		this.level = level;
		this.cursor = Math.floor(level.h / 2) * level.w + Math.floor(level.w / 2);
		super.connectedCallback();
	}

	getHints() {
		return [
			{ action: 'confirm' as const, label: t2('Paint') },
			{ action: 'cancel' as const, label: t2('Erase') },
			{ action: ['prevTab', 'nextTab'] as ('prevTab' | 'nextTab')[], label: t2('Brush') },
			{ action: 'info' as const, label: t2('Kind of brush') },
			{ action: 'escape' as const, label: t2('Menu') },
		];
	}

	captureInput(ip: Input): boolean {
		if (!this.level) return true;
		if (PAUSE(ip)) {
			this.openMenu();
			return true;
		}
		const dx = Number(tapOrRepeat(ip, 'right', false)) - Number(tapOrRepeat(ip, 'left', false));
		const dy = Number(tapOrRepeat(ip, 'down', false)) - Number(tapOrRepeat(ip, 'up', false));
		if (dx || dy) {
			const x = Math.max(0, Math.min(this.level.w - 1, (this.cursor % this.level.w) + dx));
			const y = Math.max(0, Math.min(this.level.h - 1, Math.floor(this.cursor / this.level.w) + dy));
			this.cursor = y * this.level.w + x;
			if (pressing(ip, 'confirm')) this.apply('paint', true);
			else if (pressing(ip, 'cancel')) this.apply('erase');
			else this.requestUpdate();
		} else if (YES(ip)) this.apply('paint');
		else if (CANCEL(ip)) this.apply('erase');
		else if (tapOrRepeat(ip, 'nextTab', false)) this.pick(this.kind, this.picked[this.kind]! + 1);
		else if (tapOrRepeat(ip, 'prevTab', false)) this.pick(this.kind, this.picked[this.kind]! - 1);
		else if (tap(ip, 'info', false)) this.pick(this.kind + 1);
		return true;
	}

	private brush(): Brush {
		return this.kinds[this.kind]!.brushes[this.picked[this.kind]!]!;
	}

	/** Choose a brush; −1 keeps the one last used of that kind. Both wrap round. */
	private pick(kind: number, brush?: number): void {
		this.kind = (kind + this.kinds.length) % this.kinds.length;
		const count = this.kinds[this.kind]!.brushes.length;
		if (brush !== undefined) this.picked[this.kind] = (brush + count) % count;
		sfx('select');
		this.requestUpdate();
	}

	private apply(what: 'paint' | 'erase', dragging = false): void {
		const brush = this.brush();
		if (what === 'paint' && (brush.editEnemy || brush.editTurret)) {
			const cell = this.cursor;
			const ch = this.level.rows[Math.floor(cell / this.level.w)]![cell % this.level.w]!;
			this.requestUpdate();
			if (dragging || isPlayerStart(ch)) return;
			this.dragging = -1;
			if (brush.editTurret) {
				const oldWeapon = ITEMS[itemOfKey(this.level.items[cell] ?? '')]!.weapon ?? Weapon.cannon;
				void EditorTurretPanel.edit(this.level.fixedTurrets?.[cell], oldWeapon, (turret, weapon) => {
					paintFixedTurret(this.level, cell, turret);
					if (weapon !== oldWeapon) paintItem(this.level, cell, weapon === Weapon.cannon ? '' : itemKey(weaponItem(weapon)));
					this.changed();
				});
				return;
			}
			void EditorEnemyPanel.edit(enemyAt(this.level, cell), this.level, cell, (foe) => {
				paintEnemy(this.level, cell, foe);
				this.changed();
			});
			return;
		}
		brush[what](this.level, this.cursor);
		if (what === 'paint' && brush.icon === 'o-turret' && this.level.fixedTurrets)
			delete this.level.fixedTurrets[this.cursor];
		this.changed();
	}

	/** The level was changed, here or from the menu: keep it, and show it. */
	changed(): void {
		this.cursor = Math.min(this.cursor, this.level.w * this.level.h - 1);
		saveLevel(this.level);
		this.requestUpdate();
	}

	private openMenu = (): void => {
		const panel = document.createElement('app-editor-menu');
		Object.assign(panel, { editor: this });
		void UIMaster.instance.showPanel(panel as never);
	};

	//pointer=======================================================================

	private cellOf(e: PointerEvent): number {
		const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('[data-cell]');
		return el ? Number((el as HTMLElement).dataset.cell) : -1;
	}

	/** The left button (or a finger) paints; the right button erases. */
	private onDown = (e: PointerEvent): void => {
		const cell = this.cellOf(e);
		if (cell < 0) return;
		this.dragging = e.button === 2 ? 2 : 0;
		this.cursor = cell;
		this.apply(this.dragging === 2 ? 'erase' : 'paint');
	};

	private onMove = (e: PointerEvent): void => {
		const cell = this.dragging < 0 ? -1 : this.cellOf(e);
		if (cell < 0 || cell === this.cursor) return;
		this.cursor = cell;
		this.apply(this.dragging === 2 ? 'erase' : 'paint', true);
	};

	private onUp = (): void => {
		this.dragging = -1;
	};

	//drawing=======================================================================

	private renderCell(ch: string, cell: number) {
		const level = this.level;
		const item = ITEMS[itemOfKey(level.items[cell]!)]!.icon;
		const spawn = isPlayerStart(ch);
		const foe = ch === 'E' ? enemyAt(level, cell) : undefined;
		const fixed = ch === '@' ? level.fixedTurrets?.[cell] : undefined;
		const cellIcon = fixed ? 'o-fixedTurret' : foe?.boss || foe?.robot ? 'ui-boss' : CELL_ICONS[ch];
		const walls = level.walls[cell]!;
		// Edge walls are laid over the cell, on the line it shares with its neighbour.
		const edge = 'pointer-events-none absolute z-10 rounded bg-[#0b0d10]';
		return html`<div
			data-cell=${cell}
			class="relative grid place-items-center leading-none"
			style="background:${CELL_COLORS[ch] ?? CELL_COLORS['.']}"
		>
			${walls & Wall.north ? html`<span class="${edge} -left-[0.08em] -right-[0.08em] -top-[0.08em] h-[0.16em]"></span>` : ''}
			${walls & Wall.west ? html`<span class="${edge} -bottom-[0.08em] -left-[0.08em] -top-[0.08em] w-[0.16em]"></span>` : ''}
			${
				spawn
					? html`<span
							class="grid h-[78%] w-[78%] place-items-center rounded-full text-[0.5em] font-black text-black"
							style="background:${seatCss(SPAWN_SEAT[Number(ch) - 1]!)}"
							>${ch}</span
						>`
					: html`<span class="text-[0.72em]">${cellIcon ? icon(cellIcon) : ''}</span>`
			}
			${fixed ? html`<span class="pointer-events-none absolute left-0 top-0 text-[0.42em] text-white"
				style="transform:rotate(${fixed.dir * 360 / 256}deg)">${icon('ui-right')}</span>` : ''}
			${item ? html`<span class="absolute bottom-0 right-0 text-[0.42em] drop-shadow-[0_0_2px_#000]">${icon(item)}</span>` : ''}
			${cell === this.cursor ? html`<span class="pointer-events-none absolute inset-0 ring-4 ring-inset ring-accent"></span>` : ''}
		</div>`;
	}

	private renderTeleportRoutes(cells: string[], size: number) {
		const { w } = this.level;
		const pads = orderedTeleporters(this.level, cells);
		if (pads.length < 2) return '';
		return pads.map((from, i) => {
			const to = pads[(i + 1) % pads.length]!;
			const x = from % w;
			const y = Math.floor(from / w);
			const dx = (to % w) - x;
			const dy = Math.floor(to / w) - y;
			const angle = Math.atan2(dy, dx);
			const length = Math.hypot(dx, dy);
			const pitch = `(${size}rem + 1px)`;
			// Parallel arrows stay apart when the two endpoints lead to one another.
			return html`<div class="pointer-events-none absolute z-20 h-0 origin-left"
				style="left:calc(${pitch} * ${x} + ${size / 2}rem);top:calc(${pitch} * ${y} + ${size / 2}rem);transform:rotate(${angle}rad)">
				<span class="absolute block rounded bg-white shadow-[0_0_2px_1px_#381468]"
					style="height:0.055em;top:0.13em;left:0.33em;width:calc(${pitch} * ${length} - 0.65em)">
					<span class="absolute right-0 top-1/2 h-0 w-0 -translate-y-1/2 border-y-[0.13em] border-l-[0.2em] border-y-transparent border-l-white"></span>
				</span>
			</div>`;
		});
	}

	private renderPalette() {
		const brush = this.brush();
		// No taller than the screen: the brushes scroll, and the one picked is kept in view (`updated`).
		return html`<div class="flex max-h-[calc(100%-1rem)] w-[24rem] flex-col gap-2 rounded-xl bg-black/50 p-3">
			<div class="shrink-0 truncate text-[1.2rem] font-black">${this.level.name}</div>
			<div class="grid shrink-0 grid-cols-2 gap-1">
				${this.kinds.map(
					(kind, k) =>
						html`<button
							type="button"
							class="cursor-pointer rounded-lg border px-2 py-1 text-[0.9rem] font-bold ${k === this.kind ? 'border-accent bg-accent text-black' : 'border-white/20 bg-white/5 text-white/80 hover:bg-white/15'}"
							@click=${() => this.pick(k)}
						>
							${t(kind.name)}
						</button>`
				)}
			</div>
			<div class="brushes flex min-h-0 flex-wrap content-start gap-1 overflow-y-auto p-1">
				${this.kinds[this.kind]!.brushes.map(
					(b, k, brushes) =>
						html`${b.group && b.group !== brushes[k - 1]?.group
							? html`<div class="mt-1 w-full text-sm font-bold text-white/85">${t(b.group)}</div>` : ''}
						<button
							type="button"
							title=${t(b.name)}
							class="grid h-[2.9rem] w-[2.9rem] shrink-0 cursor-pointer place-items-center rounded-md text-[1.5rem] leading-none ${k === this.picked[this.kind] ? 'picked ring-4 ring-accent' : 'ring-1 ring-white/20 hover:ring-white/60'}"
							style="background:${b.color ?? 'rgba(255,255,255,.08)'}"
							@click=${() => this.pick(this.kind, k)}
						>
							${b.icon ? icon(b.icon) : b.label}
						</button>`
				)}
			</div>
			<div class="min-h-[2.6rem] shrink-0 text-[0.95rem] leading-snug text-white/85">
				${brush.icon ? icon(brush.icon) : brush.label} ${t(brush.name)}
			</div>
			<button
				type="button"
				class="shrink-0 cursor-pointer rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-[1.1rem] font-bold hover:bg-white/20"
				@click=${this.openMenu}
			>
				${icon('ui-menu')} ${t('Menu')}
			</button>
		</div>`;
	}

	protected updated(): void {
		this.querySelector('.brushes .picked')?.scrollIntoView({ block: 'nearest' });
	}

	render() {
		if (!this.level) return html``;
		const { w, h } = this.level;
		// The grid takes what the palette leaves of a 16:9 screen, in whole cells.
		const size = Math.min(76 / w, 48 / h);
		const cells = levelCells(this.level);
		return html`<div class="absolute inset-0 flex items-start justify-center gap-4 px-4 pt-4">
			${this.renderPalette()}
			<div
				class="relative grid touch-none select-none gap-px bg-black/70 p-1"
				style="grid-template-columns:repeat(${w},${size}rem);grid-auto-rows:${size}rem;font-size:${size}rem"
				@pointerdown=${this.onDown}
				@pointermove=${this.onMove}
				@pointerup=${this.onUp}
				@pointercancel=${this.onUp}
				@pointerleave=${this.onUp}
				@contextmenu=${(e: Event) => e.preventDefault()}
			>
				${cells.map((ch, cell) => this.renderCell(ch, cell))}
				<div aria-hidden="true" class="pointer-events-none absolute inset-1">
					${this.renderTeleportRoutes(cells, size)}
				</div>
			</div>
		</div>`;
	}
}
register(EditorScreen);
