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

/**
 * Pointer handlers for a stage button: held down `BOSS_HOLD_MS`, `start` runs. The element's
 * `.boss-hold` child fills over the last part of the hold. Let go, slide off or have the browser
 * take the gesture earlier, and nothing happens here — the press is an ordinary tap.
 */
export function bossHold(start: () => void): { down: (e: PointerEvent) => void; up: () => void } {
	let timer = 0;
	let fill: Animation | undefined;
	const up = () => {
		window.clearTimeout(timer);
		timer = 0;
		fill?.cancel();
		fill = undefined;
	};
	const down = (e: PointerEvent) => {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		up();
		const bar = (e.currentTarget as HTMLElement).querySelector('.boss-hold');
		fill = bar?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
			delay: HOLD_QUIET_MS,
			duration: BOSS_HOLD_MS - HOLD_QUIET_MS,
			fill: 'forwards',
		});
		timer = window.setTimeout(() => {
			up();
			start();
		}, BOSS_HOLD_MS);
	};
	return { down, up };
}
