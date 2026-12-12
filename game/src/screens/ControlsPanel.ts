// Settings › Controls: who plays on this machine, the touch controls, and the camera.
//
// The players listed here sit down in the versus seats in order, so four people on one desktop
// set themselves up once (two keyboards and pads, or four pads) instead of before every match.
import { register, html } from 'domgameui';
import { ControlWrap, ControllerId, GamepadMaster, NO, type Input } from 'controlwrap';
import { isTouchDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { settings, type GameSettings } from '../store/settings';
import { touchControlsOn } from '../components/TouchControls';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

type Option = { label: string; value: number };
type Touch = GameSettings['touch'];

const TOUCH_MODES: Touch['mode'][] = ['auto', 'on', 'off'];
const STEERINGS: Touch['steering'][] = ['tyre', 'stick'];
const SIZES = [80, 100, 120, 140];
const OPACITIES = [40, 55, 70, 85, 100];
const ZOOMS = [50, 75, 100, 125, 150, 200];

export class ControlsPanel extends AnimPanel {
	static readonly tag = 'app-controls';
	static suspendOnExit = false;
	private onPads = () => this.requestUpdate();

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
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

	/** Every controller a player can be given. Labels are unique and comma-free: they are the selector's values. */
	private deviceOptions(): Option[] {
		const options: Option[] = [{ label: t('Nobody'), value: -1 }];
		options.push({ label: t('Keyboard 1 (WASD)'), value: ControllerId.KEYBOARD_1 });
		options.push({ label: t('Keyboard 2 (arrows)'), value: ControllerId.KEYBOARD_2 });
		let pad = 0;
		for (const index of ControlWrap.getInstance().getIndexs()) {
			if (ControllerId.isGamepad(index)) options.push({ label: t('Gamepad {{n}}', { n: ++pad }), value: index });
		}
		if (touchControlsOn()) options.push({ label: t('Touch screen'), value: ControllerId.VIRTUAL });
		return options;
	}

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	/** One controller drives one player, so a row offers only what no other player holds. */
	private optionsFor(i: number): Option[] {
		const players = settings.get().controls.players;
		return this.deviceOptions().filter((o) => o.value < 0 || !players.some((c, k) => k !== i && c === o.value));
	}

	private onPlayer = (i: number) => {
		const value = this.optionsFor(i).find((o) => o.label === this.valueOf(`player-${i}`))?.value ?? -1;
		const players = settings.get().controls.players.map((c, k) => (k === i ? value : c));
		settings.set({ controls: { players } });
		this.requestUpdate();
	};

	private touchLabel(key: string): string {
		const labels: Record<string, string> = {
			auto: t('Auto'),
			on: t('On'),
			off: t('Off'),
			tyre: t('Follow the tyre'),
			stick: t('Always a stick'),
		};
		return labels[key] ?? key;
	}

	private onTouch = () => {
		settings.set({
			touch: {
				mode: TOUCH_MODES.find((m) => this.touchLabel(m) === this.valueOf('touch-mode')) ?? 'auto',
				steering: STEERINGS.find((m) => this.touchLabel(m) === this.valueOf('touch-steering')) ?? 'tyre',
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
		const players = settings.get().controls.players;
		const touch = settings.get().touch;
		const pct = (list: number[]) => list.map((n) => `${n}%`).join(',');
		const showTouch = isTouchDevice() || touch.mode === 'on';
		return html`<div class="w-[38rem]">
			<h2 class="mb-2 text-center text-[1.7rem] font-black">${t('Controls')}</h2>
			<app-list class="block text-[1.1rem]">
				<div class="text-[0.85rem] font-bold text-white/60">${t('Players on this machine')}</div>
				${[0, 1, 2, 3].map((i) => {
					const options = this.optionsFor(i);
					return html`<app-select
							dense
							name=${`player-${i}`}
							options=${options.map((o) => o.label).join(',')}
							value=${options.find((o) => o.value === players[i])?.label ?? options[0]!.label}
							help=${t2('Versus seats these players first, in this order. The rest stay CPU or empty.')}
							@callback=${() => this.onPlayer(i)}
							>${t('Player {{n}}', { n: i + 1 })}</app-select
						>`;
				})}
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
						? html`<app-select
									dense
									name="touch-steering"
									options=${STEERINGS.map((m) => this.touchLabel(m)).join(',')}
									value=${this.touchLabel(touch.steering)}
									help=${t2('With treads: a throttle slider and turn buttons. Or always a stick.')}
									@callback=${this.onTouch}
									>${t('Left thumb')}</app-select
								>
								<app-select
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
