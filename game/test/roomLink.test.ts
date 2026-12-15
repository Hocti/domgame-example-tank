// Sharing a room on the server, and coming into one by what was shared.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { UIMaster } from 'domgameui';
import { NetError, P2pLobby, type CreateRoomOpts, type RendezvousHosting } from '@domgame-netkit/netlobby';
import { overridePlatform } from 'platform_env';
import { initGameI18n, changeLanguage } from '../src/i18n';
import { initInput } from '../src/input';
import { NET_DEFAULTS, disconnect, encodeSetup, useLobby } from '../src/net/online';
import { TextPrompt } from '../src/components/TextPrompt';
import { CreateRoomPanel } from '../src/screens/CreateRoomPanel';
import { enterRoom } from '../src/screens/roomLink';
import '../src/screens';

const settle = () => new Promise((r) => setTimeout(r, 120));
const ID = 'abcdefgh23';
const hosting: RendezvousHosting = {
	id: ID,
	update() {},
	close: async () => {},
	release: () => ({ id: ID, secret: '' }),
};

const SETUP = encodeSetup({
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
});

async function host(opts: Partial<CreateRoomOpts> = {}): Promise<HTMLElement> {
	const lobby = new P2pLobby({
		name: 'ann',
		rendezvous: {
			list: async () => [],
			host: async () => hosting,
			adopt: () => hosting,
			join: () => Promise.reject(new Error('nobody to join')),
		},
		factory: () => {
			throw new Error('no peer connection in this test');
		},
	});
	await lobby.init();
	useLobby(lobby);
	await lobby.createRoom({ name: 'den', maxMembers: 4, data: SETUP, ...opts });
	const el = document.createElement('app-room');
	await UIMaster.instance.showMain(el as never);
	await settle();
	return el;
}

const writeText = vi.fn(async (_text: string) => {});

beforeAll(() => {
	localStorage.clear();
	initGameI18n();
	changeLanguage('en');
	initInput();
	UIMaster._resetForTest();
	UIMaster.create(document.body.appendChild(document.createElement('div')));
});

beforeEach(() => {
	writeText.mockClear();
	vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
});

afterEach(async () => {
	overridePlatform({ target: undefined });
	vi.restoreAllMocks();
	disconnect();
	await UIMaster.instance.closeAllPanel();
	await UIMaster.instance.showMain(undefined);
});

describe('the invite button of a room on the server', () => {
	const press = async (room: HTMLElement): Promise<string> => {
		const button = room.querySelector('app-btn[name=invite]')!;
		const label = button.textContent!.replace('▶', '').trim();
		button.dispatchEvent(new Event('callback'));
		await settle();
		expect(button.textContent).toContain('Copied');
		expect(document.querySelector('cp-host-invite')).toBeNull();
		return label;
	};

	it('copies a link to the room on the web', async () => {
		const room = await host();
		expect(await press(room)).toBe('Copy invite link');
		expect(writeText).toHaveBeenCalledWith(expect.stringMatching(`#room=${ID}$`));
		expect(room.textContent).not.toContain('Private room');
	});

	it('copies the code alone in an Electron build', async () => {
		overridePlatform({ target: 'electron' });
		expect(await press(await host())).toBe('Copy invite code');
		expect(writeText).toHaveBeenCalledWith(ID);
	});

	it('is joined by the text itself when the room is private', async () => {
		const room = await host({ visibility: 'private' });
		expect(room.textContent).toMatch(new RegExp(`Private room\\s+http\\S+#room=${ID}`));
	});
});

describe('a room’s password', () => {
	const lobby = (joinRoom: P2pLobby['joinRoom']): P2pLobby => ({ joinRoom }) as unknown as P2pLobby;
	const wrong = new NetError('wrong_password', 'no');

	it('is asked for until it is right, without trying nothing first when the room says it has one', async () => {
		const ask = vi.spyOn(TextPrompt, 'ask').mockResolvedValueOnce('a').mockResolvedValueOnce('b');
		const join = vi.fn().mockRejectedValueOnce(wrong).mockResolvedValueOnce({});
		await enterRoom(lobby(join), ID, true);
		expect(join.mock.calls.map(([, opts]) => opts.password)).toEqual(['a', 'b']);
		expect(ask.mock.calls.map(([o]) => o.heading)).toEqual([
			'This room has a password',
			'That is not the password. Try again.',
		]);
	});

	it('is asked for when a link turns out to lead to a room that has one', async () => {
		const ask = vi.spyOn(TextPrompt, 'ask').mockResolvedValueOnce('a');
		const join = vi.fn().mockRejectedValueOnce(wrong).mockResolvedValueOnce({});
		await enterRoom(lobby(join), ID);
		expect(ask.mock.calls[0]![0].heading).toBe('This room has a password');
	});

	it('is not asked for again after too many tries, or once the player gives up', async () => {
		const ask = vi.spyOn(TextPrompt, 'ask').mockResolvedValueOnce('a').mockResolvedValueOnce(null);
		const locked = new NetError('too_many_tries', 'wait');
		await expect(enterRoom(lobby(vi.fn().mockRejectedValue(locked)), ID, true)).rejects.toBe(locked);
		await expect(enterRoom(lobby(vi.fn()), ID, true)).rejects.toMatchObject({ code: 'cancelled' });
		expect(ask).toHaveBeenCalledTimes(2);
	});
});

describe('opening a room', () => {
	const choose = async (password: string | null, makePrivate: boolean) => {
		const asked = CreateRoomPanel.ask();
		await settle();
		const panel = document.querySelector('app-create-room')!;
		if (password !== null) {
			vi.spyOn(TextPrompt, 'ask').mockResolvedValueOnce(password);
			panel.querySelector('app-btn[name=password]')!.dispatchEvent(new Event('callback'));
			await settle();
		}
		if (makePrivate)
			(panel.querySelector('app-select[name=visibility]') as unknown as { add(n: number): void }).add(1);
		await settle();
		return { asked, panel };
	};

	it('carries the password of a public room, and none for a private one', async () => {
		const open = await choose('sesame', false);
		open.panel.querySelector('app-btn[name=open]')!.dispatchEvent(new Event('callback'));
		expect(await open.asked).toMatchObject({ visibility: 'public', password: 'sesame' });
		const secret = await choose('sesame', true);
		secret.panel.querySelector('app-btn[name=open]')!.dispatchEvent(new Event('callback'));
		expect(await secret.asked).toMatchObject({ visibility: 'private', password: '' });
	});

	it('opens nothing when the player cancels', async () => {
		const { asked, panel } = await choose(null, false);
		panel.querySelector('app-btn[name=cancel]')!.dispatchEvent(new Event('callback'));
		expect(await asked).toBeNull();
	});
});
