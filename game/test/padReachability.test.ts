// Root AGENTS.md rule 13 — "no element is an island" — on the real screens, by machine.
// `auditReachability` presses real navigation through UIMaster and lists every control the
// cursor never lands on. A new screen or panel belongs in here.
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { UIMaster, auditReachability, describeElement, formatReachability } from 'domgameui';
import { initGameI18n, changeLanguage } from '../src/i18n';
import { AIM_BUTTONS, PLAY_BUTTONS, initInput } from '../src/input';
import { P2pLobby, type Rendezvous } from 'netlobby';
import { TanksGame } from '../src/game/TanksGame';
import { blankLevel } from '../src/game/levels';
import { MAX_TANKS, campaignConfig, levelConfig, versusConfig } from '../src/game/matchSetup';
import { disconnect, encodeSetup, useLobby } from '../src/net/online';
import { deleteLevel, myLevels, newLevel } from '../src/store/levels';
import { settings } from '../src/store/settings';
import '../src/components';
import '../src/screens';

const settle = () => new Promise((r) => setTimeout(r, 120));

/** A lobby with nobody else on it: enough to stand on the online screens. */
async function lobbyAlone(): Promise<P2pLobby> {
	const rendezvous: Rendezvous = {
		list: async () => [],
		host: async () => ({ id: 'room-under-test', update() {}, close: async () => {} }),
		join: async () => {
			throw new Error('nobody to join');
		},
	};
	const lobby = new P2pLobby({
		name: 'ann',
		rendezvous,
		factory: () => {
			throw new Error('no peer connection in this test');
		},
	});
	await lobby.init();
	useLobby(lobby);
	return lobby;
}

async function show(kind: 'main' | 'panel', tag: string, props: Record<string, unknown> = {}): Promise<HTMLElement> {
	const el = document.createElement(tag);
	Object.assign(el, props);
	if (kind === 'main') await UIMaster.instance.showMain(el as never);
	else await UIMaster.instance.showPanel(el as never);
	await settle();
	return el;
}

async function expectNoIslands(root: Element, count: number): Promise<void> {
	const r = await auditReachability(root);
	expect(r.selectable.length, formatReachability(r)).toBe(count);
	expect(r.unreachable.map(describeElement), formatReachability(r)).toEqual([]);
}

beforeAll(() => {
	localStorage.clear();
	initGameI18n();
	changeLanguage('en');
	initInput();
	UIMaster._resetForTest();
	const div = document.createElement('div');
	document.body.appendChild(div);
	UIMaster.create(div as HTMLDivElement);
});

afterEach(async () => {
	disconnect();
	for (const level of [...myLevels()]) deleteLevel(level.id);
	await UIMaster.instance.closeAllPanel();
	await UIMaster.instance.showMain(undefined);
});

describe('every control is reachable on a pad', () => {
	it('main menu', async () => {
		await expectNoIslands(await show('main', 'app-mainmenu'), 6);
	});

	it('online: the room list with no rooms, and the room as its host', async () => {
		const lobby = await lobbyAlone();
		await expectNoIslands(await show('main', 'app-online'), 4);
		await lobby.createRoom({
			name: 'den',
			maxMembers: MAX_TANKS,
			data: encodeSetup({
				mapId: 'river',
				levelName: '',
				timeLimitSec: 180,
				lives: 1,
				cpus: 2,
				cpuLevel: 2,
				mode: 'last',
				scoreTarget: 10,
				scoreHp: 50,
			}),
		});
		await expectNoIslands(await show('main', 'app-room'), 8);
		// A score match has two settings of its own where the other mode has its lives.
		await lobby.setRoomData(
			encodeSetup({
				mapId: 'river',
				levelName: '',
				timeLimitSec: 180,
				lives: 1,
				cpus: 2,
				cpuLevel: 2,
				mode: 'score',
				scoreTarget: 10,
				scoreHp: 50,
			})
		);
		await expectNoIslands(await show('main', 'app-room'), 9);
	});

	it('stage select: the campaign, locked stages included, and the drawn levels', async () => {
		await expectNoIslands(await show('main', 'app-campaign'), 12);
		newLevel();
		await expectNoIslands(await show('main', 'app-campaign', { tab: 1 }), 5);
	});

	it('level editor: the list of levels and the editor menu', async () => {
		const level = newLevel();
		await expectNoIslands(await show('main', 'app-levels'), 3);
		const editor = await show('main', 'app-editor', { levelId: level.id });
		await expectNoIslands(await show('panel', 'app-editor-menu', { editor }), 11);
	});

	it('the pause menu, with and without a drawn level’s armory', async () => {
		const paused = (armory: boolean) => {
			const config = levelConfig({ ...blankLevel('p', 'p'), options: { armory } });
			return { config, game: new TanksGame(config), pauseInfo: null, armorySeat: armory ? 0 : -1 };
		};
		await expectNoIslands(await show('panel', 'app-pause', { game: paused(false) }), 5);
		await expectNoIslands(await show('panel', 'app-pause', { game: paused(true) }), 8);
	});

	it('versus setup', async () => {
		await expectNoIslands(await show('main', 'app-versus'), 8);
		newLevel();
		await expectNoIslands(await show('main', 'app-versus'), 9);
		settings.set({ versus: { mode: 'score' } });
		await expectNoIslands(await show('main', 'app-versus'), 10);
		settings.set({ versus: { mode: 'last' } });
	});

	it('settings', async () => {
		await expectNoIslands(await show('panel', 'app-settings'), 6);
	});

	it('controls', async () => {
		await expectNoIslands(await show('panel', 'app-controls'), 7);
	});

	it('touch layout: the control, its size and place, reset and done', async () => {
		await expectNoIslands(await show('panel', 'app-touch-layout'), 6);
	});

	it('keyboard mapping: the seat count, every key of every seat, and a reset per seat', async () => {
		const seats = settings.get().controls.keyboardPlayers;
		const rows = PLAY_BUTTONS.length + 4 + AIM_BUTTONS.length;
		await expectNoIslands(await show('panel', 'app-keyboard-config'), 1 + seats * (rows + 1));
	});

	it('how to play', async () => {
		await expectNoIslands(await show('panel', 'app-howto', { controllerIndex: 0 }), 6);
	});

	it('pause menu, alone and in a networked match', async () => {
		await expectNoIslands(await show('panel', 'app-pause', { game: {} }), 5);
		await UIMaster.instance.closeAllPanel();
		const online = { session: {}, pauseInfo: { by: 'bob', mayResume: false } };
		await expectNoIslands(await show('panel', 'app-pause', { game: online }), 4);
	});

	it('result, after a campaign win and after a versus match', async () => {
		const campaign = campaignConfig(0);
		const won = new TanksGame(campaign).fullState;
		won.winner = 0;
		await expectNoIslands(await show('panel', 'app-result', { config: campaign, state: won }), 4);
		expect(settings.get().campaign.cleared).toBe(1);
		await UIMaster.instance.closeAllPanel();

		const versus = versusConfig('meadow', 0, [
			{ kind: 'pad', controllerIndex: 0 },
			{ kind: 'cpu', level: 1 },
		]);
		await expectNoIslands(
			await show('panel', 'app-result', { config: versus, state: new TanksGame(versus).fullState }),
			3
		);
		await UIMaster.instance.closeAllPanel();
		await expectNoIslands(
			await show('panel', 'app-result', { config: versus, state: new TanksGame(versus).fullState, online: true }),
			1
		);
	});
});
