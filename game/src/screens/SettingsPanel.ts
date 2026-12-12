import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2, changeLanguage, getLanguage, LOCALES, LOCALE_NAMES } from '../i18n';
import { settings } from '../store/settings';
import { nav } from '../app';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

// Each language is written in its own script, so this list reads the same in every locale.
const LANG_OPTIONS = LOCALES.map((l) => LOCALE_NAMES[l]).join(',');
const VOLUMES = ['0', '25', '50', '75', '100'];

export class SettingsPanel extends AnimPanel {
	static readonly tag = 'app-settings';
	static suspendOnExit = false;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private onLanguage = () => {
		const lang = LOCALES.find((l) => LOCALE_NAMES[l] === this.valueOf('lang'));
		if (lang) changeLanguage(lang);
	};

	private onVolume = () => {
		settings.set({ audio: { se: Number(this.valueOf('se')) } });
		sfx('pickup');
	};

	private done = () => {
		sfx('back');
		void this.close();
	};

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			this.done();
			return true;
		}
		return super.captureInput(ip);
	}

	render() {
		const volume = String(settings.get().audio.se);
		return html`<div class="w-[32rem]">
			<h2 class="mb-5 text-center text-[2rem] font-black">${t('Settings')}</h2>
			<app-list class="block text-[1.25rem]">
				<app-select
					name="lang"
					options=${LANG_OPTIONS}
					value=${LOCALE_NAMES[getLanguage()]}
					@callback=${this.onLanguage}
					>${t('Language')}</app-select
				>
				<app-select
					name="se"
					options=${VOLUMES.join(',')}
					value=${VOLUMES.includes(volume) ? volume : '75'}
					@callback=${this.onVolume}
					>${t('Sound volume')}</app-select
				>
				<app-btn
					name="controls"
					help=${t2('Who plays on this machine, the touch controls, and the camera.')}
					@callback=${() => nav.openControls()}
					>${t('Controls')}</app-btn
				>
				<app-btn name="back" @callback=${this.done}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(SettingsPanel);
