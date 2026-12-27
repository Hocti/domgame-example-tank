import type { RoomBrief } from '@domgame-netkit/netlobby';
import { settings, type GameSettings } from './settings';

export type SavedRoom = GameSettings['online']['savedRooms'][number];
export function savedRooms(server: string): SavedRoom[] {
	return settings.get().online.savedRooms.filter((r) => r.server === server);
}

export function updateSavedRoom(
	server: string,
	room: Pick<RoomBrief, 'id' | 'name'>,
	patch: Partial<Pick<SavedRoom, 'favorite' | 'watch' | 'joined'>> | null
) {
	const all = settings.get().online.savedRooms;
	const existing = all.find((r) => r.server === server && r.id === room.id);
	const next = all.filter((r) => r !== existing);
	if (patch) {
		const row = {
			favorite: false,
			watch: false,
			joined: 0,
			...existing,
			...patch,
			server,
			id: room.id,
			name: room.name,
		};
		if (row.joined || row.favorite || row.watch) next.unshift(row);
	}
	let recent = 0;
	settings.set({
		online: {
			savedRooms: next.sort((a, b) => b.joined - a.joined).filter((r) => r.favorite || r.watch || ++recent <= 20),
		},
	});
}

export type SavedHost = GameSettings['online']['savedHosts'][number];

export function savedHosts(server: string): SavedHost[] {
	return settings.get().online.savedHosts.filter((host) => host.server === server);
}

export function setSavedHost(host: SavedHost, saved: boolean): void {
	const hosts = settings.get().online.savedHosts.filter((row) => row.server !== host.server || row.id !== host.id);
	settings.set({ online: { savedHosts: saved ? [host, ...hosts] : hosts } });
}

export function roomsByHost(rooms: Iterable<RoomBrief>, id: string): RoomBrief[] {
	return Array.from(rooms).filter((room) => room.data.hostPlayerId === id);
}

export type RoomQuery = {
	text: string;
	filter: 'all' | 'open' | 'waiting' | 'unlocked' | 'playing';
	sort: 'default' | 'name' | 'players' | 'space';
};

export function playerCount(room: RoomBrief) {
	const count = Number(room.data.players);
	return Number.isSafeInteger(count) && count >= 0 ? count : undefined;
}

export function canEnter(room: RoomBrief) {
	return room.joinable && room.data.closed !== '1' && room.memberCount < room.maxMembers;
}

export function filterRooms(rooms: RoomBrief[], query: RoomQuery, playing: (room: RoomBrief) => boolean) {
	const term = query.text.trim().toLowerCase();
	const filtered = rooms.filter((room) => {
		if (![room.name, room.id].some((s) => s.toLowerCase().includes(term))) return false;
		switch (query.filter) {
			case 'all':
				return true;
			case 'open':
				return canEnter(room);
			case 'waiting':
				return canEnter(room) && !playing(room);
			case 'playing':
				return playing(room);
			case 'unlocked':
				return canEnter(room) && !room.locked;
		}
	});
	switch (query.sort) {
		case 'name':
			return filtered.sort((a, b) => a.name.localeCompare(b.name));
		case 'players':
			return filtered.sort((a, b) => (playerCount(b) ?? -1) - (playerCount(a) ?? -1));
		case 'space':
			return filtered.sort((a, b) => b.maxMembers - b.memberCount - (a.maxMembers - a.memberCount));
		default:
			return filtered;
	}
}
