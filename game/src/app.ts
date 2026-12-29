// App router. Screens register their own tags and import `nav`; `nav` creates screens by tag,
// so there is no import cycle between the router and the screens.
import { UIMaster, hintPlayerIndex } from 'domgameui';
import { inviteInLink } from '@domgame-netkit/netlobby';
import { roomInLink } from '@domgame-netkit/netsignal';
import { lobby, signalServer, useInviteServer } from './net/online';
import { clearRoomAddress, inviteServer, syncRoomAddress } from './net/roomAddress';
import { ControlWrap, ControllerId, UIInputMode } from 'controlwrap';
import { leaveMatch } from './game/iconTextures';
import { createHud } from './components/Hud';
import { controlHints } from './components/ControlHintBar';
import type { TanksMatchSession } from './game/matchGame';
import type { MatchConfig } from './game/types';
import type { MainMenu } from './screens/MainMenu';
import type { CoopSetup } from './screens/JoinScreen';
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
let home: MainMenu | undefined;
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
	const leavingMatch = mainTag === 'app-game' || mainTag === 'app-shop';
	mainTag = tag;
	const el = makeScreen(tag, props);
	home = tag === 'app-mainmenu' ? (el as MainMenu) : undefined;
	mainChain = mainChain
		.then(() => uim.closeAllPanel())
		.then(() => uim.showMain(el as never))
		.then(() => {
			// The shop keeps the whole stage. Only the next actual match can decide what to reuse.
			if (leavingMatch && tag !== 'app-game' && tag !== 'app-shop') return leaveMatch();
		})
		.catch((error) => console.error('[navigation]', error));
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
	// A link opened while the game is already on this page changes the address and nothing else.
	addEventListener('hashchange', () => {
		if (wayInLink()) location.reload();
	});
	const way = wayInLink();
	if (!way) {
		nav.toTitle();
		return;
	}
	// The title screen's first press is what says who plays here; a link skips it.
	ControlWrap.getInstance().mainControllerIndex = ControllerId.KEYBOARD_1;
	nav.toOnline(way);
}

/** A link into somebody's room: a listed one by its code, or an invite carried by hand. */
export type WayIn = { room?: string; invite?: string; server?: string; reopening?: boolean };

function wayInLink(): WayIn | null {
	const room = roomInLink(location.href);
	if (room) return { room, server: inviteServer(location.href), reopening: history.state?.tankHosted === true };
	const invite = inviteInLink(location.href);
	return invite ? { invite } : null;
}

export const nav = {
	/** Back to "press any key": the main player's seat is given up and claimed again. */
	toTitle(): void {
		uiMode(UIInputMode.single);
		ControlWrap.getInstance().mainControllerIndex = -1;
		controlHints.hide();
		if (home) home.setWaiting(true);
		else setMain('app-mainmenu', { waiting: true });
	},
	toMenu(): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		if (home) home.setWaiting(false);
		else setMain('app-mainmenu');
	},
	/** The stage list; `tab` 1 opens on the player's own levels. */
	toCampaign(tab = 0): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-campaign', { tab }, true);
	},
	/** Couch versus: every controller reads for itself, and whoever presses fire first is P1. The rules open over it. */
	toVersus(): void {
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-join', { kind: 'couch' }, true);
	},
	/** A campaign stage played together: every controller presses fire to join, as for versus. */
	toCoopJoin(coop: CoopSetup): void {
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-join', { kind: 'coop', coop }, true);
	},
	/** The shop between two campaign stages. */
	toShop(visit: ShopVisit): void {
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-shop', { visit }, true);
	},
	/** The rooms other players have opened, and the way to open one. `way`: where this page's link leads. */
	toOnline(way: WayIn = {}): void {
		if (way.server) useInviteServer(way.server);
		if (!way.room && roomInLink(location.href)) clearRoomAddress();
		uiMode(UIInputMode.single);
		controlHints.show();
		setMain('app-online', way, true);
	},
	/** The room this machine is in: every machine seats its own people, as on the couch; the host opens the rules over it. */
	toRoom(): void {
		syncRoomAddress(lobby(), signalServer());
		uiMode(UIInputMode.multi);
		controlHints.hide();
		setMain('app-join', { kind: 'online' }, true);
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
	openSettings(inMatch = false): void {
		showPanel('app-settings', { inMatch });
	},
	openControls(): void {
		showPanel('app-controls');
	},
	/** `controllerIndex` picks whose keys the controls chart names. */
	openHowTo(controllerIndex: number = ControlWrap.getInstance().mainControllerIndex): void {
		showPanel('app-howto', { controllerIndex });
	},
	/** The controller driving the menus right now — the one the hint bars name. */
	mainController(): number {
		const index = hintPlayerIndex();
		return ControllerId.isVirtual(index) ? ControllerId.KEYBOARD_1 : index;
	},
};
