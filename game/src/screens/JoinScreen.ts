// Who plays — on the couch (versus, step two) and in an online room alike. Nobody is P1 in
// advance: every controller on the machine (K1–K4, G1–G4, the touch screen) is offered, and the
// first to press fire is P1, the next P2. Fire again says "ready", cancel takes a step back, and
// the match starts a moment after everyone who joined is ready. CPUs fill the corners that are left.
//
// Online, every machine seats its own people the same way, as many as it has controllers, and
// the room's P1 is whoever pressed first on any machine (`net/online.ts`, `roomSeats`). Once
// everyone who joined is ready the host may start the countdown; a machine nobody joined on watches.
//
// A phone or tablet has one player: its only controller is the solo seat (touch and every pad
// together), offered on the same screen.
//
// It holds no `domgameui` controls: each controller acts for itself, on its own buttons, so the
// screen is read per controller (`UIInputMode.multi`) rather than through a cursor. A mouse or a
// finger presses a controller's chip to join, a seat to say ready, and its × to leave.
import { AlertPanel, register, html, renderKeyText, glyphCtxForPlayer, hintPlayerIndex, UIMaster } from 'domgameui';
import { ControlWrap, ControllerId, GamepadMaster, NO, PAUSE, type Input, type InputGroup } from 'controlwrap';
import type { LeaveReason } from '@domgame-netkit/netlobby';
import { isMobileDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { hiddenNow } from '../clock';
import { t } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import type { LevelDef } from '../game/levels';
import {
	MAX_TANKS,
	campaignConfig,
	scoreRules,
	versusConfig,
	versusProblem,
	versusSeats,
	type VersusRules,
} from '../game/matchSetup';
import { stageStarts } from '../store/campaign';
import { settings } from '../store/settings';
import { seatCss } from '../game/palette';
import { SOLO_CONTROLLER } from '../game/types';
import { touchControlsOn } from '../components/TouchControls';
import {
	announceStart,
	closeJoin,
	countdownRunning,
	cpusThatFit,
	isAway,
	joinProblem,
	lobby,
	readPhase,
	readSetup,
	roomSeats,
	isHostHere,
	seatsLeft,
	setCountdown,
	seatsTooLate,
	setWhereabouts,
	watchers,
	syncOrder,
	takeStart,
	writeMySeats,
	type RoomSetup,
} from '../net/online';
import { askToLeaveRoom, openRoomPanel } from '../net/roomPanel';
import { JoinRoster } from './joinRoster';
import { CPU_NAMES, localName, ownName, roomOverText, seatName, tapped } from './labels';
import { roomPanelLabel } from './roomPanelLabel';
import { AnimScreen } from './transitions';
import '../components';

/** What the versus setup screen decided, handed on to this one. */
export type VersusSetup = VersusRules & {
	mapId: string;
	level?: LevelDef;
	timeLimitSec: number;
	lives: number;
	cpus: number;
	cpuLevel: number;
};

/** A campaign stage played by several players at this machine (`settings.campaign.coop`). */
export type CoopSetup = { stage: number; asBoss: boolean };

/** Seconds between "everyone is ready" and the match, so a late player can still press fire. **tuning** */
const START_SECONDS = 3;

/** What one of the four corners shows. `controllerIndex` is −1 for a player on another machine. */
type Slot =
	| { kind: 'empty' }
	| { kind: 'cpu'; level: number }
	| { kind: 'player'; controllerIndex: number; name: string; ready: boolean; away?: boolean };

/** Whether `button` went down this frame on this controller. */
function struck(ip: Input, button: string): boolean {
	const b = ip.button?.[button];
	return !!b && ((b.press && b.just) || b.tap);
}

/** Whether anything at all is held, or has just been tapped, on any controller. */
function anythingDown(ips: InputGroup): boolean {
	return [ips.system, ...Object.values(ips.player)].some(
		(ip) =>
			ip.ui_pressing.length > 0 ||
			ip.ui_tap.length > 0 ||
			Object.values(ip.button ?? {}).some((b) => b.press || b.tap)
	);
}

export class JoinScreen extends AnimScreen {
	static readonly tag = 'app-join';
	static suspendOnExit = false;

	/** The couch's rules. Unset online: the room's data holds them. */
	setup?: VersusSetup;
	/** Set instead of `setup` for a campaign stage played together: no CPUs, and the stage after. */
	coop?: CoopSetup;
	private roster = new JoinRoster(MAX_TANKS);
	/** When the match starts, in `performance.now()` time; 0 while somebody is not ready. */
	private startAt = 0;
	private shownSecond = -1;
	private announced = false;
	private armed = true;
	private left = false;
	private offs: (() => void)[] = [];
	private onPads = () => {
		for (const index of [...this.roster.joined]) if (!this.controllers().includes(index)) this.roster.drop(index);
		this.changed();
	};

	connectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.onPads);
		pads.addListener('remove', this.onPads);
		super.connectedCallback();
		if (!this.online()) return;
		const l = lobby();
		if (!l?.room) {
			nav.toOnline();
			return;
		}
		const changed = (): void => this.roomChanged();
		this.offs.push(
			l.on('memberJoin', changed),
			l.on('memberLeave', changed),
			l.on('memberDataChanged', changed),
			l.on('roomDataChanged', changed),
			l.on('hostChanged', changed),
			l.on('peerState', changed),
			l.on('roomClosed', ({ reason }) => this.closed(reason))
		);
		setWhereabouts('join');
		this.roomChanged();
	}

	disconnectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.onPads);
		pads.removeListener('remove', this.onPads);
		for (const off of this.offs.splice(0)) off();
		super.disconnectedCallback();
	}

	getHints() {
		return null;
	}

	wantsGameInput(): boolean {
		return true;
	}

	private online(): boolean {
		return !this.setup && !this.coop;
	}

	private roomSetup(): RoomSetup | null {
		const room = lobby()?.room;
		return room ? readSetup(room) : null;
	}

	/** Every controller that could join, in the order they are listed: keyboards, gamepads, the touch screen. A phone has the solo seat alone. */
	private controllers(): number[] {
		if (isMobileDevice()) return [SOLO_CONTROLLER];
		const all = ControlWrap.getInstance()
			.getIndexs()
			.filter((i) => ControllerId.isKeyboard(i) || ControllerId.isGamepad(i));
		return touchControlsOn() ? [...all, ControllerId.VIRTUAL] : all;
	}

	/** The seat a controller's press is for: its own, or on a phone the solo seat every controller drives. */
	private seatOf(index: number): number {
		return isMobileDevice() ? SOLO_CONTROLLER : index;
	}

	captureAllInput(ips: InputGroup): boolean {
		// The press that closes a panel over this screen is not a press on this screen.
		if (UIMaster.instance.hasPanel) this.armed = false;
		else if (!this.armed) this.armed = !anythingDown(ips);
		if (!this.armed) {
			this.tick();
			return true;
		}
		if (PAUSE(ips.system)) this.back();
		for (const [key, ip] of Object.entries(ips.player)) {
			const index = this.seatOf(Number(key));
			if (struck(ip, 'fire')) this.press(index);
			else if (struck(ip, 'swap')) this.cancel(index);
			else if (struck(ip, 'gear')) this.startOnline();
		}
		this.tick();
		return true;
	}

	/** A right-click, or a hint clicked: nobody's controller in particular asks to go back. */
	captureInput(ip: Input): boolean {
		if (NO(ip)) this.back();
		return true;
	}

	private press(index: number): void {
		if (this.left || !this.controllers().includes(index)) return;
		// Online the room decides how many more fit here; the roster only knows this machine.
		const full = this.online() && !this.roster.joined.includes(index) && seatsLeft() <= 0;
		sfx(!full && this.roster.press(index) ? 'click' : 'deny');
		this.changed();
	}

	private cancel(index: number): void {
		if (this.left) return;
		if (this.roster.cancel(index) === 'back') this.back();
		else sfx('back');
		this.changed();
	}

	private back = (): void => {
		if (this.left) return;
		if (!this.online()) {
			this.left = true;
			sfx('back');
			if (this.coop) nav.toCampaign();
			else nav.toVersus();
			return;
		}
		if (isHostHere()) {
			// The host takes everybody back to the room's settings.
			this.left = true;
			sfx('back');
			void closeJoin()
				.catch(() => {})
				.then(() => nav.toRoom());
			return;
		}
		askToLeaveRoom();
	};

	private closed(reason: LeaveReason): void {
		if (this.left) return;
		this.left = true;
		void AlertPanel.alert(html`${roomOverText(reason)}`)
			.catch(() => {})
			.then(() => nav.toOnline());
	}

	/** Online: someone joined, left, sat down or got ready — or the host started, or went back. */
	private roomChanged(): void {
		if (this.left) return;
		const room = lobby()?.room;
		const setup = this.roomSetup();
		if (!room || !setup) return;
		const match = takeStart();
		if (match) {
			this.left = true;
			sfx('go');
			nav.toGame(match.config, { kind: 'online' }, match.session);
			return;
		}
		if (readPhase(room) !== 'join') {
			this.left = true;
			nav.toRoom();
			return;
		}
		syncOrder();
		const late = seatsTooLate().filter((c) => this.roster.joined.includes(c));
		if (late.length) {
			for (const c of late) this.roster.drop(c);
			this.changed();
		}
		// Somebody sat down, or took "ready" back: the host starts again when they are.
		if (joinProblem(setup)) setCountdown(false);
		this.timeCountdown(countdownRunning());
		this.requestUpdate();
	}

	private seats(): Slot[] {
		if (this.coop)
			return this.roster.joined.map((c): Slot => {
				const own = ownName(c);
				return {
					kind: 'player',
					controllerIndex: c,
					name: own ? `${own} · ${seatName(c)}` : seatName(c),
					ready: this.roster.isReady(c),
				};
			});
		if (this.setup) {
			const s = this.setup;
			return versusSeats(this.roster.joined, s.cpus, s.cpuLevel).map((seat): Slot => {
				if (seat.kind === 'cpu') return seat;
				if (seat.kind !== 'pad') return { kind: 'empty' };
				const c = seat.controllerIndex;
				const own = ownName(c);
				const name = own ? `${own} · ${seatName(c)}` : seatName(c);
				return { kind: 'player', controllerIndex: c, name, ready: this.roster.isReady(c) };
			});
		}
		const setup = this.roomSetup();
		const players = roomSeats()
			.slice(0, MAX_TANKS)
			.map((s): Slot => ({
				kind: 'player',
				controllerIndex: s.local ? s.controllerIndex : -1,
				name: s.local ? `${s.name} · ${seatName(s.controllerIndex)}` : s.name,
				ready: s.local ? this.roster.isReady(s.controllerIndex) : s.ready,
				away: isAway(s.memberId),
			}));
		const cpus = setup ? cpusThatFit(setup, players.length) : 0;
		return [...players, ...Array.from({ length: cpus }, (): Slot => ({ kind: 'cpu', level: setup!.cpuLevel }))];
	}

	/** Why the match cannot start, or ''. Translated. */
	private problem(): string {
		if (this.coop) return '';
		if (this.setup) {
			const s = this.setup;
			const problem = this.roster.allReady()
				? versusProblem(versusSeats(this.roster.joined, s.cpus, s.cpuLevel))
				: '';
			return problem && t(problem);
		}
		const setup = this.roomSetup();
		return setup ? joinProblem(setup) : '';
	}

	private changed(): void {
		if (this.online()) {
			// The room hears about it, and its answer comes back through `roomChanged`.
			writeMySeats(this.roster.joined.map((c) => ({ c, r: this.roster.isReady(c), n: localName(c) })));
		} else this.timeCountdown(this.roster.allReady() && !this.problem());
		this.requestUpdate();
	}

	private timeCountdown(go: boolean): void {
		const next = go ? this.startAt || performance.now() + START_SECONDS * 1000 : 0;
		if (next === this.startAt) return;
		this.startAt = next;
		this.shownSecond = -1;
	}

	private tick(): void {
		if (!this.startAt || this.left) return;
		const ms = this.startAt - performance.now();
		if (ms <= 0) {
			if (this.online()) this.go();
			else this.startCouch();
			return;
		}
		const second = Math.ceil(ms / 1000);
		if (second === this.shownSecond) return;
		this.shownSecond = second;
		sfx('count');
		if (!hiddenNow()) this.requestUpdate();
	}

	private startCouch(): void {
		this.left = true;
		sfx('go');
		if (this.coop) {
			this.startCoop(this.coop);
			return;
		}
		const s = this.setup!;
		const seats = versusSeats(this.roster.joined, s.cpus, s.cpuLevel);
		const config = versusConfig(s.mapId, s.timeLimitSec, seats, s.lives, s.level, scoreRules(s));
		// A player who chose a name is called by it; the rest stay "Player n".
		this.roster.joined.forEach((c, k) => {
			const own = ownName(c);
			if (own && config.players[k]) config.players[k]!.name = own;
		});
		nav.toGame(config, { kind: 'versus' });
	}

	/** Together: the stage starts at once, every player on their own controller. */
	private startCoop({ stage, asBoss }: CoopSetup): void {
		const seats = [...this.roster.joined];
		const config = campaignConfig(stage, seats, stageStarts(stage), settings.get().difficulty, asBoss);
		this.roster.joined.forEach((c, k) => {
			const own = ownName(c);
			if (own && config.players[k]) config.players[k]!.name = own;
		});
		nav.toGame(config, { kind: 'campaign' });
	}

	/** Online, the host: run the countdown, as soon as everyone who joined is ready. */
	private startOnline = (): void => {
		const setup = this.roomSetup();
		if (this.left || !this.online() || !isHostHere() || countdownRunning()) return;
		if (!setup || joinProblem(setup)) {
			sfx('deny');
			return;
		}
		setCountdown(true);
	};

	/** Online, the countdown is over: the host says so to the room; everyone else waits to hear it. */
	private go(): void {
		const setup = this.roomSetup();
		if (this.announced || !isHostHere() || !setup || joinProblem(setup)) return;
		this.announced = true;
		void announceStart().catch(() => (this.announced = false));
	}

	private renderSlot(slot: Slot | undefined, k: number) {
		const color = seatCss(k);
		const frame = (body: unknown, dim = false) =>
			html`<div
				class="relative flex h-[13rem] w-[15rem] flex-col items-center justify-center gap-2 rounded-xl border-4 bg-black/50 text-center ${dim ? 'opacity-45' : ''}"
				style="border-color:${color}"
			>
				${body}
			</div>`;
		if (!slot || slot.kind === 'empty')
			return frame(html`<div class="text-[1.3rem] font-bold text-white/60">${t('Empty')}</div>`, true);
		if (slot.kind === 'cpu') {
			return frame(
				html`<div class="text-[3rem] leading-none">${icon('ui-enemy')}</div>
					<div class="text-[1.2rem] font-bold">${t(CPU_NAMES[slot.level - 1] ?? '')}</div>`,
				true
			);
		}
		const index = slot.controllerIndex;
		const name = slot.name;
		const head = html`<div class="text-[3.2rem] font-black leading-none" style="color:${color}">
				${t('P{{n}}', { n: k + 1 })}
			</div>
			<div class="max-w-[13rem] truncate text-[1.2rem] font-bold text-white/80">${name}</div>`;
		if (slot.away)
			return frame(
				html`${head}
					<div class="animate-pulse text-[1.2rem] font-black text-amber-300">${t('Reconnecting…')}</div>`
			);
		if (index === -1)
			return frame(
				html`${head}
					<div class="text-[1.3rem] font-black ${slot.ready ? 'text-emerald-300' : 'text-white/60'}">
						${slot.ready ? t('Ready!') : t('Getting ready…')}
					</div>`
			);
		const ready = slot.ready;
		const ctx = glyphCtxForPlayer(index);
		const touch = tapped(index);
		return html`<div
			class="cursor-pointer"
			title=${ready ? t('Not ready') : t('Ready')}
			@click=${() => this.press(index)}
		>
			${frame(
				html`${head}
					<div class="text-[1.3rem] font-black ${ready ? 'text-emerald-300' : 'animate-pulse text-white/70'}">
						${ready ? t('Ready!') : touch ? t('Tap when ready') : renderKeyText(t('%fire% Ready'), ctx)}
					</div>
					${
						touch
							? ''
							: html`<div class="text-[0.9rem] text-white/60">
									${renderKeyText(ready ? t('%swap% Not ready') : t('%swap% Leave'), ctx)}
								</div>`
					}
					<button
						type="button"
						class="absolute right-1 top-1 flex h-[2.2rem] w-[2.2rem] cursor-pointer items-center justify-center rounded-full text-[1.4rem] font-black text-white/70 hover:bg-white/15"
						title=${t('Leave')}
						@click=${(e: Event) => {
							e.stopPropagation();
							this.cancel(index);
						}}
					>
						×
					</button>`
			)}
		</div>`;
	}

	private renderButton(label: unknown, press: () => void, cls = 'border-white/25 bg-black/50 hover:bg-white/15') {
		return html`<button
			type="button"
			class="cursor-pointer rounded-lg border-2 px-5 py-1.5 text-[1.1rem] font-bold ${cls}"
			@click=${press}
		>
			${label}
		</button>`;
	}

	/** Start is the host's, on any of its controllers; the mouse has the same buttons. */
	private renderRoomButtons(ready: boolean) {
		const host = isHostHere();
		const last = hintPlayerIndex();
		const index = this.roster.joined[0] ?? (this.controllers().includes(last) ? last : this.controllers()[0]!);
		const start = tapped(index) ? t('Start') : renderKeyText(t('%gear% Start'), glyphCtxForPlayer(index));
		return html`<div class="flex items-center gap-3">
			${
				host && !countdownRunning()
					? this.renderButton(
							start,
							this.startOnline,
							ready ? 'border-accent bg-accent text-black' : 'border-white/25 bg-black/50 opacity-40'
						)
					: ''
			}
			${this.renderButton(roomPanelLabel(index), openRoomPanel)}
			${this.renderButton(host ? t('Back') : t('Leave the room'), this.back)}
		</div>`;
	}

	render() {
		const seats = this.seats();
		const waiting = this.controllers().filter((index) => !this.roster.joined.includes(index));
		const full = this.online() ? seatsLeft() <= 0 : this.roster.joined.length >= MAX_TANKS;
		const problem = this.problem();
		const second = this.startAt ? Math.ceil((this.startAt - performance.now()) / 1000) : 0;
		const room = this.online() ? lobby()?.room : undefined;
		const watching = room ? watchers() : [];
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-6 pb-10">
			<h2 class="text-[2.2rem] font-black">${room ? room.name : t('Who is playing?')}</h2>
			<p class="text-[1.2rem] text-white/75">
				${
					isMobileDevice()
						? t('Tap to join.')
						: t('Press fire to join. The first to press is P1, the next is P2.')
				}
				${room ? t('A machine nobody joins on watches the match.') : ''}
			</p>
			<div class="flex gap-4">${[0, 1, 2, 3].map((k) => this.renderSlot(seats[k], k))}</div>
			<div class="flex min-h-[3.4rem] flex-wrap items-center justify-center gap-3">
				${
					full
						? ''
						: waiting.map(
								(index) =>
									html`<button
										type="button"
										class="flex cursor-pointer items-center gap-2 rounded-lg border-2 border-white/25 bg-black/50 px-3 py-1.5 text-[1.1rem] font-bold hover:bg-white/15"
										title=${t('Join')}
										@click=${() => this.press(index)}
									>
										<span>${seatName(index)}</span>
										${
											tapped(index)
												? html`<span>${icon('ui-tap')}</span>`
												: html`<span
														>${renderKeyText('%fire%', glyphCtxForPlayer(index))}</span
													>`
										}
									</button>`
							)
				}
			</div>
			${
				room
					? html`<p class="min-h-[1.5rem] text-[1.05rem] text-white/60">
							${watching.length ? t('Watching: {{who}}', { who: watching.join(' · ') }) : ''}
						</p>`
					: ''
			}
			<div class="h-[3rem] text-center text-[1.6rem] font-black">
				${
					second > 0
						? html`<span class="text-accent"
								>${t('Starting in {{n}}', { n: Math.min(START_SECONDS, second) })}</span
							>`
						: problem
							? html`<span class="text-amber-300">${problem}</span>`
							: room
								? html`<span class="text-emerald-300"
										>${isHostHere() ? t('Everyone is ready.') : t('Waiting for the host to start…')}</span
									>`
								: ''
				}
			</div>
			${room ? this.renderRoomButtons(!problem) : this.renderButton(t('Back'), this.back)}
		</div>`;
	}
}
register(JoinScreen);
