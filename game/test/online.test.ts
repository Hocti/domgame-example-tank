// The room's settings and the start of a networked match, on the host's side — which needs no
// connection to anybody: the host's own page is the room.
import { afterEach, describe, expect, it } from 'vitest';
import { P2pLobby, type Rendezvous } from 'netlobby';
import { MAX_TANKS } from '../src/game/matchSetup';
import { SOLO_CONTROLLER } from '../src/game/types';
import {
	announceStart,
	cpusThatFit,
	disconnect,
	encodeSetup,
	readSetup,
	reopenRoom,
	startProblem,
	takeStart,
	useLobby,
	type RoomSetup,
} from '../src/net/online';

const SETUP: RoomSetup = {
	mapId: 'river',
	levelName: '',
	timeLimitSec: 180,
	lives: 2,
	cpus: 3,
	cpuLevel: 2,
	mode: 'last',
	scoreTarget: 10,
	scoreHp: 50,
};

/** A rendezvous nobody else is on. */
const alone: Rendezvous = {
	list: async () => [],
	host: async () => ({ id: 'room-under-test', update() {}, close: async () => {} }),
	join: async () => {
		throw new Error('nobody to join');
	},
};

async function hostARoom(setup: RoomSetup): Promise<P2pLobby> {
	const lobby = new P2pLobby({
		name: 'ann',
		rendezvous: alone,
		// Never called: a host alone in its room opens no peer connection.
		factory: () => {
			throw new Error('no peer connection in this test');
		},
	});
	await lobby.init();
	useLobby(lobby);
	await lobby.createRoom({ name: 'den', maxMembers: MAX_TANKS, data: encodeSetup(setup) });
	return lobby;
}

afterEach(() => disconnect());

describe('room settings', () => {
	it('survive the trip through room data, and anything else reads as none', () => {
		expect(readSetup({ data: encodeSetup(SETUP) })).toEqual(SETUP);
		expect(readSetup({ data: {} })).toBeNull();
		expect(readSetup({ data: { setup: '{"mapId":3}' } })).toBeNull();
		expect(readSetup({ data: { setup: 'not json' } })).toBeNull();
	});

	it('fit CPU tanks into the corners the players leave, and want two tanks to start', () => {
		expect(cpusThatFit(SETUP, 1)).toBe(3);
		expect(cpusThatFit(SETUP, 3)).toBe(1);
		expect(cpusThatFit(SETUP, 4)).toBe(0);
		expect(startProblem(SETUP, 1)).toBe('');
		expect(startProblem({ ...SETUP, cpus: 0 }, 1)).not.toBe('');
		expect(startProblem({ ...SETUP, cpus: 0 }, 2)).toBe('');
	});
});

describe('starting a match from a room', () => {
	it('gives the host its corner, fills the rest with CPUs, and starts once', async () => {
		const lobby = await hostARoom(SETUP);
		expect(takeStart()).toBeNull();

		await announceStart();
		expect(lobby.room!.joinable).toBe(false);
		const match = takeStart();
		expect(match).not.toBeNull();
		expect(match!.config.players).toEqual([
			{ controllerIndex: SOLO_CONTROLLER, cpu: 0, team: 0, color: 0 },
			{ controllerIndex: -1, cpu: 2, team: 1, color: 1 },
			{ controllerIndex: -1, cpu: 2, team: 2, color: 2 },
			{ controllerIndex: -1, cpu: 2, team: 3, color: 3 },
		]);
		expect(match!.config).toMatchObject({ mapId: 'river', timeLimitSec: 180, lives: 2 });
		expect(typeof match!.config.seed).toBe('string');
		expect(match!.session.isHostMachine).toBe(true);
		expect(match!.session.seatCount).toBe(4);
		match!.session.dispose();

		expect(takeStart()).toBeNull();
	});

	it('does not start again when the room reopens, and does for the next announcement', async () => {
		await hostARoom(SETUP);
		await announceStart();
		takeStart()!.session.dispose();

		await reopenRoom();
		expect(takeStart()).toBeNull();

		await announceStart();
		const again = takeStart();
		expect(again).not.toBeNull();
		again!.session.dispose();
	});
});
