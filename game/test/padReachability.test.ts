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
import { EditorTurretPanel } from '../src/screens/EditorTurretPanel';
import { EditorEnemyPanel } from '../src/screens/EditorEnemyPanel';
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
import { settleCampaign } from '../src/screens/CampaignEnding';
import { nav } from '../src/app';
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
	const members = ['A', 'B', 'C'].map((id) => ({
		id,
		name: id,
		isHost: id === hostId,
		data: { at: 'room', playerId: PLAYER_ID },
	}));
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
		const root = await show('main', 'app-mainmenu');
		await expectNoIslands(root, 8);
		expect(root.querySelector('[name=discord] a')?.getAttribute('href')).toBe(
			'https://discord.com/channels/1587293072536895679/1587293184055050341'
		);
	});

	it('online: the room list with no rooms, and the room as its host', async () => {
		const lobby = await lobbyAlone();
		await expectNoIslands(await show('main', 'app-online'), 8);
		await expectNoIslands(await show('panel', 'app-online-profile'), 4);
		await expectNoIslands(await show('panel', 'app-spoken-languages'), 26);
		await UIMaster.instance.closeAllPanel();
		await lobby.createRoom({
			name: 'den',
			maxMembers: MAX_TANKS,
			data: encodeSetup(SETUP),
		});
		const join = await show('main', 'app-join', { kind: 'online' });
		// Start, rules, add CPU, two CPUs, management, players, invite, close room, and cancel.
		await expectNoIslands(await menuOf(join), 10);
		await UIMaster.instance.closeAllPanel();
		// Two tabs; map, mode, time, lives, CPU level; start, invite, close.
		const rules = await show('panel', 'app-match-rules', { store: roomRules });
		await expectNoIslands(rules, 11);
		// A score match has two settings of its own where the other mode has its lives.
		await lobby.setRoomData(encodeSetup({ ...SETUP, mode: 'score' }));
		(rules as unknown as { requestUpdate(): void }).requestUpdate();
		await settle();
		await expectNoIslands(rules, 12);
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
		await expectNoIslands(await show('main', 'app-campaign'), 19);
		newLevel();
		await expectNoIslands(await show('main', 'app-campaign', { tab: 1 }), 5);
	});

	it('opens stage options by pad and right-click, with the giant tank after the final clear', async () => {
		const campaign = settings.get().campaign;
		const shop = vi.spyOn(nav, 'toShop').mockImplementation(() => {});
		try {
			settings.set({ campaign: { cleared: 0, coop: false } });
			const screen = await show('main', 'app-campaign');
			const stage = screen.querySelector('[name=stage-0]')!;
			for (let n = 0; n < 3 && !stage.classList.contains('active'); n++) UIMaster.instance.sendUITap('down');
			expect(stage.classList.contains('active')).toBe(true);
			UIMaster.instance.sendUITap('info');
			await vi.waitFor(() =>
				expect(
					(document.querySelector('app-choice') as unknown as { inAnimation(): boolean }).inAnimation()
				).toBe(false)
			);
			await expectNoIslands(document.querySelector('app-choice')!, 3);
			UIMaster.instance.sendUITap('cancel');
			await vi.waitFor(() => expect(document.querySelector('app-choice')).toBeNull());
			settings.set({ campaign: { cleared: 15 } });
			stage.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
			await vi.waitFor(() =>
				expect(
					(document.querySelector('app-choice') as unknown as { inAnimation(): boolean }).inAnimation()
				).toBe(false)
			);
			await expectNoIslands(document.querySelector('app-choice')!, 4);
			document.querySelector('app-choice [name=shop]')!.dispatchEvent(new Event('callback'));
			await vi.waitFor(() => expect(shop).toHaveBeenCalledWith({ stage: 0, seats: [SOLO_CONTROLLER] }));
		} finally {
			shop.mockRestore();
			settings.set({ campaign });
		}
	});

	it('locks difficulty only in campaign pause settings', async () => {
		const origin = vi.spyOn(nav, 'matchOrigin').mockReturnValue({ kind: 'campaign' });
		try {
			const pause = await show('panel', 'app-pause', { game: {} });
			await expectNoIslands(pause, 7);
			expect(pause.querySelector('[name=stage-select]')?.textContent?.trim()).toBe('Stage select');
			const panel = await show('panel', 'app-settings', { inMatch: true });
			await expectNoIslands(panel, 8);
			const previous = settings.get().campaign;
			const guidance = panel.querySelector('[name=guidance]')!;
			const waves = panel.querySelector('[name=reinforcements]')!;
			expect(guidance.querySelectorAll('button:disabled')).toHaveLength(2);
			expect(waves.querySelector('button:disabled')).toBeTruthy();
			Object.assign(guidance, { value: '5' });
			guidance.dispatchEvent(new Event('callback'));
			waves.dispatchEvent(new CustomEvent('callback', { detail: !previous.reinforcements }));
			expect(settings.get().campaign).toEqual(previous);
			const row = panel.querySelector('[name=difficulty]')!;
			expect(row.hasAttribute('lock')).toBe(true);
			expect(row.querySelectorAll('button:disabled')).toHaveLength(2);
			const difficulty = settings.get().difficulty;
			Object.assign(row, { value: difficulty === 'hard' ? 'Easy' : 'Hard' });
			row.dispatchEvent(new Event('callback'));
			expect(settings.get().difficulty).toBe(difficulty);
			expect(panel.querySelector<HTMLButtonElement>('[name=se] button')!.disabled).toBe(false);
		} finally {
			origin.mockRestore();
		}
	});

	it('the shop offers repair, items and upgrades, with both co-op seats visible and reachable', async () => {
		const solo = await show('main', 'app-shop', { visit: { stage: 1, seats: [SOLO_CONTROLLER] } });
		expect(solo.querySelector('th')).toBeNull();
		expect(solo.querySelector('[name=up-cannon]')).toBeNull();
		await expectNoIslands(solo, 10);
		const root = await show('main', 'app-shop', { visit: { stage: 2, seats: [0, 1], kills: [2, 4] } });
		expect([...root.querySelectorAll('th')].map((label) => label.textContent)).toEqual(['P1 · K1', 'P2 · K2']);
		expect([...root.querySelectorAll('[aria-label=Kills]')].map((cell) => cell.textContent?.trim().slice(-1))).toEqual(['2', '4']);
		expect(root.querySelectorAll('td app-list')).toHaveLength(2);
		expect(root.querySelector('[role=tablist]')).toBeNull();
		await expectNoIslands(root, 18);
	});

	it('level editor: the list of levels and the editor menu', async () => {
		const level = newLevel();
		await expectNoIslands(await show('main', 'app-levels'), 5);
		const editor = await show('main', 'app-editor', { levelId: level.id });
		await expectNoIslands(await show('panel', 'app-editor-menu', { editor }), 16);
		await UIMaster.instance.closeAllPanel();
		const save = vi.fn();
		await EditorEnemyPanel.edit(undefined, level, 18, save);
		await settle();
		const panel = document.querySelector<EditorEnemyPanel>('app-editor-enemy')!;
		await expectNoIslands(panel, 9);
		panel.querySelector('[name=target]')!.dispatchEvent(new CustomEvent('callback', { detail: false }));
		await settle();
		await expectNoIslands(panel, 10);
		panel.querySelector('[name=respawn]')!.dispatchEvent(new CustomEvent('callback', { detail: true }));
		panel.querySelector('[name=save]')!.dispatchEvent(new CustomEvent('callback'));
		expect(save).toHaveBeenCalledWith(expect.objectContaining({ target: false, respawn: true }));
	});

	it('fixed turret settings are reachable on a pad', async () => {
		const save = vi.fn();
		await EditorTurretPanel.edit(undefined, 0, save);
		await settle();
		const panel = document.querySelector<EditorTurretPanel>('app-editor-turret')!;
		await expectNoIslands(panel, 5);
		panel.querySelector('[name=interval]')!.dispatchEvent(new CustomEvent('callback', { detail: { value: '6' } }));
		panel.querySelector('[name=save]')!.dispatchEvent(new CustomEvent('callback'));
		expect(save).toHaveBeenCalledWith({ dir: 0, intervalSec: 6 }, 0);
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
		await expectNoIslands(await menuOf(await show('main', 'app-join', { kind: 'couch' })), 7);
		await UIMaster.instance.closeAllPanel();
		// Map, mode, time, points to win, HP; CPU level; start, close. A score match by default.
		await expectNoIslands(await show('panel', 'app-match-rules', { store: couchRules }), 9);
		await UIMaster.instance.closeAllPanel();
		newLevel();
		settings.set({ versus: { mode: 'last' } });
		await expectNoIslands(await show('panel', 'app-match-rules', { store: couchRules }), 8);
		settings.set({ versus: { mode: 'score' } });
	});

	it('settings', async () => {
		await expectNoIslands(await show('panel', 'app-settings'), 8);
	});

	it('controls', async () => {
		await expectNoIslands(await show('panel', 'app-controls'), 6);
	});

	it('controls on a phone: the keyboard folded away until asked for', async () => {
		const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone)');
		try {
			const panel = await show('panel', 'app-controls');
			expect(panel.querySelector('app-btn[name=keyboard]')).toBeNull();
			await expectNoIslands(panel, 6);
			(panel.querySelector('app-btn[name=more-controllers]') as HTMLElement).click();
			await settle();
			expect(panel.querySelector('app-btn[name=keyboard]')).not.toBeNull();
			await expectNoIslands(panel, 7);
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
		await expectNoIslands(await show('panel', 'app-keyboard-config'), 1 + seats * (rows + 2));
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

	it('offers a pad skip through the credits and a mandatory gear choice', async () => {
		const credits = await show('panel', 'app-credits');
		await expectNoIslands(credits, 1);
		expect(credits.textContent?.match(/Hocti/g)).toHaveLength(6);
		UIMaster.instance.sendUITap('confirm');
		await vi.waitFor(() => expect(credits.isConnected).toBe(false));
		const choice = await show('panel', 'app-choice', {
			required: true, choices: [{ name: 'a', label: 'A' }, { name: 'b', label: 'B' }],
		});
		await expectNoIslands(choice, 2);
		UIMaster.instance.sendUITap('cancel');
		expect(choice.isConnected).toBe(true);
	});

	it('result, after a campaign win and after a versus match', async () => {
		const campaign = campaignConfig(0);
		const won = new TanksGame(campaign).fullState;
		won.winner = 0;
		await settleCampaign(campaign, won);
		await expectNoIslands(await show('panel', 'app-result', { config: campaign, state: won }), 4);
		expect(settings.get().campaign.cleared).toBe(1);
		expect(document.querySelectorAll('app-result app-scroll .justify-between')).toHaveLength(1);
		await UIMaster.instance.closeAllPanel();

		const versus = versusConfig('meadow', 0, [
			{ kind: 'pad', controllerIndex: 0 },
			{ kind: 'cpu', level: 1 },
		]);
		await expectNoIslands(
			await show('panel', 'app-result', { config: versus, state: new TanksGame(versus).fullState }),
			3
		);
		expect(document.querySelectorAll('app-result app-scroll .justify-between')).toHaveLength(2);
		await UIMaster.instance.closeAllPanel();
		await expectNoIslands(
			await show('panel', 'app-result', { config: versus, state: new TanksGame(versus).fullState, online: true }),
			1
		);
	});
});
