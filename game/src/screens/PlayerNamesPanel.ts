// Settings › Player names: what this machine's players are called, by the order they join — P1 is
// whoever presses first. Online a player is shown as "<machine>-<name>" (`net/online.ts`); one with
// no name of their own is "<machine>-P1". A phone has one player, so it lists P1 alone.
import { register, html } from 'domgameui';
import { NO, type Input } from 'controlwrap';
import { isMobileDevice } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { MAX_TANKS } from '../game/matchSetup';
import { settings } from '../store/settings';
import { TextPrompt } from '../components/TextPrompt';
import { PANEL_STYLE } from './panelStyle';
import { AnimPanel } from './transitions';
import { MAX_PLAYER_NAME, localName } from './labels';
import '../components';

export class PlayerNamesPanel extends AnimPanel {
	static readonly tag = 'app-player-names';
	static suspendOnExit = false;

	connectedCallback(): void {
		this.style.cssText = PANEL_STYLE;
		super.connectedCallback();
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

	private rename(index: number): void {
		void TextPrompt.ask({
			heading: t('P{{n}}’s name', { n: index + 1 }),
			value: settings.get().playerNames[index] ?? '',
			maxLength: MAX_PLAYER_NAME,
		}).then((name) => {
			if (!name) return;
			const names = [...settings.get().playerNames];
			while (names.length < index) names.push('');
			names[index] = name;
			settings.set({ playerNames: names });
			this.requestUpdate();
		});
	}

	private reset = () => {
		settings.set({ playerNames: [] });
		sfx('click');
		this.requestUpdate();
	};

	render() {
		const rows = isMobileDevice() ? 1 : MAX_TANKS;
		return html`<div class="w-[32rem]">
			<h2 class="mb-5 text-center text-[2rem] font-black">${t('Player names')}</h2>
			<app-list class="block text-[1.25rem]">
				${Array.from(
					{ length: rows },
					(_, k) =>
						html`<app-btn
							name=${`player-${k + 1}`}
							help=${t2('P1 is whoever presses first on this machine, P2 the next.')}
							@callback=${() => this.rename(k)}
							><span class="flex w-full justify-between gap-4"
								><span>${t('P{{n}}', { n: k + 1 })}</span><span>${localName(k)}</span></span
							></app-btn
						>`
				)}
				<app-btn name="reset" help=${t2('Every player back to P1, P2…')} @callback=${this.reset}
					>${t('Reset names')}</app-btn
				>
				<app-btn name="back" @callback=${this.done}>${t('Back')}</app-btn>
			</app-list>
		</div>`;
	}
}
register(PlayerNamesPanel);
