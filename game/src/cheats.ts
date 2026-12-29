// Ways to start a campaign stage as a boss (`campaignConfig`'s `asBoss`): F1 held as the stage is
// chosen, or — a touch screen has no F1 — the stage held down for `BOSS_HOLD_MS`. F1 in the pause
// menu opens the developer panel (`onF1`). The browser's own F1 (help) is kept off the page.
let bossKey = false;

/** How long a stage must be held down to start it as a boss. */
export const BOSS_HOLD_MS = 5000;
/** The hold shows nothing for this long, so an ordinary press never flashes a bar. */
const HOLD_QUIET_MS = 1000;

export function listenForCheats(): void {
	window.addEventListener('keydown', (e) => {
		if (e.key !== 'F1') return;
		e.preventDefault();
		bossKey = true;
	});
	window.addEventListener('keyup', (e) => {
		if (e.key === 'F1') bossKey = false;
	});
	window.addEventListener('blur', () => (bossKey = false));
}

/** Calls `then` on each press of F1 (not its repeats) until the returned function is called. */
export function onF1(then: () => void): () => void {
	const down = (e: KeyboardEvent) => {
		if (e.key === 'F1' && !e.repeat) then();
	};
	window.addEventListener('keydown', down);
	return () => window.removeEventListener('keydown', down);
}

/** Whether F1 is down now: the stage about to start is played as a boss. */
export function playAsBoss(): boolean {
	return bossKey;
}

/** A short press plays normally. Sliding off or leaving the screen abandons both actions. */
export function bossHold(start: () => void) {
	return (target: HTMLElement, signal: AbortSignal, consume: () => void) => {
		const fill = target.querySelector('.boss-hold')?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
			delay: HOLD_QUIET_MS,
			duration: BOSS_HOLD_MS - HOLD_QUIET_MS,
			fill: 'forwards',
		});
		const timer = window.setTimeout(() => {
			consume();
			start();
		}, BOSS_HOLD_MS);
		signal.addEventListener('abort', () => {
			window.clearTimeout(timer);
			fill?.cancel();
		});
	};
}
