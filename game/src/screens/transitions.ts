// DomgameUI handles the input freeze and restores inline styles after each ani-lib tween.
import ani from 'ani-lib';
import { makeAnimPanel, makeAnimScreen } from 'domgameui';

export const AnimScreen = makeAnimScreen({
	enterMs: 280,
	exitMs: 160,
	enterFrom: { opacity: 0, scale: 0.96, y: 34 },
	exitTo: { opacity: 0, scale: 1.025, y: -22 },
	enterEasing: ani.time.easeOutQuart,
	exitEasing: ani.time.easeInQuad,
});

export const AnimPanel = makeAnimPanel({
	enterMs: 240,
	exitMs: 140,
	enterFrom: { opacity: 0, scale: 0.86, y: 16 },
	exitTo: { opacity: 0, scale: 0.94, y: 12 },
	enterEasing: ani.time.easeOutBack,
	exitEasing: ani.time.easeInQuad,
});
