// App router. Screens register their own tags and import `nav`; `nav` creates screens by tag,
// so there is no import cycle between the router and the screens.
import { UIMaster } from 'domgameui';
import { ControlWrap, UIInputMode } from 'controlwrap';
import { createHud } from './components/Hud';
import { controlHints } from './components/ControlHintBar';
import type { MatchConfig } from './game/types';

let uim: UIMaster;
let mainTag = '';
let mainChain: Promise<void> = Promise.resolve();

function makeScreen(tag: string, props: Record<string, unknown>): HTMLElement {
	const el = document.createElement(tag);
	Object.assign(el, props);
	return el;
}

/**
 * Show a main screen. Calls are serialised because `UIMaster.showMain` awaits the outgoing
 * screen's exit animation, and a second call landing inside that window would strand the screen
 * in between. `repeatable` is for a screen whose identity is its props (a match).
 */
function setMain(tag: string, props: Record<string, unknown> = {}, repeatable = false): void {
	if (!repeatable && mainTag === tag) return;
	mainTag = tag;
	const el = makeScreen(tag, props);
	mainChain = mainChain
		.then(() => uim.closeAllPanel())
		.then(() => uim.showMain(el as never))
		.catch(() => {});
}

function showPanel(tag: string, props: Record<string, unknown> = {}): void {
	void uim.showPanel(makeScreen(tag, props) as never);
}

/** Menus answer to every device; a match reads each seat from its own controller. */
function uiMode(mode: UIInputMode): void {
	ControlWrap.getInstance().uiInputMode = mode;
}

export function boot(master: UIMaster): void {
	uim = master;
	void uim.showFG(createHud() as never);
	setMain('app-title');
}

export const nav = {
	/** Back to "press any key": the main player's seat is given up and claimed again. */
	toTitle(): void {
		uiMode(UIInputMode.single);
		ControlWrap.getInstance().mainControllerIndex = -1;
		setMain('app-title');
	},
	toMenu(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-mainmenu');
	},
	toCampaign(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-campaign');
	},
	toVersus(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-versus');
	},
	toGame(config: MatchConfig): void {
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-game', { config }, true);
	},
	openSettings(): void {
		showPanel('app-settings');
	},
	/** `controllerIndex` picks whose keys the controls chart names. */
	openHowTo(controllerIndex: number = ControlWrap.getInstance().mainControllerIndex): void {
		showPanel('app-howto', { controllerIndex });
	},
	/** The controller that claimed the title screen; keyboard 1 if a mouse did. */
	mainController(): number {
		const main = ControlWrap.getInstance().mainControllerIndex;
		return main >= 0 ? main : 0;
	},
};
