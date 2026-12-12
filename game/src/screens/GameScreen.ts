// The match screen: owns the simulation's clock, samples input, and presents what happened.
//
// The simulation runs at a fixed 60 Hz off an accumulator fed with real elapsed time, so a
// 144 Hz display and a throttled background window play the same match. The HUD is DOM, laid
// over a full-screen canvas: one card per tank along the top, the clock and a pause button in the
// middle, and the touch controls — when this machine uses them — along the bottom.
// The only things drawn in the canvas are pinned to a game object (see render.ts).
import { register, html, UIMaster } from 'domgameui';
import { ControlWrap, ControllerId, PAUSE, UIInputMode, type InputGroup } from 'controlwrap';
import { sfx, type SfxName } from '../audio/sfx';
import { hiddenNow } from '../clock';
import { t } from '../i18n';
import { BASE_SP, FPS, READY_FRAMES } from '../game/constants';
import { adaptInputs, seatControllers } from '../game/inputAdapter';
import { TIRES, TIRE_COUNT, WEAPONS, WEAPON_COUNT, Weapon } from '../game/items';
import { getRecipe } from '../game/maps';
import { steeringTire } from '../game/movement';
import { seatCss } from '../game/palette';
import { TanksRenderer } from '../game/render';
import { TanksGame, livesOf } from '../game/TanksGame';
import { ANY_CONTROLLER, Phase, type Ev, type MatchConfig, type TankState } from '../game/types';
import { TouchControls, touchControlsOn } from '../components/TouchControls';
import { settings } from '../store/settings';
import { outcomeOf, seatLabel } from './labels';
import { pauseKeyDown } from './pauseKey';
import { AnimScreen } from './transitions';
import '../components';

const FRAME_MS = 1000 / FPS;
/** Never simulate more than this many frames in one tick: a long hitch slows the match instead of skipping it. */
const MAX_CATCH_UP = 5;
const ZOOM_MIN = 50;
const ZOOM_MAX = 200;
const HURT_GLOW = 'radial-gradient(ellipse at center, transparent 42%, rgba(230,30,30,.8) 100%)';
const SOUNDS: Partial<Record<Ev['k'], SfxName>> = {
	count: 'count',
	go: 'go',
	shot: 'shot',
	beam: 'beam',
	flame: 'flame',
	rail: 'rail',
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
	zap: 'zap',
	dash: 'dash',
	jump: 'jump',
	gear: 'gear',
	turret: 'turret',
	ride: 'ride',
	warp: 'warp',
	overtime: 'overtime',
	charged: 'rail',
	spent: 'deny',
	fuse: 'buy',
};

/** The cannon's upgrade stars, or the rounds a weapon has left. */
function weaponBadge(t: TankState, w: number) {
	const text = w === Weapon.cannon ? '★'.repeat(t.cannonLv) : WEAPONS[w]!.ammo ? String(Math.ceil(t.ammo[w]!)) : '';
	return text ? html`<sup class="ml-px text-[0.6em] font-black text-amber-300">${text}</sup>` : '';
}

export class GameScreen extends AnimScreen {
	static readonly tag = 'app-game';
	static suspendOnExit = false;

	config!: MatchConfig;
	game!: TanksGame;
	/** The controller that opened the pause menu; `ControllerId.SYSTEM` is a keyboard's Escape. */
	pausedBy: number = ControllerId.SYSTEM;

	private renderer?: TanksRenderer;
	private resizeObserver?: ResizeObserver;
	private touch?: TouchControls;
	/** The seat the touch controls drive, or −1. */
	private touchSeat = -1;
	/** Seats played on this machine: the camera follows them, and their hits are felt. */
	private humans: number[] = [];
	private bannerShown = false;
	private pinch = new Map<number, { x: number; y: number }>();
	private pinchFrom = 0;
	private paused = false;
	/** False from a resume until the pause key is let go — see `pauseKeyDown`. */
	private pauseArmed = true;
	private finished = false;
	private lastAt = 0;
	private acc = 0;
	private hudKey = '';

	connectedCallback(): void {
		this.game = new TanksGame(this.config);
		this.humans = this.config.players.flatMap((p, i) => (p.cpu ? [] : [i]));
		this.touchSeat = touchControlsOn()
			? this.config.players.findIndex(
					(p) =>
						!p.cpu && (p.controllerIndex === ControllerId.VIRTUAL || p.controllerIndex === ANY_CONTROLLER)
				)
			: -1;
		super.connectedCallback();
	}

	protected firstUpdated(): void {
		const host = this.querySelector('.canvas-host') as HTMLElement;
		this.renderer = new TanksRenderer(host, this.game.fullConst);
		this.renderer.focus = this.humans;
		this.renderer.zoom = settings.get().view.zoom / 100;
		host.addEventListener('wheel', this.onWheel, { passive: false });
		host.addEventListener('pointerdown', this.onPinchDown);
		host.addEventListener('pointermove', this.onPinchMove);
		host.addEventListener('pointerup', this.onPinchUp);
		host.addEventListener('pointercancel', this.onPinchUp);
		if (this.touchSeat >= 0) {
			this.touch = document.createElement(TouchControls.tag) as TouchControls;
			this.querySelector('.touch-host')!.appendChild(this.touch);
		}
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
		const inputs = adaptInputs(ips, this.config.players, this.touch?.sample());
		let steps = Math.min(MAX_CATCH_UP, Math.floor(this.acc / FRAME_MS));
		this.acc = Math.min(this.acc - steps * FRAME_MS, FRAME_MS);
		for (; steps > 0; steps--) {
			this.game.processFrame(inputs);
			this.present(this.game.fullState.events);
		}

		if (!hiddenNow()) this.renderer?.draw(this.game.fullState);
		const mine = this.game.fullState.tanks[this.touchSeat];
		if (mine) this.touch?.sync(mine, steeringTire(mine).steering);
		this.syncHud();
		return true;
	}

	private present(events: readonly Ev[]): void {
		const s = this.game.fullState;
		this.renderer?.consume(events);
		this.renderer?.feel(events, s);
		for (const e of events) {
			const sound = SOUNDS[e.k];
			if (sound) sfx(sound);
			if (e.k === 'hit' && this.humans.includes(e.n)) this.glow(0.85, 450);
			if (e.k === 'boom' && this.humans.includes(e.n)) this.glow(1, 1100);
			if (e.k === 'end') this.finish();
		}
		if (s.phase === Phase.ended && !this.bannerShown) {
			this.bannerShown = true;
			this.requestUpdate();
		}
	}

	/** The red edge of the screen that says "you were hit". */
	private glow(strength: number, ms: number): void {
		this.querySelector('.hurt')?.animate([{ opacity: strength }, { opacity: 0 }], {
			duration: ms,
			easing: 'ease-out',
		});
	}

	protected updated(): void {
		const banner = this.querySelector('.banner') as HTMLElement | null;
		if (!banner || banner.dataset.shown) return;
		banner.dataset.shown = '1';
		banner.animate(
			[
				{ transform: 'scale(3)', opacity: 0, filter: 'blur(12px)' },
				{ transform: 'scale(0.92)', opacity: 1, filter: 'blur(0)', offset: 0.55 },
				{ transform: 'scale(1)', opacity: 1 },
			],
			{ duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' }
		);
	}

	//camera zoom===================================================================

	private setZoom(zoom: number): void {
		const z = Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom)));
		settings.set({ view: { zoom: z } });
		if (this.renderer) this.renderer.zoom = z / 100;
	}

	private onWheel = (e: WheelEvent): void => {
		e.preventDefault();
		this.setZoom(settings.get().view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
	};

	/** Two fingers on the arena zoom it. */
	private onPinchDown = (e: PointerEvent): void => {
		if (e.pointerType !== 'touch') return;
		this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (this.pinch.size === 2) this.pinchFrom = this.pinchSpan() / (settings.get().view.zoom || 100);
	};

	private onPinchMove = (e: PointerEvent): void => {
		if (!this.pinch.has(e.pointerId)) return;
		this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (this.pinch.size === 2 && this.pinchFrom > 0) this.setZoom(this.pinchSpan() / this.pinchFrom);
	};

	private onPinchUp = (e: PointerEvent): void => {
		this.pinch.delete(e.pointerId);
		if (this.pinch.size < 2) this.pinchFrom = 0;
	};

	private pinchSpan(): number {
		const [a, b] = [...this.pinch.values()];
		return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
	}

	private finish(): void {
		this.finished = true;
		this.touch?.release();
		if (this.touch) this.touch.hidden = true;
		this.requestUpdate();
		ControlWrap.getInstance().uiInputMode = UIInputMode.single;
		const panel = document.createElement('app-result');
		Object.assign(panel, { config: this.config, state: this.game.fullState });
		void UIMaster.instance.showPanel(panel as never);
	}

	//pause=========================================================================

	/** Any human seat may stop the match from its own controller; Escape works from every seat. */
	private pauseRequestedBy(ips: InputGroup): number | undefined {
		for (const p of this.config.players) {
			for (const ip of seatControllers(ips, p)) {
				if (!PAUSE(ip)) continue;
				const index = Object.entries(ips.player).find(([, v]) => v === ip)?.[0];
				return index === undefined ? ControllerId.SYSTEM : Number(index);
			}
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

	private pauseClicked = (): void => {
		if (!this.paused && !this.finished) this.openPause(ControllerId.SYSTEM);
	};

	setPaused(paused: boolean): void {
		this.paused = paused;
		this.touch?.release();
		if (this.touch) this.touch.hidden = paused;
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
					`${k.alive}${k.reserve}${k.lives}|${Math.ceil(k.respawn / FPS)}|${Math.ceil(k.hp)}/${k.maxHp}|${Math.round(k.mp / 2)}/${k.maxMp}|${k.money}|${k.kills}|${Math.ceil(k.sp)}|${k.burn > 0}|${k.weapons}|${k.weapon}|${k.cannonLv}|${Math.ceil(k.ammo[k.weapon] ?? 0)}|${k.tires}|${k.tire}|${k.dashCd > 0}|${k.carrying}`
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

	/**
	 * Which tanks get a card on each side. A free-for-all has a card per corner; against a line-up
	 * of enemies the player is on the left, the enemies now on the field on the right, and the
	 * ones still to come are a number.
	 */
	private cardSeats(): { left: number[]; right: number[]; waiting: number } {
		const tanks = this.game.fullState.tanks;
		if (!this.config.solo) return { left: [0, 3], right: [2, 1], waiting: 0 };
		const field = tanks.flatMap((k, i) => (i > 0 && k.alive ? [i] : []));
		return { left: [0], right: field.slice(0, 3), waiting: tanks.filter((k) => k.reserve).length };
	}

	private renderCard(i: number) {
		const tank: TankState | undefined = this.game.fullState.tanks[i];
		const p = this.config.players[i];
		if (!tank || !p) return '';
		const color = seatCss(p.color);
		const lives = livesOf(this.game.fullConst);
		const owned = Array.from({ length: WEAPON_COUNT }, (_, w) => w).filter((w) => tank.weapons & (1 << w));
		const tires = Array.from({ length: TIRE_COUNT }, (_, k) => k).filter((k) => tank.tires & (1 << k));
		const out = !tank.alive && tank.respawn === 0 && !tank.reserve;
		// The touch player's weapons and tyres are on the touch controls, where a tap picks them.
		const kit = i !== this.touchSeat;
		const bar = (value: number, max: number, cls: string, h: string) =>
			html`<div class="mt-1 ${h} overflow-hidden rounded bg-white/10">
				<div class="h-full ${cls}" style="width:${Math.max(0, Math.min(100, (100 * value) / max))}%"></div>
			</div>`;
		return html`<div
			class="relative h-[5.6rem] w-[15rem] overflow-hidden rounded-lg border-2 bg-black/60 px-2 py-1 text-[0.8rem] ${out ? 'opacity-40 grayscale' : ''}"
			style="border-color:${color}"
		>
			<div class="flex items-center justify-between gap-1 font-bold leading-tight">
				<span class="truncate" style="color:${color}">${seatLabel(this.config, i)}</span>
				${lives > 1 ? html`<span>❤️×${tank.lives + (tank.alive ? 1 : 0)}</span>` : ''}
				<span>🪙${tank.money}</span>
				<span>💥${tank.kills}</span>
			</div>
			${bar(tank.hp, tank.maxHp, 'bg-emerald-400', 'h-2.5')}
			<div class="flex gap-1">
				${bar(tank.mp, tank.maxMp, 'bg-sky-400', 'h-1.5 flex-1')}
				${bar(tank.sp, BASE_SP, 'bg-orange-400', 'h-1.5 w-1/4')}
			</div>
			${
				kit
					? html`<div
							class="mt-1 flex items-center gap-0.5 overflow-hidden whitespace-nowrap text-[0.95rem] leading-none"
							title=${`${t(WEAPONS[tank.weapon]!.name)} · ${t(TIRES[tank.tire]!.name)}`}
						>
							${owned.map(
								(w) =>
									html`<span
										class="rounded p-0.5 ${w === tank.weapon ? 'bg-accent/30 ring-2 ring-accent' : 'opacity-45'}"
										>${WEAPONS[w]!.emoji}${weaponBadge(tank, w)}</span
									>`
							)}
							${tank.carrying ? html`<span class="rounded bg-white/20 p-0.5">🪨</span>` : ''}
							<span class="mx-0.5 text-white/30">|</span>
							${tires.map(
								(k) =>
									html`<span
										class="rounded p-0.5 ${k === tank.tire ? 'bg-sky-400/30 ring-2 ring-sky-400' : 'opacity-45'} ${k === tank.tire && tank.dashCd > 0 ? 'grayscale' : ''}"
										>${TIRES[k]!.emoji}</span
									>`
							)}
							${tank.burn > 0 ? '🔥' : ''}
						</div>`
					: html`<div class="mt-1 truncate text-[0.75rem] text-white/70">
							${t(WEAPONS[tank.weapon]!.name)} · ${t(TIRES[tank.tire]!.name)}
						</div>`
			}
			${
				tank.respawn > 0
					? html`<div class="absolute inset-0 grid place-items-center bg-black/70 text-[1.1rem] font-black">
							${t('Back in {{n}}', { n: Math.ceil(tank.respawn / FPS) })}
						</div>`
					: out
						? html`<div
								class="absolute inset-0 grid place-items-center text-[1.6rem] font-black text-red-400"
							>
								💀
							</div>`
						: ''
			}
		</div>`;
	}

	private renderBanner() {
		// The result panel says it again, larger and with the scores: the banner makes way.
		if (!this.bannerShown || this.finished) return '';
		const o = outcomeOf(this.config, this.game.fullState);
		return html`<div class="pointer-events-none absolute inset-0 grid place-items-center bg-black/35">
			<div class="banner flex flex-col items-center">
				<span class="text-[6rem] leading-none">${o.emoji}</span>
				<span
					class="text-[7.5rem] font-black uppercase leading-none tracking-[0.06em]"
					style="color:${o.color};text-shadow:0 0 40px ${o.color}, 0 8px 0 rgba(0,0,0,.6)"
					>${o.text}</span
				>
			</div>
		</div>`;
	}

	render() {
		const s = this.game.fullState;
		const left = this.secondsLeft();
		const count = Math.ceil(s.phaseTimer / FPS);
		const name = this.config.level ? this.config.level.name : t(getRecipe(this.config.mapId).name);
		const heading =
			this.config.stage === undefined ? name : `${t('Stage {{n}}', { n: this.config.stage + 1 })} · ${name}`;
		const cards = this.cardSeats();
		const clock = s.overtime
			? t('Sudden death!')
			: left >= 0
				? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
				: '';
		return html`<div class="absolute inset-0 bg-[#10141c]"></div>
			<div class="canvas-host absolute inset-x-0 bottom-0 top-[6.4rem] touch-none"></div>
			<div class="hurt pointer-events-none absolute inset-0 opacity-0" style="background:${HURT_GLOW}"></div>
			<div class="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-2">
				<div class="flex gap-2">${cards.left.map((i) => this.renderCard(i))}</div>
				<div class="flex flex-col items-center gap-1">
					<button
						type="button"
						class="pointer-events-auto grid h-14 w-14 cursor-pointer place-items-center rounded-full border-2 border-white/30 bg-black/60 text-[1.6rem] hover:bg-white/15"
						title=${t('Pause')}
						@click=${this.pauseClicked}
					>
						⏸
					</button>
					<div class="flex max-w-[20rem] items-baseline gap-2 rounded bg-black/50 px-2 whitespace-nowrap">
						<span
							class="text-[1.3rem] font-black ${s.overtime ? 'animate-pulse text-red-400' : 'text-white/85'}"
							>${clock}</span
						>
						<span class="truncate text-[0.8rem] font-bold text-white/60">${heading}</span>
					</div>
				</div>
				<div class="flex items-start gap-2">
					${
						cards.waiting
							? html`<div
									class="rounded-lg border-2 border-white/25 bg-black/60 px-2 py-1 text-center text-[0.8rem] font-bold leading-tight"
									title=${t('Enemies still to come')}
								>
									<div class="text-[1.4rem] leading-none">🤖</div>
									+${cards.waiting}
								</div>`
							: ''
					}
					${cards.right.map((i) => this.renderCard(i))}
				</div>
			</div>
			<div class="touch-host pointer-events-none absolute inset-0"></div>
			${
				s.phase === Phase.ready
					? html`<div class="pointer-events-none absolute inset-0 grid place-items-center">
							<span class="text-[10rem] font-black text-white drop-shadow-[0_0_30px_rgba(0,0,0,0.9)]"
								>${count}</span
							>
						</div>`
					: ''
			}
			${this.renderBanner()}`;
	}
}
register(GameScreen);
