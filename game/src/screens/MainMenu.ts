import { register, html, AlertPanel, UIMaster, anyPlayerPress } from 'domgameui';
import { ControlWrap, ControllerId, NO, PAUSE, YES, type Input, type InputGroup } from 'controlwrap';
import { canQuitApp, quitApp } from 'platform_env';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { GAME_VERSION } from '../identity';
import { menuLogo, radarBackdrop } from './menuArt';
import { AnimScreen } from './transitions';
import '../components';
import './ProjectLink';

export class MainMenu extends AnimScreen {
	static readonly tag = 'app-mainmenu';
	static suspendOnExit = false;
	static ignoreX = true;
	waiting = false;
	private selectOpeningControl = false;
	private keyboardFallback?: ReturnType<typeof setTimeout>;

	connectedCallback(): void {
		super.connectedCallback();
		window.addEventListener('keydown', this.startOnKey);
	}

	disconnectedCallback(): void {
		window.removeEventListener('keydown', this.startOnKey);
		clearTimeout(this.keyboardFallback);
		super.disconnectedCallback();
	}

	setWaiting(waiting: boolean): void {
		if (this.waiting === waiting) return;
		this.waiting = waiting;
		this.selectOpeningControl = !waiting;
		clearTimeout(this.keyboardFallback);
		if (this.isConnected) UIMaster.instance.setActiveComponent(undefined);
		this.requestUpdate();
	}

	protected updated(): void {
		super.updated();
		if (!this.selectOpeningControl) return;
		this.selectOpeningControl = false;
		// The footer was the only child while waiting. Start the menu on its first action.
		this.autoFindCursor(true);
		this.findAndActiveFirstSelectable();
	}

	private start(controller: number): void {
		if (!this.waiting) return;
		ControlWrap.getInstance().mainControllerIndex = controller;
		nav.toMenu();
	}

	private startOnKey = (event: KeyboardEvent): void => {
		// Let the normal input frame claim a mapped keyboard first, including other local seats.
		if (!this.waiting || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
			event.key === 'Tab' || (event.target instanceof Element && event.target.closest('app-project-link'))) return;
		clearTimeout(this.keyboardFallback);
		this.keyboardFallback = setTimeout(() => this.start(ControllerId.KEYBOARD_1), 90);
	};

	private startOnPointer = (event: PointerEvent): void => {
		if (event.button === 0 && !(event.target instanceof Element && event.target.closest('app-project-link'))) {
			this.start(ControllerId.KEYBOARD_1);
		}
	};

	captureAllInput(inputs: InputGroup): boolean {
		if (!this.waiting) return super.captureAllInput(inputs);
		const who = anyPlayerPress(inputs);
		if (who !== -1) this.start(who);
		else if (YES(inputs.system) || PAUSE(inputs.system)) this.start(ControllerId.KEYBOARD_1);
		else return false;
		return true;
	}

	/** Cancel re-opens the title screen (who holds the main controller), so it is not advertised. */
	getHints() {
		if (this.waiting) return null;
		return [{ action: 'cancel' as const, label: t2('Back'), show: false }];
	}

	captureInput(ip: Input): boolean {
		if (!this.waiting && NO(ip)) {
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

	private menuButtons(canQuit: boolean) {
		return html`<app-btn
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
				${canQuit ? html`<app-btn name="exit" @callback=${this.exit}>${t('Exit')}</app-btn>` : ''}`;
	}

	render() {
		const canQuit = canQuitApp();
		return html`<div class="tank-main-menu" @pointerdown=${this.startOnPointer}>
			${radarBackdrop()}
			<div class="tank-menu-shade" aria-hidden="true"></div>
			<div class="tank-menu-actions" style=${`--tank-menu-rows:${canQuit ? 7 : 6}`}>
				${menuLogo()}
				<div class="tank-menu-choices">
					${this.waiting
						? html`<p class="tank-start-prompt">${t('press any key or click to start')}</p>`
						: this.menuButtons(canQuit)}
				</div>
			</div>
			<app-hori class="tank-home-links">
				<app-project-link name="project" ?unselectable=${this.waiting}></app-project-link>
				<app-project-link name="discord" .community=${true} ?unselectable=${this.waiting}></app-project-link>
			</app-hori>
			<span class="tank-home-version">v${GAME_VERSION}</span>
		</div>`;
	}
}
register(MainMenu);
