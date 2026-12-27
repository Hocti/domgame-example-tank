// A room on the list is shared by its code: one text that lets in any number of friends, with no
// reply to carry back. A web build shares it as a link; an Electron build has no page to link to.
import { AlertPanel, html } from 'domgameui';
import { copyText, openJoinCode } from 'connectpanel';
import { NetError, type P2pLobby } from '@domgame-netkit/netlobby';
import { readRoomCode } from '@domgame-netkit/netsignal';
import { isElectron } from 'platform_env';
import { sfx } from '../audio/sfx';
import { TextPrompt } from '../components/TextPrompt';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { lobby, signalServer } from '../net/online';
import { inviteAddress, listingBelongsTo } from '../net/roomAddress';
import { playerId } from '../net/playerIdentity';
import { savedHosts, setSavedHost, updateSavedRoom } from '../store/roomHistory';
import { roomNotice } from '../net/roomPanel';
import { explainFailure, inviteFriend } from './manualConnect';

/** The longest password a room may have. */
export const MAX_PASSWORD = 32;

/** What to send a friend, to bring them into the room this machine is in. */
export function roomInvite(): string {
	const id = lobby()?.room?.id ?? '';
	return isElectron() ? id : inviteAddress(id, signalServer());
}

export function copyInviteLabel(): string {
	return isElectron() ? t('Copy invite code') : t('Copy invite link');
}

/** Resolves true once it is on the clipboard. Shown for copying by hand where the browser refuses. */
export async function copyRoomInvite(): Promise<boolean> {
	const invite = roomInvite();
	if (await copyText(invite)) return true;
	void AlertPanel.alert(
		html`${t('Could not copy. Select the text and copy it yourself.')}
			<div class="mt-3 rounded-lg bg-black/50 px-3 py-2 font-mono text-[1rem] break-all select-text">
				${invite}
			</div>`
	).catch(() => {});
	return false;
}

/** Whether the room is full: nobody more can be invited. */
export function roomFull(): boolean {
	const room = lobby()?.room;
	return !!room && room.members.length >= room.maxMembers;
}

/** The invite button's words: a room on the server is shared by one link or code; any other by one invite a friend. */
export function inviteLabel(): string {
	return lobby()?.listed === null ? t('Invite a friend') : copyInviteLabel();
}

export const INVITE_HELP = (): string =>
	lobby()?.listed === null
		? t2('A link, QR code or text for one friend, who sends you a reply to paste here.')
		: t2('Send it to as many friends as you like. It brings them straight into this room.');

/** The invite button: copy the room's link or code, or, with no server, open the invite for one friend. */
export async function invite(): Promise<void> {
	if (lobby()?.listed === null) {
		if (!roomFull()) inviteFriend();
		return;
	}
	if (!(await copyRoomInvite())) return;
	sfx('click');
	roomNotice(t('Copied'));
}

/**
 * Into a room on the list, asking for its password for as long as the player has another to try.
 * Rejects with `cancelled` when they have not.
 */
export async function enterRoom(l: P2pLobby, id: string, locked = false): Promise<void> {
	const listing = await l.lookupRoom?.(id).catch(() => null);
	if (listingBelongsTo(listing ?? null, playerId())) throw new NetError('own_room', 'you cannot join your own room');
	if (listing) locked = listing.locked;
	let heading = t('This room has a password');
	let ask = locked;
	for (;;) {
		const password = ask
			? await TextPrompt.ask({ heading, maxLength: MAX_PASSWORD, confirm: t('Join') })
			: undefined;
		if (password === null) throw new NetError('cancelled', 'no password given');
		try {
			await l.joinRoom(id, { password });
			const server = signalServer();
			if (l.room) {
				updateSavedRoom(server, l.room, { joined: Date.now() });
				const host = savedHosts(server).find((saved) => saved.id === listing?.data.hostPlayerId);
				if (host && host.lastRoom !== l.room.id) setSavedHost({ ...host, lastRoom: l.room.id }, true);
			}
			return;
		} catch (err) {
			if ((err as NetError).code !== 'wrong_password') throw err;
			if (ask) heading = t('That is not the password. Try again.');
			ask = true;
		}
	}
}

export function joinByCode(): void {
	openJoinCode(
		{
			fits: (text) => readRoomCode(text) !== null,
			join: async (text) => {
				const l = lobby();
				if (!l) throw new NetError('cancelled', 'no longer online');
				await enterRoom(l, readRoomCode(text)!);
			},
			cancel: () => void lobby()?.leaveRoom(),
			joined: () => {
				sfx('click');
				nav.toRoom();
			},
			failed: explainFailure,
		},
		t
	);
}
