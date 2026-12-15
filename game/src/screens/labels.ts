import { ControlWrap, ControllerId, localSeatOf } from 'controlwrap';
import type { LeaveReason } from '@domgame-netkit/netlobby';
import { t, t2 } from '../i18n';
import { seatCss } from '../game/palette';
import { SOLO_CONTROLLER, type MatchConfig, type PlayerSetup, type TanksState } from '../game/types';
import { settings } from '../store/settings';

/** The CPU levels by name, level 1 first. Untranslated. */
export const CPU_NAMES: readonly string[] = [t2('CPU · Easy'), t2('CPU · Normal'), t2('CPU · Hard')];

/** Why this machine is out of its room. */
export function roomOverText(reason: LeaveReason): string {
	if (reason === 'kicked') return t('You were removed from the room.');
	if (reason === 'timeout') return t('The connection to the host was lost, and you are out of the room.');
	return t('The host closed the room.');
}

/** What a seat is called on the HUD and the result screen. */
export function seatLabel(config: MatchConfig, i: number): string {
	const p = config.players[i]!;
	if (p.boss && p.cpu) return t('Boss');
	if (p.cpu) return t('CPU {{n}}', { n: i + 1 });
	if (p.name) return p.name;
	return config.solo ? t('You') : t('Player {{n}}', { n: i + 1 });
}

/** The longest name a player may give themselves. */
export const MAX_PLAYER_NAME = 12;

/**
 * Where a controller's name is stored in `settings.seatNames`: its seat's slot (K1–K4 = 0–3,
 * G1–G4 = 4–7, controlwrap `localSeatOf`). A phone has one seat, every controller at once; it
 * keeps its name in slot 0.
 */
function nameSlot(controllerIndex: number): number | undefined {
	if (controllerIndex === SOLO_CONTROLLER) return 0;
	return localSeatOf(controllerIndex)?.slot;
}

/** The name the player on this controller gave their seat, or ''. */
export function ownName(controllerIndex: number): string {
	const slot = nameSlot(controllerIndex);
	if (slot === undefined) return '';
	return (settings.get().seatNames[slot] ?? '').trim().slice(0, MAX_PLAYER_NAME);
}

/**
 * What the player on this controller is called, here and on every other machine: their own name,
 * else Keyboard1… / Gamepad1…. A phone's one player is P1: "You" would be wrong on anyone else's screen.
 */
export function localName(controllerIndex: number): string {
	const own = ownName(controllerIndex);
	if (own) return own;
	if (controllerIndex === SOLO_CONTROLLER) return 'P1';
	return localSeatOf(controllerIndex)?.defaultName ?? seatName(controllerIndex);
}

/** How hard a CPU is, in a word: a stage enemy's grade, or a versus CPU's level. '' for a player, and for the boss: its name says it. */
export function strengthLabel(p: PlayerSetup): string {
	const level = p.grade ?? p.cpu;
	if (!level || p.boss) return '';
	return [t('Weak'), t('Medium'), t('Strong')][Math.max(1, Math.min(3, level)) - 1]!;
}

/**
 * A controller's short label: keyboard seats are K1–K4, gamepads G1–G4 in the order they are
 * connected (controlwrap `localSeatOf`); a phone's one seat, every controller at once, is "You".
 * Who is P1 is a different question, decided by who joins a match first.
 */
export function seatName(controllerIndex: number): string {
	if (controllerIndex === SOLO_CONTROLLER) return t('You');
	if (ControllerId.isVirtual(controllerIndex)) return t('Touch');
	if (ControllerId.isKeyboard(controllerIndex)) return t('K{{n}}', { n: controllerIndex + 1 });
	const pads = ControlWrap.getInstance()
		.getIndexs()
		.filter((i) => ControllerId.isGamepad(i));
	return t('G{{n}}', { n: pads.indexOf(controllerIndex) + 1 });
}

/** Played with the fingers: there are no buttons to name. */
export function tapped(controllerIndex: number): boolean {
	return controllerIndex === SOLO_CONTROLLER || ControllerId.isVirtual(controllerIndex);
}

/**
 * The short tag drawn over a tank on the field: which player it is; against a stage's enemies,
 * BOSS over a boss and TARGET over every enemy the stage is won by destroying, nothing over the
 * rest (owner, 2026-12-14); in versus, CPU.
 */
export function seatTag(config: MatchConfig, i: number): string {
	const p = config.players[i]!;
	if (!p.cpu) return t('P{{n}}', { n: i + 1 });
	if (p.boss) return t('BOSS');
	if (!config.solo) return t('CPU');
	return (config.targets ? p.target : !p.respawn) ? t('TARGET') : '';
}

/** `icon` names a picture of `assets/icons/`. */
export type Outcome = { text: string; color: string; icon: string; good: boolean };

/**
 * How a finished match reads on this machine. With one player here it is their victory or
 * defeat; with several, or none, it names the winner in their colour.
 */
export function outcomeOf(config: MatchConfig, state: TanksState): Outcome {
	const humans = config.players.filter((p) => !p.cpu);
	// Nobody left when the arena is gone: against a stage's enemies that is the stage lost.
	if (state.winner < 0 && config.solo)
		return { text: t('Time up!'), color: '#ff6b6b', icon: 'ui-clock', good: false };
	if (state.winner < 0) return { text: t('Draw'), color: '#ced4da', icon: 'ui-draw', good: false };
	if (humans.length === 1 && humans[0]!.controllerIndex !== -1) {
		const won = humans[0]!.team === state.winner;
		if (won)
			return {
				text: config.solo ? t('Stage clear!') : t('Victory!'),
				color: '#ffd43b',
				icon: 'ui-trophy',
				good: true,
			};
		return { text: t('Defeat'), color: '#ff6b6b', icon: 'ui-skull', good: false };
	}
	const winner = config.players.findIndex((p) => p.team === state.winner);
	return {
		text: t('{{who}} wins!', { who: seatLabel(config, winner) }),
		color: seatCss(config.players[winner]!.color),
		icon: 'ui-trophy',
		good: !config.players[winner]!.cpu,
	};
}
