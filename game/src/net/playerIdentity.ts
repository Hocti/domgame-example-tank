import { isSteam, steamInfo } from 'platform_env';
import type { SignalClient } from '@domgame-netkit/netsignal';
import { storageKey } from '../identity';
import { t2 } from '../i18n';
import { settings } from '../store/settings';

const PLAYER = storageKey('online-player-id');
const TOKEN = storageKey('online-identity-token');
const FIXED_ROOM = storageKey('online-fixed-room-key');
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function validPlayerId(id: string | undefined): id is string {
	return !!id && (UUID.test(id) || /^\d{17}$/.test(id));
}

function signedInSteam(): boolean {
	return isSteam() && steamInfo().available;
}

export function playerId(): string | undefined {
	if (typeof window === 'undefined') return undefined;
	const id = signedInSteam() ? steamInfo().steamId : (localStorage.getItem(PLAYER) ?? undefined);
	return validPlayerId(id) ? id : undefined;
}

export async function onlineIdentity(server?: SignalClient) {
	// Both tabs read the shared keys inside the same lock, even if their settings snapshots are stale.
	const load = async () => {
		let id = playerId();
		if (!id && server) {
			if (signedInSteam()) throw new Error(t2('Sign in to Steam to play online.'));
			id = await server.issuePlayerId();
			if (!UUID.test(id)) throw new Error(t2('The online service could not assign a player ID.'));
			localStorage.setItem(PLAYER, id);
		}
		const token = localStorage.getItem(TOKEN) || settings.get().online.clientKey || crypto.randomUUID();
		localStorage.setItem(TOKEN, token);
		return { id, token };
	};
	return navigator.locks.request(TOKEN, load);
}

export function fixedRoomKey(): Promise<string> {
	return navigator.locks.request(FIXED_ROOM, () => {
		const key = localStorage.getItem(FIXED_ROOM) || settings.get().online.fixedRoomKey || crypto.randomUUID();
		keepFixedRoomKey(key);
		return key;
	});
}

export function keepFixedRoomKey(key: string): void {
	localStorage.setItem(FIXED_ROOM, key);
}
