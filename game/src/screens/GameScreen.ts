// The match screen: owns the simulation's clock, samples input, and presents what happened.
//
// The simulation runs at a fixed 60 Hz off an accumulator fed with real elapsed time, so a
// 144 Hz display and a throttled background window play the same match. The HUD is DOM; the
// only things drawn in the canvas are pinned to a game object (see render.ts).
import { register, html, UIMaster, renderKeyText, glyphCtxForPlayer } from 'domgameui';
import { ControlWrap, ControllerId, PAUSE, UIInputMode, type InputGroup } from 'controlwrap';
import { sfx, type SfxName } from '../audio/sfx';
import { hiddenNow } from '../clock';
import { t } from '../i18n';
import { BASE_SP, FPS, READY_FRAMES } from '../game/constants';
import { adaptInputs } from '../game/inputAdapter';
import { ITEMS, Item, WEAPONS, WEAPON_COUNT, Wheel } from '../game/items';
import { getMap } from '../game/maps';
import { seatCss } from '../game/palette';
import { TanksRenderer } from '../game/render';
import { TanksGame } from '../game/TanksGame';
import { Phase, type Ev, type MatchConfig, type TankState } from '../game/types';
import { seatLabel } from './labels';
import { pauseKeyDown } from './pauseKey';
import { AnimScreen } from './transitions';
import '../components';

const FRAME_MS = 1000 / FPS;
/** Never simulate more than this many frames in one tick: a long hitch slows the match instead of skipping it. */
const MAX_CATCH_UP = 5;
const SOUNDS: Partial<Record<Ev['k'], SfxName>> = {
	count: 'count',
	go: 'go',
	shot: 'shot',
	beam: 'beam',
	swing: 'swing',
	hit: 'hit',
	chip: 'chip',
	clink: 'clink',
	break: 'break',
	pickup: 'pickup',
	buy: 'buy',
	deny: 'deny',
	grab: 'grab',
	throw: 'throw',
	land: 'land',
	boom: 'boom',
	blast: 'blast',
	burn: 'burn',
	ride: 'ride',
	warp: 'warp',
	overtime: 'overtime',
};

export class GameScreen extends AnimScreen {
	static readonly tag = 'app-game';
	static suspendOnExit = false;

	config!: MatchConfig;
	game!: TanksGame;
	/** The controller that opened the pause menu; `ControllerId.SYSTEM` is a keyboard's Escape. */
	pausedBy: number = ControllerId.SYSTEM;

	private renderer?: TanksRenderer;
	private resizeObserver?: ResizeObserver;
	private paused = false;
	/** False from a resume until the pause key is let go — see `pauseKeyDown`. */
	private pauseArmed = true;
	private finished = false;
	private lastAt = 0;
	private acc = 0;
	private hudKey = '';

	connectedCallback(): void {
		this.game = new TanksGame(this.config);
		super.connectedCallback();
	}

	protected firstUpdated(): void {
		const host = this.querySelector('.canvas-host') as HTMLElement;
		this.renderer = new TanksRenderer(host, this.game.fullConst);
		// At firstUpdated the host may not be laid out yet, so the fit is redone on every size change.
		this.resizeObserver = new ResizeObserver(() => {
			if (host.clientWidth > 0 && host.clientHeight > 0)
				void this.renderer?.ready.then(() => this.renderer?.resize());
		});
		this.resizeObserver.observe(host);
	}

	disconnectedCallback(): void {
		this.resizeObserver?.disconnect();
		this.renderer?.destroy();
		this.renderer = undefined;
		super.disconnectedCallback();
	}

	getHints() {
		return null;
	}

	/** UIMaster feeds full game input only while this answers true. */
	wantsGameInput(): boolean {
		return !this.paused && !this.finished;
	}

	captureAllInput(ips: InputGroup): boolean {
		if (this.paused || this.finished) return false;
		if (!this.pauseArmed) this.pauseArmed = !pauseKeyDown(ips);
		const by = this.pauseArmed ? this.pauseRequestedBy(ips) : undefined;
		if (by !== undefined) {
			this.openPause(by);
			return true;
		}

		const now = performance.now();
		this.acc += this.lastAt ? now - this.lastAt : FRAME_MS;
		this.lastAt = now;
		const inputs = adaptInputs(ips, this.config.players);
		let steps = Math.min(MAX_CATCH_UP, Math.floor(this.acc / FRAME_MS));
		this.acc = Math.min(this.acc - steps * FRAME_MS, FRAME_MS);
		for (; steps > 0; steps--) {
			this.game.processFrame(inputs);
			this.present(this.game.fullState.events);
		}

		if (!hiddenNow()) this.renderer?.draw(this.game.fullState);
		this.syncHud();
		return true;
	}

	private present(events: readonly Ev[]): void {
		this.renderer?.consume(events);
		for (const e of events) {
			const sound = SOUNDS[e.k];
			if (sound) sfx(sound);
			if (e.k === 'end') this.finish();
		}
	}

	private finish(): void {
		this.finished = true;
		ControlWrap.getInstance().uiInputMode = UIInputMode.single;
		const panel = document.createElement('app-result');
		Object.assign(panel, { config: this.config, state: this.game.fullState });
		void UIMaster.instance.showPanel(panel as never);
	}

	//pause=========================================================================

	/** Any human seat may stop the match from its own controller; Escape works from every seat. */
	private pauseRequestedBy(ips: InputGroup): number | undefined {
		for (const p of this.config.players) {
			if (p.cpu) continue;
			const ip = ips.player[p.controllerIndex];
			if (ip && PAUSE(ip)) return p.controllerIndex;
		}
		return PAUSE(ips.system) ? ControllerId.SYSTEM : undefined;
	}

	private openPause(by: number): void {
		this.pausedBy = by;
		this.setPaused(true);
		const panel = document.createElement('app-pause');
		Object.assign(panel, { game: this });
		void UIMaster.instance.showPanel(panel as never);
	}

	setPaused(paused: boolean): void {
		this.paused = paused;
		if (!paused) this.pauseArmed = false;
		// Time spent in the menu must not be repaid as one big step on resume.
		this.lastAt = 0;
		// A pause menu is driven by whoever reached for a controller; the match is read per seat.
		ControlWrap.getInstance().uiInputMode = paused ? UIInputMode.single : UIInputMode.multi;
	}

	//hud===========================================================================

	private syncHud(): void {
		const s = this.game.fullState;
		const key = [
			s.phase,
			Math.ceil(s.phaseTimer / FPS),
			this.secondsLeft(),
			s.overtime,
			...s.tanks.map(
				(k) =>
					`${k.alive}${Math.ceil(k.hp)}/${k.maxHp}|${Math.round(k.mp / 2)}/${k.maxMp}|${k.money}|${k.kills}|${Math.ceil(k.sp)}|${k.burn > 0}|${k.weapons}|${k.weapon}|${k.wheels}|${k.carrying}`
			),
		].join(';');
		if (key === this.hudKey) return;
		this.hudKey = key;
		this.requestUpdate();
	}

	private secondsLeft(): number {
		const limit = this.config.timeLimitSec;
		if (!limit) return -1;
		return Math.max(0, limit - Math.max(0, Math.floor((this.game.fullState.tick - READY_FRAMES) / FPS)));
	}

	private renderCard(i: number) {
		const tank: TankState | undefined = this.game.fullState.tanks[i];
		const p = this.config.players[i];
		if (!tank || !p) return '';
		const color = seatCss(p.color);
		const owned = Array.from({ length: WEAPON_COUNT }, (_, w) => w).filter((w) => tank.weapons & (1 << w));
		const wheels = [Wheel.float, Wheel.turbo].filter((w) => tank.wheels & (1 << w));
		const wheelEmoji = (w: number): string => ITEMS[w === Wheel.float ? Item.float : Item.turbo]!.emoji;
		return html`<div
			class="rounded-xl border-2 bg-black/55 p-3 text-[1rem] ${tank.alive ? '' : 'opacity-35 grayscale'}"
			style="border-color:${color}"
		>
			<div class="flex items-center justify-between font-bold">
				<span style="color:${color}">${seatLabel(this.config, i)}</span>
				<span>🪙 ${tank.money}</span>
				<span>💥 ${tank.kills}</span>
			</div>
			<div class="mt-2 h-4 overflow-hidden rounded bg-white/10">
				<div class="h-full bg-emerald-400" style="width:${(100 * tank.hp) / tank.maxHp}%"></div>
			</div>
			<div class="mt-0.5 text-[0.8rem] text-white/70">${t('HP')} ${Math.ceil(tank.hp)} / ${tank.maxHp}</div>
			<div class="mt-1 h-2.5 overflow-hidden rounded bg-white/10">
				<div class="h-full bg-sky-400" style="width:${(100 * tank.mp) / tank.maxMp}%"></div>
			</div>
			<div class="mt-0.5 text-[0.8rem] text-white/70">${t('Energy')} ${Math.floor(tank.mp)} / ${tank.maxMp}</div>
			<div class="mt-1 h-2 overflow-hidden rounded bg-white/10">
				<div class="h-full bg-orange-400" style="width:${Math.min(100, (100 * tank.sp) / BASE_SP)}%"></div>
			</div>
			<div class="mt-0.5 text-[0.8rem] text-white/70">
				${t('Supply')} ${Math.ceil(tank.sp)} ${tank.burn > 0 ? '🔥' : ''}
			</div>
			<div class="mt-2 flex flex-wrap items-center gap-1 text-[1.25rem] leading-none">
				${owned.map(
					(w) =>
						html`<span
							class="rounded p-1 ${w === tank.weapon ? 'bg-accent/30 ring-2 ring-accent' : 'opacity-50'}"
							>${WEAPONS[w]!.emoji}</span
						>`
				)}
				${tank.carrying ? html`<span class="rounded bg-white/20 p-1">🪨</span>` : ''}
				<span class="flex-1"></span>
				${wheels.map((w) => html`<span class="p-1">${wheelEmoji(w)}</span>`)}
			</div>
			${
				p.cpu
					? ''
					: html`<div class="mt-2 text-[0.8rem] text-white/60">
							${renderKeyText(t('%swap% next weapon'), glyphCtxForPlayer(p.controllerIndex))}
						</div>`
			}
		</div>`;
	}

	render() {
		const s = this.game.fullState;
		const left = this.secondsLeft();
		const count = Math.ceil(s.phaseTimer / FPS);
		const map = getMap(this.config.mapId);
		const heading =
			this.config.stage === undefined
				? t(map.name)
				: `${t('Stage {{n}}', { n: this.config.stage + 1 })} · ${t(map.name)}`;
		return html`<div class="absolute inset-0 bg-[#10141c]"></div>
			<div class="canvas-host absolute inset-y-3 left-[17rem] right-[17rem]"></div>
			<div class="absolute inset-y-3 left-3 flex w-[15.5rem] flex-col justify-between">
				${this.renderCard(0)}
				<div class="text-center text-[1.1rem] font-bold text-white/70">${heading}</div>
				${this.renderCard(3)}
			</div>
			<div class="absolute inset-y-3 right-3 flex w-[15.5rem] flex-col justify-between">
				${this.renderCard(2)}
				<div
					class="text-center text-[1.6rem] font-black ${s.overtime ? 'animate-pulse text-red-400' : 'text-white/80'}"
				>
					${
						s.overtime
							? t('Sudden death!')
							: left >= 0
								? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
								: ''
					}
				</div>
				${this.renderCard(1)}
			</div>
			${
				s.phase === Phase.ready
					? html`<div class="pointer-events-none absolute inset-0 grid place-items-center">
							<span class="text-[10rem] font-black text-white drop-shadow-[0_0_30px_rgba(0,0,0,0.9)]"
								>${count}</span
							>
						</div>`
					: ''
			}`;
	}
}
register(GameScreen);
