// App router. Screens register their own tags and import `nav`; `nav` creates screens by tag,
// so there is no import cycle between the router and the screens.
import { UIMaster } from 'domgameui';
import { ControlWrap, ControllerId, UIInputMode } from 'controlwrap';
import { createHud } from './components/Hud';
import { controlHints } from './components/ControlHintBar';
import type { TanksMatchSession } from './game/matchGame';
import type { MatchConfig } from './game/types';
import type { CoopSetup, VersusSetup } from './screens/JoinScreen';
import type { ShopVisit } from './screens/ShopScreen';

/** Where a match was set up — and so where "back" leads once it is over. */
export type MatchOrigin =
	| { kind: 'campaign' }
	| { kind: 'levels' }
	| { kind: 'versus' }
	| { kind: 'editor'; levelId: string }
	| { kind: 'online' };

let uim: UIMaster;
let origin: MatchOrigin = { kind: 'versus' };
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
	/** The stage list; `tab` 1 opens on the player's own levels. */
	toCampaign(tab = 0): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-campaign', { tab }, true);
	},
	toVersus(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-versus');
	},
	/** Versus, step two: every controller reads for itself, and whoever presses fire first is P1. */
	toJoin(setup: VersusSetup): void {
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-join', { setup }, true);
	},
	/** A campaign stage played together: every controller presses fire to join, as for versus. */
	toCoopJoin(coop: CoopSetup): void {
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-join', { coop }, true);
	},
	/** The shop between two campaign stages. */
	toShop(visit: ShopVisit): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-shop', { visit }, true);
	},
	/** The rooms other players have opened, and the way to open one. */
	toOnline(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-online', {}, true);
	},
	/** The online room says who plays: every machine seats its own people, as on the couch. */
	toRoomJoin(): void {
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-join', {}, true);
	},
	/** The room this machine is in. */
	toRoom(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-room', {}, true);
	},
	/** The player's own levels, to draw and redraw. */
	toLevels(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-levels', {}, true);
	},
	toEditor(levelId: string): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-editor', { levelId }, true);
	},
	/**
	 * `from` says where the match was set up; a rematch leaves it out and keeps the last one.
	 * `session` makes it a networked match: the screen then waits for the host's config.
	 */
	toGame(config: MatchConfig, from?: MatchOrigin, session?: TanksMatchSession): void {
		if (from) origin = from;
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-game', { config, session }, true);
	},
	matchOrigin(): MatchOrigin {
		return origin;
	},
	/** Back to the screen the match was set up on. */
	toOrigin(): void {
		if (origin.kind === 'editor') nav.toEditor(origin.levelId);
		else if (origin.kind === 'online') nav.toRoom();
		else if (origin.kind === 'versus') nav.toVersus();
		else nav.toCampaign(origin.kind === 'levels' ? 1 : 0);
	},
	openSettings(): void {
		showPanel('app-settings');
	},
	openControls(): void {
		showPanel('app-controls');
	},
	openPlayerNames(): void {
		showPanel('app-player-names');
	},
	/** `controllerIndex` picks whose keys the controls chart names. */
	openHowTo(controllerIndex: number = ControlWrap.getInstance().mainControllerIndex): void {
		showPanel('app-howto', { controllerIndex });
	},
	/**
	 * The controller driving the menus right now. A browser window needs a click before it has
	 * focus, so the title screen is often claimed by the mouse (keyboard 1) and then played on a
	 * pad: the last device that pressed something wins over whoever claimed the title.
	 */
	mainController(): number {
		const cw = ControlWrap.getInstance();
		const last = cw.lastInputIndex;
		if (ControllerId.isKeyboard(last) || ControllerId.isGamepad(last)) return last;
		return cw.mainControllerIndex >= 0 ? cw.mainControllerIndex : ControllerId.KEYBOARD_1;
	},
};
