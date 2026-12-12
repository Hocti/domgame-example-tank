import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input, type InputGroup } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import type { GameScreen } from './GameScreen';
import { PANEL_STYLE } from './panelStyle';
import { pauseKeyDown } from './pauseKey';
import { AnimPanel } from './transitions';
import '../components';

export class PausePanel extends AnimPanel {
	static readonly tag = 'app-pause';
	static suspendOnExit = false;
	game!: GameScreen;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
	}

	private resumeMatch = () => {
		sfx('back');
		void this.close().then(() => this.game.setPaused(false));
	};

	private howTo = () => {
		const by = this.game.pausedBy;
		nav.openHowTo(by >= 1000 ? nav.mainController() : by);
	};

	private restart = () => {
		void this.close().then(() => nav.toGame(this.game.config));
	};

	private quit = () => {
		if (nav.matchOrigin().kind === 'editor') {
			nav.toOrigin();
			return;
		}
		AlertPanel.confirm(html`${t('Quit to menu?')}`).then(
			(ok) => {
				if (ok) nav.toMenu();
			},
			() => {}
		);
	};

	/** False until the press that opened this menu has been let go — see `pauseKeyDown`. */
	private armed = false;

	captureAllInput(ips: InputGroup): boolean {
		if (!this.armed) this.armed = !pauseKeyDown(ips);
		return super.captureAllInput(ips);
	}

	captureInput(ip: Input): boolean {
		if (NO(ip)) {
			if (this.armed) this.resumeMatch();
			return true;
		}
		return super.captureInput(ip);
	}

	render() {
		return html`<div class="text-center">
			<h2 class="mb-5 text-[2rem] font-black">${t('Paused')}</h2>
			<app-list class="inline-flex w-[20rem] flex-col text-[1.4rem]">
				<app-btn name="resume" @callback=${this.resumeMatch}>${t('Resume')}</app-btn>
				<app-btn name="howto" help=${t2('Controls, terrain, tools and items.')} @callback=${this.howTo}
					>${t('How to play')}</app-btn
				>
				<app-btn name="restart" @callback=${this.restart}>${t('Restart')}</app-btn>
				<app-btn name="quit" @callback=${this.quit}
					>${nav.matchOrigin().kind === 'editor' ? t('Back to the editor') : t('Quit to menu')}</app-btn
				>
			</app-list>
		</div>`;
	}
}
register(PausePanel);
