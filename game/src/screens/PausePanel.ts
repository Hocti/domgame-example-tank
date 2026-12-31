import { AlertPanel, register, html } from 'domgameui';
import { NO, type Input, type InputGroup } from 'controlwrap';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { onF1 } from '../cheats';
import { TIRES, WEAPONS, isBomb, isSpecial } from '../game/items';
import { Dev } from '../game/types';
import { isHostHere } from '../net/online';
import { openRoomPanel } from '../net/roomPanel';
import { ControllerPanel } from './ControllerPanel';
import type { GameScreen } from './GameScreen';
import { PANEL_STYLE, SCROLL_PANEL_STYLE } from './panelStyle';
import { roomPanelLabel } from './roomPanelLabel';
import { pauseKeyDown } from './pauseKey';
import { AnimPanel } from './transitions';
import '../components';

export class PausePanel extends AnimPanel {
	static readonly tag = 'app-pause';
	static suspendOnExit = false;
	/** A match this machine only watches goes on behind its menu. One that is paused does not run. */
	static readonly overGame = true;
	game!: GameScreen;

	private stopF1?: () => void;

	connectedCallback(): void {
		this.restyle();
		super.connectedCallback();
		this.stopF1 = onF1(this.toggleDev);
	}

	disconnectedCallback(): void {
		this.stopF1?.();
		super.disconnectedCallback();
	}

	private restyle(): void {
		this.style.cssText = this.game.gearSeat >= 0 ? SCROLL_PANEL_STYLE : PANEL_STYLE;
	}

	/** F1: the developer panel, offline only — online a match is everybody's. */
	private toggleDev = () => {
		if (this.game.session) return;
		sfx('select');
		this.game.devOpen = !this.game.devOpen;
		this.game.armoryChoice = undefined;
		this.restyle();
		this.requestUpdate();
	};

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

	private stageSelect = () => {
		AlertPanel.confirm(html`${t('Return to stage select?')}`).then(
			(ok) => {
				if (ok) nav.toCampaign();
			},
			() => {}
		);
	};

	private quit = () => {
		if (nav.matchOrigin().kind === 'editor') {
			nav.toOrigin();
			return;
		}
		if (this.game.session) {
			const ask = isHostHere()
				? t('End the match for everyone? You all go back to the room.')
				: t('Leave this match? You stay in the room and play in the next one.');
			AlertPanel.confirm(html`${ask}`).then(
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

	private selected(name: string): string {
		return (this.querySelector(`app-select[name=armory-${name}]`) as unknown as { value: string }).value;
	}

	private pick(name: 'weapon' | 'special' | 'bomb' | 'tire', list: readonly { name: string }[]): void {
		const value = this.selected(name);
		const k = list.findIndex((def) => this.gearLabel(def) === value);
		if (k >= 0 && this.game.armoryChoice) this.game.armoryChoice[name] = k;
	}

	private flip(checked: boolean, bit: number): void {
		const choice = this.game.armoryChoice;
		if (!choice) return;
		choice.dev = checked ? choice.dev | bit : choice.dev & ~bit;
		this.requestUpdate();
	}

	/**
	 * Any weapon, special weapon, bomb and tyre, handed out when the match runs again — a drawn
	 * level's rule, and the developer panel's, which adds endless HP and endless special rounds.
	 */
	private armory() {
		const dev = this.game.devOpen && !this.game.session;
		const tank = this.game.game?.fullState.tanks[this.game.gearSeat];
		if (!tank) return '';
		const choice = (this.game.armoryChoice ??= {
			weapon: tank.weapon,
			special: tank.special,
			bomb: tank.bomb,
			tire: tank.tire,
			dev: dev ? tank.dev | Dev.armory : tank.dev,
		});
		const options = (keep: (w: number) => boolean) =>
			WEAPONS.flatMap((def, w) => (keep(w) ? [this.gearLabel(def)] : [])).join(',');
		const specials = options(isSpecial);
		const bombs = options(isBomb);
		const switches = dev
			? html`<app-toggle
						name="armory-hp"
						dense
						?checked=${Boolean(choice.dev & Dev.hp)}
						help=${t2('Nothing takes HP or armour from this tank.')}
						@callback=${(event: CustomEvent<boolean>) => this.flip(event.detail, Dev.hp)}
						>${t('Endless HP')}</app-toggle
					>
					<app-toggle
						name="armory-rounds"
						dense
						?checked=${Boolean(choice.dev & Dev.rounds)}
						help=${t2('The special weapon is loaded again when its last round is spent.')}
						@callback=${(event: CustomEvent<boolean>) => this.flip(event.detail, Dev.rounds)}
						>${t('Endless special')}</app-toggle
					>`
			: '';
		return html`${dev ? html`<p class="mt-3 mb-1 text-[1rem] font-bold text-amber-300">${t('Developer')}</p>` : ''}
			<app-select
				name="armory-weapon"
				dense
				options=${options((w) => !isSpecial(w) && !isBomb(w))}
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
				name="armory-bomb"
				dense
				options=${choice.bomb < 0 ? `—,${bombs}` : bombs}
				value=${choice.bomb < 0 ? '—' : this.gearLabel(WEAPONS[choice.bomb]!)}
				help=${t2('Handed out when the match runs again.')}
				@callback=${() => this.pick('bomb', WEAPONS)}
				>${t('Bomb')}</app-select
			>
			<app-select
				name="armory-tire"
				dense
				options=${TIRES.map(this.gearLabel).join(',')}
				value=${this.gearLabel(TIRES[choice.tire]!)}
				help=${t2('Handed out when the match runs again.')}
				@callback=${() => this.pick('tire', TIRES)}
				>${t('Tyres')}</app-select
			>
			${switches}`;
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
		const quit = this.game.session
			? t('Back to the waiting room')
			: nav.matchOrigin().kind === 'editor'
				? t('Back to the editor')
				: t('Quit to menu');
		const resume = html`<app-btn
				name="resume"
				?lock=${!!online && !online.mayResume}
				lockhelp=${t2('The player who paused, or the host, resumes — once everyone is ready.')}
				@callback=${this.resumeMatch}
				>${t('Resume')}</app-btn
			>`;
		const rows = html`
			${this.game.gearSeat >= 0 ? this.armory() : ''}
			${nav.matchOrigin().kind === 'campaign' ? html`<app-btn name="settings" @callback=${() => nav.openSettings(true)}>${t('Settings')}</app-btn>` : ''}
			${this.game.maySwitchControllers ? html`<app-btn name="switch" @callback=${() => ControllerPanel.open(this.game)}>${t('Switch controllers')}</app-btn>` : ''}
			<app-btn
				name="controls"
				help=${t2('Keys and buttons, auto-aim, the touch controls and the camera.')}
				@callback=${() => nav.openControls()}
				>${t('Controls')}</app-btn
			>
			${
				this.game.session
					? ''
					: html`<app-btn
							name="howto"
							help=${t2('Controls, terrain, tools and items.')}
							@callback=${this.howTo}
							>${t('How to play')}</app-btn
						>`
			}
			${
				this.game.session
					? html`<app-btn
							name="players"
							help=${t2('Who is here and how far away, voice chat, and leaving the room.')}
							@callback=${openRoomPanel}
							>${roomPanelLabel()}</app-btn
						>`
					: html`<app-btn name="restart" @callback=${this.restart}>${t('Restart')}</app-btn>`
			}
			${!this.game.session && nav.matchOrigin().kind === 'campaign'
				? html`<app-btn name="stage-select" @callback=${this.stageSelect}>${t('Stage select')}</app-btn>`
				: ''}`;
		const quitButton = html`<app-btn name="quit" @callback=${this.quit}>${quit}</app-btn>`;
		const heading = html`<h2 class="mb-5 flex-none text-[2rem] font-black">
				${this.game.watching && !online ? t('Watching') : t('Paused')}
			</h2>
			${online?.by ? html`<p class="mb-4 text-[1.1rem] text-white/75">${t('{{who}} paused the match.', { who: online.by })}</p>` : ''}`;
		if (this.game.gearSeat >= 0)
			return html`<div class="flex h-full w-[34rem] max-w-[86vw] flex-col text-center">
				${heading}
				<div class="min-h-0 flex-1 text-[1.4rem]"><app-scroll>${rows}</app-scroll></div>
				<app-hori stretch class="mt-1 block shrink-0 text-[1.4rem]">${resume}${quitButton}</app-hori>
			</div>`;
		return html`<div class="text-center">
			${heading}
			<app-list class="mx-auto block w-[20rem] text-[1.4rem]">${resume}${rows}${quitButton}</app-list>
		</div>`;
	}
}
register(PausePanel);
