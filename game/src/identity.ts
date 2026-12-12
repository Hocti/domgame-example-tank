// Who this game is: every string that names it on a player's machine comes from here.
import { game } from '../package.json';

/** Namespaces everything persisted locally. Must never change once the game has shipped. */
export const GAME_ID = 'tanks';

export const GAME_TITLE: string = game.title;

export function storageKey(name: string): string {
	return `${GAME_ID}:${name}`;
}
