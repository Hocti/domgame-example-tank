// Versus, step two: who plays. Nobody is P1 in advance — every controller on the machine (K1–K4,
// G1–G4, the touch screen) is offered, and the first to press fire is P1, the next P2. Fire
// again says "ready", cancel takes a step back, and the match starts a moment after everyone
// who joined is ready. CPUs fill the corners that are left.
//
// It holds no `domgameui` controls: each controller acts for itself, on its own buttons, so the
// screen is read per controller (`UIInputMode.multi`) rather than through a cursor. A mouse or a
// finger presses a controller's chip to press fire for it.
import { register, html, renderKeyText, glyphCtxForPlayer } from 'domgameui';
import { ControlWrap, ControllerId, GamepadMaster, NO, PAUSE, type Input, type InputGroup } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { hiddenNow } from '../clock';
import { t } from '../i18n';
import { icon } from '../icons';
import { nav } from '../app';
import type { LevelDef } from '../game/levels';
import { MAX_TANKS, scoreRules, versusConfig, versusProblem, versusSeats, type VersusRules } from '../game/matchSetup';
import { seatCss } from '../game/palette';
import { touchControlsOn } from '../components/TouchControls';
import { JoinRoster } from './joinRoster';
import { CPU_NAMES, seatName } from './labels';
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

/** Seconds between "everyone is ready" and the match, so a late player can still press fire. **tuning** */
const START_SECONDS = 3;

/** Whether `button` went down this frame on this controller. */
function struck(ip: Input, button: string): boolean {
	const b = ip.button?.[button];
	return !!b && ((b.press && b.just) || b.tap);
}

export class JoinScreen extends AnimScreen {
	static readonly tag = 'app-join';
	static suspendOnExit = false;

	setup!: VersusSetup;
	private roster = new JoinRoster(MAX_TANKS);
	/** When the match starts, in `performance.now()` time; 0 while somebody is not ready. */
	private startAt = 0;
	private shownSecond = -1;
	private left = false;
	private onPads = () => {
		for (const index of [...this.roster.joined]) if (!this.controllers().includes(index)) this.roster.drop(index);
		this.changed();
	};

	connectedCallback(): void {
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

	getHints() {
		return null;
	}

	wantsGameInput(): boolean {
		return true;
	}

	/** Every controller that could join, in the order they are listed: keyboards, gamepads, the touch screen. */
	private controllers(): number[] {
		const all = ControlWrap.getInstance()
			.getIndexs()
			.filter((i) => ControllerId.isKeyboard(i) || ControllerId.isGamepad(i));
		return touchControlsOn() ? [...all, ControllerId.VIRTUAL] : all;
	}

	captureAllInput(ips: InputGroup): boolean {
		if (PAUSE(ips.system)) this.back();
		for (const [key, ip] of Object.entries(ips.player)) {
			const index = Number(key);
			if (struck(ip, 'fire')) this.press(index);
			else if (struck(ip, 'swap')) this.cancel(index);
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
		sfx(this.roster.press(index) ? 'click' : 'deny');
		this.changed();
	}

	private cancel(index: number): void {
		if (this.roster.cancel(index) === 'back') this.back();
		else sfx('back');
		this.changed();
	}

	private back = (): void => {
		if (this.left) return;
		this.left = true;
		sfx('back');
		nav.toVersus();
	};

	private seats() {
		return versusSeats(this.roster.joined, this.setup.cpus, this.setup.cpuLevel);
	}

	/** Why the match cannot start although everyone is ready, or ''. Untranslated. */
	private problem(): string {
		return this.roster.allReady() ? versusProblem(this.seats()) : '';
	}

	private changed(): void {
		const go = this.roster.allReady() && !this.problem();
		this.startAt = go ? this.startAt || performance.now() + START_SECONDS * 1000 : 0;
		this.shownSecond = -1;
		this.requestUpdate();
	}

	private tick(): void {
		if (!this.startAt || this.left) return;
		const ms = this.startAt - performance.now();
		if (ms <= 0) {
			this.left = true;
			sfx('go');
			const s = this.setup;
			nav.toGame(versusConfig(s.mapId, s.timeLimitSec, this.seats(), s.lives, s.level, scoreRules(s)), {
				kind: 'versus',
			});
			return;
		}
		const second = Math.ceil(ms / 1000);
		if (second === this.shownSecond) return;
		this.shownSecond = second;
		sfx('count');
		if (!hiddenNow()) this.requestUpdate();
	}

	private renderSlot(k: number) {
		const seat = this.seats()[k];
		const color = seatCss(k);
		const frame = (body: unknown, dim = false) =>
			html`<div
				class="flex h-[13rem] w-[15rem] flex-col items-center justify-center gap-2 rounded-xl border-4 bg-black/50 text-center ${dim ? 'opacity-45' : ''}"
				style="border-color:${color}"
			>
				${body}
			</div>`;
		if (!seat) return frame(html`<div class="text-[1.3rem] font-bold text-white/60">${t('Empty')}</div>`, true);
		if (seat.kind === 'cpu') {
			return frame(
				html`<div class="text-[3rem] leading-none">${icon('ui-enemy')}</div>
					<div class="text-[1.2rem] font-bold">${t(CPU_NAMES[seat.level - 1] ?? '')}</div>`,
				true
			);
		}
		if (seat.kind !== 'pad') return frame('');
		const index = seat.controllerIndex;
		const ready = this.roster.isReady(index);
		const ctx = glyphCtxForPlayer(index);
		return frame(
			html`<div class="text-[3.2rem] font-black leading-none" style="color:${color}">
					${t('P{{n}}', { n: k + 1 })}
				</div>
				<div class="text-[1.2rem] font-bold text-white/80">${seatName(index)}</div>
				<div class="text-[1.3rem] font-black ${ready ? 'text-emerald-300' : 'animate-pulse text-white/70'}">
					${ready ? t('Ready!') : renderKeyText(t('%fire% Ready'), ctx)}
				</div>
				<div class="text-[0.9rem] text-white/60">
					${renderKeyText(ready ? t('%swap% Not ready') : t('%swap% Leave'), ctx)}
				</div>`
		);
	}

	render() {
		const waiting = this.controllers().filter((index) => !this.roster.joined.includes(index));
		const full = this.roster.joined.length >= MAX_TANKS;
		const problem = this.problem();
		const second = this.startAt ? Math.ceil((this.startAt - performance.now()) / 1000) : 0;
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-6 pb-10">
			<h2 class="text-[2.2rem] font-black">${t('Who is playing?')}</h2>
			<p class="text-[1.2rem] text-white/75">
				${t('Press fire to join. The first to press is P1, the next is P2.')}
			</p>
			<div class="flex gap-4">${[0, 1, 2, 3].map((k) => this.renderSlot(k))}</div>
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
											ControllerId.isVirtual(index)
												? html`<span>${icon('ui-tap')}</span>`
												: html`<span
														>${renderKeyText('%fire%', glyphCtxForPlayer(index))}</span
													>`
										}
									</button>`
							)
				}
			</div>
			<div class="h-[3rem] text-center text-[1.6rem] font-black">
				${
					second > 0
						? html`<span class="text-accent"
								>${t('Starting in {{n}}', { n: Math.min(START_SECONDS, second) })}</span
							>`
						: problem
							? html`<span class="text-amber-300">${t(problem)}</span>`
							: ''
				}
			</div>
			<button
				type="button"
				class="cursor-pointer rounded-lg border-2 border-white/25 bg-black/50 px-5 py-1.5 text-[1.1rem] font-bold hover:bg-white/15"
				@click=${this.back}
			>
				${t('Back')}
			</button>
		</div>`;
	}
}
register(JoinScreen);
