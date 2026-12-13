// How a versus match is decided, as its two setup screens — couch and online room — show it:
// the mode, and the two settings only a score match has.
import { t, t2 } from '../i18n';
import type { VersusRules } from '../game/matchSetup';

export const MODES: readonly VersusRules['mode'][] = ['last', 'score'];

export function modeLabel(mode: VersusRules['mode']): string {
	return mode === 'score' ? t('Score match') : t('Last tank standing');
}

export const MODE_HELP = t2(
	'Last tank standing: destroy everyone else. Score match: everyone keeps coming back, a kill is a point, and the crown the leader drops is worth more. No money, no shops.'
);
export const SCORE_TARGET_HELP = t2('The first to this many points wins. If time runs out first, the most points win.');
export const SCORE_HP_HELP = t2('How much of the usual HP and armour every tank has in a score match.');

export function percentLabel(n: number): string {
	return `${n}%`;
}
