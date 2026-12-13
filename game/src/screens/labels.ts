import { ControlWrap, ControllerId } from 'controlwrap';
import { t, t2 } from '../i18n';
import { seatCss } from '../game/palette';
import type { MatchConfig, PlayerSetup, TanksState } from '../game/types';
import { settings } from '../store/settings';

/** The CPU levels by name, level 1 first. Untranslated. */
export const CPU_NAMES: readonly string[] = [t2('CPU · Easy'), t2('CPU · Normal'), t2('CPU · Hard')];

/** What a seat is called on the HUD and the result screen. */
export function seatLabel(config: MatchConfig, i: number): string {
	const p = config.players[i]!;
	if (p.boss && p.cpu) return t('Boss');
	if (p.cpu) return t('CPU {{n}}', { n: i + 1 });
	return config.solo ? t('You') : t('Player {{n}}', { n: i + 1 });
}

/** How hard a CPU is, in a word: a stage enemy's grade, or a versus CPU's level. '' for a player, and for the boss: its name says it. */
export function strengthLabel(p: PlayerSetup): string {
	const level = p.grade ?? p.cpu;
	if (!level || p.boss) return '';
	return [t('Weak'), t('Medium'), t('Strong')][Math.max(1, Math.min(3, level)) - 1]!;
}

/**
 * What a controller is called wherever one is named: keyboard seats are K1–K4, gamepads G1–G4
 * in the order they are connected. A controller is not a player: who is P1 is decided by who
 * joins a match first.
 */
export function seatName(controllerIndex: number): string {
	if (ControllerId.isVirtual(controllerIndex)) return t('Touch');
	if (ControllerId.isKeyboard(controllerIndex)) return t('K{{n}}', { n: controllerIndex + 1 });
	const pads = ControlWrap.getInstance()
		.getIndexs()
		.filter((i) => ControllerId.isGamepad(i));
	return t('G{{n}}', { n: pads.indexOf(controllerIndex) + 1 });
}

/** The short tag drawn over a tank on the field: which player it is, or that nobody is driving it. */
export function seatTag(config: MatchConfig, i: number): string {
	const p = config.players[i]!;
	return p.boss && p.cpu ? t('BOSS') : p.cpu ? t('CPU') : t('P{{n}}', { n: i + 1 });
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
	if (humans.length === 1) {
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
