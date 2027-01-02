// The match screen: samples input, draws the newest state, and presents what happened.
//
// Which frame runs next, and with whose inputs, is `@hocti/netplay`'s `MatchRunner`: a fixed 60 Hz
// off real elapsed time when this machine plays by itself, and the same loop waiting on the other
// machines' inputs when a `session` was handed in. Sound, the red flash and the result wait for a
// frame to be confirmed; the picture does not. The HUD is DOM, laid
// over a full-screen canvas: one card per tank along the top, the clock and a pause button in the
// middle, and the touch controls — when this machine uses them — along the bottom.
// The only things drawn in the canvas are pinned to a game object (see render.ts).
//
// The mouse aims for keyboard 1's seat (`mouseAim.ts`): the turret points at the pointer, the
// left button fires and the right one is the special weapon — so a right-click is not "back"
// while a match is running.
import { AlertPanel, register, html, UIMaster, renderKeyText, glyphCtxForPlayer } from 'domgameui';
import type { LeaveReason } from '@domgame-netkit/netlobby';
import { MatchRunner } from '@domgame-netkit/netplay';
import { ControlWrap, ControllerId, GamepadMaster, localSeats, PAUSE, UIInputMode, type InputGroup } from 'controlwrap';
import { sfx, type SfxName } from '../audio/sfx';
import type { AssetProgress } from 'platform_env';
import { prepareMatch } from '../game/iconTextures';
import { hiddenNow } from '../clock';
import { t, t2 } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import { FPS, TUNE } from '../game/constants';
import { adaptInputs, aimHeading, mouseSeat, padInUse, seatControllers, type MouseAim } from '../game/inputAdapter';
import {
	ITEMS,
	Item,
	NO_BOMB,
	NO_SPECIAL,
	TIRES,
	TIRE_COUNT,
	WEAPONS,
	WEAPON_COUNT,
	Weapon,
	isHeld,
	isTool,
} from '../game/items';
import { BossMove, HERO_ARMS, isHero } from '../game/boss';
import { getRecipe } from '../game/maps';
import { TanksSim, type TanksMatchSession } from '../game/matchGame';
import { seatCss } from '../game/palette';
import { teamScores } from '../game/score';
import type { Arena, ArenaConstructor } from '../game/arena';
import { livesOf, type TanksGame } from '../game/TanksGame';
import {
	SOLO_CONTROLLER,
	Phase,
	type Ev,
	type MatchConfig,
	type TankInput,
	type TankState,
	type TanksState,
} from '../game/types';
import { TouchControls, touchControlsOn } from '../components/TouchControls';
import { MousePointer } from '../mouseAim';
import { RETURN_CHANNEL, depart } from '../net/recovery';
import {
	takeStart,
	readSetup,
	consumeContinuation,
	acceptReturn,
	endMatch,
	isHostHere,
	lobby,
	memberName,
	roomMatch,
	sessionClosed,
} from '../net/online';
import { openRoomPanel, roomNotice } from '../net/roomPanel';
import { settings } from '../store/settings';
import { isTeamVersus, outcomeOf, roomOverText, seatLabel, seatTag, teamLabel } from './labels';
import { roomPanelLabel } from './roomPanelLabel';
import { controllerMissing } from '../net/roomStatus';
import { claimingController, missingSeats, rebindSeat, remappable, replaySeats } from './controllerSeats';
import { reassignRemembered } from './JoinScreen';
import { pauseKeyDown } from './pauseKey';
import { AnimScreen } from './transitions';
import '../components';

const replayControllers = new WeakMap<TanksMatchSession, MatchConfig['players']>();
const HERO_ICONS: readonly string[] = HERO_ARMS.map((arm) => arm.icon);

/**
 * What the pause menu's armory hands out: a weapon, a special weapon and a bomb (−1: leave the slot
 * as it is), a tyre, and the developer panel's switches (`Dev`).
 */
export type ArmoryChoice = { weapon: number; special: number; bomb: number; tire: number; dev: number };

/** How long "somebody left" stays on screen. */
const NOTE_MS = 4000;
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
	shrink: 'alarm',
	collapse: 'blast',
	charged: 'rail',
	spent: 'deny',
	fuse: 'buy',
	crown: 'buy',
	windup: 'windup',
	lock: 'lock',
	weak: 'weak',
	arm: 'gear',
};

function badge(text: string) {
	return text ? html`<sup class="ml-px text-[0.6em] font-black text-amber-300">${text}</sup>` : '';
}

export class GameScreen extends AnimScreen {
	static readonly tag = 'app-game';
	static suspendOnExit = false;

	config!: MatchConfig;
	/** The networked match, when this one is. The runner owns it from here on. */
	session?: TanksMatchSession;
	/** Unset until the match is built: with a session, not until the host's config has arrived. */
	game?: TanksGame;
	/** The controller that opened the pause menu; `ControllerId.SYSTEM` is a keyboard's Escape. */
	pausedBy: number = ControllerId.SYSTEM;
	/** What the pause menu's armory is set to (`MatchConfig.armory`), until the match runs again. */
	armoryChoice?: ArmoryChoice;
	/** The armory's picks, handed to the simulation one a frame once the match runs again, each on its seat. */
	private armoryPicks: { seat: number; pick: Partial<TankInput> }[] = [];
	/** The developer panel is open in the pause menu (F1 there, offline only; owner 2026-12-15) for the rest of the match. */
	devOpen = false;

	private readonly runner = new MatchRunner<TanksState, TankInput, TanksSim, MatchConfig>({
		frameSeconds: 1 / FPS,
		present: (confirmed) => this.present(confirmed),
	});
	private pausePanel?: HTMLElement & { close(): Promise<void>; requestUpdate(): void };
	/** "Bob left the match." */
	private note = '';
	private noteTimer = 0;
	/** The machines the match is waiting for: out of contact, not given up on. */
	private readonly missing = new Set<string>();
	private missingTimer = 0;
	/** This machine is on its way out of a networked match: nothing more is simulated or said. */
	private leaving = false;
	private offs: (() => void)[] = [];

	private ready = false;
	private progress?: AssetProgress;
	private sentProgress = -1;
	private departed = new Set<string>();
	private pending = new Set<string>();

	private publishProgress(percent: number): void {
		if (!this.session || !this.isConnected || this.leaving || this.sentProgress === percent) return;
		this.sentProgress = percent;
		void lobby()
			?.setSelfData({ load: percent < 0 ? null : String(percent) })
			.catch(() => {});
	}
	private renderer?: Arena;
	private resizeObserver?: ResizeObserver;
	private touch?: TouchControls;
	/** The seat the touch controls drive, or −1. */
	private touchSeat = -1;
	private mouse?: MousePointer;
	/** The seat the mouse aims for, or −1. */
	private mouseSeat = -1;
	/** Seats played on this machine: the camera follows them, and their hits are felt. */
	private humans: number[] = [];
	private bannerShown = false;
	private pinch = new Map<number, { x: number; y: number }>();
	private pinchFrom = 0;
	private paused = false;
	/** False from a resume, and while a panel is open, until the pause key is let go — see `pauseKeyDown`. */
	private pauseArmed = true;
	private finished = false;
	private hudKey = '';

	/** Nobody on this machine plays in this match: it is here to see it. */
	get watching(): boolean {
		return !!this.session && this.humans.length === 0;
	}

	connectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.checkSeats);
		pads.addListener('remove', this.checkSeats);
		this.runner.session = this.session;
		if (!this.session) this.build(this.config);
		// The right button is the special weapon while the match runs; behind a panel it is still "back".
		this.onContext = () => {
			if (this.paused || this.finished) UIMaster.instance.sendUITap('cancel');
		};
		super.connectedCallback();
	}

	/** The simulation and who on this machine plays in it. A seat nobody here drives has controller −1. */
	private build(config: MatchConfig): void {
		this.config = config;
		const sim = new TanksSim(config);
		this.game = sim.game;
		this.runner.game = sim;
		this.humans = config.players.flatMap((p, i) => (!p.cpu && p.controllerIndex !== -1 ? [i] : []));
		this.touchSeat = touchControlsOn()
			? config.players.findIndex(
					(p) =>
						!p.cpu && (p.controllerIndex === ControllerId.VIRTUAL || p.controllerIndex === SOLO_CONTROLLER)
				)
			: -1;
		this.mouseSeat = mouseSeat(config.players);
		this.checkSeats();
	}

	protected firstUpdated(): void {
		const session = this.session;
		if (!session) {
			void this.prepare();
			return;
		}
		session.onStart(() => {
			this.runner.start();
			this.publishProgress(-1);
			const previous = consumeContinuation();
			if (previous && this.game && isHostHere()) {
				this.game.restore(previous);
				this.runner.commitLoad();
			}
			this.applyDepartures();
			this.checkReturn();
			this.requestUpdate();
		});
		this.wire(session);
		// The host's match arrives, is built and is on screen: only then is this machine ready.
		session.onConfig((config) => {
			const previous = replayControllers.get(session);
			this.build(previous ? { ...config, players: replaySeats(config.players, previous) } : config);
			void this.prepare();
			this.requestUpdate();
		});
	}

	private async prepare(): Promise<void> {
		try {
			const mode = settings.get().view.mode === '2D' ? '2D' : '3D';
			const [module] = await Promise.all([
				mode === '2D' ? import('../game/render') : import('../game/render3d'),
				prepareMatch(
					this.config,
					(progress) => {
						this.progress = progress;
						// Leave the final step for texture upload and the first draw.
						const fraction = progress.totalBytes
							? progress.bytes / progress.totalBytes
							: progress.files / Math.max(1, progress.totalFiles);
						this.publishProgress(Math.min(95, 5 * Math.floor(fraction * 20)));
						this.requestUpdate();
					},
					mode
				),
			]);
			if (!this.isConnected || this.leaving) return;
			this.mount(module.TanksRenderer);
			const renderer = this.renderer!;
			await renderer.ready;
			if (this.renderer !== renderer || this.leaving) return;
			renderer.draw(this.game!.fullState);
			this.ready = true;
			this.publishProgress(100);
			this.session?.declareReady();
			this.requestUpdate();
		} catch (error) {
			console.error('[match] Could not prepare the arena', error);
			if (!this.isConnected || this.leaving) return;
			if (this.session) {
				roomNotice(t('Could not load the arena. Please try again.'));
				this.leaveOnline();
				return;
			}
			this.leaving = true;
			ControlWrap.getInstance().uiInputMode = UIInputMode.single;
			await AlertPanel.alert(html`${t('Could not load the arena. Please try again.')}`).catch(() => {});
			if (this.isConnected) nav.toOrigin();
		}
	}

	private mount(Renderer: ArenaConstructor): void {
		const game = this.game!;
		const host = this.querySelector('.canvas-host') as HTMLElement;
		this.renderer = new Renderer(
			host,
			game.fullConst,
			this.config.players.map((_, i) => seatTag(this.config, i))
		);
		if (this.mouseSeat >= 0) this.mouse = new MousePointer(this);
		this.renderer.focus = this.humans;
		this.renderer.centered = this.touchSeat >= 0;
		this.renderer.zoom = settings.get().view.zoom / 100;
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
			if (host.clientWidth > 0 && host.clientHeight > 0) this.renderer?.resize();
		});
		this.resizeObserver.observe(host);
	}

	disconnectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.checkSeats);
		pads.removeListener('remove', this.checkSeats);
		controllerMissing(false);
		for (const off of this.offs.splice(0)) off();
		clearTimeout(this.noteTimer);
		clearInterval(this.missingTimer);
		this.runner.dispose();
		if (this.session) sessionClosed(this.session);
		this.resizeObserver?.disconnect();
		this.mouse?.dispose();
		this.renderer?.destroy();
		this.renderer = undefined;
		super.disconnectedCallback();
	}

	getHints() {
		return null;
	}

	private disconnectedSeats: number[] = [];
	get maySwitchControllers(): boolean {
		return this.config.players.some(remappable);
	}
	private checkSeats = (): void => {
		if (!this.config) return;
		this.disconnectedSeats = missingSeats(
			this.config.players,
			localSeats().map((d) => d.controllerIndex)
		);
		controllerMissing(!this.finished && this.disconnectedSeats.length > 0);
		this.requestUpdate();
		this.pausePanel?.requestUpdate();
	};
	reassign(seat: number, target: number): void {
		if (!this.ready || this.finished || this.leaving || !this.isConnected) return;
		const players = rebindSeat(
			this.config.players,
			seat,
			target,
			localSeats().map((d) => d.controllerIndex)
		);
		if (!players) return;
		const from = this.config.players[seat]!.controllerIndex;
		this.config = { ...this.config, players };
		reassignRemembered(from, target);
		this.mouseSeat = mouseSeat(players);
		if (this.mouseSeat < 0) {
			this.mouse?.dispose();
			this.mouse = undefined;
		} else this.mouse ??= new MousePointer(this);
		this.checkSeats();
		this.say(t('{{name}} switched controllers.', { name: seatLabel(this.config, seat) }));
	}
	private renderDisconnected() {
		const seat = this.disconnectedSeats[0];
		if (seat === undefined || this.finished || this.paused) return '';
		const spare = localSeats().filter(
			(d) => !this.config.players.some((p) => p.controllerIndex === d.controllerIndex)
		);
		return html`<div class="pointer-events-none absolute inset-x-0 bottom-8 text-center">
			<span class="tank-hud-notice px-5 py-3 text-[1.2rem] font-bold"
				>${t('{{name}} lost a controller. Reconnect or switch in Pause.', { name: seatLabel(this.config, seat) })}
				${spare.map((d) => html`<span class="ml-3">${d.code} ${renderKeyText('%fire%', glyphCtxForPlayer(d.controllerIndex))}</span>`)}</span
			>
		</div>`;
	}

	/** UIMaster feeds full game input only while this answers true. */
	wantsGameInput(): boolean {
		return !this.paused && !this.finished;
	}

	captureAllInput(ips: InputGroup): boolean {
		if (this.paused || this.finished || this.leaving) return false;
		if (!this.ready) {
			this.session?.tick();
			return true;
		}
		// The press that closes a panel over the match is not a press in the match.
		if (UIMaster.instance.hasPanel) this.pauseArmed = false;
		else if (!this.pauseArmed) this.pauseArmed = !pauseKeyDown(ips);
		const by = this.pauseArmed && this.game ? this.pauseRequestedBy(ips) : undefined;
		if (by !== undefined) {
			this.openPause(by);
			if (!this.watching) return true;
		}

		const missing = this.disconnectedSeats[0];
		if (missing !== undefined && !UIMaster.instance.hasPanel && this.pauseArmed) {
			const spare = claimingController(ips, this.config.players);
			if (spare !== undefined) this.reassign(missing, spare);
		}
		const step = this.runner.advance(() => {
			const inputs = adaptInputs(
				ips,
				this.config.players,
				this.touch?.sample(),
				this.mouseAim(ips),
				settings.get().controls.autoAim,
				!settings.get().controls.autoEquip
			);
			const next = this.armoryPicks[0];
			if (next && inputs[next.seat] && this.takesInput(next.seat)) {
				this.armoryPicks.shift();
				inputs[next.seat] = { ...inputs[next.seat]!, ...next.pick };
			}
			return inputs;
		});
		const game = this.game;
		if (!game || step === 'handshake' || step === 'finished') return true;
		if (!hiddenNow()) this.renderer?.draw(game.fullState);
		const mine = game.fullState.tanks[this.touchSeat];
		if (mine) this.touch?.sync(mine, this.heroArms(game.fullState));
		this.syncHud();
		return true;
	}

	/** The armaments of the touch seat's boss, for the touch controls' icons; undefined when it is a tank. */
	private heroArms(s: TanksState): { icons: readonly string[]; current: number } | undefined {
		if (!isHero(this.match.fullConst, this.touchSeat)) return undefined;
		const boss = s.bosses.find((b) => b.tank === this.touchSeat);
		return boss ? { icons: HERO_ICONS, current: boss.arm } : undefined;
	}

	/**
	 * This frame's reading of the mouse, for the seat it aims for. On the seat every controller
	 * drives, picking up a pad puts the mouse to rest until it is moved again.
	 */
	private mouseAim(ips: InputGroup): MouseAim | undefined {
		const mouse = this.mouse;
		const tank = this.game?.fullState.tanks[this.mouseSeat];
		const press = mouse?.take();
		const stepOnly = press ? { aim: -1, fire: false, special: false, bomb: false, press } : undefined;
		if (!mouse?.live || !tank?.alive || !this.renderer) return stepOnly;
		if (this.config.players[this.mouseSeat]!.controllerIndex === SOLO_CONTROLLER && padInUse(ips)) {
			mouse.rest();
			return stepOnly;
		}
		const [x, y] = this.renderer.toWorld(mouse.x, mouse.y);
		return {
			aim: aimHeading(x - tank.x, y - tank.y),
			fire: mouse.left,
			special: mouse.right,
			bomb: mouse.middle,
			press,
		};
	}

	/**
	 * A frame that will not be simulated again: what a rollback could not take back happens here.
	 * True once the match is over and this screen is done with frames.
	 */
	private present(s: TanksState): boolean {
		const events = s.events;
		this.renderer?.consume(events, s);
		this.renderer?.feel(events, s);
		for (const e of events) {
			const sound = SOUNDS[e.k];
			if (sound) sfx(sound);
			if (e.k === 'hit' && this.humans.includes(e.n)) this.glow(0.85, 450);
			if (e.k === 'boom' && this.humans.includes(e.n)) this.glow(1, 1100);
			if (e.k === 'end') this.finish(s);
		}
		if (s.phase === Phase.ended && !this.bannerShown) {
			this.bannerShown = true;
			this.requestUpdate();
		}
		return this.finished;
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

	private finish(state: TanksState): void {
		this.finished = true;
		controllerMissing(false);
		this.touch?.release();
		if (this.touch) this.touch.hidden = true;
		this.requestUpdate();
		ControlWrap.getInstance().uiInputMode = UIInputMode.single;
		const panel = document.createElement('app-result');
		Object.assign(panel, { config: this.config, state, online: !!this.session });
		void UIMaster.instance.showPanel(panel as never);
	}

	//the other machines============================================================

	/**
	 * What a networked match asks of this screen: stop when everybody stops, carry on without a
	 * machine that went away, and end when the host — whose page is the room — is gone.
	 */
	private wire(session: TanksMatchSession): void {
		this.runner.wire(session);
		session.onPeerLost((id, wasHost, why) => {
			if (this.leaving) return;
			this.setMissing(id, false);
			if (id === lobby()?.self?.id)
				this.matchOver(t('You were out of contact for too long. The match went on without you.'));
			else if (wasHost)
				this.matchOver(
					why === 'left' ? t('The host ended the match.') : t('The connection to the host was lost.')
				);
			else this.dropPeer(id, why === 'left' ? t2('{{who}} left the match.') : t2('{{who}} lost connection.'));
		});
		session.onConnection((id, what) => {
			const back = what === 'resumed' && this.missing.has(id);
			this.setMissing(id, what === 'interrupted');
			if (back) this.say(t('{{who}} is back.', { who: this.nameOf(id) }));
		});
		// Said out loud, with the frame: a silent desync is two players arguing about what happened.
		session.onDesync((frame) => this.say(t('Out of sync at frame {{n}}.', { n: frame })));
		session.onPauseChange((info) => {
			if (!info) {
				this.setPaused(false);
				this.closePause();
				this.applyDepartures();
			} else if (!this.paused) {
				this.closePause();
				this.setPaused(true);
				this.showPause();
			} else this.pausePanel?.requestUpdate();
		});
		const room = lobby();
		if (!room) return;
		this.offs.push(
			room.on('memberLeave', ({ id }) => {
				this.dropPeer(id);
				this.checkReturn();
			}),
			room.on('message', ({ ch }) => {
				if (ch === RETURN_CHANNEL) this.checkReturn();
			}),
			room.on('memberDataChanged', () => {
				if (!this.runner.started) this.requestUpdate();
			}),
			room.on('roomClosed', ({ reason }) => this.roomGone(reason)),
			room.on('roomDataChanged', () => this.roomChanged())
		);
	}

	/** The host is back in the room: the match is over for everybody. */
	private roomChanged(): void {
		const room = lobby()?.room;
		if (!room || this.leaving) return;
		if (roomMatch(room)) {
			const next = takeStart();
			if (next) {
				this.leaving = true;
				if (this.config) replayControllers.set(next.session, this.config.players);
				nav.toGame(next.config, { kind: 'online' }, next.session);
			}
			return;
		}
		if (this.finished) this.toRoom();
		else this.matchOver(t('The host ended the match.'));
	}

	/** `note` says why, about a machine still in the room; one that left the room has been announced already. */
	private dropPeer(id: string, note = ''): void {
		const plays = !!this.session?.seatsForPeer(id).length;
		this.setMissing(id, false);
		this.runner.dropPeer(id);
		if (plays && isHostHere() && !this.departed.has(id)) {
			this.departed.add(id);
			this.pending.add(id);
			this.applyDepartures();
		}
		if (!note || !plays || this.finished) return;
		this.say(t(note, { who: this.nameOf(id) }));
	}

	private checkReturn(): void {
		if (this.runner.started && this.game && !this.leaving && !this.finished && isHostHere())
			acceptReturn(this.config, this.game.fullState);
	}

	private applyDepartures(): void {
		const room = lobby()?.room;
		if (
			!this.pending.size ||
			!room ||
			!this.game ||
			!this.runner.started ||
			this.finished ||
			this.leaving ||
			!isHostHere()
		)
			return;
		const policy = readSetup(room)?.departure ?? 'idle';
		if (this.session?.pause && policy !== 'pause') return;
		const seats = [...this.pending].flatMap((id) => this.session?.seatsForPeer(id) ?? []);
		this.pending.clear();
		if (policy === 'pause') {
			if (!this.session?.pause) this.session?.requestPause(this.game.fullState.tick);
		} else if (policy !== 'idle') {
			this.game.restore(depart(this.game.fullState, seats, policy));
			this.runner.commitLoad();
		}
	}

	private nameOf(id: string): string {
		const seat = this.session?.seatsForPeer(id)[0];
		return memberName(id) || (seat === undefined ? '' : seatLabel(this.config, seat));
	}

	/** A machine that only watches holds nobody up, unless it is the host. */
	private setMissing(id: string, missing: boolean): void {
		const holdsUp = id === lobby()?.room?.hostId || !!this.session?.seatsForPeer(id).length;
		if (missing && holdsUp) this.missing.add(id);
		else this.missing.delete(id);
		clearInterval(this.missingTimer);
		if (this.missing.size) this.missingTimer = window.setInterval(() => this.requestUpdate(), 250);
		this.requestUpdate();
	}

	private renderMissing() {
		const ids = [...this.missing];
		if (!ids.length || this.finished || this.leaving) return '';
		const left = ids.map((id) => this.session?.peerStats(id)).map((s) => (s ? s.timeoutMs - s.silentMs : 0));
		const seconds = Math.max(0, Math.ceil(Math.max(...left) / 1000));
		return html`<div
			class="missing pointer-events-none absolute left-1/2 top-[30%] flex -translate-x-1/2 items-center gap-5 tank-hud-notice px-7 py-3"
		>
			<div>
				<div class="text-[1.4rem] font-black">
					${t('No contact with {{who}}', { who: ids.map((id) => this.nameOf(id)).join(' · ') })}
				</div>
				<div class="text-[1.1rem] font-bold text-white/80">${t('Reconnecting…')}</div>
			</div>
			<div class="text-[2.8rem] font-black tabular-nums leading-none">${seconds}</div>
		</div>`;
	}

	/** A line over the arena for a few seconds. */
	private say(note: string): void {
		this.note = note;
		this.requestUpdate();
		clearTimeout(this.noteTimer);
		this.noteTimer = window.setTimeout(() => {
			this.note = '';
			this.requestUpdate();
		}, NOTE_MS);
	}

	private roomGone(reason: LeaveReason): void {
		if (this.leaving) return;
		this.leaving = true;
		this.closePause();
		ControlWrap.getInstance().uiInputMode = UIInputMode.single;
		void AlertPanel.alert(html`${roomOverText(reason)}`)
			.catch(() => {})
			.then(() => nav.toOnline());
	}

	private toRoom(): void {
		this.leaving = true;
		nav.toRoom();
	}

	/** The match ended under this player, and the room goes on. */
	private matchOver(why: string): void {
		if (this.leaving || this.finished) return;
		roomNotice(why);
		this.toRoom();
	}

	/**
	 * Out of a networked match by this player's own choice, and back to the room. The others play on
	 * without a guest; the host takes everybody along.
	 */
	leaveOnline(): void {
		if (this.leaving) return;
		this.session?.declareLeaving();
		if (isHostHere()) void endMatch().catch(() => {});
		this.toRoom();
	}

	/** Who stopped the match and whether it may go on, or null when this machine plays alone. */
	get pauseInfo(): { by: string; mayResume: boolean } | null {
		const info = this.session?.pause;
		if (!info || !this.session) return null;
		return { by: info.self ? '' : memberName(info.by), mayResume: this.session.mayResume() };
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

	/** Online a pause is asked for: the session's announcement, on every machine at once, is what opens the menu. */
	private openPause(by: number): void {
		this.pausedBy = by;
		if (!this.session) {
			this.setPaused(true);
			this.showPause();
			return;
		}
		if (this.watching) {
			// The match is the players' to stop: this machine gets the menu, over a match that goes on.
			ControlWrap.getInstance().uiInputMode = UIInputMode.single;
			this.showPause();
			return;
		}
		if (this.runner.started && !this.session.pause && this.game)
			this.session.requestPause(this.game.fullState.tick);
	}

	private showPause(): void {
		const panel = document.createElement('app-pause') as NonNullable<GameScreen['pausePanel']>;
		Object.assign(panel, { game: this });
		this.pausePanel = panel;
		void UIMaster.instance.showPanel(panel as never);
	}

	private closePause(): void {
		const panel = this.pausePanel;
		if (panel)
			void document.querySelector<HTMLElement & { close(): Promise<void> }>('app-controller-seats')?.close();
		this.pausePanel = undefined;
		void panel?.close();
	}

	/** What Settings › Controls may have changed from the pause menu: the camera's zoom, and where the touch controls sit. */
	private applyControls(): void {
		this.checkSeats();
		if (this.renderer) this.renderer.zoom = settings.get().view.zoom / 100;
		if (!this.touch) return;
		const fresh = document.createElement(TouchControls.tag) as TouchControls;
		this.touch.replaceWith(fresh);
		this.touch = fresh;
	}

	/** The pause menu's Resume: the thing itself offline, a request the session may refuse online. */
	resumeMatch(): void {
		if (this.watching && !this.paused) {
			this.closePause();
			this.applyControls();
			ControlWrap.getInstance().uiInputMode = UIInputMode.multi;
			return;
		}
		if (this.session) {
			this.session.requestResume();
			return;
		}
		this.closePause();
		this.setPaused(false);
	}

	private pauseClicked = (): void => {
		if (!this.paused && !this.finished) this.openPause(ControllerId.SYSTEM);
	};

	/** The seat the armory equips: the solo seat of a drawn level that has one, otherwise −1. */
	get armorySeat(): number {
		return this.config.armory ? this.config.players.findIndex((p) => p.controllerIndex === SOLO_CONTROLLER) : -1;
	}

	/**
	 * The seat the pause menu equips: the armory's, or with the developer panel open the seat of
	 * whoever paused (the first human seat if that was no seat's controller). −1: none.
	 */
	get gearSeat(): number {
		if (this.armorySeat >= 0) return this.armorySeat;
		if (!this.devOpen || this.session) return -1;
		const players = this.config.players;
		const by = players.findIndex((p) => !p.cpu && p.controllerIndex === this.pausedBy);
		if (by >= 0) return by;
		return this.touchSeat >= 0 ? this.touchSeat : players.findIndex((p) => !p.cpu);
	}

	/** Whether the next frame reads seat `seat`'s input: not in the countdown, the last frames, or while its tank is down. */
	private takesInput(seat: number): boolean {
		const s = this.game?.fullState;
		return s?.phase === Phase.play && s.tanks[seat]?.alive === true;
	}

	/** The armory's choice, as the picks that make the tank match it: the developer's switches first, so the rest are allowed. */
	private takeArmoryChoice(): void {
		const choice = this.armoryChoice;
		const seat = this.gearSeat;
		const tank = this.game?.fullState.tanks[seat];
		this.armoryChoice = undefined;
		if (!choice || !tank) return;
		const push = (pick: Partial<TankInput>) => this.armoryPicks.push({ seat, pick });
		if (choice.dev !== tank.dev) push({ dev: choice.dev });
		if (choice.weapon !== tank.weapon) push({ weaponPick: choice.weapon });
		if (choice.special >= 0 && choice.special !== tank.special) push({ weaponPick: choice.special });
		if (choice.bomb >= 0 && choice.bomb !== tank.bomb) push({ weaponPick: choice.bomb });
		if (choice.tire !== tank.tire) push({ tirePick: choice.tire });
	}

	setPaused(paused: boolean): void {
		if (!paused) {
			this.takeArmoryChoice();
			this.applyControls();
		}
		this.paused = paused;
		this.mouse?.rest();
		this.touch?.release();
		if (this.touch) this.touch.hidden = paused;
		if (!paused) this.pauseArmed = false;
		// Time spent in the menu must not be repaid as one big step on resume.
		this.runner.pauseChanged(paused);
		// A pause menu is driven by whoever reached for a controller; the match is read per seat.
		ControlWrap.getInstance().uiInputMode = paused ? UIInputMode.single : UIInputMode.multi;
	}

	//hud===========================================================================

	/** The match, for the HUD — which is only drawn once there is one. */
	private get match(): TanksGame {
		if (!this.game) throw new Error('the match is not built yet');
		return this.game;
	}

	private syncHud(): void {
		const s = this.match.fullState;
		const key = [
			s.phase,
			Math.ceil(s.phaseTimer / FPS),
			this.secondsLeft(),
			s.shrinking,
			s.crown?.wearer,
			...s.tanks.map(
				(k) =>
					`${k.alive}${k.reserve}${k.lives}|${Math.ceil(k.respawn / FPS)}|${Math.ceil(k.hp)}/${k.maxHp}|${Math.ceil(k.armor)}|${Math.round(k.mp / 2)}/${k.maxMp}|${k.money}|${k.kills}|${k.score}|${k.burn > 0}|${k.weapons}|${k.weapon}|${k.charger}|${k.special}|${Math.ceil(k.rounds)}|${Math.ceil(k.boost / FPS)}|${Math.ceil(k.haste / FPS)}|${Math.ceil(k.shield / FPS)}|${Math.ceil(k.twin / FPS)}|${Math.ceil(k.triple / FPS)}|${k.swing > 0 ? k.swingWith : -1}|${k.tires}|${k.tire}|${k.dashCd > 0}|${k.bomb}|${k.bombCd > 0}`
			),
		].join(';');
		if (key === this.hudKey) return;
		this.hudKey = key;
		this.requestUpdate();
	}

	private secondsLeft(): number {
		const limit = this.config.timeLimitSec;
		if (!limit) return -1;
		return Math.max(0, limit - Math.max(0, Math.floor((this.match.fullState.tick - TUNE.READY_FRAMES) / FPS)));
	}

	/**
	 * Which tanks get a card. A free-for-all has a card per corner. Against a line-up of enemies
	 * only the player has one: the enemies are a number, those on the field and those still to
	 * come — or, against bosses, their HP.
	 */
	private cardSeats(): { left: number[]; right: number[]; foes: number; bosses: number[] } {
		const tanks = this.match.fullState.tanks;
		if (!this.config.solo) return { left: [0, 3], right: [2, 1], foes: -1, bosses: [] };
		const players = this.config.players;
		const bosses = this.match.fullState.bosses.map((b) => b.tank).filter((i) => players[i]!.cpu);
		const counted = (i: number) =>
			!!players[i]!.cpu && (!this.config.targets || !!players[i]!.target) && !players[i]!.respawn;
		const foes = tanks.filter((k, i) => counted(i) && (k.alive || k.reserve || k.respawn > 0)).length;
		// Players together at one machine: a card each, two at most on the left and the rest on the right.
		const humans = players.flatMap((p, i) => (p.cpu ? [] : [i]));
		return { left: humans.slice(0, 2), right: humans.slice(2), foes: bosses.length ? -1 : foes, bosses };
	}

	/** A boss's HP. With several, one slim row each, edged in the colour its hull is drawn in. */
	private renderBossBar(i: number, several: boolean) {
		const tank = this.match.fullState.tanks[i]!;
		const hp = Math.max(0, tank.hp);
		const fill = html`<div class="h-full tank-meter-danger" style="width:${(100 * hp) / tank.maxHp}%"></div>`;
		if (several)
			return html`<div
				class="flex w-[17rem] items-center gap-2 tank-hud-card px-2 py-[0.15rem] text-[0.95rem] font-black leading-none ${tank.alive ? '' : 'opacity-40 grayscale'}"
				style="--hud-seat:${seatCss(this.config.players[i]!.color)}"
			>
				<span class="shrink-0">${icon('ui-boss')}</span>
				<div class="h-[0.75rem] min-w-0 flex-1 overflow-hidden tank-meter">${fill}</div>
				<span class="w-[2.6em] shrink-0 text-right tabular-nums">${Math.ceil(hp)}</span>
			</div>`;
		return html`<div
			class="w-[20rem] tank-hud-card tank-hud-danger px-3 py-2 font-black leading-tight"
		>
			<div class="flex items-center justify-between text-[1.2rem]">
				<span class="text-red-300"
					>${icon('ui-boss')} ${this.config.players[i]!.robot ? t('Giant robot') : t('Boss')}</span
				>
				<span class="tabular-nums">${Math.ceil(hp)}</span>
			</div>
			<div class="mt-1 h-[1.1rem] overflow-hidden tank-meter">${fill}</div>
			<div class="mt-1 text-[0.85rem] font-bold text-amber-300">
				${this.config.players[i]!.robot ? t('Weak point: its chest, open in the eye beam and the stomp') : t('Weak point: its back')}
			</div>
		</div>`;
	}

	/**
	 * The blow weapons a tank owns, apart from its card: they swing by themselves, so nothing else
	 * on screen says they are there (owner, 2026-12-13). Lit while one swings.
	 */
	private renderTools(tank: TankState, tools: readonly number[], big: boolean) {
		if (!tools.length) return '';
		return html`<div
			class="flex w-fit items-center gap-[0.3em] tank-hud-strip px-2 py-[0.15em] leading-none ${big ? 'text-[1.5rem]' : 'text-[1rem]'}"
		>
			<span class="text-[0.55em] font-bold text-white/75">${t('Melee')}</span>
			${tools.map(
				(w) =>
					html`<span
						class="tank-hud-gear p-[0.1em] ${tank.swing > 0 && tank.swingWith === w ? 'bg-amber-300/40 ring-2 ring-amber-300' : ''}"
						title=${t(WEAPONS[w]!.name)}
						>${icon(WEAPONS[w]!.icon)}</span
					>`
			)}
		</div>`;
	}

	/** One labelled bar of a card: what it is, how full, and the number. */
	private renderBar(label: string, value: number, max: number, cls: string) {
		const shown = Math.max(0, Math.ceil(value));
		return html`<div class="flex items-center gap-[0.4em] leading-none">
			<span class="w-[4.4em] shrink-0 whitespace-nowrap text-[0.82em] font-bold text-white/80">${label}</span>
			<div class="h-[0.7em] min-w-0 flex-1 overflow-hidden tank-meter">
				<div class="h-full ${cls}" style="width:${Math.max(0, Math.min(100, (100 * value) / max))}%"></div>
			</div>
			<span class="w-[2.2em] shrink-0 text-right text-[0.82em] font-black tabular-nums">${shown}</span>
		</div>`;
	}

	/**
	 * The player's card when they are a boss (F1, or a stage held down): HP and armour, the
	 * armaments fire steps through (swap picks; the jump greyed while it cools down), the pillar of
	 * light and the charge, each greyed with the seconds left until it is ready.
	 */
	private renderHeroCard(i: number) {
		const s = this.match.fullState;
		const tank = s.tanks[i]!;
		const boss = s.bosses.find((b) => b.tank === i)!;
		const color = seatCss(this.config.players[i]!.color);
		const ready = (frames: number) => badge(frames > 0 ? String(Math.ceil(frames / FPS)) : '');
		return html`<div
			class="w-[36rem] tank-hud-card px-2 py-1 text-[1.1rem] ${tank.alive ? '' : 'opacity-40 grayscale'}"
			style="--hud-seat:${color}"
		>
			<div class="flex items-center justify-between gap-2 font-bold leading-tight">
				<span style="color:${color}">${icon('ui-boss')} ${seatLabel(this.config, i)}</span>
				<span>${icon('ui-kills')}${tank.kills}</span>
			</div>
			<div class="mt-[0.3em] flex flex-col gap-[0.2em]">
				${this.renderBar(t('HP'), tank.hp, tank.maxHp, 'tank-meter-hp')}
				${tank.maxArmor > 0 ? this.renderBar(t('Armour'), tank.armor, tank.maxArmor, 'tank-meter-armour') : ''}
			</div>
			<div class="mt-[0.35em] flex items-center gap-[0.15em] whitespace-nowrap text-[1.9rem] leading-none">
				${HERO_ARMS.map(
					(arm, k) =>
						html`<span
							class="pointer-events-auto tank-hud-gear p-[0.1em] ${k === boss.arm ? 'bg-accent/30 ring-2 ring-accent' : 'opacity-45'} ${arm.move === BossMove.jump && boss.cool > 0 ? 'grayscale' : ''}"
							@pointerdown=${() => this.touch?.pick(k)}
							title=${t(arm.name)}
							>${icon(arm.icon)}${arm.move === BossMove.jump ? ready(boss.cool) : ''}</span
						>`
				)}
				<span class="mx-[0.1em] text-white/30">|</span>
				<span
					class="tank-hud-gear p-[0.1em] ${tank.specialCd > 0 ? 'opacity-40 grayscale' : 'bg-fuchsia-400/30 ring-2 ring-fuchsia-400'}"
					>${icon('w-aurora')}${ready(tank.specialCd)}</span
				>
				<span class="mx-[0.1em] text-white/30">|</span>
				<span
					class="tank-hud-gear p-[0.1em] ${tank.dashCd > 0 ? 'opacity-40 grayscale' : 'bg-sky-400/30 ring-2 ring-sky-400'}"
					>${icon('t-spiked')}${ready(tank.dashCd)}</span
				>
				<span class="ml-auto text-[0.5em] font-bold text-white/80">${t(HERO_ARMS[boss.arm]!.name)}</span>
			</div>
		</div>`;
	}

	private renderCard(i: number) {
		const tank: TankState | undefined = this.match.fullState.tanks[i];
		const p = this.config.players[i];
		if (!tank || !p) return '';
		if (isHero(this.match.fullConst, i)) return this.renderHeroCard(i);
		const color = seatCss(p.color);
		const lives = livesOf(this.match.fullConst);
		const owned = Array.from({ length: WEAPON_COUNT }, (_, w) => w).filter((w) => tank.weapons & (1 << w));
		const held = owned.filter(isHeld);
		const tools = owned.filter(isTool);
		const tires = Array.from({ length: TIRE_COUNT }, (_, k) => k).filter((k) => tank.tires & (1 << k));
		const out = !tank.alive && tank.respawn === 0 && !tank.reserve;
		// The touch player's weapons and tyres are on the touch controls, where a tap picks them.
		const kit = i !== this.touchSeat;
		// The one card of a stage has the room the enemies' cards would have taken.
		const big = !!this.config.solo && kit && this.config.players.filter((p) => !p.cpu).length === 1;
		const boosts = (
			[
				[Item.power, tank.boost],
				[Item.haste, tank.haste],
				[Item.barrier, tank.shield],
				[Item.twinShot, tank.twin],
				[Item.tripleShot, tank.triple],
			] as const
		).filter(([, frames]) => frames > 0);
		const bars = [
			this.renderBar(t('HP'), tank.hp, tank.maxHp, 'tank-meter-hp'),
			this.renderBar(t('Armour'), tank.armor, Math.max(1, tank.maxArmor), 'tank-meter-armour'),
			this.renderBar(t('Energy'), tank.mp, tank.maxMp, 'tank-meter-energy'),
		];
		return html`<div class="flex flex-col items-start gap-1">
			<div
				class="relative overflow-hidden tank-hud-card px-2 py-1 ${big ? 'w-[36rem] text-[1.1rem]' : 'w-[15.5rem] text-[0.82rem]'} ${kit ? 'h-[7.6rem]' : ''} ${out ? 'opacity-40 grayscale' : ''}"
				style="--hud-seat:${color}"
			>
				<div class="flex items-center justify-between gap-2 font-bold leading-tight">
					<span class="truncate" style="color:${color}">${seatLabel(this.config, i)}</span>
					${isTeamVersus(this.config) ? html`<span class="shrink-0 text-white/75">${teamLabel(p.team)}</span>` : ''}
					${lives > 1 ? html`<span>${icon('i-heart')}×${tank.lives + (tank.alive ? 1 : 0)}</span>` : ''}
					${
						this.config.score
							? html`<span class="text-amber-300"
									>${this.match.fullState.crown?.wearer === i ? icon('i-crown') : ''}${icon('ui-star')}${tank.score}</span
								>`
							: html`<span>${icon('i-coin')}${tank.money}</span>`
					}
					<span>${icon('ui-kills')}${tank.kills}</span>
				</div>
				<div class="mt-[0.3em] grid gap-x-[1em] gap-y-[0.3em] ${big ? 'grid-cols-2' : 'grid-cols-1'}">
					${bars}
				</div>
				${
					kit
						? html`<div
								class="mt-[0.35em] flex items-center gap-[0.15em] overflow-hidden whitespace-nowrap leading-none ${big ? 'text-[1.9rem]' : 'text-[1.05rem]'}"
								title=${`${t(WEAPONS[tank.weapon]!.name)} · ${t(TIRES[tank.tire]!.name)}`}
							>
								${held.map(
									(w) =>
										html`<span
											class="tank-hud-gear p-[0.1em] ${w === tank.weapon ? 'bg-accent/30 ring-2 ring-accent' : 'opacity-45'}"
											>${icon(WEAPONS[w]!.icon)}${badge(w === Weapon.cannon && tank.charger ? '★'.repeat(tank.charger) : '')}</span
										>`
								)}
								<span class="mx-[0.1em] text-white/30">|</span>
								<span
									class="tank-hud-gear p-[0.1em] ${tank.special >= 0 ? 'bg-fuchsia-400/30 ring-2 ring-fuchsia-400' : 'opacity-30 grayscale'}"
									>${icon(tank.special >= 0 ? WEAPONS[tank.special]!.icon : NO_SPECIAL)}${badge(
										tank.special >= 0 ? String(Math.ceil(tank.rounds)) : ''
									)}</span
								>
								<span
									class="tank-hud-gear p-[0.1em] ${tank.bomb >= 0 ? 'bg-orange-400/30 ring-2 ring-orange-400' : 'opacity-30 grayscale'} ${tank.bombCd > 0 ? 'grayscale' : ''}"
									title=${tank.bomb >= 0 ? t(WEAPONS[tank.bomb]!.name) : t('Bomb slot')}
									>${icon(tank.bomb >= 0 ? WEAPONS[tank.bomb]!.icon : NO_BOMB)}</span
								>
								<span class="mx-[0.1em] text-white/30">|</span>
								${tires.map(
									(k) =>
										html`<span
											class="tank-hud-gear p-[0.1em] ${k === tank.tire ? 'bg-sky-400/30 ring-2 ring-sky-400' : 'opacity-45'} ${k === tank.tire && tank.dashCd > 0 ? 'grayscale' : ''}"
											>${icon(TIRES[k]!.icon)}</span
										>`
								)}
								${tank.burn > 0 ? icon('fx-fire') : ''}
								${boosts.map(([item, frames]) => html`<span>${icon(ITEMS[item]!.icon)}${badge(String(Math.ceil(frames / FPS)))}</span>`)}
							</div>`
						: ''
				}
				${
					tank.respawn > 0
						? html`<div
								class="absolute inset-0 grid place-items-center bg-black/70 text-[1.1rem] font-black"
							>
								${t('Back in {{n}}', { n: Math.ceil(tank.respawn / FPS) })}
							</div>`
						: out
							? html`<div
									class="absolute inset-0 grid place-items-center text-[2.4rem] font-black text-red-400"
								>
									${icon('ui-skull')}
								</div>`
							: ''
				}
			</div>
			${out ? '' : this.renderTools(tank, tools, big)}
		</div>`;
	}

	private renderBanner() {
		// The result panel says it again, larger and with the scores: the banner makes way.
		if (!this.bannerShown || this.finished) return '';
		const o = outcomeOf(this.config, this.match.fullState);
		return html`<div class="pointer-events-none absolute inset-0 grid place-items-center">
			<div class="banner flex flex-col items-center">
				<span class="text-[6rem] leading-none">${icon(o.icon)}</span>
				<span
					class="text-[7.5rem] font-black uppercase leading-none tracking-[0.06em]"
					style="color:${o.color};text-shadow:0 0 40px ${o.color}, 0 8px 0 rgba(0,0,0,.6)"
					>${o.text}</span
				>
			</div>
		</div>`;
	}

	/** First the local assets, then the network barrier. */
	private renderWaiting() {
		const progress = this.progress;
		const line = !this.game
			? t('Waiting for the host…')
			: this.ready
				? t('Waiting for the other players…')
				: progress
					? t('Loading {{files}}/{{total}} files · {{size}}/{{bytes}} KiB', {
							files: progress.files,
							total: progress.totalFiles,
							size: Math.ceil(progress.bytes / 1024),
							bytes: Math.ceil(progress.totalBytes / 1024),
						})
					: t('Loading…');
		const room = this.session ? lobby()?.room : null;
		const match = roomMatch(room);
		const members = room?.members.filter((m) => match?.machines.includes(m.id)) ?? [];
		return html`<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2">
			<span class="animate-pulse text-[2rem] font-black text-white/80">${line}</span>
			${members.map((m) => {
				const percent = Math.max(0, Math.min(100, Number(m.data.load) || 0));
				return html`<div class="flex w-[30rem] max-w-full items-center gap-3 text-[1.1rem]">
					<span class="w-[10rem] truncate">${m.name}</span>
					<progress class="flex-1 accent-accent" max="100" value=${percent}></progress>
					<span class="w-[4rem] text-right tabular-nums">${percent}%</span>
				</div>`;
			})}
		</div>`;
	}

	private renderHud(s: TanksState) {
		const left = this.secondsLeft();
		const name = this.config.level ? this.config.level.name : t(getRecipe(this.config.mapId).name);
		const score = this.config.score;
		const totals = score && isTeamVersus(this.config) ? teamScores(s, this.config) : null;
		const heading = score
			? `${t('First to {{n}}', { n: score.target })} · ${name}`
			: this.config.stage === undefined
				? name
				: `${t('Stage {{n}}', { n: this.config.stage + 1 })} · ${t(name)}`;
		const cards = this.cardSeats();
		// A score match level on points when the time is up goes on: the next sole lead takes it.
		const overtime = !!score && left === 0;
		const clock = overtime
			? t('Overtime')
			: left >= 0
				? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
				: '';
		return html`<div class="tank-match-hud pointer-events-none absolute inset-x-2 top-2">
			<div class="tank-hud-side">${cards.left.map((i) => this.renderCard(i))}</div>
			<div class="tank-hud-center flex min-w-0 flex-col items-center gap-1">
				<div class="flex w-full items-center justify-center gap-1">
				<button
					type="button"
					class="tank-cut tank-match-action pointer-events-auto grid size-10 shrink-0 place-items-center text-[1.4rem]"
					title=${t('Pause')}
					aria-label=${t('Pause')}
					@click=${this.pauseClicked}
				>
					${icon('ui-pause')}
				</button>
				${
					this.session
						? html`<button
								type="button"
								class="tank-cut tank-match-action pointer-events-auto min-w-0 px-2 py-1 text-[0.88rem] font-bold"
								@click=${openRoomPanel}
							>
								${roomPanelLabel()}
							</button>`
						: ''
				}
				</div>
				${this.watching ? html`<span class="tank-hud-strip px-2 text-[1rem] font-bold">${t('Watching')}</span>` : ''}
				<div class="tank-hud-clock flex w-full min-w-0 items-baseline justify-center gap-2 px-2 whitespace-nowrap">
					<span
						class="text-[1.7rem] font-black tabular-nums ${s.shrinking || overtime ? 'animate-pulse text-red-400' : 'text-white/85'}"
						>${clock}</span
					>
					<span class="truncate text-[0.8rem] font-bold text-white/60">${heading}</span>
				</div>
				${totals ? html`<div class="tank-hud-strip flex flex-wrap justify-center gap-x-3 px-2 font-bold">
					${[...totals].map(([team, points]) => html`<span>${teamLabel(team)} · ${points}</span>`)}
				</div>` : ''}
			</div>
			<div class="tank-hud-side tank-hud-right">
				${
					cards.foes >= 0
						? html`<div
								class="tank-hud-card px-4 py-2 text-center font-black leading-tight"
								title=${this.config.targets ? t('Targets left') : t('Enemies left')}
							>
								<div class="text-[0.9rem] font-bold text-white/75">
									${this.config.targets ? t('Targets left') : t('Enemies left')}
								</div>
								<div class="text-[2.2rem] leading-none">${icon('ui-enemy')}×${cards.foes}</div>
							</div>`
						: ''
				}
				${
					cards.bosses.length
						? html`<div class="flex flex-col gap-1">
								${cards.bosses.map((i) => this.renderBossBar(i, cards.bosses.length > 1))}
							</div>`
						: ''
				}
				${cards.right.map((i) => this.renderCard(i))}
			</div>
		</div>`;
	}

	private renderOverlays(s: TanksState) {
		const count = Math.ceil(s.phaseTimer / FPS);
		return html`${this.renderMissing()}
		${
			this.note
				? html`<div
						class="pointer-events-none absolute left-1/2 top-[8.6rem] -translate-x-1/2 tank-match-callout text-[1.1rem] font-bold"
					>
						${this.note}
					</div>`
				: ''
		}
		${
			s.phase === Phase.ready
				? html`<div class="pointer-events-none absolute inset-0 grid place-items-center">
						<span class="tank-match-countdown text-[10rem] font-black"
							>${count}</span
						>
					</div>`
				: ''
		}
		${this.renderBanner()}`;
	}

	render() {
		const s = this.ready && this.game && (!this.session || this.runner.started) ? this.game.fullState : undefined;
		// One template for the screen's whole life: the canvas inside `.canvas-host` is the
		// renderer's, and a second template would replace the element it sits in.
		return html`<div class="tank-match-base absolute inset-0"></div>
			<div
				class="canvas-host absolute inset-x-0 bottom-0 touch-none ${touchControlsOn() ? 'top-0' : 'top-[8.3rem]'}"
			></div>
			<div class="hurt pointer-events-none absolute inset-0 opacity-0" style="background:${HURT_GLOW}"></div>
			${s ? this.renderHud(s) : ''}
			<div class="touch-host pointer-events-none absolute inset-0"></div>
			${s ? this.renderOverlays(s) : this.renderWaiting()} ${s ? this.renderDisconnected() : ''}`;
	}
}
register(GameScreen);
