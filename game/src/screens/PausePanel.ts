import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input, type InputGroup } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { TIRES, WEAPONS } from '../game/items';
import type { GameScreen } from './GameScreen';
import { PANEL_STYLE, SCROLL_PANEL_STYLE } from './panelStyle';
import { pauseKeyDown } from './pauseKey';
import { AnimPanel } from './transitions';
import '../components';

export class PausePanel extends AnimPanel {
	static readonly tag = 'app-pause';
	static suspendOnExit = false;
	game!: GameScreen;

	connectedCallback(): void {
		this.style.cssText = this.game.armorySeat >= 0 ? SCROLL_PANEL_STYLE : PANEL_STYLE;
		super.connectedCallback();
	}

	private resumeMatch = () => {
		sfx('back');
		this.game.resumeMatch();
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
		if (this.game.session) {
			AlertPanel.confirm(html`${t('Leave the match? You cannot come back to it.')}`).then(
				(ok) => {
					if (ok) this.game.leaveOnline();
				},
				() => {}
			);
			return;
		}
		AlertPanel.confirm(html`${t('Quit to menu?')}`).then(
			(ok) => {
				if (ok) nav.toMenu();
			},
			() => {}
		);
	};

	/** A weapon or tyre by the line the armory shows for it. */
	private gearLabel = (def: { name: string }): string => t(def.name);

	private pick(name: 'weapon' | 'special' | 'tire', list: readonly { name: string }[]): void {
		const value = (this.querySelector(`app-select[name=armory-${name}]`) as unknown as { value: string }).value;
		const k = list.findIndex((def) => this.gearLabel(def) === value);
		if (k >= 0 && this.game.armoryChoice) this.game.armoryChoice[name] = k;
	}

	/** Any weapon, special weapon and tyre, handed out when the match runs again — a drawn level's rule. */
	private armory() {
		const tank = this.game.game?.fullState.tanks[this.game.armorySeat];
		if (!tank) return '';
		const choice = (this.game.armoryChoice ??= { weapon: tank.weapon, special: tank.special, tire: tank.tire });
		const options = (keep: (w: number) => boolean) =>
			WEAPONS.flatMap((def, w) => (keep(w) ? [this.gearLabel(def)] : [])).join(',');
		const specials = options((w) => WEAPONS[w]!.special);
		return html`<app-select
				name="armory-weapon"
				dense
				options=${options((w) => !WEAPONS[w]!.special)}
				value=${this.gearLabel(WEAPONS[choice.weapon]!)}
				help=${t2('Handed out when the match runs again.')}
				@callback=${() => this.pick('weapon', WEAPONS)}
				>${t('Weapon')}</app-select
			>
			<app-select
				name="armory-special"
				dense
				options=${choice.special < 0 ? `—,${specials}` : specials}
				value=${choice.special < 0 ? '—' : this.gearLabel(WEAPONS[choice.special]!)}
				help=${t2('Handed out with a full load when the match runs again.')}
				@callback=${() => this.pick('special', WEAPONS)}
				>${t('Special weapon')}</app-select
			>
			<app-select
				name="armory-tire"
				dense
				options=${TIRES.map(this.gearLabel).join(',')}
				value=${this.gearLabel(TIRES[choice.tire]!)}
				help=${t2('Handed out when the match runs again.')}
				@callback=${() => this.pick('tire', TIRES)}
				>${t('Tyres')}</app-select
			>`;
	}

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
		// Online the match is everybody's: whoever stopped it, or the host, starts it again — and
		// only once every machine is holding the same frame.
		const online = this.game.pauseInfo;
		const quit = online
			? t('Leave the match')
			: nav.matchOrigin().kind === 'editor'
				? t('Back to the editor')
				: t('Quit to menu');
		const rows = html`<app-btn
				name="resume"
				?lock=${!!online && !online.mayResume}
				lockhelp=${t2('The player who paused, or the host, resumes — once everyone is ready.')}
				@callback=${this.resumeMatch}
				>${t('Resume')}</app-btn
			>
			${this.game.armorySeat >= 0 ? this.armory() : ''}
			<app-btn
				name="controls"
				help=${t2('Keys and buttons, auto-aim, the touch controls and the camera.')}
				@callback=${() => nav.openControls()}
				>${t('Controls')}</app-btn
			>
			<app-btn name="howto" help=${t2('Controls, terrain, tools and items.')} @callback=${this.howTo}
				>${t('How to play')}</app-btn
			>
			${online ? '' : html`<app-btn name="restart" @callback=${this.restart}>${t('Restart')}</app-btn>`}
			<app-btn name="quit" @callback=${this.quit}>${quit}</app-btn>`;
		const heading = html`<h2 class="mb-5 flex-none text-[2rem] font-black">${t('Paused')}</h2>
			${online?.by ? html`<p class="mb-4 text-[1.1rem] text-white/75">${t('{{who}} paused the match.', { who: online.by })}</p>` : ''}`;
		if (this.game.armorySeat >= 0)
			return html`<div class="flex h-full w-[34rem] max-w-[86vw] flex-col text-center">
				${heading}
				<div class="min-h-0 flex-1 text-[1.4rem]"><app-scroll>${rows}</app-scroll></div>
			</div>`;
		return html`<div class="text-center">
			${heading}
			<app-list class="mx-auto block w-[20rem] text-[1.4rem]">${rows}</app-list>
		</div>`;
	}
}
register(PausePanel);
