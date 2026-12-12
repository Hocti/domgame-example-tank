import { t } from '../i18n';
import type { MatchConfig } from '../game/types';

/** What a seat is called on the HUD and the result screen. */
export function seatLabel(config: MatchConfig, i: number): string {
	const p = config.players[i]!;
	if (p.cpu) return t('CPU {{n}}', { n: i + 1 });
	return config.stage === undefined ? t('Player {{n}}', { n: i + 1 }) : t('You');
}
