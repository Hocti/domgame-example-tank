import { register, html, anyPlayerPress } from 'domgameui';
import { ControlWrap, ControllerId, YES, PAUSE, type InputGroup } from 'controlwrap';
import { t } from '../i18n';
import { TITLE_ICONS } from '../game/iconTextures';
import { icon } from '../icons';
import { nav } from '../app';
import { GAME_TITLE, GAME_VERSION } from '../identity';
import { AnimScreen } from './transitions';

/** "Press any key": the first press claims the main controller and opens the menu. */
export class TitleScreen extends AnimScreen {
	static readonly tag = 'app-title';
	static suspendOnExit = false;
	private started = false;

	getHints() {
		return null;
	}

	protected firstUpdated(): void {
		// A click is an answer too: the person clicking is at the keyboard.
		this.addEventListener('pointerdown', () => this.start(ControllerId.KEYBOARD_1));
	}

	captureAllInput(ips: InputGroup): boolean {
		const who = anyPlayerPress(ips);
		if (who !== -1) this.start(who);
		else if (YES(ips.system) || PAUSE(ips.system)) this.start(ControllerId.KEYBOARD_1);
		else return false;
		return true;
	}

	private start(controllerIndex: number): void {
		if (this.started) return;
		this.started = true;
		ControlWrap.getInstance().mainControllerIndex = controllerIndex;
		nav.toMenu();
	}

	render() {
		return html`<div class="absolute inset-0 grid select-none place-items-center text-center">
			<div>
				<div class="flex justify-center gap-4 text-[7rem] leading-none">
					${TITLE_ICONS.map((name) => icon(name))}
				</div>
				<h1
					class="mt-6 text-[11rem] font-black leading-none tracking-[0.12em]
						bg-gradient-to-b from-white to-white/40 bg-clip-text text-transparent"
				>
					${GAME_TITLE}
				</h1>
				<p class="mt-10 animate-pulse text-[1.8rem] uppercase tracking-[0.3em] text-accent">
					${t('press any key or click to start')}
				</p>
			</div>
			<span class="absolute bottom-3 right-4 text-[1rem] tabular-nums text-white/45">v${GAME_VERSION}</span>
		</div>`;
	}
}
register(TitleScreen);
