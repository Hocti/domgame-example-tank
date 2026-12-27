import { register, html, UIMaster } from 'domgameui';
import { GamepadMaster, localSeats, NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import type { GameScreen } from './GameScreen';
import { remappable } from './controllerSeats';
import { seatLabel } from './labels';

export class ControllerPanel extends AnimPanel {
	static readonly tag = 'app-controller-seats';
	static suspendOnExit = false;
	static readonly overGame = true;
	game!: GameScreen;
	static open(game: GameScreen) {
		const panel = document.createElement(this.tag) as ControllerPanel;
		panel.game = game;
		void UIMaster.instance.showPanel(panel as never);
	}
	private hotplug = false;
	private updateSeats = () => {
		this.hotplug = true;
		this.requestUpdate();
	};
	protected updated() {
		super.updated();
		this.hotplug = false;
	}
	connectedCallback() {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
		const pads = GamepadMaster.getInstance();
		pads.addListener('add', this.updateSeats);
		pads.addListener('remove', this.updateSeats);
	}
	disconnectedCallback() {
		const pads = GamepadMaster.getInstance();
		pads.removeListener('add', this.updateSeats);
		pads.removeListener('remove', this.updateSeats);
		super.disconnectedCallback();
	}
	captureInput(ip: Input) {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}
	private select(seat: number, choices: Map<string, number>, event: Event) {
		// DguSelector can emit a fallback value when a hotplug removes an option.
		if (this.hotplug) return;
		const selected = choices.get((event.currentTarget as HTMLElement & { value: string }).value);
		if (selected !== undefined) this.game.reassign(seat, selected);
		this.requestUpdate();
	}
	render() {
		const config = this.game.config;
		const devices = localSeats();
		const rows = config.players.map((p, i) => {
			if (!remappable(p)) return '';
			const choices = new Map(
				devices
					.filter(
						(d) =>
							!config.players.some((other) => other !== p && other.controllerIndex === d.controllerIndex)
					)
					.map((d) => [d.code, d.controllerIndex])
			);
			const current = devices.find((d) => d.controllerIndex === p.controllerIndex)?.code ?? '—';
			const options = [...new Set([...(current === '—' ? ['—'] : []), ...choices.keys()])];
			return html`<app-select
				name=${'seat-' + i}
				options=${options.join(',')}
				value=${current}
				?lock=${options.length === 1}
				lockhelp=${t2('Connect another gamepad or enable another keyboard in Controls.')}
				@callback=${(e: Event) => this.select(i, choices, e)}
				>${seatLabel(config, i)}</app-select
			>`;
		});
		return html`<div class="w-[38rem] max-w-full text-center">
			<h2 class="text-[1.8rem] font-black">${t('Switch controllers')}</h2>
			<p class="my-3">${t('K = keyboard · G = gamepad · — = disconnected')}</p>
			<app-list class="block text-[1.25rem]"
				>${rows}<app-btn name="back" @callback=${() => void this.close()}>${t('Back')}</app-btn></app-list
			>
		</div>`;
	}
}
register(ControllerPanel);
