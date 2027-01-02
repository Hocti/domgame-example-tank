import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { isFullscreen, onFullscreenChange, setFullscreen } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2, changeLanguage, getLanguage, LOCALES, LOCALE_NAMES } from '../i18n';
import { DIFFICULTIES } from '../game/matchSetup';
import type { Difficulty } from '../game/types';
import { settings } from '../store/settings';
import { nav } from '../app';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import '../components';

// Each language is written in its own script, so this list reads the same in every locale.
const LANG_OPTIONS = LOCALES.map((l) => LOCALE_NAMES[l]).join(',');
const VOLUMES = ['0%', '25%', '50%', '75%', '100%'];
const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: t2('Easy'), normal: t2('Normal'), hard: t2('Hard') };

export class SettingsPanel extends AnimPanel {
	static readonly tag = 'app-settings';
	static suspendOnExit = false;

	inMatch = false;
	private offFullscreen?: () => void;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		// Esc, F11 or Alt+Enter change it too: the row says what the screen is doing.
		this.offFullscreen = onFullscreenChange(() => this.requestUpdate());
		super.connectedCallback();
	}

	disconnectedCallback(): void {
		this.offFullscreen?.();
		super.disconnectedCallback();
	}

	private valueOf(name: string): string {
		return (this.querySelector(`app-select[name=${name}]`) as unknown as { value: string }).value;
	}

	private onLanguage = () => {
		const lang = LOCALES.find((l) => LOCALE_NAMES[l] === this.valueOf('lang'));
		if (lang) changeLanguage(lang);
	};

	private onVolume = () => {
		settings.set({ audio: { se: Number.parseInt(this.valueOf('se'), 10) } });
		sfx('pickup');
	};

	private onGraphics = () => {
		if (!this.inMatch) settings.set({ view: { mode: this.valueOf('graphics') === t('2D') ? '2D' : '3D' } });
	};

	private onDifficulty = () => {
		if (this.inMatch) return;
		const name = this.valueOf('difficulty');
		const difficulty = DIFFICULTIES.find((d) => t(DIFFICULTY_NAMES[d]) === name) ?? 'normal';
		settings.set({ difficulty });
	};

	// The fullscreen event supplies the live state after the platform accepts a request.
	private toggleFullscreen = (event: CustomEvent<boolean>) => {
		setFullscreen(event.detail);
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
		const volume = `${settings.get().audio.se}%`;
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
					adjust
					name="se"
					options=${VOLUMES.join(',')}
					value=${VOLUMES.includes(volume) ? volume : '75%'}
					@callback=${this.onVolume}
					>${t('Sound volume')}</app-select
				>
				<app-select
					name="difficulty"
					?lock=${this.inMatch}
					lockhelp=${t2('Choose difficulty before starting a match.')}
					options=${DIFFICULTIES.map((d) => t(DIFFICULTY_NAMES[d])).join(',')}
					value=${t(DIFFICULTY_NAMES[settings.get().difficulty])}
					help=${t2(
						'Campaign stages and your own levels. Easy: enemies at 70% of their attack, HP and armour, and they play worse. Normal: they make mistakes and miss. Hard: 125%, and they play their best.'
					)}
					@callback=${this.onDifficulty}
					>${t('Difficulty')}</app-select
				>
				<app-select
					name="graphics"
					?lock=${this.inMatch}
					lockhelp=${t2('Choose graphics before starting a match.')}
					options=${[t('3D'), t('2D')].join(',')}
					value=${settings.get().view.mode === '2D' ? t('2D') : t('3D')}
					@callback=${this.onGraphics}
					>${t('Graphics')}</app-select
				>
				<app-toggle name="fullscreen" ?checked=${isFullscreen()} @callback=${this.toggleFullscreen}
					>${t('Full screen')}</app-toggle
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
