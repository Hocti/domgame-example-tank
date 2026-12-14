// Player-facing names of the mappable actions, shared by the two remap panels and the keyboard
// map. The raw button name is an internal id. Kept untranslated (t2) and run through t() at render.
import { t, t2 } from '../i18n';

const ACTION_LABELS: Record<string, string> = {
	up: t2('Up'),
	down: t2('Down'),
	left: t2('Left'),
	right: t2('Right'),
	fire: t2('Fire (Confirm)'),
	special: t2('Special weapon'),
	bomb: t2('Bomb slot'),
	dash: t2('Dash'),
	swap: t2('Next weapon (Cancel)'),
	gear: t2('Change tyres'),
	swapBack: t2('Previous weapon (hold: cannon)'),
	gearBack: t2('Previous tyres (hold: wheels)'),
	aimUp: t2('Aim up'),
	aimDown: t2('Aim down'),
	aimLeft: t2('Aim left'),
	aimRight: t2('Aim right'),
	nextTab: t2('Next tab'),
	prevTab: t2('Previous tab'),
};

/** Translated name of `button`, falling back to the id for anything not in the table. */
export function actionLabel(button: string): string {
	return t(ACTION_LABELS[button] ?? button);
}

/** The same name without its bracketed half, short enough for a key cap on the keyboard map. */
export function shortActionLabel(button: string): string {
	return actionLabel(button).replace(/\s*\(.*\)\s*$/, '');
}
