// Root AGENTS.md rule 13 — "no element is an island" — on the real screens, by machine.
// `auditReachability` presses real navigation through UIMaster and lists every control the
// cursor never lands on. A new screen or panel belongs in here.
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { UIMaster, auditReachability, describeElement, formatReachability } from 'domgameui';
import { initGameI18n, changeLanguage } from '../src/i18n';
import { AIM_BUTTONS, BACK_BUTTONS, PLAY_BUTTONS, initInput } from '../src/input';
import { SOLO_CONTROLLER } from '../src/game/types';
import { P2pLobby, type Rendezvous, type RendezvousHosting } from '@domgame-netkit/netlobby';
import { TanksGame } from '../src/game/TanksGame';
import { blankLevel } from '../src/game/levels';
import { MAX_TANKS, campaignConfig, levelConfig, versusConfig } from '../src/game/matchSetup';
import { NET_DEFAULTS, disconnect, encodeSetup, useLobby, type RoomSetup } from '../src/net/online';
import { askToLeaveRoom, initGameRoomPanel, openRoomPanel, roomPanelFrame } from '../src/net/roomPanel';
import * as roomPanel from '../src/net/roomPanel';
import { signalServer } from '../src/net/online';
import { savedRooms, setSavedHost, updateSavedRoom } from '../src/store/roomHistory';
import { joinByCode } from '../src/screens/roomLink';
import { couchRules, roomRules } from '../src/screens/matchRules';
import { deleteLevel, myLevels, newLevel } from '../src/store/levels';
import { settings } from '../src/store/settings';
import '../src/components';
import '../src/screens';

const settle = () => new Promise((r) => setTimeout(r, 120));

const SETUP: RoomSetup = {
	mapId: 'river',
	levelName: '',
	timeLimitSec: 180,
	lives: 1,
	cpus: 2,
	cpuLevel: 2,
	mode: 'last',
	scoreTarget: 10,
	scoreHp: 50,
	...NET_DEFAULTS,
};

const PLAYER_ID = 'ad058890-4b1c-4a19-aa31-b682e075f825';

const hosting: RendezvousHosting = {
	id: 'abcdefgh23',
	update() {},
	close: async () => {},
	release: () => ({ id: 'abcdefgh23', secret: '' }),
};

/** A lobby with nobody else on it: enough to stand on the online screens. `null`: no room list server. */
async function lobbyAlone(listed: Awaited<ReturnType<Rendezvous['list']>> | null = []): Promise<P2pLobby> {
	const rendezvous: Rendezvous = {
		list: async () => listed ?? [],
		host: async () => hosting,
		adopt: () => hosting,
		join: async () => {
			throw new Error('nobody to join');
		},
	};
	const lobby = new P2pLobby({
		name: 'ann',
		rendezvous: listed ? rendezvous : undefined,
		factory: () => {
			throw new Error('no peer connection in this test');
		},
	});
	await lobby.init();
	useLobby(lobby);
	return lobby;
}

/** A room of three machines, seen from 'A'. */
function roomOfThree(hostId: string): void {
	const members = ['A', 'B', 'C'].map((id) => ({ id, name: id, isHost: id === hostId, data: { at: 'room', playerId: PLAYER_ID } }));
	const idle = async (): Promise<void> => {};
	useLobby({
		self: { id: 'A', name: 'A' },
		room: { id: 'r', name: 'den', hostId, maxMembers: 8, joinable: true, data: encodeSetup(SETUP), members },
		caps: { kick: true, transferHost: true, listRooms: true, maxUnreliableBytes: 1200 },
		on: () => () => {},
		onListed: () => () => {},
		listed: true,
		pathTo: async () => null,
		send() {},
		links: () => [],
		setRoomData: idle,
		setSelfData: idle,
		dispose() {},
	} as unknown as P2pLobby);
}

async function show(kind: 'main' | 'panel', tag: string, props: Record<string, unknown> = {}): Promise<HTMLElement> {
	const el = document.createElement(tag);
	Object.assign(el, props);
	if (kind === 'main') await UIMaster.instance.showMain(el as never);
	else await UIMaster.instance.showPanel(el as never);
	await settle();
	return el;
}

/** The menu a pad's Start opens on the join screen. */
async function menuOf(join: HTMLElement): Promise<HTMLElement> {
	(join as unknown as { menu(): void }).menu();
	const choice = document.querySelector<HTMLElement>('app-choice')!;
	while ((choice as unknown as { inAnimation(): boolean }).inAnimation()) await settle();
	return document.querySelector<HTMLElement>('app-choice')!;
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
		await expectNoIslands(await show('main', 'app-online'), 8);
		await expectNoIslands(await show('panel', 'app-online-profile'), 4);
		await expectNoIslands(await show('panel', 'app-spoken-languages'), 25);
		await UIMaster.instance.closeAllPanel();
		await lobby.createRoom({
			name: 'den',
			maxMembers: MAX_TANKS,
			data: encodeSetup(SETUP),
		});
		const join = await show('main', 'app-join', { kind: 'online' });
		// Start, the rules, players, management, the invite, leave — and cancel.
		await expectNoIslands(await menuOf(join), 7);
		await UIMaster.instance.closeAllPanel();
		// Two tabs; map, mode, time, lives, CPU level; start, invite, close.
		const rules = await show('panel', 'app-match-rules', { store: roomRules });
		await expectNoIslands(rules, 10);
		// A score match has two settings of its own where the other mode has its lives.
		await lobby.setRoomData(encodeSetup({ ...SETUP, mode: 'score' }));
		(rules as unknown as { requestUpdate(): void }).requestUpdate();
		await settle();
		await expectNoIslands(rules, 11);
		// How the match travels: rollback, UDP, delay, the wait for a lost player.
		(rules as unknown as { tab: number }).tab = 1;
		(rules as unknown as { requestUpdate(): void }).requestUpdate();
		await settle();
		await expectNoIslands(rules, 11);
	});
	it('online: the room as a guest, its panel as host and guest, and the way out', async () => {
		initGameRoomPanel();
		const panel = async (open: () => void, tag: string): Promise<HTMLElement> => {
			await UIMaster.instance.closeAllPanel();
			roomPanelFrame({});
			open();
			await settle();
			return document.querySelector<HTMLElement>(tag)!;
		};
		roomOfThree('B');
		// A guest's menu: players, leave — and cancel.
		await expectNoIslands(await menuOf(await show('main', 'app-join', { kind: 'online' })), 3);
		// Mute, notify and hold to talk for both other members, plus microphone, back and leave.
		await expectNoIslands(await panel(openRoomPanel, 'rp-panel'), 14);
		await expectNoIslands(await panel(askToLeaveRoom, 'rp-leave'), 2);

		roomOfThree('A');
		// Besides: mute for all, crown and removal per machine, the voice switch, two sliders, two automatics.
		await expectNoIslands(await panel(openRoomPanel, 'rp-panel'), 25);
		await expectNoIslands(await panel(askToLeaveRoom, 'rp-leave'), 4);
	});

	it('online: opens a fixed private room and reaches the join-by-code controls', async () => {
		await lobbyAlone();
		const answer = vi.fn();
		const panel = await show('panel', 'app-create-room', { answer });
		await expectNoIslands(panel, 6);
		const visibility = panel.querySelector('app-select[name=visibility]')!;
		const roomId = panel.querySelector<HTMLElement & { value: string }>('app-select[name=room-id]')!;
		expect(roomId.value).toBe('Random');
		(visibility.querySelector('button') as HTMLElement).click();
		(roomId.querySelector('button') as HTMLElement).click();
		await settle();
		await expectNoIslands(panel, 5);
		(panel.querySelector('app-btn[name=open]') as HTMLElement).click();
		await vi.waitFor(() => {
			expect(answer).toHaveBeenCalledWith(expect.objectContaining({ visibility: 'private', fixedId: true }));
		});
		joinByCode();
		await settle();
		await expectNoIslands(document.querySelector('cp-join-code')!, 2);
	});

	it('online: the invite panel a screen opens by itself is the one being controlled', async () => {
		const lobby = await lobbyAlone(null);
		vi.spyOn(lobby, 'createInvite').mockReturnValue(new Promise(() => {}));
		await lobby.createRoom({ name: 'unlisted', maxMembers: MAX_TANKS, data: encodeSetup(SETUP) });
		await show('main', 'app-join', { kind: 'online' });
		expect((UIMaster.instance as unknown as { activeUI?: Element }).activeUI?.tagName.toLowerCase()).toBe(
			'cp-host-invite'
		);
	});

	it('online: hides empty groups, exposes saved private rooms only to their owner', async () => {
		const server = signalServer();
		const lobby = await lobbyAlone();
		const room = {
			id: 'abc',
			name: 'Peter',
			memberCount: 2,
			maxMembers: 8,
			locked: false,
			joinable: true,
			data: { players: '4', hostPlayerId: PLAYER_ID },
		};
		const notify = vi.spyOn(roomPanel, 'roomOpenNotice').mockImplementation(() => {});
		const host = { server, id: PLAYER_ID, name: 'Peter', lastRoom: room.id };
		setSavedHost(host, true);
		updateSavedRoom(server, room, { joined: 1, watch: true });
		try {
			const lookup = vi.spyOn(lobby, 'lookupRoom').mockResolvedValue(null);
			const screen = await show('main', 'app-online');
			expect(screen.querySelector('app-btn[name^=star-]')).toBeNull();
			expect(screen.textContent).not.toContain('Recently joined');
			expect(screen.textContent).not.toContain('Peter');
			lookup.mockResolvedValue(room);
			const next = await show('main', 'app-online');
			expect(notify).toHaveBeenCalledOnce();
			expect(savedRooms(server)[0]?.watch).toBe(false);
			expect(next.querySelector('app-btn[name^=star-]')).not.toBeNull();
			expect(next.textContent).toContain('Recently joined');
			expect(next.textContent).not.toContain('Public rooms');
			expect(next.textContent).toContain('2/8 devices');
			await expectNoIslands(next, 10);
			await expectNoIslands(await show('panel', 'app-saved-rooms', { entries: [{ host, rooms: [room] }] }), 3);
		} finally {
			notify.mockRestore();
			setSavedHost(host, false);
			updateSavedRoom(server, room, null);
		}
	});

	it('online: every room in a list longer than its box, beside the actions', async () => {
		await lobbyAlone(
			Array.from({ length: 30 }, (_, i) => ({
				id: `r${i}`,
				name: `room ${i}`,
				hostName: 'bob',
				players: 1,
				maxPlayers: 4,
				joinable: true,
				locked: false,
				data: {},
			}))
		);
		await expectNoIslands(await show('main', 'app-online'), 38);
	});

	it('stage select: the campaign, locked stages included, and the drawn levels', async () => {
		await expectNoIslands(await show('main', 'app-campaign'), 14);
		newLevel();
		await expectNoIslands(await show('main', 'app-campaign', { tab: 1 }), 5);
	});

	it('the shop between stages: repair, three items, four upgrades, start and back; a tab per player together', async () => {
		await expectNoIslands(await show('main', 'app-shop', { visit: { stage: 1, seats: [SOLO_CONTROLLER] } }), 10);
		await expectNoIslands(await show('main', 'app-shop', { visit: { stage: 2, seats: [0, 100] } }), 12);
	});

	it('level editor: the list of levels and the editor menu', async () => {
		const level = newLevel();
		await expectNoIslands(await show('main', 'app-levels'), 5);
		const editor = await show('main', 'app-editor', { levelId: level.id });
		await expectNoIslands(await show('panel', 'app-editor-menu', { editor }), 13);
	});

	it('switches a disconnected local pad to a spare keyboard from Pause', async () => {
		const game = {
			maySwitchControllers: true,
			config: {
				players: [
					{ controllerIndex: 100, cpu: 0, name: 'Peter' },
					{ controllerIndex: -1, cpu: 0 },
				],
			},
			reassign: vi.fn(),
		};
		await expectNoIslands(await show('panel', 'app-pause', { game }), 6);
		const panel = await show('panel', 'app-controller-seats', { game });
		await expectNoIslands(panel, 2);
		const row = panel.querySelector<HTMLElement & { value: string }>('app-select[name=seat-0]')!;
		expect(row.value).toBe('—');
		row.value = 'K2';
		expect(game.reassign).toHaveBeenCalledWith(0, 1);
	});

	it('the pause menu, with and without a drawn level’s armory, and with the developer panel', async () => {
		const paused = (armory: boolean, devOpen = false) => {
			const config = levelConfig({ ...blankLevel('p', 'p'), options: { armory } });
			const gearSeat = armory || devOpen ? 0 : -1;
			return { config, game: new TanksGame(config), pauseInfo: null, gearSeat, devOpen };
		};
		await expectNoIslands(await show('panel', 'app-pause', { game: paused(false) }), 5);
		await expectNoIslands(await show('panel', 'app-pause', { game: paused(true) }), 9);
		await expectNoIslands(await show('panel', 'app-pause', { game: paused(false, true) }), 11);
	});

	it('couch versus: the join screen’s menu and the rules over it', async () => {
		// Start, the rules, back — and cancel.
		await expectNoIslands(await menuOf(await show('main', 'app-join', { kind: 'couch' })), 4);
		await UIMaster.instance.closeAllPanel();
		// Map, mode, time, points to win, HP; CPU level; start, close. A score match by default.
		await expectNoIslands(await show('panel', 'app-match-rules', { store: couchRules }), 8);
		await UIMaster.instance.closeAllPanel();
		newLevel();
		settings.set({ versus: { mode: 'last' } });
		await expectNoIslands(await show('panel', 'app-match-rules', { store: couchRules }), 7);
		settings.set({ versus: { mode: 'score' } });
	});

	it('settings', async () => {
		await expectNoIslands(await show('panel', 'app-settings'), 7);
	});

	it('player names: one row per keyboard seat in use and per pad, reset and back', async () => {
		const panel = await show('panel', 'app-player-names');
		const rows = [...panel.querySelectorAll('app-btn[name^=seat-]')].map((b) => b.textContent?.replace(/\s+/g, ''));
		expect(rows).toEqual(['▶K1Keyboard1', '▶K2Keyboard2']); // two keyboard seats by default, no pad
		await expectNoIslands(panel, 4);
	});

	it('controls', async () => {
		await expectNoIslands(await show('panel', 'app-controls'), 7);
	});

	it('controls on a phone: the keyboard folded away until asked for', async () => {
		const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
		try {
			const panel = await show('panel', 'app-controls');
			expect(panel.querySelector('app-btn[name=keyboard]')).toBeNull();
			await expectNoIslands(panel, 7);
			(panel.querySelector('app-btn[name=more-controllers]') as HTMLElement).click();
			await settle();
			expect(panel.querySelector('app-btn[name=keyboard]')).not.toBeNull();
			await expectNoIslands(panel, 8);
		} finally {
			ua.mockRestore();
		}
	});

	it('touch layout: the control, its size and place, reset and done', async () => {
		await expectNoIslands(await show('panel', 'app-touch-layout'), 6);
	});

	it('keyboard mapping: the seat count, every key of every seat, and a reset per seat', async () => {
		const seats = settings.get().controls.keyboardPlayers;
		const rows = PLAY_BUTTONS.length + 4 + BACK_BUTTONS.length + AIM_BUTTONS.length;
		await expectNoIslands(await show('panel', 'app-keyboard-config'), 1 + seats * (rows + 1));
	});

	it('how to play', async () => {
		await expectNoIslands(await show('panel', 'app-howto', { controllerIndex: 0 }), 6);
	});

	it('pause menu, alone and in a networked match', async () => {
		await expectNoIslands(await show('panel', 'app-pause', { game: {} }), 5);
		await UIMaster.instance.closeAllPanel();
		const online = { session: {}, pauseInfo: { by: 'bob', mayResume: false } };
		await expectNoIslands(await show('panel', 'app-pause', { game: online }), 5);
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
			2
		);
	});
});
