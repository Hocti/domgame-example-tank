// Settings › Player names: a name for each controller seat at this machine — K1–K4 for the keyboard
// seats in use, G1–G4 for the pads connected, nothing else (controlwrap `localSeats`). A seat nobody
// renamed is Keyboard1… / Gamepad1…. Online a player is shown as "<machine>-<name>"
// (`net/online.ts`). A phone has one seat, every controller at once, so it lists that one alone.
import { register, html } from 'domgameui';
import { GamepadMaster, NO, localSeats, type Input } from 'controlwrap';
import { isMobileDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { SOLO_CONTROLLER } from '../game/types';
import { settings } from '../store/settings';
import { TextPrompt } from '../components/TextPrompt';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import { MAX_PLAYER_NAME, localName, seatName } from './labels';
import '../components';

export class PlayerNamesPanel extends AnimPanel {
	static readonly tag = 'app-player-names';
	static suspendOnExit = false;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.refresh);
		pads.addListener('remove', this.refresh);
	}

	disconnectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.refresh);
		pads.removeListener('remove', this.refresh);
		super.disconnectedCallback();
	}

	/** A pad plugged in or out is a seat more or less. */
	private refresh = (): void => this.requestUpdate();

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.done();
			return true;
		}
		return super.captureInput(ip);
	}

	private done = () => {
		sfx('back');
		void this.close();
	};

	private rename(controllerIndex: number, slot: number): void {
		void TextPrompt.ask({
			heading: t('{{seat}}’s name', { seat: seatName(controllerIndex) }),
			value: settings.get().seatNames[slot] ?? '',
			maxLength: MAX_PLAYER_NAME,
		}).then((name) => {
			if (!name) return;
			const names = [...settings.get().seatNames];
			while (names.length < slot) names.push('');
			names[slot] = name;
			settings.set({ seatNames: names });
			this.requestUpdate();
		});
	}

	private reset = () => {
		settings.set({ seatNames: [] });
		sfx('click');
		this.requestUpdate();
	};

	/** The seats to list: every one at this machine, or a phone's one seat. */
	private rows(): { controllerIndex: number; slot: number }[] {
		if (isMobileDevice()) return [{ controllerIndex: SOLO_CONTROLLER, slot: 0 }];
		return localSeats().map((seat) => ({ controllerIndex: seat.controllerIndex, slot: seat.slot }));
	}

	render() {
		return html`<div class="w-[32rem]">
			<h2 class="mb-5 text-center text-[2rem] font-black">${t('Player names')}</h2>
			<app-list class="block text-[1.25rem]">
				${this.rows().map(
					({ controllerIndex, slot }) =>
						html`<app-btn
							name=${`seat-${slot}`}
							help=${t2('Each keyboard player and each gamepad has its own name.')}
							@callback=${() => this.rename(controllerIndex, slot)}
							><span class="flex w-full justify-between gap-4"
								><span>${seatName(controllerIndex)}</span
								><span>${localName(controllerIndex)}</span></span
							></app-btn
						>`
				)}
				<app-btn name="reset" help=${t2('Every player back to Keyboard1, Gamepad1…')} @callback=${this.reset}
					>${t('Reset names')}</app-btn
				>
				<app-btn name="back" @callback=${this.done}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(PlayerNamesPanel);
