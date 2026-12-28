// Remapping for the shared keyboard, as a sub-modal over the controls panel.
//
// Every keyboard seat at once, side by side — K1 to K4 — because four people sharing one board
// raises the questions a pad does not: "which key is K3's up?" and "is anything doubled?". So:
// seats across, actions down, the seat-count row on top (it decides how many columns there
// are), and under it all a picture of a real keyboard with every taken key coloured in — see
// keyboardMap.ts. A seat is not a player number: who is P1 is decided by who joins a match first.
import { ControlWrap, ControllerId, NO, type Input } from 'controlwrap';
import { register, html, UIMaster } from 'domgameui';
import { AnimPanel } from './transitions';
import { AIM_BUTTONS, BACK_BUTTONS, resetMapping, setKeyboardPlayers } from '../input';
import { settings, MAX_KEYBOARD_PLAYERS } from '../store/settings';
import { actionLabel, shortActionLabel } from './actionLabels';
import { renderKeyboardMap, type KeyUsage } from './keyboardMap';
import { seatName } from './labels';
import { t, t2 } from '../i18n';
import { profileButton } from './controlProfileMenu';
import '../components';

/** 1..MAX, as the select's option list. */
const KB_PLAYER_OPTIONS = Array.from({ length: MAX_KEYBOARD_PLAYERS }, (_, i) => String(i + 1)).join(',');

export class KeyboardPanel extends AnimPanel {
	static readonly tag = 'app-keyboard-config';
	static suspendOnExit = false; // rebuilt per open, so it always reflects the seats in force

	// Right-click / the gamepad `info` button close it, same as the settings panel above it.
	onContext = 'cancel' as const;
	contextByInfo = true;

	/** Open the panel over whatever is on screen. */
	static open(): Promise<void> {
		const panel = document.createElement(KeyboardPanel.tag) as KeyboardPanel;
		return UIMaster.instance.showPanel(panel as never);
	}

	connectedCallback() {
		this.style.cssText =
			'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(94%,74rem);height:min(90%,46rem);' +
			'padding:1.75rem;border-radius:1rem;background:rgba(10,12,20,.98);color:#fff;border:1px solid rgba(255,255,255,.16);' +
			// overflow:hidden, not auto — the title must not scroll away with the rows; the
			// app-scroll inside owns the scrolling.
			'box-shadow:0 24px 80px rgba(0,0,0,.75);backdrop-filter:blur(8px);overflow:hidden';
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (this.handleContextInput(ip)) return true;
		if (NO(ip)) {
			void this.close();
			return true;
		}
		return super.captureInput(ip);
	}

	//devices======================================================

	/** The keyboard seats, in seat order. Seat n is column n. */
	private seats(): number[] {
		return ControlWrap.getInstance()
			.getIndexs()
			.filter((i) => ControllerId.isKeyboard(i));
	}

	//handlers=====================================================

	private onKeyboardPlayers = () => {
		const n = Number((this.querySelector('app-select[name=kbPlayers]') as unknown as { value: string }).value);
		setKeyboardPlayers(n);
		this.requestUpdate(); // a column appears / disappears, and so may the ghosting warning
	};

	private resetMapping = (index: number) => () => {
		resetMapping(index);
		this.requestUpdate();
	};

	// A rebind changes who owns which key, so the map underneath has to be redrawn with it.
	private onRebound = () => this.requestUpdate();

	/**
	 * Who has taken each key, across every seat — the input to the keyboard map.
	 *
	 * Only the actions this panel lists (the rows of the grid). A seat's mapping also holds
	 * `nextTab`, which is Tab on every seat by design (see `input.ts`) — charting it would paint
	 * the one deliberately shared key as a four-way clash.
	 */
	private usage(seats: number[]): KeyUsage {
		const cw = ControlWrap.getInstance();
		const usage: KeyUsage = new Map();
		const listed = new Set(this.actions(seats));
		seats.forEach((index) => {
			const mapping = cw.getAllMapping(index) ?? {};
			for (const button of Object.keys(mapping)) {
				if (!listed.has(button)) continue;
				const bound = mapping[button];
				// controlwrap allows a list of keys per button as well as a single one.
				for (const code of Array.isArray(bound) ? bound : [bound]) {
					if (!code) continue;
					const who = `${seatName(index)} ${shortActionLabel(button)}`;
					usage.set(code, [...(usage.get(code) ?? []), who]);
				}
			}
		});
		return usage;
	}

	/** The rows of the grid: the play buttons, then keyboard 1's aim keys — the one seat that has them. */
	private actions(seats: number[]): string[] {
		const keys = ControlWrap.getInstance().getMappableKeys(seats[0]!);
		const extra: readonly string[] = [...BACK_BUTTONS, ...AIM_BUTTONS];
		return [...keys.buttons, ...keys.optional.filter((b) => extra.includes(b))];
	}

	//render=======================================================

	render() {
		const cw = ControlWrap.getInstance();
		const seats = this.seats();

		if (!seats.length) {
			return html`${this.closeButton()}
				<h2 class="mb-4 text-[1.4rem] font-black tracking-[0.12em] uppercase">${t('Keyboard')}</h2>
				<p class="opacity-80">${t('No keyboard is connected.')}</p>`;
		}

		const buttons = this.actions(seats);
		const mappings = seats.map((index) => cw.getAllMapping(index) ?? {});
		const players = settings.get().controls.keyboardPlayers;

		// The grid is one cell wider than it has seats: every row starts with the name of the
		// action, which the cursor never lands on. `each-row` is the seat count (the controls
		// per row, and the only number the up/down jump may use), `cols` the drawn columns.
		return html`${this.closeButton()}
			<div style="display:flex;flex-direction:column;gap:1rem;height:100%">
				<h2 class="text-[1.4rem] font-black tracking-[0.12em] uppercase" style="flex:0 0 auto">
					${t('Keyboard')}
				</h2>
				<div style="flex:1 1 0;min-height:0">
					<app-scroll>
						<app-select
							name="kbPlayers"
							label=${t('Players on one keyboard')}
							help=${t2('How many people share this keyboard. Each gets their own key cluster.')}
							options=${KB_PLAYER_OPTIONS}
							value=${String(players)}
							@callback=${this.onKeyboardPlayers}
						></app-select>
						${
							players > 1
								? html`<div class="px-1 text-sm text-amber-300/90">
										${t(
											'Sharing one keyboard can drop presses when several keys are held at once (key ghosting), unless it is a gaming keyboard.'
										)}
									</div>`
								: ''
						}

						<app-grid each-row=${seats.length} cols=${seats.length + 1}>
							<div></div>
							${seats.map(
								(index) =>
									html`<div class="px-1 pb-1 text-center font-semibold">${seatName(index)}</div>`
							)}
							<div class="flex items-center px-1 text-sm opacity-85">${t('Profile')}</div>
							${seats.map((index) => profileButton(index, this.onRebound))}
							${buttons.map(
								(b) => html`
									<div class="flex items-center px-1 text-sm opacity-85">${actionLabel(b)}</div>
									${seats.map(
										(index, i) =>
											html`<app-keybtn
												compact
												.controllerIndex=${index}
												label=${`${seatName(index)} ${actionLabel(b)}`}
												button-name=${b}
												key-name=${String(mappings[i][b] ?? '')}
												help=${t2('Confirm, then press the key or button to use for this action.')}
												@callback=${this.onRebound}
											></app-keybtn>`
									)}
								`
							)}

							<div></div>
							${seats.map(
								(index) =>
									html`<app-btn
										help=${t2("Restore this seat's original keys.")}
										@callback=${this.resetMapping(index)}
										>${t('Reset')}</app-btn
									>`
							)}
						</app-grid>

						<div class="mt-3 border-t border-white/20 pt-3">
							<div class="mb-2 flex items-center gap-4 text-sm opacity-80">
								<span>${t('Keys in use')}</span>
								<span class="flex items-center gap-1">
									<span
										class="inline-block h-3 w-3 rounded-sm"
										style="background:rgba(37,99,235,.5);border:1px solid rgba(96,165,250,.85)"
									></span>
									${t('taken')}
								</span>
								<span class="flex items-center gap-1">
									<span
										class="inline-block h-3 w-3 rounded-sm"
										style="background:rgba(220,38,38,.55);border:1px solid rgba(248,113,113,.9)"
									></span>
									${t('used twice')}
								</span>
							</div>
							${renderKeyboardMap(this.usage(seats))}
						</div>
					</app-scroll>
				</div>
			</div>`;
	}

	private closeButton() {
		return html`<dgu-mouse-close
			title=${t('Close')}
			style="position:absolute;top:.5rem;right:.7rem;z-index:10;width:2rem;height:2rem;display:flex;align-items:center;justify-content:center;border-radius:.5rem;font-size:1.2rem;line-height:1;color:#fff;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18)"
			>✕</dgu-mouse-close
		>`;
	}
}
register(KeyboardPanel);
