// What this game says and does around a connection between two players: the details a player may set,
// the invites they pass along by hand, and why one could not be made. The panels are `connectpanel`'s.
import { AlertPanel, html } from 'domgameui';
import { openDetails, openGuestInvite, openHostInvite, openManual, type ManualPort } from 'connectpanel';
import {
	NetError,
	decodeInvite,
	inviteLink,
	probeTurn,
	turnIceServer,
	type PathReport,
} from '@domgame-netkit/netlobby';
import { signalBaseUrl } from '@domgame-netkit/netsignal';
import { isElectron } from 'platform_env';
import { sfx } from '../audio/sfx';
import { t, t2 } from '../i18n';
import { nav } from '../app';
import { SIGNAL_SERVER } from '../identity';
import { connectManually, disconnect, hasTurn, lobby, signalServer, useInviteServer } from '../net/online';
import { settings } from '../store/settings';
import { diagnostics } from './RoomBrowserTools';
import { clearRoomAddress } from '../net/roomAddress';

/** Untranslated, by `NetError` code. */
const FAILURES: Record<string, string> = {
	own_room: t2('You cannot join your own room.'),
	room_full: t2('That room is full.'),
	room_locked: t2('The room is locked or changing hosts. Try again later.'),
	room_gone: t2('There is no such room. It may have closed.'),
	no_answer: t2('That room’s host did not answer. They may have just left.'),
	too_many_tries: t2('Too many wrong passwords. Wait ten minutes, then try again.'),
	banned: t2('You were removed from that room.'),
	bad_invite: t2('That is not a complete code. Copy the whole of it and try again.'),
	wrong_game: t2(
		'That invite is from another version of the game. Both of you need the same version: reload the page.'
	),
	invite_used: t2('That reply does not match any open invite. Send a new invite and use the reply to that one.'),
};

/** Why no way between the two machines was found, and what to try. Translated; it ends in a question. */
export function pathProblem(path: PathReport | undefined, turn: boolean): string {
	if (turn && path && !path.local.includes('relay'))
		return t('Your TURN server did not answer, or refused your username and password. Check its settings now?');
	if (turn) return t('Could not connect, even with your TURN server. Check its settings now?');
	if (path && !path.local.includes('srflx'))
		return t(
			'Your network seems to block connections between players. Try another network, or a TURN server. Set one now?'
		);
	if (path?.remote.length && !path.remote.includes('srflx'))
		return t(
			'The other player’s network seems to block connections between players. They can try another network, or one of you can set a TURN server. Set one now?'
		);
	return t('A router or firewall blocks the direct connection between you. You need a TURN server. Set one now?');
}

export function explainFailure(
	err: unknown,
	describe: (why: string) => string = (why) => t('Could not connect: {{why}}', { why })
): void {
	const { code = '', message, path } = (err ?? {}) as { code?: string; message?: string; path?: PathReport };
	// Called off by the player, or overtaken by something else they asked for.
	if (code === 'cancelled') return;
	if (code !== 'peer_unreachable') {
		const known = Object.hasOwn(FAILURES, code) ? FAILURES[code] : undefined;
		const why = message || (typeof err === 'string' ? err : '');
		void AlertPanel.alert(html`${known ? t(known) : why ? describe(why) : t('Could not connect.')}`);
		return;
	}
	void AlertPanel.confirm(html`${pathProblem(path, hasTurn())}`).then((yes) => {
		if (yes) openConnectionDetails();
	});
}

export function openConnectionDetails(onSaved?: () => void): void {
	openDetails(
		{
			title: t('Advanced connection settings'),
			diagnostics,
			load: () => ({ server: signalServer(), turn: { ...settings.get().online.turn } }),
			save: ({ server = '', turn }) => {
				const base = server ? signalBaseUrl(server) : SIGNAL_SERVER;
				if (!base) return t('That does not look like a server address.');
				if (turn.url && !turnIceServer(turn))
					return t('A TURN server needs an address like turn:example.com:3478, a username and a password.');
				// The game's own server is the absence of a choice, so a later change of it is followed.
				useInviteServer();
				settings.set({ online: { server: base === SIGNAL_SERVER ? '' : base, turn } });
				return '';
			},
			testTurn: async (turn) => {
				const server = turnIceServer(turn);
				return server !== null && probeTurn(server);
			},
		},
		t,
		onSaved
	);
}

export function openManualConnection(port: ManualPort): void {
	openManual(port, t);
}

function isInvite(text: string, kind: 'invite' | 'reply'): boolean {
	try {
		return decodeInvite(text).kind === kind;
	} catch {
		return false;
	}
}

/** Host of a room no server lists: an invite for one friend, by link, QR code or text. */
export function inviteFriend(): void {
	openHostInvite(
		{
			createInvite: async () => {
				const { code } = await lobby()!.createInvite();
				return { code, link: isElectron() ? null : inviteLink(location.href, code) };
			},
			fits: (text) => isInvite(text, 'reply'),
			acceptReply: (text) => lobby()!.acceptReply(text),
			failed: explainFailure,
		},
		t
	);
}

/** The page's address leads nowhere any more: a reload must not go there again. */
export function forgetLink(): void {
	clearRoomAddress();
}

/** Guest: into somebody's room by their invite. `cancelled` runs when the player gives up on it. */
export function joinByInvite(invite: string, cancelled: () => void): void {
	openGuestInvite(
		{
			fits: (text) => isInvite(text, 'invite'),
			answer: async (text) => {
				const l = await connectManually();
				if (!l) throw new NetError('cancelled', 'overtaken');
				return l.answerInvite(text);
			},
			cancel: () => {
				forgetLink();
				disconnect();
				cancelled();
			},
			joined: () => {
				forgetLink();
				sfx('click');
				nav.toRoom();
			},
			failed: explainFailure,
		},
		t,
		invite
	);
}
