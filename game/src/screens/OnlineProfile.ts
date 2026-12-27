import { register, html, UIMaster } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { TextPrompt } from '../components/TextPrompt';
import { t } from '../i18n';
import { settings } from '../store/settings';
import { playerName } from '../net/online';
import { languages, toggleLanguage, voiceLanguages } from '../store/voiceLanguages';
import { SCROLL_PANEL_STYLE } from './panelStyle';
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
	private toggle(code: string) {
		settings.set({ online: { languages: toggleLanguage(settings.get().online.languages, code) } });
		this.requestUpdate();
	}
	render() {
		const { languages: codes, mic } = settings.get().online;
		return html`<div class="flex h-full w-[36rem] max-w-full flex-col gap-3">
			<h2 class="text-center text-[2rem] font-black">${t('Your profile')}</h2>
			<p class="text-center text-[1.2rem]">
				${t('Spoken languages')} · ${codes.length}/5 ${voiceLanguages(codes)}
			</p>
			<div class="min-h-0 flex-1">
				<app-scroll class="text-[1.25rem]">
					<app-btn name="name" @callback=${() => void this.rename()}
						>${t('Your name')} · ${playerName()}</app-btn
					>
					<app-btn name="mic" @callback=${this.toggleMic}
						>${t('Microphone on entry')} · ${mic ? t('On') : t('Off')}</app-btn
					>
					${languages.map(([code, flag, label]) => html`<app-btn name=${code} ?lock=${codes.length >= 5 && !codes.includes(code)} lockhelp=${t('Select up to five languages.')} @callback=${() => this.toggle(code)}>${codes.includes(code) ? '✓ ' : ''}${flag} ${t(label)}</app-btn>`)}
					<app-btn name="back" @callback=${() => void this.close()}>${t('Back')}</app-btn>
				</app-scroll>
			</div>
		</div>`;
	}
}
register(OnlineProfile);
