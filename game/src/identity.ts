// Who this game is: every string that names it on a player's machine comes from here.
import { game, version } from '../package.json';

/** Namespaces everything persisted locally. Must never change once the game has shipped. */
export const GAME_ID = 'tanks';

export const GAME_TITLE: string = game.title;

/** Shown on the title screen, so the owner can tell which build is live. Bump `package.json`'s `version` with every deploy. */
export const GAME_VERSION: string = version;

/**
 * Which rooms on a signalling server are this game's. A public name shared with every running
 * build, so it changes when a match's wire format does: old and new builds then stop seeing each
 * other's rooms instead of failing to play in them.
 */
export const ONLINE_GAME_ID = 'hocti.tanks.v10';

/**
 * Where online rooms are listed and found (`libs/netkit/netsignal`). It carries no game traffic: players
 * connect to each other.
 */
export const SIGNAL_SERVER = 'https://netsignal.vercel.app';

export function storageKey(name: string): string {
	return `${GAME_ID}:${name}`;
}
