// Versus setup, step one: the map, the mode and its rules, the time limit and how many CPUs. Who plays is
// step two (`JoinScreen`), where every controller speaks for itself.
import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { generateMap } from '../game/mapgen';
import { levelMap, type LevelDef } from '../game/levels';
import { RECIPES, getRecipe, type MapDef } from '../game/maps';
import { MAX_TANKS, SCORE_HPS, SCORE_TARGETS, type VersusRules } from '../game/matchSetup';
import { seatCss } from '../game/palette';
import { levelShelves } from '../store/levels';
import { settings } from '../store/settings';
import { CELL_COLORS, SPAWN_SEAT } from './cellLook';
import { CPU_NAMES } from './labels';
import { MODES, MODE_HELP, SCORE_HP_HELP, SCORE_TARGET_HELP, modeLabel, percentLabel } from './versusRules';
import { AnimScreen } from './transitions';
import '../components';

const TIME_LIMITS = [0, 120, 180, 300];
const LIVES = [1, 2, 3];
/** One corner is always a player's. */
const CPU_COUNTS = Array.from({ length: MAX_TANKS }, (_, n) => n);

/** A level's row in a list. Numbered, because two levels may share a name and a selector's values must differ. */
function levelLabel(level: LevelDef, k: number): string {
	return `${k + 1}. ${level.name.replaceAll(',', ' ')}`;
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
	private mode: VersusRules['mode'] = settings.get().versus.mode === 'score' ? 'score' : 'last';
	private scoreTarget = SCORE_TARGETS.includes(settings.get().versus.scoreTarget)
		? settings.get().versus.scoreTarget
		: 10;
	private scoreHp = SCORE_HPS.includes(settings.get().versus.scoreHp) ? settings.get().versus.scoreHp : 50;
	private cpus = CPU_COUNTS.includes(settings.get().versus.cpus) ? settings.get().versus.cpus : 1;
	private cpuLevel = CPU_NAMES[settings.get().versus.cpuLevel - 1] ? settings.get().versus.cpuLevel : 2;

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			nav.toMenu();
			return true;
		}
		return super.captureInput(ip);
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

	private onMode = () => {
		this.mode = MODES.find((mode) => modeLabel(mode) === this.valueOf('mode')) ?? 'last';
		this.requestUpdate();
	};

	private onScoreTarget = () => {
		this.scoreTarget = Number(this.valueOf('score-target')) || 10;
	};

	private onScoreHp = () => {
		this.scoreHp = SCORE_HPS.find((n) => percentLabel(n) === this.valueOf('score-hp')) ?? 50;
	};

	private onLives = () => {
		this.lives = LIVES.find((n) => this.livesLabel(n) === this.valueOf('lives')) ?? 1;
	};

	private livesLabel(n: number): string {
		return n === 1 ? t('1 (no respawn)') : t('{{n}} tanks', { n });
	}

	private onCpus = () => {
		this.cpus = Number(this.valueOf('cpus'));
		this.requestUpdate();
	};

	private onCpuLevel = () => {
		this.cpuLevel = CPU_NAMES.findIndex((name) => t(name) === this.valueOf('cpu-level')) + 1 || this.cpuLevel;
	};

	private timeLabel(sec: number): string {
		return sec === 0 ? t('No limit') : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
	}

	private next = () => {
		const setup = {
			mapId: this.mapId,
			timeLimitSec: this.timeLimitSec,
			lives: this.lives,
			cpus: this.cpus,
			cpuLevel: this.cpuLevel,
			mode: this.mode,
			scoreTarget: this.scoreTarget,
			scoreHp: this.scoreHp,
		};
		settings.set({ versus: setup });
		nav.toJoin({ ...setup, level: this.level() });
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
						name="mode"
						options=${MODES.map(modeLabel).join(',')}
						value=${modeLabel(this.mode)}
						help=${MODE_HELP}
						@callback=${this.onMode}
						>${t('Mode')}</app-select
					>
					<app-select
						name="time"
						options=${TIME_LIMITS.map((sec) => this.timeLabel(sec)).join(',')}
						value=${this.timeLabel(this.timeLimitSec)}
						help=${t2('Last tank standing: over the last 30 seconds the arena collapses ring by ring. Score match: when time runs out, the most points win.')}
						@callback=${this.onTime}
						>${t('Time limit')}</app-select
					>
					${
						this.mode === 'score'
							? html`<app-select
										name="score-target"
										options=${SCORE_TARGETS.join(',')}
										value=${String(this.scoreTarget)}
										help=${SCORE_TARGET_HELP}
										@callback=${this.onScoreTarget}
										>${t('Points to win')}</app-select
									>
									<app-select
										name="score-hp"
										options=${SCORE_HPS.map(percentLabel).join(',')}
										value=${percentLabel(this.scoreHp)}
										help=${SCORE_HP_HELP}
										@callback=${this.onScoreHp}
										>${t('HP and armour')}</app-select
									>`
							: html`<app-select
									name="lives"
									options=${LIVES.map((n) => this.livesLabel(n)).join(',')}
									value=${this.livesLabel(this.lives)}
									help=${t2('Tanks per player. A destroyed tank comes back at its corner — but every extra life means less HP.')}
									@callback=${this.onLives}
									>${t('Lives')}</app-select
								>`
					}
					<app-select
						name="cpus"
						options=${CPU_COUNTS.join(',')}
						value=${String(this.cpus)}
						help=${t2('CPU tanks take the corners the players leave free. With four players there is no room for one.')}
						@callback=${this.onCpus}
						>${t('CPU tanks')}</app-select
					>
					${
						this.cpus > 0
							? html`<app-select
									name="cpu-level"
									options=${CPU_NAMES.map((name) => t(name)).join(',')}
									value=${t(CPU_NAMES[this.cpuLevel - 1]!)}
									@callback=${this.onCpuLevel}
									>${t('CPU level')}</app-select
								>`
							: ''
					}
					<app-btn
						name="start"
						help=${t2('Next: every player presses fire on their own controller to join.')}
						@callback=${this.next}
						>${t('Choose players')}</app-btn
					>
					<app-btn name="back" @callback=${() => nav.toMenu()}>${t('Back')}</app-btn>
				</app-list>
				${this.renderPreview(level ? levelMap(level) : generateMap(recipe, 'preview'))}
			</div>
		</div>`;
	}
}
register(VersusScreen);
