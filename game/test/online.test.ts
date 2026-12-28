// The room's settings and the start of a networked match, on the host's side — which needs no
// connection to anybody: the host's own page is the room.
import { afterEach, describe, expect, it } from 'vitest';
import { P2pLobby, type Rendezvous, type RendezvousHosting } from '@domgame-netkit/netlobby';
import { MAX_TANKS } from '../src/game/matchSetup';
import {
	announceStart,
	replayMatch,
	publicSummary,
	setCountdown,
	countdownRunning,
	cpusThatFit,
	disconnect,
	encodeSetup,
	endMatch,
	joinProblem,
	NET_DEFAULTS,
	readSetup,
	roomMatch,
	roomSeats,
	seatsLeft,
	seatsTooLate,
	setWhereabouts,
	startProblem,
	syncOrder,
	takeStart,
	useLobby,
	watchers,
	WAITS,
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

const hosting: RendezvousHosting = {
	id: 'abcdefgh23',
	update() {},
	close: async () => {},
	release: () => ({ id: 'abcdefgh23', secret: '' }),
};

/** A rendezvous nobody else is on. */
const alone: Rendezvous = {
	list: async () => [],
	host: async () => hosting,
	adopt: () => hosting,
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

/** A seat as a test writes it: with no name, the room calls it P1, P2… */
type TestSeat = Omit<SeatData, 'n'> & { n?: string };

/** Seat this machine's players, as the join screen does, and let the room hear it. */
async function seat(lobby: P2pLobby, seats: TestSeat[]): Promise<void> {
	await lobby.setSelfData({ at: 'join', seats: JSON.stringify(seats) });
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
		expect(readSetup({ data: encodeSetup({ ...SETUP, rollback: -2 }) })).toBeNull();
		expect(readSetup({ data: encodeSetup({ ...SETUP, wait: 9999 }) })).toBeNull();
	});

	it('wait ten seconds for a lost player unless the host chooses otherwise', () => {
		expect(NET_DEFAULTS.wait).toBe(10);
		expect(WAITS).toContain(NET_DEFAULTS.wait);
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
		expect(seatsLeft()).toBe(MAX_TANKS);
		expect(joinProblem(SETUP)).not.toBe('');

		await seat(lobby, [{ c: 101 }]);
		syncOrder();
		await seat(lobby, [{ c: 101 }, { c: 0 }]);
		syncOrder();
		await Promise.resolve();
		expect(roomSeats().map((s) => [s.controllerIndex, s.index, s.local])).toEqual([
			[101, 0, true],
			[0, 1, true],
		]);
		expect(seatsLeft()).toBe(MAX_TANKS - 2);
		// Sitting down is all a player says: there is no "ready".
		expect(joinProblem(SETUP)).toBe('');
	});

	/** Three machines on the join screen, this one the host 'A'. */
	function threeMachines() {
		const on = (id: string, name: string) => ({
			id,
			name,
			isHost: id === 'A',
			data: { at: 'join' } as Record<string, string>,
		});
		const room = {
			id: 'r',
			name: 'den',
			hostId: 'A',
			joinable: true,
			maxMembers: 8,
			locked: false,
			data: { ...encodeSetup(SETUP), order: '[]' } as Record<string, string>,
			members: [on('A', 'ann'), on('B', 'bob'), on('C', 'cy')],
		};
		const patched = (data: Record<string, string>) => async (patch: Record<string, string | null>) => {
			for (const [k, v] of Object.entries(patch)) {
				if (v === null) delete data[k];
				else data[k] = v;
			}
		};
		let peerState: (e: { id: string; state: 'unstable' | 'connected' }) => void = () => {};
		useLobby({
			room,
			self: { id: 'A' },
			caps: { unreliable: true, maxUnreliableBytes: 1200, topology: 'relay' },
			send() {},
			on: (event: string, cb: (e: never) => void) => {
				if (event === 'peerState') peerState = cb as typeof peerState;
				return () => {};
			},
			dispose() {},
			setRoomData: patched(room.data),
			setSelfData: patched(room.members[0]!.data),
		} as unknown as P2pLobby);
		const seats = (m: number, list: TestSeat[]) => {
			room.members[m]!.data = { at: 'join', seats: JSON.stringify(list) };
			syncOrder();
		};
		return { room, seats, peerState };
	}

	it('makes P1 whoever pressed first on any machine', () => {
		const { seats } = threeMachines();
		expect(seatsLeft()).toBe(MAX_TANKS);
		seats(1, [{ c: 100 }]);
		seats(0, [{ c: 0, n: 'Peter' }]);
		seats(1, [{ c: 100 }, { c: 1 }]);
		expect(roomSeats().map((s) => s.id)).toEqual(['B#100', 'A#0', 'B#1']);
		expect(roomSeats().map((s) => s.local)).toEqual([false, true, false]);
		// Every machine shows each player as "<machine>-<player>": a name of their own, or P1, P2…
		expect(roomSeats().map((s) => s.name)).toEqual(['bob-P1', 'ann-Peter', 'bob-P2']);
		expect(seatsLeft()).toBe(1);

		// bob's first player stands up: whoever joined after moves up.
		seats(1, [{ c: 1 }]);
		expect(roomSeats().map((s) => s.id)).toEqual(['A#0', 'B#1']);
	});

	it('may start once somebody has joined, whoever only watches', () => {
		const { seats } = threeMachines();
		expect(joinProblem(SETUP)).not.toBe('');
		seats(1, [{ c: 0 }]);
		expect(joinProblem(SETUP)).toBe('');
		expect(watchers()).toEqual(['ann', 'cy']);
		seats(2, [{ c: 0 }]);
		expect(joinProblem(SETUP)).toBe('');
		// Alone in the arena is not a match.
		seats(2, []);
		expect(joinProblem({ ...SETUP, cpus: 0 })).not.toBe('');
	});

	it('requires team confirmation and carries human and CPU teams into the match', async () => {
		const { room, seats } = threeMachines();
		const setup: RoomSetup = { ...SETUP, teams: 2, cpus: 1, cpuSeats: [{ level: 2, team: 0 }] };
		Object.assign(room.data, encodeSetup(setup));
		seats(0, [{ c: 0, ready: true }]);
		seats(1, [{ c: 1, ready: true, team: 0 }]);
		expect(joinProblem(setup)).toBe('Waiting for players to confirm.');
		seats(0, [{ c: 0, ready: true, team: 0 }]);
		expect(joinProblem(setup)).toBe('Both teams need a tank.');
		seats(1, [{ c: 1, ready: true, team: 1 }]);
		expect(joinProblem(setup)).toBe('');
		await announceStart();
		const match = takeStart()!;
		expect(match.config.players.map((p) => p.team)).toEqual([0, 1, 0]);
		match.session.dispose();
	});

	it('does not start while somebody who joined is out of contact', () => {
		const { seats, peerState } = threeMachines();
		seats(1, [{ c: 0 }]);
		peerState({ id: 'C', state: 'unstable' });
		expect(joinProblem(SETUP)).toBe('');
		peerState({ id: 'B', state: 'unstable' });
		expect(joinProblem(SETUP)).not.toBe('');
		peerState({ id: 'B', state: 'connected' });
		expect(joinProblem(SETUP)).toBe('');
	});

	it('cancels a countdown and keeps non-playing guests out of a closed spectator session', async () => {
		const { room, seats } = threeMachines();
		room.data.noWatch = '1';
		seats(1, [{ c: 1 }]);
		setCountdown(true);
		expect(countdownRunning()).toBe(true);
		setCountdown(false);
		expect(countdownRunning()).toBe(false);
		await announceStart();
		expect(roomMatch(room)?.machines).toEqual(['A', 'B']);
	});

	it('keeps member details off the list, and replays only with all the original players', async () => {
		const { room, seats } = threeMachines();
		seats(0, [{ c: 0 }]);
		seats(1, [{ c: 1 }]);
		await announceStart();
		const first = roomMatch(room)!;
		expect(publicSummary({ ...room.data, players: '2', announcement: 'for members only' })).toEqual({
			...encodeSetup(SETUP),
			players: '2',
			playing: '1',
		});
		expect(await replayMatch()).toBe(false);
		for (const m of room.members) m.data = { at: 'match' };
		expect(await replayMatch()).toBe(true);
		expect(roomMatch(room)?.id).not.toBe(first.id);
		expect(roomMatch(room)?.seats).toEqual(first.seats);
	});

	it('takes the machines on the join screen into the match, and leaves the others waiting', async () => {
		const { room, seats } = threeMachines();
		seats(1, [{ c: 0 }]);
		// Still on the last match's result.
		room.members[2]!.data = { at: 'match' };
		await announceStart();
		expect(roomMatch(room)).toMatchObject({ machines: ['A', 'B'], seats: [{ m: 'B', c: 0, name: 'bob-P1' }] });
		const match = takeStart()!;
		expect(match.config.players.map((p) => p.controllerIndex)).toEqual([-1, -1, -1, -1]);
		expect(match.session.seatsForPeer('A')).toEqual([]);
		expect(match.session.seatsForPeer('B')).toEqual([0]);
		expect(room.members[0]!.data).toEqual({ at: 'match', load: '0' });
		match.session.dispose();

		await endMatch();
		expect(roomMatch(room)).toBeNull();
	});

	it('gives up a seat that came after the last corner was taken', () => {
		const { seats } = threeMachines();
		seats(1, [{ c: 0 }, { c: 1 }, { c: 2 }]);
		seats(2, [{ c: 0 }]);
		expect(seatsTooLate()).toEqual([]);
		seats(0, [{ c: 100 }]);
		expect(seatsTooLate()).toEqual([100]);
	});

	it('reads a malformed seat list as no seats, and one controller as one seat', async () => {
		const lobby = await hostARoom(SETUP);
		await lobby.setSelfData({ seats: 'not json' });
		expect(roomSeats()).toEqual([]);
		await lobby.setSelfData({ seats: '[{"c":0},{"c":0},{"c":"x"}]' });
		expect(roomSeats().map((s) => s.controllerIndex)).toEqual([0]);
	});
});

describe('starting a match from a room', () => {
	it('gives each of the host’s players a corner, fills the rest with CPUs, and starts once', async () => {
		const lobby = await hostARoom(SETUP);
		expect(takeStart()).toBeNull();

		setWhereabouts('join');
		await seat(lobby, [{ c: 0 }, { c: 100 }]);
		syncOrder();
		await announceStart();
		expect(lobby.room!.joinable).toBe(true);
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

	it('blocks unconfirmed seats and carries human colors and CPU settings into the match', async () => {
		const lobby = await hostARoom({ ...SETUP, cpuSeats: [{ color: 0, level: 3 }] });
		await seat(lobby, [
			{ c: 0, n: 'John', ready: true, color: 2 },
			{ c: 1, ready: false },
		]);
		await announceStart();
		expect(takeStart()).toBeNull();
		await seat(lobby, [
			{ c: 0, n: 'John', ready: true, color: 2 },
			{ c: 1, ready: true },
		]);
		await announceStart();
		const match = takeStart()!;
		expect(match.config.players[0]).toMatchObject({ name: 'ann-John', color: 2 });
		expect(match.config.players[2]).toMatchObject({ cpu: 3, color: 0 });
		match.session.dispose();
	});

	it('does not start again when the match ends, and does for the next announcement', async () => {
		const lobby = await hostARoom(SETUP);
		await seat(lobby, [{ c: 0 }]);
		await announceStart();
		takeStart()!.session.dispose();

		await endMatch();
		expect(takeStart()).toBeNull();

		await seat(lobby, [{ c: 0 }]);
		await announceStart();
		const again = takeStart();
		expect(again).not.toBeNull();
		again!.session.dispose();
	});
});
