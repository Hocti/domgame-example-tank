import { register, html, repeat, UIMaster } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { TextPrompt } from '../components/TextPrompt';
import { t } from '../i18n';
import { settings } from '../store/settings';
import { playerName } from '../net/online';
import { languages, toggleLanguage, voiceLanguageNames } from '../store/voiceLanguages';
import { PANEL_STYLE, SCROLL_PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';

export class OnlineProfile extends AnimPanel {
	static readonly tag = 'app-online-profile';
	static suspendOnExit = false;
	static open(onRename: () => void) {
		const panel = document.createElement(this.tag) as OnlineProfile;
		panel.onRename = onRename;
		void UIMaster.instance.showPanel(panel as never);
	}
	private onRename = (): void => {};
	private original = playerName();
	connectedCallback() {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}
	captureInput(ip: Input) {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}
	override async close() {
		await super.close();
		if (playerName() !== this.original) this.onRename();
	}
	private async rename() {
		const name = await TextPrompt.ask({ heading: t('Your name'), value: playerName(), maxLength: 16 });
		if (name) {
			settings.set({ online: { name } });
			this.requestUpdate();
		}
	}
	private toggleMic = () => {
		settings.set({ online: { mic: !settings.get().online.mic } });
		this.requestUpdate();
	};
	private async chooseLanguages() {
		await SpokenLanguagesPanel.open();
		this.requestUpdate();
	}

	render() {
		const { languages: codes, mic } = settings.get().online;
		return html`<div class="w-[36rem] max-w-full">
			<h2 class="mb-4 text-center text-[2rem] font-black">${t('Your profile')}</h2>
			<app-list class="text-[1.25rem]">
				<app-btn name="name" @callback=${() => void this.rename()}>${t('Your name')} · ${playerName()}</app-btn>
				<app-btn name="mic" @callback=${this.toggleMic}
					>${t('Microphone on entry')} · ${mic ? t('On') : t('Off')}</app-btn
				>
				<app-btn name="languages" @callback=${() => void this.chooseLanguages()}
					><span class="block truncate"
						>${t('Spoken languages')} · ${voiceLanguageNames(codes) || t('None selected')}</span
					></app-btn
				>
				<app-btn name="back" @callback=${() => void this.close()}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(OnlineProfile);

export class SpokenLanguagesPanel extends AnimPanel {
	static readonly tag = 'app-spoken-languages';
	static suspendOnExit = false;
	private onClose = () => {};

	static open(): Promise<void> {
		const panel = document.createElement(this.tag) as SpokenLanguagesPanel;
		return new Promise((resolve) => {
			panel.onClose = resolve;
			void UIMaster.instance.showPanel(panel as never);
		});
	}

	connectedCallback() {
		this.style.cssText = SCROLL_PANEL_STYLE;
		super.connectedCallback();
	}
	captureInput(ip: Input) {
		if (!NO(ip)) return super.captureInput(ip);
		void this.close();
		return true;
	}
	override async close() {
		await super.close();
		this.onClose();
	}
	private toggle(code: string) {
		settings.set({ online: { languages: toggleLanguage(settings.get().online.languages, code) } });
		this.requestUpdate();
	}
	render() {
		const { languages: codes } = settings.get().online;
		const ordered = [...languages].sort(
			([a], [b]) =>
				(codes.includes(a) ? codes.indexOf(a) : Infinity) - (codes.includes(b) ? codes.indexOf(b) : Infinity)
		);
		return html`<app-list class="block h-full"
			><div class="flex h-full w-[43rem] max-w-full flex-col gap-3">
				<h2 class="text-center text-[2rem] font-black">${t('Spoken languages')}</h2>
				<p class="text-center">${t('Select up to five languages.')} · ${codes.length}/5</p>
				<div class="min-h-0 flex-1">
					<app-scroll class="text-[1.15rem]">
						<app-grid each-row="3" .loopCursor=${false}>
							${repeat(
							ordered,
							([code]) => code,
							([code, flag, name]) =>
								html`<app-btn
									name=${code}
									aria-pressed=${String(codes.includes(code))}
									class=${codes.includes(code) ? 'rounded-xl border-4 border-accent bg-accent/20' : 'rounded-xl border-4 border-transparent'}
									?lock=${codes.length >= 5 && !codes.includes(code)}
									lockhelp=${t('Select up to five languages.')}
									@callback=${() => this.toggle(code)}
									>${codes.includes(code) ? '✓ ' : ''}${flag} ${name}</app-btn
								>`
						)}
						</app-grid>
					</app-scroll>
				</div>
				<app-btn name="back" @callback=${() => void this.close()}>${t('Back')}</app-btn>
			</div></app-list
		>`;
	}
}
register(SpokenLanguagesPanel);
