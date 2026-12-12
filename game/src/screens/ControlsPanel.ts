// Settings › Controls: the keys of every keyboard seat and gamepad, the touch controls, and the camera.
import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { isTouchDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { settings, type GameSettings } from '../store/settings';
import { GamepadPanel } from './GamepadPanel';
import { KeyboardPanel } from './KeyboardPanel';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

type Touch = GameSettings['touch'];

const TOUCH_MODES: Touch['mode'][] = ['auto', 'on', 'off'];
const SIZES = [80, 100, 120, 140];
const OPACITIES = [40, 55, 70, 85, 100];
const ZOOMS = [50, 75, 100, 125, 150, 200];

export class ControlsPanel extends AnimPanel {
	static readonly tag = 'app-controls';
	static suspendOnExit = false;
	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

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

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private touchLabel(key: string): string {
		const labels: Record<string, string> = {
			auto: t('Auto'),
			on: t('On'),
			off: t('Off'),
		};
		return labels[key] ?? key;
	}

	private onTouch = () => {
		settings.set({
			touch: {
				mode: TOUCH_MODES.find((m) => this.touchLabel(m) === this.valueOf('touch-mode')) ?? 'auto',
				size: Number(this.valueOf('touch-size').replace('%', '')),
				opacity: Number(this.valueOf('touch-opacity').replace('%', '')),
			},
		});
		this.requestUpdate();
	};

	private onZoom = () => {
		settings.set({ view: { zoom: Number(this.valueOf('zoom').replace('%', '')) } });
	};

	render() {
		const touch = settings.get().touch;
		const pct = (list: number[]) => list.map((n) => `${n}%`).join(',');
		const showTouch = isTouchDevice() || touch.mode === 'on';
		return html`<div class="w-[38rem]">
			<h2 class="mb-2 text-center text-[1.7rem] font-black">${t('Controls')}</h2>
			<app-list class="block text-[1.1rem]">
				<div class="text-[0.85rem] font-bold text-white/60">${t('Buttons')}</div>
				<app-btn
					name="keyboard"
					help=${t2('How many players share the keyboard, and the keys of each: K1 to K4.')}
					@callback=${() => void KeyboardPanel.open()}
					>${t('Keyboard')}</app-btn
				>
				<app-btn
					name="gamepad"
					help=${t2('The buttons of each gamepad: G1 to G4.')}
					@callback=${() => void GamepadPanel.open()}
					>${t('Gamepad')}</app-btn
				>
				<div class="mt-2 text-[0.85rem] font-bold text-white/60">${t('Touch controls')}</div>
				<app-select
					dense
					name="touch-mode"
					options=${TOUCH_MODES.map((m) => this.touchLabel(m)).join(',')}
					value=${this.touchLabel(touch.mode)}
					help=${t2('On-screen sticks and buttons. Auto shows them on a touch screen.')}
					@callback=${this.onTouch}
					>${t('On-screen controls')}</app-select
				>
				${
					showTouch
						? html` <app-select
									dense
									name="touch-size"
									options=${pct(SIZES)}
									value=${`${touch.size}%`}
									@callback=${this.onTouch}
									>${t('Size')}</app-select
								>
								<app-select
									dense
									name="touch-opacity"
									options=${pct(OPACITIES)}
									value=${`${touch.opacity}%`}
									@callback=${this.onTouch}
									>${t('Opacity')}</app-select
								>`
						: ''
				}
				<div class="mt-2 text-[0.85rem] font-bold text-white/60">${t('Camera')}</div>
				<app-select
					dense
					name="zoom"
					options=${pct(ZOOMS)}
					value=${`${ZOOMS.includes(settings.get().view.zoom) ? settings.get().view.zoom : 100}%`}
					help=${t2('How close the camera follows your tank. In a match: mouse wheel or pinch.')}
					@callback=${this.onZoom}
					>${t('Zoom')}</app-select
				>
				<app-btn name="back" class="mt-2 block" @callback=${this.done}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(ControlsPanel);
