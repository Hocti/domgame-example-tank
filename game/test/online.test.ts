// The room's settings and the start of a networked match, on the host's side — which needs no
// connection to anybody: the host's own page is the room.
import { afterEach, describe, expect, it } from 'vitest';
import { P2pLobby, type Rendezvous } from '@domgame-netkit/netlobby';
import { MAX_TANKS } from '../src/game/matchSetup';
import {
	announceStart,
	closeJoin,
	cpusThatFit,
	disconnect,
	encodeSetup,
	joinProblem,
	NET_DEFAULTS,
	openJoin,
	readPhase,
	readSetup,
	reopenRoom,
	roomSeats,
	seatsLeftHere,
	startProblem,
	syncOrder,
	takeStart,
	useLobby,
	type RoomSetup,
	type SeatData,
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
	...NET_DEFAULTS,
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

/** Seat this machine's players, as the join screen does, and let the room hear it. */
/** A seat as a test writes it: with no name, the room calls it P1, P2… */
type TestSeat = Omit<SeatData, 'n'> & { n?: string };

async function seat(lobby: P2pLobby, seats: TestSeat[]): Promise<void> {
	await lobby.setSelfData({ seats: JSON.stringify(seats) });
}

afterEach(() => disconnect());

describe('room settings', () => {
	it('survive the trip through room data, and anything else reads as none', () => {
		expect(readSetup({ data: encodeSetup(SETUP) })).toEqual(SETUP);
		expect(readSetup({ data: {} })).toBeNull();
		expect(readSetup({ data: { setup: '{"mapId":3}' } })).toBeNull();
		expect(readSetup({ data: { setup: 'not json' } })).toBeNull();
		const { udp: _, ...noUdp } = SETUP;
		expect(readSetup({ data: { setup: JSON.stringify(noUdp) } })).toBeNull();
	});

	it('fit CPU tanks into the corners the players leave, and want two tanks to start', () => {
		expect(cpusThatFit(SETUP, 1)).toBe(3);
		expect(cpusThatFit(SETUP, 3)).toBe(1);
		expect(cpusThatFit(SETUP, 4)).toBe(0);
		expect(startProblem(SETUP, 1)).toBe('');
		expect(startProblem({ ...SETUP, cpus: 0 }, 1)).not.toBe('');
		expect(startProblem({ ...SETUP, cpus: 0 }, 2)).toBe('');
		expect(startProblem(SETUP, MAX_TANKS + 1)).not.toBe('');
	});
});

describe('who plays on each machine', () => {
	it('seats every controller that pressed, in the order they pressed, and keeps that order', async () => {
		const lobby = await hostARoom(SETUP);
		await openJoin();
		expect(readPhase(lobby.room!)).toBe('join');
		expect(seatsLeftHere()).toBe(MAX_TANKS);

		await seat(lobby, [{ c: 101, r: false }]);
		syncOrder();
		await seat(lobby, [
			{ c: 101, r: false },
			{ c: 0, r: false },
		]);
		syncOrder();
		await Promise.resolve();
		expect(roomSeats().map((s) => [s.controllerIndex, s.index, s.local])).toEqual([
			[101, 0, true],
			[0, 1, true],
		]);
		expect(seatsLeftHere()).toBe(MAX_TANKS - 2);
		expect(joinProblem(SETUP)).not.toBe('');

		await seat(lobby, [
			{ c: 101, r: true },
			{ c: 0, r: true },
		]);
		expect(joinProblem(SETUP)).toBe('');

		await closeJoin();
		expect(readPhase(lobby.room!)).toBe('room');
	});

	it('makes P1 whoever pressed first on any machine, and keeps a corner for a machine nobody has joined on yet', () => {
		const room = {
			id: 'r',
			name: 'den',
			hostId: 'A',
			joinable: true,
			maxMembers: MAX_TANKS,
			locked: false,
			data: { ...encodeSetup(SETUP), phase: 'join', order: '[]' } as Record<string, string>,
			members: [
				{ id: 'A', name: 'ann', isHost: true, data: {} as Record<string, string> },
				{ id: 'B', name: 'bob', isHost: false, data: {} as Record<string, string> },
				{ id: 'C', name: 'cy', isHost: false, data: {} as Record<string, string> },
			],
		};
		const self = { id: 'A' };
		useLobby({
			room,
			self,
			dispose() {},
			setRoomData: async (patch: Record<string, string | null>) => {
				for (const [k, v] of Object.entries(patch)) {
					if (v === null) delete room.data[k];
					else room.data[k] = v;
				}
			},
		} as unknown as P2pLobby);
		const seats = (m: number, list: TestSeat[]) => (room.members[m]!.data = { seats: JSON.stringify(list) });

		// Two corners are kept for bob and cy until they seat someone.
		expect(seatsLeftHere()).toBe(MAX_TANKS - 2);
		seats(1, [{ c: 100, r: false }]);
		syncOrder();
		seats(0, [{ c: 0, r: false, n: 'Peter' }]);
		syncOrder();
		seats(1, [
			{ c: 100, r: false },
			{ c: 1, r: false },
		]);
		syncOrder();
		expect(roomSeats().map((s) => s.id)).toEqual(['B#100', 'A#0', 'B#1']);
		expect(roomSeats().map((s) => s.local)).toEqual([false, true, false]);
		// Every machine shows each player as "<machine>-<player>": a name of their own, or P1, P2…
		expect(roomSeats().map((s) => s.name)).toEqual(['bob-P1', 'ann-Peter', 'bob-P2']);
		// One corner left, and it is cy's.
		expect(seatsLeftHere()).toBe(0);
		expect(joinProblem(SETUP)).not.toBe('');

		// bob's first player stands up: whoever joined after moves up.
		seats(1, [{ c: 1, r: false }]);
		syncOrder();
		expect(roomSeats().map((s) => s.id)).toEqual(['A#0', 'B#1']);
	});

	it('reads a malformed seat list as no seats, and one controller as one seat', async () => {
		const lobby = await hostARoom(SETUP);
		await lobby.setSelfData({ seats: 'not json' });
		expect(roomSeats()).toEqual([]);
		await lobby.setSelfData({ seats: '[{"c":0,"r":true},{"c":0},{"c":"x"}]' });
		expect(roomSeats().map((s) => s.controllerIndex)).toEqual([0]);
	});
});

describe('starting a match from a room', () => {
	it('gives each of the host’s players a corner, fills the rest with CPUs, and starts once', async () => {
		const lobby = await hostARoom(SETUP);
		expect(takeStart()).toBeNull();

		await openJoin();
		await seat(lobby, [
			{ c: 0, r: true },
			{ c: 100, r: true },
		]);
		syncOrder();
		await announceStart();
		expect(lobby.room!.joinable).toBe(false);
		expect(readPhase(lobby.room!)).toBe('room');
		const match = takeStart();
		expect(match).not.toBeNull();
		expect(match!.config.players).toEqual([
			{ controllerIndex: 0, name: 'ann-P1', cpu: 0, team: 0, color: 0 },
			{ controllerIndex: 100, name: 'ann-P2', cpu: 0, team: 1, color: 1 },
			{ controllerIndex: -1, cpu: 2, team: 2, color: 2 },
			{ controllerIndex: -1, cpu: 2, team: 3, color: 3 },
		]);
		expect(match!.config).toMatchObject({ mapId: 'river', timeLimitSec: 180, lives: 2 });
		expect(typeof match!.config.seed).toBe('string');
		expect(match!.session.isHostMachine).toBe(true);
		expect(match!.session.seatCount).toBe(4);
		expect(match!.session.seatsForPeer(lobby.self!.id)).toEqual([0, 1]);
		// Rollback on and the delay automatic, as a new room has them.
		expect(match!.session.autoDelay).toBe(true);
		expect(match!.session.autoRollback).toBe(true);
		expect(match!.session.rollbackFrames).toBeGreaterThan(0);
		match!.session.dispose();

		expect(takeStart()).toBeNull();
	});

	it('does not start again when the room reopens, and does for the next announcement', async () => {
		const lobby = await hostARoom(SETUP);
		await seat(lobby, [{ c: 0, r: true }]);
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
