// Settings › Controls: the keys of every keyboard seat and gamepad, auto-aim, whether gear picked up is put on, the touch controls, and the camera.
//
// A phone has one player, so it starts with the first gamepad alone; the keyboard and every
// other gamepad are folded away until asked for.
import { register, html } from 'domgameui';
import { ControlWrap, ControllerId, GamepadMaster, NO, type Input } from 'controlwrap';
import { isMobileDevice, isTouchDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { settings, type GameSettings } from '../store/settings';
import { GamepadPanel } from './GamepadPanel';
import { KeyboardPanel } from './KeyboardPanel';
import { SCROLL_PANEL_STYLE } from './panelStyle';
import { TouchLayoutPanel } from './TouchLayoutPanel';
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
	/** On a phone: the keyboard and the gamepads after the first are shown. */
	private moreControllers = false;

	private pads(): number[] {
		return ControlWrap.getInstance()
			.getIndexs()
			.filter((i) => ControllerId.isGamepad(i));
	}

	private onPads = () => this.requestUpdate();

	connectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.onPads);
		pads.addListener('remove', this.onPads);
		this.style.cssText = SCROLL_PANEL_STYLE;
		super.connectedCallback();
	}

	disconnectedCallback(): void {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.onPads);
		pads.removeListener('remove', this.onPads);
		super.disconnectedCallback();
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
			},
		});
		this.requestUpdate();
	};

	private onAutoAim = (event: CustomEvent<boolean>) => {
		settings.set({ controls: { autoAim: event.detail } });
		this.requestUpdate();
	};

	private onAutoEquip = (event: CustomEvent<boolean>) => {
		settings.set({ controls: { autoEquip: event.detail } });
		this.requestUpdate();
	};

	private folded(): boolean {
		return isMobileDevice() && !this.moreControllers;
	}

	/** Folded, the first gamepad's buttons straight away: there is no other to choose from. */
	private openGamepad = () => {
		const [first] = this.pads();
		if (first !== undefined) void GamepadPanel.open(this.folded() ? first : -1);
	};

	private toggleMore = () => {
		this.moreControllers = !this.moreControllers;
		sfx('click');
		this.requestUpdate();
	};

	private onTouchAdjust(key: 'size' | 'opacity'): void {
		settings.set({ touch: { [key]: Number(this.valueOf(`touch-${key}`).replace('%', '')) } });
	}

	private onZoom = () => {
		settings.set({ view: { zoom: Number(this.valueOf('zoom').replace('%', '')) } });
	};

	render() {
		const touch = settings.get().touch;
		const pct = (list: number[]) => list.map((n) => `${n}%`).join(',');
		const count = this.pads().length;
		const showTouch = isTouchDevice() || touch.mode === 'on';
		return html`<div class="flex h-full w-[38rem] max-w-[86vw] flex-col">
			<h2 class="mb-2 text-center text-[1.7rem] font-black">${t('Controls')}</h2>
			<div class="min-h-0 flex-1">
				<app-scroll
					><app-list class="block text-[1.1rem]">
						<div class="text-[0.85rem] font-bold text-white/60">${t('Buttons')}</div>
						${
							isMobileDevice()
								? html`<app-btn
											name="gamepad"
											?unselectable=${count === 0}
											help=${this.folded() ? t2('The buttons of the gamepad.') : t2('The buttons of each gamepad: G1 to G4.')}
											@callback=${this.openGamepad}
											>${t('Gamepad')} (${count})</app-btn
										>
										<app-btn
											name="more-controllers"
											help=${t2('The keyboard, and gamepads after the first.')}
											@callback=${this.toggleMore}
											>${this.moreControllers ? t('Fewer controllers') : t('More controllers')}</app-btn
										>`
								: ''
						}
						${
							this.folded()
								? ''
								: html`<app-btn
										name="keyboard"
										help=${t2('How many players share the keyboard, and the keys of each: K1 to K4.')}
										@callback=${() => void KeyboardPanel.open()}
										>${t('Keyboard')}</app-btn
									>`
						}
						${
							isMobileDevice()
								? ''
								: html`<app-btn
										name="gamepad"
										?unselectable=${count === 0}
										help=${t2('The buttons of each gamepad: G1 to G4.')}
										@callback=${this.openGamepad}
										>${t('Gamepad')} (${count})</app-btn
									>`
						}
						<app-toggle
							dense
							name="auto-aim"
							?checked=${settings.get().controls.autoAim}
							help=${t2('With nothing aiming, the turret turns to the enemy with the least HP in a clear straight line, and stays on it between shots.')}
							@callback=${this.onAutoAim}
							>${t('Auto-aim')}</app-toggle
						>
						<app-toggle
							dense
							name="auto-equip"
							?checked=${settings.get().controls.autoEquip}
							help=${t2('On: a weapon or tyre you pick up is put on at once. Off: it is yours, but what you hold and drive on stays until you change it yourself.')}
							@callback=${this.onAutoEquip}
							>${t('Put on new gear')}</app-toggle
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
											adjust
											name="touch-size"
											options=${pct(SIZES)}
											value=${`${touch.size}%`}
											@callback=${() => this.onTouchAdjust('size')}
											>${t('Size')}</app-select
										>
										<app-select
											dense
											adjust
											name="touch-opacity"
											options=${pct(OPACITIES)}
											value=${`${touch.opacity}%`}
											@callback=${() => this.onTouchAdjust('opacity')}
											>${t('Opacity')}</app-select
										>
										<app-btn
											name="touch-layout"
											help=${t2('Move and resize each stick and button.')}
											@callback=${() => void TouchLayoutPanel.open()}
											>${t('Touch layout')}</app-btn
										>`
								: ''
						}
						<div class="mt-2 text-[0.85rem] font-bold text-white/60">${t('Camera')}</div>
						<app-select
							dense
							adjust
							name="zoom"
							options=${pct(ZOOMS)}
							value=${`${ZOOMS.includes(settings.get().view.zoom) ? settings.get().view.zoom : 100}%`}
							help=${t2('How close the camera follows your tank. In a match: mouse wheel or pinch.')}
							@callback=${this.onZoom}
							>${t('Zoom')}</app-select
						>
					</app-list></app-scroll
				>
			</div>
			<app-hori stretch class="mt-1 block shrink-0">
				<app-btn name="back" class="mt-2 block" @callback=${this.done}>${t('Back')}</app-btn>
			</app-hori>
		</div>`;
	}
}
register(ControlsPanel);
