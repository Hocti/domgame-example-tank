// Short-lived seat grants go directly to a guest. No credentials in room data or invites.
import type { P2pLobby } from '@domgame-netkit/netlobby';
import type { TanksState } from '../game/types';
import type { RoomMatch } from './online';

export const DEPARTURES = ['idle', 'pause', 'ai', 'remove'] as const;
export type Departure = (typeof DEPARTURES)[number];
const KEY = 'tanks:previous-room:v1';
export const RETURN_CHANNEL = 17;
// Score mode requires an opponent. With zero points and nobody to shoot,
// overtime could last forever after the other player disappears.
export function departures(mode: 'last' | 'score'): readonly Departure[] {
	return mode === 'score' ? DEPARTURES.filter((d) => d !== 'remove') : DEPARTURES;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Ticket = { server: string; id: string; token: string; expires: number };
export function ticket(server: string): Ticket | undefined {
	try {
		const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
		if (v?.server === server && typeof v.id === 'string' && typeof v.token === 'string' && v.expires > Date.now())
			return v;
	} catch {
		/* Storage can be unavailable. */
	}
	return;
}

export function forgetPreviousRoom(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		/* Storage can be unavailable. */
	}
}

export function rememberRoom(server: string, id: string, token = ''): void {
	try {
		localStorage.setItem(KEY, JSON.stringify({ server, id, token, expires: Date.now() + 86400000 }));
	} catch {
		/* No persistence in this browser. */
	}
}

export function reclaim(l: P2pLobby, server: string): void {
	const prev = ticket(server);
	if (prev?.token && l.room?.id === prev.id)
		l.send(l.room.hostId, RETURN_CHANNEL, encoder.encode(prev.token), 'reliable');
}

/** One host-side grant per machine. Replacing it rotates the bearer token. */
export class SeatGrants {
	private grants = new Map<string, string>();
	private requests = new Map<string, string>();

	clear(): void {
		this.grants.clear();
		this.requests.clear();
	}

	issue(id: string): string {
		const token = crypto.randomUUID();
		this.grants.set(id, token);
		return token;
	}

	request(from: string, token: string): void {
		for (const [id, key] of this.grants) if (key === token && from !== id) this.requests.set(id, from);
	}

	revoke(id: string): void {
		this.grants.delete(id);
		this.requests.delete(id);
	}

	next(members: string[], match: RoomMatch): [string, string] | undefined {
		for (const [old, id] of this.requests) {
			if (
				!members.includes(old) &&
				members.includes(id) &&
				!match.machines.includes(id) &&
				match.seats.some((s) => s.m === old)
			)
				return [old, id];
		}
		return;
	}
}

export const grants = new SeatGrants();
export function listenRecovery(l: P2pLobby, server: () => string, enabled: () => boolean): void {
	l.on('memberLeave', ({ id, reason }) => {
		if (reason === 'kicked') grants.revoke(id);
	});
	l.on('message', ({ from, ch, data }) => {
		if (ch !== RETURN_CHANNEL || data.byteLength !== 36 || !l.room || !enabled()) return;
		const token = decoder.decode(data);
		if (l.self?.id === l.room.hostId) grants.request(from, token);
		else if (from === l.room.hostId) rememberRoom(server(), l.room.id, token);
	});
}

export function issueGrants(l: P2pLobby, match: RoomMatch): void {
	for (const id of new Set(match.seats.map((s) => s.m))) {
		if (id !== l.self?.id && match.machines.includes(id))
			l.send(id, RETURN_CHANNEL, encoder.encode(grants.issue(id)), 'reliable');
	}
}

export function reassign(match: RoomMatch, members: string[], old: string, id: string): RoomMatch {
	return {
		id: crypto.randomUUID().slice(0, 8),
		machines: [...match.machines.filter((m) => members.includes(m)), id],
		seats: match.seats.map((s) => (s.m === old ? { ...s, m: id } : s)),
	};
}

export function depart(state: TanksState, seats: readonly number[], policy: Departure): TanksState {
	const copy = structuredClone(state);
	for (const index of seats) {
		const tank = copy.tanks[index]!;
		if (policy === 'ai') tank.autopilot = true;
		if (policy === 'remove') {
			tank.alive = false;
			tank.respawn = tank.lives = 0;
		}
	}
	return copy;
}
