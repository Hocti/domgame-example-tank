// The rules of a versus match, over the join screen: whoever may change them opens this at any
// moment, without sending anyone back a screen. Two tabs online — the game, and how the match
// travels — and the first alone on the couch. How many CPUs play is not here: it is set on the
// join screen's empty corners. A pad's Start offers Start, Close and Cancel.
import { UIMaster, register, html } from 'domgameui';
import { CANCEL, PAUSE, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { generateMap } from '../game/mapgen';
import { levelMap, type LevelDef } from '../game/levels';
import { RECIPES, getRecipe, type MapDef } from '../game/maps';
import { SCORE_HPS, SCORE_TARGETS } from '../game/matchSetup';
import { seatCss } from '../game/palette';
import { AUTO_ROLLBACK, FRAME_CHOICES, NET_DEFAULTS, WAITS, lobby, readSetup, writeSetup } from '../net/online';
import { myLevels } from '../store/levels';
import { CELL_COLORS, SPAWN_SEAT } from './cellLook';
import { ChoicePanel } from './ChoicePanel';
import { CPU_NAMES } from './labels';
import { LIVES, TIME_LIMITS, type MatchRules, type RulesStore } from './matchRules';
import { PANEL_STYLE } from './panelStyle';
import { INVITE_HELP, invite, inviteLabel } from './roomLink';
import { MODES, MODE_HELP, SCORE_HP_HELP, SCORE_TARGET_HELP, modeLabel, percentLabel } from './versusRules';
import { AnimPanel } from './transitions';
import '../components';

import { departures, type Departure } from '../net/recovery';
const departureLabels: Record<Departure, string> = {
	idle: t2('Idle'),
	pause: t2('Pause'),
	ai: t2('CPU takeover'),
	remove: t2('Remove'),
};
const TABS = [t2('Game'), t2('Connection')];
const ROLLBACKS = [AUTO_ROLLBACK, 0, ...FRAME_CHOICES];

/** A drawn level in the map list. Numbered: two levels may share a name, and a selector's values must differ. */
function levelLabel(level: LevelDef, k: number): string {
	return `#${k + 1} ${level.name.replaceAll(',', ' ')}`;
}

export function timeLabel(sec: number): string {
	return sec === 0 ? t('No limit') : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function livesLabel(n: number): string {
	return n === 1 ? t('1 (no respawn)') : t('{{n}} tanks', { n });
}

export function onOff(on: boolean): string {
	return on ? t('On') : t('Off');
}

export function delayLabel(frames: number): string {
	return frames === 0 ? t('Auto') : t('{{n}} frames', { n: frames });
}

export function rollbackLabel(frames: number): string {
	if (frames === AUTO_ROLLBACK) return t('Auto');
	return frames === 0 ? t('Off') : t('{{n}} frames', { n: frames });
}

export function waitLabel(sec: number): string {
	return t('{{n}} seconds', { n: sec });
}

/** The map's name as the rules show it. */
export function mapLabel(store: RulesStore, rules: MatchRules): string {
	const level = store.level();
	if (level) return level.name;
	const setup = store.online ? readSetup(lobby()!.room!) : null;
	return setup?.levelName || t(getRecipe(rules.mapId).name);
}

export class MatchRulesPanel extends AnimPanel {
	static readonly tag = 'app-match-rules';
	static suspendOnExit = false;
	/** The join screen under it keeps counting down. */
	static readonly overGame = true;

	store!: RulesStore;
	/** Start the match: the join screen's own Start. */
	start: () => void = () => {};
	tab = 0;
	private offs: (() => void)[] = [];
	private closed: () => void = () => {};

	/** Resolves once the panel is closed. */
	static open(store: RulesStore, start: () => void): Promise<void> {
		const panel = document.createElement(MatchRulesPanel.tag) as MatchRulesPanel;
		panel.store = store;
		panel.start = start;
		return new Promise((resolve) => {
			panel.closed = resolve;
			void UIMaster.instance.showPanel(panel as never);
		});
	}

	override async close(): Promise<void> {
		await super.close();
		this.closed();
	}

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
		const l = lobby();
		if (!this.store.online || !l) return;
		this.offs.push(
			l.on('roomDataChanged', () => this.requestUpdate()),
			l.on('hostChanged', () => {
				if (!this.store.mayEdit()) void this.close();
			}),
			l.on('roomClosed', () => void this.close())
		);
	}

	disconnectedCallback(): void {
		for (const off of this.offs.splice(0)) off();
		super.disconnectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (PAUSE(ip)) {
			void this.menu();
			return true;
		}
		if (CANCEL(ip)) {
			sfx('back');
			void this.close();
			return true;
		}
		return super.captureInput(ip);
	}

	private turn(next: number): void {
		if (next === this.tab) return;
		sfx('select');
		this.tab = next;
		this.requestUpdate();
	}

	private menu = async (): Promise<void> => {
		sfx('select');
		const choice = await ChoicePanel.ask(t('Match rules'), [
			{ name: 'start', label: t('Start') },
			{ name: 'close', label: t('Close') },
		]);
		if (choice === 'close') await this.close();
		if (choice === 'start') this.go();
	};

	private go = (): void => {
		void this.close().then(this.start);
	};

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private set(patch: Partial<MatchRules>): void {
		this.store.set(patch);
		this.requestUpdate();
	}

	private onMap = (): void => {
		const name = this.valueOf('map');
		const level = myLevels().find((l, k) => levelLabel(l, k) === name);
		this.store.setMap(level, RECIPES.find((m) => t(m.name) === name)?.id);
		this.requestUpdate();
	};

	private onMode = (): void =>
		this.set({ mode: MODES.find((m) => modeLabel(m) === this.valueOf('mode')) ?? 'score' });
	private onTeams = (): void => this.set({ teams: this.valueOf('teams') === t('Two teams') ? 2 : 0 });
	private onTime = (): void =>
		this.set({ timeLimitSec: TIME_LIMITS.find((sec) => timeLabel(sec) === this.valueOf('time')) ?? 0 });
	private onScoreTarget = (): void => this.set({ scoreTarget: Number(this.valueOf('score-target')) || 10 });
	private onScoreHp = (): void =>
		this.set({ scoreHp: SCORE_HPS.find((n) => percentLabel(n) === this.valueOf('score-hp')) ?? 50 });
	private onLives = (): void => this.set({ lives: LIVES.find((n) => livesLabel(n) === this.valueOf('lives')) ?? 1 });
	private onCpuLevel = (): void =>
		this.set({ cpuLevel: CPU_NAMES.findIndex((name) => t(name) === this.valueOf('cpu-level')) + 1 || 2 });

	private onRollback = (): void =>
		writeSetup({ rollback: ROLLBACKS.find((n) => rollbackLabel(n) === this.valueOf('rollback')) ?? AUTO_ROLLBACK });
	private onUdp = (): void => writeSetup({ udp: this.valueOf('udp') === t('On') });
	private onDelay = (): void =>
		writeSetup({ delay: [0, ...FRAME_CHOICES].find((n) => delayLabel(n) === this.valueOf('delay')) ?? 0 });
	private onWait = (): void =>
		writeSetup({ wait: WAITS.find((n) => waitLabel(n) === this.valueOf('wait')) ?? NET_DEFAULTS.wait });

	/** The drawn level, or one sample of the recipe: its real layout is rolled from the match seed. */
	private renderPreview(map: MapDef) {
		const corner = (ch: string): string => seatCss(SPAWN_SEAT[Number(ch) - 1]!);
		return html`<div
			class="grid shrink-0 gap-px self-center rounded-lg bg-black/60 p-2"
			style="grid-template-columns:repeat(${map.w},1fr);width:16rem;aspect-ratio:${map.w}/${map.h}"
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

	private renderGame(rules: MatchRules) {
		const levels = myLevels();
		const level = this.store.level();
		const maps = [...RECIPES.map((m) => t(m.name)), ...levels.map(levelLabel)];
		const chosen =
			level && levels.includes(level) ? levelLabel(level, levels.indexOf(level)) : t(getRecipe(rules.mapId).name);
		return html`<app-select
				dense
				name="map"
				options=${maps.join(',')}
				value=${chosen}
				help=${t2('The arena. A generated one is new every match; a numbered one is a level you drew.')}
				@callback=${this.onMap}
				>${t('Map')}</app-select
			>
			<app-select
				name="mode"
				options=${MODES.map(modeLabel).join(',')}
				value=${modeLabel(rules.mode)}
				help=${MODE_HELP}
				@callback=${this.onMode}
				>${t('Mode')}</app-select
			>
			<app-select
				name="teams"
				options=${[t('Free-for-all'), t('Two teams')].join(',')}
				value=${rules.teams === 2 ? t('Two teams') : t('Free-for-all')}
				@callback=${this.onTeams}
				>${t('Teams')}</app-select
			>
			<app-select
				name="time"
				options=${TIME_LIMITS.map(timeLabel).join(',')}
				value=${timeLabel(rules.timeLimitSec)}
				help=${t2('Last tank standing: over the last 30 seconds the arena collapses ring by ring. Score match: when time runs out, the most points win.')}
				@callback=${this.onTime}
				>${t('Time limit')}</app-select
			>
			${
				rules.mode === 'score'
					? html`<app-select
								name="score-target"
								options=${SCORE_TARGETS.join(',')}
								value=${String(rules.scoreTarget)}
								help=${SCORE_TARGET_HELP}
								@callback=${this.onScoreTarget}
								>${t('Points to win')}</app-select
							>
							<app-select
								name="score-hp"
								options=${SCORE_HPS.map(percentLabel).join(',')}
								value=${percentLabel(rules.scoreHp)}
								help=${SCORE_HP_HELP}
								@callback=${this.onScoreHp}
								>${t('HP and armour')}</app-select
							>`
					: html`<app-select
							name="lives"
							options=${LIVES.map(livesLabel).join(',')}
							value=${livesLabel(rules.lives)}
							help=${t2('Tanks per player. A destroyed tank comes back at its corner — but every extra life means less HP.')}
							@callback=${this.onLives}
							>${t('Lives')}</app-select
						>`
			}
			<app-select
				name="cpu-level"
				options=${CPU_NAMES.map((name) => t(name)).join(',')}
				value=${t(CPU_NAMES[rules.cpuLevel - 1] ?? CPU_NAMES[1]!)}
				help=${t2('How well the CPU tanks play. How many there are is set on the corners of the join screen.')}
				@callback=${this.onCpuLevel}
				>${t('CPU level')}</app-select
			>`;
	}

	private renderConnection() {
		const setup = readSetup(lobby()!.room!)!;
		return html`<app-select
				name="rollback"
				options=${ROLLBACKS.map(rollbackLabel).join(',')}
				value=${rollbackLabel(setup.rollback)}
				help=${t2('A tank moves at once and is corrected if the other machine pressed something else, up to this many frames back. Off: every machine waits for every press.')}
				@callback=${this.onRollback}
				>${t('Rollback')}</app-select
			>
			<app-select
				name="udp"
				options=${[t('On'), t('Off')].join(',')}
				value=${onOff(setup.udp)}
				help=${t2('On: presses also travel the fast way, which may lose some. They always travel the sure way too.')}
				@callback=${this.onUdp}
				>${t('UDP')}</app-select
			>
			<app-select
				name="delay"
				options=${[0, ...FRAME_CHOICES].map(delayLabel).join(',')}
				value=${delayLabel(setup.delay)}
				help=${t2('Frames between a press and the tank moving. Auto measures the connection and keeps adjusting.')}
				@callback=${this.onDelay}
				>${t('Input delay')}</app-select
			>
			<app-select
				name="wait"
				options=${WAITS.map(waitLabel).join(',')}
				value=${waitLabel(setup.wait)}
				help=${t2('When a player drops off the network, the match stops this long for them to get back. Then the departure rule applies.')}
				@callback=${this.onWait}
				>${t('Wait for a lost player')}</app-select
			>
			<app-select
				name="departure"
				options=${departures(setup.mode)
					.map((d) => t(departureLabels[d]))
					.join(',')}
				value=${t(departureLabels[setup.departure ?? 'idle'])}
				help=${setup.mode === 'score' ? t2('Score matches always need an opponent. Choose pause, idle or CPU takeover.') : t2('After the wait, pause the match, leave tanks idle, let the CPU play or remove them for this round.')}
				@callback=${() => writeSetup({ departure: departures(setup.mode).find((d) => t(departureLabels[d]) === this.valueOf('departure')) ?? 'idle' })}
				>${t('When a player leaves')}</app-select
			>
			${
				lobby()?.listed !== null
					? html`<app-select
							name="recovery"
							options=${[t('Off'), t('On')].join(',')}
							value=${onOff(!!setup.recovery)}
							help=${t2('Guests can reopen this room and reclaim their seats on this device. Removed tanks stay out until the next round.')}
							@callback=${() => writeSetup({ recovery: this.valueOf('recovery') === t('On') })}
							>${t('Allow guests to return')}</app-select
						>`
					: ''
			}`;
	}

	render() {
		const rules = this.store.rules();
		if (!rules) return html``;
		const online = this.store.online;
		const level = this.store.level();
		const preview = level ? levelMap(level) : generateMap(getRecipe(rules.mapId), 'preview');
		const game = this.tab === 0 || !online;
		return html`<div class="flex max-w-full flex-col gap-3">
			<h2 class="text-center text-[2rem] font-black">${t('Match rules')}</h2>
			<div class="flex items-start gap-6">
				<app-list class="block w-[38rem] text-[1.1rem]">
					${
						online
							? html`<app-hori name="tabs" class="block border-b border-accent/60" role="tablist">
									${TABS.map(
										(name, k) =>
											html`<app-btn
												name=${`tab-${k}`}
												aria-selected=${String(k === this.tab)}
												class="block flex-1"
												@callback=${() => this.turn(k)}
												>${t(name)}</app-btn
											>`
									)}
								</app-hori>`
							: ''
					}
					${game ? this.renderGame(rules) : this.renderConnection()}
					<app-hori class="mt-3 block" stretch>
						<app-btn name="start" @callback=${this.go}>${t('Start')}</app-btn>
						${
							online
								? html`<app-btn name="invite" help=${INVITE_HELP()} @callback=${() => void invite()}
										>${inviteLabel()}</app-btn
									>`
								: ''
						}
						<app-btn name="close" @callback=${() => void this.close()}>${t('Close')}</app-btn>
					</app-hori>
				</app-list>
				${game ? this.renderPreview(preview) : html`<div class="w-[16rem]"></div>`}
			</div>
		</div>`;
	}
}
register(MatchRulesPanel);
