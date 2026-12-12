import { t } from '../i18n';
import { seatCss } from '../game/palette';
import type { MatchConfig, TanksState } from '../game/types';

/** What a seat is called on the HUD and the result screen. */
export function seatLabel(config: MatchConfig, i: number): string {
	const p = config.players[i]!;
	if (p.cpu) return t('CPU {{n}}', { n: i + 1 });
	return config.stage === undefined ? t('Player {{n}}', { n: i + 1 }) : t('You');
}

export type Outcome = { text: string; color: string; emoji: string; good: boolean };

/**
 * How a finished match reads on this machine. With one player here it is their victory or
 * defeat; with several, or none, it names the winner in their colour.
 */
export function outcomeOf(config: MatchConfig, state: TanksState): Outcome {
	const humans = config.players.filter((p) => !p.cpu);
	if (state.winner < 0) return { text: t('Draw'), color: '#ced4da', emoji: '🤝', good: false };
	if (humans.length === 1) {
		const won = humans[0]!.team === state.winner;
		if (won)
			return {
				text: config.stage === undefined ? t('Victory!') : t('Stage clear!'),
				color: '#ffd43b',
				emoji: '🏆',
				good: true,
			};
		return { text: t('Defeat'), color: '#ff6b6b', emoji: '💀', good: false };
	}
	const winner = config.players.findIndex((p) => p.team === state.winner);
	return {
		text: t('{{who}} wins!', { who: seatLabel(config, winner) }),
		color: seatCss(config.players[winner]!.color),
		emoji: '🏆',
		good: !config.players[winner]!.cpu,
	};
}
