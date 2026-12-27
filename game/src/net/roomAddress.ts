import type { P2pLobby, RoomBrief, RoomVisibility } from '@domgame-netkit/netlobby';
import { roomInLink } from '@domgame-netkit/netsignal';
import { isElectron } from 'platform_env';
import { SIGNAL_SERVER, storageKey } from '../identity';

const HOSTED = storageKey('hosted-room-codes');

export function inviteAddress(id: string, server: string): string {
	const url = new URL(location.href);
	const hash = new URLSearchParams({ room: id });
	if (server !== SIGNAL_SERVER) hash.set('server', server);
	url.hash = hash.toString();
	return url.href;
}

export function inviteServer(link: string): string {
	const value = new URLSearchParams(new URL(link).hash.slice(1)).get('server');
	if (value) {
		try {
			const url = new URL(value);
			if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password)
				return url.origin + url.pathname.replace(/\/+$/, '');
		} catch {
			// An invalid server field leaves the link on the default directory.
		}
	}
	return SIGNAL_SERVER;
}

type HostedRoom = { server: string; id: string; fixedId: boolean; visibility: RoomVisibility };

function hostedCodes(): HostedRoom[] {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(HOSTED) ?? '[]');
		return Array.isArray(stored) ? stored : [];
	} catch {
		return [];
	}
}

export function ownedRoom(server: string, id: string): HostedRoom | undefined {
	return hostedCodes().find((room) => room.server === server && room.id === id);
}

export function syncRoomAddress(lobby: P2pLobby | null, server: string): void {
	if (typeof window === 'undefined' || isElectron()) return;
	const room = lobby?.caps.listRooms ? lobby.room : null;
	if (!room) {
		if (roomInLink(location.href)) clearRoomAddress();
		return;
	}
	const host = room.hostId === lobby?.self?.id;
	if (host && !ownedRoom(server, room.id)) {
		const code = {
			server,
			id: room.id,
			fixedId: lobby?.ownsFixedId ?? false,
			visibility: lobby?.visibility ?? 'public',
		};
		localStorage.setItem(HOSTED, JSON.stringify([code, ...hostedCodes()].slice(0, 40)));
	}
	const url = inviteAddress(room.id, server);
	if (url !== location.href || history.state?.tankHosted !== host)
		history.replaceState({ tankHosted: host }, '', url);
}

export function clearRoomAddress(): void {
	history.replaceState(null, '', location.pathname + location.search);
}

export function listingBelongsTo(room: RoomBrief | null, id: string | undefined): boolean {
	return !!id && room?.data.hostPlayerId === id;
}
