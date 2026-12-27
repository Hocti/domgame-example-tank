import { describe, it, expect } from 'vitest';
import { SeatGrants, reassign, depart, rememberRoom, forgetPreviousRoom, ticket } from '../src/net/recovery';
import { TanksSim } from '../src/game/matchGame';
import { IDLE_INPUT } from '../src/game/types';
import { readSetup, NET_DEFAULTS } from '../src/net/online';

const match = {
	id: 'a',
	machines: ['host', 'guest'],
	seats: [
		{ m: 'guest', c: 0, name: 'A' },
		{ m: 'guest', c: 1, name: 'B' },
	],
};
describe('return to a match', () => {
	it('requires an opt-in and rejects unrecognised policies', () => {
		expect(NET_DEFAULTS.recovery).toBe(false);
		const setup = {
			...NET_DEFAULTS,
			mapId: 'river',
			levelName: '',
			mode: 'last',
			timeLimitSec: 120,
			lives: 2,
			cpus: 0,
			cpuLevel: 2,
			scoreTarget: 10,
			scoreHp: 50,
		};
		expect(readSetup({ data: { setup: JSON.stringify(setup) } })).toEqual(setup);
		expect(
			readSetup({ data: { setup: JSON.stringify({ ...setup, mode: 'score', departure: 'remove' }) } })?.departure
		).toBe('idle');
		expect(
			readSetup({ data: { setup: JSON.stringify({ ...setup, mode: 'last', departure: 'remove' }) } })?.departure
		).toBe('remove');
		expect(readSetup({ data: { setup: JSON.stringify({ ...setup, departure: 'other' }) } })).toBeNull();
		expect(readSetup({ data: { setup: JSON.stringify({ ...setup, recovery: 'true' }) } })).toBeNull();
	});
	it('requires a private grant, waits out the old peer and preserves all seat positions', () => {
		const grants = new SeatGrants();
		const token = grants.issue('guest');
		const members = ['host', 'returning'];
		grants.request('returning', 'other');
		expect(grants.next(members, match)).toBeUndefined();
		grants.request('returning', token);
		expect(grants.next([...members, 'guest'], match)).toBeUndefined();
		expect(grants.next(members, match)).toEqual(['guest', 'returning']);
		const next = reassign(match, members, 'guest', 'returning');
		expect(next.machines).toEqual(members);
		expect(next.seats.map((s) => s.m)).toEqual(['returning', 'returning']);
		expect(next.seats.map((s) => s.c)).toEqual([0, 1]);
		grants.revoke('guest');
		grants.request('returning', token);
		expect(grants.next(members, match)).toBeUndefined();
	});
	it('does not send a return credential to a different server', () => {
		rememberRoom('abc', 'room', 'token');
		expect(ticket('abc')?.token).toBe('token');
		expect(ticket('other')).toBeUndefined();
		forgetPreviousRoom();
		expect(ticket('abc')).toBeUndefined();
	});
	it('keeps replacement AI deterministic across restores and removes every departed tank', () => {
		const sim = new TanksSim({
			mapId: 'river',
			players: match.seats.map((_, i) => ({ cpu: 0, team: i, color: i, controllerIndex: -1 })),
			timeLimitSec: 120,
			seed: 'return',
		});
		const ai = depart(sim.fullState, [0], 'ai');
		expect(sim.fullState.tanks[0]!.autopilot).toBeUndefined();
		expect(ai.tanks[0]!.autopilot).toBe(true);
		const replay = () => {
			sim.restore(ai);
			for (let i = 0; i < 140; i++) sim.processFrame([IDLE_INPUT, IDLE_INPUT]);
			return sim.fullState;
		};
		expect(replay()).toEqual(replay());
		expect(depart(ai, [0, 1], 'remove').tanks.every((t) => !t.alive && !t.respawn)).toBe(true);
	});
});
