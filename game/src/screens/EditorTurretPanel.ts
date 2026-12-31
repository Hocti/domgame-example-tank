import { html, register, UIMaster } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { t, t2 } from '../i18n';
import { WEAPONS, Weapon } from '../game/items';
import type { FixedTurret } from '../game/maps';
import { AnimPanel } from './transitions';
import { PANEL_STYLE } from './panelStyle';
import '../components';

const DIRECTIONS = [
	t2('East'),
	t2('Southeast'),
	t2('South'),
	t2('Southwest'),
	t2('West'),
	t2('Northwest'),
	t2('North'),
	t2('Northeast'),
];
const INTERVALS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 45, 60, 90, 120];

export class EditorTurretPanel extends AnimPanel {
	static readonly tag = 'app-editor-turret';
	static suspendOnExit = false;

	turret: FixedTurret = { dir: 0, intervalSec: 4 };
	weapon: number = Weapon.cannon;
	save: (turret: FixedTurret, weapon: number) => void = () => {};

	static async edit(
		current: FixedTurret | undefined,
		weapon: number,
		save: (turret: FixedTurret, weapon: number) => void
	): Promise<void> {
		const panel = document.createElement(this.tag) as EditorTurretPanel;
		if (current) panel.turret = { ...current };
		panel.weapon = weapon;
		panel.save = save;
		await UIMaster.instance.showPanel(panel as never);
	}

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

	captureInput(ip: Input): boolean {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}

	private confirm = (): void => {
		this.save({ ...this.turret }, this.weapon);
		void this.close();
	};

	render() {
		const direction = DIRECTIONS.map((name) => t(name));
		const interval = [...new Set([...INTERVALS, this.turret.intervalSec])].sort((a, b) => a - b);
		const chosen = (event: CustomEvent<{ value: string }>) => event.detail.value;
		const weapons = [t('Unarmed'), ...WEAPONS.slice(1).map((weapon) => t(weapon.name).replaceAll(',', ' '))];
		return html`<app-list class="block w-[30rem] max-w-[80vw] text-[1.2rem]">
			<h2 class="mb-3 text-center text-[1.8rem] font-black">${t('Fixed turret')}</h2>
			<app-select
				name="direction"
				options=${direction.join(',')}
				value=${direction[Math.round(this.turret.dir / 32) % 8]}
				@callback=${(event: CustomEvent<{ value: string }>) => {
					this.turret.dir = direction.indexOf(chosen(event)) * 32;
				}}
			>
				${t('Direction')}
			</app-select>
			<app-select
				name="interval"
				options=${interval.join(',')}
				value=${String(this.turret.intervalSec)}
				@callback=${(event: CustomEvent<{ value: string }>) => {
					this.turret.intervalSec = Number(chosen(event));
				}}
			>
				${t('Firing interval (seconds)')}
			</app-select>
			<app-select
				name="weapon"
				options=${weapons.join(',')}
				value=${weapons[this.weapon]}
				help=${t2('The weapon on this cell arms the turret and drops when it breaks.')}
				@callback=${(event: CustomEvent<{ value: string }>) => {
					this.weapon = Math.max(0, weapons.indexOf(chosen(event)));
				}}
				>${t('Weapon')}</app-select
			>
			<app-btn name="save" @callback=${this.confirm}>${t('Save')}</app-btn>
			<app-btn name="cancel" @callback=${() => void this.close()}>${t('Cancel')}</app-btn>
		</app-list>`;
	}
}
register(EditorTurretPanel);
