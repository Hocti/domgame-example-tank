import { register, html, AlertPanel } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { canQuitApp, quitApp } from 'platform_env';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { GAME_TITLE } from '../identity';
import { AnimScreen } from './transitions';
import '../components';

export class MainMenu extends AnimScreen {
	static readonly tag = 'app-mainmenu';
	static suspendOnExit = false;

	/** Cancel re-opens the title screen (who holds the main controller), so it is not advertised. */
	getHints() {
		return [{ action: 'cancel' as const, label: t2('Back'), show: false }];
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			nav.toTitle();
			return true;
		}
		return super.captureInput(ip);
	}

	private exit = () => {
		AlertPanel.confirm(html`${t('Exit the game?')}`).then(
			(ok) => {
				if (ok) quitApp();
			},
			() => {}
		);
	};

	render() {
		return html`<div class="absolute inset-0 flex flex-col items-center justify-center gap-10">
			<h1
				class="text-[7rem] font-black leading-none tracking-[0.15em]
					bg-gradient-to-b from-white to-white/50 bg-clip-text text-transparent"
			>
				${GAME_TITLE.toUpperCase()}
			</h1>
			<app-list class="block w-[26rem] text-[1.5rem]">
				<app-btn
					name="campaign"
					help=${t2('Fight the CPU tanks, one stage after another — or play the levels you drew.')}
					@callback=${() => nav.toCampaign()}
					>${t('Campaign')}</app-btn
				>
				<app-btn
					name="versus"
					help=${t2('Up to four tanks on one map: players on this machine and CPUs.')}
					@callback=${() => nav.toVersus()}
					>${t('Versus')}</app-btn
				>
				<app-btn
					name="online"
					help=${t2('Play against people on other machines: open a room or join one.')}
					@callback=${() => nav.toOnline()}
					>${t('Online')}</app-btn
				>
				<app-btn name="editor" help=${t2('Draw your own levels.')} @callback=${() => nav.toLevels()}
					>${t('Level editor')}</app-btn
				>
				<app-btn
					name="howto"
					help=${t2('Controls, terrain, tools and items.')}
					@callback=${() => nav.openHowTo()}
					>${t('How to play')}</app-btn
				>
				<app-btn
					name="settings"
					help=${t2('Language, sound and controls.')}
					@callback=${() => nav.openSettings()}
					>${t('Settings')}</app-btn
				>
				${canQuitApp() ? html`<app-btn name="exit" @callback=${this.exit}>${t('Exit')}</app-btn>` : ''}
			</app-list>
		</div>`;
	}
}
register(MainMenu);
