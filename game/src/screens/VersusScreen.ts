// Versus setup: pick a map, a time limit and who sits in each of the four corners.
//
// One cursor drives the whole screen, so a seat is given a controller by choosing it from the
// row's list rather than by pressing a button on it.
import { register, html } from 'domgameui';
import { ControlWrap, ControllerId, GamepadMaster, NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { generateMap } from '../game/mapgen';
import { levelMap, type LevelDef } from '../game/levels';
import { RECIPES, getRecipe, type MapDef } from '../game/maps';
import { versusConfig, versusProblem } from '../game/matchSetup';
import { seatCss } from '../game/palette';
import { levelShelves } from '../store/levels';
import { settings, type SeatChoice } from '../store/settings';
import { touchControlsOn } from '../components/TouchControls';
import { CELL_COLORS, SPAWN_SEAT } from './cellLook';
import { AnimScreen } from './transitions';
import '../components';

const TIME_LIMITS = [0, 120, 180, 300];
const LIVES = [1, 2, 3];
const CPU_NAMES = [t2('CPU · Easy'), t2('CPU · Normal'), t2('CPU · Hard')];
type Option = { label: string; choice: SeatChoice };

/** A level's row in a list. Numbered, because two levels may share a name and a selector's values must differ. */
function levelLabel(level: LevelDef, k: number): string {
	return `${k + 1}. ${level.name.replaceAll(',', ' ')}`;
}

function sameChoice(a: SeatChoice, b: SeatChoice): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

export class VersusScreen extends AnimScreen {
	static readonly tag = 'app-versus';
	static suspendOnExit = false;

	/** A saved id from an older version may name a map that no longer exists. */
	private mapId = RECIPES.some((r) => r.id === settings.get().versus.mapId)
		? settings.get().versus.mapId
		: RECIPES[0]!.id;
	/** 0 = arenas generated from the recipes; k = the k-th shelf of drawn levels. */
	private shelf = 0;
	private levelId = '';
	private timeLimitSec = settings.get().versus.timeLimitSec;
	private lives = LIVES.includes(settings.get().versus.lives) ? settings.get().versus.lives : 1;
	private seats: SeatChoice[] = [];
	private onPads = () => this.requestUpdate();

	connectedCallback(): void {
		const saved = settings.get().versus.seats;
		const options = this.seatOptions();
		this.seats = [0, 1, 2, 3].map((i) => {
			const seat = saved[i] ?? { kind: 'off' as const };
			return options.some((o) => sameChoice(o.choice, seat)) ? seat : { kind: 'off' as const };
		});
		// The players set up in Settings › Controls take the first seats; without them, whoever
		// opened this screen takes the first one.
		const offered = (c: number) => options.some((o) => sameChoice(o.choice, { kind: 'pad', controllerIndex: c }));
		const local = settings.get().controls.players.filter((c) => c >= 0 && offered(c));
		const humans = local.length ? local : [touchControlsOn() ? ControllerId.VIRTUAL : nav.mainController()];
		const taken: SeatChoice[] = humans.map((controllerIndex) => ({ kind: 'pad', controllerIndex }));
		this.seats = this.seats.map((seat, i) =>
			i < taken.length ? taken[i]! : taken.some((p) => sameChoice(p, seat)) ? { kind: 'off' } : seat
		);
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.onPads);
		pads.addListener('remove', this.onPads);
		super.connectedCallback();
	}

	disconnectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.onPads);
		pads.removeListener('remove', this.onPads);
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			nav.toMenu();
			return true;
		}
		return super.captureInput(ip);
	}

	/** Every answer a seat row offers. Labels are unique and comma-free: they are the selector's values. */
	private seatOptions(): Option[] {
		const cw = ControlWrap.getInstance();
		const options: Option[] = [{ label: t('Empty'), choice: { kind: 'off' } }];
		CPU_NAMES.forEach((name, k) => options.push({ label: t(name), choice: { kind: 'cpu', level: k + 1 } }));
		if (touchControlsOn())
			options.push({ label: t('Touch screen'), choice: { kind: 'pad', controllerIndex: ControllerId.VIRTUAL } });
		let pad = 0;
		for (const index of cw.getIndexs()) {
			if (ControllerId.isKeyboard(index)) {
				options.push({
					label: t('Keyboard {{n}}', { n: index + 1 }),
					choice: { kind: 'pad', controllerIndex: index },
				});
			} else if (ControllerId.isGamepad(index)) {
				options.push({
					label: t('Gamepad {{n}}', { n: ++pad }),
					choice: { kind: 'pad', controllerIndex: index },
				});
			}
		}
		return options;
	}

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private shelfNames(): string[] {
		return [t('Generated arenas'), ...levelShelves().map((shelf) => shelf.name)];
	}

	/** The drawn level chosen, when a shelf of them is. */
	private level(): LevelDef | undefined {
		const levels = levelShelves()[this.shelf - 1]?.levels;
		return levels?.find((l) => l.id === this.levelId) ?? levels?.[0];
	}

	private onShelf = () => {
		this.shelf = Math.max(0, this.shelfNames().indexOf(this.valueOf('shelf')));
		this.requestUpdate();
	};

	private onMap = () => {
		const name = this.valueOf('map');
		const levels = levelShelves()[this.shelf - 1]?.levels;
		if (levels) this.levelId = levels.find((l, k) => levelLabel(l, k) === name)?.id ?? this.levelId;
		else this.mapId = RECIPES.find((m) => t(m.name) === name)?.id ?? this.mapId;
		this.requestUpdate();
	};

	private onTime = () => {
		this.timeLimitSec = TIME_LIMITS.find((sec) => this.timeLabel(sec) === this.valueOf('time')) ?? 0;
	};

	private onLives = () => {
		this.lives = LIVES.find((n) => this.livesLabel(n) === this.valueOf('lives')) ?? 1;
	};

	private livesLabel(n: number): string {
		return n === 1 ? t('1 (no respawn)') : t('{{n}} tanks', { n });
	}

	private onSeat = (i: number) => {
		const picked = this.seatOptions().find((o) => o.label === this.valueOf(`seat-${i}`));
		if (!picked) return;
		this.seats[i] = picked.choice;
		this.requestUpdate();
	};

	private timeLabel(sec: number): string {
		return sec === 0 ? t('No limit') : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
	}

	private start = () => {
		// The Start button is locked while the setup is invalid, but a mouse can still press it.
		if (versusProblem(this.seats)) return;
		settings.set({
			versus: { mapId: this.mapId, timeLimitSec: this.timeLimitSec, lives: this.lives, seats: this.seats },
		});
		nav.toGame(versusConfig(this.mapId, this.timeLimitSec, this.seats, this.lives, this.level()), {
			kind: 'versus',
		});
	};

	/** The drawn level, or one sample of the recipe: its real layout is rolled from the match seed. */
	private renderPreview(map: MapDef) {
		const corner = (ch: string): string => seatCss(SPAWN_SEAT[Number(ch) - 1]!);
		return html`<div
			class="grid gap-px rounded-lg bg-black/60 p-2"
			style="grid-template-columns:repeat(${map.w},1fr);width:22rem;aspect-ratio:${map.w}/${map.h}"
		>
			${map.rows.flatMap((row) =>
				[...row].map(
					(ch) =>
						html`<div
							style="background:${ch >= '1' && ch <= '4' ? corner(ch) : (CELL_COLORS[ch] ?? '#58994f')};border-radius:${ch >= '1' && ch <= '4' ? '50%' : '0'}"
						></div>`
				)
			)}
		</div>`;
	}

	render() {
		const level = this.level();
		const levels = levelShelves()[this.shelf - 1]?.levels;
		const recipe = getRecipe(this.mapId);
		const maps = levels ? levels.map(levelLabel) : RECIPES.map((m) => t(m.name));
		const chosen = levels && level ? levelLabel(level, levels.indexOf(level)) : t(recipe.name);
		const shelves = this.shelfNames();
		const options = this.seatOptions();
		const labels = options.map((o) => o.label).join(',');
		const problem = versusProblem(this.seats);
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-3 pb-24">
			<h2 class="text-[2.2rem] font-black">${t('Versus')}</h2>
			<div class="flex items-center gap-10">
				<app-list class="block w-[34rem] text-[1.1rem]">
					${
						shelves.length > 1
							? html`<app-select
									dense
									name="shelf"
									options=${shelves.join(',')}
									value=${shelves[this.shelf] ?? shelves[0]!}
									help=${t2('Arenas the game generates, or levels somebody drew.')}
									@callback=${this.onShelf}
									>${t('Levels by')}</app-select
								>`
							: ''
					}
					<app-select
						dense
						name="map"
						options=${maps.join(',')}
						value=${chosen}
						help=${t2('The arena. Everyone starts in a corner; a generated one is new every match.')}
						@callback=${this.onMap}
						>${t('Map')}</app-select
					>
					<app-select
						name="time"
						options=${TIME_LIMITS.map((sec) => this.timeLabel(sec)).join(',')}
						value=${this.timeLabel(this.timeLimitSec)}
						help=${t2('When time runs out, every tank starts losing HP.')}
						@callback=${this.onTime}
						>${t('Time limit')}</app-select
					>
					<app-select
						name="lives"
						options=${LIVES.map((n) => this.livesLabel(n)).join(',')}
						value=${this.livesLabel(this.lives)}
						help=${t2('Tanks per player. A destroyed tank comes back at its corner — but every extra life means less HP.')}
						@callback=${this.onLives}
						>${t('Lives')}</app-select
					>
					${this.seats.map(
						(seat, i) =>
							html`<app-select
								name=${`seat-${i}`}
								options=${labels}
								value=${options.find((o) => sameChoice(o.choice, seat))?.label ?? options[0]!.label}
								help=${t2('Who drives this tank: nobody, a CPU, or a controller on this machine.')}
								@callback=${() => this.onSeat(i)}
								><span class="font-black" style="color:${seatCss(i)}"
									>${t('Tank {{n}}', { n: i + 1 })}</span
								></app-select
							>`
					)}
					<app-btn name="start" ?lock=${!!problem} lockhelp=${problem} @callback=${this.start}
						>${t('Start')}</app-btn
					>
					<app-btn name="back" @callback=${() => nav.toMenu()}>${t('Back')}</app-btn>
				</app-list>
				${this.renderPreview(level ? levelMap(level) : generateMap(recipe, 'preview'))}
			</div>
		</div>`;
	}
}
register(VersusScreen);
